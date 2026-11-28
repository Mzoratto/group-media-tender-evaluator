import { describe, expect, it } from "vitest";
import { flagAgreement, FLAG_FIELD } from "./flag-agreement";
import { FLAG_TYPES, type FlagField } from "./flags";

const terms = { requestedPaymentDays: 60, maxNoticeDays: 90, auditRightsRequired: true };
const field = (fieldKey: string, value: unknown): FlagField => ({ id: `id-${fieldKey}`, fieldKey, countryCode: null, value, sourceQuote: null, sourceLocation: null });

describe("flagAgreement", () => {
  it("agrees when the code rules raise the same flag from the current fields", () => {
    const fields = [field("rebate_pass_back", { policy: "retained", passBackPct: null })];
    expect(flagAgreement({ type: "retained_rebate", countryCode: null }, fields, terms)).toEqual({ status: "agrees" });
    // A country-specific LLM flag agrees with the whole-offer rule flag of the same type.
    expect(flagAgreement({ type: "retained_rebate", countryCode: "CZ" }, fields, terms)).toEqual({ status: "agrees" });
  });

  it("is a disagreement when the fields do not reflect the flag, naming the field and its value", () => {
    const passedBack = field("rebate_pass_back", { policy: "passed_back", passBackPct: "1" });
    expect(flagAgreement({ type: "retained_rebate", countryCode: null }, [passedBack], terms)).toEqual({
      status: "disagrees",
      fieldKey: "rebate_pass_back",
      fieldId: "id-rebate_pass_back",
      fieldValue: { policy: "passed_back", passBackPct: "1" },
    });
    expect(flagAgreement({ type: "payment_terms_not_stated", countryCode: null }, [field("payment_days", 60)], terms)).toMatchObject({
      status: "disagrees",
      fieldKey: "payment_days",
      fieldValue: 60,
    });
  });

  it("names the field even when the offer has no such field at all", () => {
    expect(flagAgreement({ type: "auto_renewal", countryCode: null }, [], terms)).toEqual({ status: "disagrees", fieldKey: "termination", fieldId: null, fieldValue: null });
  });

  it("maps every flag type to the field that reflects it", () => {
    for (const type of FLAG_TYPES) expect(FLAG_FIELD[type]).toMatch(/^[a-z_]+$/);
  });
});
