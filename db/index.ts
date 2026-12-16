import "server-only";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

export type Database = NodePgDatabase<typeof schema>;

declare global {
  var __gymPgPool: Pool | undefined;
}

function createPool(): Pool {
  const connectionString =
    process.env.NODE_ENV === "test"
      ? (process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL)
      : process.env.DATABASE_URL;

  if (!connectionString) {
    throw new Error(
      "DATABASE_URL (or TEST_DATABASE_URL in test mode) must be set.",
    );
  }

  return new Pool({
    connectionString,
    max: 10,
  });
}

export const pool: Pool = globalThis.__gymPgPool ?? createPool();

if (process.env.NODE_ENV !== "production") {
  globalThis.__gymPgPool = pool;
}

export const db: Database = drizzle(pool, { schema });

export async function closeDb(): Promise<void> {
  await pool.end();
  globalThis.__gymPgPool = undefined;
}
