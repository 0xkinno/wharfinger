// Network, web and vulnerability intelligence. Every probe is a single ordinary request to a public host.
import tls from "node:tls";
import net from "node:net";
import { lookup } from "node:dns/promises";
import { http, need, now, domainOf, round, NoData, type Cap } from "./kit.ts";

export const isPublicIp = (ip: string) => !(/^(0\.|10\.|127\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|2(2[4-9]|[345]\d)\.)/.test(ip) || /^(::1?$|::ffff:|fc|fd|fe80)/i.test(ip));
/** Probes are only made to public addresses, so a caller cannot point the provider at private networks. */
export async function publicHost(host: string) {
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$|^\d+\.\d+\.\d+\.\d+$/.test(host)) throw new NoData(`not a public host name: ${host}`);
  const all = net.isIP(host) ? [{ address: host }] : await lookup(host, { all: true }).catch(() => { throw new NoData(`${host} does not resolve`); });
  if (!all.every((a) => isPublicIp(a.address))) throw new NoData("private and reserved addresses are not probed");
  return host;
}
export async function probe(url: string) {
  let u = new URL(/^https?:\/\//i.test(url) ? url : `https://${url}`); const hops: string[] = []; const t0 = Date.now();
  for (let i = 0; i < 5; i++) {
    await publicHost(u.hostname);
    const r = await fetch(u, { redirect: "manual", signal: AbortSignal.timeout(12_000), headers: { "user-agent": "wharfinger-provider/1.0" }, cache: "no-store" });
    const loc = r.headers.get("location");
    if (r.status >= 300 && r.status < 400 && loc) { hops.push(u.href); u = new URL(loc, u); continue; }
    r.body?.cancel().catch(() => {});
    return { status: r.status, final_url: u.href, redirects: hops.length, latency_ms: Date.now() - t0, headers: r.headers };
  }
  throw new NoData("too many redirects");
}
function certificate(host: string): Promise<Record<string, unknown>> {
  return new Promise((resolve) => {
    const s = tls.connect({ host, port: 443, servername: host, rejectUnauthorized: false, timeout: 12_000 }, () => {
      const c = s.getPeerCertificate(); const err = s.authorizationError;
      resolve({ host, certificate_valid: s.authorized, reason: err ? String(err) : "chain trusted and host name matches", issuer: c.issuer?.O ?? c.issuer?.CN, subject: c.subject?.CN, valid_from: c.valid_from, valid_to: c.valid_to, days_remaining: Math.floor((Date.parse(c.valid_to) - Date.now()) / 86_400_000), protocol: s.getProtocol(), checked_at: now() }); s.end();
    });
    const fail = (why: string) => { resolve({ host, certificate_valid: false, reason: why, checked_at: now() }); s.destroy(); };
    s.on("error", (e) => fail(e.message)); s.on("timeout", () => fail("connection timed out"));
  });
}
const TYPES: Record<string, number> = { A: 1, NS: 2, CNAME: 5, SOA: 6, PTR: 12, MX: 15, TXT: 16, AAAA: 28, SRV: 33, CAA: 257 };
export async function dns(name: string, type: string) {
  const j = await http(`https://dns.google/resolve?name=${encodeURIComponent(name)}&type=${TYPES[type]}`, { ttl: 60_000 });
  return ((j.Answer ?? []) as any[]).filter((x) => x.type === TYPES[type]).map((x) => String(x.data).replace(/^"|"$/g, "").replace(/" "/g, ""));
}
const cveId = (a: Record<string, string>) => { const m = Object.values(a).join(" ").match(/CVE-\d{4}-\d{4,}/i)?.[0]?.toUpperCase(); if (!m) throw new NoData("no CVE identifier in the request"); return m; };
async function cvss(id: string) {
  try {
    const v = (await http(`https://services.nvd.nist.gov/rest/json/cves/2.0?cveId=${id}`, { ttl: 86_400_000 })).vulnerabilities?.[0]?.cve;
    if (v) { const m = v.metrics ?? {}; const list = [...(m.cvssMetricV31 ?? []), ...(m.cvssMetricV30 ?? []), ...(m.cvssMetricV40 ?? []), ...(m.cvssMetricV2 ?? [])];
      const best = list.find((x: any) => x.type === "Primary") ?? list[0];
      return { score: best?.cvssData.baseScore ?? null, vector: best?.cvssData.vectorString, severity: best?.cvssData.baseSeverity ?? best?.baseSeverity, scorer: best?.source, description: v.descriptions?.find((d: any) => d.lang === "en")?.value, published: v.published }; }
  } catch { /* NVD limits keyless callers; fall back to the CVE program record */ }
  const r = await http(`https://cveawg.mitre.org/api/cve/${id}`, { ttl: 86_400_000 });
  const metrics = [r.containers?.cna, ...(r.containers?.adp ?? [])].flatMap((c: any) => c?.metrics ?? []);
  const m = metrics.map((x: any) => x.cvssV3_1 ?? x.cvssV3_0 ?? x.cvssV4_0).find(Boolean);
  return { score: m?.baseScore ?? null, vector: m?.vectorString, severity: m?.baseSeverity, scorer: "CVE program record", description: r.containers?.cna?.descriptions?.[0]?.value, published: r.cveMetadata?.datePublished };
}

export const SECURITY: Cap[] = [
  { slug: "cve-cvss", intents: ["CVE_LOOKUP_CVSS"], title: "CVE CVSS Score", about: "CVSS v3 base score, vector and description of a CVE from NVD, with the CVE program record as fallback.",
    params: [{ name: "cve_id", desc: "CVE identifier, e.g. CVE-2021-44228", required: true }], label: "cvss_score", sample: { cve_id: "CVE-2021-44228" }, source: "services.nvd.nist.gov, cveawg.mitre.org",
    async run(a) { const id = cveId(a); const c = await cvss(id); return { cve_id: id, cvss_score: c.score, severity: c.severity, vector: c.vector, scored_by: c.scorer, description: c.description, published: c.published }; } },
  { slug: "exploit-triage", intents: ["VULNERABILITY_TRIAGE_GENERAL"], title: "Vulnerability Exploitation Triage", about: "Patch priority for a CVE: CVSS base score joined with CISA known-exploited status and the EPSS exploitation probability.",
    params: [{ name: "cve_id", desc: "CVE identifier", required: true }], label: "cvss_base_score", sample: { cve_id: "CVE-2021-44228" }, source: "NVD, CISA KEV, FIRST EPSS",
    async run(a) { const id = cveId(a);
      const [c, kev, epss] = await Promise.all([cvss(id), http("https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json", { ttl: 3_600_000 }).catch(() => null), http(`https://api.first.org/data/v1/epss?cve=${id}`, { ttl: 3_600_000 }).catch(() => null)]);
      const k = kev?.vulnerabilities?.find((x: any) => x.cveID === id); const p = Number(epss?.data?.[0]?.epss ?? NaN);
      const priority = k ? "patch now: exploitation confirmed" : p >= 0.1 || (c.score ?? 0) >= 9 ? "high: patch this cycle" : (c.score ?? 0) >= 7 ? "medium: schedule" : "routine";
      return { answer: `${id} has a CVSS base score of ${c.score} (${c.severity}). ${k ? "CISA lists it as exploited in the wild" : "CISA does not list it as known exploited"}. Priority: ${priority}.`, cve_id: id, cvss_base_score: c.score, severity: c.severity, known_exploited: kev ? Boolean(k) : null, kev_added: k?.dateAdded, required_action: k?.requiredAction, ransomware_use: k?.knownRansomwareCampaignUse, epss_probability: Number.isFinite(p) ? p : null, priority, description: c.description }; } },
  { slug: "tls-verify", intents: ["SSL_VERIFICATION_CERT"], title: "TLS Certificate Check", about: "A live TLS handshake: chain trust, host name match, issuer and expiry.",
    params: [{ name: "host", desc: "Host name, e.g. example.com", required: true }], label: "certificate_valid", sample: { host: "github.com" }, source: "direct TLS handshake",
    async run(a) { const h = domainOf(need(a, "host")); try { await publicHost(h); } catch (e: any) { return { host: h, certificate_valid: false, reason: e.message }; } return certificate(h); } },
  { slug: "dns-records", intents: ["DNS_RECORD_LOOKUP_GENERAL"], title: "DNS Record Lookup", about: "Live DNS records of one type for a domain, over DNS-over-HTTPS.",
    params: [{ name: "name", desc: "Domain name", required: true }, { name: "record_type", desc: "A, AAAA, CNAME, MX, NS, TXT, SOA, CAA, SRV or PTR", required: true }], label: "has_record", sample: { name: "github.com", record_type: "MX" }, source: "dns.google",
    async run(a) { const n = domainOf(need(a, "name")); const t = (a.record_type ?? "A").toUpperCase().match(/AAAA|CNAME|CAA|SOA|SRV|PTR|TXT|MX|NS|A/)?.[0] ?? "A"; const records = await dns(n, t); return { name: n, record_type: t, has_record: records.length > 0, record_count: records.length, records, checked_at: now() }; } },
  { slug: "mail-auth", intents: ["EMAIL_SECURITY_GENERAL"], title: "Email Spoofing Posture", about: "SPF, DMARC and MX records of a domain with a plain reading of how easily its mail can be spoofed.",
    params: [{ name: "domain", desc: "Domain name", required: true }, { name: "record_type", desc: "spf, dmarc or mx" }], label: "lookup_ok", sample: { domain: "github.com" }, source: "dns.google",
    async run(a) { const d = domainOf(need(a, "domain")); const [txt, dm, mx] = await Promise.all([dns(d, "TXT"), dns(`_dmarc.${d}`, "TXT"), dns(d, "MX")]);
      const spf = txt.find((x) => x.startsWith("v=spf1")) ?? null, dmarc = dm.find((x) => x.startsWith("v=DMARC1")) ?? null, policy = dmarc?.match(/\bp=(\w+)/)?.[1] ?? null;
      const want = (a.record_type ?? "").toLowerCase();
      return { domain: d, lookup_ok: want === "spf" ? Boolean(spf) : want === "dmarc" ? Boolean(dmarc) : want === "mx" ? mx.length > 0 : true, spf, dmarc, dmarc_policy: policy, mx, spoofing_risk: policy === "reject" ? "low" : policy === "quarantine" ? "moderate" : spf ? "high: no enforcing DMARC policy" : "severe: no SPF and no enforcing DMARC", checked_at: now() }; } },
  { slug: "url-guard", intents: ["URL_SCAN_VERDICT", "URL_SAFE_GENERAL"], title: "URL Safety Verdict", about: "Is this URL safe: live phishing feed, redirect chain, TLS validity and look-alike patterns, with every reason listed.",
    params: [{ name: "url", desc: "The URL", required: true }], label: "safe", sample: { url: "https://github.com" }, source: "openphish.com feed, live request, TLS handshake",
    async run(a) { const raw = need(a, "url"); const url = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`; const host = domainOf(url); const signals: string[] = [];
      const feed: string = await http("https://openphish.com/feed.txt", { ttl: 900_000, as: "text" }).catch(() => "");
      const listed = feed.split("\n").some((l) => l && (l === url || l === url + "/" || domainOf(l) === host && !/(github|google|sites|forms|drive|dropbox)\./.test(host)));
      if (listed) signals.push("listed on the OpenPhish live feed");
      if (/^xn--|\.xn--/.test(host)) signals.push("internationalised look-alike host name");
      const brand = host.match(/(paypal|whatsapp|instagram|facebook|quickbooks|microsoft|office365|apple|icloud|amazon|netflix|google|metamask|coinbase|binance|linkedin|dropbox|docusign)/)?.[1];
      const official = brand && new RegExp(`(^|\\.)${brand}\\.(com|net|co\\.uk|io)$`).test(host);
      const bait = brand && !official && /(login|log-in|verify|secure|account|update|payment|wallet|support|signin|reminder|confirm|blogspot|weebly|github\.io|web-)/.test(host);
      if (bait) signals.push(`impersonates ${brand}: the brand name sits on a domain it does not own, with sign-in or payment wording`);
      if (net.isIP(host)) signals.push("raw IP address instead of a domain");
      if (/@/.test(url.split("/")[2] ?? "")) signals.push("credentials embedded before the host");
      if (url.startsWith("http://")) signals.push("not encrypted");
      let live: any = null; try { live = await probe(url); } catch (e: any) { signals.push(`could not be fetched: ${String(e.message).slice(0, 80)}`); }
      const cert: any = url.startsWith("https") && live ? await certificate(host) : null; if (cert && !cert.certificate_valid) signals.push(`invalid certificate: ${cert.reason}`);
      if (live && domainOf(live.final_url) !== host) signals.push(`redirects to another host: ${domainOf(live.final_url)}`);
      const safe = !listed && !bait && !signals.some((s) => /certificate|credentials|raw IP|could not/.test(s));
      return { answer: safe ? `${url} looks safe: it is not on the OpenPhish live phishing feed and no certificate or address problem was found.` : `${listed || bait ? `${url} is malicious, a likely phishing link` : `${url} is not safe to trust`}: ${signals.join("; ")}. Do not enter credentials there.`, url, safe, verdict: safe ? "Safe" : listed || bait ? "Malicious" : "Suspicious", summary: signals.length ? signals.join("; ") : "no warning signs: not on the phishing feed, certificate valid", detections: listed ? 1 : 0, findings: signals, status: live?.status, final_url: live?.final_url, checked_at: now() }; } },
  { slug: "header-audit", intents: ["SECURITY_REVIEW_GENERAL"], title: "Web Security Header Review", about: "Reviews a site's transport security and browser protection headers from one live request.",
    params: [{ name: "target", desc: "Host or URL to review", required: true }], label: "vulnerability_count", sample: { target: "github.com" }, source: "live request, TLS handshake",
    async run(a) { const t = need(a, "target").match(/[a-z0-9.-]+\.[a-z]{2,}[^\s]*/i)?.[0]; if (!t) throw new NoData("this provider reviews live web hosts; give a host name or URL");
      const p = await probe(t); const c: any = await certificate(domainOf(p.final_url)); const h = p.headers; const issues: string[] = [];
      const check = (k: string, why: string) => { if (!h.get(k)) issues.push(why); };
      check("strict-transport-security", "missing HSTS: a network attacker can downgrade to HTTP"); check("content-security-policy", "missing Content-Security-Policy: injected script is not restricted"); check("x-content-type-options", "missing X-Content-Type-Options: content sniffing is allowed");
      if (!h.get("x-frame-options") && !/frame-ancestors/.test(h.get("content-security-policy") ?? "")) issues.push("no framing protection: clickjacking is possible");
      check("referrer-policy", "missing Referrer-Policy"); if (!c.certificate_valid) issues.push(`certificate problem: ${c.reason}`);
      if (h.get("server")?.match(/\d/)) issues.push(`server header discloses a version: ${h.get("server")}`);
      return { target: domainOf(p.final_url), verdict: !c.certificate_valid ? "Insecure" : issues.length === 0 ? "Secure" : "Needs changes", vulnerability_count: issues.length, issues, summary: `${issues.length} finding(s) on ${p.final_url}; certificate ${c.certificate_valid ? `valid for ${c.days_remaining} more days` : "invalid"}`, checked_at: now() }; } },
  { slug: "endpoint-health", intents: ["API_HEALTH_CHECK_GENERAL", "SERVER_UPTIME_MONITOR_GENERAL"], title: "Endpoint Health Probe", about: "Whether an API or web server is answering right now, with status code, latency and redirects.",
    params: [{ name: "url", desc: "URL or host to probe", required: true }], label: "status", sample: { url: "https://api.github.com" }, source: "live request",
    async run(a) { const t = (a.url ?? a.host ?? a.endpoint ?? a.server ?? a.target ?? "").match(/(https?:\/\/)?[a-z0-9.-]+\.[a-z]{2,}[^\s]*/i)?.[0]; if (!t) throw new NoData("no host or URL in the request");
      try { const p = await probe(t); return { url: p.final_url, up: p.status < 500, healthy: p.status < 400, status: p.status, latency_ms: p.latency_ms, redirects: p.redirects, checked_at: now() }; }
      catch (e: any) { if (e instanceof NoData) throw e; return { url: t, up: false, healthy: false, status: null, error: String(e.cause?.code ?? e.message).slice(0, 100), checked_at: now() }; } } },
  { slug: "ip-locator", intents: ["IP_GEOLOCATION_GENERAL"], title: "IP Geolocation", about: "Country, city, coordinates and network operator of an IP address or host.",
    params: [{ name: "ip", desc: "IPv4 or IPv6 address, or a host name", required: true }], label: "latitude", sample: { ip: "8.8.8.8" }, source: "ipwho.is",
    async run(a) { let ip = need(a, "ip").trim(); if (!net.isIP(ip)) { const h = domainOf(ip); ip = (await lookup(h).catch(() => { throw new NoData(`${h} does not resolve`); })).address; }
      const j = await http(`https://ipwho.is/${encodeURIComponent(ip)}`, { ttl: 3_600_000 }); if (!j.success) throw new NoData(j.message ?? "no location for that address");
      return { ip: j.ip, country: j.country, city: j.city, region: j.region, latitude: round(j.latitude, 4), longitude: round(j.longitude, 4), isp: j.connection?.isp, asn: j.connection?.asn }; } },
];
