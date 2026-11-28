import { describe, expect, it } from "vitest";
import { provenanceText } from "./provenance";

describe("provenanceText", () => {
  it("names the code rules alone when the offer has no flag suggestions", () => {
    expect(provenanceText("hand-prepared extraction", { fieldsModel: null, flagsModel: null, flagsLabel: null })).toEqual({
      fields: "Fields: hand-prepared extraction",
      flags: "Flags: code rules",
    });
  });

  it("names the source of the flag suggestions beside the code rules", () => {
    const label = "saved (recorded from claude-x on 2026-12-01)";
    expect(provenanceText(label, { fieldsModel: "claude-x", flagsModel: "claude-x", flagsLabel: label })).toEqual({
      fields: "Fields: saved (recorded from claude-x on 2026-12-01)",
      flags: "Flags: code rules; suggestions saved (recorded from claude-x on 2026-12-01)",
    });
  });
});
