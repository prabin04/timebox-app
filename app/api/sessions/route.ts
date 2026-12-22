import { execute } from "@/lib/db";
import { requireUser, unauthorized } from "@/lib/auth";

// Logs a finished timer session. Sessions under 5 seconds are not logged.
export async function POST(request: Request) {
  if (!(await requireUser(request))) return unauthorized();
  const s = (await request.json()) as { id: string; projectId: string; itemId: string | null; start: number; seconds: number };
  if (!s.id || !s.projectId || s.seconds < 5) return Response.json({ logged: false });
  await execute(
    "INSERT INTO sessions (id, project_id, item_id, started_at, seconds) VALUES (?, ?, ?, ?, ?)",
    [s.id, s.projectId, s.itemId, s.start, Math.round(s.seconds)],
  );
  return Response.json({ logged: true });
}
