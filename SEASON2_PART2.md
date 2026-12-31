# Season II Part 2: every Miner service and its validation

Read from the Telegraph testnet node on 31 December 2026 21:33 UTC by `scripts/season-table.py`. **41 services have at least one approved Miner-Intent pair**, out of 60 registered.
A pair that is rejected or inconclusive is not claimed in any entry.

Each service is served at `https://wharfinger-kinnoskis-projects.vercel.app/api/m/<service>` and described by `apps/web/public/miner/p2/wharfinger-<service>.yaml`.

## Asset management

| Service | Registration | Intent | Graded answers passed | State |
|---|---|---|---|---|
| `asset-fundamentals` | 7451 | `FINANCIAL_DATA_GENERAL` | not graded | inconclusive |

## Autonomous systems

| Service | Registration | Intent | Graded answers passed | State |
|---|---|---|---|---|
| `cve-cvss` | 7463 | `CVE_LOOKUP_CVSS` | 3 of 3 | approved |
| `dns-records` | 7466 | `DNS_RECORD_LOOKUP_GENERAL` | 3 of 4 | approved |
| `endpoint-health` | 7470 | `API_HEALTH_CHECK_GENERAL` | 2 of 3 | approved |
| `endpoint-health` | 7470 | `SERVER_UPTIME_MONITOR_GENERAL` | 3 of 3 | approved |
| `exploit-triage` | 7464 | `VULNERABILITY_TRIAGE_GENERAL` | 3 of 5 | approved |
| `file-hash` | 7616 | `MALWARE_DETECTION_HASH` | 2 of 2 | approved |
| `ip-locator` | 7471 | `IP_GEOLOCATION_GENERAL` | 3 of 5 | approved |
| `page-extract` | 7620 | `CONTENT_EXTRACTION_GENERAL` | 5 of 5 | approved |
| `tls-verify` | 7465 | `SSL_VERIFICATION_CERT` | 1 of 1 | approved |
| `header-audit` | 7469 | `SECURITY_REVIEW_GENERAL` | not graded | inconclusive |
| `ip-reputation` | 7615 | `THREAT_IP_REPUTATION_GENERAL` | 0 of 5 | rejected |
| `port-exposure` | 7617 | `PORT_SCAN_AUDIT_GENERAL` | 0 of 3 | rejected |

## Business commerce

| Service | Registration | Intent | Graded answers passed | State |
|---|---|---|---|---|
| `company-profile` | 7630 | `B2B_IDENTITY_ENRICHMENT_GENERAL` | 3 of 5 | approved |
| `currency-convert` | 7448 | `CURRENCY_EXCHANGE_CONVERT` | 2 of 2 | approved |
| `lei-registry` | 7479 | `CORPORATE_REGISTRY_LOOKUP_GENERAL` | 4 of 5 | approved |
| `mail-auth` | 7467 | `EMAIL_SECURITY_GENERAL` | 3 of 5 | approved |
| `vat-check` | 7480 | `VENDOR_VERIFY_GENERAL` | not graded | inconclusive |

## Commodities

| Service | Registration | Intent | Graded answers passed | State |
|---|---|---|---|---|
| `delay-risk` | 7622 | `SHIPMENT_DELAY_RISK_GENERAL` | 3 of 3 | approved |
| `port-congestion` | 7600 | `LIVE_PORT_CONGESTION_GENERAL` | 4 of 4 | approved |
| `storm-watch` | 7475 | `STORM_ALERT_GENERAL` | 3 of 4 | approved |
| `vessel-position` | 7624 | `VESSEL_TELEMETRY_VERIFY_GENERAL` | not graded | inconclusive |

## Conflict intelligence

| Service | Registration | Intent | Graded answers passed | State |
|---|---|---|---|---|
| `market-outcome` | 7621 | `EVENT_OUTCOME_RESOLUTION_GENERAL` | 1 of 5 | rejected |

## Consumer automation

| Service | Registration | Intent | Graded answers passed | State |
|---|---|---|---|---|
| `road-eta` | 7477 | `ROUTE_ETA_GENERAL` | 3 of 5 | approved |
| `travel-status` | 7623 | `TRAVEL_DISRUPTION_GENERAL` | 2 of 3 | approved |

## Consumer platform

| Service | Registration | Intent | Graded answers passed | State |
|---|---|---|---|---|
| `url-guard` | 7468 | `URL_SCAN_VERDICT` | 1 of 1 | approved |
| `url-guard` | 7468 | `URL_SAFE_GENERAL` | 2 of 3 | approved |
| `domain-age` | 7632 | `FRAUD_RISK_GENERAL` | not graded | inconclusive |
| `match-score` | 7610 | `SPORTS_SCORE_GENERAL` | 0 of 5 | rejected |

## Exchange

| Service | Registration | Intent | Graded answers passed | State |
|---|---|---|---|---|
| `crypto-spot` | 7446 | `CRYPTO_PRICE_USD` | 2 of 2 | approved |
| `swap-quote` | 7455 | `OPTIMAL_EXECUTION_ROUTE_GENERAL` | 0 of 5 | rejected |

## Healthcare life sciences

| Service | Registration | Intent | Graded answers passed | State |
|---|---|---|---|---|
| `biomed-research` | 7629 | `RESEARCH_QUERY_GENERAL` | 4 of 5 | approved |
| `air-watch` | 7476 | `AIR_QUALITY_INDEX_GENERAL` | 1 of 5 | rejected |

## Institutional markets

| Service | Registration | Intent | Graded answers passed | State |
|---|---|---|---|---|
| `unemployment` | 7450 | `MACRO_ECONOMIC_INDICATOR_GENERAL` | 4 of 4 | approved |
| `policy-rates` | 7449 | `LOAN_INTEREST_RATE_QUOTE_GENERAL` | not graded | inconclusive |

## Legal

| Service | Registration | Intent | Graded answers passed | State |
|---|---|---|---|---|
| `filing-monitor` | 7611 | `REGULATORY_FILING_MONITOR_GENERAL` | 3 of 5 | approved |
| `sdn-screen` | 7481 | `SANCTIONS_SCREENING_MATCH_GENERAL` | 4 of 5 | approved |

## Mining and power

| Service | Registration | Intent | Graded answers passed | State |
|---|---|---|---|---|
| `btc-hashprice` | 7456 | `MINING_HASHPRICE_VERIFY_GENERAL` | 2 of 3 | approved |
| `power-price` | 7612 | `GRID_POWER_PRICE_GENERAL` | 3 of 5 | approved |
| `validator-balance` | 7462 | `VALIDATOR_PERFORMANCE_VERIFY_GENERAL` | 3 of 4 | approved |

## Personal agent

| Service | Registration | Intent | Graded answers passed | State |
|---|---|---|---|---|
| `encyclopedia` | 7628 | `QUESTION_ANSWERING_GENERAL` | 4 of 5 | approved |
| `grammar` | 7619 | `GRAMMAR_SPELL_CHECK_GENERAL` | 5 of 5 | approved |
| `temperature-now` | 7472 | `WEATHER_CHECK_TEMPERATURE` | 3 of 3 | approved |
| `translate` | 7618 | `LANGUAGE_TRANSLATION_GENERAL` | 3 of 5 | approved |

## Resources and agriculture

| Service | Registration | Intent | Graded answers passed | State |
|---|---|---|---|---|
| `forecast-window` | 7473 | `WEATHER_FORECAST_GENERAL` | 3 of 5 | approved |
| `weather-record` | 7474 | `WEATHER_FORECAST_VERIFY_GENERAL` | 3 of 3 | approved |
| `sensor-reading` | 7625 | `SENSOR_TELEMETRY_VERIFY_GENERAL` | 0 of 3 | rejected |

## Science engineering

| Service | Registration | Intent | Graded answers passed | State |
|---|---|---|---|---|
| `paper-search` | 7478 | `ACADEMIC_SEARCH_GENERAL` | 3 of 5 | approved |

## Stablecoin

| Service | Registration | Intent | Graded answers passed | State |
|---|---|---|---|---|
| `fx-reference` | 7447 | `FX_NOW_EUR` | 1 of 1 | approved |
| `fx-reference` | 7447 | `FX_NOW_CAD` | 1 of 1 | approved |
| `fx-reference` | 7447 | `FX_NOW_SEK` | 1 of 1 | approved |

## Web3 defi

| Service | Registration | Intent | Graded answers passed | State |
|---|---|---|---|---|
| `defi-yields` | 7453 | `CRYPTO_YIELD_RATE_GENERAL` | 3 of 4 | approved |
| `gas-oracle` | 7457 | `GAS_PRICE_GENERAL` | 3 of 5 | approved |
| `historic-balance` | 7461 | `ONCHAIN_METRIC_VERIFY_GENERAL` | 4 of 4 | approved |
| `holder-count` | 7613 | `TOKEN_HOLDER_COUNT_GENERAL` | 2 of 3 | approved |
| `token-supply` | 7458 | `TOKEN_TOTAL_SUPPLY_VERIFY_GENERAL` | 4 of 5 | approved |
| `tx-inspector` | 7460 | `ONCHAIN_TX_LOOKUP_GENERAL` | 2 of 3 | approved |
| `wallet-balance` | 7459 | `WALLET_BALANCE_CHECK_GENERAL` | 4 of 5 | approved |
| `chain-presence` | 7631 | `CROSS_CHAIN_STATE_VERIFY_GENERAL` | 0 of 3 | rejected |
| `contract-check` | 7627 | `SMART_CONTRACT_AUDIT_GENERAL` | not graded | inconclusive |
| `defi-tvl` | 7452 | `TVL_LOOKUP_GENERAL` | 2 of 5 | rejected |
| `dex-liquidity` | 7454 | `LIQUIDITY_DEPTH_VERIFY_GENERAL` | not graded | inconclusive |
| `transfer-proof` | 7626 | `CRYPTO_TRANSFER_VERIFY_GENERAL` | 1 of 4 | rejected |
| `tx-risk` | 7614 | `TRANSACTION_RISK_GENERAL` | not graded | inconclusive |
