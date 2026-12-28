import { CAPS } from "../../../../packages/miners/src/index.ts";
import { MinerTry } from "@/components/MinerTry";
export const metadata = { title: "Miners" };
export default function Miners() {
  const caps = CAPS.map(({ slug, title, about, intents, source, params, sample }) => ({ slug, title, about, intents, source, params: params.map((p) => ({ name: p.name, desc: p.desc })), sample }));
  return (<div className="space-y-8">
    <div><p className="eyebrow mb-2">Telegraph providers</p><h1 className="text-5xl mb-3">The miners.</h1>
      <p className="text-muted max-w-[52em]">{caps.length} services, one per capability, each reading a public keyless source at the moment it is asked. Every one has its own Telegraph registration file and can be tried here against the live source. A source that has nothing to report says so. It never fills the gap.</p></div>
    <MinerTry caps={caps} />
  </div>);
}
