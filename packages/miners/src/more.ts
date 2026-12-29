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

export const MORE: Cap[] = [
  { slug: "match-score", intents: ["SPORTS_SCORE_GENERAL"], title: "Fixture Score", about: "Latest score of a fixture between two teams, with date and match status, from TheSportsDB.",
    params: [{ name: "game", desc: "The two teams, e.g. Arsenal vs Chelsea", required: true }], label: "status", sample: { game: "Arsenal vs Chelsea" }, source: "thesportsdb.com",
    async run(a) { const teams = need(a, "game").split(/\s+(?:vs?\.?|versus|against|-|@)\s+/i).map((t) => t.replace(/\b(game|match|score|final|latest)\b/gi, "").trim()).filter(Boolean);
      if (teams.length < 2) throw new NoData("name both teams, for example Arsenal vs Chelsea");
      const find = async (x: string, y: string) => ((await http(`https://www.thesportsdb.com/api/v1/json/123/searchevents.php?e=${encodeURIComponent(`${x}_vs_${y}`.replace(/\s+/g, "_"))}`, { ttl: 300_000 })).event ?? []) as any[];
      const all = [...(await find(teams[0], teams[1])), ...(await find(teams[1], teams[0]))].sort((p, q) => String(q.dateEvent).localeCompare(String(p.dateEvent)));
      const e = all.find((x) => x.intHomeScore != null) ?? all[0]; if (!e) throw new NoData(`no fixture found for ${a.game}`);
      const played = e.intHomeScore != null;
      return { answer: played ? `${e.strHomeTeam} ${e.intHomeScore}-${e.intAwayScore} ${e.strAwayTeam}, played ${e.dateEvent} (${e.strLeague}).` : `${e.strHomeTeam} v ${e.strAwayTeam} is scheduled for ${e.dateEvent} (${e.strLeague}); no score yet.`, home_team: e.strHomeTeam, away_team: e.strAwayTeam, home_score: played ? Number(e.intHomeScore) : null, away_score: played ? Number(e.intAwayScore) : null, status: played ? "finished" : "scheduled", date: e.dateEvent }; } },

  { slug: "filing-monitor", intents: ["REGULATORY_FILING_MONITOR_GENERAL"], title: "US Federal Register Monitor", about: "Rules, proposed rules and notices naming a company, product or concern in the US Federal Register over a period.",
    params: [{ name: "entity", desc: "Company, product or concern", required: true }, { name: "period", desc: "How far back, e.g. last 12 months" }], label: "filing_count", sample: { entity: "Boeing", period: "last 3 months" }, source: "federalregister.gov",
    async run(a) { const entity = need(a, "entity"); const m = (a.period ?? "last 12 months").match(/(\d+)?\s*(day|week|month|year)/i);
      const days = (Number(m?.[1]) || 1) * ({ day: 1, week: 7, month: 30.4, year: 365 } as Record<string, number>)[(m?.[2] ?? "year").toLowerCase()];
      const since = new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);
      const j = await http(`https://www.federalregister.gov/api/v1/documents.json?per_page=8&order=newest&conditions%5Bterm%5D=${encodeURIComponent(`"${entity}"`)}&conditions%5Bpublication_date%5D%5Bgte%5D=${since}`, { ttl: 900_000 });
      const docs: any[] = j.results ?? []; const filings = docs.map((d) => `${d.publication_date} ${d.type}: ${d.title}`);
      return { answer: j.count ? `${j.count} Federal Register documents mention ${entity} since ${since}. Most recent: ${filings.slice(0, 3).join("; ")}.` : `No Federal Register document mentions ${entity} since ${since}.`, entity, filing_count: j.count ?? 0, filings, urls: docs.map((d) => d.html_url), period_start: since }; } },

  { slug: "power-price", intents: ["GRID_POWER_PRICE_GENERAL"], title: "Day-Ahead Power Price (Europe)", about: "Wholesale electricity price for Finland, Estonia, Latvia, Lithuania (day-ahead, Elering) and Great Britain (market index, Elexon), in US dollars per MWh.",
    params: [{ name: "node_or_zone", desc: "Bidding zone: FI, EE, LV, LT or GB", required: true }, { name: "interval_start", desc: "Start of the interval, ISO 8601; default now" }], label: "lmp_usd_per_mwh", sample: { node_or_zone: "FI" }, source: "dashboard.elering.ee, data.elexon.co.uk, api.frankfurter.app",
    async run(a) { const raw = need(a, "node_or_zone").toUpperCase(); const NAMES: Record<string, string> = { FINLAND: "FI", ESTONIA: "EE", LATVIA: "LV", LITHUANIA: "LT", "GREAT BRITAIN": "GB", UK: "GB", "UNITED KINGDOM": "GB" };
      const zone = NAMES[raw] ?? raw.match(/\b(FI|EE|LV|LT|GB)\b/)?.[1]; if (!zone) throw new NoData(`zone ${a.node_or_zone} is not covered; this provider has FI, EE, LV, LT and GB`);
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

  { slug: "ip-reputation", intents: ["THREAT_IP_REPUTATION_GENERAL"], title: "IP Reputation", about: "Whether an IP address is on the Spamhaus DROP list or is a Tor exit, with exposed services and known vulnerabilities seen by Shodan InternetDB.",
    params: [{ name: "ip", desc: "IPv4 address or host name", required: true }], label: "malicious", sample: { ip: "1.1.1.1" }, source: "spamhaus.org DROP, torproject.org, internetdb.shodan.io",
    async run(a) { const ip = await ipOf(need(a, "ip"));
      const [drop, tor, shodan] = await Promise.all([http("https://www.spamhaus.org/drop/drop_v4.json", { as: "text", ttl: 21_600_000 }), http("https://check.torproject.org/torbulkexitlist", { as: "text", ttl: 3_600_000 }), http(`https://internetdb.shodan.io/${ip}`, { ttl: 3_600_000 }).catch(() => ({}))]);
      const listed = String(drop).split("\n").flatMap((l) => { try { const c = JSON.parse(l).cidr; return c ? [c] : []; } catch { return []; } }).find((c) => inCidr(ip, c));
      const exit = String(tor).split("\n").includes(ip); const signals = [listed && `listed in Spamhaus DROP (${listed}), a hijacked or criminal netblock`, exit && "is a Tor exit node", shodan.vulns?.length && `${shodan.vulns.length} known vulnerabilities on exposed services`, shodan.tags?.length && `tags: ${shodan.tags.join(", ")}`].filter(Boolean) as string[];
      const level = listed ? "high" : exit ? "medium" : "low";
      return { answer: `${ip} has ${level} reputation risk: ${signals.join("; ") || "not on the Spamhaus DROP list and not a Tor exit"}.`, ip, malicious: Boolean(listed), risk_level: level, tor_exit: exit, signals }; } },

  { slug: "file-hash", intents: ["MALWARE_DETECTION_HASH"], title: "Malware Hash Lookup", about: "Whether a file hash is known malware, from the Team Cymru Malware Hash Registry and CIRCL hashlookup.",
    params: [{ name: "indicator", desc: "MD5, SHA-1 or SHA-256 file hash", required: true }], label: "malicious", sample: { indicator: "44d88612fea8a8f36de82e1278abb02f" }, source: "hash.cymru.com, hashlookup.circl.lu",
    async run(a) { const h = need(a, "indicator").match(/\b([a-fA-F0-9]{64}|[a-fA-F0-9]{40}|[a-fA-F0-9]{32})\b/)?.[1]?.toLowerCase(); if (!h) throw new NoData("give an MD5, SHA-1 or SHA-256 hash; this provider does not judge domains or addresses");
      const kind = h.length === 32 ? "md5" : h.length === 40 ? "sha1" : "sha256";
      const [cymru, circl] = await Promise.all([dns(`${h.length === 64 ? `${h.slice(0, 32)}.${h.slice(32)}` : h}.hash.cymru.com`, "TXT").catch(() => []), http(`https://hashlookup.circl.lu/lookup/${kind}/${h}`, { ttl: 3_600_000 }).catch((e) => { if (e instanceof NoData) return null; throw e; })]);
      const rate = Number(cymru[0]?.split(" ")[1]) || 0; const malicious = rate > 0 || Boolean(circl?.KnownMalicious);
      const why = [rate && `detected by ${rate}% of engines in the Team Cymru registry`, circl?.KnownMalicious && `marked malicious by ${circl.KnownMalicious}`, circl?.FileName && `known file name ${circl.FileName}`].filter(Boolean).join("; ");
      return { answer: malicious ? `Yes, ${h} is known malware: ${why}.` : circl ? `No malware verdict for ${h}; it is a known file (${circl.FileName ?? "unnamed"}).` : `Neither registry knows ${h}. That is not proof the file is safe.`, malicious, known: Boolean(circl || rate), detail: why || null, indicator: h }; } },

  { slug: "port-exposure", intents: ["PORT_SCAN_AUDIT_GENERAL"], title: "Exposed Port Audit", about: "Open ports, software and known vulnerabilities on a public host, from Shodan InternetDB. Passive: nothing is scanned.",
    params: [{ name: "target", desc: "Host name or IPv4 address", required: true }], label: "open_port_count", sample: { target: "scanme.nmap.org" }, source: "internetdb.shodan.io",
    async run(a) { const ip = await ipOf(need(a, "target")); const s = await http(`https://internetdb.shodan.io/${ip}`, { ttl: 3_600_000 });
      return { answer: `${a.target} (${ip}) has ${s.ports.length} open ports on record: ${s.ports.join(", ") || "none"}${s.vulns.length ? `; ${s.vulns.length} known vulnerabilities, including ${s.vulns.slice(0, 3).join(", ")}` : "; no known vulnerabilities listed"}. Passive record, not a fresh scan.`, target: a.target, ip, open_ports: s.ports, open_port_count: s.ports.length, software: s.cpes, vulnerabilities: s.vulns.slice(0, 20) }; } },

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

  { slug: "market-outcome", intents: ["EVENT_OUTCOME_RESOLUTION_GENERAL"], title: "Prediction Market Resolution", about: "How an event question resolved, or where it stands, according to the matching Polymarket market.",
    params: [{ name: "event", desc: "The event or question to resolve", required: true }], label: "outcome", sample: { event: "bitcoin above 100000" }, source: "gamma-api.polymarket.com",
    async run(a) { const q = need(a, "event");
      const j = await http(`https://gamma-api.polymarket.com/public-search?q=${encodeURIComponent(q.slice(0, 120))}&limit_per_type=10`, { ttl: 300_000 });
      const best = ((j.events ?? []) as any[]).flatMap((e) => e.markets ?? []).map((m) => ({ m, s: overlap(q, m.question ?? "") })).sort((x, y) => y.s - x.s || Number(y.m.closed) - Number(x.m.closed))[0];
      if (!best || best.s < 0.5) throw new NoData(`no market matches "${q}", so this provider cannot resolve it`);
      const m = best.m; const names: string[] = JSON.parse(m.outcomes ?? "[]"), prices = (JSON.parse(m.outcomePrices ?? "[]") as string[]).map(Number);
      const top = prices.indexOf(Math.max(...prices)); const resolved = Boolean(m.closed) && prices[top] >= 0.99;
      return { answer: resolved ? `"${m.question}" resolved ${names[top]}.` : `"${m.question}" is not resolved; the market currently puts ${names[top]} at ${Math.round(prices[top] * 100)}%.`, event: m.question, outcome: resolved ? names[top] : "unresolved", resolved_yes: resolved ? names[top] === "Yes" : null, winner: resolved ? names[top] : null, resolved_at: resolved ? (m.closedTime ?? m.endDate ?? null) : null, sources: [`https://polymarket.com/market/${m.slug}`] }; } },

  { slug: "delay-risk", intents: ["SHIPMENT_DELAY_RISK_GENERAL"], title: "Shipment Delay Risk", about: "Delay risk for a route such as Shanghai to Rotterdam, from the three day weather forecast at both ends and port traffic pressure.",
    params: [{ name: "shipment", desc: "Route, e.g. Shanghai to Rotterdam", required: true }], label: "delay_probability", sample: { shipment: "Shanghai to Rotterdam" }, source: "api.open-meteo.com, IMF PortWatch, Fintraffic",
    async run(a) { const m = need(a, "shipment").match(/(?:from\s+)?([A-Za-z .'-]+?)\s*(?:\bto\b|->|→)\s*([A-Za-z .'-]+)/i);
      if (!m) throw new NoData("give a route such as Shanghai to Rotterdam; this provider has no tracking number lookup");
      const factors: string[] = []; let p = 0.1;
      for (const place of [m[1].trim(), m[2].trim()]) {
        const g = await geocode(place);
        const w = (await http(`https://api.open-meteo.com/v1/forecast?latitude=${g.lat}&longitude=${g.lon}&daily=wind_gusts_10m_max,precipitation_sum&forecast_days=3`, { ttl: 1_800_000 })).daily;
        const gust = Math.max(...w.wind_gusts_10m_max), rain = Math.max(...w.precipitation_sum);
        if (gust >= 75 || rain >= 40) { p += 0.3; factors.push(`severe weather at ${g.name}: gusts ${gust} km/h, ${rain} mm rain in a day`); } else if (gust >= 55 || rain >= 20) { p += 0.15; factors.push(`rough weather at ${g.name}: gusts ${gust} km/h`); } else factors.push(`calm weather at ${g.name}`);
        const port: any = await portAnswer(place).catch(() => null);
        if (port && port.found !== false) { const level = port.congestion_level; if (level === "severe" || level === "high") p += level === "severe" ? 0.25 : 0.15; factors.push(`port traffic at ${place} is ${level}`); }
      }
      p = round(Math.min(p, 0.95), 2); const level = p >= 0.55 ? "high" : p >= 0.3 ? "medium" : "low"; const summary = factors.join("; ");
      return { answer: `Delay risk for ${m[1].trim()} to ${m[2].trim()} is ${level} (${Math.round(p * 100)}% heuristic estimate): ${summary}.`, risk_level: level, delay_probability: p, factors, summary }; } },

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

  { slug: "transfer-proof", intents: ["CRYPTO_TRANSFER_VERIFY_GENERAL"], title: "Transfer Verification", about: "Whether a transaction really moved the stated token amount to the stated recipient, from the receipt logs, with confirmations.",
    params: [{ name: "tx_hash", desc: "Transaction hash", required: true }, { name: "chain", desc: "Chain name, default ethereum" }, { name: "recipient", desc: "Expected recipient address" }, { name: "amount", desc: "Expected amount in token units" }], label: "verified", sample: { tx_hash: "0x5c504ed432cb51138bcf09aa5e8a410dd4a1e204ef84bfed1be16dfba1b22060" }, source: "public RPC",
    async run(a) { const hash = txHash(a), chain = chainOf(a.chain).name;
      const [t, r, head] = await Promise.all([rpc(chain, "eth_getTransactionByHash", [hash]), rpc(chain, "eth_getTransactionReceipt", [hash]), rpc(chain, "eth_blockNumber", [])]);
      if (!t || !r) throw new NoData(`no mined transaction ${hash} on ${chain}`); const ok = r.status !== "0x0"; const moves: { token: string; from: string; to: string; amount: number }[] = [];
      if (BigInt(t.value) > 0n && t.to) moves.push({ token: CHAINS[chain].coin, from: t.from, to: t.to, amount: Number(BigInt(t.value)) / 1e18 });
      const list = await tokenList(); const id = CHAINS[chain].id;
      for (const l of r.logs.filter((x: any) => x.topics[0] === "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef" && x.topics.length === 3).slice(0, 12)) {
        const known = list.find((x) => x.chainId === id && x.address.toLowerCase() === l.address.toLowerCase());
        const dec = known?.decimals ?? Number(await rpc(chain, "eth_call", [{ to: l.address, data: "0x313ce567" }, "latest"]).catch(() => "0x12"));
        moves.push({ token: known?.symbol ?? l.address, from: `0x${l.topics[1].slice(26)}`, to: `0x${l.topics[2].slice(26)}`, amount: Number(BigInt(l.data)) / 10 ** dec }); }
      const to = a.recipient?.toLowerCase(), amt = Number(String(a.amount ?? "").match(/\d+(\.\d+)?/)?.[0]) || null;
      const match = moves.filter((m) => (!to || m.to.toLowerCase() === to) && (!amt || Math.abs(m.amount - amt) <= amt * 1e-6));
      const verified = ok && match.length > 0; const confirmations = Number(BigInt(head) - BigInt(r.blockNumber)) + 1;
      const what = (match.length ? match : moves).slice(0, 3).map((m) => `${m.amount} ${m.token} from ${m.from} to ${m.to}`).join("; ") || "no token or coin movement";
      return { answer: `${verified ? "Verified" : "Not verified"}: ${!ok ? "the transaction failed on chain" : what}. ${confirmations} confirmations on ${chain}.`, verified, success: ok, confirmations, transfers: moves, chain }; } },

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

  { slug: "biomed-research", intents: ["RESEARCH_QUERY_GENERAL"], title: "Life Science Literature Answer", about: "The most relevant life science papers on a research question, with the leading abstract, from Europe PMC.",
    params: [{ name: "question", desc: "The research question", required: true }], label: "source_count", sample: { question: "Does vitamin D supplementation reduce fracture risk?" }, source: "ebi.ac.uk Europe PMC",
    async run(a) { const q = need(a, "question").slice(0, 200); const terms = [...words(q)].filter((w) => !["does", "how", "why", "are", "can", "with", "from"].includes(w)).join(" AND ");
      const j = await http(`https://www.ebi.ac.uk/europepmc/webservices/rest/search?format=json&resultType=core&pageSize=5&query=${encodeURIComponent(`${terms.split(" AND ").map((t) => `(TITLE:${t} OR ABSTRACT:${t})`).join(" AND ")} AND HAS_ABSTRACT:y`)}`, { ttl: 3_600_000 });
      const r: any[] = j.resultList?.result ?? []; if (!r.length) throw new NoData("no life science literature matches that question");
      const sources = r.map((x) => `${x.title} (${x.pubYear}${x.doi ? `, doi ${x.doi}` : ""})`);
      return { answer: `${j.hitCount} papers match. Most relevant: ${clip(sources[0])} Its abstract: ${clip(r[0].abstractText?.replace(/<[^>]+>/g, ""), 700)}`, source_count: r.length, sources, brief: sources.slice(0, 3).join(" | ") }; } },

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
