/** Auto-advance (D23): the next pending field after `currentId` in list order, wrapping; null when none is left. */
export function nextFieldToReview(fields: readonly { id: string; reviewStatus: string }[], currentId: string): string | null {
  const start = fields.findIndex((f) => f.id === currentId);
  for (let step = 1; step < fields.length; step++) {
    const candidate = fields[(start + step + fields.length) % fields.length];
    if (candidate.reviewStatus === "pending" && candidate.id !== currentId) return candidate.id;
  }
  return null;
}
