# Telegraph MCP use

Start with [`claude-code-kotka.md`](claude-code-kotka.md): a mission request made by Claude Code through the official server. The calls below
were made with a small script of our own, which speaks MCP to the same server.

Real questions sent through the official server, `@telegraphprotocol/telegraph-protocol-mcp@2.4.4`, on 29 December 2026. Every call and
reply is in [`calls.jsonl`](calls.jsonl), one JSON object per line, with the payment receipts the network returned. Failed calls are
kept in the file.

The server paid from the escrow of a testnet wallet, `0x6DE4322955939538a65C0d8bDfAE8f9be465eb56`, funded with 3 test USDC on Ethereum
Sepolia. That wallet also registered most of Wharfinger's miners, so a call to a Wharfinger miner is a call from its own operator. Those
lines are labelled `self call` and are not a claim of outside demand.

## Run it again

```bash
MINER_PRIVATE_KEY=0x... node scripts/mcp-evidence.mjs fund
```

```bash
MINER_PRIVATE_KEY=0x... node scripts/mcp-evidence.mjs call telegraph_ask '{"question":"What is the CVSS score of CVE-2021-44228?"}' "cve score"
```

Use a wallet that holds testnet funds only, with a little Sepolia ETH for gas.
