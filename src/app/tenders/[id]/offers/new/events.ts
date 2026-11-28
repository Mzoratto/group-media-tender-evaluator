// The newline-delimited JSON events the upload route streams to the form (one JSON object per line).

export type StepId = "text" | "fields" | "flags" | "quotes" | "save";

export type UploadSummary = {
  offerId: string;
  agencyName: string;
  verified: number;
  unverified: number;
  notStated: number;
  flagSuggestions: number;
  dropped: string[];
  fieldsModel: string;
  flagsModel: string;
  /** The review screen, at the first field that needs a person. */
  reviewHref: string;
};

export type UploadEvent =
  | { type: "steps"; steps: { id: StepId; label: string }[] }
  | { type: "step"; id: StepId; status: "active" | "done" }
  | { type: "error"; message: string; field?: string }
  | { type: "done"; summary: UploadSummary };
