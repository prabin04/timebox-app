import { createToken, hashPassword, isSetUp, sessionCookie } from "@/lib/auth";
import { execute } from "@/lib/db";

// First run only: sets the owner's password. Refused once a password exists.
export async function POST(request: Request) {
  if (await isSetUp()) return Response.json({ error: "Already set up" }, { status: 409 });
  const { password } = (await request.json().catch(() => ({}))) as { password?: string };
  if (!password || password.length < 8) {
    return Response.json({ error: "Use at least 8 characters" }, { status: 400 });
  }
  await execute("INSERT INTO settings (key, value) VALUES ('password_hash', ?)", [await hashPassword(password)]);
  const token = await createToken();
  return Response.json({ ok: true }, { headers: { "Set-Cookie": sessionCookie(request, token) } });
}
