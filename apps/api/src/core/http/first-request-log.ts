import { createMiddleware } from "hono/factory";
import type { Logger } from "../log";

/** Longest host, path segment and user agent kept in the log: a client chooses them. */
export const MAX_LENGTH = { host: 100, segment: 40, userAgent: 200 } as const;

export function cut(value: string, max: number) {
  return value.length > max ? `${value.slice(0, max)}…` : value;
}

/**
 * Logs the first request each server process answers, once, at `info` (#364): on Scaleway, any
 * request starts a container instance that scales to zero, so these lines tell who wakes it (band
 * members, bots, the redirected bare domain, the cron...). Only the path's first segment (tokens
 * sit further, as in `/invite/:token`), never the query string nor the client's IP address.
 */
export function firstRequestLog(log: Logger, uptime: () => number = () => process.uptime()) {
  let logged = false;
  return createMiddleware(async (c, next) => {
    if (logged) return next();
    logged = true;
    try {
      await next();
    } finally {
      const url = new URL(c.req.url);
      const host = c.req.header("host")?.split(":")[0] ?? url.hostname;
      const segment = url.pathname.split("/")[1] ?? "";
      log.info("First request", {
        host: cut(host.toLowerCase(), MAX_LENGTH.host),
        method: c.req.method,
        path: `/${cut(segment, MAX_LENGTH.segment)}`,
        userAgent: cut(c.req.header("user-agent") ?? "", MAX_LENGTH.userAgent),
        status: c.res.status,
        secondsSinceStart: Math.round(uptime()),
      });
    }
  });
}
