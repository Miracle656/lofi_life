/**
 * Gas sponsor for Yeti Life.
 *
 * Players never need SUI. The browser builds and signs a transaction that names this
 * sponsor as the gas payer, then asks this endpoint to co-sign. The sponsor pays from its
 * address balance, so there are no gas coins to hand out or lock.
 *
 * The sponsor signs only if the transaction is nothing but calls to the game's own entry
 * functions, with a capped gas budget. It never signs transfers, publishes or calls to any
 * other package, so the worst a caller can do is play the game at the sponsor's expense,
 * and the per-client rate limit bounds that.
 *
 * This file has no framework dependencies: it takes a web `Request` and returns a
 * `Response`, so the same code runs behind the Vite dev server and as a serverless function.
 */
import { Ed25519Keypair } from "@mysten/sui/keypairs/ed25519";
import { Transaction } from "@mysten/sui/transactions";
import { fromBase64, normalizeSuiAddress } from "@mysten/sui/utils";
import { MODULE, PACKAGE_ID, PREVIOUS_PACKAGE_ID } from "../src/config";

/**
 * The moves the sponsor pays for, by module. The market is not here: trading moves the
 * players' own coins, so their own wallets pay for it.
 */
const SPONSORED: Record<string, Set<string>> = {
  [MODULE]: new Set([
    "create",
    "authorize_session",
    "end_session",
    "work",
    "train",
    "snack",
    "buy_ice",
    "upgrade_den",
    "buy_hat",
    "check_in",
    "send_gift",
    "open_gift",
    "donate",
    "furnish",
    "build",
  ]),
  journal: new Set(["arrive", "visit", "greet", "start_race", "finish_race"]),
  rooms: new Set(["open", "join", "start", "finish"]),
  kombat: new Set(["start_bout", "finish_bout"]),
  // `give` puts a thing from the owner's wallet into a yeti's keeping. It moves no coins,
  // so it is paid for like any other move, though the wallet has to sign it.
  gear: new Set(["buy", "wear", "take_off", "send_home", "hand_over", "give"]),
  quests: new Set(["begin_day", "claim_daily", "claim_mission"]),
};

/** 0.05 SUI. A normal move costs about 0.001 SUI on testnet, creating a yeti about 0.005. */
const MAX_GAS_BUDGET = 50_000_000n;
const MAX_GAS_PRICE = 10_000n;
const MAX_COMMANDS = 3;
const MAX_BODY_BYTES = 16_384;

const RATE_WINDOW_MS = 60_000;
const RATE_LIMIT = 40;
const hits = new Map<string, { count: number; resetAt: number }>();

function rateLimited(clientId: string, now: number): boolean {
  const entry = hits.get(clientId);
  if (!entry || now >= entry.resetAt) {
    if (hits.size > 5_000) hits.clear();
    hits.set(clientId, { count: 1, resetAt: now + RATE_WINDOW_MS });
    return false;
  }
  entry.count += 1;
  return entry.count > RATE_LIMIT;
}

let cachedSigner: { key: string; signer: Ed25519Keypair } | undefined;

function sponsorSigner(secretKey: string): Ed25519Keypair {
  if (cachedSigner?.key !== secretKey) {
    cachedSigner = { key: secretKey, signer: Ed25519Keypair.fromSecretKey(secretKey) };
  }
  return cachedSigner.signer;
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });

/** Returns a reason the transaction must not be sponsored, or null if it is acceptable. */
export function rejectReason(bytes: Uint8Array, sponsorAddress: string): string | null {
  let data;
  try {
    data = Transaction.from(bytes).getData();
  } catch {
    return "Could not read the transaction";
  }

  const gas = data.gasData;
  if (!data.sender) return "Transaction has no sender";
  if (!gas.owner || normalizeSuiAddress(gas.owner) !== sponsorAddress) {
    return "Transaction does not name this sponsor as the gas owner";
  }
  if (gas.payment && gas.payment.length > 0) {
    return "Gas must be paid from the sponsor's address balance, not from coins";
  }
  if (gas.budget == null || BigInt(gas.budget) > MAX_GAS_BUDGET) {
    return "Gas budget is missing or too high";
  }
  if (gas.price == null || BigInt(gas.price) > MAX_GAS_PRICE) {
    return "Gas price is missing or too high";
  }

  const commands = data.commands;
  if (commands.length === 0 || commands.length > MAX_COMMANDS) {
    return "Unexpected number of commands";
  }
  const gamePackages = [PACKAGE_ID, PREVIOUS_PACKAGE_ID].map((id) => normalizeSuiAddress(id));
  for (const command of commands) {
    const call = command.MoveCall;
    if (!call) return "Only calls to the game are sponsored";
    const sponsored = SPONSORED[call.module];
    if (!gamePackages.includes(normalizeSuiAddress(call.package)) || !sponsored) {
      return "Only calls to the game are sponsored";
    }
    if (!sponsored.has(call.function)) {
      return `Function ${call.function} is not sponsored`;
    }
  }
  return null;
}

export async function handleSponsor(
  request: Request,
  env: Record<string, string | undefined>,
  clientId: string,
): Promise<Response> {
  const secretKey = env.SPONSOR_SECRET_KEY;
  if (!secretKey) return json(503, { error: "The gas sponsor is not configured" });
  const signer = sponsorSigner(secretKey);
  const address = signer.toSuiAddress();

  if (request.method === "GET") return json(200, { address });
  if (request.method !== "POST") return json(405, { error: "Use GET or POST" });
  if (rateLimited(clientId, Date.now())) {
    return json(429, { error: "Slow down a little. Try again in a minute." });
  }

  let bytes: Uint8Array;
  try {
    const text = await request.text();
    if (text.length > MAX_BODY_BYTES) return json(413, { error: "Request is too large" });
    const body = JSON.parse(text) as { bytes?: unknown };
    if (typeof body.bytes !== "string") return json(400, { error: "Missing transaction bytes" });
    bytes = fromBase64(body.bytes);
  } catch {
    return json(400, { error: "Request body must be JSON with base64 transaction bytes" });
  }

  const reason = rejectReason(bytes, address);
  if (reason) return json(403, { error: reason });

  const { signature } = await signer.signTransaction(bytes);
  return json(200, { signature });
}
