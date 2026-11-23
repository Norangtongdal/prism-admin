import { beforeEach, describe, expect, it, vi } from "vitest";
import app from "../src/worker";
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

  it("requires a valid session before proxying and injects only the server token", async () => {
    const binding = env().PRISM_API;
    const unauthenticated = await app.request("/api/admin/comments?sort=recent", { headers: { Authorization: "Bearer browser-token" } }, env({ PRISM_API: binding }));
    expect(unauthenticated.status).toBe(401);
    expect(binding.fetch).not.toHaveBeenCalled();

    const signed = await createSession(env());
    const response = await app.request("/api/admin/comments?sort=recent", {
      method: "POST",
      headers: {
        Cookie: `prism_admin_session=${signed}`,
        Authorization: "Bearer browser-token",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ body: "hello" }),
    }, env({ PRISM_API: binding }));

    expect(response.status).toBe(201);
    const forwarded = vi.mocked(binding.fetch).mock.calls[0]?.[0];
    expect(forwarded).toBeInstanceOf(Request);
    const request = forwarded as Request;
    expect(new URL(request.url).pathname).toBe("/v1/admin/comments");
    expect(new URL(request.url).search).toBe("?sort=recent");
    expect(request.headers.get("Authorization")).toBe("Bearer server-admin-token");
    expect(request.headers.get("Cookie")).toBeNull();
    expect(await request.text()).toBe(JSON.stringify({ body: "hello" }));
  });

  it("rejects mutating requests that are not JSON", async () => {
    const response = await app.request("/api/logout", { method: "POST" }, env());
    expect(response.status).toBe(415);
  });
});
