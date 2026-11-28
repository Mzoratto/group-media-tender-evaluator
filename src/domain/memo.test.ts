import { describe, expect, it } from "vitest";
import { approvalBlockers, buildMemo, memoHash, type MemoInputs } from "./memo";

// Shaped like the seeded result: three options within 0.70 points, the cheapest (best mix) scoring lowest.
// Score components are chosen so that S(40) = 0.4 × priceOnly + 0.6 × qualityOnly reproduces the scores.
function inputs(overrides: Partial<MemoInputs> = {}): MemoInputs {
  return {
    tender: { title: "Demo tender", scoreTolerancePoints: "1.00", priceWeight: 40, savingsBaselineEur: "10600000.00", savingsBaselineLabel: "2026 rates" },
    options: [
      {
        id: "omb",
        label: "Ombrevale Media Network alone",
        kind: "network_alone",
        agencies: ["Ombrevale Media Network"],
        offerIds: ["o-omb"],
        totalEur: "10379460.39",
        lowEur: "8314968.31",
        highEur: "12443352.46",
        score: "83.21",
        components: { priceOnly: "95", qualityOnly: "75.35" },
        criteria: [
          { name: "Strategic & media approach", score: "4.33" },
          { name: "Data, tools & reporting", score: "4.33" },
        ],
      },
      {
        id: "tes",
        label: "Tessaride Collective alone",
        kind: "network_alone",
        agencies: ["Tessaride Collective"],
        offerIds: ["o-tes"],
        totalEur: "10325891.68",
        lowEur: "8321433.34",
        highEur: "12330350.01",
        score: "83.02",
        components: { priceOnly: "95.5", qualityOnly: "74.70" },
        criteria: [
          { name: "Strategic & media approach", score: "4.00" },
          { name: "Data, tools & reporting", score: "3.33" },
        ],
      },
      {
        id: "best_mix",
        label: "Best mix (4 agencies)",
        kind: "best_mix",
        agencies: ["Ombrevale Media Network", "Tessaride Collective", "Wrzosmark Media", "Oltenvia Media"],
        offerIds: ["o-omb", "o-tes", "o-wrz", "o-olt"],
        totalEur: "9807228.82",
        lowEur: "7901890.03",
        highEur: "11712567.60",
        score: "82.51",
        components: { priceOnly: "100", qualityOnly: "70.85" },
        criteria: [
          { name: "Strategic & media approach", score: "4.10" },
          { name: "Data, tools & reporting", score: "3.60" },
        ],
      },
    ],
    flags: [
      { offerId: "o-omb", agencyName: "Ombrevale Media Network", label: "Retained rebates", kind: "term", detail: "Kept by the agency", quote: "7.4 …", location: "p. 4", legal: "needs_review" },
      { offerId: "o-tes", agencyName: "Tessaride Collective", label: "Notice period longer than requested", kind: "term", detail: "120 days", quote: "120 days", location: "¶ 25", legal: "reviewed" },
      { offerId: "o-tes", agencyName: "Tessaride Collective", label: "Payment terms not stated", kind: "open_question", detail: "Not stated", quote: null, location: null, legal: "none" },
      { offerId: "o-wrz", agencyName: "Wrzosmark Media", label: "Audit rights missing", kind: "open_question", detail: "Not stated", quote: null, location: null, legal: "none" },
    ],
    openQuestions: [{ agencyName: "Tessaride Collective", text: "Payment terms: not stated" }],
    pendingSuggestions: 0,
    criteria: { kind: "before_offers", fixedOn: "2026-11-13", firstReceivedOn: "2026-11-17" },
    approvers: ["Martin Krejčí", "Ana Popescu"],
    proposal: null,
    ...overrides,
  };
}

describe("buildMemo", () => {
  it("does not rank options that are within the score tolerance; the decision rests on the trade-off", () => {
    const memo = buildMemo(inputs());
    expect(memo.scoreSummary.kind).toBe("near_tie");
    expect(memo.scoreSummary.text).toBe(
      "All three options are effectively equal on score: they are within 0.70 points of each other (score tolerance 1.00 points). The decision rests on the trade-off below.",
    );
    // Options keep their neutral order (networks, then the best mix), not a score order.
    expect(memo.options.map((o) => o.id)).toEqual(["omb", "tes", "best_mix"]);
  });

  it("names the highest score only when it leads by at least the tolerance", () => {
    const memo = buildMemo(inputs({ tender: { ...inputs().tender, scoreTolerancePoints: "0.10" } }));
    expect(memo.scoreSummary.kind).toBe("clear");
    expect(memo.scoreSummary.text).toBe("Ombrevale Media Network alone has the highest score, 0.19 points above Tessaride Collective alone.");
  });

  it("states the trade-off in numbers: cost against the cheapest, agencies, criteria that differ most, open flags", () => {
    const { tradeOff } = buildMemo(inputs());
    expect(tradeOff.cost).toEqual([
      "Best mix (4 agencies): 9,807,228.82 EUR, 518,662.86 EUR (5.02%) below the cheapest single network.",
      "Tessaride Collective alone: 10,325,891.68 EUR, the cheapest single network.",
      "Ombrevale Media Network alone: 10,379,460.39 EUR, 53,568.71 EUR (0.52%) above the cheapest single network.",
    ]);
    expect(tradeOff.agencies).toEqual([
      "Ombrevale Media Network alone: 1 agency to manage.",
      "Tessaride Collective alone: 1 agency to manage.",
      "Best mix (4 agencies): 4 agencies to manage.",
    ]);
    expect(tradeOff.criteria[0]).toEqual({
      name: "Data, tools & reporting",
      spread: "1.00",
      perOption: [
        { label: "Ombrevale Media Network alone", score: "4.33" },
        { label: "Tessaride Collective alone", score: "3.33" },
        { label: "Best mix (4 agencies)", score: "3.60" },
      ],
    });
    expect(tradeOff.flags).toEqual([
      "Ombrevale Media Network alone: 1 open flag (1 term to negotiate, 0 open questions); 1 waiting for Legal.",
      "Tessaride Collective alone: 1 open flag (0 terms to negotiate, 1 open question); 0 waiting for Legal.",
      "Best mix (4 agencies): 3 open flags (1 term to negotiate, 2 open questions); 1 waiting for Legal.",
    ]);
  });

  it("shows at which price weight the ranking changes", () => {
    expect(buildMemo(inputs()).sensitivity).toEqual([
      "Ombrevale Media Network alone ranks first if price is weighted at 47.4% or less.",
      "Best mix (4 agencies) ranks first if price is weighted at 47.4% or more.",
      "Other weights are scaled proportionally; the current price weight is 40%.",
    ]);
  });

  it("says so when no price weight changes the ranking", () => {
    const one = inputs();
    const memo = buildMemo({ ...one, options: one.options.filter((o) => o.id === "omb") });
    expect(memo.sensitivity).toEqual(["No price weight between 0% and 100% changes which option ranks first (Ombrevale Media Network alone)."]);
  });

  it("explains the price formula's effect in one sentence", () => {
    expect(buildMemo(inputs()).formulaEffect).toBe(
      "Price is scored per country as 5 × lowest total ÷ this offer's total; with the current price weight of 40%, a 5% cost difference is worth about 1.9 points.",
    );
  });

  it("recommends nothing: no option is marked as recommended", () => {
    expect(JSON.stringify(buildMemo(inputs()))).not.toMatch(/recommend/i);
  });

  it("carries the procurement proposal unchanged, and changing it changes the hash", () => {
    const proposal = {
      optionId: "tes",
      optionLabel: "Tessaride Collective alone",
      reasons: "One agency, local buyers everywhere; 0.52% above the cheapest single network.",
      proposedById: "petra-id",
      proposedByName: "Petra Valentová",
      proposedAt: "2026-11-27T10:00:00.000Z",
    };
    const withProposal = buildMemo(inputs({ proposal }));
    expect(withProposal.proposal).toEqual(proposal);
    expect(buildMemo(inputs()).proposal).toBeNull();
    const changed = buildMemo(inputs({ proposal: { ...proposal, reasons: `${proposal.reasons} Revised.` } }));
    expect(memoHash(changed)).not.toBe(memoHash(withProposal));
    expect(memoHash(withProposal)).not.toBe(memoHash(buildMemo(inputs())));
  });

  it("lists criteria changed after offers were received as an open point", () => {
    const memo = buildMemo(inputs({ criteria: { kind: "changed_after_offers", fixedOn: "2026-11-24", firstReceivedOn: "2026-11-21" } }));
    expect(memo.openPoints).toEqual(["Evaluation criteria were changed on 2026-11-24, after the first offer was received on 2026-11-21."]);
  });

  it("has no open points key otherwise, so existing memo hashes (and approvals) stay current", () => {
    const before = buildMemo(inputs());
    expect("openPoints" in before).toBe(false);
    expect("openPoints" in buildMemo(inputs({ criteria: { kind: "no_offers", fixedOn: "2026-11-13" } }))).toBe(false);
    expect("openPoints" in buildMemo(inputs({ criteria: null }))).toBe(false);
    expect(memoHash(buildMemo(inputs({ criteria: null })))).toBe(memoHash(before));
  });

  it("says which figures each offer's numbers come from once a revision is confirmed", () => {
    const memo = buildMemo(
      inputs({
        figures: [
          { agencyName: "Ombrevale Media Network", revision: { origin: { kind: "round", roundNo: 2 }, confirmedOn: "2026-11-26" } },
          { agencyName: "Tessaride Collective", revision: { origin: { kind: "clarification", ref: "C-02" }, confirmedOn: "2026-11-27" } },
          { agencyName: "Wrzosmark Media", revision: null },
        ],
      }),
    );
    expect(memo.figuresUsed).toEqual([
      "Ombrevale Media Network: Revised in round 2, confirmed 26 Nov 2026.",
      "Tessaride Collective: From the reply to clarification C-02, confirmed 27 Nov 2026.",
      "Wrzosmark Media: First offer.",
    ]);
    expect(memoHash(memo)).not.toBe(memoHash(buildMemo(inputs())));
  });

  it("has no figures-used key without a confirmed revision, so the hash is unchanged", () => {
    const before = buildMemo(inputs());
    const firstOffers = buildMemo(inputs({ figures: [{ agencyName: "Wrzosmark Media", revision: null }] }));
    expect("figuresUsed" in before).toBe(false);
    expect("figuresUsed" in firstOffers).toBe(false);
    expect(memoHash(firstOffers)).toBe(memoHash(before));
  });
});

describe("memoHash", () => {
  it("is stable for the same content and changes when an input changes", () => {
    const a = memoHash(buildMemo(inputs()));
    expect(memoHash(buildMemo(inputs()))).toBe(a);
    const changed = inputs();
    changed.options[2].totalEur = "9837228.82";
    expect(memoHash(buildMemo(changed))).not.toBe(a);
  });
});

describe("approvalBlockers", () => {
  const memo = buildMemo(inputs());
  it("lets an approver approve a complete option with no pending suggestion", () => {
    expect(approvalBlockers(memo, { id: "martin-id", canApprove: true }, "best_mix")).toEqual([]);
  });

  it("lists every blocker", () => {
    const pending = buildMemo(inputs({ pendingSuggestions: 1 }));
    expect(approvalBlockers(pending, { id: "petra-id", canApprove: false }, "nope")).toEqual([
      "Only Martin Krejčí or Ana Popescu (approvers) can approve.",
      "Choose one of the listed options.",
      "1 score suggestion is still pending on the Scoring tab.",
    ]);
  });

  it("refuses an option with an incomplete total or score", () => {
    const incomplete = inputs();
    incomplete.options[0].score = null;
    expect(approvalBlockers(buildMemo(incomplete), { id: "martin-id", canApprove: true }, "omb")).toEqual([
      "Ombrevale Media Network alone has an incomplete total or score.",
    ]);
  });

  it("four eyes: whoever made the procurement proposal cannot approve, whichever option", () => {
    const proposal = {
      optionId: "tes",
      optionLabel: "Tessaride Collective alone",
      reasons: "One agency to manage.",
      proposedById: "martin-id",
      proposedByName: "Martin Krejčí",
      proposedAt: "2026-11-27T10:00:00.000Z",
    };
    const proposed = buildMemo(inputs({ proposal }));
    const fourEyes = "Martin Krejčí made the procurement proposal, so another approver must approve (four-eyes rule): Ana Popescu.";
    expect(approvalBlockers(proposed, { id: "martin-id", canApprove: true }, "tes")).toEqual([fourEyes]);
    expect(approvalBlockers(proposed, { id: "martin-id", canApprove: true }, "best_mix")).toEqual([fourEyes]);
    expect(approvalBlockers(proposed, { id: "ana-id", canApprove: true }, "tes")).toEqual([]);
  });
});
