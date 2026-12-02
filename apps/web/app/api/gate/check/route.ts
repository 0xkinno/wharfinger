import { NextResponse, type NextRequest } from "next/server";
import { withX402, type RouteConfig } from "@x402/next";
import { q } from "@/lib/db";
import { screenName } from "@/lib/payees";
import { makeServer, MONAD, PRICE_USD } from "@/lib/gate402";
import { decide } from "../../../../../../packages/settle/src/desk.ts";
export const dynamic = "force-dynamic"; export const maxDuration = 60;

const config: RouteConfig = {
  accepts: { scheme: "exact", network: MONAD, payTo: process.env.PAY_TO_ADDRESS ?? "0x0000000000000000000000000000000000000000", price: PRICE_USD },
  description: "Wharfinger release check: live sanctions screening of a payee, bought from Telegraph, returned with a verdict and receipts",
};

async function handler(req: NextRequest): Promise<NextResponse<any>> {
  const u = new URL(req.url); const payee = (u.searchParams.get("payee") ?? "").trim().slice(0, 120);
  if (payee.length < 3) return NextResponse.json({ error: "give ?payee=<legal name>" }, { status: 400 });
  const amount = Number(u.searchParams.get("amount")); const bank_change = u.searchParams.get("bank_change") === "true";
  const s = await screenName(payee);
  const v = decide({ payee, amount: Number.isFinite(amount) && amount > 0 ? amount : null, currency: "USD", reference: null, bank_change, pressure: false }, s.status);
  await q("insert into gate_sales (payee, decision, cost_uusdc) values ($1,$2,$3)", [payee, v.decision, s.cost]);
  return NextResponse.json({ payee, decision: v.decision, reasons: v.reasons, screening: { status: s.status, miner: s.first.miner, receipt: s.first.receipt, matches: s.first.matches, second: s.secondRaw }, note: "Name screening can match the wrong entity. This is evidence for a person, not a payment instruction." });
}
export const GET = withX402(handler, config, makeServer());
