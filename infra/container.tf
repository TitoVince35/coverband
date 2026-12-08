resource "random_password" "auth_secret" {
  length = 48
}

resource "random_password" "admin" {
  length = 24
}

# The VAPID key signing push notifications (#261). Never replace it: every device's subscription
# was made with its public half.
resource "tls_private_key" "vapid" {
  algorithm   = "ECDSA"
  ecdsa_curve = "P256"
}

resource "scaleway_container_namespace" "main" {
  name        = local.name
  description = "Coverband"
}

# The single container: API plus the built web app. Scales to zero (a cold start of 1 to 3 s after
# a quiet period); set min_scale = 1 to keep one instance running (about €13/month).
resource "scaleway_container" "app" {
  name         = local.name
  namespace_id = scaleway_container_namespace.main.id
  # The deploy workflow sets the image of each release; this one only serves the first creation.
  image                  = "${scaleway_registry_namespace.main.endpoint}/${local.name}:latest"
  port                   = 3000
  cpu_limit              = 560
  memory_limit_bytes     = 1024 * 1000 * 1000 # in MB of 10^6 bytes, as Scaleway counts; at least as many MB as mvCPU
  min_scale              = 0
  max_scale              = 2
  privacy                = "public"
  protocol               = "http1"
  https_connections_only = true

  environment_variables = {
    BETTER_AUTH_URL = local.app_url
    # The admin app, on its own host (#246).
    ADMIN_URL = local.admin_url
    # Scaleway's proxy overwrites X-Real-IP with the caller's IP; X-Forwarded-For keeps what the client sends.
    CLIENT_IP_HEADER = "x-real-ip"
    ADMIN_EMAIL      = var.admin_email
    SMTP_HOST        = scaleway_tem_domain.main.smtp_host
    SMTP_PORT        = "465"
    SMTP_SECURE      = "true"
    SMTP_USER        = scaleway_tem_domain.main.smtps_auth_user
    MAIL_FROM        = local.mail_from
    # The contact form's messages (#233).
    CONTACT_FORM_RECIPIENT = coalesce(var.contact_form_recipient, var.admin_email)
    S3_ENDPOINT            = "https://s3.fr-par.scw.cloud"
    S3_REGION              = "fr-par"
    S3_BUCKET              = scaleway_object_bucket.files.name
  }

  secret_environment_variables = merge(
    {
      DATABASE_URL         = local.database_url
      BETTER_AUTH_SECRET   = random_password.auth_secret.result
      ADMIN_PASSWORD       = random_password.admin.result
      SMTP_PASSWORD        = scaleway_iam_api_key.app.secret_key
      S3_ACCESS_KEY_ID     = scaleway_iam_api_key.app.access_key
      S3_SECRET_ACCESS_KEY = scaleway_iam_api_key.app.secret_key
      CRON_SECRET          = random_password.cron_secret.result
      VAPID_PRIVATE_KEY    = tls_private_key.vapid.private_key_pem_pkcs8
    },
    var.beta_access_code == "" ? {} : { BETA_ACCESS_CODE = var.beta_access_code },
    var.youtube_api_key == "" ? {} : { YOUTUBE_API_KEY = var.youtube_api_key },
  )

  lifecycle {
    ignore_changes = [image]
  }

  # Emails must be sendable from the first start (invitations).
  depends_on = [scaleway_tem_domain_validation.main, scaleway_iam_policy.app]
}

# https://app.<domain>: a CNAME to the container's endpoint, then the custom domain (Scaleway
# issues its TLS certificate once the CNAME resolves).
resource "scaleway_domain_record" "app" {
  dns_zone = var.domain
  name     = var.app_subdomain
  type     = "CNAME"
  data     = "${trimprefix(scaleway_container.app.public_endpoint, "https://")}."
  ttl      = 3600
}

resource "scaleway_container_domain" "app" {
  container_id = scaleway_container.app.id
  hostname     = local.app_hostname
  depends_on   = [scaleway_domain_record.app]
}

# The bare domain (https://<domain>) is served by GitHub Pages, not the container (#367): a basic
# homepage linking to the app, from the repo TitoVince35/coverband-home. It used to be
# redirected by the container itself (#156), and bots on it woke the container two times in three.
# Scaleway can't serve it: Edge Services takes subdomains only, and a bucket website has no HTTPS
# on a custom domain (browsers keep HSTS for the bare domain). GitHub's addresses for an apex domain:
# https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/managing-a-custom-domain-for-your-github-pages-site
locals {
  github_pages_addresses = {
    A    = ["185.199.108.153", "185.199.109.153", "185.199.110.153", "185.199.111.153"]
    AAAA = ["2606:50c0:8000::153", "2606:50c0:8001::153", "2606:50c0:8002::153", "2606:50c0:8003::153"]
  }
}

resource "scaleway_domain_record" "apex" {
  for_each = { for pair in flatten([
    for type, addresses in local.github_pages_addresses : [for address in addresses : { type = type, address = address }]
  ]) : "${pair.type} ${pair.address}" => pair }

  dns_zone = var.domain
  name     = ""
  type     = each.value.type
  data     = each.value.address
  ttl      = 3600
}

# https://www.<domain>: GitHub Pages sends it on to the bare domain, and its certificate covers both
# names once this record resolves (#367).
resource "scaleway_domain_record" "www" {
  dns_zone = var.domain
  name     = "www"
  type     = "CNAME"
  data     = "titovince35.github.io."
  ttl      = 3600
}

# https://<admin_subdomain>.<domain>: the admin app (#246), served by the same container on its own
# host (the API picks the app from the request's host).
resource "scaleway_domain_record" "admin" {
  dns_zone = var.domain
  name     = var.admin_subdomain
  type     = "CNAME"
  data     = "${trimprefix(scaleway_container.app.public_endpoint, "https://")}."
  ttl      = 3600
}

resource "scaleway_container_domain" "admin" {
  container_id = scaleway_container.app.id
  hostname     = local.admin_hostname
  depends_on   = [scaleway_domain_record.admin]
}
