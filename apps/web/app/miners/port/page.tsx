import { PortUpdate } from "@/components/PortUpdate";
export const dynamic = "force-dynamic"; export const metadata = { title: "Update the port miner" };
export default async function Page() {
  const reg: any = await fetch("https://devnode.telegraphprotocol.com/engine/validator/v1/miners/wharfinger-port-queue", { cache: "no-store" }).then((r) => r.json()).then((j) => j.miner).catch(() => null);
  return (<div className="space-y-6 max-w-[760px]">
    <div><p className="eyebrow mb-2">Owner action</p><h1 className="text-5xl mb-3">Update the port miner.</h1>
      <p className="text-muted">One transaction on Sepolia points the port miner at its worldwide descriptor and lifts its disqualification. Only the wallet that registered it can send it; any other wallet is refused by the contract.</p></div>
    {reg ? <PortUpdate id={String(reg.RegistrationID)} owner={reg.MinerAddress} fee={reg.FeeAddress} price={String(reg.MinPriceUsdc)} /> : <p>The Telegraph node did not answer. Reload to try again.</p>}
  </div>);
}
