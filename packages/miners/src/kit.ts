// Shared plumbing for the Wharfinger provider suite. Every capability reads a public, keyless source at question time.
export type Args = Record<string, string>;
export type Param = { name: string; desc: string; required?: boolean; type?: string };
export type Cap = {
  slug: string; intents: string[]; title: string; about: string; params: Param[]; label: string; sample: Args;
  source: string; run: (a: Args) => Promise<Record<string, unknown>>;
};
/** An input we cannot answer from the source. Reported in a 200 body: the request was served, there is simply nothing to report. */
export class NoData extends Error {}

const UA = "wharfinger-provider/1.0 (https://github.com/0xkinno/wharfinger)";
const cache = new Map<string, { at: number; v: any }>();
export async function http(url: string, init: RequestInit & { ttl?: number; as?: "json" | "text" } = {}): Promise<any> {
  const { ttl = 60_000, as = "json", ...rest } = init; const key = url + (rest.body ?? "");
  const hit = cache.get(key); if (hit && Date.now() - hit.at < ttl) return hit.v;
  let last: unknown;
  for (let i = 0; i < 2; i++) {
    try {
      const r = await fetch(url, { ...rest, headers: { "user-agent": UA, accept: "application/json, text/*", ...(rest.headers as any) }, signal: AbortSignal.timeout(20_000), cache: "no-store" });
      if (r.status === 404) throw new NoData("the source has no record for this input");
      if (!r.ok) throw new Error(`source answered ${r.status}`);
      const v = as === "text" ? await r.text() : await r.json();
      if (cache.size > 300) cache.clear();
      cache.set(key, { at: Date.now(), v }); return v;
    } catch (e) { if (e instanceof NoData) throw e; last = e; }
  }
  if (hit) return hit.v;
  throw last;
}
export const now = () => new Date().toISOString();
export const round = (n: number, d = 6) => Math.round(n * 10 ** d) / 10 ** d;
export const need = (a: Args, k: string) => { const v = (a[k] ?? "").trim(); if (!v) throw new NoData(`parameter ${k} is required`); return v; };
export const domainOf = (s: string) => s.trim().toLowerCase().replace(/^[a-z]+:\/\//, "").replace(/^.*@/, "").split(/[/?#:\s]/)[0];

export async function geocode(q: string): Promise<{ lat: number; lon: number; name: string }> {
  const m = q.match(/(-?\d+(?:\.\d+)?)\s*[, ]\s*(-?\d+(?:\.\d+)?)/); if (m) return { lat: Number(m[1]), lon: Number(m[2]), name: q };
  const [place, ...hint] = q.split(",").map((x) => x.trim());
  const j = await http(`https://geocoding-api.open-meteo.com/v1/search?count=10&name=${encodeURIComponent(place)}`, { ttl: 86_400_000 });
  const rs: any[] = j.results ?? [];
  if (!rs.length) { // streets and landmarks: OpenStreetMap
    const plain = q.replace(/\b(north|south|east|west)(bound)?\b\s*(near|of)?/gi, " ").replace(/\s+/g, " ").trim();
    // monitoring station names: "Calgary Northwest station", "Parklane (South Carolina DES)"
    const site = q.replace(/\(([^)]*)\)/g, (_, x) => `, ${x.replace(/\b[A-Z]{2,5}\b/g, "")}`).replace(/\b(air\s+)?(quality\s+)?(monitoring\s+)?(station|monitor|site)\b/gi, "").replace(/\b(north|south)[ -]?(east|west)\b/gi, "").replace(/\s*,[\s,]*/g, ", ").replace(/\s+/g, " ").replace(/[, ]+$/, "").trim();
    let n: any[] = [];
    for (const t of [...new Set([q, site, plain, plain.split(",").slice(1).join(",").trim()])].filter(Boolean)) {
      n = await http(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=${encodeURIComponent(t)}`, { ttl: 86_400_000 });
      if (n[0]) break;
    }
    if (!n[0]) throw new NoData(`no place found for ${q}`);
    return { lat: Number(n[0].lat), lon: Number(n[0].lon), name: String(n[0].display_name).split(",").slice(0, 3).join(",") };
  }
  const h = hint.join(" ").toLowerCase();
  const r = (h && rs.find((x) => `${x.country} ${x.country_code} ${x.admin1}`.toLowerCase().includes(h))) || rs[0];
  return { lat: r.latitude, lon: r.longitude, name: `${r.name}, ${r.country ?? r.country_code}` };
}

export const CHAINS: Record<string, { id: number; rpc: string[]; coin: string; price: string }> = {
  ethereum: { id: 1, rpc: ["https://eth.drpc.org", "https://rpc.mevblocker.io", "https://eth-mainnet.public.blastapi.io", "https://ethereum-rpc.publicnode.com"], coin: "ETH", price: "ETH" },
  base: { id: 8453, rpc: ["https://base-rpc.publicnode.com", "https://mainnet.base.org"], coin: "ETH", price: "ETH" },
  arbitrum: { id: 42161, rpc: ["https://arbitrum-one-rpc.publicnode.com", "https://arb1.arbitrum.io/rpc"], coin: "ETH", price: "ETH" },
  optimism: { id: 10, rpc: ["https://optimism-rpc.publicnode.com", "https://mainnet.optimism.io"], coin: "ETH", price: "ETH" },
  polygon: { id: 137, rpc: ["https://polygon-bor-rpc.publicnode.com"], coin: "POL", price: "POL" },
  bsc: { id: 56, rpc: ["https://bsc-rpc.publicnode.com"], coin: "BNB", price: "BNB" },
  avalanche: { id: 43114, rpc: ["https://avalanche-c-chain-rpc.publicnode.com"], coin: "AVAX", price: "AVAX" },
  gnosis: { id: 100, rpc: ["https://gnosis-rpc.publicnode.com", "https://rpc.gnosischain.com"], coin: "xDAI", price: "DAI" },
  linea: { id: 59144, rpc: ["https://linea-rpc.publicnode.com", "https://rpc.linea.build"], coin: "ETH", price: "ETH" },
  scroll: { id: 534352, rpc: ["https://scroll-rpc.publicnode.com", "https://rpc.scroll.io"], coin: "ETH", price: "ETH" },
  celo: { id: 42220, rpc: ["https://celo-rpc.publicnode.com", "https://forno.celo.org"], coin: "CELO", price: "CELO" },
};
export function chainOf(s: string | undefined) {
  const t = (s ?? "ethereum").toLowerCase().trim();
  const alias: Record<string, string> = { eth: "ethereum", mainnet: "ethereum", "1": "ethereum", matic: "polygon", "137": "polygon", arb: "arbitrum", "arbitrum one": "arbitrum", op: "optimism", bnb: "bsc", "binance smart chain": "bsc", avax: "avalanche", "8453": "base", "42161": "arbitrum" };
  const k = CHAINS[t] ? t : alias[t] ?? Object.keys(CHAINS).find((c) => t.includes(c));
  if (!k) throw new NoData(`unsupported chain ${s}; supported: ${Object.keys(CHAINS).join(", ")}`);
  return { name: k, ...CHAINS[k] };
}
export async function rpc(chain: string, method: string, params: unknown[], ttl = 12_000): Promise<any> {
  let last: unknown, empty = false;
  for (const url of chainOf(chain).rpc) {
    try {
      const j = await http(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), ttl });
      if (j.error) throw new Error(j.error.message);
      if (j.result === null) { empty = true; continue; } // a pruned node returns null; ask the next one
      return j.result;
    } catch (e) { last = e; }
  }
  if (empty) return null;
  throw last;
}
export async function usdPrice(symbol: string): Promise<number> {
  const s = symbol.toUpperCase();
  try { const j = await http(`https://api.coinbase.com/v2/prices/${encodeURIComponent(s)}-USD/spot`, { ttl: 20_000 }); return Number(j.data.amount); }
  catch {
    const list = await http("https://api.coinpaprika.com/v1/tickers", { ttl: 300_000 });
    const t = (list as any[]).filter((x) => x.symbol === s).sort((a, b) => a.rank - b.rank)[0];
    if (!t) throw new NoData(`no price listed for ${s}`);
    return Number(t.quotes.USD.price);
  }
}
