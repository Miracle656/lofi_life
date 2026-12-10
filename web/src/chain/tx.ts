/** Transaction builders: one per entry function in game.move. */
import { Transaction } from "@mysten/sui/transactions";
import { MODULE, PACKAGE_ID } from "../config";
import { layoutBytes, type Placed } from "../game/furnishings";
import type { Look } from "./types";

const target = (fn: string) => `${PACKAGE_ID}::${MODULE}::${fn}`;

/** How long a play key is approved for: seven days. The contract allows up to thirty. */
export const SESSION_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Create a yeti. Signed by the owner's wallet. The same transaction approves `playKey` to
 * make game moves, so the owner is not asked to sign again until that approval runs out.
 */
export function createYetiTx(
  townId: string,
  name: { adj: number; noun: number },
  look: Look,
  playKey: string,
): Transaction {
  const tx = new Transaction();
  tx.moveCall({
    target: target("create"),
    arguments: [
      tx.object(townId),
      tx.pure.u8(name.adj),
      tx.pure.u8(name.noun),
      tx.pure.u8(look.fur),
      tx.pure.u8(look.skin),
      tx.pure.u8(look.tuft),
      tx.pure.address(playKey),
      tx.pure.u64(SESSION_MS),
      tx.object.random(),
    ],
  });
  return tx;
}

/** Approve a play key for an existing yeti. Signed by the owner's wallet. */
export function authorizeSessionTx(yetiId: string, playKey: string): Transaction {
  const tx = new Transaction();
  tx.moveCall({
    target: target("authorize_session"),
    arguments: [tx.object(yetiId), tx.pure.address(playKey), tx.pure.u64(SESSION_MS)],
  });
  return tx;
}

export function workTx(yetiId: string, job: number): Transaction {
  const tx = new Transaction();
  tx.moveCall({
    target: target("work"),
    arguments: [tx.object(yetiId), tx.pure.u8(job), tx.object.random()],
  });
  return tx;
}

function simple(fn: string, yetiId: string): Transaction {
  const tx = new Transaction();
  tx.moveCall({ target: target(fn), arguments: [tx.object(yetiId)] });
  return tx;
}

export const trainTx = (yetiId: string) => simple("train", yetiId);
export const snackTx = (yetiId: string) => simple("snack", yetiId);
export const upgradeDenTx = (yetiId: string) => simple("upgrade_den", yetiId);
export const checkInTx = (yetiId: string) => simple("check_in", yetiId);
export const endSessionTx = (yetiId: string) => simple("end_session", yetiId);

export function buyIceTx(yetiId: string, blocks: number): Transaction {
  const tx = new Transaction();
  tx.moveCall({ target: target("buy_ice"), arguments: [tx.object(yetiId), tx.pure.u64(blocks)] });
  return tx;
}

export function buyHatTx(yetiId: string, hat: number): Transaction {
  const tx = new Transaction();
  tx.moveCall({ target: target("buy_hat"), arguments: [tx.object(yetiId), tx.pure.u8(hat)] });
  return tx;
}

/**
 * Save the whole arrangement of a den's furniture. The contract buys whatever in it is not
 * owned yet, so one move covers shopping, moving things round and putting things away.
 */
export function furnishTx(yetiId: string, placed: Placed[]): Transaction {
  const tx = new Transaction();
  tx.moveCall({
    target: target("furnish"),
    arguments: [tx.object(yetiId), tx.pure.vector("u8", layoutBytes(placed))],
  });
  return tx;
}

/** Set which add-ons stand outside a den, one bit each. New ones are bought in the same move. */
export function buildTx(yetiId: string, addons: number): Transaction {
  const tx = new Transaction();
  tx.moveCall({ target: target("build"), arguments: [tx.object(yetiId), tx.pure.u32(addons)] });
  return tx;
}

// ---------- quests: the day streak, the daily quests and the missions ----------

const quests = (fn: string) => `${PACKAGE_ID}::quests::${fn}`;

/** Begin the day: count it toward the streak, and note where the yeti's counts stand. */
export function beginDayTx(yetiId: string): Transaction {
  const tx = new Transaction();
  tx.moveCall({ target: quests("begin_day"), arguments: [tx.object(yetiId)] });
  return tx;
}

/** Be paid for one of today's quests. The chain checks that it is done. */
export function claimDailyTx(yetiId: string, quest: number): Transaction {
  const tx = new Transaction();
  tx.moveCall({ target: quests("claim_daily"), arguments: [tx.object(yetiId), tx.pure.u8(quest)] });
  return tx;
}

/** Be paid for a mission. The chain checks that it is done. */
export function claimMissionTx(yetiId: string, mission: number): Transaction {
  const tx = new Transaction();
  tx.moveCall({ target: quests("claim_mission"), arguments: [tx.object(yetiId), tx.pure.u8(mission)] });
  return tx;
}

// ---------- the journal: where a yeti goes, whom it meets, and its races ----------

const journal = (fn: string) => `${PACKAGE_ID}::journal::${fn}`;

/** Say where the yeti has turned up: 0 the square, 1 to 8 the places, 9 at home, 11 on the hill. */
export function arriveTx(yetiId: string, place: number): Transaction {
  const tx = new Transaction();
  tx.moveCall({ target: journal("arrive"), arguments: [tx.object(yetiId), tx.pure.u8(place)] });
  return tx;
}

/** Call at another yeti's den. */
export function visitTx(yetiId: string, hostId: string): Transaction {
  const tx = new Transaction();
  tx.moveCall({ target: journal("visit"), arguments: [tx.object(yetiId), tx.object(hostId)] });
  return tx;
}

/** Stop another yeti for a chat. */
export function greetTx(yetiId: string, otherId: string): Transaction {
  const tx = new Transaction();
  tx.moveCall({ target: journal("greet"), arguments: [tx.object(yetiId), tx.object(otherId)] });
  return tx;
}

/** Challenge another yeti to a snowboard race. The chain draws the course and takes the chill. */
export function startRaceTx(yetiId: string, rivalId: string): Transaction {
  const tx = new Transaction();
  tx.moveCall({
    target: journal("start_race"),
    arguments: [tx.object(yetiId), tx.object(rivalId), tx.object.random()],
  });
  return tx;
}

/** Put a finished race on the record. `rivalMs` is zero if the rival had not reached the bottom. */
export function finishRaceTx(
  yetiId: string,
  run: { timeMs: number; rivalMs: number; gates: number; crashes: number },
): Transaction {
  const tx = new Transaction();
  tx.moveCall({
    target: journal("finish_race"),
    arguments: [
      tx.object(yetiId),
      tx.pure.u64(run.timeMs),
      tx.pure.u64(run.rivalMs),
      tx.pure.u8(Math.min(255, run.gates)),
      tx.pure.u8(Math.min(255, run.crashes)),
    ],
  });
  return tx;
}

// ---------- race rooms: one course, several riders ----------

const rooms = (fn: string) => `${PACKAGE_ID}::rooms::${fn}`;

/** Open a room for a race. The chain draws the course, and the host is its first rider. */
export function openRoomTx(yetiId: string): Transaction {
  const tx = new Transaction();
  tx.moveCall({ target: rooms("open"), arguments: [tx.object(yetiId), tx.object.random()] });
  return tx;
}

export function joinRoomTx(roomId: string, yetiId: string): Transaction {
  const tx = new Transaction();
  tx.moveCall({ target: rooms("join"), arguments: [tx.object(roomId), tx.object(yetiId)] });
  return tx;
}

/** Set everyone in the room off. Only its host can. */
export function startRoomTx(roomId: string, yetiId: string): Transaction {
  const tx = new Transaction();
  tx.moveCall({ target: rooms("start"), arguments: [tx.object(roomId), tx.object(yetiId)] });
  return tx;
}

/** Report a rider's time at the bottom. */
export function finishRoomTx(roomId: string, yetiId: string, timeMs: number): Transaction {
  const tx = new Transaction();
  tx.moveCall({ target: rooms("finish"), arguments: [tx.object(roomId), tx.object(yetiId), tx.pure.u64(timeMs)] });
  return tx;
}

// ---------- the ice ring ----------

/** Challenge another yeti to a bout. The chain takes the chill and says how well the rival fights. */
export function startBoutTx(yetiId: string, rivalId: string): Transaction {
  const tx = new Transaction();
  tx.moveCall({
    target: `${PACKAGE_ID}::kombat::start_bout`,
    arguments: [tx.object(yetiId), tx.object(rivalId), tx.object.random()],
  });
  return tx;
}

/** Put a finished bout on the record: the rounds won and lost. */
export function finishBoutTx(yetiId: string, roundsWon: number, roundsLost: number): Transaction {
  const tx = new Transaction();
  tx.moveCall({
    target: `${PACKAGE_ID}::kombat::finish_bout`,
    arguments: [tx.object(yetiId), tx.pure.u8(roundsWon), tx.pure.u8(roundsLost)],
  });
  return tx;
}

// ---------- what a yeti wears and carries ----------

const gear = (fn: string) => `${PACKAGE_ID}::gear::${fn}`;

/** Buy a scarf, a jacket or a board. The chain makes it, and the yeti has it on at once. */
export function buyGearTx(yetiId: string, kind: number): Transaction {
  const tx = new Transaction();
  tx.moveCall({ target: gear("buy"), arguments: [tx.object(yetiId), tx.pure.u8(kind)] });
  return tx;
}

/** Put on something the yeti has with it. */
export function wearGearTx(yetiId: string, kind: number): Transaction {
  const tx = new Transaction();
  tx.moveCall({ target: gear("wear"), arguments: [tx.object(yetiId), tx.pure.u8(kind)] });
  return tx;
}

/** Take off what is worn in one place: 0 the neck, 1 the body, 2 the board. The yeti keeps it. */
export function takeOffGearTx(yetiId: string, slot: number): Transaction {
  const tx = new Transaction();
  tx.moveCall({ target: gear("take_off"), arguments: [tx.object(yetiId), tx.pure.u8(slot)] });
  return tx;
}

/** Send something the yeti has to its owner's wallet. */
export function sendGearHomeTx(yetiId: string, kind: number): Transaction {
  const tx = new Transaction();
  tx.moveCall({ target: gear("send_home"), arguments: [tx.object(yetiId), tx.pure.u8(kind)] });
  return tx;
}

/** Give something the yeti has straight to another yeti. */
export function handOverGearTx(yetiId: string, toYetiId: string, kind: number): Transaction {
  const tx = new Transaction();
  tx.moveCall({
    target: gear("hand_over"),
    arguments: [tx.object(yetiId), tx.object(toYetiId), tx.pure.u8(kind)],
  });
  return tx;
}

/** Put a thing that is in the wallet into a yeti's keeping. Signed by the wallet that has it. */
export function giveGearTx(yetiId: string, gearId: string): Transaction {
  const tx = new Transaction();
  tx.moveCall({ target: gear("give"), arguments: [tx.object(yetiId), tx.object(gearId)] });
  return tx;
}

/** `recipient` is the other player's wallet address; the contract delivers to their yeti. */
export function sendGiftTx(
  yetiId: string,
  recipient: string,
  amount: number,
  emote: number,
): Transaction {
  const tx = new Transaction();
  tx.moveCall({
    target: target("send_gift"),
    arguments: [
      tx.object(yetiId),
      tx.pure.address(recipient),
      tx.pure.u64(amount),
      tx.pure.u8(emote),
    ],
  });
  return tx;
}

export function openGiftTx(yetiId: string, giftId: string): Transaction {
  const tx = new Transaction();
  tx.moveCall({ target: target("open_gift"), arguments: [tx.object(yetiId), tx.object(giftId)] });
  return tx;
}

/**
 * Send real SUI from the player's wallet to another address. Unlike everything above, this is
 * not a game move: the wallet signs it and pays its own fee, and the sponsor is not involved.
 */
export function sendSuiTx(recipient: string, mist: bigint): Transaction {
  const tx = new Transaction();
  tx.transferObjects([tx.coin({ balance: mist })], recipient);
  return tx;
}

export function donateTx(townId: string, yetiId: string, amount: number): Transaction {
  const tx = new Transaction();
  tx.moveCall({
    target: target("donate"),
    arguments: [tx.object(townId), tx.object(yetiId), tx.pure.u64(amount)],
  });
  return tx;
}
