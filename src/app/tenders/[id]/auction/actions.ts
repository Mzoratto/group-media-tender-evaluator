"use server";

import { revalidatePath } from "next/cache";
import { addParticipant, AuctionInputError, closeAuction, createAuction, recordRound } from "@/db/mutations/auction";
import { bidField } from "@/domain/auction";
import { getCurrentUser } from "@/lib/current-user";
import { submitted, type FormState } from "@/lib/form-state";

// E-auction log actions (slice 12). Validation and the procurement-role check run in the mutations, so no route
// around them exists; field errors come back by form field name.

async function actor() {
  const user = await getCurrentUser();
  return { id: user.id, name: user.name, role: user.role };
}

function failed(error: unknown, values?: Record<string, string>): FormState {
  if (error instanceof AuctionInputError) return { status: "error", errors: error.errors, values };
  return { status: "error", message: error instanceof Error ? error.message : "Nothing was saved.", values };
}

const text = (formData: FormData, name: string) => String(formData.get(name) ?? "");

export async function createAuctionAction(tenderId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const values = submitted(formData, ["lot", "currency", "heldOn"]);
  try {
    const a = await actor();
    await createAuction(tenderId, { lot: values.lot, currency: values.currency, heldOn: values.heldOn }, a);
    revalidatePath(`/tenders/${tenderId}`, "layout");
    return { status: "saved", message: `Auction recorded as a draft, saved as ${a.name}.` };
  } catch (error) {
    return failed(error, values);
  }
}

export type AuctionTarget = { tenderId: string; auctionId: string };

export async function addParticipantAction(target: AuctionTarget, _prev: FormState, formData: FormData): Promise<FormState> {
  const agencyId = text(formData, "agencyId");
  if (!agencyId) return { status: "error", errors: { agencyId: "Choose an agency." } };
  try {
    const a = await actor();
    await addParticipant(target.auctionId, agencyId, a);
    revalidatePath(`/tenders/${target.tenderId}`, "layout");
    return { status: "saved", message: `Participant added, saved as ${a.name}.` };
  } catch (error) {
    return failed(error);
  }
}

export async function recordRoundAction(
  target: AuctionTarget & { participantIds: string[] },
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const names = target.participantIds.flatMap((id) => [bidField(id, "amount"), bidField(id, "note")]);
  const values = submitted(formData, ["round", ...names]);
  const round = Number(values.round);
  try {
    const a = await actor();
    const bids = target.participantIds.map((id) => ({ participantId: id, amount: values[bidField(id, "amount")], note: values[bidField(id, "note")] }));
    const { changed } = await recordRound(target.auctionId, round, bids, a);
    revalidatePath(`/tenders/${target.tenderId}`, "layout");
    return changed ? { status: "saved", message: `Round ${round} saved as ${a.name}.` } : { status: "unchanged", message: "No change." };
  } catch (error) {
    return failed(error, values);
  }
}

export async function closeAuctionAction(target: AuctionTarget): Promise<FormState> {
  try {
    const a = await actor();
    await closeAuction(target.auctionId, a);
    revalidatePath(`/tenders/${target.tenderId}`, "layout");
    return { status: "saved", message: `Auction closed by ${a.name}. It is now read-only.` };
  } catch (error) {
    return failed(error);
  }
}
