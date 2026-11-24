import type { Context } from "hono";
import type { Env, Session } from "./types";

export const SESSION_COOKIE = "prism_admin_session";
const SESSION_TTL_SECONDS = 12 * 60 * 60;
const encoder = new TextEncoder();

function encodeBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary)
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}

function decodeBase64Url(value: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) return null;
  try {
    const binary = atob(value.replaceAll("-", "+").replaceAll("_", "/"));
    return Uint8Array.from(binary, (char) => char.charCodeAt(0));
  } catch {
    return null;
  }
}

async function signingKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}

function equalBytes(left: Uint8Array, right: Uint8Array): boolean {
  let difference = left.length ^ right.length;
  const length = Math.max(left.length, right.length);
  for (let i = 0; i < length; i++)
    difference |= (left[i % left.length] ?? 0) ^ (right[i % right.length] ?? 0);
  return difference === 0;
}

async function constantTimeStringEqual(
  left: string,
  right: string,
): Promise<boolean> {
  const [a, b] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(left)),
    crypto.subtle.digest("SHA-256", encoder.encode(right)),
  ]);
  return equalBytes(new Uint8Array(a), new Uint8Array(b));
}

async function sign(payload: string, secret: string): Promise<string> {
  const signature = await crypto.subtle.sign(
    "HMAC",
    await signingKey(secret),
    encoder.encode(payload),
  );
  return encodeBase64Url(new Uint8Array(signature));
}

export function hasAuthSecrets(
  env: Env,
): env is Env & { ADMIN_PASSWORD: string; SESSION_SECRET: string } {
  return Boolean(env.ADMIN_PASSWORD && env.SESSION_SECRET && env.ADMIN_TOKEN);
}

export async function verifyPassword(
  env: Env,
  candidate: unknown,
): Promise<boolean> {
  if (!hasAuthSecrets(env) || typeof candidate !== "string") return false;
  return constantTimeStringEqual(candidate, env.ADMIN_PASSWORD);
}

export async function createSession(
  env: Env,
  now = Date.now(),
): Promise<string | null> {
  if (!hasAuthSecrets(env)) return null;
  const payload = encodeBase64Url(
    encoder.encode(
      JSON.stringify({ exp: Math.floor(now / 1000) + SESSION_TTL_SECONDS }),
    ),
  );
  return `${payload}.${await sign(payload, env.SESSION_SECRET)}`;
}

export async function verifySession(
  env: Env,
  token: string | undefined,
  now = Date.now(),
): Promise<Session | null> {
  if (!env.SESSION_SECRET || !token) return null;
  const [payload, signature, extra] = token.split(".");
  if (!payload || !signature || extra !== undefined) return null;
  const signatureBytes = decodeBase64Url(signature);
  if (!signatureBytes) return null;
  const key = await signingKey(env.SESSION_SECRET);
  const valid = await crypto.subtle.verify(
    "HMAC",
    key,
    new Uint8Array(signatureBytes).buffer,
    encoder.encode(payload),
  );
  if (!valid) return null;
  const payloadBytes = decodeBase64Url(payload);
  if (!payloadBytes) return null;
  try {
    const value: unknown = JSON.parse(
      new TextDecoder("utf-8", { fatal: true }).decode(payloadBytes),
    );
    if (
      !value ||
      typeof value !== "object" ||
      !("exp" in value) ||
      typeof value.exp !== "number"
    )
      return null;
    if (!Number.isInteger(value.exp) || value.exp <= Math.floor(now / 1000))
      return null;
    return { exp: value.exp };
  } catch {
    return null;
  }
}

export function sessionCookie(
  context: Context,
  value: string,
  maxAge: number,
): void {
  context.header(
    "Set-Cookie",
    `${SESSION_COOKIE}=${value}; Max-Age=${maxAge}; Path=/; HttpOnly; Secure; SameSite=Strict`,
  );
}

export async function isAuthenticated(context: {
  env: Env;
  req: { header(name: string): string | undefined };
}): Promise<boolean> {
  const cookie = context.req.header("Cookie") ?? "";
  const token = cookie
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${SESSION_COOKIE}=`))
    ?.slice(SESSION_COOKIE.length + 1);
  return Boolean(await verifySession(context.env, token));
}
