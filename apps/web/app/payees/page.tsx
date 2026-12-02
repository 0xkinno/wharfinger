import Link from "next/link";
import { GlowCard, Chip } from "@/components/ui";
import { RescreenButton } from "@/components/RescreenButton";
import { overview } from "@/lib/payees";
import { hasDb } from "@/lib/db";
import { usd, short } from "@/lib/fmt";
export const dynamic = "force-dynamic"; export const metadata = { title: "Payee watch" };
const chip = (s: string | null) => (s === "CLEAR" ? "AGREED" : s === "MATCH_CONFIRMED" ? "REFUSED" : s === "MATCH_UNCONFIRMED" ? "REVIEW" : "INSUFFICIENT");
const pchip = (s: string) => (s === "RELEASABLE" ? "AGREED" : s === "HELD" ? "REFUSED" : "REVIEW");
export default async function Payees() {
  const o = hasDb() ? await overview().catch(() => null) : null;
  return (<div className="space-y-10">
    <div><p className="eyebrow mb-2">Continuous intelligence</p><h1 className="text-5xl mb-3">Payee watch</h1>
      <p className="text-muted max-w-[50em]">A payee that was clean when you onboarded it can be listed tomorrow. Nothing about the invoice changes, so only a scheduled screening can catch it. Every payee here is screened again through Telegraph on a schedule, and a new match holds every pending payment to it. One miner's match is not trusted alone: a second, different miner must agree, otherwise the payments are held for a person to look.</p></div>
    {!o ? <GlowCard className="p-6 text-muted">The watch needs the database; it is not available in this deployment.</GlowCard> : (<>
      <div className="flex flex-wrap items-center justify-between gap-4"><div className="text-sm text-muted">Last screened {o.lastScan ? new Date(o.lastScan).toISOString().slice(0, 16).replace("T", " ") + " UTC" : "never"}. Bought with the house key, about one cent a screening, scheduled every six hours.</div><RescreenButton /></div>
      <GlowCard className="p-5 scroll-x" tabIndex={0}><table className="sheet"><thead><tr><th>Payee</th><th>Status</th><th>Change</th><th>List entries</th><th>Second miner</th><th>Receipt</th></tr></thead><tbody>
        {o.payees.map((p) => (<tr key={p.id}><td className="wrapok"><b>{p.name}</b><div className="text-xs text-muted">{p.note}</div></td><td><Chip s={chip(p.status)} label={(p.status ?? "NOT SCREENED").replaceAll("_", " ")} /></td><td className="mono">{(p.change ?? "").replaceAll("_", " ").toLowerCase()}</td>
          <td className="wrapok text-sm" style={{ minWidth: 200 }}>{p.matches?.length ? p.matches.join(", ") : <span className="text-muted">none</span>}</td>
          <td className="mono text-sm">{p.second ? `${p.second.miner}: ${p.second.matched ? "match" : "no match"}` : <span className="text-muted">not needed</span>}</td><td className="mono">{short(p.receipt_hash, 8)}</td></tr>))}</tbody></table></GlowCard>
      <section><h2 className="text-3xl mb-3">Pending payments</h2>
        <GlowCard className="p-5 scroll-x" tabIndex={0}><table className="sheet"><thead><tr><th>Reference</th><th>Payee</th><th className="r">Amount</th><th>Due</th><th>State</th><th>Why</th></tr></thead><tbody>
          {o.payments.map((x) => (<tr key={x.reference}><td className="mono">{x.reference}<div className="text-xs text-muted" style={{ fontFamily: "inherit" }}>{x.description}</div></td><td className="wrapok">{x.payee}</td><td className="num">{usd(BigInt(x.amount_uusdc))}</td><td className="mono">{x.due_on ?? ""}</td><td><Chip s={pchip(x.state)} label={x.state.replaceAll("_", " ")} /></td><td className="wrapok text-muted text-sm" style={{ minWidth: 260 }}>{x.reason}</td></tr>))}</tbody></table></GlowCard></section>
      <p className="text-xs text-muted max-w-[52em]">Releasable means only that screening does not stand in the way. The <Link className="underline" href="/settle">settlement gate</Link> still checks the statement, both keys, the receipt and the payer's authority before anything is paid. Name screening can match the wrong entity, which is why a single match is held for evidence and never decided by code. Names of listed entities are public sanctions-list entries; the other payees and amounts are illustrative.</p></>)}
  </div>);
}
