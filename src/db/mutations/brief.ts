import { eq } from "drizzle-orm";
import { db } from "@/db";
import { recordChanges, type Actor } from "@/db/audit";
import { getTenderSetup } from "@/db/queries/tender-setup";
import { tenders } from "@/db/schema";
import { renderBrief } from "@/domain/brief-template";

// The draft brief (slice 08, D9): generated from the fixed template, then edited by the buyer. Both audited.

/** `overwrite`: the buyer confirmed replacing a draft they edited. */
export async function generateBrief(tenderId: string, actor: Actor, overwrite: boolean): Promise<{ ok: true } | { ok: false; confirm: true }> {
  const setup = await getTenderSetup(tenderId);
  if (!setup) throw new Error("This tender does not exist.");
  const markdown = renderBrief(setup, setup.type);
  return db.transaction(async (tx) => {
    const [row] = await tx.select({ markdown: tenders.briefMarkdown, edited: tenders.briefEdited }).from(tenders).where(eq(tenders.id, tenderId)).for("update");
    if (!row) throw new Error("This tender does not exist.");
    if (row.edited && !overwrite) return { ok: false as const, confirm: true as const };
    await tx.update(tenders).set({ briefMarkdown: markdown, briefGeneratedAt: new Date(), briefEdited: false }).where(eq(tenders.id, tenderId));
    await recordChanges(tx, actor, [
      { tenderId, entity: "tender", entityId: tenderId, field: "brief_markdown", oldValue: row.markdown, newValue: markdown, note: "Generated from the template" },
    ]);
    return { ok: true as const };
  });
}

/** The buyer's edit. Returns whether anything changed. */
export async function saveBrief(tenderId: string, markdown: string, actor: Actor): Promise<{ changed: boolean }> {
  return db.transaction(async (tx) => {
    const [row] = await tx.select({ markdown: tenders.briefMarkdown }).from(tenders).where(eq(tenders.id, tenderId)).for("update");
    if (!row) throw new Error("This tender does not exist.");
    if (row.markdown === markdown) return { changed: false };
    await tx.update(tenders).set({ briefMarkdown: markdown, briefEdited: true }).where(eq(tenders.id, tenderId));
    await recordChanges(tx, actor, [{ tenderId, entity: "tender", entityId: tenderId, field: "brief_markdown", oldValue: row.markdown, newValue: markdown }]);
    return { changed: true };
  });
}
