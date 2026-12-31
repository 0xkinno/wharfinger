# Wharfinger miners (Telegraph providers)

Wharfinger runs two kinds of Telegraph provider from the same deployment as the app: the port miner it started with, and a suite of 59
single-capability services added in Season II Part 2. All are keyless and read a public source at the moment they are asked.

## The suite

| | |
|---|---|
| Try them | https://wharfinger-kinnoskis-projects.vercel.app/miners |
| Endpoint | `GET /api/m/<capability>?<parameters>` |
| Descriptors | `apps/web/public/miner/p2/`, one YAML per service, with SHA-256 hashes in `manifest.json` |
| Code | `packages/miners/src/` |
| Live check | `pnpm exec tsx scripts/miners-check.ts` calls every capability against its source |
| Registration | `node scripts/miners-register.mjs` (`--dry` first), recorded in `registrations.json` |

Each service answers one capability no other service in the suite answers. A service with several intents (FX quoted per US dollar, for
example) is still one service. An input the source cannot answer returns `found: false` with the reason. A source failure returns 502.
Web probes go only to public addresses.

Validation results for every service are in [`SEASON2_PART2.md`](SEASON2_PART2.md), regenerated with `python3 scripts/season-table.py`.

## The port miner

| | |
|---|---|
| Slug and registration id | `wharfinger-port-queue`, `6202` |
| Intent | `LIVE_PORT_CONGESTION_GENERAL` |
| Endpoint | `GET /api/miner/port-congestion?port=<name or LOCODE>` |
| Registered descriptor | `/miner/wharfinger-port-queue.yaml`, hash `0xbf5aeddae01947595317c797ba5b56e0d44e1325ad45a7d36b1b8fafecf382c3` (never edited) |
| Updated descriptor | `/miner/wharfinger-port-queue-v2.yaml`, used by `updateMiner` |

The same port service is also registered as `wharfinger-port-congestion` (`/miner/p2/wharfinger-port-congestion.yaml`) from the suite's
testnet wallet, `0x6DE4322955939538a65C0d8bDfAE8f9be465eb56`. Registration 6202 belongs to a wallet created by an Anjoman email sign-up,
whose key its owner does not hold, so it cannot be updated or requalified and stays disqualified. Count the two as one service.

Finnish ports get a real anchorage queue from Fintraffic Digitraffic AIS and port calls (CC BY 4.0). Every other port gets its last week of
port calls against its own 90 day norm from IMF PortWatch. PortWatch does not count ships at anchor, so `vessels_waiting` and
`wait_hours` are empty there. The reading comes from a snapshot built by `scripts/portwatch-snapshot.py` (2,071 ports, read from the PortWatch files on the Humanitarian Data Exchange), and `as_of` states how old it is.

## What went wrong the first time
The port miner was disqualified on Telegraph testnet. It was asked, failed two retry probes and was left permanently disqualified. It
served Finnish ports only and answered 404 for everything else. A 404 scores zero but does not by itself disqualify, so the first failures
were most likely it being unreachable or returning 502; the logs from that time are gone. Now it covers ports worldwide, and it falls back
to the snapshot when the live Finnish feed fails.

## Limits, stated
The anchorage radius and port centres are a labelled draft, not chart anchorage limits. Other miners read some of the same public sources,
so these are competing implementations, not independent ones. Screening covers the US OFAC SDN list only. Road times are free flow,
without live traffic.
