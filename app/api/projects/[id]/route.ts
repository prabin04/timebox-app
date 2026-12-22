import { execute } from "@/lib/db";
import { requireUser, unauthorized } from "@/lib/auth";

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, { params }: Ctx) {
  if (!(await requireUser(request))) return unauthorized();
  const { id } = await params;
  const { name } = (await request.json()) as { name?: string };
  const clean = (name || "").trim().slice(0, 60);
  if (!clean) return Response.json({ error: "Name required" }, { status: 400 });
  await execute("UPDATE projects SET name = ? WHERE id = ?", [clean, id]);
  return Response.json({ ok: true });
}

// Deletes the project with its items and sessions.
export async function DELETE(request: Request, { params }: Ctx) {
  if (!(await requireUser(request))) return unauthorized();
  const { id } = await params;
  await execute("DELETE FROM sessions WHERE project_id = ?", [id]);
  await execute("DELETE FROM items WHERE project_id = ?", [id]);
  await execute("DELETE FROM projects WHERE id = ?", [id]);
  return Response.json({ ok: true });
}
