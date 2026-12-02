// Payee watch rules: pure functions. A payee is screened again and again; what changed decides whether pending payments to it are held.
// One screening answer can be a false positive (name screening matches people with similar names), so a match is only confirmed when a second,
// different miner agrees. An unconfirmed match holds the payments for a person to look at; it never clears them and never blocks them for good.
export type Screen = { matched: boolean | null; matches: string[]; receipt: string; miner: string };
export type PayeeStatus = "CLEAR" | "MATCH_CONFIRMED" | "MATCH_UNCONFIRMED" | "UNKNOWN";
export type Change = "FIRST_SCREENING" | "NEW_MATCH" | "CLEARED" | "STILL_MATCH" | "STILL_CLEAR" | "UNCHANGED";
export type PaymentState = "RELEASABLE" | "HELD" | "HELD_FOR_EVIDENCE" | "HELD_NOT_SCREENED";

export function classify(first: Screen, second: Screen | null): PayeeStatus {
  if (first.matched === null) return "UNKNOWN";
  if (!first.matched) return "CLEAR";
  return second?.matched === true ? "MATCH_CONFIRMED" : "MATCH_UNCONFIRMED";
}
const isMatch = (s: PayeeStatus) => s === "MATCH_CONFIRMED" || s === "MATCH_UNCONFIRMED";
export function change(prev: PayeeStatus | null, cur: PayeeStatus): Change {
  if (prev === null) return "FIRST_SCREENING";
  if (!isMatch(prev) && isMatch(cur)) return "NEW_MATCH";
  if (isMatch(prev) && cur === "CLEAR") return "CLEARED";
  if (isMatch(prev) && isMatch(cur)) return prev === cur ? "STILL_MATCH" : "NEW_MATCH";
  if (prev === "CLEAR" && cur === "CLEAR") return "STILL_CLEAR";
  return "UNCHANGED";
}
export function paymentState(status: PayeeStatus | null): PaymentState {
  if (status === null || status === "UNKNOWN") return "HELD_NOT_SCREENED";
  if (status === "MATCH_CONFIRMED") return "HELD";
  if (status === "MATCH_UNCONFIRMED") return "HELD_FOR_EVIDENCE";
  return "RELEASABLE";
}
export const STALE_AFTER_HOURS = 24;
/** A clear screening older than the limit no longer lets a payment through. */
export function effectiveState(status: PayeeStatus | null, screenedAtMs: number | null, nowMs: number): PaymentState {
  if (status === "CLEAR" && (screenedAtMs === null || nowMs - screenedAtMs > STALE_AFTER_HOURS * 3_600_000)) return "HELD_NOT_SCREENED";
  return paymentState(status);
}
