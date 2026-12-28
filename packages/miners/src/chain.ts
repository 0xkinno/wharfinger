// On-chain reads over public RPC.
import { rpc, chainOf, need, now, usdPrice, http, NoData, type Cap } from "./kit.ts";

const addrOf = (s: string) => { const m = s.match(/0x[0-9a-fA-F]{40}/)?.[0]; if (!m) throw new NoData(`no address in ${s}`); return m; };
const units = (v: bigint, d: number) => Number(v / 10n ** BigInt(d)) + Number(v % 10n ** BigInt(d)) / 10 ** d;
const TOKENS: Record<string, Record<string, string>> = {
  ethereum: { USDC: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48", USDT: "0xdAC17F958D2ee523a2206206994597C13D831ec7", DAI: "0x6B175474E89094C44Da98b954EedeAC495271d0F", WETH: "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2", WBTC: "0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599", LINK: "0x514910771AF9Ca656af840dff83E8264EcF986CA", UNI: "0x1f9840a85d5aF5bf1D1762F925BDADdC4201F984", SHIB: "0x95aD61b0a150d79219dCF64E1E6Cc01f0B64C4cE", PEPE: "0x6982508145454Ce325dDbE47a25d4ec3d2311933", AAVE: "0x7Fc66500c84A76Ad7e9c93437bFc5Ac33E2DDaE9", STETH: "0xae7ab96520DE3A18E5e111B5EaAb095312D7fE84", PYUSD: "0x6c3ea9036406852006290770BEdFcAbA0e23A0e8" },
  base: { USDC: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", WETH: "0x4200000000000000000000000000000000000006" },
  arbitrum: { USDC: "0xaf88d065e77c8cC2239327C5EDb3A432268e5831", USDT: "0xFd086bC7CD5C481DCC9C85ebE478A1C0b69FCbb9", WETH: "0x82aF49447D8a07e3bd95BD0d56f35241523fBab1", ARB: "0x912CE59144191C1204E64559FE8253a0e49E6548" },
  polygon: { USDC: "0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359", USDT: "0xc2132D05D31c914a87C6611C10748AEb04B58e8F" },
  optimism: { USDC: "0x0b2C639c533813f4Aa9D7837CAf62653d097Ff85", OP: "0x4200000000000000000000000000000000000042" },
  bsc: { USDC: "0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d", USDT: "0x55d398326f99059fF775485246999027B3197955" },
};
/** "USDC on base" or a bare contract address. */
async function token(text: string, chainHint?: string) {
  const chain = chainOf(chainHint ?? (/\b(base|arbitrum|polygon|optimism|bsc|bnb|avalanche)\b/i.exec(text)?.[1] ?? "ethereum")).name;
  const words = text.toUpperCase().split(/[^A-Z0-9]+/);
  let address = text.match(/0x[0-9a-fA-F]{40}/)?.[0] ?? Object.entries(TOKENS[chain] ?? {}).find(([s]) => words.includes(s))?.[1];
  if (!address) { const list = await http("https://tokens.uniswap.org", { ttl: 86_400_000 }); const id = chainOf(chain).id;
    address = (list.tokens as any[]).find((t) => t.chainId === id && words.includes(t.symbol.toUpperCase()))?.address; }
  if (!address) throw new NoData(`unknown token ${text} on ${chain}; pass the contract address`);
  return { chain, address };
}
const call = (chain: string, to: string, data: string) => rpc(chain, "eth_call", [{ to, data }, "latest"]);
const decimalsOf = async (chain: string, t: string) => Number(BigInt(await call(chain, t, "0x313ce567")));
const symbolOf = async (chain: string, t: string) => { const r: string = await call(chain, t, "0x95d89b41"); const hex = r.length > 130 ? r.slice(130) : r.slice(2); return Buffer.from(hex, "hex").toString().replace(/[^\x20-\x7e]/g, "").trim(); };

export const CHAIN: Cap[] = [
  { slug: "gas-oracle", intents: ["GAS_PRICE_GENERAL"], title: "EVM Gas Price", about: "Current gas price in gwei and the US dollar cost of a plain transfer, on seven EVM chains.",
    params: [{ name: "chain", desc: "Blockchain network, e.g. ethereum", required: true }], label: "gas_price_gwei", sample: { chain: "ethereum" }, source: "public JSON-RPC, Coinbase spot",
    async run(a) { const c = chainOf(a.chain); const wei = BigInt(await rpc(c.name, "eth_gasPrice", [])); const gwei = Number(wei) / 1e9;
      return { chain: c.name, gas_price_gwei: gwei, transfer_fee_usd: (gwei * 1e-9) * 21000 * (await usdPrice(c.price)), as_of: now() }; } },
  { slug: "token-supply", intents: ["TOKEN_TOTAL_SUPPLY_VERIFY_GENERAL"], title: "Token Total Supply", about: "Current total supply of an ERC-20 token, decimals applied, read from the contract.",
    params: [{ name: "token", desc: "Token symbol or contract address, and its chain", required: true }], label: "total_supply", sample: { token: "USDC on ethereum" }, source: "public JSON-RPC (totalSupply)",
    async run(a) { const t = await token(need(a, "token"), a.chain); const d = await decimalsOf(t.chain, t.address); const raw = BigInt(await call(t.chain, t.address, "0x18160ddd"));
      const sym = await symbolOf(t.chain, t.address); return { answer: `The total supply of ${sym} on ${t.chain} is ${units(raw, d)} tokens.`, token: sym, token_address: t.address, chain: t.chain, total_supply: units(raw, d), as_of: now() }; } },
  { slug: "wallet-balance", intents: ["WALLET_BALANCE_CHECK_GENERAL"], title: "Wallet Balance", about: "Native coin or ERC-20 balance of an address on seven EVM chains.",
    params: [{ name: "address", desc: "Wallet address", required: true }, { name: "chain", desc: "Chain, default ethereum" }, { name: "token", desc: "Token symbol or contract; native coin when absent" }],
    label: "balance", sample: { address: "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045", chain: "ethereum" }, source: "public JSON-RPC",
    async run(a) { const who = addrOf(need(a, "address")); const c = chainOf(a.chain);
      if (a.token && !new RegExp(`^(${c.coin}|native)$`, "i").test(a.token.trim())) { const t = await token(a.token, c.name); const d = await decimalsOf(t.chain, t.address); const raw = BigInt(await call(t.chain, t.address, "0x70a08231" + who.slice(2).padStart(64, "0")));
        const sym = await symbolOf(t.chain, t.address); return { answer: `Address ${who} holds ${units(raw, d)} ${sym} on ${c.name}.`, address: who, chain: c.name, balance: units(raw, d), token_symbol: sym, as_of: now() }; }
      const bal = units(BigInt(await rpc(c.name, "eth_getBalance", [who, "latest"])), 18); return { answer: `Address ${who} holds ${bal} ${c.coin} on ${c.name}.`, address: who, chain: c.name, balance: bal, token_symbol: c.coin, as_of: now() }; } },
  { slug: "tx-inspector", intents: ["ONCHAIN_TX_LOOKUP_GENERAL"], title: "Transaction Lookup", about: "Status, parties, block and value of an EVM transaction hash.",
    params: [{ name: "tx_hash", desc: "Transaction hash", required: true }, { name: "chain", desc: "Chain, default ethereum" }], label: "block_number",
    sample: { tx_hash: "0x5c504ed432cb51138bcf09aa5e8a410dd4a1e204ef84bfed1be16dfba1b22060", chain: "ethereum" }, source: "public JSON-RPC",
    async run(a) { const h = need(a, "tx_hash").match(/0x[0-9a-fA-F]{64}/)?.[0]; if (!h) throw new NoData("not a transaction hash"); const c = chainOf(a.chain).name;
      const tx = await rpc(c, "eth_getTransactionByHash", [h]); if (!tx) return { tx_hash: h, chain: c, status: "not_found" };
      const r = await rpc(c, "eth_getTransactionReceipt", [h]);
      const status = r ? (r.status === "0x0" ? "reverted" : "confirmed") : "pending";
      return { tx_hash: h, chain: c, status, from: tx.from, to: tx.to, block_number: tx.blockNumber ? Number(tx.blockNumber) : null, value_eth: units(BigInt(tx.value), 18) }; } },
  { slug: "historic-balance", intents: ["ONCHAIN_METRIC_VERIFY_GENERAL"], title: "Balance At Block", about: "Native coin balance of an address at an exact past block, in gwei, from an archive node.",
    params: [{ name: "address", desc: "Wallet address", required: true }, { name: "block", desc: "Block number to read the balance at", type: "integer", required: true }, { name: "chain", desc: "ethereum, polygon or arbitrum" }, { name: "metric", desc: "balance" }],
    label: "balance_gwei", sample: { address: "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045", block: "21000000", chain: "ethereum" }, source: "public archive JSON-RPC",
    async run(a) { const who = addrOf(need(a, "address")); const block = Number(need(a, "block").replace(/[, ]/g, "")); const c = chainOf(a.chain).name; const tag = "0x" + block.toString(16);
      const bal = BigInt(await rpc(c, "eth_getBalance", [who, tag], 86_400_000)); const n = BigInt(await rpc(c, "eth_getTransactionCount", [who, tag], 86_400_000));
      return { address: who, block: String(block), chain: c, balance_gwei: units(bal, 9), tx_count: Number(n) }; } },
  { slug: "validator-balance", intents: ["VALIDATOR_PERFORMANCE_VERIFY_GENERAL"], title: "Beacon Validator State", about: "Effective balance and status of an Ethereum beacon chain validator.",
    params: [{ name: "validator_index", desc: "Validator index", type: "integer", required: true }], label: "effective_balance", sample: { validator_index: "1" }, source: "ethereum-beacon-api.publicnode.com",
    async run(a) { const i = Number(need(a, "validator_index").match(/\d+/)?.[0]); const j = await http(`https://ethereum-beacon-api.publicnode.com/eth/v1/beacon/states/head/validators/${i}`, { ttl: 60_000 });
      return { validator_index: i, effective_balance: Number(j.data.validator.effective_balance), balance_gwei: Number(j.data.balance), status: j.data.status, slashed: j.data.validator.slashed, as_of: now() }; } },
];
