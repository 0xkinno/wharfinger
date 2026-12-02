// Creates two throwaway Monad testnet wallets in .env.local: a buyer (an agent that pays for checks) and a seller (receives the payments).
// Prints addresses only. Usage: pnpm exec tsx scripts/gen-monad-wallets.ts
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { loadEnv, setEnvVar } from "./lib/env.ts";
loadEnv();
for (const name of ["MONAD_BUYER_KEY", "MONAD_SELLER_KEY"]) { if (!process.env[name]) { const k = generatePrivateKey(); setEnvVar(name, k); process.env[name] = k; } console.log(name.replace("_KEY", "").toLowerCase(), privateKeyToAccount(process.env[name] as `0x${string}`).address); }
