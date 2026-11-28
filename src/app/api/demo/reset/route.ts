import { createHash, timingSafeEqual } from "node:crypto";
import { withVerifiedSsl } from "@/db/ssl";
import { resetDemo } from "../../../../../seed/reset";

// The demo reset for a scheduler (slice 13, D25): GET /api/demo/reset with `Authorization: Bearer <CRON_SECRET>`.
// Answers 404 to every other request, and when CRON_SECRET is unset (the default), so it is not advertised.
// Resets this deployment's own database (DATABASE_URL_UNPOOLED). Logs only counts.

/** The reset re-runs the seed (about 10 s on Neon); hosts with function time limits honour this. */
export const maxDuration = 60;

const notFound = () => new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });

/** Constant-time: both sides hashed to the same length first, so neither their length nor their content leaks. */
function authorized(header: string | null, secret: string): boolean {
  const sent = header?.startsWith("Bearer ") ? header.slice("Bearer ".length) : "";
  const digest = (s: string) => createHash("sha256").update(s).digest();
  return timingSafeEqual(digest(sent), digest(secret)) && sent.length > 0;
}

export async function GET(request: Request): Promise<Response> {
  const secret = process.env.CRON_SECRET;
  if (!secret || !authorized(request.headers.get("authorization"), secret)) return notFound();
  const direct = process.env.DATABASE_URL_UNPOOLED;
  if (!direct) {
    console.error("demo reset: DATABASE_URL_UNPOOLED is not set");
    return new Response("Reset failed", { status: 500 });
  }
  try {
    const summary = await resetDemo(withVerifiedSsl(direct));
    console.log(`demo reset done: ${Object.entries(summary).map(([k, v]) => `${v} ${k}`).join(", ")}`);
    return Response.json({ ok: true, ...summary }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("demo reset failed:", error instanceof Error ? error.name : typeof error);
    return new Response("Reset failed; nothing was changed", { status: 500 });
  }
}
