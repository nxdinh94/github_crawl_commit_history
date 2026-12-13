import { mkdirSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

export type DatabaseConfig = { url: string; authToken?: string };

/**
 * Uses Turso when TURSO_DATABASE_URL is set (required on Vercel, whose filesystem
 * is not persistent). Otherwise falls back to a local SQLite file at DATABASE_PATH.
 */
export function getDatabaseConfig(): DatabaseConfig {
  const tursoUrl = process.env.TURSO_DATABASE_URL?.trim();
  if (tursoUrl) return { url: tursoUrl, authToken: process.env.TURSO_AUTH_TOKEN?.trim() || undefined };

  const databasePath = path.resolve(/*turbopackIgnore: true*/ process.env.DATABASE_PATH || "data/commit-watch.sqlite");
  mkdirSync(path.dirname(databasePath), { recursive: true });
  return { url: pathToFileURL(databasePath).href };
}
