import { createToken, sessionCookie, storedHash, verifyPassword } from "@/lib/auth";

export async function POST(request: Request) {
  const { password } = (await request.json().catch(() => ({}))) as { password?: string };
  const stored = await storedHash();
  if (!stored) return Response.json({ error: "Set a password first" }, { status: 409 });
  if (!password || !(await verifyPassword(password, stored))) {
    return Response.json({ error: "Wrong password" }, { status: 401 });
  }
  const token = await createToken();
  return Response.json({ ok: true }, { headers: { "Set-Cookie": sessionCookie(request, token) } });
}
