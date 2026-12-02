# JUDGE

How to run, check, inspect, break and reproduce Wharfinger. Live app: https://wharfinger-kinnoskis-projects.vercel.app

## Watch first

A 2:50 film of the whole flow: https://youtu.be/gsbLN-knHGU

## In 60 seconds

1. Open `/judge`. Choose a ship that is in port now and press **Buy two answers**. The house key buys on Telegraph testnet; you see
   miner, receipt, signal link and which operators agreed. If the first answer is stale or for the wrong place it is refused and
   re-bought.
2. Open `/statement/iceland-fiktk-preloaded` for a statement built from real answers, with PDF, XLSX and JSON.
3. Open `/desk`, press **Run the desk** on an example: Hunyuan reads the email, Telegraph screens the payee live, the rules decide.
   `/payees` shows the watch list and which payments are held; `/gate` is the Monad ledger of paid checks.
4. Press **Tamper one minute** on `/judge`: a recompute in the browser fails at that line.

## In 3 minutes

4. `/verify/iceland-fiktk-preloaded`: **Recompute in this browser**. It re-runs the laytime engine from the statement's inputs,
   re-derives each signal hash, and fetches each signal from the node to compare.
5. `/voyage/iceland-fiktk-preloaded`: every purchase with operator, source family, cost, latency, three clocks, verdict.
6. `/evidence`: every refusal with its reason, pass rate per miner and per operator.

## In 10 minutes

7. Connect a wallet on Sepolia at `/voyage/new` to fund a voyage (the app mints test USDC if you hold none). Requires the
   deployment to have `DATABASE_URL`, `WATCH_MASTER_MNEMONIC` and `HOUSE_PRIVATE_KEY` (`DEPLOY.md`); otherwise the form says what is missing.
8. Offline reproduction: `pnpm install && pnpm test && pnpm verify examples/statement.sample.json`.
9. Inspect the node yourself: `/api/status`, `https://devnode.telegraphprotocol.com/engine/v1/signal/<hash>` for any signal hash shown.

## Mission acceptance, the five verbs

| Verb | Where |
|---|---|
| Run it | `/judge`, `/voyage/new` |
| Check it | `/statement/<id>`, `/verify/<id>` |
| Inspect it | `/voyage/<id>`, `/evidence`, `/trace`, `SDK_SURFACE.md` |
| Break it | `/judge` failure buttons: wrong place, stale, operators disagree, obedient model, budget drain, tamper |
| Reproduce it | `README.md` "Run it", `TUTORIAL.md` |

## The payee loop

- `/payees`: five suppliers, each screened on Telegraph with a second miner confirming any match. Confirmed match: payments blocked. One miner only: held for evidence. A clear answer older than 24 hours no longer lets a payment through.
- `/desk`: the email only becomes fields; the rules look at the fields and the screening, so a hostile email cannot change the verdict.
- `/gate`: any agent can buy the check over x402 on Monad testnet. `pnpm exec tsx scripts/monad-buyer.ts "Name"` makes a real sale; the ledger links each transaction.
- Loose name matching is real: Iceland Shipping Agency and Baltic Port Services are flagged by one miner and refused by the second. They show as unconfirmed, held for a person, not blocked.

## What not to expect

Hourly rain observations, independent corroboration of position beyond the upstream feed, a Kotka port queue, chart-derived port
limits, mainnet. Each is stated in the README and `PLATFORM_PROBE.md`. The budget-drain button reads a recorded run; if none is
recorded yet it says so.
