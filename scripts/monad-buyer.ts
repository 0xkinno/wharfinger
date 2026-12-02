// A buyer agent: pays $0.05 USDC on Monad testnet (x402, gasless for the buyer) for a Wharfinger release check.
// Usage: pnpm exec tsx scripts/monad-buyer.ts "Rosoboronexport" [baseUrl]
import { privateKeyToAccount } from "viem/accounts";
import { x402Client } from "@x402/core/client";
import { ExactEvmScheme } from "@x402/evm";
import { wrapFetchWithPayment, decodePaymentResponseHeader } from "@x402/fetch";
import { loadEnv } from "./lib/env.ts";
loadEnv();
const payee = process.argv[2] ?? "Baltic Port Services Oy"; const base = process.argv[3] ?? "https://wharfinger-kinnoskis-projects.vercel.app";
const acct = privateKeyToAccount(process.env.MONAD_BUYER_KEY as `0x${string}`);
const client = new x402Client().register("eip155:10143", new ExactEvmScheme(acct));
const pay = wrapFetchWithPayment(fetch, client);
const r = await pay(`${base}/api/gate/check?payee=${encodeURIComponent(payee)}`);
console.log("status", r.status);
const h = r.headers.get("payment-response") ?? r.headers.get("x-payment-response");
if (h) console.log("settlement", JSON.stringify(decodePaymentResponseHeader(h)));
console.log(JSON.stringify(await r.json(), null, 1).slice(0, 1500));
