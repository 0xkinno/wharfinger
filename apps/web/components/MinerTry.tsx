"use client";
import { useState } from "react";
import { GlowCard } from "./ui";
type Cap = { slug: string; title: string; about: string; intents: string[]; source: string; params: { name: string; desc: string }[]; sample: Record<string, string> };
export function MinerTry({ caps }: { caps: Cap[] }) {
  const [find, setFind] = useState(""); const [slug, setSlug] = useState(caps[0].slug);
  const cap = caps.find((c) => c.slug === slug)!;
  const [args, setArgs] = useState<Record<string, string>>(cap.sample); const [out, setOut] = useState(""); const [busy, setBusy] = useState(false);
  const pick = (c: Cap) => { setSlug(c.slug); setArgs(c.sample); setOut(""); };
  const url = `/api/m/${slug}?${new URLSearchParams(Object.entries(args).filter(([, v]) => v))}`;
  const run = async () => { setBusy(true); const t = performance.now(); try { const r = await fetch(url); setOut(`HTTP ${r.status} in ${Math.round(performance.now() - t)} ms\n${JSON.stringify(await r.json(), null, 2)}`); } catch (e) { setOut(String(e)); } setBusy(false); };
  const shown = caps.filter((c) => `${c.title} ${c.intents.join(" ")}`.toLowerCase().includes(find.toLowerCase()));
  return (<div className="grid gap-5 lg:grid-cols-[320px_1fr] items-start">
    <GlowCard className="p-3">
      <input className="w-full border border-hair rounded-lg px-3 py-2 mb-2" placeholder="Filter by name or intent" aria-label="Filter miners" value={find} onChange={(e) => setFind(e.target.value)} />
      <div className="max-h-[520px] overflow-y-auto flex flex-col gap-1">{shown.map((c) => <button key={c.slug} onClick={() => pick(c)} aria-current={c.slug === slug} className={`text-left rounded-lg px-3 py-2 text-sm font-semibold ${c.slug === slug ? "bg-ink text-white" : "hover:bg-paper"}`}>{c.title}</button>)}</div>
    </GlowCard>
    <GlowCard className="p-6 min-w-0">
      <h2 className="text-3xl mb-2">{cap.title}</h2><p className="text-muted mb-2">{cap.about}</p>
      <p className="mono text-xs mb-4 break-words">{cap.intents.join(", ")} . source: {cap.source}</p>
      <form onSubmit={(e) => { e.preventDefault(); run(); }} className="space-y-3">
        {cap.params.map((p) => <label key={p.name} className="block text-sm"><b className="mono">{p.name}</b> <span className="text-muted">{p.desc}</span><input className="w-full border border-hair rounded-lg px-3 py-2 mt-1" value={args[p.name] ?? ""} onChange={(e) => setArgs({ ...args, [p.name]: e.target.value })} /></label>)}
        <button className="btn" disabled={busy}>{busy ? "Reading the source" : "Ask this miner"}</button>
      </form>
      <p className="mono text-xs mt-3 break-all"><a className="underline" href={url}>{url}</a></p>
      {out && <pre className="mono text-xs mt-3 p-4 rounded-lg bg-paper overflow-auto max-h-[380px] whitespace-pre-wrap break-words" aria-live="polite">{out}</pre>}
    </GlowCard>
  </div>);
}
