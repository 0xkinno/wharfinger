// One plain sentence stating what each answer found, built only from the values in that answer.
type B = Record<string, any>;
const usd = (n: number) => `$${Number(n).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
export const SAY: Record<string, (b: B) => string> = {
  "crypto-spot": (b) => `${b.symbol} trades at ${usd(b.price_usd)} right now.`,
  "fx-reference": (b) => `One US dollar buys ${b.rate} ${b.currency} (ECB reference rate of ${b.reference_date}).`,
  "currency-convert": (b) => `${b.amount} ${b.from_currency} converts to ${b.converted_amount} ${b.to_currency} at the ECB rate of ${b.reference_date}.`,
  "policy-rates": (b) => `The ${b.rate} rate is ${b.rate_pct}% as published for ${b.effective_date}.`,
  "asset-fundamentals": (b) => `${b.asset} has a market capitalisation of ${usd(b.market_cap_usd)} and 24 hour volume of ${usd(b.volume_24h_usd)}.`,
  "dex-liquidity": (b) => `The ${b.pool} pool on ${b.chain} (${b.dex}) holds ${usd(b.liquidity_usd)} of liquidity.`,
  "btc-hashprice": (b) => `At Bitcoin block ${b.block_height} the hashprice was ${b.hashprice_sats_per_ph_day} sats per PH/s per day.`,
  "gas-oracle": (b) => `Gas on ${b.chain} is ${b.gas_price_gwei} gwei, so a plain transfer costs about $${Number(b.transfer_fee_usd).toPrecision(3)}.`,
  "tx-inspector": (b) => (b.status === "not_found" ? `Transaction ${b.tx_hash} was not found on ${b.chain}.` : `Transaction ${b.tx_hash} on ${b.chain} is ${b.status}${b.block_number ? ` in block ${b.block_number}` : ""}, from ${b.from} to ${b.to}, value ${b.value_eth} in the native coin.`),
  "historic-balance": (b) => `At block ${b.block} on ${b.chain}, ${b.address} held ${b.balance_gwei} gwei.`,
  "validator-balance": (b) => `Validator ${b.validator_index} has an effective balance of ${b.effective_balance} gwei and is ${b.status}.`,
  "cve-cvss": (b) => `${b.cve_id} has a CVSS score of ${b.cvss_score} (${b.severity}).`,
  "tls-verify": (b) => `The certificate of ${b.host} is ${b.certificate_valid ? `valid, issued by ${b.issuer}, expiring ${b.valid_to}` : `not valid: ${b.reason}`}.`,
  "dns-records": (b) => `${b.name} ${b.has_record ? `has ${b.record_count} ${b.record_type} record(s): ${b.records.slice(0, 4).join(", ")}` : `has no ${b.record_type} record`}.`,
  "mail-auth": (b) => `${b.domain}: SPF ${b.spf ? "is published" : "is missing"}, DMARC ${b.dmarc ? `is published with policy ${b.dmarc_policy}` : "is missing"}; spoofing risk ${b.spoofing_risk}.`,
  "header-audit": (b) => `${b.target}: ${b.verdict}. ${b.vulnerability_count} weakness(es) found${b.issues?.length ? `: ${b.issues.join("; ")}` : ""}.`,
  "endpoint-health": (b) => (b.up ? `${b.url} is up: HTTP ${b.status} in ${b.latency_ms} ms.` : `${b.url} is down: ${b.error ?? `HTTP ${b.status}`}.`),
  "ip-locator": (b) => `IP ${b.ip} is in ${b.city}, ${b.region}, ${b.country} (latitude ${b.latitude}, longitude ${b.longitude}), operated by ${b.isp}.`,
  "temperature-now": (b) => `It is ${b.temperature_c} degrees Celsius in ${b.location} right now.`,
  "weather-record": (b) => `On ${b.date} ${b.location} had a high of ${b.temp_max_c} C, a low of ${b.temp_min_c} C and ${b.precipitation_mm} mm of precipitation (${b.condition}).`,
  "storm-watch": (b) => `${b.official_alerts?.length ? `Yes, the US National Weather Service has active alerts for ${b.location}: ${b.official_alerts.join(", ")}. ` : b.official_alerts ? `There are no active US National Weather Service storm alerts for ${b.location}. ` : ""}Storm risk for ${b.location} over the ${b.window} is ${b.risk_level}: peak wind gusts ${b.peak_gust_kmh} km/h and ${b.precipitation_mm} mm of precipitation.`,
  "road-eta": (b) => `Driving from ${b.origin} to ${b.destination} takes about ${b.duration_text} (${b.duration} seconds) over ${b.distance_km} km without traffic.`,
  "vat-check": (b) => `VAT number ${b.vat_number} is ${b.valid ? `valid and registered to ${b.registered_name}, ${b.registered_address}` : "not valid"}.`,
  "sdn-screen": (b) => (b.matched ? `Yes, ${b.name} is a match on the US Treasury OFAC Specially Designated Nationals (SDN) sanctions list: ${b.matches.join(", ")}${b.programs?.length ? ` (programs ${b.programs.join(", ")})` : ""}, match score ${b.match_score}. Do not transact without a compliance review.` : `No, ${b.name} does not appear on the US Treasury OFAC Specially Designated Nationals (SDN) sanctions list or its aliases as of ${String(b.screened_at).slice(0, 10)}. This screen covers the US list only.`),
};
