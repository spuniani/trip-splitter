// Applies pending database migrations. Runs before every Vercel build.
import { existsSync } from "node:fs";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";

if (existsSync(".env")) process.loadEnvFile(".env");

// Migrations need a direct connection; Neon provides one alongside the pooled URL.
const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL is not set. On Vercel, connect a Neon database, then redeploy.");
  process.exit(1);
}

const client = new pg.Client({ connectionString: url });
await client.connect();
try {
  // Two deploys at once must not run the same migration twice.
  await client.query("select pg_advisory_lock(727401)");
  await migrate(drizzle(client), { migrationsFolder: "drizzle" });
  console.log("Database is up to date.");
} finally {
  await client.end();
}
