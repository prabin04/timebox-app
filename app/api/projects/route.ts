import { execute } from "@/lib/db";
import { requireUser, unauthorized } from "@/lib/auth";

export async function POST(request: Request) {
  if (!(await requireUser(request))) return unauthorized();
  const { id, name } = (await request.json()) as { id: string; name: string };
  const clean = (name || "").trim().slice(0, 60);
  if (!id || !clean) return Response.json({ error: "Name required" }, { status: 400 });
  await execute("INSERT INTO projects (id, name, created_at) VALUES (?, ?, ?)", [id, clean, Date.now()]);
  return Response.json({ ok: true });
}
