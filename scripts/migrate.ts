import { migrate } from "drizzle-orm/libsql/migrator";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { loadEnvConfig } = require("@next/env") as typeof import("@next/env");
loadEnvConfig(process.cwd());

// Import after env is loaded so TURSO_DATABASE_URL / DATABASE_PATH are visible.
const { getDb } = await import("../db");
const { getDatabaseConfig } = await import("../db/config");

await migrate(getDb(), { migrationsFolder: "./drizzle" });
const target = getDatabaseConfig().url.startsWith("file:") ? "Local SQLite" : "Turso";
console.log(`${target} database is up to date.`);
