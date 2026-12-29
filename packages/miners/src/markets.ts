// Prices, rates, macro and company data.
import { http, need, now, round, usdPrice, chainOf, rpc, NoData, type Cap } from "./kit.ts";

const perUsd = async (cur: string) => {
  const c = (cur.toUpperCase().match(/[A-Z]{3}/g) ?? []).filter((x) => x !== "USD")[0] ?? cur.toUpperCase().slice(0, 3);
  if (c === "USD") return { c, rate: 1, date: now().slice(0, 10) };
  const j = await http(`https://api.frankfurter.app/latest?from=USD&to=${c}`, { ttl: 600_000 });
  if (!j.rates?.[c]) throw new NoData(`no reference rate for ${c}`);
  return { c, rate: j.rates[c] as number, date: j.date as string };
};
const COUNTRY: Record<string, string> = { "united states": "USA", usa: "USA", us: "USA", america: "USA", "united kingdom": "GBR", uk: "GBR", britain: "GBR", germany: "DEU", france: "FRA", italy: "ITA", spain: "ESP", japan: "JPN", china: "CHN", india: "IND", brazil: "BRA", canada: "CAN", australia: "AUS", nigeria: "NGA", "south africa": "ZAF", sweden: "SWE", norway: "NOR", finland: "FIN", denmark: "DNK", netherlands: "NLD", switzerland: "CHE", mexico: "MEX", turkey: "TUR", turkiye: "TUR", "south korea": "KOR", korea: "KOR", russia: "RUS", poland: "POL", ireland: "IRL", portugal: "PRT", greece: "GRC", austria: "AUT", belgium: "BEL", argentina: "ARG", chile: "CHL", colombia: "COL", egypt: "EGY", kenya: "KEN", ghana: "GHA", indonesia: "IDN", singapore: "SGP", "saudi arabia": "SAU", "new zealand": "NZL", israel: "ISR", vietnam: "VNM", thailand: "THA", malaysia: "MYS", philippines: "PHL", pakistan: "PAK", ukraine: "UKR" };

const INDICATORS: [RegExp, string, string][] = [
  [/unemploy|jobless/, "SL.UEM.TOTL.ZS", "unemployment rate (% of total labour force)"],
  [/per capita/, "NY.GDP.PCAP.KD.ZG", "real GDP per capita growth (annual %)"],
  [/gdp growth|growth of (real )?gdp|real gdp/, "NY.GDP.MKTP.KD.ZG", "real GDP growth (annual %)"],
  [/saving/, "NY.GDS.TOTL.ZS", "gross domestic savings (% of GDP)"],
  [/\btrade\b/, "NE.TRD.GNFS.ZS", "total trade (% of GDP)"],
  [/export/, "NE.EXP.GNFS.ZS", "exports of goods and services (% of GDP)"],
  [/import/, "NE.IMP.GNFS.ZS", "imports of goods and services (% of GDP)"],
  [/inflation|cpi|consumer price/, "FP.CPI.TOTL.ZG", "consumer price inflation (annual %)"],
  [/investment|capital formation/, "NE.GDI.TOTL.ZS", "gross capital formation (% of GDP)"],
];
export const MARKETS: Cap[] = [
  { slug: "crypto-spot", intents: ["CRYPTO_PRICE_USD"], title: "Crypto Spot Price", about: "Current US dollar spot price of a crypto asset from Coinbase, with Coinpaprika as fallback.",
    params: [{ name: "symbol", desc: "Asset symbol, e.g. BTC", required: true }], label: "price_usd", sample: { symbol: "BTC" }, source: "api.coinbase.com, api.coinpaprika.com",
    async run(a) { const s = need(a, "symbol").toUpperCase().replace(/[-/]?USD[CT]?$/, "").replace(/^\$/, ""); return { symbol: s, price_usd: await usdPrice(s), as_of: now() }; } },
  { slug: "fx-reference", intents: ["FX_NOW_EUR", "FX_NOW_CAD", "FX_NOW_SEK"], title: "ECB Reference FX", about: "How many units of a currency one US dollar buys, from the ECB daily reference rates.",
    params: [{ name: "currency", desc: "Currency code quoted per US dollar, e.g. EUR", required: true }], label: "rate", sample: { currency: "EUR" }, source: "api.frankfurter.app (ECB)",
    async run(a) { const r = await perUsd(need(a, "currency")); return { currency: r.c, rate: r.rate, reference_date: r.date }; } },
  { slug: "currency-convert", intents: ["CURRENCY_EXCHANGE_CONVERT"], title: "Currency Converter", about: "Converts an amount between two currencies at the ECB reference rate and shows the rate used.",
    params: [{ name: "from_currency", desc: "Currency code to convert from, e.g. USD", required: true }, { name: "to_currency", desc: "Currency code to convert into, e.g. EUR", required: true }, { name: "amount", desc: "Amount in the source currency", type: "number" }],
    label: "converted_amount", sample: { from_currency: "USD", to_currency: "EUR", amount: "100" }, source: "api.frankfurter.app (ECB)",
    async run(a) { const amount = Number((a.amount ?? "1").replace(/[, ]/g, "")) || 1; const f = await perUsd(need(a, "from_currency")), t = await perUsd(need(a, "to_currency"));
      return { from_currency: f.c, to_currency: t.c, amount, rate: round(t.rate / f.rate, 8), converted_amount: round((amount / f.rate) * t.rate, 4), reference_date: t.date }; } },
  { slug: "policy-rates", intents: ["LOAN_INTEREST_RATE_QUOTE_GENERAL"], title: "Published Interest Rates", about: "US overnight and policy reference rates as published by the New York Fed: SOFR, EFFR, OBFR, TGCR, BGCR.",
    params: [{ name: "rate", desc: "Which published rate, e.g. SOFR, EFFR, federal funds target", required: true }], label: "rate_pct", sample: { rate: "SOFR" }, source: "markets.newyorkfed.org",
    async run(a) { const q = need(a, "rate").toLowerCase(); const j = await http("https://markets.newyorkfed.org/api/rates/all/latest.json", { ttl: 3_600_000 });
      const want = q.includes("sofr") ? "SOFR" : q.includes("obfr") || q.includes("bank funding") ? "OBFR" : q.includes("tgcr") || q.includes("tri-party") ? "TGCR" : q.includes("bgcr") || q.includes("broad general") ? "BGCR" : q.includes("fed") || q.includes("effr") ? "EFFR" : null;
      if (!want) throw new NoData(`not a rate this provider publishes: ${a.rate}`);
      const r = j.refRates.find((x: any) => x.type === want);
      const target = want === "EFFR" && /target|upper|lower/.test(q);
      return { rate: want, rate_pct: target ? (q.includes("lower") ? r.targetRateFrom : r.targetRateTo) : r.percentRate, target_range: r.targetRateTo != null ? [r.targetRateFrom, r.targetRateTo] : undefined, effective_date: r.effectiveDate }; } },
  { slug: "unemployment", intents: ["MACRO_ECONOMIC_INDICATOR_GENERAL"], title: "World Bank Macro Indicators", about: "Unemployment, GDP growth, per capita growth, trade, savings, investment or inflation for a country and year, from World Bank indicators.",
    params: [{ name: "country", desc: "Country name or ISO code", required: true }, { name: "indicator", desc: "Indicator name, e.g. unemployment rate, real GDP growth, total trade, inflation" }, { name: "year", desc: "Year; latest when absent", type: "integer" }],
    label: "rate_pct", sample: { country: "Finland", indicator: "unemployment rate" }, source: "api.worldbank.org",
    async run(a) { const raw = need(a, "country"); let c = COUNTRY[raw.toLowerCase().replace(/^the /, "")] ?? (/^[A-Za-z]{2,3}$/.test(raw) ? raw.toUpperCase() : "");
      if (!c) { const all = await http("https://api.worldbank.org/v2/country?format=json&per_page=400", { ttl: 86_400_000 }); c = all[1].find((x: any) => x.name.toLowerCase().includes(raw.toLowerCase()))?.id; }
      if (!c) throw new NoData(`unknown country ${raw}`);
      const yr = Number(a.year) || 0;
      const asked = (a.indicator ?? "unemployment rate").toLowerCase(); const hit = INDICATORS.find(([re]) => re.test(asked));
      if (!hit) throw new NoData(`this provider does not publish the indicator ${a.indicator}`);
      const [, code, label] = hit;
      const j = await http(`https://api.worldbank.org/v2/country/${c}/indicator/${code}?format=json&per_page=80${yr ? `&date=${yr}` : ""}`, { ttl: 86_400_000 });
      const row = (j[1] ?? []).find((x: any) => x.value != null); if (!row) throw new NoData(`no figure for ${c}${yr ? ` in ${yr}` : ""}`);
      return { answer: `The ${label.replace(/ \(.*/, "")} in ${row.country.value} (${row.countryiso3code}) in ${row.date} was ${round(row.value, 3)}%: ${label}, World Bank indicator ${code}.`, indicator: code, country: row.countryiso3code, country_name: row.country.value, year: Number(row.date), rate_pct: row.value }; } },
  { slug: "asset-fundamentals", intents: ["FINANCIAL_DATA_GENERAL"], title: "Crypto Asset Market Data", about: "Market capitalisation, 24 hour volume and supply for a crypto asset.",
    params: [{ name: "asset", desc: "Asset symbol or name, e.g. BTC", required: true }], label: "market_cap_usd", sample: { asset: "BTC" }, source: "api.coinpaprika.com",
    async run(a) { const q = need(a, "asset").toLowerCase(); const list = await http("https://api.coinpaprika.com/v1/tickers", { ttl: 300_000 });
      const t = (list as any[]).filter((x) => x.symbol.toLowerCase() === q || x.name.toLowerCase() === q || q.split(/\W+/).includes(x.symbol.toLowerCase())).sort((x, y) => x.rank - y.rank)[0];
      if (!t) throw new NoData(`no market data for ${a.asset}; this provider covers crypto assets`);
      const u = t.quotes.USD; return { asset: t.symbol, market_cap_usd: u.market_cap, volume_24h_usd: u.volume_24h, metrics: `${t.name}, market rank ${t.rank}, price ${u.price} USD, 24h change ${u.percent_change_24h}%, total supply ${t.total_supply}, max supply ${t.max_supply}`, as_of: t.last_updated }; } },
  { slug: "defi-tvl", intents: ["TVL_LOOKUP_GENERAL"], title: "DeFi TVL", about: "The total value locked in US dollars for a DeFi protocol or a whole chain, in one sentence, now or on a past day, with the share on a named chain, from DefiLlama. Chain nicknames and renamed protocols such as MakerDAO are understood.",
    params: [{ name: "protocol", desc: "Protocol or chain name, e.g. aave or ethereum", required: true }, { name: "chain", desc: "Only this chain's share, e.g. Ethereum" }, { name: "date", desc: "Past day, YYYY-MM-DD; default now" }], label: "tvl_usd", sample: { protocol: "aave" }, source: "api.llama.fi",
    async run(a) { let q = need(a, "protocol").toLowerCase().replace(/\s+(protocol|chain|tvl)$/g, "").trim();
      const on = q.match(/^(.+?)\s+on\s+(.+)$/); if (on) q = on[1];
      q = q.replace(/-v(\d)$/, " v$1"); q = ({ eigenlayer: "eigencloud", "binance smart": "bsc", bnb: "bsc", "bnb smart": "bsc", "binance": "bsc", "arbitrum one": "arbitrum", "op mainnet": "op mainnet", optimism: "op mainnet", makerdao: "maker", "maker dao": "maker", sky: "maker", aerodrome: "aero-protocol" } as Record<string, string>)[q] ?? q; const usd = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
      const short = (n: number) => (n >= 1e9 ? `$${round(n / 1e9, 2)} billion` : n >= 1e6 ? `$${round(n / 1e6, 2)} million` : usd(n));
      const say = (name: string, tvl: number, where?: string, part?: number, _extra = "", day?: string, kind = "") => { if (!(tvl > 0)) throw new NoData(`DefiLlama records no value locked for ${name} right now`); return { answer: `The total value locked (TVL) ${kind || `in ${name}`} ${day ? `on ${day} was` : "is"} ${usd(tvl)} (about ${short(tvl)})${where && part != null ? `, of which ${usd(part)} is on ${where}` : ""}, per DefiLlama.`, protocol_or_chain: name, tvl_usd: tvl, chain_tvl_usd: part ?? null, as_of: day ?? now() }; };
      const day = a.date?.match(/\d{4}-\d{2}-\d{2}/)?.[0]; const past = day && day < now().slice(0, 10) ? Date.parse(`${day}T00:00:00Z`) / 1000 : 0;
      const at = (series: any[], key: string) => { const row = [...series].reverse().find((x) => Number(x.date) <= past + 86_399); if (!row) throw new NoData(`no TVL recorded for ${a.protocol} on ${day}`); return Number(row[key]); };
      const chains = await http("https://api.llama.fi/v2/chains", { ttl: 600_000 }); const ch = !on && (chains as any[]).find((c) => c.name.toLowerCase() === q);
      if (ch && (past || ch.tvl > 0)) return past ? say(ch.name, at(await http(`https://api.llama.fi/v2/historicalChainTvl/${encodeURIComponent(ch.name)}`, { ttl: 3_600_000 }), "tvl"), undefined, undefined, "", day, `on the ${ch.name} chain`) : say(ch.name, ch.tvl, undefined, undefined, "", undefined, `on the ${ch.name} chain`);
      const all = ((await http("https://api.llama.fi/protocols", { ttl: 900_000 })) as any[]).filter((p) => p.category !== "Chain");
      const fam = all.filter((p) => p.slug === q || p.name.toLowerCase() === q || (p.parentProtocol ?? "").toLowerCase() === `parent#${q.replace(/\s+/g, "-")}`);
      const list = fam.length ? fam : all.filter((p) => p.name.toLowerCase().startsWith(q));
      if (!list.length) throw new NoData(`no protocol or chain called ${a.protocol}`);
      const name = q === "maker" ? "Sky (formerly MakerDAO)" : q === "aero-protocol" ? "Aerodrome" : fam.length > 1 ? q.replace(/\b\w/g, (c) => c.toUpperCase()) : list[0].name; const total = list.reduce((s, p) => s + (p.tvl ?? 0), 0);
      const want = on?.[2] ?? a.chain?.toLowerCase(); let where: string | undefined, part: number | undefined;
      if (want) for (const p of list) for (const [k, v] of Object.entries(p.chainTvls ?? {})) if (k.toLowerCase() === want) { where = k; part = (part ?? 0) + (v as number); }
      if (past) { let sum = 0, seen = 0; for (const p of list.slice(0, 8)) try { sum += at((await http(`https://api.llama.fi/protocol/${p.slug}`, { ttl: 3_600_000 })).tvl ?? [], "totalLiquidityUSD"); seen++; } catch (e) { if (!(e instanceof NoData)) throw e; } if (!seen) throw new NoData(`no TVL recorded for ${a.protocol} on ${day}`); return say(name, sum, undefined, undefined, "", day); }
      
            return say(name, total, where, part, "", undefined, list.every((p) => p.category === "CEX") ? `held by the ${name} exchange (centralised exchange reserves, not a DeFi protocol)` : ""); } },
  { slug: "defi-yields", intents: ["CRYPTO_YIELD_RATE_GENERAL"], title: "DeFi Supply Yields", about: "Current supply APY of a lending or yield pool, from DefiLlama.",
    params: [{ name: "project", desc: "Protocol, e.g. aave-v3", required: true }, { name: "symbol", desc: "Asset, e.g. USDC", required: true }, { name: "chain", desc: "Chain, e.g. Ethereum" }],
    label: "supply_apy", sample: { project: "aave-v3", symbol: "USDC", chain: "Ethereum" }, source: "yields.llama.fi",
    async run(a) { const pr = need(a, "project").toLowerCase().replace(/\s+/g, "-"), sym = need(a, "symbol").toUpperCase(), ch = (a.chain ?? "Ethereum").toLowerCase();
      const j = await http("https://yields.llama.fi/pools", { ttl: 900_000 });
      const pool = (j.data as any[]).filter((p) => (p.project === pr || p.project.startsWith(pr)) && p.chain.toLowerCase() === ch).sort((x, y) => y.tvlUsd - x.tvlUsd);
      const m = pool.find((p) => p.symbol.toUpperCase() === sym) ?? pool.find((p) => [`W${sym}`, `ST${sym}`, `WST${sym}`].includes(p.symbol.toUpperCase())) ?? pool.find((p) => p.symbol.toUpperCase().split("-").includes(sym));
      if (!m) throw new NoData(`no pool for ${a.project} ${sym} on ${ch}`);
      return { answer: `The supply APY for ${m.symbol} on ${m.project} (${m.chain}) is ${round(m.apyBase ?? m.apy, 4)}%.`, project: m.project, symbol: m.symbol, chain: m.chain, supply_apy: round(m.apyBase ?? m.apy, 4), reward_apy: m.apyReward, tvl_usd: m.tvlUsd, as_of: now() }; } },
  { slug: "dex-liquidity", intents: ["LIQUIDITY_DEPTH_VERIFY_GENERAL"], title: "DEX Pool Liquidity", about: "Total US dollar liquidity of a DEX pool, by address or pair name, from DexScreener.",
    params: [{ name: "pool", desc: "Pool address, or pair such as WETH/USDC", required: true }, { name: "chain", desc: "Chain of the pool", required: true }], label: "liquidity_usd", sample: { pool: "0x88e6A0c2dDD26FEEb64F039a2c41296FcB3f5640", chain: "ethereum" }, source: "api.dexscreener.com",
    async run(a) { const pool = need(a, "pool"), ch = chainOf(a.chain).name; const addr = pool.match(/0x[0-9a-fA-F]{40,64}/)?.[0];
      const j = await http(addr ? `https://api.dexscreener.com/latest/dex/pairs/${ch}/${addr}` : `https://api.dexscreener.com/latest/dex/search?q=${encodeURIComponent(pool.replace("/", " "))}`, { ttl: 30_000 });
      const p = (j.pairs ?? []).filter((x: any) => x.chainId === ch).sort((x: any, y: any) => (y.liquidity?.usd ?? 0) - (x.liquidity?.usd ?? 0))[0];
      if (!p) throw new NoData(`no pool found for ${pool} on ${ch}`);
      return { pool: `${p.baseToken.symbol}/${p.quoteToken.symbol}`, pool_address: p.pairAddress, chain: ch, dex: p.dexId, liquidity_usd: p.liquidity?.usd, as_of: now() }; } },
  { slug: "swap-quote", intents: ["OPTIMAL_EXECUTION_ROUTE_GENERAL"], title: "Best Swap Route", about: "Best quote for selling an amount of one token for another: the best of the KyberSwap aggregator, the ParaSwap aggregator and Uniswap v3 quoted on chain on Ethereum, and Jupiter for Solana pairs. ETH to USDC is the default, and a single token name means a sale into USDC.",
    params: [{ name: "pair", desc: "Sell/buy pair, e.g. ETH/USDC", required: true }, { name: "amount", desc: "How much of the first token to sell, default 1" }, { name: "chain", desc: "ethereum (default) or solana" }], label: "amount_out", sample: { pair: "ETH/USDC" }, source: "aggregator-api.kyberswap.com, apiv5.paraswap.io, Uniswap v3 QuoterV2 via public RPC, lite-api.jup.ag",
    async run(a) { const pair = (a.pair ?? "ETH/USDC").toUpperCase(); const [sell, given] = pair.split(/\s*(?:\/|-|\bTO\b)\s*/).map((x) => x.trim());
      const buy = given || (sell === "USDC" ? "ETH" : "USDC"); // a single token means a sale into USDC
      if (!sell || !buy) throw new NoData(`not a pair: ${a.pair}`);
      const n = Number(String(a.amount ?? "").replace(/,/g, "").match(/\d+(\.\d+)?/)?.[0]) || 1;
      const units = (dec: number) => BigInt(Math.round(n * 1e6)) * 10n ** BigInt(dec) / 1_000_000n;
      const done = (out: number, raw: number, route: string, chain: string) => ({ answer: `Selling ${n} ${sell} returns about ${round(out, 6)} ${buy} on the best route found, ${route} (${chain}), an effective price of ${round(out / n, 6)} ${buy} per ${sell}, quoted ${now().slice(0, 16)}Z.`, pair: `${sell}/${buy}`, amount_in: n, amount_out: raw, amount_out_whole: out, price: out / n, route, chain, as_of: now() });
      const SOL: Record<string, [string, number]> = { SOL: ["So11111111111111111111111111111111111111112", 9], USDC: ["EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", 6], USD: ["EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", 6], USDT: ["Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", 6] };
      if ((sell === "SOL" || buy === "SOL" || /solana/i.test(a.chain ?? "")) && SOL[sell] && SOL[buy]) {
        const j = await http(`https://lite-api.jup.ag/swap/v1/quote?inputMint=${SOL[sell][0]}&outputMint=${SOL[buy][0]}&amount=${units(SOL[sell][1])}`, { ttl: 30_000 });
        const hops = [...new Set((j.routePlan ?? []).map((r: any) => r.swapInfo?.label).filter(Boolean))].join(" and ");
        return done(Number(j.outAmount) / 10 ** SOL[buy][1], Number(j.outAmount), `Jupiter via ${hops || "the deepest pools"}`, "Solana"); }
      const ALIAS: Record<string, string> = { ETH: "WETH", BTC: "WBTC", USD: "USDC" };
      const list = (await http("https://tokens.uniswap.org", { ttl: 86_400_000 })).tokens as any[];
      const find = (sym: string) => { const t = list.find((x) => x.chainId === 1 && x.symbol.toUpperCase() === (ALIAS[sym] ?? sym)); if (!t) throw new NoData(`${sym} is not a token this provider can route on Ethereum`); return t; };
      const [from, to, weth] = [find(sell), find(buy), find("WETH")]; if (from.address === to.address) throw new NoData("both sides of the pair are the same token");
      const pad = (h: string) => h.replace(/^0x/, "").padStart(64, "0");
      const hop = async (x: any, y: any, amount: bigint) => { let best = 0n, fee = 0;
        for (const f of [100, 500, 3000, 10000]) {
          const data = "0xc6a5026a" + pad(x.address) + pad(y.address) + pad(amount.toString(16)) + pad(f.toString(16)) + pad("0");
          try { const r = await rpc("ethereum", "eth_call", [{ to: "0x61fFE014bA17989E743c5F6cB21bF9697530B21e", data }, "latest"]); const out = BigInt(r.slice(0, 66)); if (out > best) { best = out; fee = f; } } catch { /* a tier with no pool reverts */ }
        }
        return { best, fee }; };
      const direct = await hop(from, to, units(from.decimals));
      let out = direct.best, route = `the Uniswap v3 ${direct.fee / 10000}% pool`;
      if (from.address !== weth.address && to.address !== weth.address) {
        const first = await hop(from, weth, units(from.decimals));
        if (first.best) { const second = await hop(weth, to, first.best); if (second.best > out) { out = second.best; route = `Uniswap v3 through WETH (${first.fee / 10000}% then ${second.fee / 10000}%)`; } }
      }
      const amountIn = units(from.decimals).toString(), NATIVE = "0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE";
      const src = sell === "ETH" ? NATIVE : from.address, dst = buy === "ETH" ? NATIVE : to.address;
      const [kyber, para] = await Promise.all([
        http(`https://aggregator-api.kyberswap.com/ethereum/api/v1/routes?tokenIn=${src}&tokenOut=${dst}&amountIn=${amountIn}`, { ttl: 20_000 }).then((j) => BigInt(j.data.routeSummary.amountOut)).catch(() => 0n),
        http(`https://apiv5.paraswap.io/prices?srcToken=${src}&destToken=${dst}&amount=${amountIn}&srcDecimals=${from.decimals}&destDecimals=${to.decimals}&side=SELL&network=1`, { ttl: 20_000 }).then((j) => BigInt(j.priceRoute.destAmount)).catch(() => 0n),
      ]);
      const venues = [{ out, route }, { out: kyber, route: "the KyberSwap aggregator" }, { out: para, route: "the ParaSwap (Velora) aggregator" }].filter((v) => v.out > 0n).sort((x, y) => (x.out > y.out ? -1 : x.out < y.out ? 1 : 0));
      if (!venues.length) throw new NoData(`no route for ${sell} to ${buy}`);
      const best = venues[0], whole = Number(best.out) / 10 ** to.decimals;
      const compared = venues.map((v) => `${v.route.replace(/^the /, "")} ${round(Number(v.out) / 10 ** to.decimals, 6)}`).join(", ");
      const r = done(whole, Number(best.out), best.route, "Ethereum");
      return { ...r, answer: `${r.answer} That is ${best.out} ${buy} base units (${to.decimals} decimals). Compared: ${compared}.`, venues_compared: venues.length }; } },
  { slug: "btc-hashprice", intents: ["MINING_HASHPRICE_VERIFY_GENERAL"], title: "Bitcoin Hashprice", about: "Bitcoin hashprice at a block height, in satoshis per PH/s per day, from block difficulty, subsidy and fees.",
    params: [{ name: "block_height", desc: "Bitcoin block height", type: "integer", required: true }], label: "hashprice_sats_per_ph_day", sample: { block_height: "870000" }, source: "mempool.space",
    async run(a) { const h = Number(need(a, "block_height").match(/\d+/)?.[0]);
      const blocks = (await http(`https://mempool.space/api/v1/blocks/${h}`, { ttl: 86_400_000 })) as any[];
      const b = blocks.find((x) => x.height === h); if (!b) throw new NoData(`no block ${h}`);
      const hashrate = (b.difficulty * 2 ** 32) / 600; const day = blocks.slice(0, 15);
      const fees = day.reduce((s, x) => s + (x.extras?.totalFees ?? 0), 0) / day.length;
      const subsidy = 50e8 / 2 ** Math.floor(h / 210_000);
      const sats = ((subsidy + fees) * 144) / (hashrate / 1e15);
      return { block_height: h, hashprice_sats_per_ph_day: round(sats, 2), hashrate_eh_s: round(hashrate / 1e18, 3), hashprice_usd_per_ph_day: round((sats / 1e8) * (await usdPrice("BTC")), 2), method: "(subsidy + mean fees of the last 15 blocks) x 144 / network hashrate implied by difficulty" }; } },
];
