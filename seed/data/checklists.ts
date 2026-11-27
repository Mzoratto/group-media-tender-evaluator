import { COUNTRY_CODES, countryName } from "@/domain/countries";
import { seedUuid } from "../ids";
import { SEED_USERS } from "./users";

// Placeholder checklist items per country and topic (slice 04). They name what Legal should look at;
// they are not rules and say nothing about what the rules are.

const laura = SEED_USERS.find((u) => u.key === "laura");
if (!laura) throw new Error("Seed user laura missing");
const lauraId = laura.id;

const TEMPLATES = {
  gambling_advertising: [
    (c: string) => `Placeholder: confirm the current rules on content and responsible-gambling messages in gambling advertising in ${c}.`,
    (c: string) => `Placeholder: confirm the current rules on timing and placement of gambling advertising (TV, online, out-of-home) in ${c}.`,
  ],
  sponsorship: [
    (c: string) => `Placeholder: confirm the current rules on sports sponsorship by gambling operators in ${c}.`,
    (c: string) => `Placeholder: confirm which approvals Legal needs before a sponsorship contract is signed in ${c}.`,
  ],
} as const;

export function seedChecklistItems(now: Date) {
  return COUNTRY_CODES.flatMap((code) =>
    (Object.keys(TEMPLATES) as (keyof typeof TEMPLATES)[]).flatMap((topic) =>
      TEMPLATES[topic].map((make, i) => ({
        id: seedUuid(`checklist:${code}:${topic}:${i}`),
        countryCode: code,
        topic,
        text: make(countryName(code)),
        isPlaceholder: true,
        archived: false,
        updatedBy: lauraId,
        updatedAt: now,
      })),
    ),
  );
}
