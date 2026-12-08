import { bandInvitationBody, invitationBody } from "@coverband/shared/schemas";
import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { z } from "zod";
import { apiError } from "../../core/errors";
import { type RateLimitRule, rateLimitUser } from "../../core/http/rate-limit";
import { requireAdmin, type SessionEnv } from "../../core/http/session";
import { validationHook } from "../../core/http/validation";
import type { AppDeps } from "../../deps";
import { requireLeader, requireMember } from "../bands/guard";
import {
  bandInvitationScope,
  bandInvitations,
  bandScopeOf,
  invite,
  LEADER_INVITATIONS,
  listAllBandInvitations,
  listInvitations,
  resendInvitation,
  revokeInvitation,
} from "./service";

/** Invitation send and resend (they send emails): per user, admin and band leader routes together. */
export const INVITATION_EMAILS: RateLimitRule = {
  name: "invitation-emails",
  max: 20,
  windowMs: 60 * 60 * 1000,
};

const idParam = z.object({ id: z.uuid() });

/** Band leader invitations (/api/admin/invitations), sent by application admins. */
export function leaderInvitationRoutes(deps: AppDeps) {
  const limit = rateLimitUser(deps.db, INVITATION_EMAILS);
  return (
    new Hono<SessionEnv>()
      .use(requireAdmin)
      // In react-admin's shape (the admin app, #250): a list is `{ data, total }`, a record `{ data }`.
      .get("/", async (c) => {
        const data = await listInvitations(deps, LEADER_INVITATIONS);
        return c.json({ data, total: data.length });
      })
      .post("/", limit, zValidator("json", invitationBody, validationHook), async (c) => {
        const invitation = await invite(deps, LEADER_INVITATIONS, {
          ...c.req.valid("json"),
          invitedById: c.var.user.id,
        });
        return c.json({ data: { id: invitation.id } }, 201);
      })
      .post("/:id/resend", limit, zValidator("param", idParam, validationHook), async (c) => {
        const { id } = c.req.valid("param");
        const invitation = await resendInvitation(deps, LEADER_INVITATIONS, id, c.var.user.id);
        return invitation
          ? c.json({ id: invitation.id })
          : apiError(c, 404, "Invitation not found");
      })
      .delete("/:id", zValidator("param", idParam, validationHook), async (c) => {
        const { id } = c.req.valid("param");
        const revoked = await revokeInvitation(deps, LEADER_INVITATIONS, id, c.var.user.id);
        return revoked ? c.json({ data: { id } }) : apiError(c, 404, "Invitation not found");
      })
  );
}

/**
 * Every band's invitations (/api/admin/band-invitations, #372), for application admins: the open
 * ones, sent again or revoked as their band leader would; an admin also invites someone into a
 * band, as a musician or a band leader (#386).
 */
export function adminBandInvitationRoutes(deps: AppDeps) {
  const limit = rateLimitUser(deps.db, INVITATION_EMAILS);
  return (
    new Hono<SessionEnv>()
      .use(requireAdmin)
      // In react-admin's shape: a list is `{ data, total }`, a record `{ data }`.
      .get("/", async (c) => {
        const data = await listAllBandInvitations(deps);
        return c.json({ data, total: data.length });
      })
      .post("/", limit, zValidator("json", bandInvitationBody, validationHook), async (c) => {
        const { bandId, ...input } = c.req.valid("json");
        const scope = await bandScopeOf(deps.db, bandId);
        if (!scope) return apiError(c, 404, "Band not found");
        const invitation = await invite(deps, scope, { ...input, invitedById: c.var.user.id });
        return c.json({ data: { id: invitation.id } }, 201);
      })
      .post("/:id/resend", limit, zValidator("param", idParam, validationHook), async (c) => {
        const { id } = c.req.valid("param");
        const scope = await bandInvitationScope(deps.db, id);
        const invitation = scope && (await resendInvitation(deps, scope, id, c.var.user.id));
        return invitation
          ? c.json({ data: { id: invitation.id } })
          : apiError(c, 404, "Invitation not found");
      })
      .delete("/:id", zValidator("param", idParam, validationHook), async (c) => {
        const { id } = c.req.valid("param");
        const scope = await bandInvitationScope(deps.db, id);
        const revoked = scope && (await revokeInvitation(deps, scope, id, c.var.user.id));
        return revoked ? c.json({ data: { id } }) : apiError(c, 404, "Invitation not found");
      })
  );
}

/**
 * A band's invitations (/api/bands/:bandSlug/invitations), for its band leaders: they invite
 * musicians, and see, send again or revoke every open one, an admin's too (#386).
 */
export function bandInvitationRoutes(deps: AppDeps) {
  const limit = rateLimitUser(deps.db, INVITATION_EMAILS);
  const musiciansOf = bandInvitations;
  return new Hono<SessionEnv>()
    .use(requireMember(deps.db))
    .use(requireLeader)
    .get("/", async (c) => {
      return c.json({ invitations: await listInvitations(deps, musiciansOf(c.var.band)) });
    })
    .post("/", limit, zValidator("json", invitationBody, validationHook), async (c) => {
      const invitation = await invite(deps, musiciansOf(c.var.band), {
        ...c.req.valid("json"),
        invitedById: c.var.user.id,
      });
      return c.json({ id: invitation.id }, 201);
    })
    .post("/:id/resend", limit, zValidator("param", idParam, validationHook), async (c) => {
      const { id } = c.req.valid("param");
      const invitation = await resendInvitation(deps, musiciansOf(c.var.band), id, c.var.user.id);
      return invitation ? c.json({ id: invitation.id }) : apiError(c, 404, "Invitation not found");
    })
    .delete("/:id", zValidator("param", idParam, validationHook), async (c) => {
      const { id } = c.req.valid("param");
      const revoked = await revokeInvitation(deps, musiciansOf(c.var.band), id, c.var.user.id);
      return revoked ? c.body(null, 204) : apiError(c, 404, "Invitation not found");
    });
}
