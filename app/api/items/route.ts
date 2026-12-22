import { requireUser, unauthorized } from "@/lib/auth";
import { insertItem, Item } from "@/lib/records";

export async function POST(request: Request) {
  if (!(await requireUser(request))) return unauthorized();
  const body = (await request.json()) as Partial<Item>;
  if (!body.id || !body.projectId || !body.title?.trim()) {
    return Response.json({ error: "Title and project required" }, { status: 400 });
  }
  await insertItem({
    id: body.id, projectId: body.projectId, type: body.type === "meeting" ? "meeting" : "task",
    title: body.title.trim().slice(0, 140), status: "todo", created: Date.now(), due: body.due || "",
    repeat: (body.repeat as Item["repeat"]) || "", plannedFor: body.plannedFor || "", important: !!body.important,
    time: body.time || "", lastDone: "", spawned: false, order: null,
  });
  return Response.json({ ok: true });
}
