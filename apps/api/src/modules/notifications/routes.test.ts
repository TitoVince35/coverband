import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { generateKeyPairSync } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { createMemoryPushSender, PUSH_SERVICE_HOSTS, vapidKeys } from "../../adapters/push";
import { createApp } from "../../app";
import {
  activity,
  bandMembers,
  bands,
  notifications,
  pushDeliveries,
  pushSubscriptions,
  users,
} from "../../core/db/schema";
import { activityOf, createTestDeps } from "../../test-deps";
import { PUSH_BODY_MAX_LENGTH, pushBody } from "./service";

// Integration tests: need the local Postgres with migrations applied. Skipped when DATABASE_URL is unset.
const databaseUrl = process.env.DATABASE_URL;

describe.skipIf(!databaseUrl)("notifications (#260)", () => {
  const { deps, db, sql, auth } = createTestDeps(databaseUrl);
  const pem = generateKeyPairSync("ec", { namedCurve: "prime256v1" })
    .privateKey.export({ type: "pkcs8", format: "pem" })
    .toString();
  const memoryPush = createMemoryPushSender();
  const push = {
    keys: vapidKeys(pem, "https://app.test"),
    serviceHosts: PUSH_SERVICE_HOSTS,
    sender: memoryPush.sender,
  };
  const app = createApp({ deps: { ...deps, push } });
  const withoutPush = createApp({ deps });

  const run = crypto.randomUUID().slice(0, 8);
  const adminEmail = `admin-${run}@test.localhost`;
  const userEmail = `user-${run}@test.localhost`;
  const laterEmail = `later-${run}@test.localhost`;
  const password = "correct horse battery";
  const cookies: Record<string, string> = {};
  const userIds: string[] = [];
  const noteIds: string[] = [];

  async function createAndLogin(email: string, role?: "admin") {
    const created = await auth.api.createUser({
      body: { email, password, name: "Test", ...(role && { role }) },
    });
    userIds.push(created.user.id);
    const res = await app.request("/api/auth/sign-in/email", {
      method: "POST",
      headers: { "content-type": "application/json", origin: "http://localhost:3000" },
      body: JSON.stringify({ email, password }),
    });
    cookies[email] = res.headers
      .getSetCookie()
      .map((c) => c.split(";")[0])
      .join("; ");
    return created.user.id;
  }

  function call(path: string, email: string, init: { method?: string; body?: unknown } = {}) {
    return app.request(`/api${path}`, {
      method: init.method ?? "GET",
      headers: { "content-type": "application/json", cookie: cookies[email] ?? "" },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
  }

  async function send(text: string) {
    const res = await call("/admin/notifications", adminEmail, { method: "POST", body: { text } });
    expect(res.status).toBe(201);
    const { data } = (await res.json()) as { data: { id: string } };
    noteIds.push(data.id);
    return data.id;
  }

  const unread = async (email: string) =>
    ((await (await call("/notifications", email)).json()) as { notifications: { id: string }[] })
      .notifications;

  beforeAll(async () => {
    await createAndLogin(adminEmail, "admin");
    await createAndLogin(userEmail);
    // Account and note creation times must differ.
    await Bun.sleep(5);
  });

  afterAll(async () => {
    await db.delete(notifications).where(inArray(notifications.id, noteIds));
    await db.delete(activity).where(inArray(activity.actorId, userIds));
    await db.delete(users).where(inArray(users.email, [adminEmail, userEmail, laterEmail]));
    await sql.end();
  });

  test("only admins send and list notes", async () => {
    for (const [method, body] of [
      ["GET", undefined],
      ["POST", { text: "Hi" }],
    ] as const) {
      const anonymous = await app.request("/api/admin/notifications", {
        method,
        headers: { "content-type": "application/json" },
        body: body && JSON.stringify(body),
      });
      expect(anonymous.status).toBe(401);
      expect((await call("/admin/notifications", userEmail, { method, body })).status).toBe(403);
    }
    expect((await call("/notifications", "nobody")).status).toBe(401);
  });

  test("a note is plain text, trimmed, never empty", async () => {
    const blank = await call("/admin/notifications", adminEmail, {
      method: "POST",
      body: { text: "  \n " },
    });
    expect(blank.status).toBe(400);
    const id = await send("  Version 0.9 is out!\n\nSetlists are here.  ");
    const [row] = await db
      .select()
      .from(notifications)
      .where(inArray(notifications.id, [id]));
    expect(row).toMatchObject({
      kind: "admin-modal",
      sender: "team",
      text: "Version 0.9 is out!\n\nSetlists are here.",
    });
    expect(await activityOf(db, id)).toEqual([
      expect.objectContaining({ action: "notification.sent", actorId: userIds[0], bandId: null }),
    ]);
  });

  test("users see the notes sent since their account exists, oldest first, until they read them", async () => {
    const second = await send("Second note");
    await Bun.sleep(5);
    const laterId = await createAndLogin(laterEmail);
    await Bun.sleep(5);
    const third = await send("Third note");

    const mine = (await unread(userEmail)).filter((note) => noteIds.includes(note.id));
    expect(mine.map((note) => note.id)).toEqual(noteIds);
    expect(mine[0]).toMatchObject({ kind: "admin-modal", sender: "team" });
    // Sent before the account existed: never shown.
    expect((await unread(laterEmail)).map((note) => note.id)).toEqual([third]);

    const read = (id: string, email = userEmail) =>
      call(`/notifications/${id}/read`, email, { method: "POST" });
    expect((await read(second)).status).toBe(204);
    // Again: still fine, recorded once.
    expect((await read(second)).status).toBe(204);
    expect((await activityOf(db, second)).map((event) => event.action)).toEqual([
      "notification.sent",
      "notification.read",
    ]);
    expect((await unread(userEmail)).map((note) => note.id)).not.toContain(second);
    // Not theirs, or unknown: not found.
    expect((await read(second, laterEmail)).status).toBe(404);
    expect((await read(crypto.randomUUID(), laterEmail)).status).toBe(404);
    expect(laterId).toBeString();
  });

  test("the admin's list: newest first, how many recipients read each", async () => {
    const res = await call("/admin/notifications?perPage=100", adminEmail);
    expect(res.status).toBe(200);
    const { data, total } = (await res.json()) as {
      data: { id: string; text: string; sentBy: string; recipients: number; readers: number }[];
      total: number;
    };
    expect(total).toBeGreaterThanOrEqual(3);
    const ours = data.filter((note) => noteIds.includes(note.id));
    expect(ours.map((note) => note.text)).toEqual([
      "Third note",
      "Second note",
      "Version 0.9 is out!\n\nSetlists are here.",
    ]);
    expect(ours[0]?.sentBy).toBe("Test");
    // The later user only received the third note; the user read the second.
    expect((ours[0]?.recipients ?? 0) - (ours[1]?.recipients ?? 0)).toBe(1);
    expect(ours.map((note) => note.readers)).toEqual([0, 1, 0]);
  });

  test("push (#261): the public key, and a device's subscription saved, moved, removed", async () => {
    const key = async (server = app) =>
      (await (
        await server.request("/api/push/key", { headers: { cookie: cookies[userEmail] ?? "" } })
      ).json()) as { publicKey: string | null };
    expect((await key()).publicKey).toBe(push.keys.publicKey);
    expect((await key(withoutPush)).publicKey).toBeNull();

    const endpoint = `https://fcm.googleapis.com/fcm/send/${run}`;
    const subscription = { endpoint, keys: { p256dh: "BNcRdreALRFX", auth: "tBHItJI5svbpez7K" } };
    const save = (email: string, body: unknown = subscription) =>
      call("/push/subscription", email, { method: "PUT", body });
    const rows = () =>
      db.select().from(pushSubscriptions).where(eq(pushSubscriptions.endpoint, endpoint));

    // Only the browsers' push services, over HTTPS.
    expect(
      (await save(userEmail, { ...subscription, endpoint: "https://evil.example/x" })).status,
    ).toBe(400);
    expect(
      (await save(userEmail, { ...subscription, endpoint: "http://fcm.googleapis.com/x" })).status,
    ).toBe(400);
    expect(
      (await save(userEmail, { endpoint, keys: { p256dh: "not base64!", auth: "x" } })).status,
    ).toBe(400);
    expect(
      (
        await withoutPush.request("/api/push/subscription", {
          method: "PUT",
          headers: { "content-type": "application/json", cookie: cookies[userEmail] ?? "" },
          body: JSON.stringify(subscription),
        })
      ).status,
    ).toBe(404);

    expect((await save(userEmail)).status).toBe(204);
    expect((await save(userEmail)).status).toBe(204);
    expect(await rows()).toEqual([
      expect.objectContaining({ userId: userIds[1], auth: "tBHItJI5svbpez7K" }),
    ]);
    // The same browser, logged in as someone else: the device moves to them.
    expect((await save(laterEmail)).status).toBe(204);
    expect((await rows()).map((row) => row.userId)).toEqual([userIds[2] ?? ""]);
    // Only one's own devices are removed.
    const remove = (email: string) =>
      call("/push/subscription", email, { method: "DELETE", body: { endpoint } });
    expect((await remove(userEmail)).status).toBe(204);
    expect(await rows()).toHaveLength(1);
    expect((await remove(laterEmail)).status).toBe(204);
    expect(await rows()).toEqual([]);
    expect((await activityOf(db, userIds[2] ?? "")).map((event) => event.action)).toEqual([
      "user.push_enabled",
      "user.push_disabled",
    ]);
  });

  test("a note is pushed to every device (#262), in its language; gone devices are deleted", async () => {
    const endpoint = (name: string) => `https://fcm.googleapis.com/fcm/send/${name}-${run}`;
    const device = (name: string, language: string) => ({
      endpoint: endpoint(name),
      keys: { p256dh: "BNcRdreALRFX", auth: "tBHItJI5svbpez7K" },
      language,
    });
    const ours = [endpoint("fr"), endpoint("en"), endpoint("gone"), endpoint("failing")];
    for (const [email, body] of [
      [userEmail, device("fr", "fr")],
      [userEmail, device("en", "en")],
      [laterEmail, device("gone", "en")],
      [laterEmail, device("failing", "fr")],
    ] as const) {
      expect((await call("/push/subscription", email, { method: "PUT", body })).status).toBe(204);
    }
    memoryPush.gone.add(endpoint("gone"));
    memoryPush.failing.add(endpoint("failing"));

    const text = `New: setlists! ${"la ".repeat(100)}`;
    const id = await send(text);
    const pushed = memoryPush.sent.filter((push) => ours.includes(push.target.endpoint));
    expect(pushed.map((push) => [push.target.endpoint, push.payload])).toEqual(
      expect.arrayContaining([
        [endpoint("fr"), { title: "L'équipe Coverband", body: pushBody(text.trim()), url: "/" }],
        [endpoint("en"), { title: "The Coverband team", body: pushBody(text.trim()), url: "/" }],
      ]),
    );
    expect(pushed).toHaveLength(2);
    const deliveries = await db
      .select({ endpoint: pushDeliveries.endpoint, status: pushDeliveries.status })
      .from(pushDeliveries)
      .where(eq(pushDeliveries.notificationId, id));
    expect(deliveries.filter((delivery) => ours.includes(delivery.endpoint))).toEqual(
      expect.arrayContaining([
        { endpoint: endpoint("fr"), status: "sent" },
        { endpoint: endpoint("en"), status: "sent" },
        { endpoint: endpoint("gone"), status: "gone" },
        { endpoint: endpoint("failing"), status: "failed" },
      ]),
    );
    const left = await db
      .select({ endpoint: pushSubscriptions.endpoint })
      .from(pushSubscriptions)
      .where(inArray(pushSubscriptions.endpoint, ours));
    expect(left.map((row) => row.endpoint).sort()).toEqual(
      [endpoint("en"), endpoint("failing"), endpoint("fr")].sort(),
    );

    const list = (await (await call("/admin/notifications?perPage=100", adminEmail)).json()) as {
      data: { id: string; devicesReached: number; devicesFailed: number }[];
    };
    const row = list.data.find((note) => note.id === id);
    expect(row?.devicesReached).toBeGreaterThanOrEqual(2);
    expect(row?.devicesFailed).toBeGreaterThanOrEqual(1);
    await db.delete(pushSubscriptions).where(inArray(pushSubscriptions.endpoint, ours));
  });

  test("audiences (#373): only band leaders, or one band's members, see a note and get its push", async () => {
    const [band] = await db
      .insert(bands)
      .values({ name: `Audience ${run}`, slug: `audience-${run}` })
      .returning({ id: bands.id });
    const bandId = band?.id ?? "";
    // The user leads the band; the later user is in no band.
    await db.insert(bandMembers).values({ bandId, userId: userIds[1] ?? "", role: "leader" });
    const endpoint = (name: string) => `https://fcm.googleapis.com/fcm/send/aud-${name}-${run}`;
    for (const [email, name] of [
      [userEmail, "user"],
      [laterEmail, "later"],
    ] as const) {
      const body = {
        endpoint: endpoint(name),
        keys: { p256dh: "BNcRdreALRFX", auth: "tBHItJI5svbpez7K" },
        language: "en",
      };
      expect((await call("/push/subscription", email, { method: "PUT", body })).status).toBe(204);
    }
    const post = (body: Record<string, unknown>) =>
      call("/admin/notifications", adminEmail, { method: "POST", body });
    const sendTo = async (body: Record<string, unknown>) => {
      const res = await post(body);
      expect(res.status).toBe(201);
      const { data } = (await res.json()) as { data: { id: string } };
      noteIds.push(data.id);
      return data.id;
    };
    // A band's note needs its band, and the band must exist.
    expect((await post({ text: "Hi", audience: "band" })).status).toBe(400);
    expect((await post({ text: "Hi", audience: "leaders", bandId })).status).toBe(400);
    expect((await post({ text: "Hi", audience: "band", bandId: crypto.randomUUID() })).status).toBe(
      404,
    );

    const pushedTo = (from: number) =>
      memoryPush.sent
        .slice(from)
        .map((push) => push.target.endpoint)
        .filter((e) => e.includes(`aud-`) && e.endsWith(run));
    let from = memoryPush.sent.length;
    const leaders = await sendTo({ text: "To band leaders", audience: "leaders" });
    expect(pushedTo(from)).toEqual([endpoint("user")]);
    from = memoryPush.sent.length;
    const ours = await sendTo({ text: "To one band", audience: "band", bandId });
    expect(pushedTo(from)).toEqual([endpoint("user")]);

    const ids = async (email: string) => (await unread(email)).map((note) => note.id);
    expect(await ids(userEmail)).toEqual(expect.arrayContaining([leaders, ours]));
    expect(await ids(laterEmail)).not.toContain(leaders);
    expect(await ids(laterEmail)).not.toContain(ours);
    expect((await call(`/notifications/${ours}/read`, laterEmail, { method: "POST" })).status).toBe(
      404,
    );

    const list = (await (await call("/admin/notifications?perPage=100", adminEmail)).json()) as {
      data: { id: string; audience: string; band: { name: string } | null; recipients: number }[];
    };
    const row = list.data.find((note) => note.id === ours);
    expect(row).toMatchObject({
      audience: "band",
      band: { name: `Audience ${run}` },
      recipients: 1,
    });
    expect(list.data.find((note) => note.id === leaders)).toMatchObject({
      audience: "leaders",
      band: null,
    });

    await db
      .delete(pushSubscriptions)
      .where(inArray(pushSubscriptions.endpoint, [endpoint("user"), endpoint("later")]));
    await db.delete(bands).where(eq(bands.id, bandId));
  });

  test("a push's body is the note's start, cut at a word", () => {
    expect(pushBody("Short note")).toBe("Short note");
    const long = pushBody(`${"word ".repeat(60)}end`);
    expect(long.length).toBeLessThanOrEqual(PUSH_BODY_MAX_LENGTH + 1);
    expect(long).toEndWith("word…");
  });
});
