import { env } from "cloudflare:workers";
import { SCHEMA } from "./schema";

// Minimal typing for the D1 methods this app uses.
export interface D1Like {
  prepare(sql: string): {
    bind(...values: unknown[]): {
      all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
      first<T = Record<string, unknown>>(): Promise<T | null>;
      run(): Promise<unknown>;
    };
  };
  batch(statements: unknown[]): Promise<unknown>;
}

export function db(): D1Like {
  return (env as unknown as { DB: D1Like }).DB;
}

// Creates the tables once per worker instance, so a fresh database (local or new) works without a manual step.
let schemaReady: Promise<void> | null = null;
function ready(): Promise<void> {
  if (!schemaReady) {
    schemaReady = (async () => {
      for (const sql of SCHEMA) await db().prepare(sql).bind().run();
    })().catch((e) => { schemaReady = null; throw e; });
  }
  return schemaReady;
}

export async function queryAll<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
  await ready();
  const r = await db().prepare(sql).bind(...params).all<T>();
  return r.results;
}

export async function queryFirst<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T | null> {
  await ready();
  return db().prepare(sql).bind(...params).first<T>();
}

export async function execute(sql: string, params: unknown[] = []): Promise<void> {
  await ready();
  await db().prepare(sql).bind(...params).run();
}
