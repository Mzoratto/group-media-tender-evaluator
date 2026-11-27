import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { allComplianceStrings } from "./compliance-copy";

// The app points at terms and questions; it never says whether something is lawful or compliant.
const VERDICT = /\b(illegal|unlawful|lawful|legally|non-compliant|compliant|in breach|breaches)\b|\bis (not )?legal\b|\blegal risk\b/i;

describe("compliance wording", () => {
  it("has no verdict words in the flag and checklist strings", () => {
    const offending = allComplianceStrings().filter((s) => VERDICT.test(s));
    expect(offending).toEqual([]);
  });

  it("has no verdict words in the compliance pages and flag rules", () => {
    const files = [
      "src/domain/flags.ts",
      "src/app/tenders/[id]/compliance/page.tsx",
      "src/app/compliance/checklists/page.tsx",
      "src/components/flag-badge.tsx",
      "seed/data/checklists.ts",
    ];
    for (const file of files) {
      const text = readFileSync(path.join(process.cwd(), file), "utf8");
      expect(text.match(VERDICT)?.[0] ?? null, file).toBeNull();
    }
  });
});
