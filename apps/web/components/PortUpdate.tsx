"use client";
import { useState } from "react";
import { ConnectButton } from "@rainbow-me/rainbowkit";
import { useAccount, useWriteContract, usePublicClient } from "wagmi";
import { parseAbi } from "viem";
import { sepolia } from "wagmi/chains";
import { GlowCard } from "./ui";

const abi = parseAbi(["function updateMiner(uint256,string,bytes32,address,uint256,string[]) returns (uint256)"]);
export function PortUpdate({ id, owner, fee, price }: { id: string; owner: string; fee: string; price: string }) {
  const { address } = useAccount(); const { writeContractAsync } = useWriteContract(); const pub = usePublicClient({ chainId: sepolia.id });
  const [note, setNote] = useState(""); const [busy, setBusy] = useState(false);
  const right = address?.toLowerCase() === owner.toLowerCase();
  const send = async () => {
    setBusy(true);
    try {
      const url = `${window.location.origin}/miner/wharfinger-port-queue-v2.yaml`;
      const digest = await crypto.subtle.digest("SHA-256", await (await fetch(url, { cache: "no-store" })).arrayBuffer());
      const hash = `0x${[...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("")}` as `0x${string}`;
      setNote("Confirm the transaction in your wallet.");
      const tx = await writeContractAsync({ chainId: sepolia.id, address: "0x72a70e949362670Bf8bceAd24eFC5b8f950aa08b", abi, functionName: "updateMiner", args: [BigInt(id), url, hash, fee as `0x${string}`, BigInt(price), ["LIVE_PORT_CONGESTION_GENERAL"]] });
      setNote(`Sent ${tx}. Waiting for the block.`);
      const r = await pub!.waitForTransactionReceipt({ hash: tx });
      setNote(r.status === "success" ? `Done: ${tx}. The node picks the update up within a few minutes.` : `The transaction reverted: ${tx}`);
    } catch (e: any) { setNote(e.shortMessage ?? String(e.message ?? e)); }
    setBusy(false);
  };
  return (<GlowCard className="p-6 space-y-4">
    <p className="text-sm">Registration <b className="mono">{id}</b>, owner <span className="mono break-all">{owner}</span></p>
    <ConnectButton />
    {address && !right && <p className="text-sm">This wallet is not the owner. Switch your wallet to the address above.</p>}
    <button className="btn" disabled={!right || busy} onClick={send}>{busy ? "Working" : "Send the update"}</button>
    {note && <p className="mono text-xs break-all" aria-live="polite">{note}</p>}
  </GlowCard>);
}
