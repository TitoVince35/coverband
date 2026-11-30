import { describe, expect, test } from "bun:test";
import { Hono } from "hono";
import { createMemoryLogger } from "../log";
import { firstRequestLog } from "./first-request-log";

function appWith() {
  const { log, entries } = createMemoryLogger();
  const app = new Hono()
    .use(firstRequestLog(log, () => 42.4))
    .get("/invite/:token", (c) => c.text("shell"))
    .get("/boom", () => {
      throw new Error("boom");
    })
    .get("*", (c) => c.text("Not found", 404));
  app.onError((_err, c) => c.json({ error: "Internal server error" }, 500));
  return { app, entries };
}

describe("firstRequestLog", () => {
  test("logs the first request only, with who sent it, never the path past its first segment", async () => {
    const { app, entries } = appWith();
    await app.request("https://app.example.com:8443/invite/secret-token-123?lang=fr", {
      headers: { host: "App.Example.com:8443", "user-agent": "Mozilla/5.0 (Linux; Android 15)" },
    });
    await app.request("https://app.example.com/wp-login.php");
    expect(entries).toEqual([
      {
        time: expect.any(String),
        level: "info",
        msg: "First request",
        host: "app.example.com",
        method: "GET",
        path: "/invite",
        userAgent: "Mozilla/5.0 (Linux; Android 15)",
        status: 200,
        secondsSinceStart: 42,
      },
    ]);
    expect(JSON.stringify(entries)).not.toContain("secret-token-123");
    expect(JSON.stringify(entries)).not.toContain("lang=fr");
  });

  test("a scanner's path, without a user agent, cut short", async () => {
    const { app, entries } = appWith();
    await app.request(`https://example.com/${"a".repeat(60)}/x`);
    expect(entries).toMatchObject([
      { host: "example.com", path: `/${"a".repeat(40)}…`, userAgent: "", status: 404 },
    ]);
  });

  test("still logged when the request ends in an error", async () => {
    const { app, entries } = appWith();
    const res = await app.request("https://example.com/boom");
    expect(res.status).toBe(500);
    expect(entries).toMatchObject([{ msg: "First request", path: "/boom", status: 500 }]);
  });
});
