import { describe, it, expect } from "vitest";
import { CAPS, answer, nameScore, NoData, domainOf } from "../packages/miners/src/index.ts";
import { isPublicIp } from "../packages/miners/src/security.ts";

describe("provider suite", () => {
  it("has unique slugs and a sample that satisfies every required parameter", () => {
    expect(new Set(CAPS.map((c) => c.slug)).size).toBe(CAPS.length);
    for (const c of CAPS) for (const p of c.params.filter((x) => x.required)) expect(c.sample[p.name], `${c.slug}.${p.name}`).toBeTruthy();
  });
  it("never serves the same intent from two miners", () => { const all = CAPS.flatMap((c) => c.intents); expect(new Set(all).size).toBe(all.length); });
  it("matches names on distinctive words, not shared generic ones", () => {
    expect(nameScore("Rosoboronexport", "ROSOBORONEXPORT JSC")).toBe(1);
    expect(nameScore("Kotka Port Services Oy", "PORT SERVICES LLC")).toBe(0);
  });
  it("answers an unanswerable request with a readable 200 and a source failure with 502", async () => {
    const base = { ...CAPS[0] };
    expect((await answer({ ...base, run: async () => { throw new NoData("nothing"); } }, {})).body.found).toBe(false);
    expect((await answer({ ...base, run: async () => { throw new Error("source answered 500"); } }, {})).status).toBe(502);
  });
  it("refuses to probe private addresses", () => {
    for (const ip of ["127.0.0.1", "10.0.0.5", "192.168.1.1", "169.254.169.254", "::1"]) expect(isPublicIp(ip), ip).toBe(false);
    expect(isPublicIp("8.8.8.8")).toBe(true);
    expect(domainOf("https://user@Example.com:8443/x")).toBe("example.com");
  });
});
