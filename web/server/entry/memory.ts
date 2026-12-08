/** Serverless entry point for what the yetis remember. The logic lives in server/memory.ts. `pnpm bundle-api` builds this into api/memory.js. */
import { handleMemory } from "../memory";

function clientId(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  return forwarded?.split(",")[0]?.trim() || "unknown";
}

export function GET(request: Request): Promise<Response> {
  return handleMemory(request, process.env, clientId(request));
}

export function POST(request: Request): Promise<Response> {
  return handleMemory(request, process.env, clientId(request));
}
