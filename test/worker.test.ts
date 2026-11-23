import { beforeEach, describe, expect, it, vi } from "vitest";
import app from "../src/worker";
import { PRISM_API_ADMIN_PREFIX } from "../src/worker";
import { createSession, verifySession } from "../src/auth";
import type { Env } from "../src/types";

function env(overrides: Partial<Env> = {}): Env {
  return {
    ADMIN_PASSWORD: "correct horse battery staple",
    SESSION_SECRET: "test-session-secret-that-is-long-enough",
    ADMIN_TOKEN: "server-admin-token",
    PRISM_API: { fetch: vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 201, headers: { "Content-Type": "application/json" } })) },
    ...overrides,
  };
}

describe("admin authentication and proxy", () => {
  beforeEach(() => vi.clearAllMocks());

  it("logs in with the configured password and sets a protected session cookie", async () => {
    const response = await app.request("/api/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password: "correct horse battery staple" }) }, env());
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ authenticated: true });
    expect(response.headers.get("Set-Cookie")).toMatch(/HttpOnly; Secure; SameSite=Strict/);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
  });

  it("rejects a wrong password", async () => {
    const response = await app.request("/api/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password: "wrong" }) }, env());
    expect(response.status).toBe(401);
  });

  it("fails closed when any required login secret is missing", async () => {
    for (const overrides of [{ ADMIN_PASSWORD: undefined }, { SESSION_SECRET: undefined }, { ADMIN_TOKEN: undefined }]) {
      const response = await app.request("/api/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password: "correct horse battery staple" }) }, env(overrides));
      expect(response.status).toBe(503);
      expect(await response.json()).toEqual({ error: "login_disabled" });
    }
  });

  it("verifies session signature, rejects tampering, and expires after twelve hours", async () => {
    const now = 1_800_000_000_000;
    const token = await createSession(env(), now);
    expect(token).not.toBeNull();
    expect(await verifySession(env(), token ?? undefined, now)).not.toBeNull();
    expect(await verifySession(env(), `${token}x`, now)).toBeNull();
    expect(await verifySession(env(), token ?? undefined, now + 12 * 60 * 60 * 1000)).toBeNull();
  });

  it("uses the prism-api admin prefix and requires a valid session before proxying", async () => {
    const binding = env().PRISM_API;
    expect(PRISM_API_ADMIN_PREFIX).toBe("/admin/api");
    const unauthenticated = await app.request("/api/admin/comments?status=recent", { headers: { Authorization: "Bearer browser-token" } }, env({ PRISM_API: binding }));
    expect(unauthenticated.status).toBe(401);
    expect(binding.fetch).not.toHaveBeenCalled();
  });

  it("proxies comment and issue route methods, queries, JSON bodies, and the server token", async () => {
    const binding = env().PRISM_API;
    const signed = await createSession(env());
    const calls: Array<{ path: string; method: string; body?: string; expectedPath: string; expectedMethod: string; expectedBody?: string }> = [
      { path: "/dashboard", method: "GET", expectedPath: "/admin/api/dashboard", expectedMethod: "GET" },
      { path: "/comments?status=reported&limit=50&offset=0", method: "GET", expectedPath: "/admin/api/comments", expectedMethod: "GET" },
      { path: "/comments/3/hide", method: "POST", body: "{}", expectedPath: "/admin/api/comments/3/hide", expectedMethod: "POST", expectedBody: "{}" },
      { path: "/comments/3/unhide", method: "POST", body: "{}", expectedPath: "/admin/api/comments/3/unhide", expectedMethod: "POST", expectedBody: "{}" },
      { path: "/comments/3", method: "DELETE", body: "{}", expectedPath: "/admin/api/comments/3", expectedMethod: "DELETE", expectedBody: "{}" },
      { path: "/reports?limit=50&offset=0", method: "GET", expectedPath: "/admin/api/reports", expectedMethod: "GET" },
      { path: "/reports/11/resolve", method: "POST", body: "{\"resolution\":\"processed\"}", expectedPath: "/admin/api/reports/11/resolve", expectedMethod: "POST", expectedBody: "{\"resolution\":\"processed\"}" },
      { path: "/users?q=alice&limit=50&offset=0", method: "GET", expectedPath: "/admin/api/users", expectedMethod: "GET" },
      { path: "/users/12", method: "GET", expectedPath: "/admin/api/users/12", expectedMethod: "GET" },
      { path: "/users/12/suspend", method: "POST", body: "{\"reason\":\"policy\",\"until\":1900000000}", expectedPath: "/admin/api/users/12/suspend", expectedMethod: "POST", expectedBody: "{\"reason\":\"policy\",\"until\":1900000000}" },
      { path: "/users/12/unsuspend", method: "POST", body: "{}", expectedPath: "/admin/api/users/12/unsuspend", expectedMethod: "POST", expectedBody: "{}" },
      { path: "/crawled-issues?q=climate&limit=50&offset=0", method: "GET", expectedPath: "/admin/api/crawled-issues", expectedMethod: "GET" },
      { path: "/crawled-issues/21/hide", method: "POST", body: "{}", expectedPath: "/admin/api/crawled-issues/21/hide", expectedMethod: "POST", expectedBody: "{}" },
      { path: "/crawled-issues/21/unhide", method: "POST", body: "{}", expectedPath: "/admin/api/crawled-issues/21/unhide", expectedMethod: "POST", expectedBody: "{}" },
      { path: "/crawled-issues/21/pin", method: "POST", body: "{}", expectedPath: "/admin/api/crawled-issues/21/pin", expectedMethod: "POST", expectedBody: "{}" },
      { path: "/crawled-issues/21/unpin", method: "POST", body: "{}", expectedPath: "/admin/api/crawled-issues/21/unpin", expectedMethod: "POST", expectedBody: "{}" },
      { path: "/crawled-issues/21/regenerate-briefing", method: "POST", body: "{}", expectedPath: "/admin/api/crawled-issues/21/regenerate-briefing", expectedMethod: "POST", expectedBody: "{}" },
      { path: "/notices", method: "GET", expectedPath: "/admin/api/notices", expectedMethod: "GET" },
      { path: "/notices", method: "POST", body: "{\"title\":\"hello\"}", expectedPath: "/admin/api/notices", expectedMethod: "POST", expectedBody: "{\"title\":\"hello\"}" },
      { path: "/notices/4", method: "PUT", body: "{\"title\":\"updated\"}", expectedPath: "/admin/api/notices/4", expectedMethod: "PUT", expectedBody: "{\"title\":\"updated\"}" },
      { path: "/notices/4", method: "DELETE", body: "{}", expectedPath: "/admin/api/notices/4", expectedMethod: "DELETE", expectedBody: "{}" },
      { path: "/audit-log?target_type=comment&action=comment.hide&limit=50&offset=0", method: "GET", expectedPath: "/admin/api/audit-log", expectedMethod: "GET" },
      { path: "/issues", method: "GET", expectedPath: "/admin/api/issues", expectedMethod: "GET" },
      { path: "/issues", method: "POST", body: "{\"title\":\"new\",\"status\":\"draft\"}", expectedPath: "/admin/api/issues", expectedMethod: "POST", expectedBody: "{\"title\":\"new\",\"status\":\"draft\"}" },
      { path: "/issues/8", method: "GET", expectedPath: "/admin/api/issues/8", expectedMethod: "GET" },
      { path: "/issues/8", method: "PUT", body: "{\"title\":\"edit\"}", expectedPath: "/admin/api/issues/8", expectedMethod: "PUT", expectedBody: "{\"title\":\"edit\"}" },
      { path: "/issues/8/publish", method: "POST", body: "{}", expectedPath: "/admin/api/issues/8/publish", expectedMethod: "POST", expectedBody: "{}" },
      { path: "/issues/8/unpublish", method: "POST", body: "{}", expectedPath: "/admin/api/issues/8/unpublish", expectedMethod: "POST", expectedBody: "{}" },
      { path: "/issues/8", method: "DELETE", body: "{}", expectedPath: "/admin/api/issues/8", expectedMethod: "DELETE", expectedBody: "{}" },
    ];

    for (const call of calls) {
      const response = await app.request(`/api/admin${call.path}`, {
        method: call.method,
        headers: {
          Cookie: `prism_admin_session=${signed}`,
          Authorization: "Bearer browser-token",
          ...(call.method === "GET" ? {} : { "Content-Type": "application/json" }),
        },
        ...(call.body === undefined ? {} : { body: call.body }),
      }, env({ PRISM_API: binding }));
      expect(response.status).toBe(201);
      const forwarded = vi.mocked(binding.fetch).mock.calls.at(-1)?.[0] as Request;
      const url = new URL(forwarded.url);
      expect(url.pathname).toBe(call.expectedPath);
      if (call.path.includes("?")) expect(url.search).toBe(`?${call.path.split("?")[1]}`);
      expect(forwarded.method).toBe(call.expectedMethod);
      expect(forwarded.headers.get("Authorization")).toBe("Bearer server-admin-token");
      expect(forwarded.headers.get("Cookie")).toBeNull();
      if (call.expectedBody !== undefined) {
        expect(forwarded.headers.get("Content-Type")).toBe("application/json");
        expect(await forwarded.text()).toBe(call.expectedBody);
      }
    }
  });

  it("rejects mutating requests that are not JSON", async () => {
    const response = await app.request("/api/logout", { method: "POST" }, env());
    expect(response.status).toBe(415);
  });
});
