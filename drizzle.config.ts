import { defineConfig } from "drizzle-kit";
import { createRequire } from "node:module";
import { getDatabaseConfig } from "./db/config";

const require = createRequire(import.meta.url);
const { loadEnvConfig } = require("@next/env") as typeof import("@next/env");
loadEnvConfig(process.cwd());

export default defineConfig({
  out: "./drizzle",
  schema: "./db/schema.ts",
  dialect: "turso",
  dbCredentials: getDatabaseConfig(),
});
