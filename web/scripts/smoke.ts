/**
 * End-to-end check against testnet, without a browser.
 *
 *   pnpm smoke
 *
 * It creates a yeti owned by a passkey wallet, plays it with a play key, checks that the
 * chain refuses everyone else, and sends real test SUI from that wallet. The passkey here is
 * a software one: it produces the same
 * WebAuthn-shaped signatures a phone or laptop would, so the chain verifies it as a real
 * passkey, but no person has to answer a prompt. It needs SPONSOR_SECRET_KEY in .env.local.
 */
import { createHash, generateKeyPairSync, sign as ecdsaSign } from "node:crypto";
import { readFileSync } from "node:fs";
import { Ed25519Keypair } from "@mysten/sui/keypairs/ed25519";
import { PasskeyKeypair, type PasskeyProvider } from "@mysten/sui/keypairs/passkey";
import { Transaction } from "@mysten/sui/transactions";
import { handleSponsor, rejectReason } from "../server/sponsor";
import { client } from "../src/chain/client";
import { SUI, USDC, cetusFaucetTx, fetchTokenBalance } from "../src/chain/defi";
import { fetchOffers, makeOfferTx, takeOfferTx, withdrawOfferTx } from "../src/chain/market";
import {
  fetchGifts,
  fetchHomestead,
  fetchJournal,
  fetchKit,
  fetchQuestLog,
  fetchKombat,
  fetchNeighbours,
  fetchRoom,
  fetchSuiBalance,
  fetchTown,
  fetchWalletGear,
  fetchYeti,
  resolveRecipient,
  yetiIdFor,
} from "../src/chain/queries";
import { dailyProgress, dayOf, missionPaid, todays, type Doings } from "../src/game/quests";
import { NO_JOURNAL, NO_QUEST_LOG } from "../src/chain/types";
import { beginDayTx, claimDailyTx, claimMissionTx } from "../src/chain/tx";
import { executeAsWallet, executeSponsored, GameError, type Sponsor } from "../src/chain/session";
import { parseGear } from "../src/chain/types";
import { formatSui, parseSui } from "../src/chain/sui";
import {
  arriveTx,
  authorizeSessionTx,
  buildTx,
  buyGearTx,
  buyHatTx,
  createYetiTx,
  donateTx,
  endSessionTx,
  finishBoutTx,
  finishRaceTx,
  finishRoomTx,
  furnishTx,
  giveGearTx,
  greetTx,
  handOverGearTx,
  joinRoomTx,
  openGiftTx,
  openRoomTx,
  sendGearHomeTx,
  sendGiftTx,
  sendSuiTx,
  startBoutTx,
  startRaceTx,
  startRoomTx,
  takeOffGearTx,
  trainTx,
  visitTx,
  wearGearTx,
  workTx,
} from "../src/chain/tx";
import { GEAR_PACKAGE_ID, PACKAGE_ID } from "../src/config";
import { ADDONS, FURNITURE, cells, furnishBill, type Placed } from "../src/game/furnishings";
import { NECK, gearOf } from "../src/game/gear";
import { levelOf, maxChill, project } from "../src/game/rules";
import { ORIGINS, yetiName } from "../src/game/tables";

const env: Record<string, string> = {};
for (const line of readFileSync(new URL("../.env.local", import.meta.url), "utf8").split("\n")) {
  const match = /^([A-Z_]+)=(.*)$/.exec(line.trim());
  if (match) env[match[1]] = match[2];
}

/** Calls the real sponsor handler in-process, exactly as the HTTP endpoint would. */
const sponsor: Sponsor = {
  async address() {
    const res = await handleSponsor(new Request("http://local/api/sponsor"), env, "smoke");
    return ((await res.json()) as { address: string }).address;
  },
  async sign(bytes) {
    const res = await handleSponsor(
      new Request("http://local/api/sponsor", {
        method: "POST",
        body: JSON.stringify({ bytes: Buffer.from(bytes).toString("base64") }),
      }),
      env,
      "smoke",
    );
    const body = (await res.json()) as { signature?: string; error?: string };
    if (!body.signature) throw new Error(`sponsor refused: ${body.error}`);
    return body.signature;
  },
};

type Created = Awaited<ReturnType<PasskeyProvider["create"]>>;
type Asserted = Awaited<ReturnType<PasskeyProvider["get"]>>;

/** A passkey authenticator in software: a P-256 key that answers WebAuthn requests. */
class SoftwarePasskey implements PasskeyProvider {
  #keys = generateKeyPairSync("ec", { namedCurve: "prime256v1" });

  async create(): Promise<Created> {
    const spki = this.#keys.publicKey.export({ type: "spki", format: "der" });
    return {
      rawId: new Uint8Array([1, 2, 3, 4]).buffer,
      response: { getPublicKey: () => new Uint8Array(spki).buffer },
    } as unknown as Created;
  }

  async get(challenge: Uint8Array): Promise<Asserted> {
    const clientDataJSON = Buffer.from(
      JSON.stringify({
        type: "webauthn.get",
        challenge: Buffer.from(challenge).toString("base64url"),
        origin: "http://localhost:5173",
        crossOrigin: false,
      }),
    );
    // SHA-256 of the site name, then flags (user present and verified), then a zero counter.
    const authenticatorData = Buffer.concat([
      createHash("sha256").update("localhost").digest(),
      Buffer.from([0x05, 0, 0, 0, 0]),
    ]);
    const signed = Buffer.concat([authenticatorData, createHash("sha256").update(clientDataJSON).digest()]);
    const signature = ecdsaSign("sha256", signed, this.#keys.privateKey);
    return { response: { authenticatorData, clientDataJSON, signature } } as unknown as Asserted;
  }
}

function check(condition: boolean, message: string) {
  if (!condition) throw new Error(`CHECK FAILED: ${message}`);
  console.log(`  ok  ${message}`);
}

/** Enough of a yeti's doings to ask the quest tables a question that only needs the log. */
const NO_DOINGS = { yeti: null as unknown as Doings["yeti"], journal: NO_JOURNAL, log: NO_QUEST_LOG, day: 0 };

/** Run a move that the chain must reject, and return the abort name it gave. */
async function refusal(move: () => Promise<unknown>): Promise<string> {
  try {
    await move();
  } catch (error) {
    if (error instanceof GameError) return error.code ?? `unnamed: ${String(error.cause).slice(0, 120)}`;
    return `other: ${(error as Error).message.slice(0, 120)}`;
  }
  return "ACCEPTED";
}

/**
 * The market is read from a history of events, which lags the chain by a few seconds. Ask
 * until a seller's offers number what they should, or give up after half a minute.
 */
async function offersOf(seller: string, count: number) {
  for (let tries = 0; ; tries++) {
    const standing = (await fetchOffers()).filter((offer) => offer.seller === seller);
    if (standing.length === count || tries >= 15) return standing;
    await new Promise((resolve) => setTimeout(resolve, 2_000));
  }
}

/**
 * A town kept for this script alone, with a ten-minute week. Every run leaves two yetis
 * behind for good, and they should not pile up on the streets of the towns people play in.
 */
const town = {
  id: "0x832fc33f1809015f3745767684eb2ffd3ef7b5a28ad6e438f183bf8c45291ced",
  name: "Test Hollow",
};
const sponsorAddress = await sponsor.address();

// --- a passkey wallet creates a yeti and approves a play key in one signature ---
const wallet = await PasskeyKeypair.getPasskeyInstance(new SoftwarePasskey());
const owner = wallet.toSuiAddress();
const playKey = Ed25519Keypair.generate();
console.log(`wallet   ${owner} (passkey)`);
console.log(`play key ${playKey.toSuiAddress()}`);
console.log(`sponsor  ${sponsorAddress}`);

const before = await fetchTown(town.id);
console.log(`town     ${before.name}: population ${before.population}, week ${before.weekMs} ms`);
check((await fetchYeti(town.id, owner)) === null, "no yeti before creating one");

console.log("create, signed by the passkey");
const look = { fur: 3, skin: 1, tuft: 2 };
const created = await executeSponsored(
  createYetiTx(town.id, { adj: 4, noun: 15 }, look, playKey.toSuiAddress()),
  wallet,
  sponsor,
);
console.log(`  digest ${created.digest}`);
let yeti = await fetchYeti(town.id, owner);
if (!yeti) throw new Error("yeti not found after creating it");
const yetiId = yeti.id;
check(yetiId === yetiIdFor(town.id, owner), "yeti ID matches the client-side derivation");
check(yeti.owner === owner, "the passkey wallet owns the yeti");
check(JSON.stringify(yeti.look) === JSON.stringify(look), "the chosen look is stored on chain");
check(yeti.sessionKey === playKey.toSuiAddress(), "the play key was approved in the same transaction");
check(yeti.sessionExpiresMs > Date.now() + 6 * 86_400_000, "the play key is approved for about a week");
console.log(
  `  ${yetiName(yeti.nameAdj, yeti.nameNoun)}, ${ORIGINS[yeti.origin].name}: ` +
    `${yeti.snow} SNOW, ${yeti.chill} chill, den ${yeti.den}, ice ${yeti.ice}`,
);
check((await fetchTown(town.id)).population === before.population + 1, "town population went up by one");

// --- the play key plays; nobody else can ---
console.log("work three shifts, signed by the play key with no wallet prompt");
for (let i = 0; i < 3; i++) {
  const result = await executeSponsored(workTx(yetiId, 0), playKey, sponsor);
  const shift = result.events.find((event) => event.type.endsWith("::ShiftWorked"));
  check(shift !== undefined, `shift ${i + 1} paid ${shift?.json.pay} SNOW`);
}
const afterWork = (await fetchYeti(town.id, owner))!;
check(afterWork.shifts === 3, "three shifts recorded");

console.log("a stranger tries to play this yeti");
const stranger = Ed25519Keypair.generate();
const strangerResult = await refusal(() => executeSponsored(workTx(yetiId, 0), stranger, sponsor));
check(strangerResult === "ENotYourYeti", `a stranger's move is refused by the chain (${strangerResult})`);
check((await fetchYeti(town.id, owner))!.shifts === 3, "and nothing changed");
const hijack = await refusal(() =>
  executeSponsored(authorizeSessionTx(yetiId, stranger.toSuiAddress()), stranger, sponsor),
);
check(hijack === "ENotYourYeti", `a stranger cannot approve their own play key (${hijack})`);
const selfGrant = await refusal(() =>
  executeSponsored(authorizeSessionTx(yetiId, stranger.toSuiAddress()), playKey, sponsor),
);
check(selfGrant === "ENotYourYeti", `the play key cannot approve another key; only the owner can (${selfGrant})`);
yeti = afterWork;

// --- building on the den ---
console.log("furnish the den and build outside it");
const CUSHION = 1;
const ARCADE = 13;
const SNOWMAN = 1 << 0;
const nothingYet = await fetchHomestead(yetiId);
check(nothingYet.placed.length === 0 && nothingYet.addonsShown === 0, "a new yeti has built nothing");
const firstLayout: Placed[] = [{ kind: CUSHION, x: cells(0), z: cells(-0.5), turn: 3 }];
check(furnishBill(nothingYet.owned, firstLayout) === FURNITURE[CUSHION].cost, "the game quotes the price of one cushion");
const furnished = await executeSponsored(furnishTx(yetiId, firstLayout), playKey, sponsor);
const furnishedEvent = furnished.events.find((event) => event.type.endsWith("::DenFurnished"));
check(Number(furnishedEvent?.json.spent) === FURNITURE[CUSHION].cost, `the chain charged ${furnishedEvent?.json.spent} SNOW for it`);
let home = await fetchHomestead(yetiId);
check(
  home.placed.length === 1 && JSON.stringify(home.placed[0]) === JSON.stringify(firstLayout[0]),
  "the arrangement is stored on chain, where the client expects to find it",
);
check(home.owned[CUSHION] === 1, "and the cushion is owned");
check((await fetchYeti(town.id, owner))!.snow === afterWork.snow - FURNITURE[CUSHION].cost, "SNOW went down by its price");
const moved: Placed[] = [{ kind: CUSHION, x: cells(1.2), z: cells(0.4), turn: 9 }];
const rearranged = await executeSponsored(furnishTx(yetiId, moved), playKey, sponsor);
check(
  Number(rearranged.events.find((event) => event.type.endsWith("::DenFurnished"))?.json.spent) === 0,
  "moving a piece that is already owned is free",
);
await executeSponsored(buildTx(yetiId, SNOWMAN), playKey, sponsor);
home = await fetchHomestead(yetiId);
check(home.addonsShown === SNOWMAN && home.addonsOwned === SNOWMAN, "a snowman stands outside the den");
check(
  (await fetchYeti(town.id, owner))!.snow === afterWork.snow - FURNITURE[CUSHION].cost - ADDONS[0].cost,
  "and was paid for once",
);
const locked = await refusal(() =>
  executeSponsored(furnishTx(yetiId, [{ kind: ARCADE, x: cells(0), z: cells(0), turn: 0 }]), playKey, sponsor),
);
check(locked === "ENotUnlocked", `furniture above the yeti's level is refused (${locked})`);
const outside = await refusal(() =>
  executeSponsored(furnishTx(yetiId, [{ kind: CUSHION, x: 0, z: 0, turn: 0 }]), playKey, sponsor),
);
check(outside === "EBadPlacement", `furniture outside the room is refused (${outside})`);
const redecorated = await refusal(() => executeSponsored(furnishTx(yetiId, []), stranger, sponsor));
check(redecorated === "ENotYourYeti", `a stranger cannot rearrange someone else's den (${redecorated})`);
check((await fetchHomestead(yetiId)).placed.length === 1, "and nothing moved");
yeti = (await fetchYeti(town.id, owner))!;

console.log("projection agrees with the chain");
await new Promise((resolve) => setTimeout(resolve, 3_000));
const predicted = project(yeti, Date.now());
check(predicted.chill >= yeti.chill, `projected chill has regenerated (${yeti.chill} to ${predicted.chill})`);

// Training and a hat are bought only if that leaves enough for the gift and donations below:
// how much SNOW a new yeti has depends on where it was born and on what its shifts turned up.
const KEEP = 20;
if (yeti.snow >= 60 + KEEP) {
  await executeSponsored(trainTx(yetiId), playKey, sponsor);
  const trained = (await fetchYeti(town.id, owner))!;
  check(trained.xp === yeti.xp + 40, `training added 40 XP (level ${levelOf(trained.xp)})`);
  yeti = trained;
}
if (yeti.snow >= 80 + KEEP) {
  await executeSponsored(buyHatTx(yetiId, 1), playKey, sponsor);
  yeti = (await fetchYeti(town.id, owner))!;
  check(yeti.hat === 1, "bought and wore a beanie");
}
const wellBefore = (await fetchTown(town.id)).snowDonated;
await executeSponsored(donateTx(town.id, yetiId, 5), playKey, sponsor);
check((await fetchTown(town.id)).snowDonated === wellBefore + 5, "the Well received a donation");

// --- gifts are delivered to the other player's yeti ---
console.log("send a gift to a second player");
const friend = Ed25519Keypair.generate();
const friendPlayKey = Ed25519Keypair.generate();
await executeSponsored(
  createYetiTx(town.id, { adj: 9, noun: 3 }, { fur: 0, skin: 0, tuft: 0 }, friendPlayKey.toSuiAddress()),
  friend,
  sponsor,
);
const friendYeti = (await fetchYeti(town.id, friend.toSuiAddress()))!;
check((await fetchGifts(friendYeti.id)).length === 0, "the friend's yeti holds no gifts yet");
yeti = (await fetchYeti(town.id, owner))!;
await executeSponsored(sendGiftTx(yetiId, friend.toSuiAddress(), 10, 2), playKey, sponsor);
const gifts = await fetchGifts(friendYeti.id);
check(gifts.length === 1 && gifts[0].amount === 10 && gifts[0].from === owner, "the gift is held by the friend's yeti");
check((await fetchYeti(town.id, owner))!.snow === yeti.snow - 10, "the sender's SNOW went down by 10");
const theft = await refusal(() => executeSponsored(openGiftTx(friendYeti.id, gifts[0].id), playKey, sponsor));
check(theft === "ENotYourYeti", `someone else's play key cannot open it (${theft})`);
await executeSponsored(openGiftTx(friendYeti.id, gifts[0].id), friendPlayKey, sponsor);
check((await fetchYeti(town.id, friend.toSuiAddress()))!.snow === friendYeti.snow + 10, "the friend's play key opened it");
check((await fetchGifts(friendYeti.id)).length === 0, "and the gift is gone");

// --- the journal: whereabouts, visits, greetings and races ---
console.log("the journal: where a yeti goes, whom it meets, and its races");
check((await fetchJournal(yetiId)).races === 0, "a yeti that has done none of it has an empty journal");
await executeSponsored(arriveTx(yetiId, 3), playKey, sponsor);
check((await fetchJournal(yetiId)).place === 3, "turning up at the Move Academy is on chain");
await executeSponsored(visitTx(yetiId, friendYeti.id), playKey, sponsor);
let journal = await fetchJournal(yetiId);
check(journal.place === 10 && journal.host === friendYeti.id && journal.visits === 1, "calling at the friend's den is on chain");
await executeSponsored(greetTx(yetiId, friendYeti.id), playKey, sponsor);
check((await fetchJournal(yetiId)).greetings === 1, "so is stopping the friend for a chat");
check((await fetchJournal(friendYeti.id)).visits === 0, "and none of it wrote to the friend's yeti");
const trespass = await refusal(() => executeSponsored(arriveTx(yetiId, 3), stranger, sponsor));
check(trespass === "ENotYourYeti", `a stranger cannot move someone else's yeti about (${trespass})`);

console.log("quests: the day streak, a daily quest and a mission");
check((await fetchQuestLog(yetiId)).days === 0, "a yeti that has never begun a day has no quest log");
const beforeDay = (await fetchYeti(town.id, owner))!;
const dayBegun = await executeSponsored(beginDayTx(yetiId), playKey, sponsor);
check(dayBegun.events.some((event) => event.type.endsWith("::DayBegun")), "beginning the day is on chain");
let questLog = await fetchQuestLog(yetiId);
const questDay = dayOf(Date.now());
check(questLog.streak === 1 && questLog.days === 1 && Math.abs(questLog.day - questDay) <= 1, "the streak starts at one day");
check((await fetchYeti(town.id, owner))!.snow === beforeDay.snow + 5, "turning up paid 5 SNOW");
await executeSponsored(beginDayTx(yetiId), playKey, sponsor);
check((await fetchQuestLog(yetiId)).days === 1, "beginning the same day twice counts once");
await executeSponsored(greetTx(yetiId, friendYeti.id), playKey, sponsor);
const GREET = 1;
if (todays(questLog.day).includes(GREET)) {
  const doings = { yeti: (await fetchYeti(town.id, owner))!, journal: await fetchJournal(yetiId), log: questLog, day: questLog.day };
  check(dailyProgress(GREET, doings) === 1, "the game sees the greeting count toward today's quest");
  const paid = await executeSponsored(claimDailyTx(yetiId, GREET), playKey, sponsor);
  const done = paid.events.find((event) => event.type.endsWith("::QuestDone"));
  check(Number(done?.json.xp) === 15, "greeting a yeti is one of today's quests, and paid 15 XP");
  const twice = await refusal(() => executeSponsored(claimDailyTx(yetiId, GREET), playKey, sponsor));
  check(twice === "EAlreadyDone", `a quest pays once a day (${twice})`);
} else {
  const notToday = await refusal(() => executeSponsored(claimDailyTx(yetiId, GREET), playKey, sponsor));
  check(notToday === "ENotTodays", `greeting is not one of today's quests, so it does not pay (${notToday})`);
}
const beforeMission = (await fetchYeti(town.id, owner))!;
await executeSponsored(claimMissionTx(yetiId, 0), playKey, sponsor);
check((await fetchYeti(town.id, owner))!.xp === beforeMission.xp + 20, "the first-shift mission paid 20 XP");
questLog = await fetchQuestLog(yetiId);
check(missionPaid(0, { ...NO_DOINGS, log: questLog }) && !missionPaid(1, { ...NO_DOINGS, log: questLog }), "and is marked as paid");
const paidTwice = await refusal(() => executeSponsored(claimMissionTx(yetiId, 0), playKey, sponsor));
check(paidTwice === "EAlreadyDone", `a mission pays once (${paidTwice})`);
const notYet = await refusal(() => executeSponsored(claimMissionTx(yetiId, 10), playKey, sponsor));
check(notYet === "ENotDoneYet", `a mission that is not done does not pay (${notYet})`);
const cheat = await refusal(() => executeSponsored(claimMissionTx(yetiId, 0), stranger, sponsor));
check(cheat === "ENotYourYeti", `a stranger cannot collect for someone else's yeti (${cheat})`);

const begun = await executeSponsored(startRaceTx(yetiId, friendYeti.id), playKey, sponsor);
const raceStarted = begun.events.find((event) => event.type.endsWith("::RaceStarted"));
check(raceStarted !== undefined && Number(raceStarted.json.rival_level) === 1, `the chain drew a course (seed ${raceStarted?.json.seed}) and read the rival's level`);
const racer = (await fetchYeti(town.id, owner))!;
// Chill comes back between moves, so the sure sign is that it now sits ten below the cap or lower.
check(racer.chill <= maxChill(racer.den) - 10, "setting off took 10 chill");
journal = await fetchJournal(yetiId);
check(journal.racing && journal.place === 11, "the yeti is out on the hill, with a race under way");
const tooFast = await refusal(() =>
  executeSponsored(finishRaceTx(yetiId, { timeMs: 10_000, rivalMs: 0, gates: 9, crashes: 0 }), playKey, sponsor),
);
check(tooFast === "EImpossibleTime", `a time nobody could ride is refused (${tooFast})`);
const tooSoon = await refusal(() =>
  executeSponsored(finishRaceTx(yetiId, { timeMs: 240_000, rivalMs: 0, gates: 9, crashes: 0 }), playKey, sponsor),
);
check(tooSoon === "ETimeNotPassed", `a time longer than has really passed is refused (${tooSoon})`);
console.log("  waiting out a 26 second run…");
await new Promise((resolve) => setTimeout(resolve, 27_000));
const raceEnded = await executeSponsored(
  finishRaceTx(yetiId, { timeMs: 26_000, rivalMs: 31_500, gates: 7, crashes: 1 }),
  playKey,
  sponsor,
);
const raceFinished = raceEnded.events.find((event) => event.type.endsWith("::RaceFinished"));
check(raceFinished?.json.won === true, "the chain worked out who won from the two times");
journal = await fetchJournal(yetiId);
check(
  !journal.racing && journal.races === 1 && journal.wins === 1 && journal.bestMs === 26_000,
  "the run is on the record: one race, one win, best 26 seconds",
);
const twice = await refusal(() =>
  executeSponsored(finishRaceTx(yetiId, { timeMs: 26_000, rivalMs: 0, gates: 9, crashes: 0 }), playKey, sponsor),
);
check(twice === "ENoRace", `a race cannot be finished twice (${twice})`);

// --- a race room for several riders, and a bout in the ice ring ---
console.log("a race room: one course, two riders");
const opened = await executeSponsored(openRoomTx(yetiId), playKey, sponsor);
const roomId = String(opened.events.find((event) => event.type.endsWith("::RoomOpened"))!.json.room);
let room = await fetchRoom(roomId);
check(room.host === yetiId && room.riders.length === 1 && room.startedMs === 0, `the room is on chain with its host in it (course ${room.seed})`);
await executeSponsored(joinRoomTx(roomId, friendYeti.id), friendPlayKey, sponsor);
const joinedTwice = await refusal(() => executeSponsored(joinRoomTx(roomId, friendYeti.id), friendPlayKey, sponsor));
check(joinedTwice === "EAlreadyIn", `nobody joins twice (${joinedTwice})`);
const usurped = await refusal(() => executeSponsored(startRoomTx(roomId, friendYeti.id), friendPlayKey, sponsor));
check(usurped === "ENotTheHost", `only the host can set the race off (${usurped})`);
const early = await refusal(() => executeSponsored(finishRoomTx(roomId, friendYeti.id, 30_000), friendPlayKey, sponsor));
check(early === "ENotStarted", `no time counts before the start (${early})`);
await executeSponsored(startRoomTx(roomId, yetiId), playKey, sponsor);
room = await fetchRoom(roomId);
check(room.startedMs > 0 && room.riders.length === 2, "the host set both riders off");

console.log("a bout in the ice ring");
const bout = await executeSponsored(startBoutTx(yetiId, friendYeti.id), playKey, sponsor);
const boutStarted = bout.events.find((event) => event.type.endsWith("::BoutStarted"));
check(boutStarted !== undefined && Number(boutStarted.json.rival_level) === 1, `the chain read the rival's level and drew a seed (${boutStarted?.json.seed})`);
const drawn = await refusal(() => executeSponsored(finishBoutTx(yetiId, 2, 2), playKey, sponsor));
check(drawn === "EBadScore", `a score no best of three can end on is refused (${drawn})`);
const blink = await refusal(() => executeSponsored(finishBoutTx(yetiId, 2, 0), playKey, sponsor));
check(blink === "ETooQuick", `so is a bout over in a blink (${blink})`);

console.log("  waiting out a 26 second run…");
await new Promise((resolve) => setTimeout(resolve, 28_000));
await executeSponsored(finishRoomTx(roomId, friendYeti.id, 26_500), friendPlayKey, sponsor);
await executeSponsored(finishRoomTx(roomId, yetiId, 26_000), playKey, sponsor);
room = await fetchRoom(roomId);
check(room.riders[0].timeMs === 26_000 && room.riders[1].timeMs === 26_500, "both times are in the room, each put there by its own rider");
const finishedTwice = await refusal(() => executeSponsored(finishRoomTx(roomId, yetiId, 25_500), playKey, sponsor));
check(finishedTwice === "EAlreadyFinished", `a rider finishes once (${finishedTwice})`);
journal = await fetchJournal(yetiId);
check(journal.races === 2 && journal.wins === 2 && journal.bestMs === 26_000, "the run is on the rider's own record too");
await executeSponsored(finishBoutTx(yetiId, 2, 1), playKey, sponsor);
const fights = await fetchKombat(yetiId);
check(fights.bouts === 1 && fights.wins === 1, "the bout is on the record: one fought, one won");
check((await fetchKombat(friendYeti.id)).bouts === 0, "and nothing was written to the yeti that was fought");
const boutTwice = await refusal(() => executeSponsored(finishBoutTx(yetiId, 2, 0), playKey, sponsor));
check(boutTwice === "ENoBout", `a bout cannot be finished twice (${boutTwice})`);

// --- what a yeti wears and carries: each thing is an object of its own ---
console.log("gear: a scarf is bought, worn, sent to the wallet, handed back and given away");
const SCARF = gearOf(1)!;
check((await fetchKit(yetiId)).things.length === 0, "a yeti that has bought nothing has nothing with it");
// How much SNOW is left by now depends on where the yeti was born, so work until there is enough.
let shopper = (await fetchYeti(town.id, owner))!;
while (shopper.snow < SCARF.cost + 5) {
  await new Promise((resolve) => setTimeout(resolve, 6_000));
  await executeSponsored(workTx(yetiId, 0), playKey, sponsor);
  shopper = (await fetchYeti(town.id, owner))!;
}
const bought = await executeSponsored(buyGearTx(yetiId, SCARF.kind), playKey, sponsor);
const gearBought = bought.events.find((event) => event.type.endsWith("::GearBought"));
const scarfId = String(gearBought?.json.gear);
check(Number(gearBought?.json.price) === SCARF.cost, `the chain charged ${gearBought?.json.price} SNOW for a ${SCARF.name}`);
check((await fetchYeti(town.id, owner))!.snow === shopper.snow - SCARF.cost, "and the yeti's SNOW went down by that");
let kit = await fetchKit(yetiId);
check(
  kit.things.length === 1 && kit.things[0].kind === SCARF.kind && kit.things[0].id === scarfId && kit.neck === SCARF.kind,
  "the yeti has it and has it on, where the client expects to read that",
);
const { object: scarf } = await client.getObject({ objectId: scarfId, include: { content: true } });
check(
  scarf.type === `${GEAR_PACKAGE_ID}::gear::Gear` && parseGear(scarf.content).kind === SCARF.kind,
  `the scarf is an object of its own on chain (${scarfId.slice(0, 10)}…)`,
);
const again = await refusal(() => executeSponsored(buyGearTx(yetiId, SCARF.kind), playKey, sponsor));
check(again === "EAlreadyHave", `a yeti cannot buy what it already has (${again})`);
const tooGood = await refusal(() => executeSponsored(buyGearTx(yetiId, 9), playKey, sponsor));
check(tooGood === "ENotUnlocked", `the best board waits for a higher level (${tooGood})`);
const undressed = await refusal(() => executeSponsored(takeOffGearTx(yetiId, NECK), stranger, sponsor));
check(undressed === "ENotYourYeti", `a stranger cannot take it off someone else's yeti (${undressed})`);
const pinched = await refusal(() => executeSponsored(handOverGearTx(yetiId, friendYeti.id, SCARF.kind), friendPlayKey, sponsor));
check(pinched === "ENotYourYeti", `nor can another player help themselves to it (${pinched})`);
await executeSponsored(takeOffGearTx(yetiId, NECK), playKey, sponsor);
kit = await fetchKit(yetiId);
check(kit.neck === 0 && kit.things.length === 1, "taken off, it is still the yeti's");
await executeSponsored(wearGearTx(yetiId, SCARF.kind), playKey, sponsor);
check((await fetchKit(yetiId)).neck === SCARF.kind, "and it goes back on for nothing");

check((await fetchWalletGear(owner)).length === 0, "the wallet holds no gear yet");
await executeSponsored(sendGearHomeTx(yetiId, SCARF.kind), playKey, sponsor);
const inWallet = await fetchWalletGear(owner);
check(inWallet.length === 1 && inWallet[0].id === scarfId, "sent home, the same scarf is in the owner's wallet");
kit = await fetchKit(yetiId);
check(kit.things.length === 0 && kit.neck === 0, "and the yeti no longer has it, or has it on");
const notMine = await refusal(() => executeSponsored(giveGearTx(yetiId, scarfId), friend, sponsor));
check(notMine !== "ACCEPTED", "nobody but the wallet that holds it can hand it on");
await executeSponsored(giveGearTx(yetiId, scarfId), wallet, sponsor);
kit = await fetchKit(yetiId);
check(kit.things.length === 1 && kit.things[0].id === scarfId && kit.neck === 0, "the wallet hands it back to the yeti, which has not put it on");
check((await fetchWalletGear(owner)).length === 0, "and it has left the wallet");

await executeSponsored(handOverGearTx(yetiId, friendYeti.id, SCARF.kind), playKey, sponsor);
check((await fetchKit(yetiId)).things.length === 0, "given to the friend's yeti, it is gone from this one");
let friendKit = await fetchKit(friendYeti.id);
check(friendKit.things.length === 1 && friendKit.things[0].id === scarfId && friendKit.neck === 0, "and the friend's yeti has the very same scarf");
await executeSponsored(wearGearTx(friendYeti.id, SCARF.kind), friendPlayKey, sponsor);
friendKit = await fetchKit(friendYeti.id);
check(friendKit.neck === SCARF.kind, "which the friend puts on");

// --- replacing and ending a play key ---
console.log("the passkey approves a new play key, as on a new device");
const secondKey = Ed25519Keypair.generate();
await executeSponsored(authorizeSessionTx(yetiId, secondKey.toSuiAddress()), wallet, sponsor);
const oldKey = await refusal(() => executeSponsored(workTx(yetiId, 0), playKey, sponsor));
check(oldKey === "ENotYourYeti", `the old play key stops working (${oldKey})`);
await executeSponsored(donateTx(town.id, yetiId, 1), secondKey, sponsor);
check(true, "the new play key works");
await executeSponsored(endSessionTx(yetiId), secondKey, sponsor);
const ended = await refusal(() => executeSponsored(donateTx(town.id, yetiId, 1), secondKey, sponsor));
check(ended === "ENotYourYeti", `a play key that ended its own access is locked out (${ended})`);
await executeSponsored(donateTx(town.id, yetiId, 1), wallet, sponsor);
check(true, "the passkey wallet can always play its own yeti directly");

console.log("neighbours");
const neighbours = await fetchNeighbours(town.id);
check(neighbours.some((n) => n.id === yetiId), "the new yeti shows up in the town's neighbour list");
check(
  neighbours.every((n, index) => n.house === index),
  "every yeti has a house number, counted from 0 in the order they were created",
);
const mine = neighbours.find((n) => n.id === yetiId)!;
const theirs = neighbours.find((n) => n.id === friendYeti.id)!;
check(theirs.house === mine.house + 1, `the friend, created next, lives next door (houses ${mine.house} and ${theirs.house})`);
check(
  mine.home.addonsShown === SNOWMAN && mine.home.placed.length === 1,
  "the town list carries what each yeti has built",
);
check(theirs.home.placed.length === 0 && theirs.home.addonsShown === 0, "and nothing for a yeti that has built nothing");
check(mine.journal.races === 2 && theirs.journal.races === 1, "and what each has been up to");
check(theirs.kit.neck === 1 && mine.kit.things.length === 0, "and what each has on: the friend wears the scarf");
console.log(`  ${neighbours.length} yeti(s) in ${town.name}`);

// --- the sponsor only pays for this game ---
console.log("sponsor refuses what it should");
const checkIn = `${PACKAGE_ID}::game::check_in`;
const foreignCall = "0x2::clock::timestamp_ms";

/** Build a transaction shaped like a sponsored one and ask the validator about it. */
async function verdict(gasOwner: string, budget: number, build: (tx: Transaction) => void) {
  const tx = new Transaction();
  tx.setSender(owner);
  tx.setGasOwner(gasOwner);
  tx.setGasPayment([]);
  tx.setGasBudget(budget);
  tx.setGasPrice(1_000);
  build(tx);
  return rejectReason(await tx.build({ client }), sponsorAddress);
}

const honest = await verdict(sponsorAddress, 10_000_000, (tx) => {
  tx.moveCall({ target: checkIn, arguments: [tx.object(yetiId)] });
});
check(honest === null, "an ordinary game move is accepted");
const outing = await verdict(sponsorAddress, 10_000_000, (tx) => {
  tx.moveCall({ target: `${PACKAGE_ID}::journal::arrive`, arguments: [tx.object(yetiId), tx.pure.u8(1)] });
});
check(outing === null, "so is a move in the journal");
const dressing = await verdict(sponsorAddress, 10_000_000, (tx) => {
  tx.moveCall({ target: `${PACKAGE_ID}::gear::take_off`, arguments: [tx.object(yetiId), tx.pure.u8(NECK)] });
});
check(dressing === null, "and a move that changes what a yeti has on");
const foreign = await verdict(sponsorAddress, 10_000_000, (tx) => {
  tx.moveCall({ target: foreignCall, arguments: [tx.object.clock()] });
});
check(foreign === "Only calls to the game are sponsored", `a call to another package is refused (${foreign})`);
const mixed = await verdict(sponsorAddress, 10_000_000, (tx) => {
  tx.moveCall({ target: checkIn, arguments: [tx.object(yetiId)] });
  tx.moveCall({ target: foreignCall, arguments: [tx.object.clock()] });
});
check(mixed === "Only calls to the game are sponsored", `a game move bundled with a foreign call is refused (${mixed})`);
const greedy = await verdict(sponsorAddress, 60_000_000, (tx) => {
  tx.moveCall({ target: checkIn, arguments: [tx.object(yetiId)] });
});
check(greedy === "Gas budget is missing or too high", `an oversized gas budget is refused (${greedy})`);
const wrongOwner = await verdict(owner, 10_000_000, (tx) => {
  tx.moveCall({ target: checkIn, arguments: [tx.object(yetiId)] });
});
check(
  wrongOwner === "Transaction does not name this sponsor as the gas owner",
  `a transaction naming another gas owner is refused (${wrongOwner})`,
);

// --- real SUI: the wallet signs for it and pays its own fee ---
console.log("real SUI moves from wallet to wallet");
check(parseSui("0.05") === 50_000_000n && parseSui("1.") === 1_000_000_000n, "amounts are read as typed");
check(parseSui("0") === null && parseSui("-1") === null && parseSui("1e3") === null, "nonsense amounts are refused");
check(formatSui(1_234_500_000_000n) === "1,234.5", "amounts are shown without trailing zeros");
check((await resolveRecipient(owner)) === owner, "a full address is accepted as it stands");
check((await resolveRecipient("not-an-address")) === null, "a mistyped recipient is refused");

// Start the wallet off with a little test SUI from the sponsor address, as the faucet would.
const treasury = Ed25519Keypair.fromSecretKey(env.SPONSOR_SECRET_KEY);
const seeded = await client.signAndExecuteTransaction({ transaction: sendSuiTx(owner, 50_000_000n), signer: treasury });
await client.waitForTransaction({ digest: (seeded.Transaction ?? seeded.FailedTransaction).digest });
check((await fetchSuiBalance(owner)) === 50_000_000n, "the wallet holds 0.05 SUI");

const friendAddress = friend.toSuiAddress();
const friendBefore = await fetchSuiBalance(friendAddress);
const payment = await executeAsWallet(sendSuiTx(friendAddress, 10_000_000n), wallet);
console.log(`  digest ${payment.digest}`);
check((await fetchSuiBalance(friendAddress)) === friendBefore + 10_000_000n, "the friend received exactly 0.01 SUI");
const left = await fetchSuiBalance(owner);
check(left < 40_000_000n && left > 30_000_000n, `the passkey wallet paid its own fee (${formatSui(left, 6)} SUI left)`);

const tooMuch = await refusal(() => executeAsWallet(sendSuiTx(friendAddress, 5_000_000_000n), wallet));
check(tooMuch === "ENotEnoughSui", `sending more than the wallet holds is refused before signing (${tooMuch})`);
const borrowed = await verdict(sponsorAddress, 10_000_000, (tx) => {
  tx.transferObjects([tx.coin({ balance: 1_000n, useGasCoin: false })], friendAddress);
});
check(borrowed === "Only calls to the game are sponsored", `the sponsor will not pay for a SUI transfer (${borrowed})`);

// --- the market between players ---
console.log("the market between players");
await executeAsWallet(cetusFaucetTx(), wallet);
check((await fetchTokenBalance(owner, USDC)) === 100_000_000n, "the wallet got 100 test USDC to sell");
await executeAsWallet(makeOfferTx(USDC, 5_000_000n, SUI, 4_000_000n), wallet);
let standing = await offersOf(owner, 1);
check(
  standing.length === 1 && standing[0].amount === 5_000_000n && standing[0].price === 4_000_000n && standing[0].give.symbol === "USDC",
  "5 USDC for 0.004 SUI is up for sale, held by the offer",
);
check((await fetchTokenBalance(owner, USDC)) === 95_000_000n, "and has left the seller's wallet");
const grab = await refusal(() => executeAsWallet(withdrawOfferTx(standing[0], friendAddress), friend));
check(grab === "ENotYourOffer", `nobody but the seller can take the offer down (${grab})`);
const sponsoredTrade = await verdict(sponsorAddress, 10_000_000, (tx) => {
  const goods = tx.moveCall({
    target: `${PACKAGE_ID}::market::withdraw`,
    typeArguments: [USDC.type, SUI.type],
    arguments: [tx.object(standing[0].id)],
  });
  tx.transferObjects([goods], owner);
});
check(sponsoredTrade === "Only calls to the game are sponsored", `the sponsor will not pay for trading (${sponsoredTrade})`);
const sellerSui = await fetchSuiBalance(owner);
await executeAsWallet(takeOfferTx(standing[0], friendAddress), friend);
check((await fetchTokenBalance(friendAddress, USDC)) === 5_000_000n, "the friend paid and got the 5 USDC");
check((await fetchSuiBalance(owner)) === sellerSui + 4_000_000n, "and the seller was paid exactly 0.004 SUI");
check((await fetchOffers()).every((offer) => offer.id !== standing[0].id), "the offer is gone from the market");
await executeAsWallet(makeOfferTx(USDC, 10_000_000n, SUI, 9_000_000n), wallet);
standing = await offersOf(owner, 1);
await executeAsWallet(withdrawOfferTx(standing[0], owner), wallet);
check((await fetchTokenBalance(owner, USDC)) === 95_000_000n, "an offer the seller takes down comes back whole");

console.log("\nALL CHECKS PASSED");
