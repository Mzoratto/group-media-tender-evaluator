import { getBlinding } from "@/db/queries/blinding";
import { checkOfferTarget, createOfferFromExtraction, type CreateOfferInput, type OfferTarget } from "@/db/mutations/create-offer";
import { recordLlmCalls } from "@/db/mutations/llm-calls";
import { getOfferReview } from "@/db/queries/offers";
import { getTenderHeader } from "@/db/queries/tenders";
import type { RequestedTerms } from "@/domain/flags";
import type { ExtractedDocument } from "@/domain/quote-check";
import { checkExtractedText, checkPastedText, checkUploadFile, MAGIC_BYTES, MAX_UPLOAD_BYTES } from "@/domain/upload-rules";
import { extractText } from "@/extract";
import { getLlmProvider, LiveModeOff, RateLimited, reserveLlmCalls } from "@/llm";
import { LlmProviderError, ModelNotAccepted } from "@/llm/anthropic";
import { llmModels } from "@/llm/config";
import { extractOffer } from "@/llm/extraction";
import { metered, type LlmCall } from "@/llm/metered";
import type { LlmProvider } from "@/llm/provider";
import { getCurrentUser } from "@/lib/current-user";
import { getLlmMode } from "@/lib/mode";
import { todayInPrague } from "@/lib/today";
import { BLIND_ADD_REFUSAL, type StepId, type UploadEvent } from "../events";

// Live upload (slice 09): validate, read the text locally, two LLM calls, quote checks, save as pending. Progress is
// streamed as newline-delimited JSON so the form can mark each step done as it finishes. A route handler reads the
// multipart body itself, so the 1 MB server action body limit does not apply. The key and the document text are
// never logged.

const encoder = new TextEncoder();
const line = (event: UploadEvent): Uint8Array<ArrayBuffer> => encoder.encode(`${JSON.stringify(event)}\n`);
const HEADERS = { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" };

/** A request refused before anything ran: one error event. */
function refuse(message: string, field?: string): Response {
  return new Response(line({ type: "error", message, field }), { headers: HEADERS });
}

/** What the user is shown when a step fails; anything unexpected is logged by name only (messages may hold data). */
function errorMessage(error: unknown): string {
  if (error instanceof ModelNotAccepted) return `Model not accepted: ${error.message}. Check LLM_MODEL and LLM_MODEL_FLAGS.`;
  if (error instanceof LlmProviderError || error instanceof RateLimited || error instanceof LiveModeOff) return error.message;
  if (error instanceof Error && error.name === "Error" && !("cause" in error && error.cause)) return error.message;
  console.error("offer upload failed:", error instanceof Error ? error.name : typeof error);
  return "Something went wrong; nothing was saved. Try again.";
}

type Parsed = { target: Omit<CreateOfferInput, "receivedOn" | "source" | "document">; source: "upload" | "paste"; file: File | null; text: string };

function parseForm(tenderId: string, form: FormData): Parsed | { error: string; field: string } {
  const agencyChoice = String(form.get("agency") ?? "");
  if (!agencyChoice) return { error: "Choose the agency, or add a new one.", field: "agency" };
  const agency: CreateOfferInput["agency"] =
    agencyChoice === "new"
      ? {
          kind: "new",
          name: String(form.get("newName") ?? ""),
          scope: form.get("newScope") === "local" ? "local" : "group",
          homeCountry: String(form.get("newHome") ?? "") || null,
        }
      : { kind: "existing", id: agencyChoice };
  const countries = form.getAll("countries").map(String);
  const source = form.get("source") === "paste" ? "paste" : "upload";
  const file = form.get("file");
  return {
    target: { tenderId, agency, countries },
    source,
    file: file instanceof File && file.size > 0 ? file : null,
    text: String(form.get("text") ?? ""),
  };
}

export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  const { id } = await ctx.params;
  const { mode, missing } = getLlmMode();
  if (mode !== "live") return refuse(`Live mode is off. It needs: ${missing.join(", ")}`);
  const tender = await getTenderHeader(id);
  if (!tender) return refuse("This tender does not exist.");
  if ((await getBlinding(id)).viewerBlinded) return refuse(BLIND_ADD_REFUSAL);

  // The body is read in full by formData(); refuse an oversized upload before reading it (form overhead allowed).
  if (Number(request.headers.get("content-length") ?? 0) > MAX_UPLOAD_BYTES + 1024 * 1024) return refuse("The file is too large. The limit is 10 MB.", "file");
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return refuse("The form could not be read. Reload the page and try again.");
  }
  const parsed = parseForm(id, form);
  if ("error" in parsed) return refuse(parsed.error, parsed.field);

  // Everything checkable without spending a call is checked first.
  let fileName: string;
  let readInput: () => Promise<ExtractedDocument>;
  if (parsed.source === "upload") {
    const file = parsed.file;
    if (!file) return refuse("Choose a PDF, DOCX or XLSX file, or paste the text.", "file");
    const head = new Uint8Array(await file.slice(0, MAGIC_BYTES).arrayBuffer());
    const checked = checkUploadFile({ name: file.name, size: file.size, head });
    if (!checked.ok) return refuse(checked.error, "file");
    fileName = file.name;
    readInput = async () => extractText({ name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) });
  } else {
    const checked = checkPastedText(parsed.text);
    if (!checked.ok) return refuse(checked.error, "text");
    fileName = "Pasted text";
    readInput = () => extractText({ name: "pasted.txt", bytes: encoder.encode(checked.value) });
  }
  let target: OfferTarget;
  try {
    target = await checkOfferTarget(parsed.target);
  } catch (error) {
    return refuse(errorMessage(error));
  }
  let job: Job;
  try {
    job = {
      tenderId: id,
      terms: { requestedPaymentDays: tender.requestedPaymentDays, maxNoticeDays: tender.maxNoticeDays, auditRightsRequired: tender.auditRightsRequired },
      input: { ...parsed.target, countries: target.countries, receivedOn: todayInPrague(), source: parsed.source },
      fileName,
      readInput,
      provider: getLlmProvider(),
      models: llmModels(),
      actor: await getCurrentUser(),
    };
  } catch (error) {
    return refuse(errorMessage(error));
  }

  const stream = new ReadableStream<Uint8Array>({
    // Not awaited: the work runs while the response streams; each event is sent as soon as it happens.
    start: (controller) => void runUpload(job, controller),
  });
  return new Response(stream, { headers: HEADERS });
}

type Job = {
  tenderId: string;
  terms: RequestedTerms;
  input: Omit<CreateOfferInput, "document">;
  fileName: string;
  readInput: () => Promise<ExtractedDocument>;
  provider: LlmProvider;
  models: { fields: string; flags: string };
  actor: { id: string; name: string };
};

async function runUpload(job: Job, controller: ReadableStreamDefaultController<Uint8Array>): Promise<void> {
  const send = (event: UploadEvent) => {
    try {
      controller.enqueue(line(event));
    } catch {
      // The page went away; the work still completes and the offer is saved.
    }
  };
  const step = (id: StepId, status: "active" | "done") => send({ type: "step", id, status });
  send({
    type: "steps",
    steps: [
      { id: "text", label: "Extracting text…" },
      { id: "fields", label: `Extracting fields (${job.models.fields})…` },
      { id: "flags", label: `Checking contract terms (${job.models.flags})…` },
      { id: "quotes", label: "Checking quotes…" },
      { id: "save", label: "Saving the offer for review…" },
    ],
  });
  // Every call that used tokens, recorded with the offer once it is saved, or unlinked if the upload fails.
  const calls: LlmCall[] = [];
  let recorded = false;
  try {
    step("text", "active");
    let doc: ExtractedDocument;
    try {
      doc = await job.readInput();
    } catch (error) {
      console.error("offer upload: text extraction failed:", error instanceof Error ? error.name : typeof error);
      throw new Error(`The text of ${job.fileName} could not be read. Check that the file opens, or paste the text instead.`);
    }
    const size = checkExtractedText(doc.blocks);
    if (!size.ok) throw new Error(size.error);
    step("text", "done");

    reserveLlmCalls(2);
    // Marks each LLM step as it starts and finishes; extractOffer runs the quote checks after both calls.
    const provider = metered(job.provider, (call) => calls.push(call));
    const tracked: LlmProvider = {
      async extractFields(input) {
        step("fields", "active");
        const result = await provider.extractFields(input);
        step("fields", "done");
        return result;
      },
      async extractFlags(input) {
        step("flags", "active");
        const result = await provider.extractFlags(input);
        step("flags", "done");
        step("quotes", "active");
        return result;
      },
      suggestScore: (input) => provider.suggestScore(input),
    };
    const extraction = await extractOffer(tracked, { doc, countries: job.input.countries, terms: job.terms });
    step("quotes", "done");

    step("save", "active");
    const created = await createOfferFromExtraction(
      { ...job.input, document: { fileName: job.fileName, format: doc.format, sha256: doc.sha256, blocks: doc.blocks } },
      extraction,
      job.actor,
    );
    // The offer is saved: a failure to record usage must not report the upload as failed.
    recorded = true;
    await recordLlmCalls({ tenderId: job.tenderId, offerId: created.offerId, userId: job.actor.id }, calls).catch((e: unknown) =>
      console.error("recording LLM usage failed:", e instanceof Error ? e.name : typeof e),
    );
    const review = await getOfferReview(job.tenderId, created.offerId);
    const first = review?.fields.find((f) => f.reviewStatus === "pending");
    step("save", "done");
    send({
      type: "done",
      summary: {
        offerId: created.offerId,
        agencyName: created.agencyName,
        verified: created.counts.verified,
        unverified: created.counts.unverified,
        notStated: created.counts.notStated,
        flagSuggestions: created.counts.flagSuggestions,
        dropped: extraction.dropped,
        fieldsModel: extraction.models.fields,
        flagsModel: extraction.models.flags,
        reviewHref: `/tenders/${job.tenderId}/offers/${created.offerId}${first ? `?field=${first.id}` : ""}`,
      },
    });
  } catch (error) {
    if (!recorded) {
      await recordLlmCalls({ tenderId: job.tenderId, offerId: null, userId: job.actor.id }, calls).catch((e: unknown) =>
        console.error("recording LLM usage failed:", e instanceof Error ? e.name : typeof e),
      );
    }
    send({ type: "error", message: errorMessage(error) });
  } finally {
    try {
      controller.close();
    } catch {
      // Already closed by the reader.
    }
  }
}
