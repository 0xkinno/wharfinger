// Weather, places, research and public records.
import { http, need, now, geocode, round, NoData, type Cap } from "./kit.ts";

const met = async (lat: number, lon: number) => (await http(`https://api.met.no/weatherapi/locationforecast/2.0/complete?lat=${lat.toFixed(4)}&lon=${lon.toFixed(4)}`, { ttl: 900_000 })).properties.timeseries as any[];
const sky = (s?: string) => (s ?? "").replace(/_(day|night|polartwilight)$/, "").replace(/(light|heavy)/, "$1 ").replace("partlycloudy", "partly cloudy").replace("clearsky", "clear sky").replace("showers", " showers").replace("and", " and ").replace(/\s+/g, " ").trim();
const wmo = (c: number) => (c >= 95 ? "thunderstorms" : c >= 80 ? "rain showers" : c >= 71 && c <= 77 ? "snow" : c >= 61 ? "rain" : c >= 51 ? "drizzle" : c >= 45 ? "fog" : c >= 3 ? "overcast" : c >= 1 ? "partly cloudy" : "clear sky");
/** Active National Weather Service warnings at a point; the service covers the United States only. */
const nws = async (lat: number, lon: number): Promise<{ official_alerts?: string[] }> => {
  if (lat < 18 || lat > 72 || lon < -180 || lon > -64) return {};
  try { const j = await http(`https://api.weather.gov/alerts/active?point=${lat.toFixed(4)},${lon.toFixed(4)}`, { ttl: 300_000 }); return { official_alerts: [...new Set<string>((j.features ?? []).map((f: any) => f.properties.event))] }; }
  catch { return {}; } };
const windowOf = async (a: Record<string, string>) => {
  const g = await geocode(need(a, "location")); const hours = Math.min(Math.max(Number(String(a.window_hours ?? "24").match(/\d+/)?.[0]) || 24, 1), 168);
  const until = Date.now() + hours * 3_600_000; const s = (await met(g.lat, g.lon)).filter((x) => Date.parse(x.time) <= until);
  return { g, hours, s };
};
const words = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter(Boolean);
const LEGAL = new Set("ltd limited llc inc incorporated corp corporation co company plc sa ag gmbh oy oyj ab as nv bv srl spa pte fze fzc jsc oao ooo pao zao".split(" "));
/** A name matches only when every distinctive word of one side appears in the other, so shared generic words never make a match. */
export function nameScore(query: string, listed: string) {
  const generic = new Set([...LEGAL, ..."the of and for group holding holdings international trading services service shipping agency port marine company development bank general national state enterprise".split(" ")]);
  const q = words(query), l = words(listed), qd = q.filter((w) => !generic.has(w)), ld = l.filter((w) => !generic.has(w));
  if (!qd.length || !ld.length) return q.join(" ") === l.join(" ") ? 1 : 0;
  const all = (x: string[], y: string[]) => x.every((w) => y.includes(w));
  if (q.filter((w) => !LEGAL.has(w)).join(" ") === l.filter((w) => !LEGAL.has(w)).join(" ")) return 1;
  if (all(qd, ld) && all(ld, qd)) return 0.95;
  if (all(qd, ld) && qd.length >= 2) return 0.85;
  return 0;
}
const csvRow = (line: string) => [...line.matchAll(/("([^"]|"")*"|[^,]*)(,|$)/g)].map((m) => m[1].replace(/^"|"$/g, "").replace(/""/g, '"'));
async function sdnByAddress(address: string) {
  const main: string = await http("https://www.treasury.gov/ofac/downloads/sdn.csv", { as: "text", ttl: 21_600_000 });
  const k = address.toLowerCase(); const hit = main.split(/\r?\n/).find((l) => l.toLowerCase().includes(k));
  return hit ? csvRow(hit)[1] : null;
}
async function ofac() {
  const [main, alt] = await Promise.all([http("https://www.treasury.gov/ofac/downloads/sdn.csv", { as: "text", ttl: 21_600_000 }), http("https://www.treasury.gov/ofac/downloads/alt.csv", { as: "text", ttl: 21_600_000 }).catch(() => "")]);
  const names: { id: string; name: string; program?: string }[] = [];
  for (const l of (main as string).split(/\r?\n/)) { const c = csvRow(l); if (c[1]) names.push({ id: c[0], name: c[2] === "individual" ? c[1].split(", ").reverse().join(" ") : c[1], program: c[3] }); }
  for (const l of (alt as string).split(/\r?\n/)) { const c = csvRow(l); if (c[3]) names.push({ id: c[0], name: c[3] }); }
  return names;
}

export const WORLD: Cap[] = [
  { slug: "temperature-now", intents: ["WEATHER_CHECK_TEMPERATURE"], title: "Current Temperature", about: "Air temperature right now for a place, from the Norwegian Meteorological Institute.",
    params: [{ name: "location", desc: "City or place name, or latitude,longitude", required: true }], label: "temperature_c", sample: { location: "Lagos" }, source: "api.met.no, geocoding-api.open-meteo.com",
    async run(a) { const g = await geocode(need(a, "location")); const p = (await met(g.lat, g.lon))[0]; return { location: g.name, temperature_c: p.data.instant.details.air_temperature, observed_at: p.time, latitude: g.lat, longitude: g.lon }; } },
  { slug: "forecast-window", intents: ["WEATHER_FORECAST_GENERAL"], title: "Weather Forecast", about: "Forecast for the next hours: high, low, chance of rain and conditions.",
    params: [{ name: "location", desc: "City or place name", required: true }, { name: "window_hours", desc: "Hours ahead, default 24", type: "integer" }], label: "temp_max_c", sample: { location: "Kotka", window_hours: "24" }, source: "api.met.no",
    async run(a) { const g = await geocode(need(a, "location")); const hours = Math.min(Math.max(Number(String(a.window_hours ?? "24").match(/\d+/)?.[0]) || 24, 1), 168);
      let hi: number, lo: number, prob: number | null, cond: string, from: string;
      try {
        const j = await http(`https://api.open-meteo.com/v1/forecast?latitude=${g.lat}&longitude=${g.lon}&hourly=temperature_2m,precipitation_probability,weather_code&forecast_hours=${hours}`, { ttl: 900_000 });
        const h = j.hourly; hi = Math.max(...h.temperature_2m); lo = Math.min(...h.temperature_2m); prob = Math.max(...h.precipitation_probability); cond = wmo(Math.max(...h.weather_code)); from = `${h.time[0]}Z`;
      } catch {
        const until = Date.now() + hours * 3_600_000; const s = (await met(g.lat, g.lon)).filter((x) => Date.parse(x.time) <= until);
        const t = s.map((x) => x.data.instant.details.air_temperature); hi = Math.max(...t); lo = Math.min(...t);
        const p = s.map((x) => x.data.next_1_hours?.details?.probability_of_precipitation ?? x.data.next_6_hours?.details?.probability_of_precipitation).filter((v) => v != null);
        prob = p.length ? Math.max(...p) : null; cond = sky(s[0].data.next_6_hours?.summary?.symbol_code ?? s[0].data.next_1_hours?.summary?.symbol_code); from = s[0].time;
      }
      return { answer: `Forecast for ${g.name} over the next ${hours} hours: high ${hi} C, low ${lo} C, ${prob == null ? "" : `${prob}% chance of precipitation, `}${cond}.`, location: g.name, when: `next ${hours} hours from ${from}`, temp_max_c: hi, temp_min_c: lo, precipitation_probability_pct: prob, condition: cond }; } },
  { slug: "weather-record", intents: ["WEATHER_FORECAST_VERIFY_GENERAL"], title: "Observed Daily Weather", about: "What the weather was on a given date: high, low, rainfall, for checking a claim or a forecast.",
    params: [{ name: "location", desc: "City or place name, or latitude,longitude", required: true }, { name: "date", desc: "Date, YYYY-MM-DD", required: true }], label: "temp_max_c", sample: { location: "Kotka", date: "2026-12-01" }, source: "archive-api.open-meteo.com",
    async run(a) { const g = await geocode(need(a, "location")); const d = new Date(need(a, "date")); if (Number.isNaN(+d)) throw new NoData(`unreadable date ${a.date}`); const day = d.toISOString().slice(0, 10);
      const past = Date.now() - +d > 5 * 86_400_000; const host = past ? "archive-api.open-meteo.com/v1/archive" : "api.open-meteo.com/v1/forecast";
      const j = await http(`https://${host}?latitude=${g.lat}&longitude=${g.lon}&start_date=${day}&end_date=${day}&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,weather_code&timezone=auto`, { ttl: 3_600_000 });
      const v = j.daily; if (v?.temperature_2m_max?.[0] == null) throw new NoData(`no record for ${day}`); const rain = v.precipitation_sum[0];
      return { location: g.name, date: day, temp_max_c: v.temperature_2m_max[0], temp_min_c: v.temperature_2m_min[0], precipitation_mm: rain, condition: rain >= 10 ? "heavy rain or snow" : rain >= 1 ? "wet" : "dry" }; } },
  { slug: "storm-watch", intents: ["STORM_ALERT_GENERAL"], title: "Storm Risk", about: "Peak gusts and rainfall ahead for a place, with a stated risk level.",
    params: [{ name: "location", desc: "City or place name", required: true }, { name: "window_hours", desc: "Hours ahead, default 24", type: "integer" }], label: "risk_score", sample: { location: "Bergen", window_hours: "48" }, source: "api.met.no",
    async run(a) { const { g, hours, s } = await windowOf(a);
      const gust = Math.max(...s.map((x) => x.data.instant.details.wind_speed_of_gust ?? x.data.instant.details.wind_speed * 1.5)) * 3.6;
      const rain = s.reduce((t, x) => t + (x.data.next_1_hours?.details?.precipitation_amount ?? 0), 0);
      const score = Math.min(1, Math.max(gust / 120, rain / 80));
      return { location: g.name, risk_score: round(score, 2), risk_level: gust >= 90 || rain >= 60 ? "SEVERE" : gust >= 70 || rain >= 30 ? "HIGH" : gust >= 50 || rain >= 15 ? "MODERATE" : "LOW", peak_gust_kmh: round(gust, 1), precipitation_mm: round(rain, 1), window: `next ${hours} hours`, ...(await nws(g.lat, g.lon)) }; } },
  { slug: "air-watch", intents: ["AIR_QUALITY_INDEX_GENERAL"], title: "Air Quality Index", about: "US and European air quality index for a city, landmark, station name or coordinates, now, on a past date or at a past hour, with the health category, the main pollutant, PM2.5, PM10, ozone and nitrogen dioxide, and what the level means outdoors.",
    params: [{ name: "location", desc: "City or place name, or latitude,longitude", required: true }, { name: "date", desc: "Past or forecast day, YYYY-MM-DD; default now" }, { name: "hour", desc: "Hour of that day in UTC, 0 to 23; default is the whole day" }], label: "aqi", sample: { location: "Delhi" }, source: "air-quality-api.open-meteo.com (CAMS model)",
    async run(a) { const place = need(a, "location"); const g = await geocode(place);
      const day = Object.values(a).join(" ").match(/\d{4}-\d{2}-\d{2}/)?.[0]; const hour = /^\s*\d{1,2}/.test(a.hour ?? "") ? Math.min(23, parseInt(a.hour, 10)) : (a.date ?? "").match(/T(\d{2})/) ? Number((a.date ?? "").match(/T(\d{2})/)![1]) : null;
      const F = "us_aqi,european_aqi,pm2_5,pm10,ozone,nitrogen_dioxide,us_aqi_pm2_5,us_aqi_pm10,us_aqi_ozone,us_aqi_nitrogen_dioxide";
      const url = `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${g.lat}&longitude=${g.lon}&${day ? `hourly=${F}&start_date=${day}&end_date=${day}` : `current=${F}`}`;
      const j = await http(url, { ttl: 900_000 }).catch(() => { throw new NoData(`no air quality record for ${g.name}${day ? ` on ${day}` : ""}`); });
      let c: any, when: string, low: number | null = null, high: number | null = null;
      if (!day) { c = j.current; when = `at ${c.time} UTC`; }
      else { const h = j.hourly; const rows = (h.time as string[]).map((t, i) => Object.fromEntries(Object.keys(h).map((k) => [k, h[k][i]]))).filter((r: any) => r.us_aqi != null); if (!rows.length) throw new NoData(`no air quality record for ${g.name} on ${day}`);
        const all = rows.map((r: any) => r.us_aqi as number); low = Math.min(...all); high = Math.max(...all);
        if (hour != null) { c = rows.find((r: any) => r.time.endsWith(`T${String(hour).padStart(2, "0")}:00`)); if (!c) throw new NoData(`no reading for ${hour}:00 UTC on ${day}`); when = `at ${String(hour).padStart(2, "0")}:00 UTC on ${day}`; }
        else { c = rows.reduce((x: any, y: any) => (y.us_aqi > x.us_aqi ? y : x)); when = `at its daily peak on ${day} (the day ranged from ${low} to ${high})`; } }
      const q = c.us_aqi; const category = q <= 50 ? "good" : q <= 100 ? "moderate" : q <= 150 ? "unhealthy for sensitive groups" : q <= 200 ? "unhealthy" : q <= 300 ? "very unhealthy" : "hazardous";
      const advice = q <= 50 ? "Outdoor activity is fine for everyone." : q <= 100 ? "Fine for most people; unusually sensitive people should limit long exertion." : q <= 150 ? "Children, older people and people with heart or lung disease should cut back on long outdoor exertion." : q <= 200 ? "Everyone should cut back on long outdoor exertion." : "Everyone should avoid outdoor exertion.";
      const main = ([["PM2.5", c.us_aqi_pm2_5], ["PM10", c.us_aqi_pm10], ["ozone", c.us_aqi_ozone], ["nitrogen dioxide", c.us_aqi_nitrogen_dioxide]] as [string, number][]).filter((x) => x[1] != null).sort((x, y) => y[1] - x[1])[0]?.[0] ?? null;
      return { answer: `The US air quality index in ${g.name} was ${q} (${category}) ${when}. Main pollutant: ${main}. PM2.5 ${c.pm2_5} and PM10 ${c.pm10} micrograms per cubic metre; European AQI ${c.european_aqi}. ${advice} The US index for particles uses a 24 hour running average, so it can differ from the concentration in that hour. Modelled by CAMS, not a station reading.`.replace(/ was (\d+) \(([^)]+)\) at (\d{4}-\d{2}-\d{2}T)/, day ? " was $1 ($2) at $3" : " is $1 ($2) at $3"),
        location: g.name, aqi: q, category, main_pollutant: main, european_aqi: c.european_aqi, pm2_5: c.pm2_5, pm10: c.pm10, ozone: c.ozone, nitrogen_dioxide: c.nitrogen_dioxide, day_min_aqi: low, day_max_aqi: high, observed_at: day ? `${day}${hour != null ? `T${String(hour).padStart(2, "0")}:00Z` : ""}` : c.time }; } },
  { slug: "road-eta", intents: ["ROUTE_ETA_GENERAL"], title: "Road Travel Time", about: "Driving time and distance between two places over OpenStreetMap roads.",
    params: [{ name: "origin", desc: "Start place", required: true }, { name: "destination", desc: "End place", required: true }], label: "duration", sample: { origin: "Helsinki", destination: "Turku" }, source: "router.project-osrm.org",
    async run(a) { const o = await geocode(need(a, "origin")), d = await geocode(need(a, "destination"));
      const j = await http(`https://router.project-osrm.org/route/v1/driving/${o.lon},${o.lat};${d.lon},${d.lat}?overview=false`, { ttl: 3_600_000 }); const r = j.routes?.[0]; if (!r) throw new NoData("no road route between those places");
      const min = Math.round(r.duration / 60); return { origin: o.name, destination: d.name, duration: Math.round(r.duration), duration_text: `${Math.floor(min / 60)} h ${min % 60} min`, duration_minutes: min, distance_km: round(r.distance / 1000, 1), note: "free-flow driving, without live traffic" }; } },
  { slug: "paper-search", intents: ["ACADEMIC_SEARCH_GENERAL"], title: "Scholarly Paper Search", about: "Papers on a topic with titles, DOIs and years from OpenAlex, with Crossref as fallback.",
    params: [{ name: "query", desc: "Topic or question", required: true }], label: "total_matches", sample: { query: "CRISPR base editing" }, source: "api.openalex.org, api.crossref.org",
    async run(a) { const doi = a.query?.match(/10\.\d{4,9}\/[^\s"'<>]+[^\s"'<>.,?)]/)?.[0];
      if (doi) { const w = await http(`https://api.openalex.org/works/doi:${doi}`, { ttl: 86_400_000 });
        const journal = w.primary_location?.source?.display_name, pmid = w.ids?.pmid?.split("/").pop(), authors = (w.authorships ?? []).slice(0, 4).map((x: any) => x.author.display_name).join(", ");
        const line = `"${w.title}" by ${authors}, published in ${journal} in ${w.publication_year}. DOI ${doi}${pmid ? `, PMID ${pmid}` : ""}.`;
        return { answer: line, paper_titles: [w.title], dois: [doi], total_matches: 1, brief: line }; }
      const q = encodeURIComponent(need(a, "query").slice(0, 200));
      const j = await http(`https://api.openalex.org/works?per-page=6&search=${q}`, { ttl: 3_600_000 }).catch(async () => {
        const c = (await http(`https://api.crossref.org/works?rows=6&select=title,DOI,issued,container-title&query.bibliographic=${q}`, { ttl: 3_600_000 })).message;
        return { meta: { count: c["total-results"] }, results: c.items.map((x: any) => ({ title: x.title?.[0], publication_year: x.issued?.["date-parts"]?.[0]?.[0], doi: `https://doi.org/${x.DOI}`, primary_location: { source: { display_name: x["container-title"]?.[0] } } })) };
      }); const w: any[] = j.results ?? [];
      const list = w.map((x) => [x.title, [x.publication_year, x.primary_location?.source?.display_name].filter(Boolean).join(", ")].filter(Boolean).join(" (") + (x.publication_year || x.primary_location?.source?.display_name ? ")" : ""));
      return { answer: w.length ? `${j.meta.count} works match. Leading results: ${list.slice(0, 3).join("; ")}.` : "no matching works", paper_titles: w.map((x) => x.title), dois: w.map((x) => x.doi).filter(Boolean), total_matches: j.meta.count, brief: list.join(" | ") }; } },
  { slug: "lei-registry", intents: ["CORPORATE_REGISTRY_LOOKUP_GENERAL"], title: "Company Registry by LEI", about: "Legal name, registration number, status and address of a company from the global LEI register, with the French national register for French companies it lacks. Accented names match their plain spelling.",
    params: [{ name: "company", desc: "Company legal name or LEI", required: true }, { name: "jurisdiction", desc: "Two letter country code" }], label: "active", sample: { company: "Apple Inc.", jurisdiction: "US" }, source: "api.gleif.org",
    async run(a) { const c = need(a, "company"); const cc = (a.jurisdiction ?? "").match(/^[A-Za-z]{2}/)?.[0]?.toUpperCase();
      const lei = /^[A-Z0-9]{20}$/.test(c.trim());
      const q = lei ? `filter%5Blei%5D=${c.trim()}` : `filter%5Bentity.legalName%5D=${encodeURIComponent(c)}`;
      let j = await http(`https://api.gleif.org/api/v1/lei-records?${q}&page%5Bsize%5D=10`, { ttl: 3_600_000 });
      if (!j.data?.length) j = await http(`https://api.gleif.org/api/v1/lei-records?filter%5Bfulltext%5D=${encodeURIComponent(c)}&page%5Bsize%5D=15`, { ttl: 3_600_000 });
      const rows: any[] = j.data ?? [];
      if (!lei && cc === "FR" && !rows.some((r) => nameScore(c, r.attributes.entity.legalName.name) > 0)) {
        const f = (await http(`https://recherche-entreprises.api.gouv.fr/search?q=${encodeURIComponent(c)}&per_page=5`, { ttl: 3_600_000 })).results?.find((r: any) => nameScore(c, r.nom_complet) > 0);
        if (f) { const open = f.etat_administratif === "A", where = `${f.siege?.adresse}, FR`;
          return { answer: `${f.nom_complet} is ${open ? "an active" : "a closed"} company in France, SIREN registration number ${f.siren}, registered office ${where}${f.date_creation ? `, created ${f.date_creation}` : ""}.`, legal_name: f.nom_complet, registration_id: f.siren, lei: null, active: open, jurisdiction: "FR", registered_address: where, incorporated: f.date_creation ?? null, source: "recherche-entreprises.api.gouv.fr" }; }
      }
      const pick = rows.map((r) => ({ r, s: nameScore(c, r.attributes.entity.legalName.name) + (cc && r.attributes.entity.jurisdiction?.startsWith(cc) ? 0.5 : 0) + (r.attributes.entity.status === "ACTIVE" ? 0.01 : 0) })).sort((x, y) => y.s - x.s)[0]?.r;
      if (!pick) throw new NoData(`no LEI record for ${c}`); const e = pick.attributes.entity, ad = e.legalAddress;
      return { answer: `${e.legalName.name} is ${e.status === "ACTIVE" ? "an active" : "an inactive"} company in ${e.jurisdiction}, registration number ${e.registeredAs}, LEI ${pick.attributes.lei}, at ${[...ad.addressLines, ad.city, ad.country].filter(Boolean).join(", ")}.`, legal_name: e.legalName.name, registration_id: e.registeredAs, lei: pick.attributes.lei, active: e.status === "ACTIVE", jurisdiction: e.jurisdiction, registered_address: [...ad.addressLines, ad.city, ad.postalCode, ad.country].filter(Boolean).join(", "), incorporated: e.creationDate?.slice(0, 10) }; } },
  { slug: "vat-check", intents: ["VENDOR_VERIFY_GENERAL"], title: "EU VAT Number Check", about: "Whether an EU VAT number is registered, with the registered name and address, from the European Commission VIES service.",
    params: [{ name: "vat_number", desc: "VAT number with country prefix, e.g. IE6388047V", required: true }, { name: "vendor", desc: "Vendor name" }], label: "valid", sample: { vat_number: "IE6388047V" }, source: "ec.europa.eu VIES",
    async run(a) { let raw = (a.vat_number ?? "").toUpperCase().replace(/[^A-Z0-9+*]/g, "");
      if (/^([A-HJNP-SUVW]\d{7}[0-9A-J])$/.test(raw) && /\bS\.?[LA]\b\.?/i.test(a.vendor ?? "")) raw = `ES${raw}`; // a Spanish CIF written without ES
      if (!/^[A-Z]{2}./.test(raw)) throw new NoData("an EU VAT number with its two letter country prefix is required");
      const j = await http(`https://ec.europa.eu/taxation_customs/vies/rest-api/ms/${raw.slice(0, 2)}/vat/${raw.slice(2)}`, { ttl: 3_600_000 });
      if (j.userError && !["VALID", "INVALID"].includes(j.userError)) throw new Error(`VIES: ${j.userError}`);
      const name = j.name && j.name !== "---" ? j.name : null;
      return { vendor: a.vendor ?? name, vat_number: raw, valid: Boolean(j.isValid), registered_name: name, registered_address: j.address && j.address !== "---" ? j.address.replace(/\n/g, ", ") : null, name_matches_vendor: a.vendor && name ? nameScore(a.vendor, name) > 0 : null }; } },
  { slug: "sdn-screen", intents: ["SANCTIONS_SCREENING_MATCH_GENERAL"], title: "OFAC Screening Without False Friends", about: "Screens a name against the US Treasury SDN list and its aliases. A match needs the distinctive words to agree, so shared generic words such as port or shipping never flag a clean name. Accented and reordered spellings of a listed name still match, and listed wallet addresses are checked. The answer names the matched entry, its sanctions programmes and the match score.",
    params: [{ name: "name", desc: "Person, company or vessel name", required: true }], label: "matched", sample: { name: "Rosoboronexport" }, source: "treasury.gov OFAC SDN and alias files",
    async run(a) { const q = need(a, "name");
      if (/^(0x[0-9a-fA-F]{40}|(bc1|[13])[a-zA-HJ-NP-Z0-9]{25,62}|T[1-9A-HJ-NP-Za-km-z]{33})$/.test(q)) { const owner = await sdnByAddress(q);
        return { name: q, matched: Boolean(owner), matches: owner ? [owner] : [], lists: owner ? ["OFAC SDN"] : [], match_score: owner ? 1 : 0, screened_at: now(), scope: "US OFAC SDN only" }; }
      const hits = new Map<string, { entity: string; program?: string; score: number }>();
      for (const n of await ofac()) { const s = nameScore(q, n.name); if (s > 0 && s > (hits.get(n.id)?.score ?? 0)) hits.set(n.id, { entity: n.name, program: n.program ?? hits.get(n.id)?.program, score: s }); }
      const m = [...hits.values()].sort((x, y) => y.score - x.score).slice(0, 5);
      return { name: q, matched: m.length > 0, matches: m.map((x) => x.entity), lists: m.length ? ["OFAC SDN"] : [], match_score: m[0]?.score ?? 0, programs: [...new Set(m.flatMap((x) => (x.program ?? "").split(/\]\s*\[|[\[\]]/)).map((x) => x.trim()).filter((x) => x && x !== "-0-"))], screened_at: now(), scope: "US OFAC SDN only" }; } },
];
