import { q } from "./db";
import { houseClient } from "./clients";
import { classify, change, effectiveState, type PayeeStatus, type Screen, type PaymentState } from "../../../packages/settle/src/payees.ts";

const INTENT = "SANCTIONS_SCREENING_MATCH_GENERAL";
export type PayeeRow = { id: number; name: string; note: string | null; status: PayeeStatus | null; change: string | null; screened_at: string | null; matches: string[]; receipt_hash: string | null; miner_id: string | null; second: any; };
export type PaymentRow = { reference: string; description: string | null; amount_uusdc: string; due_on: string | null; payee: string; state: PaymentState; reason: string };

// Miners answer in different shapes: a matched flag, or on_list and sanctioned counts. Anything else is "no usable answer", never a pass.
function toScreen(p: any, miner: string): Screen {
  const r = p?.body?.result ?? {};
  const matched = typeof r.matched === "boolean" ? r.matched : typeof r.on_list === "number" ? r.on_list > 0 : typeof r.sanctioned === "number" ? r.sanctioned > 0 : null;
  const matches = Array.isArray(r.matches) && r.matches.length ? r.matches.map(String).slice(0, 5) : matched && r.entity ? [`${r.entity} (${r.source ?? "list"})`] : [];
  return { matched, matches, receipt: p?.receipt?.receipt_hash ?? "", miner };
}
// Preferred second opinions, in order: an OFAC SDN list miner, then a name-match miner. The first one that gives a usable answer is used.
const SECOND_OPINION = ["5433", "731002", "4860"];
/** Screens a name through Telegraph (routed), and if it matches asks other miners to confirm. Writes nothing. */
export async function screenName(name: string) {
  const c = houseClient();
  const a = await c.ask({ intent: INTENT, params: { name } });
  if (!a.ok || !a.receipt) throw new Error(`screening refused for ${name}: ${a.refusal ?? a.status}`);
  const minerA = String(a.body?.miner_id ?? a.body?.miner ?? "");
  const first = toScreen(a, minerA); let second: Screen | null = null; let cost = Number(a.receipt.amount_uusdc ?? 10000); let secondRaw: any = null;
  if (first.matched === true) {
    for (const other of SECOND_OPINION.filter((id) => id !== minerA)) {
      const b = await c.ask({ intent: INTENT, params: { name } }, other).catch(() => null); if (!b?.ok || !b.receipt) continue;
      cost += Number(b.receipt.amount_uusdc ?? 10000); const sc = toScreen(b, other);
      if (sc.matched !== null) { second = sc; secondRaw = { miner: other, matched: sc.matched, matches: sc.matches, receipt: sc.receipt }; break; }
    }
  }
  return { status: classify(first, second), first, second, secondRaw, cost, signal: a.body?.signal_hash ?? null, minerA };
}
/** Screens one watched payee and stores the answer with what changed since the last one. */
export async function screenPayee(payee: { id: number; name: string }) {
  const r = await screenName(payee.name);
  const prev = (await q<{ status: PayeeStatus }>("select status from watch_screenings where payee_id=$1 order by screened_at desc limit 1", [payee.id]))[0]?.status ?? null;
  const ch = change(prev, r.status);
  await q("insert into watch_screenings (payee_id, status, change, matched, matches, receipt_hash, signal_hash, miner_id, second, cost_uusdc) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)",
    [payee.id, r.status, ch, r.first.matched, JSON.stringify(r.first.matches), r.first.receipt, r.signal, r.minerA, r.secondRaw ? JSON.stringify(r.secondRaw) : null, r.cost]);
  return { name: payee.name, status: r.status, change: ch, cost: r.cost };
}
export async function scanAll() {
  const payees = await q<{ id: number; name: string }>("select id, name from watch_payees where active order by id"); const out: any[] = [];
  for (const p of payees) { try { out.push(await screenPayee(p)); } catch (e: any) { out.push({ name: p.name, error: String(e.message).slice(0, 120) }); } }
  return out;
}
export const lastScanAt = async () => (await q<{ t: string | null }>("select max(screened_at)::text as t from watch_screenings"))[0]?.t ?? null;
export const spentToday = async () => BigInt((await q<{ s: string }>("select coalesce(sum(cost_uusdc),0)::text as s from watch_screenings where screened_at > now() - interval '1 day'"))[0].s);

export async function overview(now = Date.now()) {
  const payees = await q<PayeeRow>(`select p.id, p.name, p.note, s.status, s.change, s.screened_at::text, s.matches, s.receipt_hash, s.miner_id, s.second
    from watch_payees p left join lateral (select * from watch_screenings where payee_id=p.id order by screened_at desc limit 1) s on true where p.active order by p.id`);
  const byId = new Map(payees.map((p) => [p.id, p]));
  const pay = await q<any>("select reference, description, amount_uusdc::text, due_on::text, payee_id from watch_payments order by id");
  const payments: PaymentRow[] = pay.map((x: any) => { const p = byId.get(x.payee_id)!; const st = effectiveState(p.status, p.screened_at ? Date.parse(p.screened_at) : null, now);
    const reason = st === "RELEASABLE" ? "payee screened clear within 24 hours" : st === "HELD" ? "payee matched a sanctions list and a second miner agreed" : st === "HELD_FOR_EVIDENCE" ? "one miner reports a match, a second does not confirm: a person must look" : "no fresh screening";
    return { reference: x.reference, description: x.description, amount_uusdc: x.amount_uusdc, due_on: x.due_on, payee: p.name, state: st, reason }; });
  return { payees, payments, lastScan: await lastScanAt(), spentToday: (await spentToday()).toString() };
}
