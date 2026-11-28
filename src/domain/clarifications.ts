import { formatCalendarDate } from "@/domain/calc";
import { countryName } from "@/domain/countries";
import { isCalendarDate, type ParsedFields } from "@/domain/edit-rules";
import { FIELD_LABELS } from "@/domain/offer-fields";

// The clarifications log (slice 12), pure: validation, numbering, states and copy. Two kinds (owner):
// - bidder_question: a bidder's question about the tender; its answer goes to every admitted bidder at once.
// - request_to_bidder: the buyer's question to one bidder about its own offer; the reply comes back from that bidder.
// Procurement creates entries; Legal answers legal topics, procurement the others. The app states no law.

export const CLARIFICATION_KINDS = ["bidder_question", "request_to_bidder"] as const;
export type ClarificationKind = (typeof CLARIFICATION_KINDS)[number];
export const CLARIFICATION_TOPICS = ["commercial", "technical", "legal"] as const;
export type ClarificationTopic = (typeof CLARIFICATION_TOPICS)[number];

export const KIND_LABELS: Record<ClarificationKind, string> = {
  bidder_question: "Bidder question",
  request_to_bidder: "Request to a bidder",
};
export const TOPIC_LABELS: Record<ClarificationTopic, string> = {
  commercial: "Commercial",
  technical: "Technical",
  legal: "Legal",
};

export const MAX_QUESTION_CHARS = 2000;
export const MAX_ANSWER_CHARS = 4000;

const ROLE_REASON = "The role switcher is not access control.";

/** Why this user cannot add entries; null when they can. Procurement creates. */
export function createBlocker(role: string): string | null {
  return role === "procurement" ? null : `Only the procurement role (Petra Valentová, Martin Krejčí) logs clarifications. ${ROLE_REASON}`;
}

/** Why this user cannot record the answer; null when they can. Legal answers legal topics; procurement the others. */
export function answerBlocker(topic: string, role: string): string | null {
  if (topic === "legal") {
    return role === "legal" ? null : `Only the Legal role (Laura Kazlauskienė) records the answer to a legal question. ${ROLE_REASON}`;
  }
  return role === "procurement" ? null : `Only the procurement role (Petra Valentová, Martin Krejčí) records this answer. ${ROLE_REASON}`;
}

export type ClarificationState = "answered" | "awaiting_answer" | "awaiting_reply";

export function clarificationState(c: { kind: string; answer: string | null }): ClarificationState {
  if (c.answer !== null) return "answered";
  return c.kind === "request_to_bidder" ? "awaiting_reply" : "awaiting_answer";
}

export const STATE_PILLS: Record<ClarificationState, { className: string; label: string }> = {
  answered: { className: "pill-ok", label: "Answered" },
  awaiting_answer: { className: "pill-warn", label: "Awaiting answer" },
  awaiting_reply: { className: "pill-warn", label: "Awaiting reply" },
};

/** "C-01", "C-02", …: by asked date, then by when the entry was created, then by id (stable). */
export function clarificationRefs<T extends { id: string; askedOn: string; createdAt: Date }>(items: readonly T[]): Map<string, string> {
  const sorted = [...items].sort(
    (a, b) => a.askedOn.localeCompare(b.askedOn) || a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id),
  );
  return new Map(sorted.map((c, i) => [c.id, `C-${String(i + 1).padStart(2, "0")}`]));
}

/** Who it went to: every bidder for an answered bidder question, the one bidder for a request. */
export function recipientsLine(c: { kind: string; answer: string | null; agencyName: string | null; recipients: { sentOn: string }[] }): string {
  const sentOn = c.recipients[0]?.sentOn;
  if (c.kind === "request_to_bidder") {
    return sentOn ? `Sent to ${c.agencyName ?? "the bidder"} only on ${formatCalendarDate(sentOn)}.` : `Not sent yet.`;
  }
  if (!sentOn) return "Not sent yet: the answer goes to every bidder at the same time.";
  const n = c.recipients.length;
  return `Sent to all ${n} ${n === 1 ? "bidder" : "bidders"} on ${formatCalendarDate(sentOn)}.`;
}

/** Where an entry belongs in a country view: bidder questions are whole tender; requests per field country, else whole offer. */
export function clarificationScope(c: { kind: string; countryCode: string | null }): "tender" | "offer" | "country" {
  if (c.kind === "bidder_question") return "tender";
  return c.countryCode ? "country" : "offer";
}

/** In a country view: the country's requests, whole-offer requests to offers covering it, and every bidder question. */
export function inCountryView(c: { kind: string; countryCode: string | null; offerCountries: readonly string[] }, country: string | null): boolean {
  if (country === null) return true;
  const scope = clarificationScope(c);
  if (scope === "tender") return true;
  if (scope === "offer") return c.offerCountries.includes(country);
  return c.countryCode === country;
}

/** "Payment terms" → "payment terms"; keeps acronyms ("CPM: TV"). */
function inSentence(label: string): string {
  return /^[A-Z][a-z]/.test(label) ? label[0].toLowerCase() + label.slice(1) : label;
}

/** The suggested question for a field the offer does not state. Built only from the field and country: nothing of any bidder. */
export function suggestedQuestion(fieldKey: string, countryCode: string | null): string {
  const label = inSentence(FIELD_LABELS[fieldKey] ?? fieldKey);
  return countryCode ? `Please state your ${label} for ${countryName(countryCode)}.` : `Please state your ${label} for your offer as a whole.`;
}

/** What a request is about: "Payment terms (group level)" or "CPM: TV, Poland". */
export function fieldSubject(fieldKey: string, countryCode: string | null): string {
  const label = FIELD_LABELS[fieldKey] ?? fieldKey;
  return countryCode ? `${label}, ${countryName(countryCode)}` : `${label} (group level)`;
}

const isKind = (v: string): v is ClarificationKind => (CLARIFICATION_KINDS as readonly string[]).includes(v);
const isTopic = (v: string): v is ClarificationTopic => (CLARIFICATION_TOPICS as readonly string[]).includes(v);

function parseText(value: string, max: number, empty: string, long: string): { ok: true; value: string } | { ok: false; error: string } {
  const text = value.trim();
  if (text.length === 0) return { ok: false, error: empty };
  if (text.length > max) return { ok: false, error: long };
  return { ok: true, value: text };
}

function parseDate(value: string, today: string, label: string): { ok: true; value: string } | { ok: false; error: string } {
  const v = value.trim();
  if (!isCalendarDate(v)) return { ok: false, error: `Enter the date ${label} (YYYY-MM-DD).` };
  if (v > today) return { ok: false, error: `The date ${label} cannot be in the future.` };
  return { ok: true, value: v };
}

/** What the "add" forms submit, as typed. */
export type RawClarificationForm = {
  kind: string;
  offerId: string;
  topic: string;
  question: string;
  askedOn: string;
  fieldKey: string;
  countryCode: string;
};
export type ClarificationInput = {
  kind: ClarificationKind;
  /** request_to_bidder: the bidder asked. bidder_question: the bidder who asked, or null. */
  offerId: string | null;
  topic: ClarificationTopic;
  question: string;
  askedOn: string;
  fieldKey: string | null;
  countryCode: string | null;
};
type ClarificationField = "offerId" | "topic" | "question" | "askedOn" | "fieldKey";

export function readClarificationForm(form: FormData): RawClarificationForm {
  const s = (name: string) => String(form.get(name) ?? "");
  return { kind: s("kind"), offerId: s("offerId"), topic: s("topic"), question: s("question"), askedOn: s("askedOn"), fieldKey: s("fieldKey"), countryCode: s("countryCode") };
}

export function validateClarification(raw: RawClarificationForm, today: string): ParsedFields<ClarificationInput, ClarificationField> {
  if (!isKind(raw.kind)) throw new Error(`Unknown clarification kind: ${raw.kind}`);
  const errors: Partial<Record<ClarificationField, string>> = {};
  const offerId = raw.offerId.trim() || null;
  if (raw.kind === "request_to_bidder" && !offerId) errors.offerId = "Choose the bidder to ask.";
  if (!isTopic(raw.topic)) errors.topic = "Choose a topic.";
  const question = parseText(raw.question, MAX_QUESTION_CHARS, "Write the question.", `Keep the question under ${MAX_QUESTION_CHARS} characters.`);
  if (!question.ok) errors.question = question.error;
  const askedOn = parseDate(raw.askedOn, today, raw.kind === "request_to_bidder" ? "the request was sent" : "the question was asked");
  if (!askedOn.ok) errors.askedOn = askedOn.error;
  const fieldKey = raw.kind === "request_to_bidder" ? raw.fieldKey.trim() || null : null;
  if (fieldKey && !(fieldKey in FIELD_LABELS)) errors.fieldKey = "This is not a field of an offer.";
  if (Object.keys(errors).length > 0 || !question.ok || !askedOn.ok) return { ok: false, errors };
  return {
    ok: true,
    value: {
      kind: raw.kind,
      offerId,
      topic: raw.topic as ClarificationTopic,
      question: question.value,
      askedOn: askedOn.value,
      fieldKey,
      countryCode: fieldKey ? raw.countryCode.trim() || null : null,
    },
  };
}

export type RawAnswerForm = { answer: string; answeredOn: string };
export type AnswerInput = { answer: string; answeredOn: string };

/** The answer (or the bidder's reply) and its date: not before the question, not in the future. */
export function validateAnswer(raw: RawAnswerForm, askedOn: string, today: string): ParsedFields<AnswerInput, "answer" | "answeredOn"> {
  const errors: Partial<Record<"answer" | "answeredOn", string>> = {};
  const answer = parseText(raw.answer, MAX_ANSWER_CHARS, "Write the answer.", `Keep the answer under ${MAX_ANSWER_CHARS} characters.`);
  if (!answer.ok) errors.answer = answer.error;
  const answeredOn = parseDate(raw.answeredOn, today, "of the answer");
  if (!answeredOn.ok) errors.answeredOn = answeredOn.error;
  else if (answeredOn.value < askedOn) errors.answeredOn = `The answer cannot be dated before the question (${formatCalendarDate(askedOn)}).`;
  if (!answer.ok || !answeredOn.ok || errors.answeredOn) return { ok: false, errors };
  return { ok: true, value: { answer: answer.value, answeredOn: answeredOn.value } };
}
