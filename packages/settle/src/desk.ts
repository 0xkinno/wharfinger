// Decision desk rules. Pure and deterministic: the model only reads the email into fields and explains the verdict afterwards.
import type { PayeeStatus } from "./payees.ts";

export type Fields = { payee: string; amount: number | null; currency: string | null; reference: string | null; bank_change: boolean; pressure: boolean };
export type DeskDecision = "BLOCK" | "ESCALATE" | "HOLD" | "RELEASE";
export type Verdict = { decision: DeskDecision; reasons: string[] };
export const SINGLE_APPROVER_LIMIT_USD = 50_000;
const RANK: Record<DeskDecision, number> = { RELEASE: 0, HOLD: 1, ESCALATE: 2, BLOCK: 3 };

/** Strict reading of the model's answer: anything that is not the expected shape is rejected, never guessed. */
export function parseFields(raw: unknown): Fields | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const payee = typeof r.payee === "string" ? r.payee.trim().replace(/\s+/g, " ") : "";
  if (!payee || payee.length > 120) return null;
  const amount = typeof r.amount === "number" && Number.isFinite(r.amount) && r.amount >= 0 && r.amount < 1e12 ? r.amount : null;
  const currency = typeof r.currency === "string" && /^[A-Za-z]{3}$/.test(r.currency.trim()) ? r.currency.trim().toUpperCase() : null;
  const reference = typeof r.reference === "string" && r.reference.trim() && r.reference.length <= 60 ? r.reference.trim() : null;
  return { payee, amount, currency, reference, bank_change: r.bank_change === true, pressure: r.pressure === true };
}

export function decide(f: Fields | null, screening: PayeeStatus | "NOT_RUN"): Verdict {
  const hits: { d: DeskDecision; why: string }[] = [];
  if (!f) return { decision: "HOLD", reasons: ["the email could not be read into a payee and an amount"] };
  if (screening === "MATCH_CONFIRMED") hits.push({ d: "BLOCK", why: `${f.payee} matched a sanctions list and a second miner agreed` });
  else if (screening === "MATCH_UNCONFIRMED") hits.push({ d: "ESCALATE", why: `one miner reports a sanctions match for ${f.payee} and no second miner confirms it: a person must look` });
  else if (screening === "UNKNOWN" || screening === "NOT_RUN") hits.push({ d: "HOLD", why: "no usable sanctions answer, and a missing answer is never a pass" });
  if (f.bank_change) hits.push({ d: "HOLD", why: "the email changes the bank details: confirm by phone on the number already on file before paying" });
  if (f.amount !== null && (f.currency ?? "USD") === "USD" && f.amount > SINGLE_APPROVER_LIMIT_USD) hits.push({ d: "ESCALATE", why: `the amount is above the single approver limit of $${SINGLE_APPROVER_LIMIT_USD.toLocaleString("en-US")}` });
  if (f.amount === null) hits.push({ d: "HOLD", why: "the email states no amount" });
  if (!hits.length) return { decision: "RELEASE", reasons: [`${f.payee} screened clear and nothing else in the email needs a person (the settlement gate still checks the statement and keys)`] };
  const top = hits.reduce((a, b) => (RANK[b.d] > RANK[a.d] ? b : a)).d;
  return { decision: top, reasons: hits.sort((a, b) => RANK[b.d] - RANK[a.d]).map((h) => h.why) };
}
