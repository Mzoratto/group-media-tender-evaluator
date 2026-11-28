import { getTenderSetup } from "@/db/queries/tender-setup";

/** The saved draft brief as a markdown file (slice 08). */
export async function GET(_request: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  const { id } = await ctx.params;
  const setup = await getTenderSetup(id);
  if (!setup?.brief.markdown) return new Response("No draft brief for this tender yet.", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  return new Response(setup.brief.markdown, {
    headers: {
      "Content-Type": "text/markdown; charset=utf-8",
      "Content-Disposition": `attachment; filename="${setup.reference}-brief.md"`,
      "Cache-Control": "no-store",
    },
  });
}
