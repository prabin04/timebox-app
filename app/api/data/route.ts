import { loadAll } from "@/lib/records";
import { requireUser, unauthorized } from "@/lib/auth";

export async function GET(request: Request) {
  if (!(await requireUser(request))) return unauthorized();
  return Response.json(await loadAll());
}
