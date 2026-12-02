import { q } from "@/lib/db";
import { screenName } from "@/lib/payees";
import { readEmail, explain, MODEL } from "@/lib/hunyuan";
import { parseFields, decide } from "../../../../../packages/settle/src/desk.ts";
import { missingEnv, notConfigured } from "@/lib/guard";
export const dynamic = "force-dynamic"; export const maxDuration = 120;

// A visitor may run the desk, within a daily cap and with a short pause between runs, because every run buys real Telegraph answers.
const DAILY_RUNS = 40, PAUSE_SECONDS = 8, MAX_CHARS = 3500;
const usd = (u: number) => `$${(u / 1e6).toFixed(2)}`;

export async function POST(req: Request) {
  { const m = missingEnv(["DATABASE_URL", "HOUSE_PRIVATE_KEY", "OPENROUTER_API_KEY"]); if (m.length) return notConfigured(m); }
  const b = await req.json().catch(() => ({})); const email = String(b.email ?? "").trim();
  if (email.length < 20 || email.length > MAX_CHARS) return Response.json({ error: `paste an email between 20 and ${MAX_CHARS} characters` }, { status: 400 });
  const recent = (await q<{ n: number; last: string | null }>("select count(*)::int as n, max(at)::text as last from desk_runs where at > now() - interval '1 day'"))[0];
  if (recent.n >= DAILY_RUNS) return Response.json({ error: "the desk has used its daily budget of live runs" }, { status: 429 });
  if (recent.last && Date.now() - Date.parse(recent.last) < PAUSE_SECONDS * 1000) return Response.json({ error: `another run just finished; try again in a few seconds` }, { status: 429 });
  await q("insert into desk_runs (payee, decision) values (null, 'RUNNING')");
  try {
    const read = await readEmail(email); const fields = parseFields(read.parsed);
    let screen: Awaited<ReturnType<typeof screenName>> | null = null; let screenError: string | null = null;
    if (fields) { try { screen = await screenName(fields.payee); } catch (e: any) { screenError = String(e.message).slice(0, 140); } }
    const verdict = decide(fields, screen ? screen.status : "NOT_RUN");
    const facts: Record<string, unknown> = { decision: verdict.decision, payee: fields?.payee ?? "unreadable", amount: fields?.amount != null ? `${fields.amount.toLocaleString("en-US")} ${fields.currency ?? ""}`.trim() : "not stated", reasons_from_the_rules: verdict.reasons };
    if (screen) facts.sanctions_screening = `${screen.status.replaceAll("_", " ").toLowerCase()}, bought from Telegraph, receipt ${screen.first.receipt.slice(0, 14)}`;
    const memo = fields ? await explain(facts, verdict.decision).catch(() => ({ text: "", usage: {} as any })) : { text: "", usage: {} as any };
    const modelCost = Number(read.usage?.cost ?? 0) + Number((memo.usage as any)?.cost ?? 0);
    await q("update desk_runs set payee=$1, decision=$2, cost_uusdc=$3, model_cost_usd=$4 where id=(select max(id) from desk_runs)", [fields?.payee ?? null, verdict.decision, screen?.cost ?? 0, modelCost]);
    return Response.json({ model: MODEL, provider: read.provider, fields, screening: screen ? { status: screen.status, first: screen.first, second: screen.second, cost: usd(screen.cost) } : { error: screenError }, verdict, memo: memo.text || null,
      costs: { telegraph: usd(screen?.cost ?? 0), model: `$${modelCost.toFixed(4)}` } });
  } catch (e: any) { await q("update desk_runs set decision='ERROR' where id=(select max(id) from desk_runs)"); return Response.json({ error: String(e.message).slice(0, 160) }, { status: 502 }); }
}
