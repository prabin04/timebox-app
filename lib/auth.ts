import { execute, queryFirst } from "./db";

// One owner account. The password is stored as a salted PBKDF2 hash in D1.
// The browser holds a random token in an httpOnly cookie; tokens live in login_tokens.

export const COOKIE = "tb_session";
const ITERATIONS = 100000;
const MAX_AGE = 60 * 60 * 24 * 30; // 30 days

const enc = new TextEncoder();

function b64(bytes: ArrayBuffer | Uint8Array): string {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = "";
  arr.forEach((b) => (s += String.fromCharCode(b)));
  return btoa(s);
}

function unb64(s: string): Uint8Array<ArrayBuffer> {
  const bin = atob(s);
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function derive(password: string, salt: Uint8Array<ArrayBuffer>): Promise<ArrayBuffer> {
  const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  return crypto.subtle.deriveBits({ name: "PBKDF2", salt, iterations: ITERATIONS, hash: "SHA-256" }, key, 256);
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(new ArrayBuffer(16)));
  const hash = await derive(password, salt);
  return `${b64(salt)}:${b64(hash)}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [saltB64, hashB64] = stored.split(":");
  if (!saltB64 || !hashB64) return false;
  const hash = new Uint8Array(await derive(password, unb64(saltB64)));
  const expected = unb64(hashB64);
  if (hash.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < hash.length; i++) diff |= hash[i] ^ expected[i];
  return diff === 0;
}

export async function isSetUp(): Promise<boolean> {
  return !!(await queryFirst("SELECT value FROM settings WHERE key = 'password_hash'"));
}

export async function storedHash(): Promise<string | null> {
  const row = await queryFirst<{ value: string }>("SELECT value FROM settings WHERE key = 'password_hash'");
  return row ? row.value : null;
}

export async function createToken(): Promise<string> {
  const token = b64(crypto.getRandomValues(new Uint8Array(32))).replace(/[+/=]/g, "");
  await execute("INSERT INTO login_tokens (token, created_at) VALUES (?, ?)", [token, Date.now()]);
  return token;
}

export async function tokenIsValid(token: string | undefined): Promise<boolean> {
  if (!token) return false;
  const row = await queryFirst("SELECT token, created_at FROM login_tokens WHERE token = ?", [token]);
  if (!row) return false;
  const created = (row as { created_at: number }).created_at;
  return Date.now() - created < MAX_AGE * 1000;
}

export async function revokeToken(token: string): Promise<void> {
  await execute("DELETE FROM login_tokens WHERE token = ?", [token]);
}

export function readCookie(request: Request, name: string): string | undefined {
  const header = request.headers.get("cookie") || "";
  for (const part of header.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return v.join("=");
  }
  return undefined;
}

export function sessionCookie(request: Request, token: string, maxAge = MAX_AGE): string {
  const secure = new URL(request.url).protocol === "https:" ? "; Secure" : "";
  return `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}

export async function requireUser(request: Request): Promise<boolean> {
  return tokenIsValid(readCookie(request, COOKIE));
}

export function unauthorized(): Response {
  return Response.json({ error: "Sign in first" }, { status: 401 });
}
