import { afterAll } from "bun:test";
import { db, schema } from "../../packages/database/src";

/**
 * Swap the shared drizzle instance's query methods for an in-memory fake, so route handlers can
 * be called without a database. The methods are patched on the object itself, so every module
 * that already imported `db` sees the fake no matter which test file loaded it first; they are
 * restored after the file. Raw SQL throws so nothing can slip through to a real server.
 * Writes report `affectedRows` 0 unless `options.affectedRows` says otherwise.
 */
export function useFakeDb(rowsFor: (table: unknown) => any[], options: { affectedRows?: (kind: string, table: unknown) => number } = {}) {
  const writes: Array<{ kind: string; table: unknown; data?: unknown }> = [];
  const chain = () => {
    const query: any = {};
    let table: unknown;
    for (const method of ["where", "limit", "orderBy", "groupBy", "leftJoin", "innerJoin", "offset", "as", "for"]) query[method] = () => query;
    query.from = (value: unknown) => { table = value; return query; };
    const run = () => Promise.resolve().then(() => rowsFor(table));
    query.then = (resolve: (value: any[]) => unknown, reject: (error: unknown) => unknown) => run().then(resolve, reject);
    query.catch = (reject: (error: unknown) => unknown) => run().catch(reject);
    return query;
  };
  const write = (kind: string) => (table: unknown) => {
    const entry: { kind: string; table: unknown; data?: unknown } = { kind, table };
    writes.push(entry);
    const query: any = {};
    for (const method of ["where", "onDuplicateKeyUpdate"]) query[method] = () => query;
    for (const method of ["values", "set"]) query[method] = (data: unknown) => { entry.data = data; return query; };
    const run = () => Promise.resolve([{ affectedRows: options.affectedRows?.(kind, table) ?? 0 }]);
    query.then = (resolve: (value: unknown) => unknown, reject?: (error: unknown) => unknown) => run().then(resolve, reject);
    query.catch = (reject: (error: unknown) => unknown) => run().catch(reject);
    return query;
  };
  const fake: Record<string, unknown> = {
    select: () => chain(),
    selectDistinct: () => chain(),
    insert: write("insert"),
    update: write("update"),
    delete: write("delete"),
    execute: () => { throw new Error("raw SQL is not available in fake-db tests"); },
    transaction: async (fn: (tx: unknown) => unknown) => fn(db),
  };
  const original: Record<string, unknown> = {};
  for (const key of Object.keys(fake)) {
    original[key] = (db as any)[key];
    (db as any)[key] = fake[key];
  }
  afterAll(() => {
    for (const key of Object.keys(original)) (db as any)[key] = original[key];
  });
  return { writes, schema };
}
