import { describe, expect, it } from "vitest";
import { tenderStatusLabel } from "./tender-status";

describe("tenderStatusLabel", () => {
  it("follows the memo approval once the tender is in evaluation", () => {
    expect(tenderStatusLabel("evaluation", { kind: "not_approved" })).toBe("In evaluation");
    expect(tenderStatusLabel("evaluation", { kind: "approved", optionLabel: "Best mix (4 agencies)" })).toBe("Award approved: Best mix (4 agencies)");
    expect(tenderStatusLabel("evaluation", { kind: "out_of_date", optionLabel: "Best mix (4 agencies)" })).toBe("In evaluation (approval out of date)");
  });

  it("keeps the earlier stages, which have no memo yet", () => {
    expect(tenderStatusLabel("draft", { kind: "not_approved" })).toBe("Draft");
    expect(tenderStatusLabel("open", { kind: "not_approved" })).toBe("Open for offers");
  });
});
