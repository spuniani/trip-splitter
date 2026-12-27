import "server-only";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

const globals = globalThis as unknown as { db?: NodePgDatabase<typeof schema> };

/** Connects on first use, so `next build` works without a database. */
export function getDb() {
  if (!globals.db) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) throw new Error("DATABASE_URL is not set");
    const pool = new Pool({ connectionString, max: 5, idleTimeoutMillis: 5_000 });
    // Neon closes idle connections when it sleeps; without a listener that would crash the app.
    pool.on("error", () => console.error("An idle database connection was closed"));
    globals.db = drizzle(pool, { schema });
  }
  return globals.db;
}
