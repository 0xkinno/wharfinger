import { portAnswer } from "../../../../../../packages/miners/src/ports.ts";
export const dynamic = "force-dynamic"; export const maxDuration = 30;
// Telegraph miner endpoint for LIVE_PORT_CONGESTION_GENERAL. Keyless, read only, cached for 60 seconds per port.
// A request that can be read is never refused: a port we do not know is answered with found: false.
const cache = new Map<string, { at: number; v: Record<string, unknown> }>();
const sentence = (b: Record<string, any>) => b.found === false ? `No port called ${b.port} was found.`
  : b.vessels_waiting != null ? `${b.port_name}: ${b.vessels_waiting} ships waiting at anchor, mean wait ${b.wait_hours} hours, congestion ${b.congestion_level}.`
  : `${b.port_name}, ${b.country}: congestion ${b.congestion_level}, with ${b.port_calls_7d} port calls in the last week of data against a normal ${b.weekly_average_90d} (to ${b.as_of}).`;
export async function GET(req: Request) {
  const port = (new URL(req.url).searchParams.get("port") ?? "").slice(0, 100).trim();
  if (!port) return Response.json({ found: false, note: "pass port: a port name or UN/LOCODE, for example Rotterdam or FIKTK" });
  const key = port.toLowerCase(); const hit = cache.get(key);
  if (hit && Date.now() - hit.at < 60_000) return Response.json(hit.v);
  try { const found = await portAnswer(port); const v = { answer: sentence(found), ...found }; console.log("ask port-queue", JSON.stringify(port), found.found === false ? "no-data" : "answered"); if (cache.size > 500) cache.clear(); cache.set(key, { at: Date.now(), v }); return Response.json(v); }
  catch (e: any) { return Response.json({ error: "upstream_unavailable", detail: String(e.message).slice(0, 120) }, { status: 502 }); }
}
