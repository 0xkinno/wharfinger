import { NoData, now, type Args, type Cap } from "./kit.ts";
import { MARKETS } from "./markets.ts";
import { CHAIN } from "./chain.ts";
import { SECURITY } from "./security.ts";
import { WORLD } from "./world.ts";
import { MORE } from "./more.ts";
import { SAY } from "./say.ts";

export * from "./kit.ts";
export { nameScore } from "./world.ts";
export const CAPS: Cap[] = [...MARKETS, ...CHAIN, ...SECURITY, ...WORLD, ...MORE];
export const capBySlug = (slug: string) => CAPS.find((c) => c.slug === slug);

/** Runs a capability and always returns a readable body. A source failure is a 502; a request with nothing to report is a 200 that says so. */
export async function answer(cap: Cap, args: Args): Promise<{ status: number; body: Record<string, unknown> }> {
  try { const found = await cap.run(args); const said = !found.answer && SAY[cap.slug] ? { answer: SAY[cap.slug](found) } : {}; return { status: 200, body: { ...said, ...found, source: cap.source } }; }
  catch (e: any) {
    if (e instanceof NoData) return { status: 200, body: { found: false, answer: e.message, note: e.message, source: cap.source, checked_at: now() } };
    return { status: 502, body: { error: "upstream_unavailable", detail: String(e?.message ?? e).slice(0, 160) } };
  }
}
