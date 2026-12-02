// The release check as a paid service: an agent pays $0.05 in USDC on Monad testnet (x402, hosted facilitator) and gets a screened verdict.
import { x402ResourceServer, HTTPFacilitatorClient } from "@x402/core/server";
import { ExactEvmScheme } from "@x402/evm/exact/server";
import type { Network } from "@x402/core/types";
import { q } from "./db";

export const MONAD: Network = "eip155:10143";
export const MONAD_USDC = "0x534b2f3A21130d7a60830c2Df862319e593943A3";
export const FACILITATOR = "https://x402-facilitator.molandak.org";
export const PRICE_USD = "$0.05"; export const PRICE_UUSDC = 50_000;
export const EXPLORER = "https://testnet.monadexplorer.com/tx/";

export function makeServer() {
  const scheme = new ExactEvmScheme();
  scheme.registerMoneyParser(async (amount: string | number, network: string) => network === MONAD
    ? { amount: Math.round(Number(amount) * 1_000_000).toString(), asset: MONAD_USDC, extra: { name: "USDC", version: "2" } } : null);
  const server = new x402ResourceServer(new HTTPFacilitatorClient({ url: FACILITATOR }));
  server.register(MONAD, scheme);
  // Once the facilitator has settled on Monad, attach the transaction hash to the sale the handler just recorded.
  server.onAfterSettle(async (ctx) => {
    const r: any = ctx.result; if (!r?.success || !r.transaction) return;
    await q("update gate_sales set tx=$1, payer=$2 where id=(select max(id) from gate_sales where tx is null)", [r.transaction, r.payer ?? null]);
  });
  return server;
}
