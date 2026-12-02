// Seeds the payee watch with a small illustrative list (idempotent) and screens it once. Usage: NODE_USE_ENV_PROXY=1 pnpm exec tsx scripts/seed-payees.ts
import { loadEnv } from "./lib/env.ts";
loadEnv();
const { q, ensureReady } = await import("../apps/web/lib/db.ts"); const { scanAll } = await import("../apps/web/lib/payees.ts");
await ensureReady();
const payees: [string, string][] = [["Nordic Bulk Owners Oy", "Shipowner, the demurrage payee (illustrative)"], ["Baltic Port Services Oy", "Port dues and agency (illustrative)"], ["Sovcomflot", "Charter hire balance; a public sanctions-list entry"], ["Rosoboronexport", "A public sanctions-list entry, used to prove the hold"], ["Iceland Shipping Agency", "Name close to a person on a list: tests the single-miner match"]];
for (const [n, note] of payees) await q("insert into watch_payees (name, note) values ($1,$2) on conflict (name) do nothing", [n, note]);
const pay: [string, string, number, string, string][] = [["INV-2201", "Demurrage, MV Iceland, Kotka", 4_500_000_000, "2026-12-05", "Nordic Bulk Owners Oy"], ["INV-2202", "Port dues, Kotka", 12_300_000_000, "2026-12-06", "Baltic Port Services Oy"], ["INV-2203", "Charter hire balance", 128_400_000_000, "2026-12-07", "Sovcomflot"], ["INV-2204", "Cargo handling", 33_900_000_000, "2026-12-08", "Rosoboronexport"], ["INV-2205", "Agency fees, Helsinki", 2_750_000_000, "2026-12-09", "Iceland Shipping Agency"]];
for (const [ref, d, amt, due, name] of pay) await q("insert into watch_payments (payee_id, reference, description, amount_uusdc, due_on) select id,$1,$2,$3,$4 from watch_payees where name=$5 on conflict (reference) do nothing", [ref, d, amt, due, name]);
console.log(JSON.stringify(await scanAll(), null, 1));
