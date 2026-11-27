import { seedUuid } from "../ids";

// Fictional people. The role switcher (slice 02) picks one of them; it is not access control.
// Group users have no home country; the two local marketing managers (D42) open tenders in their country.
export const SEED_USERS = [
  { key: "petra", name: "Petra Valentová", title: "Group Procurement Specialist", role: "procurement", canApprove: false, homeCountry: null },
  { key: "martin", name: "Martin Krejčí", title: "Group Procurement Lead", role: "procurement", canApprove: true, homeCountry: null },
  { key: "ana", name: "Ana Popescu", title: "Group Marketing Director", role: "marketing", canApprove: true, homeCountry: null },
  { key: "tomasz", name: "Tomasz Zieliński", title: "Head of Media", role: "media", canApprove: false, homeCountry: null },
  { key: "ivana", name: "Ivana Horvat", title: "Brand & CRM Manager", role: "brand_crm", canApprove: false, homeCountry: null },
  { key: "laura", name: "Laura Kazlauskienė", title: "Legal & Compliance Counsel", role: "legal", canApprove: false, homeCountry: null },
  { key: "zofia", name: "Zofia Brzezińska", title: "Marketing Manager Poland", role: "marketing", canApprove: false, homeCountry: "PL" },
  { key: "ilinca", name: "Ilinca Vrânceanu", title: "Marketing Manager Romania", role: "marketing", canApprove: false, homeCountry: "RO" },
].map((u) => ({ ...u, id: seedUuid(`user:${u.key}`), isDefault: u.key === "petra" }));

export const SEED_BUYER_ID = seedUuid("user:petra");
