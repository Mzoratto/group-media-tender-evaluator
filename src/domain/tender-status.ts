// Tender status (owner, after PR #7): one source of truth. The stored stage only says draft, open or evaluation;
// from evaluation on, the status shown is derived from the memo's approval state, never stored.

export type ApprovalState = { kind: "not_approved" } | { kind: "approved" | "out_of_date"; optionLabel: string };

const STAGES: Record<string, string> = { draft: "Draft", open: "Open for offers" };

export function tenderStatusLabel(stage: string, approval: ApprovalState): string {
  if (STAGES[stage]) return STAGES[stage];
  if (approval.kind === "approved") return `Award approved: ${approval.optionLabel}`;
  if (approval.kind === "out_of_date") return "In evaluation (approval out of date)";
  return "In evaluation";
}
