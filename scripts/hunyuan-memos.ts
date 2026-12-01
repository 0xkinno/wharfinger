// Decision memos for the settlement gate, written by Tencent Hunyuan (tencent/hy4 through OpenRouter, pinned to Tencent as the provider).
// The rules in packages/settle decide; the model only explains, and its text is rejected unless it states the same decision and invents no number.
// Usage: NODE_USE_ENV_PROXY=1 pnpm exec tsx scripts/hunyuan-memos.ts   (needs OPENROUTER_API_KEY).
// Output: evidence/settlement/memos.json and apps/web/fixtures/settlement-memos.json
import { readFileSync, writeFileSync } from "node:fs";
import { loadEnv } from "./lib/env.ts";
import { gate, type Mandate, type Screening } from "../packages/settle/src/index.ts";
import type { SignedStatement } from "../packages/statement/src/index.ts";
loadEnv();
const KEY = process.env.OPENROUTER_API_KEY;
if (!KEY) { console.error("set OPENROUTER_API_KEY"); process.exit(2); }
const MODEL = "tencent/hy4";
const base: SignedStatement = JSON.parse(readFileSync("examples/statement.sample.json", "utf8"));
const sc: Record<string, Screening> = JSON.parse(readFileSync("evidence/settlement/screening.json", "utf8"));
const run = JSON.parse(readFileSync("evidence/settlement/run.json", "utf8"));
const NAME = "Nordic Bulk Owners Oy", BAD = "Rosoboronexport";
const m: Mandate = { payer: "charterer", payeeName: NAME, payeeAddress: "payee", analystAddress: base.analyst!.address, ownerAddress: base.countersign!.address, maxUusdc: 10_000_000_000n };
const tampered = structuredClone(base);
{ const i = tampered.body.result.intervals.length - 1; tampered.body.result.intervals[i].to += 1; tampered.body.result.intervals[i].minutes += 1; }
const { countersign: _c, ...unsigned } = base;
const cases: [string, SignedStatement, Mandate, Screening][] = [
  ["Tampered statement: one minute added", tampered, m, sc[NAME]],
  ["Owner has not countersigned", unsigned as SignedStatement, m, sc[NAME]],
  ["Payee matches a sanctions list", base, { ...m, payeeName: BAD }, sc[BAD]],
  ["Everything checks", base, m, sc[NAME]],
];
const usd = (u: bigint) => `$${(Number(u) / 1e6).toLocaleString("en-US", { minimumFractionDigits: 2 })}`;
const out: any[] = [];
for (let i = 0; i < cases.length; i++) {
  const [label, s, mm, scr] = cases[i];
  const g = await gate(s, mm, scr);
  const settled = run.results[i]?.settlement;
  const facts: Record<string, unknown> = {
    decision: g.decision, invoice_amount: usd(BigInt(s.body.result.amountUusdc)), payment_released_now: g.payUusdc > 0n ? usd(g.payUusdc) : "nothing",
    payee: mm.payeeName, reasons_from_the_rules: g.reasons.map((r) => r.text),
  };
  const failed = g.checks.filter((c) => !c.pass).map((c) => `${c.name}: ${c.detail}`);
  if (failed.length) facts.failed_checks = failed;
  if (scr) facts.sanctions_screening = `${scr.matched ? "the payee matched a sanctions list entry" : "no sanctions match"}, bought from Telegraph miner ${scr.minerId}, receipt ${scr.receiptHash.slice(0, 14)}`;
  if (settled) facts.settlement = "sent on Solana devnet as a test token (not USDC) and read back from the chain";
  const factsText = JSON.stringify(facts);
  const allowed = new Set((factsText.match(/[\d][\d,.]*/g) ?? []).map((x) => x.replace(/[.,]+$/, "")));
  let text = "", usage: any = null, tries = 0;
  while (tries++ < 4) {
    const r = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST", headers: { authorization: `Bearer ${KEY}`, "content-type": "application/json" },
      body: JSON.stringify({
        model: MODEL, max_tokens: 700, temperature: 0.2, reasoning: { enabled: false }, provider: { order: ["tencent"], allow_fallbacks: false },
        messages: [
          { role: "system", content: "You write a short note of 60 to 100 words from a demurrage analyst to a payments approver at a charterer, in the first person plural. The decision in the facts was made by fixed rules and is final: state it in capitals exactly as given, then explain why by restating the reasons and failed checks from the facts in plain words, and add nothing that is not in the facts (no recommendations, no next steps, no assumptions). Never change, soften or second-guess the decision. Do not invent facts, names or numbers. Do not mention the facts format, field names, nulls or hashes. Plain sentences, no lists, no markdown, no headings." },
          { role: "user", content: `Facts:\n${factsText}` },
        ],
      }),
    });
    const j: any = await r.json();
    const t: string = j.choices?.[0]?.message?.content?.trim() ?? "";
    usage = j.usage;
    const nums = (t.match(/[\d][\d,.]*/g) ?? []).map((x) => x.replace(/[.,]+$/, ""));
    const badNum = nums.filter((n) => !allowed.has(n) && Number(n.replace(/,/g, "")) > 10);
    if (t && t.toUpperCase().includes(g.decision.replace("_", " ")) && !badNum.length && j.provider === "Tencent") { text = t; break; }
    console.log(label, "attempt", tries, "rejected:", !t ? "empty" : !t.toUpperCase().includes(g.decision) ? "decision missing" : badNum.length ? `numbers ${badNum}` : `provider ${j.provider}`);
  }
  if (!text) throw new Error(`no valid memo for ${label}`);
  out.push({ label, decision: g.decision, text, usage });
  console.log(label, "->", g.decision, text.length, "chars");
}
const doc = { model: MODEL, provider: "Tencent (pinned through OpenRouter)", generatedAt: new Date().toISOString(), rule: "The rules decide; the memo is rejected unless it states the same decision and invents no number.", memos: out };
writeFileSync("evidence/settlement/memos.json", JSON.stringify(doc, null, 1) + "\n");
writeFileSync("apps/web/fixtures/settlement-memos.json", JSON.stringify(doc, null, 1) + "\n");
console.log("wrote memos");
