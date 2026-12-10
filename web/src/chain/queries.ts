/** Reads of game state. Everything here is a plain query; nothing is signed. */
import { bcs } from "@mysten/sui/bcs";
import { deriveDynamicFieldID, deriveObjectID, isValidSuiAddress } from "@mysten/sui/utils";
import {
  ARENA_PACKAGE_ID,
  GEAR_PACKAGE_ID,
  HOMESTEAD_PACKAGE_ID,
  JOURNAL_PACKAGE_ID,
  QUESTS_PACKAGE_ID,
  MODULE,
  ORIGINAL_PACKAGE_ID,
} from "../config";
import { NO_HOMESTEAD, type Homestead } from "../game/furnishings";
import { client, historyClient } from "./client";
import {
  NO_JOURNAL,
  NO_QUEST_LOG,
  NO_KIT,
  NO_KOMBAT,
  parseGear,
  parseGift,
  parseHomestead,
  parseJournal,
  parseQuestLog,
  parseKit,
  parseKombat,
  parseRoom,
  parseTown,
  parseYeti,
  type Gift,
  type Journal,
  type QuestLog,
  type Kit,
  type Kombat,
  type RaceRoom,
  type Resident,
  type Thing,
  type Town,
  type Yeti,
} from "./types";

/** A type that has been in the game since its first version. */
const type = (name: string) => `${ORIGINAL_PACKAGE_ID}::${MODULE}::${name}`;

/**
 * A yeti's ID is derived on chain from its town and its owner's address
 * (`derived_object::claim(&mut town.id, owner)`), so it can be computed here without a lookup.
 */
export function yetiIdFor(townId: string, owner: string): string {
  return deriveObjectID(townId, "address", bcs.Address.serialize(owner).toBytes());
}

/**
 * Where a yeti's homestead is stored. It is a dynamic field on the yeti under a fixed name,
 * so its ID follows from the yeti's ID. The name is an empty struct, which is one zero byte.
 */
export function homesteadIdFor(yetiId: string): string {
  return deriveDynamicFieldID(yetiId, `${HOMESTEAD_PACKAGE_ID}::${MODULE}::HomesteadKey`, new Uint8Array([0]));
}

/** Where a yeti's journal is stored: another dynamic field, under its own fixed name. */
export function journalIdFor(yetiId: string): string {
  return deriveDynamicFieldID(yetiId, `${JOURNAL_PACKAGE_ID}::journal::JournalKey`, new Uint8Array([0]));
}

/** Where a yeti's quest log is stored: one more dynamic field. */
export function questLogIdFor(yetiId: string): string {
  return deriveDynamicFieldID(yetiId, `${QUESTS_PACKAGE_ID}::quests::LogKey`, new Uint8Array([0]));
}

/** A yeti's day streak and what it has been paid for. A yeti that has never begun a day has no log yet. */
export async function fetchQuestLog(yetiId: string): Promise<QuestLog> {
  try {
    const { object } = await client.getObject({ objectId: questLogIdFor(yetiId), include: { content: true } });
    return parseQuestLog(object.content);
  } catch (error) {
    if (isMissing(error)) return NO_QUEST_LOG;
    throw error;
  }
}

/** Where a yeti's kit is stored: what it has with it and has on. One more dynamic field. */
export function kitIdFor(yetiId: string): string {
  return deriveDynamicFieldID(yetiId, `${GEAR_PACKAGE_ID}::gear::KitKey`, new Uint8Array([0]));
}

const isMissing = (error: unknown) =>
  /not.?found|does not exist|deleted|no such object/i.test(
    error instanceof Error ? error.message : String(error),
  );

export async function fetchTown(townId: string): Promise<Town> {
  const { object } = await client.getObject({ objectId: townId, include: { content: true } });
  return parseTown(object.content);
}

/** The owner's yeti in a town, or null if they have not created one there. */
export async function fetchYeti(townId: string, owner: string): Promise<Yeti | null> {
  try {
    const { object } = await client.getObject({
      objectId: yetiIdFor(townId, owner),
      include: { content: true },
    });
    return parseYeti(object.content);
  } catch (error) {
    if (isMissing(error)) return null;
    throw error;
  }
}

/** What a yeti has built. A yeti that has never built anything has no homestead yet. */
export async function fetchHomestead(yetiId: string): Promise<Homestead> {
  try {
    const { object } = await client.getObject({ objectId: homesteadIdFor(yetiId), include: { content: true } });
    return parseHomestead(object.content);
  } catch (error) {
    if (isMissing(error)) return NO_HOMESTEAD;
    throw error;
  }
}

/** What a yeti has been up to. A yeti that has done none of it has no journal yet. */
export async function fetchJournal(yetiId: string): Promise<Journal> {
  try {
    const { object } = await client.getObject({ objectId: journalIdFor(yetiId), include: { content: true } });
    return parseJournal(object.content);
  } catch (error) {
    if (isMissing(error)) return NO_JOURNAL;
    throw error;
  }
}

/** A race room, as it stands now: who is in it, whether it has set off, and the times in. */
export async function fetchRoom(roomId: string): Promise<RaceRoom> {
  const { object } = await client.getObject({ objectId: roomId, include: { content: true } });
  return parseRoom(object.content);
}

/** Yetis by their IDs, from any town. One that cannot be read is left out. */
export async function fetchYetisById(ids: string[]): Promise<Yeti[]> {
  if (ids.length === 0) return [];
  const { objects } = await client.getObjects({ objectIds: ids, include: { content: true } });
  return objects.flatMap((object) => (object instanceof Error || !object.content ? [] : [parseYeti(object.content)]));
}

/** A yeti's fighting record. A yeti that has never fought has none. */
export async function fetchKombat(yetiId: string): Promise<Kombat> {
  const id = deriveDynamicFieldID(yetiId, `${ARENA_PACKAGE_ID}::kombat::RecordKey`, new Uint8Array([0]));
  try {
    const { object } = await client.getObject({ objectId: id, include: { content: true } });
    return parseKombat(object.content);
  } catch (error) {
    if (isMissing(error)) return NO_KOMBAT;
    throw error;
  }
}

/** What a yeti has with it and has on. A yeti that has never had anything has no kit yet. */
export async function fetchKit(yetiId: string): Promise<Kit> {
  try {
    const { object } = await client.getObject({ objectId: kitIdFor(yetiId), include: { content: true } });
    return parseKit(object.content);
  } catch (error) {
    if (isMissing(error)) return NO_KIT;
    throw error;
  }
}

/** The scarves, jackets and boards lying in a wallet, not held by any yeti. */
export async function fetchWalletGear(owner: string): Promise<Thing[]> {
  const page = await client.listOwnedObjects({
    owner,
    type: `${GEAR_PACKAGE_ID}::gear::Gear`,
    include: { content: true },
    limit: 50,
  });
  return page.objects.flatMap((object) => (object.content ? [parseGear(object.content)] : []));
}

/** A wallet's real SUI on this network, in MIST. Counts coins and the address balance together. */
export async function fetchSuiBalance(owner: string): Promise<bigint> {
  const { balance } = await client.getBalance({ owner });
  return BigInt(balance.balance);
}

/**
 * Turn what someone typed into an address to pay: a full 0x address as it stands, or a SuiNS
 * name such as "lofi.sui" or "@lofi" looked up on chain. Null if it is neither, or the name
 * is not registered.
 */
export async function resolveRecipient(typed: string): Promise<string | null> {
  const text = typed.trim().toLowerCase();
  if (/^0x[0-9a-f]{64}$/.test(text) && isValidSuiAddress(text)) return text;
  if (!/^@[a-z0-9-]+$|^[a-z0-9-]+(\.[a-z0-9-]+)*\.sui$/.test(text)) return null;
  try {
    const { address } = await client.resolveNameServiceAddress({ name: text });
    return address;
  } catch {
    return null;
  }
}

/** Unopened gifts held by a yeti. Gifts are sent to the yeti object itself, not to a wallet. */
export async function fetchGifts(yetiId: string): Promise<Gift[]> {
  const page = await client.listOwnedObjects({
    owner: yetiId,
    type: type("Gift"),
    include: { content: true },
    limit: 50,
  });
  return page.objects.flatMap((object) => (object.content ? [parseGift(object.content)] : []));
}

/** How many creation events to read at most. Beyond this a town would want an indexer. */
const MOST_EVENTS = 1300;
const PAGE = 50;

/**
 * Every yeti in a town, oldest first, each with its house number and what it has built.
 *
 * The list is read from `YetiCreated` events in ledger order, so a yeti's place in it never
 * changes: the first yeti created is house 0 for good, and newcomers join at the end. The
 * yetis themselves are then loaded in batches. Good enough for a small town; a busy one
 * would want an indexer.
 */
export async function fetchNeighbours(townId: string): Promise<Resident[]> {
  const ids: string[] = [];
  let after: string | null = null;
  for (let read = 0; read < MOST_EVENTS; read += PAGE) {
    const page = await historyClient.listEvents({
      filter: { eventType: type("YetiCreated") },
      order: "ascending",
      limit: PAGE,
      after,
    });
    for (const event of page.events) {
      const json = (event.json ?? {}) as { town?: string; yeti?: string };
      if (json.town === townId && json.yeti && !ids.includes(json.yeti)) ids.push(json.yeti);
    }
    if (!page.hasNextPage || !page.endCursor) break;
    after = page.endCursor;
  }

  const residents: Resident[] = [];
  for (let from = 0; from < ids.length; from += PAGE) {
    const { objects } = await client.getObjects({
      objectIds: ids.slice(from, from + PAGE),
      include: { content: true },
    });
    // The homesteads, journals and kits are read in the same step. A yeti that has built
    // nothing, done nothing worth writing down, or never had anything to wear, has none.
    const [{ objects: homes }, { objects: journals }, { objects: kits }] = await Promise.all([
      client.getObjects({ objectIds: ids.slice(from, from + PAGE).map(homesteadIdFor), include: { content: true } }),
      client.getObjects({ objectIds: ids.slice(from, from + PAGE).map(journalIdFor), include: { content: true } }),
      client.getObjects({ objectIds: ids.slice(from, from + PAGE).map(kitIdFor), include: { content: true } }),
    ]);
    objects.forEach((object, index) => {
      if (object instanceof Error || !object.content) return;
      const built = homes[index];
      const kept = journals[index];
      const carried = kits[index];
      const home = built instanceof Error || !built?.content ? NO_HOMESTEAD : parseHomestead(built.content);
      const journal = kept instanceof Error || !kept?.content ? NO_JOURNAL : parseJournal(kept.content);
      const kit = carried instanceof Error || !carried?.content ? NO_KIT : parseKit(carried.content);
      residents.push({ ...parseYeti(object.content), house: from + index, home, journal, kit });
    });
  }
  return residents;
}
