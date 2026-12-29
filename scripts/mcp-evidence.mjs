// Runs real questions through the official Telegraph MCP server over stdio and records what came back.
// Testnet only: the server pays from the escrow of the wallet in MINER_PRIVATE_KEY (Ethereum Sepolia, test USDC).
// Usage: MINER_PRIVATE_KEY=0x... node scripts/mcp-evidence.mjs tools | fund | call <tool> '<json>' [label]
import { spawn } from "node:child_process";
import { appendFileSync, mkdirSync } from "node:fs";
import { createPublicClient, createWalletClient, http, parseAbi, formatUnits } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";

const PACKAGE = "@telegraphprotocol/telegraph-protocol-mcp@2.4.4";
const DIAMOND = "0x72a70e949362670Bf8bceAd24eFC5b8f950aa08b", USDC = "0xcc194e1a843B658526D0D5C431f670028582Ae17";
const key = process.env.MINER_PRIVATE_KEY; if (!key) throw new Error("set MINER_PRIVATE_KEY (a testnet-only wallet)");
const account = privateKeyToAccount(key);
const [command, tool, json, label] = process.argv.slice(2);

async function fund() {
  const transport = http(process.env.SEPOLIA_RPC ?? "https://ethereum-sepolia-rpc.publicnode.com");
  const pub = createPublicClient({ chain: sepolia, transport }), wallet = createWalletClient({ account, chain: sepolia, transport });
  const abi = parseAbi(["function mint(address,uint256)", "function approve(address,uint256) returns (bool)", "function depositUSDC(uint256)", "function balanceOf(address) view returns (uint256)"]);
  const send = async (address, functionName, args) => {
    const { request } = await pub.simulateContract({ account, address, abi, functionName, args });
    const hash = await wallet.writeContract(request); const r = await pub.waitForTransactionReceipt({ hash, timeout: 300_000 });
    if (r.status !== "success") throw new Error(`${functionName} reverted: ${hash}`); console.log(functionName, hash);
  };
  const amount = 3_000_000n; // 3 test USDC
  if ((await pub.readContract({ address: USDC, abi, functionName: "balanceOf", args: [account.address] })) < amount) await send(USDC, "mint", [account.address, amount]);
  await send(USDC, "approve", [DIAMOND, amount]); await send(DIAMOND, "depositUSDC", [amount]);
  console.log(`deposited ${formatUnits(amount, 6)} test USDC into escrow for ${account.address}`);
}

/** A minimal MCP client: JSON-RPC lines over the server's stdin and stdout. */
async function mcp(run) {
  const child = spawn("npx", ["-y", PACKAGE], { env: { ...process.env, TELEGRAPH_PRIVATE_KEY: key, ANJOMAN_API_KEY: "", TELEGRAPH_API_KEY: "", MINER_PRIVATE_KEY: "" }, stdio: ["pipe", "pipe", "inherit"] });
  const waiting = new Map(); let buffer = "", id = 0;
  child.stdout.on("data", (d) => {
    buffer += d;
    for (let i; (i = buffer.indexOf("\n")) >= 0; ) {
      const line = buffer.slice(0, i); buffer = buffer.slice(i + 1);
      try { const m = JSON.parse(line); waiting.get(m.id)?.(m); } catch { /* not a protocol line */ }
    }
  });
  const request = (method, params) => new Promise((resolve, reject) => {
    const n = ++id, timer = setTimeout(() => reject(new Error(`${method} timed out`)), 180_000);
    waiting.set(n, (m) => { clearTimeout(timer); m.error ? reject(new Error(m.error.message)) : resolve(m.result); });
    child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id: n, method, params }) + "\n");
  });
  try {
    await request("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "wharfinger-evidence", version: "1.0.0" } });
    child.stdin.write(JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) + "\n");
    return await run(request);
  } finally { child.kill(); }
}

if (command === "fund") await fund();
else if (command === "tools") await mcp(async (request) => { for (const t of (await request("tools/list", {})).tools) console.log(t.name, JSON.stringify(t.inputSchema.properties ?? {}).slice(0, 500)); });
else if (command === "call") await mcp(async (request) => {
  const args = JSON.parse(json ?? "{}"); const result = await request("tools/call", { name: tool, arguments: args });
  const text = (result.content ?? []).map((c) => c.text ?? "").join("\n");
  console.log(text);
  if (label) { mkdirSync("evidence/mcp", { recursive: true }); appendFileSync("evidence/mcp/calls.jsonl", JSON.stringify({ at: new Date().toISOString(), server: PACKAGE, wallet: account.address, label, tool, arguments: args, isError: Boolean(result.isError), reply: text }) + "\n"); }
});
else console.log("usage: tools | fund | call <tool> '<json>' [label]");
process.exit(0);
