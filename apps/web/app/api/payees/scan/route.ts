import { scanAll, lastScanAt, spentToday } from "@/lib/payees";
import { missingEnv, notConfigured } from "@/lib/guard";
export const dynamic = "force-dynamic"; export const maxDuration = 120;
// Scheduled scans use the tick secret. A visitor may run one live scan, at most one every 15 minutes and within a daily spend cap.
const COOLDOWN_MIN = 15, DAILY_CAP_UUSDC = 1_000_000n;
export async function POST(req: Request) {
  { const m = missingEnv(["DATABASE_URL", "HOUSE_PRIVATE_KEY"]); if (m.length) return notConfigured(m); }
  const authed = !!process.env.WATCH_TICK_SECRET && req.headers.get("authorization") === `Bearer ${process.env.WATCH_TICK_SECRET}`;
  if (!authed) {
    const last = await lastScanAt(); if (last && Date.now() - Date.parse(last) < COOLDOWN_MIN * 60_000) return Response.json({ error: `the list was screened ${Math.round((Date.now() - Date.parse(last)) / 60000)} minutes ago; a visitor scan is allowed every ${COOLDOWN_MIN} minutes`, lastScan: last }, { status: 429 });
    if ((await spentToday()) >= DAILY_CAP_UUSDC) return Response.json({ error: "the daily screening budget is spent" }, { status: 429 });
  }
  return Response.json({ at: new Date().toISOString(), results: await scanAll() });
}
