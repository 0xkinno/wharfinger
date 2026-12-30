// Calls our own approved miners through the official Telegraph MCP server: three different questions each, paid from
// testnet escrow. These are self calls, labelled as such, and are not a claim of outside demand.
// Usage: MINER_PRIVATE_KEY=0x... node scripts/mcp-self-use.mjs <questions.json> [--only slug,slug]
import { spawn } from "node:child_process";
import { appendFileSync, mkdirSync, readFileSync } from "node:fs";
import { privateKeyToAccount } from "viem/accounts";

const PACKAGE = "@telegraphprotocol/telegraph-protocol-mcp@2.4.4";
const key = process.env.MINER_PRIVATE_KEY; if (!key) throw new Error("set MINER_PRIVATE_KEY (a testnet-only wallet)");
const wallet = privateKeyToAccount(key).address;
const file = process.argv[2], only = process.argv.includes("--only") ? process.argv[process.argv.indexOf("--only") + 1].split(",") : null;
const questions = JSON.parse(readFileSync(file, "utf8"));

const child = spawn("npx", ["-y", PACKAGE], { env: { ...process.env, TELEGRAPH_PRIVATE_KEY: key, ANJOMAN_API_KEY: "", TELEGRAPH_API_KEY: "", MINER_PRIVATE_KEY: "" }, stdio: ["pipe", "pipe", "ignore"] });
const waiting = new Map(); let buffer = "", id = 0;
child.stdout.on("data", (d) => {
  buffer += d;
  for (let i; (i = buffer.indexOf("\n")) >= 0; ) { const line = buffer.slice(0, i); buffer = buffer.slice(i + 1); try { const m = JSON.parse(line); waiting.get(m.id)?.(m); } catch { /* not a protocol line */ } }
});
const request = (method, params) => new Promise((resolve, reject) => {
  const n = ++id, timer = setTimeout(() => reject(new Error(`${method} timed out`)), 120_000);
  waiting.set(n, (m) => { clearTimeout(timer); m.error ? reject(new Error(m.error.message)) : resolve(m.result); });
  child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id: n, method, params }) + "\n");
});
await request("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "wharfinger-evidence", version: "1.0.0" } });
child.stdin.write(JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) + "\n");

mkdirSync("evidence/mcp", { recursive: true });
const day = new Date().toISOString().slice(0, 10); let ok = 0, bad = 0;
for (const [slug, list] of Object.entries(questions)) {
  if (only && !only.includes(slug)) continue;
  const miner = `wharfinger-${slug}`; const marks = [];
  for (const item of list) {
    const { question, intent, params } = typeof item === "string" ? { question: item } : item;
    let text = "", isError = true;
    for (let i = 0; i < 3 && isError; i++) { // the node answers 503 and charges nothing when it cannot route; wait and ask again
      if (i) await new Promise((r) => setTimeout(r, 20_000));
      try { const r = await request("tools/call", { name: "telegraph_ask_miner", arguments: { miner, question, intent, params } }); text = (r.content ?? []).map((c) => c.text ?? "").join("\n"); isError = Boolean(r.isError); }
      catch (e) { text = String(e.message); }
      if (!/"status": 503/.test(text)) break;
    }
    let reply; try { reply = JSON.parse(text); } catch { reply = text; }
    appendFileSync(`evidence/mcp/self-calls-${day}.jsonl`, JSON.stringify({ at: new Date().toISOString(), server: PACKAGE, wallet, label: "self call: our own miner", miner, question, intent, params, isError, reply }) + "\n");
    isError ? bad++ : ok++; marks.push(isError ? `error ${text.replace(/\s+/g, " ").slice(0, 140)}` : "ok");
  }
  console.log(slug, marks.join(" | "));
}
console.log(`answered ${ok}, errors ${bad}`); child.kill(); process.exit(0);
