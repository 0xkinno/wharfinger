"use client";
import { useState } from "react";
export function RescreenButton() {
  const [busy, setBusy] = useState(false); const [msg, setMsg] = useState("");
  const go = async () => { setBusy(true); setMsg(""); try { const r = await fetch("/api/payees/scan", { method: "POST" }); const j = await r.json(); if (!r.ok) setMsg(j.error ?? "refused"); else { setMsg(`Screened ${j.results.length} payees. Reloading.`); setTimeout(() => location.reload(), 900); } } catch (e: any) { setMsg(String(e.message).slice(0, 120)); } setBusy(false); };
  return (<div className="flex flex-wrap items-center gap-3"><button className="btn" onClick={go} disabled={busy}>{busy ? "Screening, about 30 seconds" : "Re-screen the list now"}</button>{msg && <span className="text-sm text-muted" role="status">{msg}</span>}</div>);
}
