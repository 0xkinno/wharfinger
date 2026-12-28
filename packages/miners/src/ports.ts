// Port congestion for any port. Finnish ports: a real anchorage queue from Digitraffic AIS and port calls. Everywhere else: IMF PortWatch
// traffic against the port's own 90 day norm. PortWatch does not count ships at anchor, so vessels_waiting and wait_hours stay null there.
import { resolvePort, portQueue } from "../../truth/src/portqueue.ts";
import snapshot from "../data/ports.json";

type Row = [id: string, name: string, country: string, iso3: string, calls7d: number, weekly90d: number];
const ROWS = snapshot.ports as unknown as Row[];
const LOCODES: Record<string, string> = { NLRTM: "rotterdam", SGSIN: "singapore", CNSHA: "shanghai", CNNGB: "ningbo", CNSZX: "shenzhen", CNQIN: "qingdao", HKHKG: "hong kong", KRPUS: "busan", BEANR: "antwerp", DEHAM: "hamburg", USLAX: "los angeles-long beach", USLGB: "los angeles-long beach", USNYC: "new york-new jersey", USHOU: "houston", AEJEA: "jebel ali", NGAPP: "apapa", NGTIN: "tin can island", EGPSD: "port said", ZADUR: "durban", BRSSZ: "santos", INNSA: "jawaharlal nehru port (nhava sheva)", LKCMB: "colombo", MYPKG: "port klang", GBFXT: "felixstowe", ESALG: "algeciras", ESVLC: "valencia", ITGOA: "genoa", GRPIR: "piraeus", PLGDN: "gdansk", SEGOT: "gothenburg", EETLL: "tallinn", AUPHE: "port hedland", JPTYO: "tokyo", TWKHH: "kaohsiung" };
const norm = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();

export function findPort(q: string): Row | null {
  const k = norm(LOCODES[q.trim().toUpperCase().replace(/\s/g, "")] ?? q).replace(/^(the )?(port|harbour|harbor) (of )?/, "").replace(/ (port|harbour|harbor)$/, "");
  if (!k) return null;
  const [head] = k.split(" ");
  const busiest = (xs: Row[]) => xs.sort((a, b) => b[5] - a[5])[0] ?? null;
  return busiest(ROWS.filter((r) => norm(r[1]) === k))
    ?? busiest(ROWS.filter((r) => k === `${norm(r[1])} ${norm(r[2])}` || k === `${norm(r[1])} ${r[3].toLowerCase()}`))
    ?? busiest(ROWS.filter((r) => ` ${norm(r[1])} `.includes(` ${k} `)))
    ?? busiest(ROWS.filter((r) => ` ${k} `.includes(` ${norm(r[1])} `) && norm(r[1]).startsWith(head)));
}

/** The level says how busy the port is against its own normal week. */
export const trafficLevel = (ratio: number) => (ratio >= 1.4 ? "severe" : ratio >= 1.15 ? "high" : ratio >= 0.85 ? "moderate" : "low");

export async function portAnswer(port: string, now = Date.now()): Promise<Record<string, unknown>> {
  const local = resolvePort(port);
  // If the live Finnish feed is down, answer from PortWatch rather than fail: an error here counts against the miner as unreachable.
  if (local) { try { return await portQueue(local, now); } catch (e) { if (!findPort(port)) throw e; } }
  const r = findPort(port);
  if (!r) return { found: false, port, note: "no port of that name in IMF PortWatch or the Finnish queue feed", checked_at: new Date(now).toISOString() };
  const [id, name, country, , calls, norm90] = r;
  const ratio = norm90 > 0 ? calls / norm90 : 0;
  return { port: id, port_name: name, country, congestion_level: norm90 > 0 ? trafficLevel(ratio) : "low", vessels_waiting: null, wait_hours: null,
    port_calls_7d: calls, weekly_average_90d: norm90, traffic_ratio: Math.round(ratio * 100) / 100, as_of: snapshot.as_of,
    method: "Port calls in the latest 7 days of data divided by the port's 90 day weekly average. A traffic pressure reading, not an anchorage count.",
    sources: ["IMF PortWatch (portwatch.imf.org), derived from satellite AIS"] };
}
