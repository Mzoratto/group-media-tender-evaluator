import { beforeAll, describe, expect, it } from "vitest";
import { loadSeedOffers, type LoadedOffer } from "../../seed/data/saved-offers";
import { MAIN_TENDER_ID } from "../../seed/data/tender";
import { countryCurrency } from "./countries";
import { feedsCostModel } from "./offer-fields";
import { buildCountryTerms, buildGroupFees, type StoredField } from "./offer-terms";

// The permission rule (procurement confirms cost fields) is only as good as its list: a field the cost model reads
// but the list misses could be confirmed by anyone. Checked against the cost model itself on the seeded offers.

let offers: LoadedOffer[];
beforeAll(async () => {
  offers = (await loadSeedOffers()).filter((o) => o.tenderId === MAIN_TENDER_ID);
});

const confirmed = (o: LoadedOffer): StoredField[] => o.fields.map((f) => ({ countryCode: f.countryCode, fieldKey: f.fieldKey, value: f.value, reviewStatus: "confirmed" }));
const terms = (o: LoadedOffer, rows: StoredField[]) => ({
  countries: Object.fromEntries(o.offer.countries.map((c) => [c, buildCountryTerms(rows, c, countryCurrency(c))])),
  groupFees: buildGroupFees(rows),
});

describe("feedsCostModel", () => {
  it("leaves the cost model unchanged when every other field is removed", () => {
    for (const o of offers) {
      const rows = confirmed(o);
      expect(terms(o, rows.filter((r) => feedsCostModel(r.fieldKey))), o.agency.name).toEqual(terms(o, rows));
    }
  });

  it("names a field the cost model reads: removing any one of them changes the model", () => {
    for (const o of offers) {
      const rows = confirmed(o);
      for (const r of rows.filter((x) => feedsCostModel(x.fieldKey) && x.value !== null)) {
        expect(terms(o, rows.filter((x) => x !== r)), `${o.agency.name} ${r.fieldKey} ${r.countryCode ?? ""}`).not.toEqual(terms(o, rows));
      }
    }
  });
});
