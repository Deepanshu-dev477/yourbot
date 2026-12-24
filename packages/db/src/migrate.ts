import { config } from "dotenv";
import { resolve } from "node:path";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";

config({ path: resolve(import.meta.dirname, "../../../.env") });

// Migrations run as the schema owner (unpooled URL), never as the app role.
const url = process.env.DATABASE_URL_UNPOOLED;
if (!url) throw new Error("DATABASE_URL_UNPOOLED is not set");

const client = postgres(url, { max: 1 });
await migrate(drizzle(client), { migrationsFolder: resolve(import.meta.dirname, "../migrations") });
await client.end();
console.info("Migrations applied");
