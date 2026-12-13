import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { getDatabaseConfig } from "./config";
import * as schema from "./schema";

function createDatabase() {
  const config = getDatabaseConfig();
  const client = createClient(config);
  if (config.url.startsWith("file:")) {
    // Local file only: these pragmas are not supported over the Turso network protocol.
    void client.execute("PRAGMA journal_mode = WAL").catch(() => {});
    void client.execute("PRAGMA busy_timeout = 5000").catch(() => {});
  }
  return drizzle({ client, schema });
}

const globalForDatabase = globalThis as typeof globalThis & {
  commitWatchDatabase?: ReturnType<typeof createDatabase>;
};

export function getDb() {
  globalForDatabase.commitWatchDatabase ??= createDatabase();
  return globalForDatabase.commitWatchDatabase;
}
