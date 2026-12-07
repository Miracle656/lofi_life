/**
 * What the yetis remember.
 *
 * Memories are kept on Walrus, through Walrus Memory (MemWal). Each one is a sentence in the
 * yeti's own words. MemWal's relayer encrypts it, stores it on Walrus as a blob of its own,
 * and can find it again by what it means, which is how a yeti recalls what it knows about
 * another yeti, or what it was last doing. Every yeti has a memory space of its own.
 *
 * A browser cannot ask the relayer directly (it only answers its own apps), and the key
 * that signs for the game must stay on the server. So the game asks this endpoint, which
 * takes a web `Request` and returns a `Response`, like the sponsor beside it.
 *
 * Where a memory comes from decides who may write it:
 *
 * - `witness`: something that happened on chain. The caller only names a transaction. This
 *   endpoint reads that transaction from Sui itself and writes down, in each yeti's own
 *   memory, what it did to that yeti. Nothing is taken on the caller's word, so anyone may
 *   ask, nobody can plant a false memory, and a yeti remembers what others did to it while
 *   its player was away.
 * - `note`: something the chain does not record, such as a place found out in the hills. It
 *   has to be signed by the yeti's owner or by its play key.
 * - `recall`: reading. Anyone may: what a yeti remembers is what it would tell you if you asked.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { MemWal } from "@mysten-incubation/memwal";
import { fromBase64 } from "@mysten/sui/utils";
import { verifyPersonalMessageSignature } from "@mysten/sui/verify";
import { client } from "../src/chain/client";
import { noteMessage, type Memory } from "../src/chain/memory";
import { fetchYetisById, yetiIdFor } from "../src/chain/queries";
import type { Yeti } from "../src/chain/types";
import {
  ARENA_PACKAGE_ID,
  GEAR_PACKAGE_ID,
  HOMESTEAD_PACKAGE_ID,
  JOURNAL_PACKAGE_ID,
  ORIGINAL_PACKAGE_ID,
  PACKAGE_ID,
  TOWNS,
} from "../src/config";
import { gearOf } from "../src/game/gear";
import { DENS, JOBS, yetiName } from "../src/game/tables";

/** Walrus Memory's hosted relayer for testnet. It pays for the storage on Walrus itself. */
export const MEMORY_RELAYER = "https://relayer.dev.memwal.ai";

/** A yeti's own memory space. */
export const memorySpace = (yetiId: string) => `yeti-life-${yetiId.toLowerCase()}`;

export type Entry = { yeti: string; text: string };

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });

// ---------- reading a transaction into memories ----------

const OURS = new Set(
  [PACKAGE_ID, ORIGINAL_PACKAGE_ID, HOMESTEAD_PACKAGE_ID, JOURNAL_PACKAGE_ID, ARENA_PACKAGE_ID, GEAR_PACKAGE_ID].map(
    (id) => id.toLowerCase(),
  ),
);

/** A yeti's name never changes, so it is looked up once. */
const known = new Map<string, Yeti>();

async function yetis(ids: string[]): Promise<Map<string, Yeti>> {
  const missing = [...new Set(ids)].filter((id) => !known.has(id));
  if (missing.length > 0) {
    if (known.size > 4000) known.clear();
    try {
      for (const yeti of await fetchYetisById(missing)) known.set(yeti.id.toLowerCase(), yeti);
    } catch {
      // Something named was not a yeti after all. It is simply left out of the story.
    }
  }
  return known;
}

const seconds = (ms: unknown) => (Number(ms) / 1000).toFixed(1);
const ordinal = (place: number) => {
  const teens = place % 100 > 10 && place % 100 < 14;
  const last = place % 10;
  return `${place}${teens ? "th" : last === 1 ? "st" : last === 2 ? "nd" : last === 3 ? "rd" : "th"}`;
};

/** What happened on a shift besides the work, in the yeti's own words. */
const ON_SHIFT = [
  "",
  " A tourist tipped me.",
  " I found a frozen fish on the way.",
  " I slipped on black ice.",
  " I won a snowball fight on my break.",
  " An avalanche buried part of my stash.",
  " The aurora came out while I worked.",
];

type Call = { module: string; function: string; objects: string[]; numbers: number[] };

/** The game's own calls in a transaction, with the objects and small numbers each was given. */
function callsIn(data: unknown): Call[] {
  const tx = data as {
    commands?: { MoveCall?: { package: string; module: string; function: string; arguments?: { $kind?: string; Input?: number }[] } }[];
    inputs?: Record<string, any>[];
  };
  const calls: Call[] = [];
  for (const command of tx.commands ?? []) {
    const call = command.MoveCall;
    if (!call || !OURS.has(call.package.toLowerCase())) continue;
    const objects: string[] = [];
    const numbers: number[] = [];
    for (const argument of call.arguments ?? []) {
      const input = argument.$kind === "Input" && argument.Input !== undefined ? tx.inputs?.[argument.Input] : undefined;
      if (!input) continue;
      const object =
        input.Object?.SharedObject?.objectId ??
        input.Object?.ImmOrOwnedObject?.objectId ??
        input.Object?.Receiving?.objectId ??
        input.UnresolvedObject?.objectId;
      if (typeof object === "string") objects.push(object.toLowerCase());
      const bytes = typeof input.Pure?.bytes === "string" ? fromBase64(input.Pure.bytes) : null;
      // A count or an amount: one to eight bytes, smallest first.
      if (bytes && bytes.length <= 8) numbers.push(bytes.reduceRight((sum: number, byte: number) => sum * 256 + byte, 0));
    }
    calls.push({ module: call.module, function: call.function, objects, numbers });
  }
  return calls;
}

/**
 * Everything worth remembering in one transaction, for every yeti it touched. A transaction
 * that failed, or is not the game's, or only moved a yeti from one doorway to another, gives
 * nothing.
 */
export async function memoriesOf(digest: string): Promise<Entry[]> {
  const result = await client.getTransaction({ digest, include: { events: true, transaction: true } });
  const tx = result.Transaction;
  if (!tx || !tx.status.success) return [];
  const calls = callsIn(tx.transaction);
  if (calls.length === 0) return [];
  const events = (tx.events ?? []).filter((event) => OURS.has(event.packageId.toLowerCase()));

  // Who is in it: every yeti named by an event, and the one the move was made for. A gift
  // names wallets and not yetis, and a race room's first object is the room.
  const named = new Set<string>();
  for (const event of events) {
    const gift = event.eventType.endsWith("::GiftSent");
    for (const field of gift ? [] : ["yeti", "from", "to", "guest", "host", "rival"]) {
      const value = event.json?.[field];
      if (typeof value === "string" && value.length === 66) named.add(value.toLowerCase());
    }
  }
  const first = calls[0];
  const actor =
    first.module === "rooms" || first.module === "market"
      ? null
      : (first.objects.find((id) => !TOWNS.some((town) => town.id === id)) ?? null);
  if (actor) named.add(actor);
  const cast = await yetis([...named]);
  const name = (id: unknown) => {
    const yeti = cast.get(String(id).toLowerCase());
    return yeti ? yetiName(yeti.nameAdj, yeti.nameNoun) : "another yeti";
  };

  const entries: Entry[] = [];
  const add = (yeti: unknown, text: string) => {
    const id = String(yeti).toLowerCase();
    if (cast.has(id)) entries.push({ yeti: id, text });
  };

  for (const event of events) {
    const kind = event.eventType.split("::").pop();
    const e = event.json ?? {};
    switch (kind) {
      case "YetiCreated":
        // Its own first memory. The yeti is new, so it is not in the cast yet.
        entries.push({
          yeti: String(e.yeti).toLowerCase(),
          text: `I arrived in ${TOWNS.find((town) => town.id === e.town)?.name ?? "town"} today. This is my first memory.`,
        });
        break;
      case "ShiftWorked": {
        const job = JOBS[Number(e.job)];
        add(e.yeti, `I worked a shift at the ${job?.name ?? "wharf"} and earned ${Number(e.pay)} SNOW.${ON_SHIFT[Number(e.life_event)] ?? ""}`);
        break;
      }
      case "ThawSettled":
        if (Number(e.tiers_lost) > 0) {
          add(e.yeti, `The Thaw came and I had not stocked enough ice. My den melted down to a ${DENS[Number(e.den)]?.name ?? "snowbank"}.`);
        } else if (Number(e.survived) > 0) {
          add(e.yeti, `The Thaw came and my den held, because I had ice in. That makes ${Number(e.streak)} in a row.`);
        }
        break;
      case "DenUpgraded":
        add(e.yeti, `I built my den up into a ${DENS[Number(e.den)]?.name ?? "bigger den"}.`);
        break;
      case "GiftSent": {
        // The gift names its sender and receiver by wallet. The yeti that sent it was handed
        // to the call, and the one that gets it lives in the same town.
        const sender = actor ? cast.get(actor) : undefined;
        if (!sender) break;
        const receiver = yetiIdFor(sender.town, String(e.to)).toLowerCase();
        await yetis([receiver]);
        add(sender.id, `I sent ${name(receiver)} a gift of ${Number(e.amount)} SNOW.`);
        add(receiver, `${name(sender.id)} sent me a gift of ${Number(e.amount)} SNOW.`);
        break;
      }
      case "WellDonation":
        add(e.yeti, `I gave ${Number(e.amount)} SNOW to the town well.`);
        break;
      case "WellBuilt":
        if (actor) add(actor, "The town finished building a well, and my SNOW was the last of what it needed.");
        break;
      case "AddonsBuilt":
        if (Number(e.spent) > 0) add(e.yeti, `I built something new outside my den, for ${Number(e.spent)} SNOW.`);
        break;
      case "GearBought":
        add(e.yeti, `I bought a ${gearOf(Number(e.kind))?.name ?? "new thing"} at the Ice Market for ${Number(e.price)} SNOW.`);
        break;
      case "Visited":
        add(e.guest, `I visited ${name(e.host)} at home in their den.`);
        add(e.host, `${name(e.guest)} came to visit my den.`);
        break;
      case "Greeted":
        add(e.from, `I stopped to say hello to ${name(e.to)}.`);
        add(e.to, `${name(e.from)} stopped to say hello to me.`);
        break;
      case "RaceFinished": {
        const mine = seconds(e.time_ms);
        const theirs = seconds(e.rival_time_ms);
        add(e.yeti, `I raced ${name(e.rival)} down the hill on snowboards and ${e.won ? "won" : "lost"}: ${mine} seconds to their ${theirs}.`);
        add(e.rival, `${name(e.yeti)} raced me down the hill on snowboards and ${e.won ? "beat me" : "lost to me"}: their ${mine} seconds to my ${theirs}.`);
        break;
      }
      case "RoomFinished":
        add(e.yeti, `I rode in a snowboard race with other yetis and came ${ordinal(Number(e.place))}, in ${seconds(e.time_ms)} seconds.`);
        break;
      case "BoutFinished": {
        const score = `${Number(e.rounds_won)} rounds to ${Number(e.rounds_lost)}`;
        add(e.yeti, `I fought ${name(e.rival)} in the ice ring and ${e.won ? "won" : "lost"}, ${score}.`);
        add(e.rival, `${name(e.yeti)} fought me in the ice ring and ${e.won ? "beat me" : "lost to me"}.`);
        break;
      }
    }
  }

  // Moves that change a yeti without announcing it.
  for (const call of calls) {
    if (call.module !== "game") continue;
    const yeti = call.objects[0];
    if (call.function === "train") add(yeti, "I studied at the Move Academy.");
    else if (call.function === "snack") add(yeti, "I had a snow cone at the Lofi Cafe to cool down.");
    else if (call.function === "buy_ice") {
      const blocks = call.numbers[0] ?? 1;
      add(yeti, `I bought ${blocks} ${blocks === 1 ? "block" : "blocks"} of ice at the Ice Market, to get my den through the Thaw.`);
    } else if (call.function === "open_gift") add(yeti, "I opened a gift that was waiting for me at the post.");
    else if (call.function === "buy_hat") add(yeti, "I bought a new hat at the Ice Market.");
  }
  return entries;
}

// ---------- writing ----------

let memwal: { key: string; account: string; client: MemWal } | undefined;

function store(env: Record<string, string | undefined>): MemWal | null {
  if (!env.MEMWAL_KEY || !env.MEMWAL_ACCOUNT_ID) return null;
  if (memwal?.key !== env.MEMWAL_KEY || memwal.account !== env.MEMWAL_ACCOUNT_ID) {
    memwal = {
      key: env.MEMWAL_KEY,
      account: env.MEMWAL_ACCOUNT_ID,
      client: MemWal.create({
        key: env.MEMWAL_KEY,
        accountId: env.MEMWAL_ACCOUNT_ID,
        serverUrl: env.MEMWAL_SERVER_URL || MEMORY_RELAYER,
        namespace: "yeti-life",
      }),
    };
  }
  return memwal.client;
}

/** A memory on its way to Walrus. It stays here until Walrus Memory says it has it. */
type Outgoing = Entry & {
  /** When it was written down. */
  at: number;
  /** How many times it has been sent without arriving. */
  tries: number;
  /** Not to be sent again before this time. */
  notBefore: number;
  /** The relayer's job for it while one is under way, and when that was started. */
  job?: string;
  sentAt?: number;
};

/**
 * The outbox. The relayer takes a memory in at once and stores it on Walrus afterwards,
 * which takes a minute or so and does not always work: its test service runs short of room.
 * So nothing is counted as stored until the relayer says it is. Until then it waits here,
 * where it can still be read, and it is sent again later if it did not arrive.
 *
 * It is kept in one place for the whole server, whatever happens to this file while the game
 * is being worked on, and it is written to disk so that a restart loses nothing.
 */
type Outbox = {
  waiting: Outgoing[];
  lastSent: number;
  /** The last time the relayer could not store something, and what it said. */
  trouble: { at: number; why: string } | null;
  beat?: ReturnType<typeof setInterval>;
  working: boolean;
  loaded: boolean;
  /** Transactions already read, so that one reported twice is written down once. */
  seen: Set<string>;
};
const outbox: Outbox = ((globalThis as { __yetiLifeMemory?: Outbox }).__yetiLifeMemory ??= {
  waiting: [],
  lastSent: 0,
  trouble: null,
  working: false,
  loaded: false,
  seen: new Set(),
});
outbox.seen ??= new Set();

/** Twenty go in one batch: the relayer counts a batch as costing little more than one memory. */
const BATCH = 20;
/**
 * The least time between one batch and the next. A batch costs the account ten of the five
 * hundred points the relayer allows it an hour, whatever is in it, so at this rate writing
 * never takes more than four hundred of them.
 */
const GAP_MS = 90_000;
/** How long a memory waits for others to join its batch, and how long a job is given before it is asked after. */
const GATHER_MS = 20_000;
const SETTLE_MS = 60_000;
/** How long to wait before sending again something that did not arrive: longer each time. */
const AGAIN_MS = [3, 6, 12, 30].map((minutes) => minutes * 60_000);
const MOST_WAITING = 600;

const OUTBOX_FILE = new URL("../.data/memory-outbox.json", import.meta.url);

function save() {
  try {
    mkdirSync(new URL("./", OUTBOX_FILE), { recursive: true });
    writeFileSync(OUTBOX_FILE, JSON.stringify(outbox.waiting));
  } catch {
    // Nowhere to write, as on a server that keeps no files. The outbox still holds while it runs.
  }
}

function load() {
  if (outbox.loaded) return;
  outbox.loaded = true;
  try {
    const kept = JSON.parse(readFileSync(OUTBOX_FILE, "utf8")) as Outgoing[];
    if (Array.isArray(kept)) outbox.waiting.push(...kept.filter((entry) => entry && typeof entry.text === "string"));
  } catch {
    // Nothing was kept, which is how every server starts.
  }
}

/** One turn of the outbox: ask after what was sent, then send what is ready. */
async function work(client: MemWal) {
  if (outbox.working) return;
  outbox.working = true;
  try {
    const now = Date.now();

    // What has had time to arrive: has it?
    const due = outbox.waiting.filter((entry) => entry.job && now - (entry.sentAt ?? 0) > SETTLE_MS).slice(0, 50);
    if (due.length > 0) {
      const { results } = await client.getRememberBulkStatus(due.map((entry) => entry.job!));
      const said = new Map(results.map((result) => [result.job_id, result]));
      for (const entry of due) {
        const result = said.get(entry.job!);
        const lost = !result || result.status === "failed" || result.status === "not_found";
        if (result?.status === "done") {
          outbox.waiting.splice(outbox.waiting.indexOf(entry), 1);
          // It is on Walrus now: whoever reads this yeti's memories next is told so.
          for (const key of answers.keys()) if (key.startsWith(`${entry.yeti}||`)) answers.delete(key);
        } else if (lost || now - (entry.sentAt ?? 0) > 6 * 60_000) {
          entry.tries += 1;
          entry.job = undefined;
          entry.sentAt = undefined;
          entry.notBefore = now + AGAIN_MS[Math.min(entry.tries, AGAIN_MS.length) - 1];
          outbox.trouble = { at: now, why: (result as { error?: string } | undefined)?.error ?? "The relayer lost track of it" };
        }
      }
      save();
    }

    // What is ready to go, if it is not too soon after the last batch.
    const ready = outbox.waiting.filter((entry) => !entry.job && entry.notBefore <= now);
    if (ready.length > 0 && now - outbox.lastSent > GAP_MS && (ready.length >= BATCH || now - ready[0].at > GATHER_MS)) {
      const batch = ready.slice(0, BATCH);
      outbox.lastSent = now;
      const accepted = await client.rememberBulk(batch.map((entry) => ({ text: entry.text, namespace: memorySpace(entry.yeti) })));
      batch.forEach((entry, index) => {
        entry.job = accepted.job_ids[index];
        entry.sentAt = Date.now();
      });
      save();
    }
  } catch (error) {
    // Asked to slow down, or the relayer is away. Everything stays where it is for the next turn.
    if ((error as { status?: number }).status === 429) outbox.lastSent = Date.now() + GAP_MS;
    outbox.trouble = { at: Date.now(), why: error instanceof Error ? error.message : String(error) };
    console.error("[memory] the outbox could not be worked:", outbox.trouble.why);
  } finally {
    outbox.working = false;
  }
  if (outbox.waiting.length === 0 && outbox.beat) {
    clearInterval(outbox.beat);
    outbox.beat = undefined;
  }
}

/** Keep the outbox turning for as long as there is anything in it. */
function turn(client: MemWal) {
  // A beat started by an older copy of this file is replaced, so that only one ever runs.
  if (outbox.beat) clearInterval(outbox.beat);
  outbox.beat = setInterval(() => void work(client), 15_000);
}

function remember(client: MemWal, entries: Entry[], promptly: boolean): void | Promise<unknown> {
  // Where nothing lives between one request and the next, there is no later: send now, and
  // take the relayer's word that it will store it.
  if (promptly) {
    return client.rememberBulk(entries.map((entry) => ({ text: entry.text, namespace: memorySpace(entry.yeti) })));
  }
  load();
  const now = Date.now();
  for (const entry of entries) outbox.waiting.push({ ...entry, at: now, tries: 0, notBefore: 0 });
  if (outbox.waiting.length > MOST_WAITING) outbox.waiting.splice(0, outbox.waiting.length - MOST_WAITING);
  save();
  turn(client);
}

// ---------- reading ----------

const EVERYTHING = "what I did, where I went, who I met and what happened to me";
const answers = new Map<string, { at: number; memories: Memory[] }>();

/** What a yeti remembers, whether Walrus is still busy storing some of it, and how much is waiting. */
type Recalled = { memories: Memory[]; waiting: number; busy: boolean };

async function recall(client: MemWal, yeti: string, query: string | null, limit: number): Promise<Recalled> {
  load();
  if (outbox.waiting.length > 0 && !outbox.beat) turn(client);
  // Walrus is asked the same thing only every few minutes: reading is counted against the
  // account too. What has happened since is added from the outbox.
  const key = `${yeti}|${query ?? ""}|${limit}`;
  let stored = answers.get(key);
  if (!stored || Date.now() - stored.at > (query ? 300_000 : 180_000)) {
    const found = await client.recall({
      query: query ?? EVERYTHING,
      limit,
      namespace: memorySpace(yeti),
      // Asked for nothing in particular, the latest come first; asked about something, the nearest do.
      sort: query ? "relevance" : "recent",
    });
    stored = {
      at: Date.now(),
      memories: found.results.map((result) => ({
        text: result.text,
        at: result.created_at ? Date.parse(result.created_at) : 0,
        blob: result.blob_id || null,
      })),
    };
    answers.set(key, stored);
    if (answers.size > 3000) answers.clear();
  }
  // Whatever is still on its way to Walrus, which a search there cannot find yet. Asked about
  // something, only the ones that mention it.
  const have = new Set(stored.memories.map((memory) => memory.text));
  const words = query ? query.toLowerCase() : null;
  const mine = outbox.waiting.filter((entry) => entry.yeti === yeti);
  const onTheWay: Memory[] = mine
    .filter((entry) => !have.has(entry.text) && (!words || entry.text.toLowerCase().includes(words)))
    .map((entry) => ({ text: entry.text, at: entry.at, blob: null }))
    .reverse();
  const memories = query
    ? [...onTheWay, ...stored.memories].slice(0, limit)
    : [...onTheWay, ...stored.memories].sort((a, b) => b.at - a.at).slice(0, limit);
  return {
    memories,
    waiting: mine.length,
    // The relayer has failed to store something in the last quarter of an hour.
    busy: outbox.trouble !== null && Date.now() - outbox.trouble.at < 15 * 60_000 && mine.some((entry) => entry.tries > 0),
  };
}

// ---------- the endpoint ----------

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

const ID = /^0x[0-9a-f]{64}$/;
const DIGEST = /^[1-9A-HJ-NP-Za-km-z]{32,50}$/;

export async function handleMemory(
  request: Request,
  env: Record<string, string | undefined>,
  clientId: string,
): Promise<Response> {
  const client = store(env);
  if (request.method === "GET") return json(200, { ready: client !== null });
  if (request.method !== "POST") return json(405, { error: "Use GET or POST" });
  if (!client) return json(503, { error: "Memory is not set up. Run pnpm memory-setup." });
  if (rateLimited(clientId, Date.now())) return json(429, { error: "Slow down a little. Try again in a minute." });

  let body: Record<string, unknown>;
  try {
    const text = await request.text();
    if (text.length > 8_192) return json(413, { error: "Request is too large" });
    body = JSON.parse(text) as Record<string, unknown>;
  } catch {
    return json(400, { error: "Request body must be JSON" });
  }
  const promptly = env.VERCEL !== undefined;

  try {
    if (body.op === "witness") {
      const digests = Array.isArray(body.digests) ? body.digests : [];
      const unread = digests.filter(
        (digest): digest is string => typeof digest === "string" && DIGEST.test(digest) && !outbox.seen.has(digest),
      );
      if (unread.length > 12) return json(400, { error: "At most twelve transactions at a time" });
      let remembered = 0;
      for (const digest of unread) {
        const entries = await memoriesOf(digest);
        outbox.seen.add(digest);
        if (outbox.seen.size > 5000) outbox.seen.clear();
        if (entries.length === 0) continue;
        remembered += entries.length;
        await remember(client, entries, promptly);
      }
      return json(200, { remembered });
    }

    if (body.op === "note") {
      const yeti = String(body.yeti ?? "").toLowerCase();
      const text = String(body.text ?? "").replace(/\s+/g, " ").trim();
      const at = Number(body.at);
      if (!ID.test(yeti) || text.length < 3 || text.length > 280) return json(400, { error: "A note is a yeti and a sentence" });
      if (!Number.isFinite(at) || Math.abs(Date.now() - at) > 5 * 60_000) return json(400, { error: "That note was signed too long ago" });
      let signer: string;
      try {
        const key = await verifyPersonalMessageSignature(
          new TextEncoder().encode(noteMessage(yeti, at, text)),
          String(body.signature ?? ""),
        );
        signer = key.toSuiAddress();
      } catch {
        return json(403, { error: "That note is not signed" });
      }
      // Read afresh: a play key can be ended or replaced at any time.
      const [owner] = await fetchYetisById([yeti]);
      const mayWrite = owner && (signer === owner.owner || (signer === owner.sessionKey && owner.sessionExpiresMs > Date.now()));
      if (!mayWrite) return json(403, { error: "Only a yeti's owner or its play key can write in its memory" });
      await remember(client, [{ yeti, text }], promptly);
      return json(200, { remembered: 1 });
    }

    if (body.op === "recall") {
      const yeti = String(body.yeti ?? "").toLowerCase();
      if (!ID.test(yeti)) return json(400, { error: "Whose memory?" });
      const query = typeof body.query === "string" && body.query.trim() ? body.query.trim().slice(0, 200) : null;
      const limit = Math.min(40, Math.max(1, Math.floor(Number(body.limit) || 20)));
      return json(200, await recall(client, yeti, query, limit));
    }
  } catch (error) {
    const status = (error as { status?: number }).status;
    console.error("[memory]", error instanceof Error ? error.message : error);
    if (status === 429) return json(429, { error: "Walrus Memory is busy. Try again in a minute." });
    return json(502, { error: "Could not reach Walrus Memory" });
  }
  return json(400, { error: "Unknown request" });
}
