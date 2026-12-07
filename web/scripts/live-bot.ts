/**
 * A second rider for a race room, for trying a race of several players with only one person
 * at the keyboard.
 *
 *   pnpm bot 0xROOM                 joins the room, waits for its host to start it, and rides
 *   pnpm bot 0xROOM ws://host/live  the same, on a relay somewhere else
 *
 * It is a real player as far as the chain can tell: it makes itself a yeti in Test Hollow (the
 * town kept for scripts, so it does not turn up on anyone's street), joins the room with a
 * transaction, rides the course with the same rules the game uses, tells the relay where it
 * is all the way down, and puts its time on chain. Rooms take riders from any town.
 *
 * It signs with keys it makes up and throws away, and pays through the sponsor key in
 * .env.local, which it never prints.
 */
import { readFileSync } from "node:fs";
import { Ed25519Keypair } from "@mysten/sui/keypairs/ed25519";
import { handleSponsor } from "../server/sponsor";
import { fetchRoom, fetchYeti } from "../src/chain/queries";
import { executeSponsored, type Sponsor } from "../src/chain/session";
import { createYetiTx, finishRoomTx, joinRoomTx } from "../src/chain/tx";
import { makeCourse, newRider, powerOf, rivalInput, stepRider } from "../src/game/race";
import { yetiName } from "../src/game/tables";
import { laneOf } from "../src/world/raceState";

const [roomId, relay = "ws://127.0.0.1:5173/live"] = process.argv.slice(2);
if (!roomId || !/^0x[0-9a-f]{64}$/.test(roomId)) {
  console.error("Usage: pnpm bot 0xROOM [ws://host/live]");
  process.exit(1);
}

const env: Record<string, string> = {};
for (const line of readFileSync(new URL("../.env.local", import.meta.url), "utf8").split("\n")) {
  const match = /^([A-Z_]+)=(.*)$/.exec(line.trim());
  if (match) env[match[1]] = match[2];
}
const sponsor: Sponsor = {
  async address() {
    const res = await handleSponsor(new Request("http://local/api/sponsor"), env, "bot");
    return ((await res.json()) as { address: string }).address;
  },
  async sign(bytes) {
    const res = await handleSponsor(
      new Request("http://local/api/sponsor", {
        method: "POST",
        body: JSON.stringify({ bytes: Buffer.from(bytes).toString("base64") }),
      }),
      env,
      "bot",
    );
    const body = (await res.json()) as { signature?: string; error?: string };
    if (!body.signature) throw new Error(`sponsor refused: ${body.error}`);
    return body.signature;
  },
};

/** The town kept for scripts. */
const TEST_HOLLOW = "0x832fc33f1809015f3745767684eb2ffd3ef7b5a28ad6e438f183bf8c45291ced";
/** How well the bot rides, from 0 to 1. */
const SKILL = 0.72;

const owner = Ed25519Keypair.generate();
const playKey = Ed25519Keypair.generate();
const pick = (most: number) => Math.floor(Math.random() * most);
await executeSponsored(
  createYetiTx(TEST_HOLLOW, { adj: pick(16), noun: pick(16) }, { fur: pick(6), skin: pick(6), tuft: pick(4) }, playKey.toSuiAddress()),
  owner,
  sponsor,
);
const yeti = await fetchYeti(TEST_HOLLOW, owner.toSuiAddress());
if (!yeti) throw new Error("The bot's yeti was not found after making it");
const name = yetiName(yeti.nameAdj, yeti.nameNoun);
console.log(`${name} (${yeti.id}) is ready`);

// The live line is only for being seen. If it cannot be reached the bot rides all the same.
let socket: WebSocket | null = null;
try {
  const opening = new WebSocket(relay);
  await new Promise<void>((resolve, reject) => {
    opening.addEventListener("open", () => resolve());
    opening.addEventListener("error", () => reject(new Error("no answer")));
  });
  socket = opening;
} catch {
  console.log(`The relay at ${relay} did not answer, so nobody will see the bot on the hill`);
}
const tell = (message: object) => socket?.readyState === WebSocket.OPEN && socket.send(JSON.stringify(message));
tell({ t: "hello", yeti: yeti.id, town: TEST_HOLLOW });

await executeSponsored(joinRoomTx(roomId, yeti.id), playKey, sponsor);
tell({ t: "room", room: roomId });
console.log(`${name} has joined the room and is waiting for the host to start it`);

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
let room = await fetchRoom(roomId);
for (let waited = 0; room.startedMs === 0; waited++) {
  if (waited > 600) throw new Error("The race was not started within ten minutes");
  await pause(1000);
  room = await fetchRoom(roomId);
}

const index = room.riders.findIndex((rider) => rider.yeti === yeti.id);
const course = makeCourse(room.seed);
const rider = newRider(laneOf(index, room.riders.length), powerOf(SKILL));
console.log(`They are off: ${room.riders.length} riders on course ${room.seed}`);

// The same count-in the game gives, then the ride, in real time.
let clock = -3.2;
let last = performance.now();
let sinceTold = 0;
while (rider.finishedAt === null) {
  await pause(16);
  const now = performance.now();
  const delta = Math.min((now - last) / 1000, 0.05);
  last = now;
  clock += delta;
  if (clock < 0) continue;
  for (let step = 0; step < 2; step++) {
    const time = clock - delta + (delta / 2) * (step + 1);
    stepRider(rider, rivalInput(rider, course, SKILL, time, course.seed % 7), course, time, delta / 2);
  }
  sinceTold += delta;
  if (sinceTold > 0.08 || rider.finishedAt !== null) {
    sinceTold = 0;
    const flags = (rider.tucked ? 1 : 0) | (rider.braking ? 2 : 0) | (rider.stumble > 0 ? 4 : 0) | (rider.finishedAt !== null ? 8 : 0);
    tell({ t: "ride", d: [Math.round(rider.z * 100) / 100, Math.round(rider.x * 100) / 100, Math.round(rider.speed * 10) / 10, Math.round(rider.y * 100) / 100, flags] });
  }
  if (clock > 240) throw new Error("The bot never reached the bottom");
}

const timeMs = Math.round(rider.finishedAt * 1000);
tell({ t: "done", ms: timeMs });
console.log(`${name} is down in ${(timeMs / 1000).toFixed(1)} s, with ${rider.gates} gates and ${rider.crashes} crashes`);
// The chain will not take a time until that much time has passed since the start, by its own clock.
await pause(1500);
const result = await executeSponsored(finishRoomTx(roomId, yeti.id, timeMs), playKey, sponsor);
console.log(`Its time is on chain: ${result.digest}`);
await pause(4000);
socket?.close();
