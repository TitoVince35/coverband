import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { and, eq, inArray, like } from "drizzle-orm";
import { createApp } from "../../app";
import { activity, bandMembers, bands, users } from "../../core/db/schema";
import { activityOf, createTestDeps } from "../../test-deps";

// Integration tests: need the local Postgres with migrations applied. Skipped when DATABASE_URL is unset.
const databaseUrl = process.env.DATABASE_URL;

describe.skipIf(!databaseUrl)("band leaders (#384)", () => {
  const { deps, db, sql, auth } = createTestDeps(databaseUrl);
  const app = createApp({ deps });

  const run = crypto.randomUUID().slice(0, 8);
  const email = (name: string) => `${name}-${run}@test.localhost`;
  const password = "correct horse battery";
  const cookies: Record<string, string> = {};
  const ids: Record<string, string> = {};
  const slug = `leaders-${run}`;
  let bandId = "";

  function call(path: string, who: string, init: { method?: string; body?: unknown } = {}) {
    return app.request(`/api${path}`, {
      method: init.method ?? "GET",
      headers: { "content-type": "application/json", cookie: cookies[who] ?? "" },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
  }

  const setRole = (who: string, member: string, role: string) =>
    call(`/bands/${slug}/members/${ids[member] ?? member}`, who, {
      method: "PATCH",
      body: { role },
    });

  const roleOf = async (who: string) =>
    (
      await db
        .select({ role: bandMembers.role })
        .from(bandMembers)
        .where(and(eq(bandMembers.bandId, bandId), eq(bandMembers.userId, ids[who] ?? "")))
    )[0]?.role;

  beforeAll(async () => {
    const [band] = await db
      .insert(bands)
      .values({ name: `Band ${slug}`, slug })
      .returning();
    bandId = band?.id ?? "";
    // lea leads the band; max and noa are musicians; out is in no band.
    const roles = { lea: "leader", max: "musician", noa: "musician", out: null } as const;
    for (const [who, role] of Object.entries(roles)) {
      const { user } = await auth.api.createUser({
        body: { email: email(who), password, name: `${who} ${run}` },
      });
      ids[who] = user.id;
      if (role) await db.insert(bandMembers).values({ bandId, userId: user.id, role });
      const res = await app.request("/api/auth/sign-in/email", {
        method: "POST",
        headers: { "content-type": "application/json", origin: "http://localhost:3000" },
        body: JSON.stringify({ email: email(who), password }),
      });
      cookies[who] = res.headers
        .getSetCookie()
        .map((c) => c.split(";")[0])
        .join("; ");
    }
  });

  afterAll(async () => {
    await db.delete(activity).where(inArray(activity.actorId, Object.values(ids)));
    await db.delete(bands).where(eq(bands.slug, slug));
    await db.delete(users).where(like(users.email, `%-${run}@test.localhost`));
    await sql.end();
  });

  test("the only band leader can't step down", async () => {
    const res = await setRole("lea", "lea", "musician");
    expect(res.status).toBe(409);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe("last_band_leader");
    expect(await roleOf("lea")).toBe("leader");
  });

  test("musicians can't change roles; non-members get a 404", async () => {
    expect((await setRole("max", "max", "leader")).status).toBe(403);
    expect((await setRole("out", "max", "leader")).status).toBe(404);
  });

  test("an unknown member is a 404, a bad role a 400", async () => {
    expect((await setRole("lea", "nobody", "leader")).status).toBe(404);
    expect((await setRole("lea", "noa", "captain")).status).toBe(400);
  });

  test("a band leader makes a musician a band leader, recorded once", async () => {
    const res = await setRole("lea", "max", "leader");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ role: "leader" });
    expect(await roleOf("max")).toBe("leader");
    // Again: nothing changes, nothing recorded.
    expect((await setRole("lea", "max", "leader")).status).toBe(200);
    const events = (await activityOf(db, ids.max ?? "")).filter(
      (event) => event.action === "member.promoted",
    );
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ actorId: ids.lea, bandId, data: { role: "leader" } });
  });

  test("the journal names the member made band leader", async () => {
    const res = await call(`/bands/${slug}/activity`, "noa");
    const { entries } = (await res.json()) as {
      entries: { action: string; member?: string | null }[];
    };
    const promoted = entries.find((entry) => entry.action === "member.promoted");
    expect(promoted).toMatchObject({ member: `max ${run}`, target: null });
  });

  test("a band leader never steps another band leader down", async () => {
    expect((await setRole("lea", "max", "musician")).status).toBe(403);
    expect((await setRole("max", "lea", "musician")).status).toBe(403);
    expect(await roleOf("lea")).toBe("leader");
  });

  test("a band leader steps down when another one remains", async () => {
    expect((await setRole("lea", "lea", "musician")).status).toBe(200);
    expect(await roleOf("lea")).toBe("musician");
    const events = (await activityOf(db, ids.lea ?? "")).filter(
      (event) => event.action === "member.stepped_down",
    );
    expect(events).toHaveLength(1);
    // max is now the only one.
    expect((await setRole("max", "max", "musician")).status).toBe(409);
  });

  test("two band leaders stepping down at once leave one", async () => {
    expect((await setRole("max", "lea", "leader")).status).toBe(200);
    const [a, b] = await Promise.all([
      setRole("lea", "lea", "musician"),
      setRole("max", "max", "musician"),
    ]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    const leaders = await db
      .select({ userId: bandMembers.userId })
      .from(bandMembers)
      .where(and(eq(bandMembers.bandId, bandId), eq(bandMembers.role, "leader")));
    expect(leaders).toHaveLength(1);
  });
});
