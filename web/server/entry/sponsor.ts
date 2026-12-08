/** Serverless entry point for the gas sponsor. The logic lives in server/sponsor.ts. `pnpm bundle-api` builds this into api/sponsor.js. */
import { handleSponsor } from "../sponsor";

function clientId(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  return forwarded?.split(",")[0]?.trim() || "unknown";
}

export function GET(request: Request): Promise<Response> {
  return handleSponsor(request, process.env, clientId(request));
}

export function POST(request: Request): Promise<Response> {
  return handleSponsor(request, process.env, clientId(request));
}
