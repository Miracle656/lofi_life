/**
 * Sending transactions.
 *
 * Game moves are paid for by the sponsor, so players never need SUI to play: whoever signs a
 * move (the passkey wallet or the play key) names the sponsor as gas payer, and the sponsor
 * endpoint co-signs. Moving real SUI is different: the wallet signs it and pays its own fee.
 *
 * This module is free of browser storage so the same code runs in the end-to-end script.
 */
import type { Signer } from "@mysten/sui/cryptography";
import type { Transaction } from "@mysten/sui/transactions";
import { toBase64 } from "@mysten/sui/utils";
import { client } from "./client";

export type Sponsor = {
  address(): Promise<string>;
  sign(bytes: Uint8Array): Promise<string>;
};

let sponsorAddress: Promise<string> | undefined;

/** The sponsor endpoint served by this app at /api/sponsor. */
export const httpSponsor: Sponsor = {
  address() {
    sponsorAddress ??= fetch("/api/sponsor")
      .then(async (res) => {
        const body = (await res.json()) as { address?: string; error?: string };
        if (!res.ok || !body.address) throw new Error(body.error ?? "The gas sponsor is offline");
        return body.address;
      })
      .catch((error) => {
        sponsorAddress = undefined;
        throw error;
      });
    return sponsorAddress;
  },
  async sign(bytes) {
    const res = await fetch("/api/sponsor", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ bytes: toBase64(bytes) }),
    });
    const body = (await res.json()) as { signature?: string; error?: string };
    if (!res.ok || !body.signature) throw new Error(body.error ?? "The gas sponsor refused");
    return body.signature;
  },
};

/** Abort codes from game.move, mapped to what the player should read. */
const MOVE_ERRORS: Record<string, string> = {
  EAlreadyCreated: "You already have a yeti in this town.",
  ENotYourYeti: "This device is no longer approved to play your yeti. Approve it again with your passkey.",
  EBadSession: "That play key approval is not valid.",
  EBadLook: "That look is not available.",
  ELevelTooLow: "Your yeti's level is too low for this job.",
  ETooWarm: "Not enough chill. Let your yeti cool down first.",
  ENotEnoughSnow: "Not enough SNOW.",
  ESnackTooSoon: "Only one snow cone per day.",
  ENoDen: "You need a den before you can stock ice.",
  EDenMaxed: "Your den is already a Glacier Lodge.",
  ESelfGift: "You cannot send a gift to yourself.",
  EMustWorkFirst: "Work a few shifts before sending gifts.",
  EBadAmount: "That amount is out of range.",
  EWrongTown: "This yeti lives in a different town.",
  EWrongVersion: "This town runs a different version of the game.",
  EBadLayout: "That arrangement could not be read.",
  ETooMuchFurniture: "A den holds at most 24 pieces of furniture.",
  EUnknownFurniture: "There is no such piece of furniture.",
  EBadPlacement: "Furniture has to stand inside the den.",
  EUnknownAddon: "There is no such add-on.",
  ENotUnlocked: "Your yeti's level is too low to buy that.",
  EUnknownPlace: "There is no such place.",
  ENotANeighbour: "That yeti lives in a different town.",
  ENoRace: "There is no race under way to finish.",
  EImpossibleTime: "Nobody gets down the hill that fast.",
  ETimeNotPassed: "That much time has not passed since the race began.",
  EUnknownQuest: "There is no such quest.",
  ENotTodays: "That quest is not one of today's.",
  EAlreadyDone: "You have collected that already.",
  ENotDoneYet: "There is more to do before you can collect that.",
  ENothingOffered: "An offer has to have something in it.",
  ENoPrice: "An offer has to ask a price.",
  EWrongPayment: "An offer is taken for exactly the price asked.",
  ENotYourOffer: "Only whoever made an offer can withdraw it.",
  ERoomFull: "That race already has eight riders.",
  EAlreadyIn: "Your yeti is already in that race.",
  ENotInRoom: "Your yeti is not in that race.",
  EAlreadyStarted: "That race has already set off.",
  ENotStarted: "The race has not been started yet.",
  ENotTheHost: "Only the yeti that opened the room can start the race.",
  EAlreadyFinished: "Your time for that race is already in.",
  ENoBout: "There is no bout under way to finish.",
  EBadScore: "A bout ends when one side has won two rounds.",
  ETooQuick: "Two rounds cannot be over that soon.",
  EUnknownGear: "There is no such scarf, jacket or board.",
  EAlreadyHave: "That yeti already has one of those.",
  ENotHeld: "Your yeti does not have one of those with it.",
  EUnknownSlot: "There is nothing worn there to take off.",
};

const NOT_ENOUGH_SUI = "Not enough SUI in your wallet for that and the network fee.";

/** A move the chain rejected. `code` is the abort name from game.move when it is known. */
export class GameError extends Error {
  code: string | null;
  constructor(message: string, code: string | null, cause: unknown) {
    super(message, { cause });
    this.code = code;
  }
}

function moveErrorIn(raw: string): string | null {
  return Object.keys(MOVE_ERRORS).find((name) => raw.includes(name)) ?? null;
}

/** The ways the network says a wallet cannot cover a payment or its fee. */
const isShortOfSui = (raw: string) =>
  /insufficient|not enough|no valid gas|gas selection|unable to (find|select)|balance.*(lower|less)/i.test(raw);

export type GameEvent = { type: string; json: Record<string, unknown> };

export type MoveResult = {
  digest: string;
  events: GameEvent[];
  /** What each address gained or lost of each coin, in the coin's smallest units. */
  balances: { coinType: string; address: string; amount: string }[];
};

/** A request that lost its connection before it was answered, as one made after a long pause can. */
const wasDropped = (raw: string) => /fetch failed|failed to fetch|network ?error|ECONNRESET|socket hang up/i.test(raw);

/**
 * Building dry-runs the transaction, so one the rules reject fails here, before anything is
 * signed. It only reads from the network, so if the connection drops it is simply tried again.
 */
async function build(tx: Transaction, ownFunds: boolean): Promise<Uint8Array> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await tx.build({ client });
    } catch (error) {
      const raw = error instanceof Error ? error.message : String(error);
      const code = moveErrorIn(raw);
      if (code) throw new GameError(MOVE_ERRORS[code], code, raw);
      if (ownFunds && isShortOfSui(raw)) throw new GameError(NOT_ENOUGH_SUI, "ENotEnoughSui", raw);
      if (attempt >= 2 || !wasDropped(raw)) throw error;
      await new Promise((resolve) => setTimeout(resolve, 500 * (attempt + 1)));
    }
  }
}

/** Send a signed transaction and wait until its result is readable, so a follow-up query sees it. */
async function send(bytes: Uint8Array, signatures: string[], ownFunds: boolean): Promise<MoveResult> {
  const result = await client.executeTransaction({
    transaction: bytes,
    signatures,
    include: { effects: true, events: true, balanceChanges: true },
  });
  const executed = result.Transaction ?? result.FailedTransaction;
  if (!executed.status.success) {
    const raw = JSON.stringify(executed.status.error ?? "");
    const code = moveErrorIn(raw);
    if (code) throw new GameError(MOVE_ERRORS[code], code, raw);
    if (ownFunds && isShortOfSui(raw)) throw new GameError(NOT_ENOUGH_SUI, "ENotEnoughSui", raw);
    throw new GameError(ownFunds ? "That did not go through. Try again." : "The move did not go through. Try again.", null, raw);
  }
  await client.waitForTransaction({ digest: executed.digest });

  return {
    digest: executed.digest,
    events: (executed.events ?? []).map((event) => ({
      type: event.eventType,
      json: (event.json ?? {}) as Record<string, unknown>,
    })),
    balances: executed.balanceChanges ?? [],
  };
}

/**
 * Build, sign and execute a game move, with the sponsor paying gas from its address balance.
 */
export async function executeSponsored(
  tx: Transaction,
  signer: Signer,
  sponsor: Sponsor = httpSponsor,
): Promise<MoveResult> {
  tx.setSender(signer.toSuiAddress());
  tx.setGasOwner(await sponsor.address());
  tx.setGasPayment([]);
  const bytes = await build(tx, false);
  const [user, sponsorSignature] = await Promise.all([signer.signTransaction(bytes), sponsor.sign(bytes)]);
  return send(bytes, [user.signature, sponsorSignature], false);
}

/**
 * Build, sign and execute a transaction that the wallet pays for itself. This is the path for
 * anything that moves the player's own SUI: the sponsor never sees it and never signs it.
 */
export async function executeAsWallet(tx: Transaction, wallet: Signer): Promise<MoveResult> {
  tx.setSender(wallet.toSuiAddress());
  const bytes = await build(tx, true);
  const { signature } = await wallet.signTransaction(bytes);
  return send(bytes, [signature], true);
}

/** Turn anything thrown while playing into one line for the player. */
export function friendlyError(error: unknown): string {
  if (error instanceof GameError) return error.message;
  const raw = error instanceof Error ? error.message : String(error);
  const code = moveErrorIn(raw);
  if (code) return MOVE_ERRORS[code];
  if (error instanceof Error && error.name === "NotAllowedError") {
    return "The passkey prompt was closed before it finished. Try again.";
  }
  if (/sponsor|slow down/i.test(raw)) return raw;
  if (/fetch|network|unavailable|timeout/i.test(raw)) {
    return "Could not reach the network. Check your connection and try again.";
  }
  return "Something went wrong. Try again.";
}
