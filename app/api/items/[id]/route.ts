import { execute, queryFirst } from "@/lib/db";
import { requireUser, unauthorized } from "@/lib/auth";
import { itemPatch } from "@/lib/records";

type Ctx = { params: Promise<{ id: string }> };

// Partial update: only the fields sent are changed.
export async function PATCH(request: Request, { params }: Ctx) {
  if (!(await requireUser(request))) return unauthorized();
  const { id } = await params;
  const body = (await request.json()) as Record<string, unknown>;
  if (typeof body.title === "string") body.title = body.title.trim().slice(0, 140);
  const { sets, values } = itemPatch(body);
  if (!sets) return Response.json({ ok: true });
  await execute(`UPDATE items SET ${sets} WHERE id = ?`, [...values, id]);
  // A task moved to another project takes its logged time with it.
  if (typeof body.projectId === "string") {
    await execute("UPDATE sessions SET project_id = ? WHERE item_id = ?", [body.projectId, id]);
  }
  return Response.json({ ok: true });
}

export async function DELETE(request: Request, { params }: Ctx) {
  if (!(await requireUser(request))) return unauthorized();
  const { id } = await params;
  const exists = await queryFirst("SELECT id FROM items WHERE id = ?", [id]);
  if (!exists) return Response.json({ ok: true });
  await execute("DELETE FROM sessions WHERE item_id = ?", [id]);
  await execute("DELETE FROM items WHERE id = ?", [id]);
  return Response.json({ ok: true });
}
