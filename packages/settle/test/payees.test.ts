import { describe, it, expect } from "vitest";
import { classify, change, paymentState, effectiveState } from "../src/payees.ts";
const s = (matched: boolean | null, miner = "1") => ({ matched, matches: [], receipt: "0xr", miner });
describe("payee watch rules", () => {
  it("classifies: clear, confirmed by a second miner, unconfirmed, unknown", () => {
    expect(classify(s(false), null)).toBe("CLEAR"); expect(classify(s(true), s(true, "2"))).toBe("MATCH_CONFIRMED");
    expect(classify(s(true), s(false, "2"))).toBe("MATCH_UNCONFIRMED"); expect(classify(s(true), null)).toBe("MATCH_UNCONFIRMED"); expect(classify(s(null), null)).toBe("UNKNOWN");
  });
  it("reports what changed since the last screening", () => {
    expect(change(null, "CLEAR")).toBe("FIRST_SCREENING"); expect(change("CLEAR", "MATCH_CONFIRMED")).toBe("NEW_MATCH"); expect(change("CLEAR", "MATCH_UNCONFIRMED")).toBe("NEW_MATCH");
    expect(change("MATCH_CONFIRMED", "CLEAR")).toBe("CLEARED"); expect(change("MATCH_CONFIRMED", "MATCH_CONFIRMED")).toBe("STILL_MATCH"); expect(change("CLEAR", "CLEAR")).toBe("STILL_CLEAR");
    expect(change("MATCH_UNCONFIRMED", "MATCH_CONFIRMED")).toBe("NEW_MATCH");
  });
  it("holds payments: confirmed match holds, unconfirmed holds for evidence, unscreened holds, only clear releases", () => {
    expect(paymentState("MATCH_CONFIRMED")).toBe("HELD"); expect(paymentState("MATCH_UNCONFIRMED")).toBe("HELD_FOR_EVIDENCE"); expect(paymentState(null)).toBe("HELD_NOT_SCREENED");
    expect(paymentState("UNKNOWN")).toBe("HELD_NOT_SCREENED"); expect(paymentState("CLEAR")).toBe("RELEASABLE");
  });
  it("a clear screening goes stale after 24 hours", () => {
    const now = Date.parse("2026-12-02T12:00:00Z");
    expect(effectiveState("CLEAR", now - 3_600_000, now)).toBe("RELEASABLE"); expect(effectiveState("CLEAR", now - 25 * 3_600_000, now)).toBe("HELD_NOT_SCREENED"); expect(effectiveState("MATCH_CONFIRMED", now - 25 * 3_600_000, now)).toBe("HELD");
  });
});
