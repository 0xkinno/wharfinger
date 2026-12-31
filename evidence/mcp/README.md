# Telegraph MCP use

Start with [`claude-code-kotka.md`](claude-code-kotka.md): a mission request made by Claude Code through the official server. The calls below
were made with a small script of our own, which speaks MCP to the same server.

Real questions sent through the official server, `@telegraphprotocol/telegraph-protocol-mcp@2.4.4`, on 29 December 2026. Every call and
reply is in [`calls.jsonl`](calls.jsonl), one JSON object per line, with the payment receipts the network returned. Failed calls are
kept in the file.

The server paid from the escrow of a testnet wallet, `0x6DE4322955939538a65C0d8bDfAE8f9be465eb56`, funded with 3 test USDC on Ethereum
Sepolia. That wallet also registered most of Wharfinger's miners, so a call to a Wharfinger miner is a call from its own operator. Those
lines are labelled `self call` and are not a claim of outside demand.

## 30 December

[`self-calls-2026-12-30.jsonl`](self-calls-2026-12-30.jsonl) records calls to Wharfinger's own miners through the same server, all **self calls**.
Four miners answered three different inputs each: `port-queue`, `cve-cvss`, `grammar` and `encyclopedia`. Most other attempts came back
`503, could not route this question now`, with nothing charged; our server logged no request for the ones we checked. Some failed for
reasons on the request side (a missing `intent` or a missing parameter). A second round from 11:00 UTC for the other 38 miners got no
answers. All of these are kept in the file.

```bash
MINER_PRIVATE_KEY=0x... node scripts/mcp-self-use.mjs questions.json
```

## 31 December

[`self-calls-2026-12-31.jsonl`](self-calls-2026-12-31.jsonl): the same four miners (`cve-cvss`, `grammar`, `encyclopedia`, `port-queue`)
again answered three inputs each, so each of the four has answered calls on two UTC dates. These are **self calls** too.
A retry for the other 38 miners the same day got no answers.

## Claude Code, Rotterdam

[`claude-code-rotterdam.md`](claude-code-rotterdam.md): a second Claude Code session on 31 December, four self calls for a demurrage note.
Three were answered (one of those, the grammar check, missed an obvious error) and one would not route.

## Run it again

```bash
MINER_PRIVATE_KEY=0x... node scripts/mcp-evidence.mjs fund
```

```bash
MINER_PRIVATE_KEY=0x... node scripts/mcp-evidence.mjs call telegraph_ask '{"question":"What is the CVSS score of CVE-2021-44228?"}' "cve score"
```

Use a wallet that holds testnet funds only, with a little Sepolia ETH for gas.
