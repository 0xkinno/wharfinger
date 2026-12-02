import { overview } from "@/lib/payees";
import { missingEnv, notConfigured } from "@/lib/guard";
export const dynamic = "force-dynamic";
export async function GET() { { const m = missingEnv(["DATABASE_URL"]); if (m.length) return notConfigured(m); } return Response.json(await overview()); }
