import { instrumentsBody, memberRoleBody } from "@coverband/shared/schemas";
import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { z } from "zod";
import type { SessionEnv } from "../../core/http/session";
import { validationHook } from "../../core/http/validation";
import type { AppDeps } from "../../deps";
import { requireLeader, requireMember } from "../bands/guard";
import { setMemberRole } from "../bands/service";
import { setInstruments } from "../instruments/service";
import { lineupOf } from "./service";

const memberParam = z.object({ userId: z.string().min(1) });

/** A band's lineup (/api/bands/:bandSlug/members), for its members. */
export function memberRoutes(deps: AppDeps) {
  const { db } = deps;
  return (
    new Hono<SessionEnv>()
      .use(requireMember(db))
      .get("/", async (c) => c.json({ members: await lineupOf(db, c.var.band.id) }))
      // Members change their own instruments only.
      .put("/me/instruments", zValidator("json", instrumentsBody, validationHook), async (c) => {
        const instruments = await setInstruments(
          db,
          { bandId: c.var.band.id, userId: c.var.user.id },
          c.req.valid("json").instruments,
        );
        return c.json({ instruments });
      })
      // A band leader promotes a musician, or steps down themselves (#384).
      .patch(
        "/:userId",
        requireLeader,
        zValidator("param", memberParam, validationHook),
        zValidator("json", memberRoleBody, validationHook),
        async (c) => {
          const result = await setMemberRole(
            db,
            {
              bandId: c.var.band.id,
              userId: c.req.valid("param").userId,
              role: c.req.valid("json").role,
            },
            { id: c.var.user.id },
          );
          return c.json(result);
        },
      )
  );
}
