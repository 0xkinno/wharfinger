// Writes one Telegraph miner YAML per capability, plus a manifest with each file's SHA-256. Usage: pnpm exec tsx scripts/miners-yaml.ts
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync, rmSync } from "node:fs";
import { CAPS } from "../packages/miners/src/index.ts";

const BASE = "https://wharfinger-kinnoskis-projects.vercel.app";
const q = (s: string) => JSON.stringify(s); // a JSON string is a valid YAML string
const dir = "apps/web/public/miner/p2";
rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });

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
const manifest = CAPS.map((c) => {
  const slug = `wharfinger-${c.slug}`;
  const text = yaml({ slug, name: `Wharfinger ${c.title}`, about: `${c.about} Source: ${c.source}.`, path: `/${c.slug}`, external: `/api/m/${c.slug}`, intents: c.intents, params: c.params, label: c.label });
  writeFileSync(`${dir}/${slug}.yaml`, text);
  return { slug, intents: c.intents, yaml_url: `${BASE}/miner/p2/${slug}.yaml`, yaml_hash: "0x" + createHash("sha256").update(text).digest("hex") };
});
writeFileSync(`${dir}/manifest.json`, JSON.stringify(manifest, null, 2) + "\n");

// The first miner keeps its slug and registration id; its updated YAML is served from a new path so the registered file never changes.
const port = yaml({ slug: "wharfinger-port-queue", name: "Wharfinger Port Queue",
  about: "Port congestion for ports worldwide. Finnish ports: ships at anchor and their mean wait, from Fintraffic Digitraffic AIS and port calls (CC BY 4.0). Other ports: the last week of port calls against the port's own 90 day norm, from IMF PortWatch, with vessels_waiting left empty because that source does not count it.",
  path: "/port-congestion", external: "/api/miner/port-congestion", intents: ["LIVE_PORT_CONGESTION_GENERAL"], params: [{ name: "port", desc: "Port name or UN/LOCODE, for example Rotterdam, Singapore, NLRTM or Kotka", required: true }], label: "congestion_level" });
writeFileSync("apps/web/public/miner/wharfinger-port-queue-v2.yaml", port);
console.log(`${manifest.length} miner YAMLs in ${dir}; port miner v2 hash 0x${createHash("sha256").update(port).digest("hex")}`);
