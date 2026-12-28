// Writes one Telegraph miner YAML per capability, plus a manifest with each file's SHA-256. Usage: pnpm exec tsx scripts/miners-yaml.ts [capability...]
// Name capabilities to rewrite only those: a registered file must keep its bytes, or it no longer matches the hash on chain.
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { CAPS } from "../packages/miners/src/index.ts";

const BASE = "https://wharfinger-kinnoskis-projects.vercel.app";
const NODE = "https://devnode.telegraphprotocol.com";
const getJson = async (u: string) => { const r = await fetch(u, { signal: AbortSignal.timeout(60_000) }); if (!r.ok) throw new Error(`${r.status} ${u}`); return r.json() as Promise<any>; };
const jsonType = (v: unknown) => (v === null ? ["string", "number", "null"] : Array.isArray(v) ? "array" : typeof v);
type P = { name: string; desc: string; required?: boolean; type?: string };
/** The three blocks the node requires. A response field is mapped only when the sample answer really contains it. */
async function contract(endpoint: string, intents: string[], params: P[], sample: Record<string, unknown>) {
  const input_schema = { type: "object", required: params.filter((p) => p.required).map((p) => p.name), properties: Object.fromEntries(params.map((p) => [p.name, { type: p.type ?? "string", description: p.desc }])) };
  const output_schema = { type: "object", properties: Object.fromEntries(Object.entries(sample).filter(([k]) => k !== "sample_request").map(([k, v]) => [k, { type: jsonType(v) }])) };
  const intent_mapping: Record<string, unknown> = {};
  for (const i of intents) {
    const x = await getJson(`${NODE}/engine/v1/intents/${i}`); const def = x.intent ?? x;
    const asked = new Set((def.request?.params ?? []).map((p: any) => p.name));
    const fields = (def.response?.fields ?? []).map((f: any) => f.name).filter((n: string) => n in sample);
    const output = fields.length ? [...new Set([...fields, ...("answer" in sample ? ["answer"] : [])])] : Object.keys(sample).filter((k) => !["source", "sample_request"].includes(k)).slice(0, 4);
    intent_mapping[i] = { endpoint, input: Object.fromEntries(params.filter((p) => p.required || asked.has(p.name)).map((p) => [p.name, asked.has(p.name) ? { from: p.name, how: p.desc } : { how: p.desc }])), output: Object.fromEntries(output.map((n: string) => [n, { path: n }])) };
  }
  return `input_schema: ${JSON.stringify(input_schema)}\noutput_schema: ${JSON.stringify(output_schema)}\nintent_mapping: ${JSON.stringify(intent_mapping)}\n`;
}
const q = (s: string) => JSON.stringify(s); // a JSON string is a valid YAML string
const dir = "apps/web/public/miner/p2";
mkdirSync(dir, { recursive: true });

export function yaml(o: { slug: string; name: string; about: string; path: string; external: string; intents: string[]; params: { name: string; desc: string; required?: boolean; type?: string }[]; label: string }) {
  const group = (required: boolean) => {
    const ps = o.params.filter((p) => Boolean(p.required) === required);
    return ps.length ? `        ${required ? "required" : "optional"}:\n` + ps.map((p) => `          - name: ${p.name}\n            type: ${p.type ?? "string"}\n            intents: ["*"]\n            description: ${q(p.desc)}`).join("\n") + "\n" : "";
  };
  return `version: "1"
kind: miner
slug: ${o.slug}
protocol: generic
name: ${q(o.name)}
description: ${q(o.about)}
base_url: ${BASE}
docs:
  website: ${BASE}
  repository: https://github.com/0xkinno/wharfinger
rate_limit_per_sec: 2
cache_ttl_sec: 60
circuit_threshold: 5
circuit_cooldown_seconds: 30
endpoints:
  - path: ${o.path}
    external_path: ${o.external}
    method: GET
    description: ${q(o.about)}
    intents: [${o.intents.join(", ")}]
    params:
      query:
${group(true)}${group(false)}semantics:
  signal_mapping:
    label_field: ${o.label}
  supported_intents:
${o.intents.map((i) => `    - ${i}`).join("\n")}
`;
}
const manifest: { slug: string; intents: string[]; yaml_url: string; yaml_hash: string }[] = [];
async function main() {
const only = process.argv.slice(2);
if (only.length) manifest.push(...JSON.parse(readFileSync(`${dir}/manifest.json`, "utf8")));
for (const c of CAPS.filter((x) => !only.length || only.includes(x.slug))) {
  const slug = `wharfinger-${c.slug}`;
  const sample = await getJson(`${BASE}/api/m/${c.slug}`);
  const text = yaml({ slug, name: `Wharfinger ${c.title}`, about: `${c.about} Source: ${c.source}.`, path: `/${c.slug}`, external: `/api/m/${c.slug}`, intents: c.intents, params: c.params, label: c.label }) + await contract(`/${c.slug}`, c.intents, c.params, sample);
  writeFileSync(`${dir}/${slug}.yaml`, text);
  const entry = { slug, intents: c.intents, yaml_url: `${BASE}/miner/p2/${slug}.yaml`, yaml_hash: "0x" + createHash("sha256").update(text).digest("hex") };
  const at = manifest.findIndex((m) => m.slug === slug); if (at < 0) manifest.push(entry); else manifest[at] = entry;
}
writeFileSync(`${dir}/manifest.json`, JSON.stringify(manifest, null, 2) + "\n");

if (only.length && !only.includes("port-queue")) return console.log(`rewrote ${only.join(", ")}`);

// The first miner keeps its slug and registration id; its updated YAML is served from a new path so the registered file never changes.
const portParams = [{ name: "port", desc: "Port name or UN/LOCODE, for example Rotterdam, Singapore, NLRTM or Kotka", required: true }];
const port = yaml({ slug: "wharfinger-port-queue", name: "Wharfinger Port Queue",
  about: "Port congestion for ports worldwide. Finnish ports: ships at anchor and their mean wait, from Fintraffic Digitraffic AIS and port calls (CC BY 4.0). Other ports: the last week of port calls against the port's own 90 day norm, from IMF PortWatch, with vessels_waiting left empty because that source does not count it.",
  path: "/port-congestion", external: "/api/miner/port-congestion", intents: ["LIVE_PORT_CONGESTION_GENERAL"], params: portParams, label: "congestion_level" })
  + await contract("/port-congestion", ["LIVE_PORT_CONGESTION_GENERAL"], portParams, { answer: "", port: "FIKTK", vessels_waiting: 0, wait_hours: 0, congestion_level: "low", as_of: "2026-12-28T00:00:00Z" });
writeFileSync("apps/web/public/miner/wharfinger-port-queue-v2.yaml", port);
console.log(`${manifest.length} miner YAMLs in ${dir}; port miner v2 hash 0x${createHash("sha256").update(port).digest("hex")}`);
}
void main();
