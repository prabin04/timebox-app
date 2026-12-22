import { COOKIE, isSetUp, readCookie, tokenIsValid } from "@/lib/auth";

export async function GET(request: Request) {
  const setUp = await isSetUp();
  const signedIn = await tokenIsValid(readCookie(request, COOKIE));
  return Response.json({ setUp, signedIn });
}
