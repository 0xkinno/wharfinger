import { inflateRawSync } from "node:zlib";
// The second set of providers. Same rules as the first: public sources read at question time, and an honest found: false.
import { http, need, round, geocode, rpc, chainOf, domainOf, NoData, CHAINS, type Cap } from "./kit.ts";
import { publicHost, dns, isPublicIp } from "./security.ts";
import { portAnswer } from "./ports.ts";

const clip = (s: unknown, n = 300) => String(s ?? "").replace(/&lt;[^;]*?&gt;|<[^>]*>/g, "").replace(/\s+/g, " ").trim().slice(0, n);
const words = (s: string) => new Set(s.toLowerCase().replace(/[^a-z0-9]+/g, " ").split(" ").filter((w) => w.length > 2 && !["the", "will", "and", "for", "was", "did", "who", "what"].includes(w)));
const overlap = (a: string, b: string) => { const x = words(a), y = words(b); return x.size ? [...x].filter((w) => y.has(w)).length / x.size : 0; };
const isAddress = (s: string) => /^0x[0-9a-fA-F]{40}$/.test(s);
const txHash = (a: Record<string, string>) => { const m = Object.values(a).join(" ").match(/0x[0-9a-fA-F]{64}/)?.[0]; if (!m) throw new NoData("a transaction hash is required"); return m; };
const tokenList = async () => (await http("https://tokens.uniswap.org", { ttl: 86_400_000 })).tokens as any[];
async function ipOf(target: string) {
  const host = domainOf(target); if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) { if (!isPublicIp(host)) throw new NoData("private and reserved addresses have no public record"); return host; }
  const a = (await dns(host, "A"))[0]; if (!a) throw new NoData(`${host} does not resolve`); return a;
}
const inCidr = (ip: string, cidr: string) => { const n = (x: string) => x.split(".").reduce((t, o) => t * 256 + Number(o), 0); const [base, bits] = cidr.split("/"); const size = 2 ** (32 - Number(bits)); return Math.floor(n(ip) / size) === Math.floor(n(base) / size); };
const COMPRESS = { headers: { "accept-encoding": "gzip" } };

/** A stated period: an exact day, a month, a quarter, a calendar year, or "last N units". */
export function periodOf(text: string): { since: string; until?: string; label: string } {
  const t = text.toLowerCase(), iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  const day = t.match(/\d{4}-\d{2}-\d{2}/)?.[0]; if (day) return { since: day, label: `since ${day}` };
  const named = t.match(/(january|february|march|april|may|june|july|august|september|october|november|december)\s+(?:(\d{1,2}),?\s+)?(\d{4})/);
  if (named) { const m = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"].indexOf(named[1]); const y = Number(named[3]);
    if (named[2]) { const d = iso(Date.UTC(y, m, Number(named[2]))); return { since: d, label: `since ${d}` }; }
    return { since: iso(Date.UTC(y, m, 1)), until: iso(Date.UTC(y, m + 1, 0)), label: `in ${named[1][0].toUpperCase()}${named[1].slice(1)} ${y}` }; }
  const quarter = t.match(/q([1-4])\s*(\d{4})/); if (quarter) { const q = Number(quarter[1]), y = Number(quarter[2]); return { since: iso(Date.UTC(y, q * 3 - 3, 1)), until: iso(Date.UTC(y, q * 3, 0)), label: `in Q${q} ${y}` }; }
  const rel = t.match(/(\d+)?\s*(day|week|month|year)s?\b/); const year = t.match(/\b(19|20)\d{2}\b/)?.[0];
  if (year && !/last|past/.test(t)) return { since: `${year}-01-01`, until: `${year}-12-31`, label: `in ${year}` };
  const days = (Number(rel?.[1]) || 1) * ({ day: 1, week: 7, month: 30.4, year: 365 } as Record<string, number>)[rel?.[2] ?? "year"]; const since = iso(Date.now() - days * 86_400_000);
  return { since, label: `since ${since}` };
}
/** Whether an earthquake of at least a stated magnitude happened at a stated time or in a stated year, from the USGS catalogue. */
async function quake(q: string) {
  const mag = Number(q.match(/magnitude(?: of)?\s*(\d(?:\.\d)?)/i)?.[1] ?? q.match(/\bM\s?(\d\.\d)\b/)?.[1]); if (!mag) return null;
  const at = q.match(/(\d{1,2}) (January|February|March|April|May|June|July|August|September|October|November|December) (\d{4}),?\s*(\d{2}):(\d{2})/i);
  const coords = q.match(/(\d+(?:\.\d+)?)\s*([NS]),?\s*(\d+(?:\.\d+)?)\s*([EW])/); const radius = q.match(/within (\d+) ?km/i)?.[1];
  let query: string, need_ = Number(q.match(/at least (\d+) earthquakes/i)?.[1]) || 1;
  if (at) { const t = Date.parse(`${at[1]} ${at[2]} ${at[3]} ${at[4]}:${at[5]}:00 UTC`); query = `starttime=${new Date(t - 180_000).toISOString()}&endtime=${new Date(t + 180_000).toISOString()}&minmagnitude=3`; }
  else { const years = q.match(/\b(19|20)\d{2}\b/g); if (!coords || !radius || !years) return null;
    query = `starttime=${years[0]}-01-01&endtime=${years[years.length - 1]}-12-31T23:59:59&minmagnitude=${mag}&latitude=${coords[2] === "S" ? -coords[1] : coords[1]}&longitude=${coords[4] === "W" ? -coords[3] : coords[3]}&maxradiuskm=${radius}`; }
  const rows: any[] = (await http(`https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson&orderby=magnitude&limit=200&${query}`, { ttl: 3_600_000 })).features ?? [];
  const big = rows.filter((x) => x.properties.mag >= mag); const yes = big.length >= need_; const top = rows[0];
  const detail = top ? `the largest is M${top.properties.mag}, ${top.properties.place}, ${new Date(top.properties.time).toISOString().slice(0, 16)}Z` : "USGS lists no matching event";
  return { answer: `${yes ? "Yes" : "No"}: USGS lists ${big.length} earthquake${big.length === 1 ? "" : "s"} of magnitude ${mag} or above matching the condition (${need_} needed); ${detail}.`, event: q, outcome: yes ? "condition met" : "condition not met", resolved_yes: yes, winner: null, resolved_at: top ? new Date(top.properties.time).toISOString() : null, sources: [top?.properties.url ?? "https://earthquake.usgs.gov"] };
}

/** CAISO publishes day-ahead prices as a one-file zip holding a CSV. */
async function caiso(node: string, interval?: string) {
  const asked = Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(interval ?? "") ? interval! : `${interval}Z`) || Date.now(); const hour = Math.floor(asked / 3_600_000) * 3_600_000;
  const stamp = (ms: number) => `${new Date(ms).toISOString().slice(0, 13).replace(/-/g, "")}:00-0000`;
  const url = `https://oasis.caiso.com/oasisapi/SingleZip?queryname=PRC_LMP&market_run_id=DAM&version=12&resultformat=6&node=${encodeURIComponent(node)}&startdatetime=${stamp(hour)}&enddatetime=${stamp(hour + 3_600_000)}`;
  const r = await fetch(url, { headers: { "user-agent": "wharfinger-provider/1.0 (https://github.com/0xkinno/wharfinger)" }, signal: AbortSignal.timeout(25_000), cache: "no-store" });
  if (!r.ok) throw new Error(`source answered ${r.status}`);
  const zip = Buffer.from(await r.arrayBuffer()); if (zip.readUInt32LE(0) !== 0x04034b50) throw new Error("source did not return a zip");
  const start = 30 + zip.readUInt16LE(26) + zip.readUInt16LE(28), size = zip.readUInt32LE(18);
  const body = zip.subarray(start, size ? start + size : undefined);
  const lines = (zip.readUInt16LE(8) === 8 ? inflateRawSync(body) : body).toString("utf8").trim().split(/\r?\n/).map((l) => l.split(","));
  const head = lines[0], row = lines.find((l) => l[head.indexOf("LMP_TYPE")] === "LMP");
  if (!row) throw new NoData(`CAISO publishes no day-ahead price for ${node} at ${new Date(hour).toISOString()}`);
  const price = round(Number(row[head.indexOf("MW")]), 2), at = new Date(hour).toISOString();
  return { answer: `The CAISO day-ahead locational marginal price at ${node} for the hour from ${at} is ${price} USD per MWh.`, lmp_usd_per_mwh: price, node_or_zone: node, market: "CAISO day-ahead", interval_start: at, currency: "USD" };
}

export const MORE: Cap[] = [
  { slug: "match-score", intents: ["SPORTS_SCORE_GENERAL"], title: "Fixture Score", about: "Score and winner of a fixture between two teams, latest or on a given date or season, with date, league and match status, from TheSportsDB.",
    params: [{ name: "game", desc: "The two teams, e.g. Arsenal vs Chelsea", required: true }, { name: "date", desc: "Match day YYYY-MM-DD or season year, if a particular match is meant" }], label: "status", sample: { game: "Arsenal vs Chelsea" }, source: "thesportsdb.com",
    async run(a) { const q = need(a, "game"); const when = `${a.date ?? ""} ${q}`; const day = when.match(/\d{4}-\d{2}-\d{2}/)?.[0]; const year = day ? null : when.match(/\b20\d{2}\b/)?.[0];
      const teams = q.replace(/\(.*?\)/g, "").split(/,/)[0].split(/\s+(?:vs?\.?|versus|against|-|@|at)\s+/i).map((t) => t.replace(/\b(game|match|score|final|latest|result)\b|\d{4}-\d{2}-\d{2}|\b20\d{2}\b/gi, "").trim()).filter(Boolean);
      if (teams.length < 2) throw new NoData("name both teams, for example Arsenal vs Chelsea");
      const seasons = year ? ["", `&s=${Number(year) - 1}-${year}`, `&s=${year}-${Number(year) + 1}`, `&s=${year}`] : day ? ["", `&s=${Number(day.slice(0, 4)) - 1}-${day.slice(0, 4)}`, `&s=${day.slice(0, 4)}`] : ["", `&s=${new Date().getUTCFullYear()}`, `&s=${new Date().getUTCFullYear() - 1}-${new Date().getUTCFullYear()}`];
      const all: any[] = [];
      for (const [x, y] of [[teams[0], teams[1]], [teams[1], teams[0]]]) for (const season of seasons) all.push(...(((await http(`https://www.thesportsdb.com/api/v1/json/123/searchevents.php?e=${encodeURIComponent(`${x}_vs_${y}`.replace(/\s+/g, "_"))}${season}`, { ttl: 300_000 }).catch(() => ({}))).event ?? []) as any[]));
      all.sort((p, r) => String(r.dateEvent).localeCompare(String(p.dateEvent)));
      const near = day ? all.find((x) => Math.abs(Date.parse(x.dateEvent) - Date.parse(day)) <= 86_400_000) : year ? all.find((x) => String(x.dateEvent).startsWith(year) && x.intHomeScore != null) : null;
      if ((day || year) && !near) throw new NoData(`no fixture between ${teams[0]} and ${teams[1]} found for ${day ?? year}`);
      const e = near ?? all.find((x) => x.intHomeScore != null && Date.parse(x.dateEvent) <= Date.now()) ?? all[0]; if (!e) throw new NoData(`no fixture found for ${q}`);
      const played = e.intHomeScore != null, h = Number(e.intHomeScore), g = Number(e.intAwayScore); const winner = !played ? null : h > g ? e.strHomeTeam : g > h ? e.strAwayTeam : "draw";
      return { answer: played ? `${winner === "draw" ? `${e.strHomeTeam} drew ${h}-${g} with ${e.strAwayTeam}` : `${winner} won: ${e.strHomeTeam} ${h}-${g} ${e.strAwayTeam}`} on ${e.dateEvent} (${e.strLeague}, final score).` : `${e.strHomeTeam} v ${e.strAwayTeam} is scheduled for ${e.dateEvent} (${e.strLeague}); no score yet.`, home_team: e.strHomeTeam, away_team: e.strAwayTeam, home_score: played ? h : null, away_score: played ? g : null, winner, status: played ? "finished" : "scheduled", date: e.dateEvent }; } },

  { slug: "filing-monitor", intents: ["REGULATORY_FILING_MONITOR_GENERAL"], title: "US Federal Register Monitor", about: "Rules, proposed rules and notices naming a company, product or concern in the US Federal Register over a stated day, month, quarter, year or recent span, with the count, titles and links.",
    params: [{ name: "entity", desc: "Company, product or concern", required: true }, { name: "period", desc: "How far back, e.g. last 12 months" }], label: "filing_count", sample: { entity: "Boeing", period: "last 3 months" }, source: "federalregister.gov",
    async run(a) { const entity = need(a, "entity").replace(/\s*\([A-Z.]{1,6}\)\s*$/, "").replace(/[,]?\s*&\s*Co\.?$/i, "").replace(/[,]?\s+(Inc\.?|Corp\.?|Corporation|Co\.?|Company|Ltd\.?|PLC|Holding|Holdings|Group)$/i, "").trim();
      const { since, until, label } = periodOf(a.period ?? "");
      const j = await http(`https://www.federalregister.gov/api/v1/documents.json?per_page=8&order=newest&conditions%5Bterm%5D=${encodeURIComponent(`"${entity}"`)}&conditions%5Bpublication_date%5D%5Bgte%5D=${since}${until ? `&conditions%5Bpublication_date%5D%5Blte%5D=${until}` : ""}`, { ttl: 900_000 });
      const docs: any[] = j.results ?? []; const filings = docs.map((d) => `${d.publication_date} ${d.type}: ${d.title}`);
      return { answer: j.count ? `${j.count} Federal Register document${j.count === 1 ? " mentions" : "s mention"} ${entity} ${label}. Most recent: ${filings.slice(0, 3).join("; ")}.` : `No Federal Register document mentions ${entity} ${label}.`, entity, filing_count: j.count ?? 0, filings, urls: docs.map((d) => d.html_url), period_start: since, period_end: until ?? null }; } },

  { slug: "power-price", intents: ["GRID_POWER_PRICE_GENERAL"], title: "Wholesale Power Price", about: "Wholesale electricity price in US dollars per MWh for California (CAISO day-ahead LMP at NP15, SP15, ZP26 and DLAP nodes), Finland, Estonia, Latvia, Lithuania (day-ahead) and Great Britain (market index), at a stated hour or now.",
    params: [{ name: "node_or_zone", desc: "CAISO hub or node such as NP15 or DLAP_PGAE-APND, or FI, EE, LV, LT, GB", required: true }, { name: "interval_start", desc: "Start of the interval, ISO 8601; default now" }], label: "lmp_usd_per_mwh", sample: { node_or_zone: "FI" }, source: "oasis.caiso.com, dashboard.elering.ee, data.elexon.co.uk, api.frankfurter.app",
    async run(a) { const raw = need(a, "node_or_zone").toUpperCase(); const NAMES: Record<string, string> = { FINLAND: "FI", ESTONIA: "EE", LATVIA: "LV", LITHUANIA: "LT", "GREAT BRITAIN": "GB", UK: "GB", "UNITED KINGDOM": "GB" };
      const hub = raw.match(/\b(NP15|SP15|ZP26)\b|(?<![A-Z])(NP15|SP15|ZP26)/)?.[0]; const node = /^(TH_|DLAP_)[A-Z0-9_-]+$/.test(raw) ? raw : hub ? `TH_${hub}_GEN-APND` : null;
      if (node) return caiso(node, a.interval_start);
      const zone = NAMES[raw] ?? raw.match(/\b(FI|EE|LV|LT|GB)\b/)?.[1]; if (!zone) throw new NoData(`zone ${a.node_or_zone} is not covered; this provider has California (CAISO NP15, SP15, ZP26 and DLAP nodes), FI, EE, LV, LT and GB`);
      const at = Date.parse(a.interval_start ?? "") || Date.now(); const from = new Date(at - 3 * 3_600_000).toISOString(), to = new Date(at + 3_600_000).toISOString();
      let price: number, start: string, currency: string, market: string;
      if (zone === "GB") { const rows: any[] = (await http(`https://data.elexon.co.uk/bmrs/api/v1/balancing/pricing/market-index?from=${from}&to=${to}&format=json`, { ttl: 600_000 })).data ?? [];
        const r = rows.filter((x) => x.volume > 0 && Date.parse(x.startTime) <= at).sort((x, y) => y.startTime.localeCompare(x.startTime))[0]; if (!r) throw new NoData("no GB price published for that interval");
        price = r.price; start = r.startTime; currency = "GBP"; market = "GB market index (Elexon)"; }
      else { const rows: any[] = (await http(`https://dashboard.elering.ee/api/nps/price?start=${from}&end=${to}`, { ttl: 600_000 })).data?.[zone.toLowerCase()] ?? [];
        const r = rows.filter((x) => x.timestamp * 1000 <= at).sort((x, y) => y.timestamp - x.timestamp)[0]; if (!r) throw new NoData("no price published for that interval");
        price = r.price; start = new Date(r.timestamp * 1000).toISOString(); currency = "EUR"; market = "Nord Pool day-ahead (Elering)"; }
      const fx = (await http(`https://api.frankfurter.app/latest?from=${currency}&to=USD`, { ttl: 3_600_000 })).rates.USD; const usd = round(price * fx, 2);
      return { answer: `The ${market} price for ${zone} from ${start} is ${price} ${currency} per MWh, about ${usd} USD per MWh.`, lmp_usd_per_mwh: usd, node_or_zone: zone, market, interval_start: start, currency: "USD", local_price: price, local_currency: currency }; } },

  { slug: "holder-count", intents: ["TOKEN_HOLDER_COUNT_GENERAL"], title: "Token Holder Count", about: "Number of addresses holding an ERC-20 token on Ethereum, from Ethplorer.",
    params: [{ name: "token", desc: "Token contract address or symbol", required: true }, { name: "chain", desc: "Only ethereum is covered" }], label: "holders_count", sample: { token: "USDC", chain: "ethereum" }, source: "api.ethplorer.io",
    async run(a) { if (a.chain && !/^(eth|ethereum|mainnet|1)$/i.test(a.chain.trim())) throw new NoData(`holder counts are covered on Ethereum only, not ${a.chain}`);
      const q = need(a, "token").trim(); let address = q.match(/0x[0-9a-fA-F]{40}/)?.[0];
      if (!address) address = (await tokenList()).find((t) => t.chainId === 1 && [t.symbol.toLowerCase(), t.name.toLowerCase()].includes(q.toLowerCase()))?.address;
      if (!address) throw new NoData(`no token called ${q}`);
      const j = await http(`https://api.ethplorer.io/getTokenInfo/${address}?apiKey=freekey`, { ttl: 3_600_000 }); if (j.error || j.holdersCount == null) throw new NoData("the source has no holder count for that address");
      return { answer: `${j.name} (${j.symbol}) is held by ${j.holdersCount.toLocaleString("en-US")} addresses on Ethereum.`, token: address, chain: "ethereum", holders_count: j.holdersCount, token_symbol: j.symbol }; } },

  { slug: "tx-risk", intents: ["TRANSACTION_RISK_GENERAL"], title: "Transaction Risk Signals", about: "Risk signals for a mined transaction: OFAC-listed counterparties, failure, unlimited token approvals, fresh recipients and contract creation.",
    params: [{ name: "transaction", desc: "Transaction hash", required: true }, { name: "chain", desc: "Chain name, default ethereum" }], label: "risk_score", sample: { transaction: "0x5c504ed432cb51138bcf09aa5e8a410dd4a1e204ef84bfed1be16dfba1b22060" }, source: "public RPC, treasury.gov OFAC SDN",
    async run(a) { const hash = txHash(a), chain = chainOf(a.chain).name; const [t, r] = await Promise.all([rpc(chain, "eth_getTransactionByHash", [hash]), rpc(chain, "eth_getTransactionReceipt", [hash])]);
      if (!t) throw new NoData(`no such transaction on ${chain}`); const signals: string[] = []; let score = 0;
      const sdn = String(await http("https://www.treasury.gov/ofac/downloads/sdn.csv", { as: "text", ttl: 21_600_000 })).toLowerCase();
      for (const [who, addr] of [["sender", t.from], ["recipient", t.to]] as const) if (addr && sdn.includes(addr.toLowerCase())) { signals.push(`${who} ${addr} is a wallet listed on the OFAC SDN list`); score = 1; }
      if (r && r.status === "0x0") { signals.push("the transaction failed on chain"); score = Math.max(score, 0.3); }
      const data: string = t.input ?? "0x";
      if (data.startsWith("0x095ea7b3") && /f{56}/i.test(data)) { signals.push("grants an unlimited token approval"); score = Math.max(score, 0.6); }
      if (data.startsWith("0xa22cb465")) { signals.push("grants an operator control of a whole NFT collection"); score = Math.max(score, 0.6); }
      if (!t.to) { signals.push("creates a new contract"); score = Math.max(score, 0.2); }
      else { const [code, nonce] = await Promise.all([rpc(chain, "eth_getCode", [t.to, "latest"]), rpc(chain, "eth_getTransactionCount", [t.to, "latest"])]); if (code === "0x" && Number(nonce) === 0) { signals.push("recipient has never sent a transaction"); score = Math.max(score, 0.3); } }
      const level = score >= 0.8 ? "high" : score >= 0.4 ? "medium" : "low"; const summary = signals.length ? signals.join("; ") : "no listed counterparty, failure or broad approval found";
      return { answer: `Risk is ${level} for transaction ${hash} on ${chain}: ${summary}.`, risk_level: level, risk_score: score, signals, summary, chain }; } },

  { slug: "ip-reputation", intents: ["THREAT_IP_REPUTATION_GENERAL"], title: "IP Reputation", about: "Reputation verdict for an IP address from Spamhaus DROP, blocklist.de attack reports, StopForumSpam and the Tor exit list, with its owner, network, country and any exposed services with known vulnerabilities.",
    params: [{ name: "ip", desc: "IPv4 address or host name", required: true }], label: "malicious", sample: { ip: "1.1.1.1" }, source: "spamhaus.org DROP, api.blocklist.de, stopforumspam.org, torproject.org, internetdb.shodan.io, ipwho.is",
    async run(a) { const ip = await ipOf(need(a, "ip"));
      const [drop, tor, shodan, blde, sfs, who] = await Promise.all([http("https://www.spamhaus.org/drop/drop_v4.json", { as: "text", ttl: 21_600_000 }), http("https://check.torproject.org/torbulkexitlist", { as: "text", ttl: 3_600_000 }), http(`https://internetdb.shodan.io/${ip}`, { ttl: 3_600_000 }).catch(() => ({})),
        http(`https://api.blocklist.de/api.php?ip=${ip}&format=json`, { ttl: 3_600_000 }).catch(() => null), http(`https://api.stopforumspam.org/api?ip=${ip}&json`, { ttl: 3_600_000 }).catch(() => null), http(`https://ipwho.is/${ip}`, { ttl: 86_400_000 }).catch(() => null)]);
      const listed = String(drop).split("\n").flatMap((l) => { try { const c = JSON.parse(l).cidr; return c ? [c] : []; } catch { return []; } }).find((c) => inCidr(ip, c));
      const exit = String(tor).split("\n").includes(ip), attacks = Number(blde?.attacks) || 0, reports = Number(blde?.reports) || 0, spam = sfs?.ip?.appears ? Number(sfs.ip.frequency) : 0;
      const malicious = Boolean(listed) || attacks > 0 || spam >= 5; const level = listed || attacks > 10 || spam >= 25 ? "high" : malicious || exit ? "medium" : "low";
      const found = [listed && `listed in Spamhaus DROP (${listed})`, (attacks > 0 || reports > 0) && `blocklist.de records ${attacks} attacks and ${reports} abuse reports`, spam > 0 && `StopForumSpam records ${spam} spam reports, last seen ${sfs.ip.lastseen}`, exit && "it is a Tor exit node", shodan.vulns?.length && `${shodan.vulns.length} known vulnerabilities on exposed services`].filter(Boolean) as string[];
      const owner = who?.success ? `${who.connection?.org ?? who.connection?.isp} (AS${who.connection?.asn}), ${who.city ? `${who.city}, ` : ""}${who.country}` : null;
      return { answer: `${ip} is ${malicious ? "reported as malicious" : "not reported as malicious"}: ${level} risk. ${found.length ? `Findings: ${found.join("; ")}.` : "It is not on Spamhaus DROP, has no blocklist.de or StopForumSpam reports and is not a Tor exit."}${owner ? ` Owner: ${owner}.` : ""}`, ip, malicious, risk_level: level, tor_exit: exit, attack_reports: attacks, spam_reports: spam, owner, signals: found }; } },

  { slug: "file-hash", intents: ["MALWARE_DETECTION_HASH"], title: "Malware Hash Lookup", about: "Whether a file hash is known malware, from the Team Cymru Malware Hash Registry and CIRCL hashlookup.",
    params: [{ name: "indicator", desc: "MD5, SHA-1 or SHA-256 file hash", required: true }], label: "malicious", sample: { indicator: "44d88612fea8a8f36de82e1278abb02f" }, source: "hash.cymru.com, hashlookup.circl.lu",
    async run(a) { const h = need(a, "indicator").match(/\b([a-fA-F0-9]{64}|[a-fA-F0-9]{40}|[a-fA-F0-9]{32})\b/)?.[1]?.toLowerCase(); if (!h) throw new NoData("give an MD5, SHA-1 or SHA-256 hash; this provider does not judge domains or addresses");
      const kind = h.length === 32 ? "md5" : h.length === 40 ? "sha1" : "sha256";
      const [cymru, circl] = await Promise.all([dns(`${h.length === 64 ? `${h.slice(0, 32)}.${h.slice(32)}` : h}.hash.cymru.com`, "TXT").catch(() => []), http(`https://hashlookup.circl.lu/lookup/${kind}/${h}`, { ttl: 3_600_000 }).catch((e) => { if (e instanceof NoData) return null; throw e; })]);
      const rate = Number(cymru[0]?.split(" ")[1]) || 0; const malicious = rate > 0 || Boolean(circl?.KnownMalicious);
      const why = [rate && `detected by ${rate}% of engines in the Team Cymru registry`, circl?.KnownMalicious && `marked malicious by ${circl.KnownMalicious}`, circl?.FileName && `known file name ${circl.FileName}`].filter(Boolean).join("; ");
      return { answer: malicious ? `Yes, ${h} is known malware: ${why}.` : circl ? `No malware verdict for ${h}; it is a known file (${circl.FileName ?? "unnamed"}).` : `Neither registry knows ${h}. That is not proof the file is safe.`, malicious, known: Boolean(circl || rate), detail: why || null, indicator: h }; } },

  { slug: "port-exposure", intents: ["PORT_SCAN_AUDIT_GENERAL"], title: "Exposed Port Audit", about: "Open ports with the usual service on each, software and known vulnerabilities on a public host, from Shodan InternetDB. Passive: nothing is scanned.",
    params: [{ name: "target", desc: "Host name or IPv4 address", required: true }], label: "open_port_count", sample: { target: "scanme.nmap.org" }, source: "internetdb.shodan.io",
    async run(a) { const target = need(a, "target");
      if (/^(192\.0\.2|198\.51\.100|203\.0\.113)\./.test(target) || /\.(example|test|invalid|localhost)$/i.test(domainOf(target))) return { answer: `${target} is reserved for documentation or testing (RFC 5737 and RFC 2606), so no public host exists there: there are no open ports to audit.`, target, open_ports: [], open_port_count: 0, reserved: true };
      const ip = await ipOf(target); const s = await http(`https://internetdb.shodan.io/${ip}`, { ttl: 3_600_000 }).catch((e) => { if (e instanceof NoData) return { ports: [], vulns: [], cpes: [] }; throw e; });
      const NAME: Record<number, string> = { 21: "FTP", 22: "SSH", 23: "Telnet", 25: "SMTP", 53: "DNS", 80: "HTTP", 110: "POP3", 123: "NTP", 143: "IMAP", 443: "HTTPS", 445: "SMB", 465: "SMTPS", 587: "SMTP submission", 853: "DNS over TLS", 993: "IMAPS", 995: "POP3S", 1433: "MSSQL", 3306: "MySQL", 3389: "RDP", 5432: "PostgreSQL", 5900: "VNC", 6379: "Redis", 8080: "HTTP alternate", 8443: "HTTPS alternate", 9200: "Elasticsearch", 11211: "Memcached", 27017: "MongoDB" };
      const ports: number[] = s.ports; const risky = ports.filter((p) => [21, 23, 445, 1433, 3306, 3389, 5432, 5900, 6379, 9200, 11211, 27017].includes(p));
      const risk = risky.length || s.vulns.length ? (s.vulns.length > 5 || risky.length > 1 ? "high" : "medium") : "low";
      return { answer: `${target} (${ip}) has ${ports.length} open ports on record: ${ports.map((p) => `${p}${NAME[p] ? ` (${NAME[p]})` : ""}`).join(", ") || "none"}. ${risky.length ? `Ports that should not normally face the internet: ${risky.join(", ")}. ` : ""}${s.vulns.length ? `${s.vulns.length} known vulnerabilities, including ${s.vulns.slice(0, 3).join(", ")}. ` : "No known vulnerabilities listed. "}Exposure risk: ${risk}. Passive record, not a fresh scan.`, target, ip, open_ports: ports, open_port_count: ports.length, risk_level: risk, software: s.cpes, vulnerabilities: s.vulns.slice(0, 20) }; } },

  { slug: "translate", intents: ["LANGUAGE_TRANSLATION_GENERAL"], title: "Text Translation", about: "Translates a short text into another language using the MyMemory translation memory.",
    params: [{ name: "text", desc: "Text to translate, up to 500 characters", required: true }, { name: "target_language", desc: "Language to translate into", required: true }, { name: "source_language", desc: "Language of the text, default English" }], label: "target_language", sample: { text: "The vessel is waiting at anchor.", target_language: "French" }, source: "api.mymemory.translated.net",
    async run(a) { const LANG: Record<string, string> = { english: "en", french: "fr", spanish: "es", german: "de", italian: "it", portuguese: "pt", dutch: "nl", finnish: "fi", swedish: "sv", norwegian: "no", danish: "da", polish: "pl", russian: "ru", ukrainian: "uk", turkish: "tr", arabic: "ar", persian: "fa", hindi: "hi", urdu: "ur", bengali: "bn", chinese: "zh-CN", japanese: "ja", korean: "ko", vietnamese: "vi", thai: "th", indonesian: "id", swahili: "sw", greek: "el", hebrew: "he", czech: "cs", romanian: "ro", hungarian: "hu" };
      const code = (x: string) => LANG[x.trim().toLowerCase()] ?? (/^[a-z]{2}(-[A-Za-z]{2})?$/.test(x.trim()) ? x.trim() : null);
      const text = need(a, "text").slice(0, 500), to = code(need(a, "target_language")), from = code(a.source_language || "English");
      if (!to || !from) throw new NoData("unknown language"); if (to === from) throw new NoData("source and target language are the same");
      const j = await http(`https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=${from}%7C${to}`, { ttl: 86_400_000 });
      if (j.quotaFinished || j.responseStatus !== 200) throw new Error("translation source is out of quota");
      const out = j.responseData.translatedText;
      return { answer: out, translation: out, target_language: a.target_language, source_language: a.source_language || "English", brief: `${from} to ${to}: ${out}` }; } },

  { slug: "grammar", intents: ["GRAMMAR_SPELL_CHECK_GENERAL"], title: "Grammar and Spelling Check", about: "Finds spelling and grammar errors in a text and returns the corrected version, using LanguageTool.",
    params: [{ name: "text", desc: "Text to check", required: true }, { name: "language", desc: "Language code, default auto" }], label: "error_count", sample: { text: "She go to the port yesterday and recieved the documents." }, source: "api.languagetool.org",
    async run(a) { const text = need(a, "text").slice(0, 1500);
      const j = await http("https://api.languagetool.org/v2/check", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ text, language: /^[a-z]{2}(-[A-Z]{2})?$/.test(a.language ?? "") ? a.language : "auto", preferredVariants: "en-US" }).toString(), ttl: 86_400_000 });
      let out = text; for (const m of [...j.matches].sort((x: any, y: any) => y.offset - x.offset)) if (m.replacements[0]) out = out.slice(0, m.offset) + m.replacements[0].value + out.slice(m.offset + m.length);
      const errors = j.matches.map((m: any) => `"${text.slice(m.offset, m.offset + m.length)}": ${m.message}`);
      return { answer: errors.length ? `${errors.length} issues found. Corrected text: ${out}` : "No spelling or grammar errors found.", corrected: out, error_count: errors.length, errors }; } },

  { slug: "page-extract", intents: ["CONTENT_EXTRACTION_GENERAL"], title: "Content Extraction", about: "Extracts the title, readable text, emails, dates and amounts from a public web page or from text you provide.",
    params: [{ name: "content", desc: "A public URL, or the text itself", required: true }, { name: "fields", desc: "What to extract, e.g. title, dates, amounts" }], label: "title", sample: { content: "https://example.com" }, source: "the page itself",
    async run(a) { const raw = need(a, "content"); let html = raw, url: string | null = null;
      const link = raw.match(/^https?:\/\/\S+$/i)?.[0];
      if (link) { let u = new URL(link);
        for (let i = 0; ; i++) { await publicHost(u.hostname); const r = await fetch(u, { redirect: "manual", signal: AbortSignal.timeout(12_000), headers: { "user-agent": "wharfinger-provider/1.0" }, cache: "no-store" });
          const next = r.headers.get("location"); if (r.status >= 300 && r.status < 400 && next && i < 4) { u = new URL(next, u); continue; }
          if (!r.ok) throw new NoData(`the page answered ${r.status}`); if (!/text|json|xml/.test(r.headers.get("content-type") ?? "")) throw new NoData("that link is not a text page");
          html = (await r.text()).slice(0, 600_000); url = u.href; break; } }
      const title = clip(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1], 200) || null;
      const text = clip(html.replace(/<(script|style|nav|footer)[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&"), 1500);
      const all = (re: RegExp) => [...new Set(text.match(re) ?? [])].slice(0, 10);
      const entities = [...all(/[\w.+-]+@[\w-]+\.[\w.]+/g), ...all(/\b\d{4}-\d{2}-\d{2}\b|\b\d{1,2} (January|February|March|April|May|June|July|August|September|October|November|December) \d{4}\b/g), ...all(/(\$|€|£)\s?\d[\d,.]*|\b\d[\d,.]*\s?(USD|EUR|GBP)\b/g)];
      return { answer: `${title ? `${title}. ` : ""}${text.slice(0, 500)}`, title, content: text, url, entities, brief: clip(text, 200) }; } },

  { slug: "market-outcome", intents: ["EVENT_OUTCOME_RESOLUTION_GENERAL"], title: "Prediction Market Resolution", about: "How an event resolved: earthquake conditions from the USGS catalogue, match results from TheSportsDB, market questions from Polymarket, and other past events from Wikipedia.",
    params: [{ name: "event", desc: "The event or question to resolve", required: true }], label: "outcome", sample: { event: "bitcoin above 100000" }, source: "earthquake.usgs.gov, thesportsdb.com, gamma-api.polymarket.com, en.wikipedia.org (CC BY-SA 4.0)",
    async run(a) { const q = need(a, "event");
      if (/earthquake|magnitude|\bUSGS\b/i.test(q)) { const hit = await quake(q); if (hit) return hit; }
      if (/\bvs?\.?\s|\bversus\b/i.test(q) && !/up or down/i.test(q)) {
        const names = q.replace(/\(.*?\)/g, "").split(",")[0].replace(/^did\s+/i, ""); const r: any = await MORE.find((c) => c.slug === "match-score")!.run({ game: names, date: q.match(/\d{4}-\d{2}-\d{2}/)?.[0] ?? "" }).catch(() => null);
        if (r && r.status === "finished") return { answer: r.answer, event: q, outcome: r.winner === "draw" ? "draw" : `${r.winner} won`, resolved_yes: null, winner: r.winner, resolved_at: r.date, sources: ["https://www.thesportsdb.com"] }; }
      const j = await http(`https://gamma-api.polymarket.com/public-search?q=${encodeURIComponent(q.slice(0, 120))}&limit_per_type=10`, { ttl: 300_000 });
      const best = ((j.events ?? []) as any[]).flatMap((e) => e.markets ?? []).filter((m) => (q.match(/\b20\d{2}\b/g) ?? []).every((y) => `${m.question} ${m.endDate}`.includes(y))).map((m) => ({ m, s: overlap(q, m.question ?? "") })).sort((x, y) => y.s - x.s || Number(y.m.closed) - Number(x.m.closed))[0];
      if (!best || best.s < 0.6) {
        const w = (await http(`https://en.wikipedia.org/w/rest.php/v1/search/page?q=${encodeURIComponent(q.slice(0, 150))}&limit=1`, { ttl: 86_400_000 }).catch(() => ({}))).pages?.[0];
        if (!w || overlap(q, `${w.title} ${w.excerpt?.replace(/<[^>]+>/g, "")}`) < 0.5) throw new NoData(`no prediction market or record resolves "${q}"`);
        const page = await http(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(w.key)}`, { ttl: 86_400_000 });
        return { answer: `${page.title}: ${page.extract}`, event: q, outcome: page.extract, resolved_yes: null, winner: null, resolved_at: null, sources: [page.content_urls?.desktop?.page] }; }
      const m = best.m; const names: string[] = JSON.parse(m.outcomes ?? "[]"), prices = (JSON.parse(m.outcomePrices ?? "[]") as string[]).map(Number);
      const top = prices.indexOf(Math.max(...prices)); const resolved = Boolean(m.closed) && prices[top] >= 0.99;
      return { answer: resolved ? `"${m.question}" resolved ${names[top]}.` : `"${m.question}" is not resolved; the market currently puts ${names[top]} at ${Math.round(prices[top] * 100)}%.`, event: m.question, outcome: resolved ? names[top] : "unresolved", resolved_yes: resolved ? names[top] === "Yes" : null, winner: resolved ? names[top] : null, resolved_at: resolved ? (m.closedTime ?? m.endDate ?? null) : null, sources: [`https://polymarket.com/market/${m.slug}`] }; } },

  { slug: "delay-risk", intents: ["SHIPMENT_DELAY_RISK_GENERAL"], title: "Shipment Delay Risk", about: "Delay risk for a route or place, such as Shanghai to Rotterdam, from the three day weather forecast, port traffic pressure and canal or Red Sea exposure. Port codes are accepted.",
    params: [{ name: "shipment", desc: "Route, e.g. Shanghai to Rotterdam", required: true }], label: "delay_probability", sample: { shipment: "Shanghai to Rotterdam" }, source: "api.open-meteo.com, IMF PortWatch, Fintraffic",
    async run(a) { const text = need(a, "shipment").replace(/\(.*?\)/g, " ").replace(/\s+/g, " ").trim();
      const m = text.match(/(?:from\s+)?([A-Za-z .'-]+?)\s*(?:\bto\b|->|→)\s*([A-Za-z .'-]+?)(?=\s+(?:via|through|by|on)\b|[,.;]|$)/i);
      const via = text.match(/\b(?:via|through)\s+(?:the\s+)?([A-Za-z '-]+)/i)?.[1]?.trim();
      const bound = text.match(/\b(?:bound for|heading to|destined for|to|at|in)\s+(?:the\s+)?([A-Z][A-Za-z '-]+)/)?.[1] ?? text.match(/^([A-Z][a-z]+)\b/)?.[1];
      const places = [...(m ? [m[1].trim(), m[2].trim()] : bound ? [bound.replace(/\s+(ports?|via.*|intermodal.*|transfer)$/i, "").trim()] : []), ...(via ? [via] : [])];
      if (!places.length) throw new NoData(`"${a.shipment}" names no place or route, so no delay risk can be assessed; give one such as Shanghai to Rotterdam`);
      const factors: string[] = []; let p = 0.1;
      if (/panama/i.test(text)) factors.push("the route uses the Panama Canal, where transit slots and water levels can add waiting time");
      if (/suez|red sea/i.test(text)) { p += 0.15; factors.push("the route uses Suez or the Red Sea, where security diversions can add ten days or more"); }
      for (const place of places) {
        if (/panama canal|suez canal|red sea/i.test(place)) continue;
        const hub = ({ "east coast us": "New York", "us east coast": "New York", "east coast": "New York", "west coast us": "Los Angeles", "us west coast": "Los Angeles", "us gulf": "Houston", "north europe": "Rotterdam" } as Record<string, string>)[place.toLowerCase().replace(/\s+ports?$/, "")];
        const g = await geocode(hub ?? place).catch(() => null); if (!g) continue;
        const w = (await http(`https://api.open-meteo.com/v1/forecast?latitude=${g.lat}&longitude=${g.lon}&daily=wind_gusts_10m_max,precipitation_sum&forecast_days=3`, { ttl: 1_800_000 })).daily;
        const gust = Math.max(...w.wind_gusts_10m_max), rain = Math.max(...w.precipitation_sum);
        if (gust >= 75 || rain >= 40) { p += 0.3; factors.push(`severe weather at ${g.name}: gusts ${gust} km/h, ${rain} mm rain in a day`); } else if (gust >= 55 || rain >= 20) { p += 0.15; factors.push(`rough weather at ${g.name}: gusts ${gust} km/h, ${rain} mm rain in a day`); } else factors.push(`calm weather at ${g.name}`);
        const port: any = await portAnswer(place).catch(() => null);
        if (port && port.found !== false) { const level = port.congestion_level; if (level === "severe" || level === "high") p += level === "severe" ? 0.25 : 0.15; factors.push(`port traffic at ${place} is ${level}`); }
      }
      p = round(Math.min(p, 0.95), 2); const level = p >= 0.55 ? "high" : p >= 0.3 ? "medium" : "low"; const summary = factors.join("; ");
      return { answer: `Delay risk for ${m ? `${m[1].trim()} to ${m[2].trim()}` : places[0]} is ${level} (${Math.round(p * 100)}% heuristic estimate): ${summary}.`, risk_level: level, delay_probability: p, factors, summary }; } },

  { slug: "travel-status", intents: ["TRAVEL_DISRUPTION_GENERAL"], title: "Travel Disruption", about: "Current FAA delays at United States airports, and delays of Finnish trains by train number.",
    params: [{ name: "route_or_flight", desc: "US airport code or Finnish train number", required: true }], label: "disrupted", sample: { route_or_flight: "JFK" }, source: "nasstatus.faa.gov, rata.digitraffic.fi",
    async run(a) { const q = need(a, "route_or_flight");
      const train = q.match(/\b(?:train|IC|S)\s*(\d{1,5})\b/i)?.[1];
      if (train) { const t = (await http(`https://rata.digitraffic.fi/api/v1/trains/latest/${train}`, { ttl: 60_000, ...COMPRESS }))[0]; if (!t) throw new NoData(`no Finnish train ${train} today`);
        const seen = t.timeTableRows.filter((r: any) => r.differenceInMinutes != null).pop(); const late = seen?.differenceInMinutes ?? 0; const off = t.cancelled || late > 5;
        return { answer: `Finnish train ${train} is ${t.cancelled ? "cancelled" : late > 5 ? `running ${late} minutes late` : "on time"}.`, route_or_flight: q, disrupted: off, status: t.cancelled ? "cancelled" : late > 5 ? "delayed" : "on time", delay_minutes: late, reason: null }; }
      const code = q.match(/\b[A-Z]{3}\b/)?.[0];
      if (!code) throw new NoData("give a three letter US airport code or a Finnish train number; single flights are not tracked");
      const xml = String(await http("https://nasstatus.faa.gov/api/airport-status-information", { as: "text", ttl: 120_000 }));
      const hits = [...xml.matchAll(/<(Ground_Delay|Program|Delay|Airport)>([\s\S]*?)<\/\1>/g)].map((x) => x[2]).filter((b) => b.includes(`<ARPT>${code}</ARPT>`));
      const reason = hits.map((b) => b.match(/<Reason>([\s\S]*?)<\/Reason>/)?.[1]).filter(Boolean).join("; ") || null;
      const delay = hits.map((b) => b.match(/<(Avg|Max)>([^<]+)</)?.[2]).find(Boolean) ?? null;
      return { answer: hits.length ? `${code} has an active FAA restriction: ${reason ?? "reason not stated"}${delay ? `, delay ${delay}` : ""}.` : `The FAA reports no ground delay, ground stop or closure at ${code} right now.`, route_or_flight: code, disrupted: hits.length > 0, status: hits.length ? "restricted" : "normal", delay_minutes: null, reason }; } },

  { slug: "vessel-position", intents: ["VESSEL_TELEMETRY_VERIFY_GENERAL"], title: "Vessel Position (Baltic AIS)", about: "Latest AIS position, speed and course of a vessel in and around Finnish waters, from Fintraffic Digitraffic (CC BY 4.0).",
    params: [{ name: "vessel", desc: "Vessel name, MMSI or IMO", required: true }], label: "speed_knots", sample: { vessel: "230629000" }, source: "meri.digitraffic.fi",
    async run(a) { const q = need(a, "vessel").replace(/^(MV|MS|MT)\s+/i, "").trim(); const num = q.match(/\b\d{7,9}\b/)?.[0];
      const list = (await http("https://meri.digitraffic.fi/api/ais/v1/vessels", { ttl: 3_600_000, ...COMPRESS })) as any[];
      const v = list.find((x) => (num ? String(x.mmsi) === num || String(x.imo) === num : x.name?.toUpperCase() === q.toUpperCase()));
      if (!v) throw new NoData(`${q} is not in the Digitraffic AIS register, which covers the Baltic around Finland`);
      const f = (await http(`https://meri.digitraffic.fi/api/ais/v1/locations?mmsi=${v.mmsi}`, { ttl: 60_000, ...COMPRESS })).features?.[0]; if (!f) throw new NoData(`no recent position for ${v.name}`);
      const p = f.properties, [lon, lat] = f.geometry.coordinates, at = new Date(p.timestampExternal).toISOString();
      return { answer: `${v.name} (MMSI ${v.mmsi}) was at ${lat}, ${lon} making ${p.sog} knots on course ${p.cog} degrees at ${at}.`, vessel: v.name, speed_knots: p.sog, latitude: lat, longitude: lon, course_deg: p.cog, observed_at: at, mmsi: v.mmsi, imo: v.imo || null }; } },

  { slug: "sensor-reading", intents: ["SENSOR_TELEMETRY_VERIFY_GENERAL"], title: "River Gauge and Road Weather Sensors", about: "Latest reading of a USGS river gauge (discharge, gauge height, water temperature) or a Finnish road weather station.",
    params: [{ name: "sensor", desc: "USGS site number (8 to 15 digits) or Digitraffic station id", required: true }, { name: "metric", desc: "discharge, height, water temperature, air temperature or wind" }], label: "value", sample: { sensor: "01646500", metric: "discharge" }, source: "waterservices.usgs.gov, tie.digitraffic.fi",
    async run(a) { const id = need(a, "sensor").match(/\d{3,15}/)?.[0]; if (!id) throw new NoData("give a USGS site number or a Digitraffic weather station id"); const m = (a.metric ?? "").toLowerCase();
      if (id.length >= 8) { const code = /height|level|gage|gauge/.test(m) ? "00065" : /temp/.test(m) ? "00010" : "00060";
        const s = (await http(`https://waterservices.usgs.gov/nwis/iv/?format=json&sites=${id}&parameterCd=${code}`, { ttl: 300_000 })).value.timeSeries?.[0]; const v = s?.values?.[0]?.value?.[0]; if (!v) throw new NoData(`site ${id} reports no ${a.metric ?? "discharge"}`);
        const unit = s.variable.unit.unitCode, name = s.sourceInfo.siteName;
        return { answer: `${name} (USGS ${id}) reads ${v.value} ${unit} ${s.variable.variableDescription.split(",")[0].toLowerCase()} at ${v.dateTime}.`, sensor: id, metric: a.metric || "discharge", value: Number(v.value), unit, observed_at: v.dateTime, site_name: name }; }
      const j = await http(`https://tie.digitraffic.fi/api/weather/v1/stations/${id}/data`, { ttl: 120_000, ...COMPRESS });
      const want = /wind/.test(m) ? "KESKITUULI" : /road|surface/.test(m) ? "TIE_1" : "ILMA"; const s = (j.sensorValues ?? []).find((x: any) => x.name === want); if (!s) throw new NoData(`station ${id} reports no ${a.metric ?? "air temperature"}`);
      return { answer: `Finnish road weather station ${id} reads ${s.value} ${s.unit} (${a.metric || "air temperature"}) at ${s.measuredTime}.`, sensor: id, metric: a.metric || "air temperature", value: s.value, unit: s.unit, observed_at: s.measuredTime }; } },

  { slug: "transfer-proof", intents: ["CRYPTO_TRANSFER_VERIFY_GENERAL"], title: "Transfer Verification", about: "Whether a transaction succeeded and really moved the stated amount to the stated recipient, with block, time, sender, transfers, fee and confirmations, on six EVM chains.",
    params: [{ name: "tx_hash", desc: "Transaction hash", required: true }, { name: "chain", desc: "Chain name, default ethereum" }, { name: "recipient", desc: "Expected recipient address" }, { name: "amount", desc: "Expected amount in token units" }], label: "verified", sample: { tx_hash: "0x5c504ed432cb51138bcf09aa5e8a410dd4a1e204ef84bfed1be16dfba1b22060" }, source: "public RPC",
    async run(a) { const hash = txHash(a); let chain = chainOf(a.chain).name;
      if (!(await rpc(chain, "eth_getTransactionByHash", [hash]))) for (const c of ["ethereum", "base", "arbitrum", "optimism", "polygon", "bsc"]) if (c !== chain && (await rpc(c, "eth_getTransactionByHash", [hash]).catch(() => null))) { chain = c; break; }
      const [t, r, head] = await Promise.all([rpc(chain, "eth_getTransactionByHash", [hash]), rpc(chain, "eth_getTransactionReceipt", [hash]), rpc(chain, "eth_blockNumber", [])]);
      if (!t || !r) throw new NoData(`Not verified: no mined transaction ${hash} exists on Ethereum, Base, Arbitrum, Optimism, Polygon or BSC`);
      const block = await rpc(chain, "eth_getBlockByNumber", [r.blockNumber, false]).catch(() => null); const time = block ? new Date(Number(block.timestamp) * 1000).toISOString() : null;
      const fee = Number(BigInt(r.gasUsed) * BigInt(r.effectiveGasPrice ?? t.gasPrice)) / 1e18; const plain = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 18, useGrouping: false }); const ok = r.status !== "0x0"; const moves: { token: string; from: string; to: string; amount: number }[] = [];
      if (BigInt(t.value) > 0n && t.to) moves.push({ token: CHAINS[chain].coin, from: t.from, to: t.to, amount: Number(BigInt(t.value)) / 1e18 });
      const list = await tokenList(); const id = CHAINS[chain].id;
      for (const l of r.logs.filter((x: any) => x.topics[0] === "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef" && x.topics.length === 3).slice(0, 12)) {
        const known = list.find((x) => x.chainId === id && x.address.toLowerCase() === l.address.toLowerCase());
        const dec = known?.decimals ?? Number(await rpc(chain, "eth_call", [{ to: l.address, data: "0x313ce567" }, "latest"]).catch(() => "0x12"));
        moves.push({ token: known?.symbol ?? l.address, from: `0x${l.topics[1].slice(26)}`, to: `0x${l.topics[2].slice(26)}`, amount: Number(BigInt(l.data)) / 10 ** dec }); }
      const to = a.recipient?.toLowerCase(), amt = Number(String(a.amount ?? "").match(/\d+(\.\d+)?/)?.[0]) || null;
      const match = moves.filter((m) => (!to || m.to.toLowerCase() === to) && (!amt || Math.abs(m.amount - amt) <= amt * 1e-6));
      const verified = ok && match.length > 0; const confirmations = Number(BigInt(head) - BigInt(r.blockNumber)) + 1;
      const what = (match.length ? match : moves).slice(0, 3).map((m) => `${plain(m.amount)} ${m.token} from ${m.from} to ${m.to}`).join("; ") || "no coin or token transfer (a contract call only)";
      return { answer: `${verified ? "Verified" : "Not verified"}: transaction ${hash} ${ok ? "succeeded" : "failed"} on ${chain} in block ${Number(r.blockNumber)}${time ? ` at ${time}` : ""}, sent by ${t.from} to ${t.to ?? "a new contract"}. ${!ok ? "No value moved because it failed." : `It moved ${what}.`} Fee ${plain(round(fee, 8))} ${CHAINS[chain].coin}; ${confirmations} confirmations.`, verified, success: ok, confirmations, transfers: moves, chain, block: Number(r.blockNumber), timestamp: time, from: t.from, to: t.to, fee_native: fee }; } },

  { slug: "contract-check", intents: ["SMART_CONTRACT_AUDIT_GENERAL"], title: "Contract Surface Check", about: "Automated first look at a deployed contract: verified source on Sourcify, upgradeable proxy, self-destruct and delegatecall. Not a full audit.",
    params: [{ name: "address", desc: "Contract address", required: true }, { name: "chain", desc: "Chain name, default ethereum" }], label: "risk_level", sample: { address: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48" }, source: "public RPC, sourcify.dev",
    async run(a) { const address = Object.values(a).join(" ").match(/0x[0-9a-fA-F]{40}/)?.[0]; if (!address) throw new NoData("a contract address is required; source text is not reviewed"); const chain = chainOf(a.chain).name;
      const code: string = await rpc(chain, "eth_getCode", [address, "latest"]); if (code === "0x") throw new NoData(`${address} holds no code on ${chain}`);
      const [src, impl] = await Promise.all([http(`https://sourcify.dev/server/v2/contract/${CHAINS[chain].id}/${address}`, { ttl: 86_400_000 }).catch(() => null), rpc(chain, "eth_getStorageAt", [address, "0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc", "latest"]).then(async (x: string) => (/^0x0+$/.test(x) ? rpc(chain, "eth_getStorageAt", [address, "0x7050c9e0f4ca769c69bd3a8ef740bc37934f8e2c036e5a723fd8ee048ed3f8c3", "latest"]) : x))]);
      const bytes = Buffer.from(code.slice(2), "hex"); let destroy = false, delegate = false;
      for (let i = 0; i < bytes.length; i++) { const op = bytes[i]; if (op === 0xff) destroy = true; if (op === 0xf4) delegate = true; if (op >= 0x60 && op <= 0x7f) i += op - 0x5f; }
      const verified = Boolean(src?.match), proxy = !/^0x0+$/.test(impl); const findings = [verified ? "source is verified on Sourcify" : "no verified source on Sourcify", proxy && `upgradeable proxy, implementation 0x${impl.slice(-40)}`, destroy && "bytecode contains SELFDESTRUCT (may be metadata bytes)", delegate && "uses DELEGATECALL"].filter(Boolean) as string[];
      const level = !verified ? "high" : proxy || destroy ? "medium" : "low";
      return { answer: `Automated surface check of ${address} on ${chain}: ${level} attention needed. ${findings.join("; ")}. This is not a full security audit.`, address, chain, risk_level: level, verified_source: verified, upgradeable: proxy, findings, code_bytes: bytes.length }; } },

  { slug: "encyclopedia", intents: ["QUESTION_ANSWERING_GENERAL"], title: "Encyclopedia Answer", about: "Answers a factual question with the opening of the most relevant English Wikipedia article (CC BY-SA 4.0), with its link.",
    params: [{ name: "question", desc: "The question", required: true }], label: "title", sample: { question: "What is demurrage?" }, source: "en.wikipedia.org (CC BY-SA 4.0)",
    async run(a) { const q = need(a, "question").slice(0, 200);
      const topic = q.replace(/^(what|who|where|when|why|how)\s+(is|are|was|were|does|do|did)\s+(a|an|the)?\s*/i, "").replace(/\?+$/, "");
      const hit = (await http(`https://en.wikipedia.org/w/rest.php/v1/search/page?q=${encodeURIComponent(topic)}&limit=1`, { ttl: 86_400_000 })).pages?.[0]; if (!hit) throw new NoData(`no article found for ${q}`);
      const s = await http(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(hit.key)}`, { ttl: 86_400_000 });
      return { answer: s.extract, title: s.title, url: s.content_urls?.desktop?.page, sources: [s.content_urls?.desktop?.page] }; } },

  { slug: "biomed-research", intents: ["RESEARCH_QUERY_GENERAL"], title: "Research Question Answer", about: "Answers a research question with identifiers: a clinical trial record by NCT number from ClinicalTrials.gov, the journal and year of a named paper, or the most relevant literature with its leading abstract from Europe PMC.",
    params: [{ name: "question", desc: "The research question", required: true }], label: "source_count", sample: { question: "Does vitamin D supplementation reduce fracture risk?" }, source: "clinicaltrials.gov, ebi.ac.uk Europe PMC",
    async run(a) { const q = need(a, "question").slice(0, 400);
      const nct = q.match(/NCT\d{8}/i)?.[0]?.toUpperCase();
      if (nct) { const p = (await http(`https://clinicaltrials.gov/api/v2/studies/${nct}`, { ttl: 3_600_000 })).protocolSection;
        const st = p.statusModule, d = p.designModule ?? {}, lead = p.sponsorCollaboratorsModule?.leadSponsor?.name, url = `https://clinicaltrials.gov/study/${nct}`;
        const phase = (d.phases ?? []).join("/").replace(/PHASE/g, "Phase ") || "not applicable"; const cond = (p.conditionsModule?.conditions ?? []).slice(0, 5).join(", ");
        return { answer: `${nct}, "${p.identificationModule.briefTitle}": status ${st.overallStatus.replace(/_/g, " ").toLowerCase()}, ${phase}, ${(d.studyType ?? "").toLowerCase()} study, enrollment ${d.enrollmentInfo?.count ?? "not stated"} (${(d.enrollmentInfo?.type ?? "").toLowerCase()}), conditions ${cond}, lead sponsor ${lead}, last updated ${st.lastUpdatePostDateStruct?.date}. ${url}`, source_count: 1, sources: [url], brief: `${nct}: ${st.overallStatus}, ${phase}, ${lead}` }; }
      const named = q.match(/["“]([^"”]{20,})["”]/)?.[1];
      const find = async (query: string) => (await http(`https://www.ebi.ac.uk/europepmc/webservices/rest/search?format=json&resultType=core&pageSize=5&query=${encodeURIComponent(query)}`, { ttl: 3_600_000 }));
      if (named) { const w = (await find(`TITLE:"${named}"`)).resultList?.result?.[0];
        if (w) { const journal = w.journalInfo?.journal?.title; const line = `"${w.title}" appeared in ${journal} and was first published in ${(w.firstPublicationDate ?? w.pubYear).slice(0, 4)}${w.doi ? `. DOI ${w.doi}` : ""}${w.pmid ? `, PMID ${w.pmid}` : ""}.`; return { answer: line, source_count: 1, sources: [line], brief: line }; } }
      const terms = [...words(q)].filter((w) => !["does", "how", "why", "are", "can", "with", "from", "that", "say", "which", "their", "your", "answer", "support", "identifiers", "doi", "pmid", "verify", "differ", "did", "and", "observational", "randomised", "randomized", "evidence", "agree", "disagree", "study", "studies", "design", "designs", "findings", "plus", "say", "give", "research"].includes(w)).slice(0, 8);
      let j = await find(`${terms.map((t) => `(TITLE:${t} OR ABSTRACT:${t})`).join(" AND ")} AND HAS_ABSTRACT:y`);
      if (!j.resultList?.result?.length) j = await find(`${terms.join(" ")} AND HAS_ABSTRACT:y`);
      const r: any[] = j.resultList?.result ?? []; if (!r.length || overlap(terms.join(" "), `${r[0].title} ${r[0].abstractText}`) < 0.4) throw new NoData("no literature or trial record answers that question");
      const sources = r.map((x) => `${clip(x.title)} (${x.pubYear}${x.doi ? `, doi ${x.doi}` : ""}${x.pmid ? `, PMID ${x.pmid}` : ""})`);
      return { answer: `${j.hitCount} papers match. Most relevant: ${sources[0]}. Its abstract: ${clip(r[0].abstractText, 800)}`, source_count: r.length, sources, brief: sources.slice(0, 3).join(" | ") }; } },

  { slug: "company-profile", intents: ["B2B_IDENTITY_ENRICHMENT_GENERAL"], title: "Company Profile", about: "Website, industry, headquarters and employee count of a company, from Wikidata (CC0).",
    params: [{ name: "company", desc: "Company name or web domain", required: true }], label: "employee_count", sample: { company: "Maersk" }, source: "wikidata.org (CC0)",
    async run(a) { const q = need(a, "company").trim(); const name = /^[\w-]+(\.[\w-]+)+$/.test(q) ? q.replace(/^www\./, "").split(".")[0] : q;
      const found: any[] = (await http(`https://www.wikidata.org/w/api.php?action=wbsearchentities&language=en&format=json&limit=6&search=${encodeURIComponent(name)}`, { ttl: 86_400_000 })).search ?? [];
      if (!found.length) throw new NoData(`no record of ${q}`);
      const ents = (await http(`https://www.wikidata.org/w/api.php?action=wbgetentities&format=json&languages=en&props=claims|labels|descriptions&ids=${found.map((x) => x.id).join("|")}`, { ttl: 86_400_000 })).entities;
      const e: any = found.map((x) => ents[x.id]).find((x) => x?.claims?.P452 || x?.claims?.P1128 || x?.claims?.P159); if (!e) throw new NoData(`no company record for ${q}`);
      const ids = (p: string) => (e.claims[p] ?? []).map((c: any) => c.mainsnak.datavalue?.value?.id).filter(Boolean).slice(0, 3) as string[];
      const want = [...ids("P452"), ...ids("P159"), ...ids("P17")];
      const labels = want.length ? (await http(`https://www.wikidata.org/w/api.php?action=wbgetentities&format=json&languages=en&props=labels&ids=${want.join("|")}`, { ttl: 86_400_000 })).entities : {};
      const say = (p: string) => ids(p).map((i) => labels[i]?.labels?.en?.value).filter(Boolean).join(", ") || null;
      const staff = [...(e.claims.P1128 ?? [])].sort((x: any, y: any) => String(y.qualifiers?.P585?.[0]?.datavalue?.value?.time ?? "").localeCompare(String(x.qualifiers?.P585?.[0]?.datavalue?.value?.time ?? "")))[0];
      const count = staff ? Number(staff.mainsnak.datavalue.value.amount) : null; const site = e.claims.P856?.[0]?.mainsnak.datavalue.value ?? null;
      const company = e.labels?.en?.value ?? name, industry = say("P452"), hq = [say("P159"), say("P17")].filter(Boolean).join(", ") || null;
      return { answer: `${company}: ${e.descriptions?.en?.value ?? "company"}${industry ? `; industry ${industry}` : ""}${hq ? `; headquartered in ${hq}` : ""}${count ? `; about ${count.toLocaleString("en-US")} employees` : ""}${site ? `; website ${site}` : ""}.`, company, domain: site ? domainOf(site) : null, employee_count: count, industry, headquarters: hq }; } },

  { slug: "chain-presence", intents: ["CROSS_CHAIN_STATE_VERIFY_GENERAL"], title: "Cross-Chain State", about: "The state of an address (balance, transaction count, contract or wallet) or the location of a transaction across several chains.",
    params: [{ name: "reference", desc: "Address or transaction hash", required: true }, { name: "chains", desc: "Chains to check, comma separated" }], label: "status", sample: { reference: "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045", chains: "ethereum, base" }, source: "public RPC",
    async run(a) { const ref = need(a, "reference").match(/0x[0-9a-fA-F]{64}|0x[0-9a-fA-F]{40}/)?.[0]; if (!ref) throw new NoData("give an address or a transaction hash");
      const asked = (a.chains ?? "").split(/[,/]|\band\b|\bto\b/i).map((c) => c.trim()).filter(Boolean);
      const chains = (asked.length ? asked.map((c) => chainOf(c).name) : ["ethereum", "base", "arbitrum", "optimism", "polygon"]).slice(0, 6);
      const rows = await Promise.all(chains.map(async (chain) => {
        if (isAddress(ref)) { const [bal, nonce, code] = await Promise.all([rpc(chain, "eth_getBalance", [ref, "latest"]), rpc(chain, "eth_getTransactionCount", [ref, "latest"]), rpc(chain, "eth_getCode", [ref, "latest"])]);
          return { chain, present: BigInt(bal) > 0n || Number(nonce) > 0 || code !== "0x", text: `${chain}: ${round(Number(BigInt(bal)) / 1e18, 6)} ${CHAINS[chain].coin}, ${Number(nonce)} transactions, ${code === "0x" || code.startsWith("0xef0100") ? "wallet" : "contract"}` }; }
        const r = await rpc(chain, "eth_getTransactionReceipt", [ref]);
        return { chain, present: Boolean(r), text: `${chain}: ${r ? (r.status === "0x0" ? "failed" : "succeeded") + ` in block ${Number(r.blockNumber)}` : "not found"}` }; }));
      const on = rows.filter((r) => r.present).map((r) => r.chain); const summary = rows.map((r) => r.text).join("; ");
      return { answer: `${ref} is ${on.length ? `present on ${on.join(", ")}` : "not found on any checked chain"}. ${summary}.`, address: ref, status: on.length ? "present" : "absent", chains: on, consistent: on.length === chains.length || (!isAddress(ref) && on.length === 1), summary }; } },

  { slug: "domain-age", intents: ["FRAUD_RISK_GENERAL"], title: "Domain Fraud Signals", about: "Fraud signals for a website or email address: how long the domain has been registered, whether it can receive mail, and disposable providers.",
    params: [{ name: "target", desc: "Domain, URL or email address", required: true }], label: "risk_score", sample: { target: "github.com" }, source: "rdap.org, dns.google",
    async run(a) { const t = need(a, "target").match(/[a-z0-9.-]+\.[a-z]{2,}/i)?.[0]?.toLowerCase(); if (!t) throw new NoData("give a domain, URL or email address");
      const domain = t.split(".").slice(/\.(co|com|org|net|ac)\.[a-z]{2}$/.test(t) ? -3 : -2).join(".");
      const [rdap, mx] = await Promise.all([http(`https://rdap.org/domain/${domain}`, { ttl: 86_400_000 }).catch((e) => { if (e instanceof NoData) return null; throw e; }), dns(domain, "MX").catch(() => [])]);
      const created = rdap?.events?.find((e: any) => e.eventAction === "registration")?.eventDate ?? null; const days = created ? Math.floor((Date.now() - Date.parse(created)) / 86_400_000) : null;
      const signals: string[] = []; let score = 0.1;
      if (/^(mailinator|guerrillamail|10minutemail|tempmail|temp-mail|yopmail|trashmail|sharklasers)\./.test(domain)) { signals.push("disposable email provider"); score += 0.6; }
      if (days != null && days < 90) { signals.push(`registered only ${days} days ago`); score += 0.5; } else if (days != null && days < 365) { signals.push(`registered ${days} days ago, under a year`); score += 0.25; } else if (days != null) signals.push(`registered ${created!.slice(0, 10)}, ${Math.floor(days / 365)} years ago`); else signals.push("no registration date published");
      if (!mx.length) { signals.push("no mail server"); score += 0.15; }
      score = round(Math.min(score, 1), 2); const level = score >= 0.6 ? "high" : score >= 0.3 ? "medium" : "low";
      return { answer: `Fraud risk for ${domain} is ${level}: ${signals.join("; ")}. These are domain signals only, not proof of fraud.`, domain, risk_level: level, risk_score: score, signals, registered_on: created, age_days: days }; } },
];
