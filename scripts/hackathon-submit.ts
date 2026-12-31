// Files (or updates) one Season II Part 2 miner entry per working service, through the signed submission API.
// Only Miner-Intent pairs the node has approved are claimed, and every figure is read from the node or the live service.
// Usage: MINER_PRIVATE_KEY=0x... ACCOUNT=0x... CONTACT_NAME=... CONTACT_EMAIL=... DISCORD=... pnpm exec tsx scripts/hackathon-submit.ts [--dry]
import { readFileSync } from "node:fs";
import { privateKeyToAccount } from "viem/accounts";
import { CAPS } from "../packages/miners/src/index.ts";

const API = "https://backend.telegraphprotocol.com", NODE = "https://devnode.telegraphprotocol.com";
const SITE = "https://wharfinger-kinnoskis-projects.vercel.app", REPO = "https://github.com/0xkinno/wharfinger";
const env = (k: string) => { const v = process.env[k]; if (!v) throw new Error(`set ${k}`); return v; };
const dry = process.argv.includes("--dry"), demo = process.env.DEMO_URL;
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
const getJson = async (u: string) => (await fetch(u, { signal: AbortSignal.timeout(60_000) })).json() as Promise<any>;

const MISSION: Record<string, string> = {
  "crypto-spot": "exchange", "fx-reference": "stablecoin", "currency-convert": "business-commerce", "policy-rates": "institutional-markets",
  unemployment: "institutional-markets", "asset-fundamentals": "asset-management", "defi-tvl": "web3-defi", "defi-yields": "web3-defi",
  "dex-liquidity": "web3-defi", "swap-quote": "exchange", "btc-hashprice": "mining-and-power", "gas-oracle": "web3-defi", "token-supply": "web3-defi",
  "wallet-balance": "web3-defi", "tx-inspector": "web3-defi", "historic-balance": "web3-defi", "validator-balance": "mining-and-power",
  "cve-cvss": "autonomous-systems", "exploit-triage": "autonomous-systems", "tls-verify": "autonomous-systems", "dns-records": "autonomous-systems",
  "mail-auth": "business-commerce", "url-guard": "consumer-platform", "header-audit": "autonomous-systems", "endpoint-health": "autonomous-systems",
  "ip-locator": "autonomous-systems", "temperature-now": "personal-agent", "forecast-window": "resources-and-agriculture", "weather-record": "resources-and-agriculture",
  "storm-watch": "commodities", "air-watch": "healthcare-life-sciences", "road-eta": "consumer-automation", "paper-search": "science-engineering",
  "lei-registry": "business-commerce", "vat-check": "business-commerce", "sdn-screen": "legal", "port-congestion": "commodities",
  "match-score": "consumer-platform", "filing-monitor": "legal", "power-price": "mining-and-power", "holder-count": "web3-defi", "tx-risk": "web3-defi",
  "ip-reputation": "autonomous-systems", "file-hash": "autonomous-systems", "port-exposure": "autonomous-systems", translate: "personal-agent", grammar: "personal-agent",
  "page-extract": "autonomous-systems", "market-outcome": "conflict-intelligence", "delay-risk": "commodities", "travel-status": "consumer-automation",
  "vessel-position": "commodities", "sensor-reading": "resources-and-agriculture", "transfer-proof": "web3-defi", "contract-check": "web3-defi",
  encyclopedia: "personal-agent", "biomed-research": "healthcare-life-sciences", "company-profile": "business-commerce", "chain-presence": "web3-defi", "domain-age": "consumer-platform",
};

type Service = { name: string; about: string; source: string; path: string; sample: Record<string, string> };
const service = (short: string): Service => {
  if (short === "port-congestion") return { name: "Wharfinger Port Congestion", path: "/api/miner/port-congestion", sample: { port: "Rotterdam" }, source: "Fintraffic Digitraffic (CC BY 4.0) for Finnish ports, IMF PortWatch for others",
    about: "Port congestion for ports worldwide. Finnish ports report ships at anchor and their mean wait. Other ports compare the last week of port calls with the port's own 90 day norm." };
  const c = CAPS.find((x) => x.slug === short); if (!c) throw new Error(`no capability ${short}`);
  return { name: `Wharfinger ${c.title}`, path: `/api/m/${c.slug}`, sample: c.sample as Record<string, string>, source: c.source, about: c.about };
};
const LIMIT: Record<string, string> = {
  "match-score": "Covers fixtures recorded by TheSportsDB; uses its public test key.", "filing-monitor": "US Federal Register only, not company filings with the SEC.",
  "power-price": "California (CAISO), Finland, Estonia, Latvia, Lithuania and Great Britain only. Day-ahead or market index prices, not real time.", "holder-count": "Ethereum only, through Ethplorer's free public key.",
  "tx-risk": "Simple on chain signals plus the OFAC list; not a fraud verdict.", "ip-reputation": "IPv4 only; two public lists and a passive exposure record.",
  "file-hash": "A hash unknown to both registries is not proof of a safe file.", "port-exposure": "A passive record from Shodan InternetDB (free for non-commercial use), not a fresh scan.",
  translate: "Short texts only, within the source's free daily quota.", grammar: "Up to 1500 characters, within the source's free limits.",
  "page-extract": "Public text pages only; no scripts are executed.", "market-outcome": "Only events that have a matching Polymarket market.",
  "delay-risk": "A heuristic from weather and port traffic, not a carrier tracking record.", "travel-status": "US airports (FAA) and Finnish trains only; no single flight tracking.",
  "vessel-position": "Baltic waters around Finland only.", "sensor-reading": "USGS river gauges and Finnish road weather stations only.",
  "transfer-proof": "Seven EVM chains, public RPC endpoints.", "contract-check": "An automated surface check, not a security audit.",
  encyclopedia: "Returns the most relevant Wikipedia summary; it does not reason beyond it.", "biomed-research": "Life science literature only.",
  "company-profile": "Only as complete as Wikidata; employee counts may be dated.", "chain-presence": "Reads current state on each chain; it does not prove bridge messages.",
  "domain-age": "Domain signals only, not proof of fraud.",
  "port-congestion": "Outside Finland the reading is traffic pressure from a dated snapshot (see as_of), not an anchorage count, so vessels_waiting and wait_hours are empty.",
  "road-eta": "Free flow driving time, without live traffic.", "sdn-screen": "Covers the US OFAC SDN list only.",
  "swap-quote": "Uniswap v3 on Ethereum and Jupiter on Solana only.", "url-guard": "One phishing feed, a live request and naming heuristics; a clean result is not a guarantee.",
  "header-audit": "Public web hosts only.", "endpoint-health": "One probe from one region.", "vat-check": "EU VAT numbers only, and depends on VIES being available.",
  "lei-registry": "Companies with an LEI, plus the French national register.", "air-watch": "Modelled air quality, not a reading from a named monitoring station.",
};

async function entry(short: string, slug: string) {
  const reg = (await getJson(`${NODE}/engine/validator/v1/miners/${slug}`)).miner;
  if (!reg) return null;
  const v = await getJson(`${NODE}/api/miners/${reg.RegistrationID}/validation`);
  const passed = (v.intents ?? []).filter((i: any) => i.state === "approved");
  if (!passed.length) return null;
  const s = service(short), url = `${SITE}${s.path}?${new URLSearchParams(s.sample)}`, bad = `${SITE}${s.path}?probe=1`;
  const call = async (u: string) => { const t = Date.now(); const r = await fetch(u, { signal: AbortSignal.timeout(60_000) }); const b = (await r.json()) as any; return { status: r.status, found: b.found !== false, ms: Date.now() - t, text: String(b.answer ?? b.note ?? JSON.stringify(b)).slice(0, 500) }; };
  const good = await call(url), edge = await call(bad);
  if (good.status !== 200 || !good.found) throw new Error(`${slug}: sample request returned ${good.status}: ${good.text}`);
  const grades = passed.map((i: any) => `${i.intent_id}: approved on testnet validation, ${i.basis === "graded" ? `${i.passed} of ${i.graded} graded answers passed` : "approved on liveness only, not graded"}`).join("; ");
  const limits = `${LIMIT[short] ?? "Answers are only as current and complete as the named source."} No independent consumers are claimed, and no uptime history beyond the checks stated here.`;
  const at = new Date().toISOString().slice(0, 16) + "Z";
  const answers = {
    projectName: s.name,
    githubUrl: REPO,
    accessUrl: url,
    liveUrl: `${SITE}/miners`,
    ...(demo ? { demoUrl: demo } : {}),
    missions: [MISSION[short] ?? "autonomous-systems"],
    publicSummary: `${s.about} Source: ${s.source}. A distinct Telegraph Miner from the Wharfinger team.`,
    howToRun: `No key needed. Call: GET ${url}\nChange the query values to test new inputs. A request with nothing usable answers 200 with found: false and the reason; a source failure answers 502.\nDescriptor: ${reg.YamlURL}\nSource code: ${REPO} (packages/miners). Local check: pnpm install, then pnpm exec tsx scripts/miners-check.ts.`,
    evidence: `Validation: ${grades}. Node record: ${NODE}/api/miners/${reg.RegistrationID}/validation\n\nRepresentative request (${at}): GET ${url}\nHTTP ${good.status} in ${good.ms} ms: ${good.text}\n\nFailure case: GET ${bad}\nHTTP ${edge.status}: ${edge.text}\n\nLimits: ${limits}`.slice(0, 4000),
    details: {
      pairs: `Miner ${slug}, registration ${reg.RegistrationID}, wallet ${reg.MinerAddress}. ${grades}. Price 0.01 test USDC per call. Serving conditions: keyless, read only, public source, rate limit 2 requests per second, 60 second cache, hosted on Vercel.`,
      mcp: `Claude Code 2.1.358 with @telegraphprotocol/telegraph-protocol-mcp 2.4.4 on Ethereum Sepolia, escrow. Mission request: is the port of Kotka congested, for a demurrage claim. Answered as LIVE_PORT_CONGESTION_GENERAL for 0.03 test USDC, main receipt 0x2f079d37f71cde059d0a0f54b7624b5d8b702125b3559f8f0e5cf10e2ea6c23a. Full record: ${REPO}/blob/main/evidence/mcp/claude-code-kotka.md`,
      consumption: `Own team use only, disclosed: paid Telegraph MCP requests on 29, 30 and 31 December (UTC) with receipts in ${REPO}/tree/main/evidence/mcp. Calls to our own miners are labelled self calls; cve-cvss, grammar, encyclopedia and port-queue answered three inputs each on both 30 and 31 December.`,
      inventory: `One of the Wharfinger team's Miner services, each a different capability, all served from one deployment by one team. Claimed pairs: ${passed.map((i: any) => i.intent_id).join(", ")}. Built or substantially reworked during Part 2. The earlier registration 6202 (wharfinger-port-queue) is not claimed separately. Reuses open source libraries (Next.js, viem) and the named public data source under its own terms. Testnet only; no production revenue. Public showcase consent: yes, the team agrees to this entry and the project being showcased publicly.`,
    },
  };
  return { item: String(reg.RegistrationID), answers };
}

async function main() {
  const account = privateKeyToAccount(env("MINER_PRIVATE_KEY") as `0x${string}`), team = env("ACCOUNT");
  const contact = { contactName: env("CONTACT_NAME"), contactEmail: env("CONTACT_EMAIL"), discordUsername: env("DISCORD") };
  const signed = async (method: string, path: string, lines: string[], extra: object = {}) => {
    const message = ["Telegraph Hackathon S2P2", ...lines, `Issued: ${new Date().toISOString()}`].join("\n");
    const r = await fetch(`${API}${path}`, { method, headers: { "content-type": "application/json" }, body: JSON.stringify({ message, signature: await account.signMessage({ message }), ...extra }), signal: AbortSignal.timeout(60_000) });
    const text = await r.text(); return { status: r.status, body: (() => { try { return JSON.parse(text); } catch { return text; } })() };
  };
  const listed = dry ? null : await signed("POST", "/hackathon/signed/submissions/list", ["Action: list"]);
  if (listed && listed.status >= 300) throw new Error(`list: ${listed.status} ${JSON.stringify(listed.body)}`);
  const rows: any[] = Array.isArray(listed?.body) ? listed!.body : listed?.body?.submissions ?? [];
  const manifest = JSON.parse(readFileSync("apps/web/public/miner/p2/manifest.json", "utf8"));
  let filed = 0, updated = 0, skipped = 0, failed = 0;
  for (const m of manifest) {
    const short = m.slug.replace(/^wharfinger-/, "");
    try {
      const e = await entry(short, m.slug);
      if (!e) { skipped++; console.log(`skip ${m.slug}: no approved pair yet`); continue; }
      if (dry) { filed++; if (filed === 1) console.log(JSON.stringify(e, null, 2)); else console.log(`would file ${m.slug} (${e.item})`); continue; }
      const old = rows.find((x) => String(x.item ?? x.registrationId ?? x.itemId ?? "") === e.item);
      const lines = [`Action: ${old ? "edit" : "submit"}`, "Track: MINER", `Item: ${e.item}`, `Account: ${team}`];
      const r = await signed(old ? "PATCH" : "POST", `/hackathon/signed/submissions${old ? `/${old.id}` : ""}`, lines, { ...contact, ...e.answers });
      if (r.status < 300) { old ? updated++ : filed++; console.log(`${old ? "updated" : "filed"} ${m.slug} (${e.item}) ${r.body?.id ?? ""}`); }
      else { failed++; console.log(`FAILED ${m.slug}: ${r.status} ${JSON.stringify(r.body).slice(0, 300)}`); if (r.status === 404 || r.status === 403) break; }
      await pause(4000); // the API allows 30 requests a minute
    } catch (err: any) { failed++; console.log(`FAILED ${m.slug}: ${String(err.message).slice(0, 200)}`); }
  }
  console.log(`${dry ? "dry run: " : ""}filed ${filed}, updated ${updated}, skipped ${skipped}, failed ${failed}`);
}
void main();
