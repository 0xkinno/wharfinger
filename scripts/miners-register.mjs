// Registers the provider suite on the Telegraph diamond (Ethereum Sepolia, test USDC only). Safe to re-run: done entries are skipped.
// Usage: MINER_PRIVATE_KEY=0x... node scripts/miners-register.mjs [--dry] [--only slug,slug]
import { createPublicClient, createWalletClient, http, parseAbi, formatEther, formatUnits } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";

const DIAMOND = "0x72a70e949362670Bf8bceAd24eFC5b8f950aa08b", USDC = "0xcc194e1a843B658526D0D5C431f670028582Ae17";
const RPC = process.env.SEPOLIA_RPC ?? "https://ethereum-sepolia-rpc.publicnode.com", NODE = "https://devnode.telegraphprotocol.com";
const dry = process.argv.includes("--dry"), at = process.argv.indexOf("--only"), only = at < 0 ? null : process.argv[at + 1].split(",");
const key = process.env.MINER_PRIVATE_KEY; if (!key) throw new Error("set MINER_PRIVATE_KEY (a testnet-only wallet)");
const account = privateKeyToAccount(key);
const pub = createPublicClient({ chain: sepolia, transport: http(RPC) }), wallet = createWalletClient({ account, chain: sepolia, transport: http(RPC) });
const abi = parseAbi([
  "function registerMiner(string,bytes32,address,uint256,string[]) returns (uint256)",
  "function updateMiner(uint256,string,bytes32,address,uint256,string[]) returns (uint256)",
  "function quoteMinerBond(uint256) view returns (uint256,uint256)",
  "function approve(address,uint256) returns (bool)", "function mint(address,uint256)",
  "function balanceOf(address) view returns (uint256)", "function allowance(address,address) view returns (uint256)",
]);
const send = async (address, functionName, args) => {
  const { request } = await pub.simulateContract({ account, address, abi, functionName, args });
  const hash = await wallet.writeContract(request); const r = await pub.waitForTransactionReceipt({ hash, timeout: 300_000 });
  if (r.status !== "success") throw new Error(`${functionName} reverted: ${hash}`); return hash;
};
const manifest = JSON.parse(readFileSync("apps/web/public/miner/p2/manifest.json", "utf8"));
const file = "apps/web/public/miner/p2/registrations.json";
const done = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
const todo = manifest.filter((m) => !done[m.slug] && (!only || only.includes(m.slug)));
const eth = await pub.getBalance({ address: account.address });
const intents = manifest.reduce((n, m) => n + m.intents.length, 0); const [, bond] = await pub.readContract({ address: DIAMOND, abi, functionName: "quoteMinerBond", args: [BigInt(intents)] });
console.log(`wallet ${account.address}: ${formatEther(eth)} Sepolia ETH; ${todo.length} to register; bond for all ${intents} intents ${formatUnits(bond, 6)} test USDC`);
if (!eth) throw new Error("send Sepolia ETH for gas to the wallet above");

// Refuse to register a YAML the live site does not serve byte for byte.
for (const m of todo) {
  const served = Buffer.from(await (await fetch(m.yaml_url, { cache: "no-store" })).arrayBuffer());
  if ("0x" + createHash("sha256").update(served).digest("hex") !== m.yaml_hash) throw new Error(`${m.slug}: the deployed YAML differs from the manifest; deploy first`);
}
if (dry) { console.log("dry run: every YAML is live and matches its hash"); process.exit(0); }

const usdc = await pub.readContract({ address: USDC, abi, functionName: "balanceOf", args: [account.address] });
if (usdc < bond) { console.log("minting test USDC"); await send(USDC, "mint", [account.address, bond - usdc + 1_000_000n]); }
if ((await pub.readContract({ address: USDC, abi, functionName: "allowance", args: [account.address, DIAMOND] })) < bond) await send(USDC, "approve", [DIAMOND, bond + 1_000_000n]);
// --update re-submits registrations the node rejected, on the same ids, with the YAML the site serves now.
if (process.argv.includes("--update")) {
  for (const m of manifest.filter((m) => done[m.slug] && (!only || only.includes(m.slug)))) {
    const reg = await (await fetch(`${NODE}/engine/validator/v1/miners/${m.slug}`)).json().catch(() => null);
    const r = reg?.miner;
    // --unapproved also re-submits active registrations that have no approved intent (validation was inconclusive).
    const check = r && r.ActivationStatus === "active" && process.argv.includes("--unapproved") ? await (await fetch(`${NODE}/api/miners/${r.RegistrationID}/validation`)).json().catch(() => null) : null;
    const unapproved = Boolean(check?.intents?.length) && check.intents.every((i) => i.state !== "approved");
    if (!r || (r.ActivationStatus !== "rejected" && !unapproved)) { console.log(`keep ${m.slug}: ${r?.ActivationStatus ?? "not processed yet"}`); continue; }
    const served = Buffer.from(await (await fetch(m.yaml_url, { cache: "no-store" })).arrayBuffer());
    if ("0x" + createHash("sha256").update(served).digest("hex") !== m.yaml_hash) throw new Error(`${m.slug}: deploy first`);
    if (r.YamlHash.replace(/^0x/, "") === m.yaml_hash.slice(2)) { console.log(`keep ${m.slug}: rejected with this same YAML`); continue; }
    try {
      const tx = await send(DIAMOND, "updateMiner", [BigInt(r.RegistrationID), m.yaml_url, m.yaml_hash, account.address, 10_000n, m.intents]);
      done[m.slug] = { ...done[m.slug], registrationId: r.RegistrationID, updateTx: tx, at: new Date().toISOString() }; writeFileSync(file, JSON.stringify(done, null, 2) + "\n");
      console.log(`updated ${m.slug} ${tx}`);
    } catch (e) { console.log(`FAILED ${m.slug}: ${e.shortMessage ?? e.message}`); }
  }
  process.exit(0);
}
for (const m of todo) {
  const live = await (await fetch(`${NODE}/engine/validator/v1/miners/${m.slug}`)).text();
  if (!/not found/i.test(live)) { console.log(`skip ${m.slug}: the slug is already known to the node`); continue; }
  try {
    const tx = await send(DIAMOND, "registerMiner", [m.yaml_url, m.yaml_hash, account.address, 10_000n, m.intents]);
    done[m.slug] = { tx, intents: m.intents, at: new Date().toISOString() }; writeFileSync(file, JSON.stringify(done, null, 2) + "\n");
    console.log(`registered ${m.slug} ${tx}`);
  } catch (e) { console.log(`FAILED ${m.slug}: ${e.shortMessage ?? e.message}`); }
}
console.log(`${Object.keys(done).length} of ${manifest.length} registered`);
