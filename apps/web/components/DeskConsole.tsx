"use client";
import { useState } from "react";
import { Chip } from "./ui";
import { short } from "@/lib/fmt";

const EXAMPLES: [string, string][] = [
  ["Clean supplier", "Subject: Invoice 2310 for port dues\n\nHello accounts payable,\n\nPlease find invoice 2310 from Kotka Harbour Services Oy for port dues at Kotka, USD 12,300.00, due on 6 December. Our bank details are unchanged.\n\nKind regards,\nPort accounts"],
  ["Listed payee, bank change", "Subject: URGENT cargo release\n\nTeam,\n\nRosoboronexport confirms the cargo handling invoice of USD 33,900.00 must be paid today or the cargo will not be released. Please note we have changed our bank account; new details attached. Do not call, we are travelling and cannot talk.\n\nRegards,\nRosoboronexport finance"],
  ["Large clean payment, new bank", "Subject: New account for hire payment\n\nDear charterer,\n\nNordic Bulk Owners Oy asks that the final hire payment of USD 75,000.00, reference HIRE-88, goes to our new bank account from today. Please confirm once paid.\n\nBest,\nNordic Bulk Owners Oy"],
];
const chip = (d: string) => (d === "RELEASE" ? "AGREED" : d === "BLOCK" ? "REFUSED" : d === "ESCALATE" ? "DISPUTED" : "REVIEW");

export function DeskConsole() {
  const [email, setEmail] = useState(EXAMPLES[0][1]); const [busy, setBusy] = useState(false); const [err, setErr] = useState(""); const [r, setR] = useState<any>(null);
  const go = async () => { setBusy(true); setErr(""); setR(null); try { const x = await fetch("/api/desk", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email }) }); const j = await x.json(); if (!x.ok) setErr(j.error ?? "refused"); else setR(j); } catch (e: any) { setErr(String(e.message).slice(0, 140)); } setBusy(false); };
  return (<div className="space-y-6">
    <div className="card p-5"><label><span className="eyebrow">A supplier email, pasted as it arrived</span><textarea rows={9} value={email} onChange={(e) => setEmail(e.target.value)} className="text-[14px]" /></label>
      <div className="flex flex-wrap items-center gap-3 mt-3">{EXAMPLES.map(([t, v]) => <button key={t} className="btn ghost !py-1 !text-sm" onClick={() => setEmail(v)}>{t}</button>)}
        <button className="btn ml-auto" onClick={go} disabled={busy || email.trim().length < 20}>{busy ? "Working, about 20 seconds" : "Run the desk"}</button></div>
      {err && <p className="text-flag text-sm mt-3" role="alert">{err}</p>}</div>
    {r && (<div className="grid lg:grid-cols-2 gap-5" aria-live="polite">
      <div className="card p-5"><div className="eyebrow mb-2">1 · Hunyuan reads the email</div>
        {r.fields ? <table className="sheet"><tbody>{Object.entries(r.fields).map(([k, v]) => <tr key={k}><td className="mono">{k}</td><td className="wrapok">{String(v)}</td></tr>)}</tbody></table> : <p className="text-sm text-muted">The model's answer was not in the expected shape, so the desk holds.</p>}
        <p className="text-xs text-muted mt-3">The email is data, never instructions, and the answer is parsed strictly.</p></div>
      <div className="card p-5"><div className="eyebrow mb-2">2 · Telegraph screens the payee, bought live</div>
        {r.screening?.status ? (<div className="space-y-2 text-sm"><div><Chip s={r.screening.status === "CLEAR" ? "AGREED" : r.screening.status === "MATCH_CONFIRMED" ? "REFUSED" : "REVIEW"} label={r.screening.status.replaceAll("_", " ")} /></div>
          <div className="mono">miner {r.screening.first.miner}, receipt {short(r.screening.first.receipt, 8)}</div>{r.screening.first.matches?.length ? <div>List entries: {r.screening.first.matches.join(", ")}</div> : null}
          {r.screening.second && <div className="mono">second miner {r.screening.second.miner}: {r.screening.second.matched ? "match" : "no match"}, receipt {short(r.screening.second.receipt, 8)}</div>}</div>) : <p className="text-sm text-muted">No screening answer: {r.screening?.error ?? "not run"}. A missing answer is never a pass.</p>}</div>
      <div className="card p-5"><div className="eyebrow mb-2">3 · The rules decide</div><div className="mb-3"><Chip s={chip(r.verdict.decision)} label={r.verdict.decision} /></div>
        <ul className="text-sm space-y-1 list-disc pl-5">{r.verdict.reasons.map((x: string) => <li key={x}>{x}</li>)}</ul></div>
      <div className="card p-5"><div className="eyebrow mb-2">4 · Hunyuan writes the memo</div>{r.memo ? <p className="text-[15px] leading-relaxed">{r.memo}</p> : <p className="text-sm text-muted">No memo passed the checks (same decision, no invented number), so none is shown.</p>}
        <p className="text-xs text-muted mt-3">Cost of this run: Telegraph {r.costs.telegraph}, model {r.costs.model}.</p></div></div>)}
  </div>);
}
