// Calls every capability against its live source with its sample input. Usage: pnpm exec tsx scripts/miners-check.ts [slug...]
import { CAPS, answer } from "../packages/miners/src/index.ts";
const only = process.argv.slice(2);
let fail = 0;
for (const c of CAPS.filter((x) => !only.length || only.includes(x.slug))) {
  const t = Date.now(); const r = await answer(c, c.sample);
  const ok = r.status === 200 && r.body.found !== false && r.body[c.label] !== undefined && r.body[c.label] !== null;
  if (!ok) fail++;
  console.log(`${ok ? "OK  " : "FAIL"} ${c.slug.padEnd(20)} ${String(Date.now() - t).padStart(5)}ms ${JSON.stringify(r.body).slice(0, ok ? 140 : 300)}`);
}
console.log(`${CAPS.length} capabilities, ${new Set(CAPS.flatMap((c) => c.intents)).size} intents, ${fail} failing`);
