import { execute, queryAll } from "./db";

export type Item = {
  id: string; projectId: string; type: "task" | "meeting"; title: string;
  status: "todo" | "doing" | "done"; created: number; due: string; repeat: "" | "daily" | "weekly" | "monthly";
  plannedFor: string; important: boolean; time: string; lastDone: string; spawned: boolean; order: number | null;
};
export type Project = { id: string; name: string; created: number };
export type Session = { id: string; projectId: string; itemId: string | null; start: number; seconds: number };

type ItemRow = {
  id: string; project_id: string; type: string; title: string; status: string; created_at: number; due: string;
  repeat: string; planned_for: string; important: number; time: string; last_done: string; spawned: number; sort_order: number | null;
};

export const toItem = (r: ItemRow): Item => ({
  id: r.id, projectId: r.project_id, type: r.type as Item["type"], title: r.title, status: r.status as Item["status"],
  created: r.created_at, due: r.due, repeat: r.repeat as Item["repeat"], plannedFor: r.planned_for,
  important: !!r.important, time: r.time, lastDone: r.last_done, spawned: !!r.spawned, order: r.sort_order,
});

export async function loadAll() {
  const [projects, items, sessions] = await Promise.all([
    queryAll<{ id: string; name: string; created_at: number }>("SELECT id, name, created_at FROM projects ORDER BY created_at"),
    queryAll<ItemRow>("SELECT * FROM items"),
    queryAll<{ id: string; project_id: string; item_id: string | null; started_at: number; seconds: number }>(
      "SELECT id, project_id, item_id, started_at, seconds FROM sessions"),
  ]);
  return {
    projects: projects.map((p): Project => ({ id: p.id, name: p.name, created: p.created_at })),
    items: items.map(toItem),
    sessions: sessions.map((s): Session => ({ id: s.id, projectId: s.project_id, itemId: s.item_id, start: s.started_at, seconds: s.seconds })),
  };
}

// Fields a client may change on an item, mapped to column names.
const ITEM_COLUMNS: Record<string, string> = {
  projectId: "project_id", type: "type", title: "title", status: "status", due: "due", repeat: "repeat",
  plannedFor: "planned_for", important: "important", time: "time", lastDone: "last_done", spawned: "spawned", order: "sort_order",
};

export function itemPatch(body: Record<string, unknown>): { sets: string; values: unknown[] } {
  const sets: string[] = [];
  const values: unknown[] = [];
  for (const [key, col] of Object.entries(ITEM_COLUMNS)) {
    if (!(key in body)) continue;
    let v = body[key];
    if (typeof v === "boolean") v = v ? 1 : 0;
    sets.push(`${col} = ?`);
    values.push(v ?? null);
  }
  return { sets: sets.join(", "), values };
}

export async function insertItem(it: Item) {
  await execute(
    `INSERT INTO items (id, project_id, type, title, status, created_at, due, repeat, planned_for, important, time, last_done, spawned, sort_order)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [it.id, it.projectId, it.type, it.title, it.status, it.created, it.due, it.repeat, it.plannedFor,
     it.important ? 1 : 0, it.time, it.lastDone, it.spawned ? 1 : 0, it.order],
  );
}
