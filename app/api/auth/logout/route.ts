import { COOKIE, readCookie, revokeToken, sessionCookie } from "@/lib/auth";

export async function POST(request: Request) {
  const token = readCookie(request, COOKIE);
  if (token) await revokeToken(token);
  return Response.json({ ok: true }, { headers: { "Set-Cookie": sessionCookie(request, "", 0) } });
}
