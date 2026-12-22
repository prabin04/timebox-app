import { execute } from "@/lib/db";
import { requireUser, unauthorized } from "@/lib/auth";

type Ctx = { params: Promise<{ id: string }> };

// Corrects a logged session's length (in seconds).
export async function PATCH(request: Request, { params }: Ctx) {
  if (!(await requireUser(request))) return unauthorized();
  const { id } = await params;
  const { seconds } = (await request.json()) as { seconds?: number };
  if (typeof seconds !== "number" || !Number.isFinite(seconds) || seconds < 60 || seconds > 24 * 3600) {
    return Response.json({ error: "Length must be between 1 minute and 24 hours" }, { status: 400 });
  }
  await execute("UPDATE sessions SET seconds = ? WHERE id = ?", [Math.round(seconds), id]);
  return Response.json({ ok: true });
}

export async function DELETE(request: Request, { params }: Ctx) {
  if (!(await requireUser(request))) return unauthorized();
  const { id } = await params;
  await execute("DELETE FROM sessions WHERE id = ?", [id]);
  return Response.json({ ok: true });
}
