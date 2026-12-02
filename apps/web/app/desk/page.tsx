import { DeskConsole } from "@/components/DeskConsole";
import { GlowCard } from "@/components/ui";
export const dynamic = "force-dynamic"; export const metadata = { title: "Decision desk" };
export default function Desk() {
  return (<div className="space-y-10">
    <div><p className="eyebrow mb-2">Enterprise decision assurance</p><h1 className="text-5xl mb-3">Decision desk</h1>
      <p className="text-muted max-w-[50em]">Paste a supplier email. Tencent Hunyuan reads it into a payee, an amount and flags. Telegraph screens the payee live, with a receipt. Fixed rules decide: block, escalate, hold or release. Hunyuan then explains the verdict in plain words. The model never sets the verdict, and a hostile email cannot change it, because the email only becomes fields and the rules only look at the fields and the screening.</p></div>
    <DeskConsole />
    <div className="grid md:grid-cols-3 gap-4">
      <GlowCard className="p-5"><div className="eyebrow mb-1">Real</div><p className="text-sm">The sanctions screening is bought on Telegraph testnet with the house key, with receipts. The model call goes to Tencent through OpenRouter.</p></GlowCard>
      <GlowCard className="p-5"><div className="eyebrow mb-1">Rules</div><p className="text-sm">Confirmed match: block. One-miner match: escalate to a person. Bank change: hold for a call on the number on file. Over $50,000: escalate. Anything unusable: hold.</p></GlowCard>
      <GlowCard className="p-5"><div className="eyebrow mb-1">Limits</div><p className="text-sm">Name screening can match the wrong entity. The desk does not pay anything; the settlement gate checks the statement and keys before money moves. Runs are capped each day.</p></GlowCard></div>
  </div>);
}
