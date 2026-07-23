import { Pool } from "pg";

export function createPipelinePool(): Pool {
  const connectionString = process.env.SUPABASE_DB_URL;
  if (!connectionString) {
    throw new Error(
      "SUPABASE_DB_URL is not set. Copy .env.example to .env.local and fill it in.",
    );
  }
  return new Pool({ connectionString, ssl: { rejectUnauthorized: false } });
}

/** Splits an array into fixed-size batches. */
export function batch<T>(items: T[], size: number): T[][] {
  const batches: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    batches.push(items.slice(i, i + size));
  }
  return batches;
}
