// Probes how often a clean name is flagged by the routed miner, to document the false-positive rate behind ESCALATE.
import { loadEnv } from "./lib/env.ts";
loadEnv();
const { screenName } = await import("../apps/web/lib/payees.ts");
const name = process.argv[2] ?? "Baltic Port Services Oy"; const n = Number(process.argv[3] ?? 6);
for (let i = 0; i < n; i++) {
  const r = await screenName(name).catch((e: any) => ({ status: "ERR " + e.message }) as any);
  console.log(i, r.status, r.first?.miner ?? "", r.first?.matches?.join("|") ?? "", r.second ? `second ${r.second.miner}:${r.second.matched}` : "");
}
