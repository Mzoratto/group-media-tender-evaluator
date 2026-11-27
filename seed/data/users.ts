import { seedUuid } from "../ids";

// Fictional people. The role switcher (slice 02) picks one of them; it is not access control.
export const SEED_USERS = [
  { key: "petra", name: "Petra Valentová", title: "Group Procurement Specialist", role: "procurement", canApprove: false },
  { key: "martin", name: "Martin Krejčí", title: "Group Procurement Lead", role: "procurement", canApprove: true },
  { key: "ana", name: "Ana Popescu", title: "Group Marketing Director", role: "marketing", canApprove: true },
  { key: "tomasz", name: "Tomasz Zieliński", title: "Head of Media", role: "media", canApprove: false },
  { key: "ivana", name: "Ivana Horvat", title: "Brand & CRM Manager", role: "brand_crm", canApprove: false },
  { key: "laura", name: "Laura Kazlauskienė", title: "Legal & Compliance Counsel", role: "legal", canApprove: false },
].map((u) => ({ ...u, id: seedUuid(`user:${u.key}`), isDefault: u.key === "petra" }));

export const SEED_BUYER_ID = seedUuid("user:petra");
