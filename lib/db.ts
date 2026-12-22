import { env } from "cloudflare:workers";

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

export async function queryAll<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
  const r = await db().prepare(sql).bind(...params).all<T>();
  return r.results;
}

export async function queryFirst<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T | null> {
  return db().prepare(sql).bind(...params).first<T>();
}

export async function execute(sql: string, params: unknown[] = []): Promise<void> {
  await db().prepare(sql).bind(...params).run();
}
