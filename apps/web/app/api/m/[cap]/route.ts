// One route for the whole provider suite. Keyless and read only; parameters come from the query string or a JSON body.
import { capBySlug, answer, type Args } from "../../../../../../packages/miners/src/index.ts";
export const dynamic = "force-dynamic"; export const maxDuration = 60; export const runtime = "nodejs";

async function handle(req: Request, slug: string) {
  const cap = capBySlug(slug);
  if (!cap) return Response.json({ error: "unknown capability" }, { status: 404 });
  const args: Args = {};
  for (const [k, v] of new URL(req.url).searchParams) args[k] = v.slice(0, 500);
  if (req.method === "POST") for (const [k, v] of Object.entries((await req.json().catch(() => ({}))) ?? {})) args[k] = String(v).slice(0, 500);
  // A bare health probe with no parameters is answered with the capability's sample, clearly marked.
  const sample = Object.keys(args).length === 0;
  const r = await answer(cap, sample ? cap.sample : args);
  if (!sample) console.log("ask", slug, JSON.stringify(args).slice(0, 400), r.status, r.body.found === false ? "no-data" : "answered");
  return Response.json(sample ? { ...r.body, sample_request: cap.sample } : r.body, { status: r.status });
}
type Ctx = { params: Promise<{ cap: string }> };
export async function GET(req: Request, { params }: Ctx) { return handle(req, (await params).cap); }
export async function POST(req: Request, { params }: Ctx) { return handle(req, (await params).cap); }
