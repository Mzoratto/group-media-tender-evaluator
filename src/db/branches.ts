// The Neon branches of this project, by id (`neon branches list`). Ids grant no access; they let scripts ask the
// database which branch a connection is on (`neon.branch_id`) before they write. If the branches are recreated,
// update the ids here.
export const NEON_BRANCHES = {
  dev: "br-cool-resonance-bhayna4d",
  test: "br-rapid-tree-bhmu92fc",
  /** The default branch: holds the demo data (D26). */
  production: "br-tiny-cherry-bh1kwqus",
} as const;

export type NeonBranch = keyof typeof NEON_BRANCHES;

/** The branch name for an id, for messages (never print connection strings). */
export function branchName(id: string | null): string {
  if (id === null) return "not a Neon branch (no neon.branch_id)";
  const name = (Object.keys(NEON_BRANCHES) as NeonBranch[]).find((k) => NEON_BRANCHES[k] === id);
  return name ? `${name} (${id})` : `an unknown branch (${id})`;
}
