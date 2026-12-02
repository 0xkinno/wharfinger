import { q } from "@/lib/db";
import { GlowCard, Chip } from "@/components/ui";
import { short } from "@/lib/fmt";
import { EXPLORER, FACILITATOR, MONAD_USDC, PRICE_USD } from "@/lib/gate402";
export const dynamic = "force-dynamic"; export const metadata = { title: "Paid gate" };
const usd = (u: number) => `$${(u / 1e6).toFixed(2)}`;
const chip = (d: string) => (d === "RELEASE" ? "AGREED" : d === "BLOCK" ? "REFUSED" : d === "ESCALATE" ? "DISPUTED" : "REVIEW");

export default async function Gate() {
  let rows: { at: string; payee: string; decision: string; price_uusdc: string; cost_uusdc: string; tx: string; payer: string | null }[] = [];
  try { rows = await q("select at::text, payee, decision, price_uusdc::text, cost_uusdc::text, tx, payer from gate_sales where tx is not null order by id desc limit 30"); } catch {}
  const rev = rows.reduce((a, r) => a + Number(r.price_uusdc), 0), cost = rows.reduce((a, r) => a + Number(r.cost_uusdc), 0);
  return (<div className="space-y-10">
    <div><p className="eyebrow mb-2">Agent commerce on Monad</p><h1 className="text-5xl mb-3">Paid gate</h1>
      <p className="text-muted max-w-[50em]">Other agents can buy the release check. They pay {PRICE_USD} in USDC on Monad testnet over x402, with no gas on their side. We spend about $0.01 on Telegraph to screen the payee live, and return a verdict with receipts. This page is the ledger: what came in, what it cost, and the transaction for each sale.</p></div>
    <div className="grid md:grid-cols-4 gap-4">
      <GlowCard className="p-5"><div className="eyebrow mb-1">Sales</div><div className="text-3xl">{rows.length}</div></GlowCard>
      <GlowCard className="p-5"><div className="eyebrow mb-1">Revenue (Monad)</div><div className="text-3xl">{usd(rev)}</div></GlowCard>
      <GlowCard className="p-5"><div className="eyebrow mb-1">Cost (Telegraph)</div><div className="text-3xl">{usd(cost)}</div></GlowCard>
      <GlowCard className="p-5"><div className="eyebrow mb-1">Margin</div><div className="text-3xl">{usd(rev - cost)}</div></GlowCard></div>
    <div className="card p-5 overflow-x-auto"><div className="eyebrow mb-3">Last sales, newest first</div>
      {rows.length ? <table className="sheet"><thead><tr><th>When</th><th>Payee checked</th><th>Verdict</th><th>Paid</th><th>Cost</th><th>Monad transaction</th></tr></thead><tbody>
        {rows.map((r) => <tr key={r.tx}><td className="mono">{r.at.slice(0, 19)}</td><td className="wrapok">{r.payee}</td><td><Chip s={chip(r.decision)} label={r.decision} /></td><td>{usd(Number(r.price_uusdc))}</td><td>{usd(Number(r.cost_uusdc))}</td><td className="mono"><a className="underline" href={EXPLORER + r.tx}>{short(r.tx, 8)}</a></td></tr>)}</tbody></table>
        : <p className="text-sm text-muted">No paid sales yet.</p>}</div>
    <div className="grid md:grid-cols-2 gap-4">
      <GlowCard className="p-5"><div className="eyebrow mb-1">Call it</div><pre className="mono text-xs whitespace-pre-wrap break-all">{"GET /api/gate/check?payee=Rosoboronexport&amount=33900&bank_change=true\n-> 402 with price and pay-to\n-> retry with a signed USDC authorization\n-> 200 with the verdict"}</pre><p className="text-sm mt-2">Script: <span className="mono">pnpm exec tsx scripts/monad-buyer.ts "Name"</span></p></GlowCard>
      <GlowCard className="p-5"><div className="eyebrow mb-1">Real and limits</div><p className="text-sm">Monad testnet USDC <span className="mono">{short(MONAD_USDC, 6)}</span>, settled by the hosted facilitator ({new URL(FACILITATOR).host}). Testnet money, real transactions. The verdict is evidence for a person; name screening can match the wrong entity.</p></GlowCard></div>
  </div>);
}
