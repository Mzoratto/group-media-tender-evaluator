import { and, eq, inArray, isNotNull } from "drizzle-orm";
import { db } from "@/db";
import { recordChanges, type Actor, type AuditChange } from "@/db/audit";
import { syncTenderToBenchmark } from "@/db/benchmark-feed";
import { isUniqueViolation } from "@/db/errors";
import { getBenchmarkRecords } from "@/db/queries/benchmarks";
import { criteria, offerFields, offers, scores, tenderChannelSplits, tenderCountries, tenderFxRates, tenderReferenceCpms, tenders } from "@/db/schema";
import { CHANNELS, dec } from "@/domain/calc";
import { insufficientPairs, referenceCpmSnapshot, type ReferenceCpm } from "@/domain/reference-cpm";
import type { TenderCountryInput, TenderErrors, TenderInput } from "@/domain/tender-input";
import { CRITERIA_LOCK_MESSAGE, scoresLockedFor } from "./blind-scoring";

// Tender setup (slice 08). Inputs are validated (src/domain/tender-input.ts). Every write runs in one transaction
// with its audit rows; every refusal is decided before the first write, so nothing is half-saved.

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export type Insufficient = ReturnType<typeof insufficientPairs>;
export type SetupOutcome =
  | { ok: true; tenderId: string; changes: number; insufficient: Insufficient }
  | { ok: false; errors: TenderErrors }
  /** Removing these countries would drop offer fields from the comparison: the buyer confirms first. */
  | { ok: false; confirm: { countries: string[] } };

const EUR_SOURCE = "EUR: no conversion";
const REFERENCE_TAKEN = (reference: string) => `${reference} is already used by another tender.`;

/** The reference CPM snapshot (D3) for these countries, from records dated before `createdOn`; sample tenders never count. */
async function snapshot(countryCodes: readonly string[], createdOn: string): Promise<ReferenceCpm[]> {
  if (countryCodes.length === 0) return [];
  const records = (await getBenchmarkRecords()).filter((r) => r.metric === "cpm");
  return referenceCpmSnapshot(records, countryCodes, createdOn);
}

async function insertCountries(tx: Tx, tenderId: string, countries: readonly TenderCountryInput[], snap: readonly ReferenceCpm[]): Promise<void> {
  if (countries.length === 0) return;
  await tx.insert(tenderCountries).values(countries.map((c) => ({ tenderId, countryCode: c.code, currency: c.currency, annualBudgetLocal: c.budget })));
  await tx.insert(tenderChannelSplits).values(countries.flatMap((c) => CHANNELS.map((channel) => ({ tenderId, countryCode: c.code, channel, pct: c.split[channel] }))));
  const rows = snap.filter((r) => countries.some((c) => c.code === r.countryCode));
  if (rows.length > 0) await tx.insert(tenderReferenceCpms).values(rows.map((r) => ({ tenderId, ...r, overrideCpmLocal: null })));
}

/** A new tender: never a sample (D22), open for offers at once. `today` is the creation day (YYYY-MM-DD). */
export async function createTender(input: TenderInput, actor: Actor, today: string): Promise<SetupOutcome> {
  const snap = await snapshot(
    input.countries.map((c) => c.code),
    today,
  );
  try {
    return await db.transaction(async (tx) => {
      const [{ id }] = await tx
        .insert(tenders)
        .values({
          reference: input.reference,
          title: input.title,
          type: input.type,
          category: input.category,
          status: "open",
          isSample: false,
          contractMonths: input.contractMonths,
          requestedPaymentDays: input.requestedPaymentDays,
          maxNoticeDays: input.maxNoticeDays,
          auditRightsRequired: input.auditRightsRequired,
          savingsBaselineEur: input.savingsBaselineEur,
          savingsBaselineLabel: input.savingsBaselineLabel,
        })
        .returning({ id: tenders.id });
      await insertCountries(tx, id, input.countries, snap);
      await tx.insert(tenderFxRates).values([
        { tenderId: id, currency: "EUR", ratePerEur: "1.000000", rateDate: today, sourceLabel: EUR_SOURCE },
        ...input.fx.map((r) => ({ tenderId: id, ...r })),
      ]);
      await tx.insert(criteria).values(
        input.criteria.map((c, sort) => ({ tenderId: id, name: c.name, description: c.description, kind: c.kind, method: c.method, weight: c.weight, sort, fixedOn: input.criteriaFixedOn })),
      );
      await recordChanges(tx, actor, [
        {
          tenderId: id,
          entity: "tender",
          entityId: id,
          field: "created",
          oldValue: null,
          newValue: {
            reference: input.reference,
            title: input.title,
            type: input.type,
            countries: input.countries.map((c) => c.code),
            criteria: input.criteria.map((c) => `${c.name} ${c.weight}%`),
            criteriaFixedOn: input.criteriaFixedOn,
          },
        },
      ]);
      return { ok: true as const, tenderId: id, changes: 1, insufficient: insufficientPairs(snap) };
    });
  } catch (error) {
    if (isUniqueViolation(error, "tenders_reference_unique")) return { ok: false, errors: { reference: REFERENCE_TAKEN(input.reference) } };
    throw error;
  }
}

const sameNumber = (a: string | null, b: string | null): boolean => (a === null || b === null ? a === b : dec(a).equals(dec(b)));

/**
 * Edits a tender's setup, field by field, each change audited. A country with offer fields is removed only with
 * `confirmRemoval`; a criterion people have scored cannot be removed. When criteria change, their fixed date becomes
 * today (D50: the workspace then warns if offers had already arrived). `today`: YYYY-MM-DD.
 */
export async function updateTender(tenderId: string, input: TenderInput, actor: Actor, today: string, confirmRemoval: boolean): Promise<SetupOutcome> {
  try {
    return await db.transaction(async (tx): Promise<SetupOutcome> => {
      const [t] = await tx.select().from(tenders).where(eq(tenders.id, tenderId)).for("update");
      if (!t) throw new Error("This tender does not exist.");
      const createdOn = t.createdAt.toISOString().slice(0, 10);
      const [countryRows, splitRows, fxRows, criteriaRows] = await Promise.all([
        tx.select().from(tenderCountries).where(eq(tenderCountries.tenderId, tenderId)),
        tx.select().from(tenderChannelSplits).where(eq(tenderChannelSplits.tenderId, tenderId)),
        tx.select().from(tenderFxRates).where(eq(tenderFxRates.tenderId, tenderId)),
        tx.select().from(criteria).where(eq(criteria.tenderId, tenderId)),
      ]);

      // Refusals first.
      if (input.reference !== t.reference) {
        const [other] = await tx.select({ id: tenders.id }).from(tenders).where(eq(tenders.reference, input.reference));
        if (other) return { ok: false, errors: { reference: REFERENCE_TAKEN(input.reference) } };
      }
      const wanted = new Set(input.countries.map((c) => c.code));
      const removed = countryRows.filter((c) => !wanted.has(c.countryCode as TenderCountryInput["code"]));
      if (removed.length > 0 && !confirmRemoval) {
        const withFields = await tx
          .selectDistinct({ code: offerFields.countryCode })
          .from(offerFields)
          .innerJoin(offers, eq(offers.id, offerFields.offerId))
          .where(and(eq(offers.tenderId, tenderId), isNotNull(offerFields.countryCode), inArray(offerFields.countryCode, removed.map((c) => c.countryCode))));
        if (withFields.length > 0) return { ok: false, confirm: { countries: withFields.flatMap((r) => (r.code ? [r.code] : [])) } };
      }
      const known = new Map(criteriaRows.map((c) => [c.id, c]));
      if (input.criteria.some((c) => c.id !== null && !known.has(c.id))) return { ok: false, errors: { criteria: "The criteria changed since this page was opened. Reload it and try again." } };
      const keptIds = new Set(input.criteria.flatMap((c) => (c.id ? [c.id] : [])));
      const droppedCriteria = criteriaRows.filter((c) => !keptIds.has(c.id));
      if (droppedCriteria.length > 0) {
        const scored = await tx.selectDistinct({ id: scores.criterionId }).from(scores).where(inArray(scores.criterionId, droppedCriteria.map((c) => c.id)));
        const blocked = droppedCriteria.filter((c) => scored.some((s) => s.id === c.id));
        if (blocked.length > 0) return { ok: false, errors: { criteria: `${blocked.map((c) => `"${c.name}"`).join(", ")} ${blocked.length === 1 ? "has" : "have"} scores and cannot be removed.` } };
      }
      // Locked quality scores freeze the criteria and their weights too (owner, after PR #23); other setup stays open.
      const criteriaWouldChange =
        droppedCriteria.length > 0 ||
        input.criteria.some((c, sort) => {
          const row = c.id ? known.get(c.id) : undefined;
          return !row || row.name !== c.name || row.description !== c.description || row.kind !== c.kind || row.method !== c.method || row.weight !== c.weight || row.sort !== sort;
        });
      if (criteriaWouldChange && (await scoresLockedFor(tx, tenderId))) return { ok: false, errors: { criteria: CRITERIA_LOCK_MESSAGE } };

      const changes: AuditChange[] = [];
      const note = (entity: string, entityId: string, field: string, oldValue: unknown, newValue: unknown) => changes.push({ tenderId, entity, entityId, field, oldValue, newValue });
      let costInputsChanged = false;

      // The tender's own fields.
      const own = [
        ["reference", "reference", t.reference, input.reference],
        ["title", "title", t.title, input.title],
        ["type", "type", t.type, input.type],
        ["category", "category", t.category, input.category],
        ["contractMonths", "contract_months", t.contractMonths, input.contractMonths],
        ["requestedPaymentDays", "requested_payment_days", t.requestedPaymentDays, input.requestedPaymentDays],
        ["maxNoticeDays", "max_notice_days", t.maxNoticeDays, input.maxNoticeDays],
        ["auditRightsRequired", "audit_rights_required", t.auditRightsRequired, input.auditRightsRequired],
        ["savingsBaselineLabel", "savings_baseline_label", t.savingsBaselineLabel, input.savingsBaselineLabel],
      ] as const;
      const set: Partial<typeof tenders.$inferInsert> = {};
      for (const [key, field, before, after] of own) {
        if (before === after) continue;
        Object.assign(set, { [key]: after });
        note("tender", tenderId, field, before, after);
      }
      if (!sameNumber(t.savingsBaselineEur, input.savingsBaselineEur)) {
        set.savingsBaselineEur = input.savingsBaselineEur;
        note("tender", tenderId, "savings_baseline_eur", t.savingsBaselineEur, input.savingsBaselineEur);
      }
      if (Object.keys(set).length > 0) await tx.update(tenders).set(set).where(eq(tenders.id, tenderId));

      // Countries: removed, added, and budgets and splits of the ones kept.
      for (const c of removed) {
        const where = (table: typeof tenderChannelSplits | typeof tenderReferenceCpms | typeof tenderCountries) => and(eq(table.tenderId, tenderId), eq(table.countryCode, c.countryCode));
        await tx.delete(tenderChannelSplits).where(where(tenderChannelSplits));
        await tx.delete(tenderReferenceCpms).where(where(tenderReferenceCpms));
        await tx.delete(tenderCountries).where(where(tenderCountries));
        note("tender_country", `${tenderId}:${c.countryCode}`, "removed", { currency: c.currency, annualBudgetLocal: c.annualBudgetLocal }, null);
        costInputsChanged = true;
      }
      const existingCodes = new Set(countryRows.map((c) => c.countryCode));
      const added = input.countries.filter((c) => !existingCodes.has(c.code));
      if (added.length > 0) {
        await insertCountries(tx, tenderId, added, await snapshot(added.map((c) => c.code), createdOn));
        for (const c of added) note("tender_country", `${tenderId}:${c.code}`, "added", null, { currency: c.currency, annualBudgetLocal: c.budget, split: c.split });
        costInputsChanged = true;
      }
      for (const c of input.countries.filter((x) => existingCodes.has(x.code))) {
        const row = countryRows.find((r) => r.countryCode === c.code);
        if (row && !sameNumber(row.annualBudgetLocal, c.budget)) {
          await tx.update(tenderCountries).set({ annualBudgetLocal: c.budget }).where(and(eq(tenderCountries.tenderId, tenderId), eq(tenderCountries.countryCode, c.code)));
          note("tender_country", `${tenderId}:${c.code}`, "annual_budget_local", row.annualBudgetLocal, c.budget);
          costInputsChanged = true;
        }
        for (const channel of CHANNELS) {
          const split = splitRows.find((s) => s.countryCode === c.code && s.channel === channel);
          if (split && sameNumber(split.pct, c.split[channel])) continue;
          const where = and(eq(tenderChannelSplits.tenderId, tenderId), eq(tenderChannelSplits.countryCode, c.code), eq(tenderChannelSplits.channel, channel));
          if (split) await tx.update(tenderChannelSplits).set({ pct: c.split[channel] }).where(where);
          else await tx.insert(tenderChannelSplits).values({ tenderId, countryCode: c.code, channel, pct: c.split[channel] });
          note("tender_channel_split", `${tenderId}:${c.code}:${channel}`, "pct", split?.pct ?? null, c.split[channel]);
          costInputsChanged = true;
        }
      }

      // FX: one rate per non-EUR currency in scope; EUR stays 1.
      const fxWanted = new Map(input.fx.map((r) => [r.currency, r]));
      for (const row of fxRows.filter((r) => r.currency !== "EUR" && !fxWanted.has(r.currency as TenderInput["fx"][number]["currency"]))) {
        await tx.delete(tenderFxRates).where(and(eq(tenderFxRates.tenderId, tenderId), eq(tenderFxRates.currency, row.currency)));
        note("tender_fx_rate", `${tenderId}:${row.currency}`, "removed", { ratePerEur: row.ratePerEur, rateDate: row.rateDate, sourceLabel: row.sourceLabel }, null);
        costInputsChanged = true;
      }
      for (const r of input.fx) {
        const row = fxRows.find((x) => x.currency === r.currency);
        const entityId = `${tenderId}:${r.currency}`;
        if (!row) {
          await tx.insert(tenderFxRates).values({ tenderId, ...r });
          note("tender_fx_rate", entityId, "added", null, { ratePerEur: r.ratePerEur, rateDate: r.rateDate, sourceLabel: r.sourceLabel });
          costInputsChanged = true;
          continue;
        }
        const diffs = [
          ["rate_per_eur", row.ratePerEur, r.ratePerEur, !sameNumber(row.ratePerEur, r.ratePerEur)],
          ["rate_date", row.rateDate, r.rateDate, row.rateDate !== r.rateDate],
          ["source_label", row.sourceLabel, r.sourceLabel, row.sourceLabel !== r.sourceLabel],
        ] as const;
        if (!diffs.some((d) => d[3])) continue;
        await tx
          .update(tenderFxRates)
          .set({ ratePerEur: r.ratePerEur, rateDate: r.rateDate, sourceLabel: r.sourceLabel })
          .where(and(eq(tenderFxRates.tenderId, tenderId), eq(tenderFxRates.currency, r.currency)));
        for (const [field, before, after, changed] of diffs) if (changed) note("tender_fx_rate", entityId, field, before, after);
        costInputsChanged = true;
      }

      // Criteria: removed (unscored), changed, added; a change re-dates them all (D50).
      let criteriaChanged = false;
      for (const c of droppedCriteria) {
        await tx.delete(criteria).where(eq(criteria.id, c.id));
        note("criterion", c.id, "removed", { name: c.name, weight: c.weight }, null);
        criteriaChanged = true;
      }
      for (const [sort, c] of input.criteria.entries()) {
        const row = c.id ? known.get(c.id) : undefined;
        if (!row) {
          const [{ id }] = await tx
            .insert(criteria)
            .values({ tenderId, name: c.name, description: c.description, kind: c.kind, method: c.method, weight: c.weight, sort, fixedOn: today })
            .returning({ id: criteria.id });
          note("criterion", id, "added", null, { name: c.name, kind: c.kind, method: c.method, weight: c.weight });
          criteriaChanged = true;
          continue;
        }
        const diffs = [
          ["name", row.name, c.name],
          ["description", row.description, c.description],
          ["kind", row.kind, c.kind],
          ["method", row.method, c.method],
          ["weight", row.weight, c.weight],
        ] as const;
        const changed = diffs.filter(([, before, after]) => before !== after);
        if (changed.length === 0 && row.sort === sort) continue;
        await tx.update(criteria).set({ name: c.name, description: c.description, kind: c.kind, method: c.method, weight: c.weight, sort }).where(eq(criteria.id, row.id));
        for (const [field, before, after] of changed) note("criterion", row.id, field, before, after);
        if (changed.length > 0) criteriaChanged = true;
      }
      if (criteriaChanged) {
        const before = criteriaRows[0]?.fixedOn ?? null;
        await tx.update(criteria).set({ fixedOn: today }).where(eq(criteria.tenderId, tenderId));
        note("tender", tenderId, "criteria_fixed_on", before, today);
      }

      // Fee shares and effective commission rates in the benchmark depend on budgets and rates (D39).
      if (costInputsChanged) await syncTenderToBenchmark(tx, tenderId);
      const written = await recordChanges(tx, actor, changes);
      const refRows = await tx.select().from(tenderReferenceCpms).where(eq(tenderReferenceCpms.tenderId, tenderId));
      const insufficient = refRows
        .filter((r) => r.cpmLocal === null && r.overrideCpmLocal === null)
        .map((r) => ({ country: r.countryCode, channel: r.channel as ReferenceCpm["channel"], n: r.sampleSize }));
      return { ok: true, tenderId, changes: written, insufficient };
    });
  } catch (error) {
    if (isUniqueViolation(error, "tenders_reference_unique")) return { ok: false, errors: { reference: REFERENCE_TAKEN(input.reference) } };
    throw error;
  }
}
