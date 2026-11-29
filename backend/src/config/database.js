import pg from "pg";
import { env } from "./env.js";

const { Pool } = pg;

const databaseUrl = env.databaseUrl || undefined;

function hostOf(url) {
  if (!url) return "";
  try {
    return new URL(url).hostname;
  } catch {
    throw new Error(
      "DATABASE_URL is not a valid connection string. Expected postgresql://user:password@host:5432/database",
    );
  }
}

const databaseHost = hostOf(databaseUrl);
const isLocalDatabase = ["localhost", "127.0.0.1", "::1"].includes(databaseHost);

// Hosted PostgreSQL providers (Render, Supabase, Neon) use TLS. Local
// Docker/PostgreSQL development connections stay plain. DATABASE_SSL=false or
// =true overrides the automatic choice.
const sslSetting = (process.env.DATABASE_SSL || "").toLowerCase();
const useSsl = sslSetting === "true" ? true
  : sslSetting === "false" ? false
    : Boolean(databaseUrl) && !isLocalDatabase;

export const pool = new Pool({
  connectionString: databaseUrl,
  ssl: useSsl ? { rejectUnauthorized: false } : undefined,
});

pool.on("error", (error) => {
  console.error("Unexpected PostgreSQL pool error:", error);
});
