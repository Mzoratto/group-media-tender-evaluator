import { sql } from "drizzle-orm";
import { connection } from "next/server";
import { db } from "@/db";

// Liveness of the database connection. Errors are logged on the server only, never returned.
export async function GET() {
  await connection();
  const started = performance.now();
  let ok = false;
  try {
    await db.execute(sql`select 1`);
    ok = true;
  } catch (error) {
    console.error("db health check failed", error);
  }
  return Response.json(
    { ok, latencyMs: Math.round(performance.now() - started) },
    { status: ok ? 200 : 503 },
  );
}
