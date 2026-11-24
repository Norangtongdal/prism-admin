import { Hono } from "hono";
import {
  createSession,
  hasAuthSecrets,
  isAuthenticated,
  sessionCookie,
  verifyPassword,
  verifySession,
  SESSION_COOKIE,
} from "./auth";
import type { Env } from "./types";

const SESSION_TTL_SECONDS = 12 * 60 * 60;
export const PRISM_API_ADMIN_PREFIX = "/admin/api";
const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

type Variables = { authenticated: boolean };
const app = new Hono<{ Bindings: Env; Variables: Variables }>();

app.use("*", async (context, next) => {
  await next();
  context.header(
    "Content-Security-Policy",
    "default-src 'self'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; object-src 'none'",
  );
  context.header("X-Content-Type-Options", "nosniff");
  context.header("Referrer-Policy", "no-referrer");
  context.header("X-Frame-Options", "DENY");
  if (context.req.path.startsWith("/api/"))
    context.header("Cache-Control", "no-store");
});

app.use("/api/*", async (context, next) => {
  if (!MUTATING_METHODS.has(context.req.method)) return next();
  if (
    context.req
      .header("Content-Type")
      ?.split(";", 1)[0]
      .trim()
      .toLowerCase() !== "application/json"
  ) {
    return context.json({ error: "json_required" }, 415);
  }
  return next();
});

app.post("/api/login", async (context) => {
  if (!hasAuthSecrets(context.env))
    return context.json({ error: "login_disabled" }, 503);
  let body: unknown;
  try {
    body = await context.req.json();
  } catch {
    return context.json({ error: "invalid_input" }, 400);
  }
  const password =
    body && typeof body === "object" && "password" in body
      ? body.password
      : undefined;
  if (!(await verifyPassword(context.env, password)))
    return context.json({ error: "invalid_credentials" }, 401);
  const token = await createSession(context.env);
  if (!token) return context.json({ error: "login_disabled" }, 503);
  sessionCookie(context, token, SESSION_TTL_SECONDS);
  return context.json({ authenticated: true });
});

app.post("/api/logout", (context) => {
  sessionCookie(context, "", 0);
  return context.json({ authenticated: false });
});

app.get("/api/session", async (context) => {
  const cookie = context.req.header("Cookie") ?? "";
  const token = cookie
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${SESSION_COOKIE}=`))
    ?.slice(SESSION_COOKIE.length + 1);
  return context.json({
    authenticated: Boolean(await verifySession(context.env, token)),
  });
});

app.all("/api/admin/*", async (context) => {
  if (!(await isAuthenticated(context)))
    return context.json({ error: "unauthorized" }, 401);
  if (!context.env.ADMIN_TOKEN)
    return context.json({ error: "admin_proxy_unavailable" }, 503);

  const incoming = new URL(context.req.url);
  const suffix = incoming.pathname.slice("/api/admin".length);
  const target = new URL(
    `${PRISM_API_ADMIN_PREFIX}${suffix}${incoming.search}`,
    "https://prism-api.internal",
  );
  const headers = new Headers(context.req.raw.headers);
  headers.delete("Cookie");
  headers.delete("Authorization");
  headers.set("Authorization", `Bearer ${context.env.ADMIN_TOKEN}`);
  const request = new Request(target, {
    method: context.req.method,
    headers,
    body: ["GET", "HEAD"].includes(context.req.method)
      ? null
      : await context.req.raw.clone().arrayBuffer(),
    redirect: "manual",
  });
  return context.env.PRISM_API.fetch(request);
});

app.notFound((context) => context.json({ error: "not_found" }, 404));

export default app;
