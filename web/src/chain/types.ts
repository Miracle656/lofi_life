/**
 * On-chain structs from game.move, decoded from BCS. Field order here must match the Move
 * struct declarations exactly. BCS is used instead of the JSON view because the SDK warns
 * that the JSON shape differs between clients.
 */
import { bcs } from "@mysten/sui/bcs";
import type { Homestead } from "../game/furnishings";
import type { Worn } from "../game/gear";

const num = (v: string | number | bigint) => Number(v);

const YetiBcs = bcs.struct("Yeti", {
  id: bcs.Address,
  town: bcs.Address,
  owner: bcs.Address,
  session: bcs.struct("Session", { key: bcs.Address, expires_ms: bcs.u64() }),
  name_adj: bcs.u8(),
  name_noun: bcs.u8(),
  look: bcs.struct("Look", { fur: bcs.u8(), skin: bcs.u8(), tuft: bcs.u8() }),
  origin: bcs.u8(),
  hat: bcs.u8(),
  den: bcs.u8(),
  last_event: bcs.u8(),
  snow: bcs.u64(),
  chill: bcs.u64(),
  chill_at_ms: bcs.u64(),
  xp: bcs.u64(),
  ice: bcs.u64(),
  week_ms: bcs.u64(),
  next_thaw_ms: bcs.u64(),
  last_snack_ms: bcs.u64(),
  born_ms: bcs.u64(),
  streak: bcs.u64(),
  best_streak: bcs.u64(),
  thaws_survived: bcs.u64(),
  evictions: bcs.u64(),
  shifts: bcs.u64(),
  earned: bcs.u64(),
  gifted: bcs.u64(),
  gifts_sent: bcs.u64(),
  gifts_opened: bcs.u64(),
  well_donated: bcs.u64(),
});

const TownBcs = bcs.struct("Town", {
  id: bcs.Address,
  version: bcs.u64(),
  name: bcs.string(),
  week_ms: bcs.u64(),
  anchor_ms: bcs.u64(),
  population: bcs.u64(),
  well_goal: bcs.u64(),
  well_raised: bcs.u64(),
  wells_built: bcs.u64(),
  snow_donated: bcs.u64(),
});

const GiftBcs = bcs.struct("Gift", {
  id: bcs.Address,
  from: bcs.Address,
  from_adj: bcs.u8(),
  from_noun: bcs.u8(),
  amount: bcs.u64(),
  emote: bcs.u8(),
});

/**
 * A yeti's `Homestead` is a dynamic field, so on chain it is wrapped in a `Field` that also
 * holds the field's own ID and its name. The name is an empty struct, which Move stores as
 * one unused boolean.
 */
const HomesteadFieldBcs = bcs.struct("Field", {
  id: bcs.Address,
  name: bcs.struct("HomesteadKey", { dummy_field: bcs.bool() }),
  value: bcs.struct("Homestead", {
    owned: bcs.vector(bcs.u8()),
    placed: bcs.vector(bcs.struct("Placed", { kind: bcs.u8(), x: bcs.u8(), z: bcs.u8(), turn: bcs.u8() })),
    addons_owned: bcs.u32(),
    addons_shown: bcs.u32(),
  }),
});

/** A yeti's quest `Log`: its day streak, and which quests and missions it has been paid for. */
const QuestLogFieldBcs = bcs.struct("Field", {
  id: bcs.Address,
  name: bcs.struct("LogKey", { dummy_field: bcs.bool() }),
  value: bcs.struct("Log", {
    day: bcs.u64(),
    streak: bcs.u64(),
    best_streak: bcs.u64(),
    days: bcs.u64(),
    at_dawn: bcs.struct("Counts", {
      shifts: bcs.u64(),
      greetings: bcs.u64(),
      visits: bcs.u64(),
      races: bcs.u64(),
      well: bcs.u64(),
      gifts: bcs.u64(),
    }),
    done: bcs.u8(),
    missions: bcs.u64(),
  }),
});

export type QuestLog = {
  /** The last day the yeti began, as days since 1970. */
  day: number;
  streak: number;
  bestStreak: number;
  days: number;
  /** What the chain had counted when that day began. */
  atDawn: { shifts: number; greetings: number; visits: number; races: number; well: number; gifts: number };
  /** Which of that day's quests are paid for, one bit for each kind. */
  done: number;
  /** Which missions are paid for, one bit each. */
  missions: number;
};

export const NO_QUEST_LOG: QuestLog = {
  day: 0,
  streak: 0,
  bestStreak: 0,
  days: 0,
  atDawn: { shifts: 0, greetings: 0, visits: 0, races: 0, well: 0, gifts: 0 },
  done: 0,
  missions: 0,
};

export function parseQuestLog(content: Uint8Array): QuestLog {
  const { value } = QuestLogFieldBcs.parse(content);
  const dawn = value.at_dawn;
  return {
    day: Number(value.day),
    streak: Number(value.streak),
    bestStreak: Number(value.best_streak),
    days: Number(value.days),
    atDawn: {
      shifts: Number(dawn.shifts),
      greetings: Number(dawn.greetings),
      visits: Number(dawn.visits),
      races: Number(dawn.races),
      well: Number(dawn.well),
      gifts: Number(dawn.gifts),
    },
    done: value.done,
    missions: Number(value.missions),
  };
}

/** A yeti's `Journal`, which is a dynamic field too. */
const JournalFieldBcs = bcs.struct("Field", {
  id: bcs.Address,
  name: bcs.struct("JournalKey", { dummy_field: bcs.bool() }),
  value: bcs.struct("Journal", {
    place: bcs.u8(),
    host: bcs.option(bcs.Address),
    since_ms: bcs.u64(),
    visits: bcs.u64(),
    greetings: bcs.u64(),
    racing: bcs.option(
      bcs.struct("Run", { rival: bcs.Address, rival_level: bcs.u64(), seed: bcs.u32(), started_ms: bcs.u64() }),
    ),
    races: bcs.u64(),
    wins: bcs.u64(),
    best_ms: bcs.u64(),
  }),
});

/**
 * What a yeti has been up to: where it was last seen, and its record of visits, greetings
 * and snowboard races.
 */
export type Journal = {
  /** 0 the square, 1 to 8 the places round it, 9 at home, 10 calling at a den, 11 on the hill. */
  place: number;
  /** Whose den it is in, while it is calling on one. */
  host: string | null;
  sinceMs: number;
  visits: number;
  greetings: number;
  /** True if it has set off on a race it has not finished. */
  racing: boolean;
  races: number;
  wins: number;
  /** Its quickest run, in milliseconds. Zero until it has finished one. */
  bestMs: number;
};

export const NO_JOURNAL: Journal = {
  place: 0,
  host: null,
  sinceMs: 0,
  visits: 0,
  greetings: 0,
  racing: false,
  races: 0,
  wins: 0,
  bestMs: 0,
};

export function parseJournal(content: Uint8Array): Journal {
  const { value } = JournalFieldBcs.parse(content);
  return {
    place: value.place,
    host: value.host ?? null,
    sinceMs: num(value.since_ms),
    visits: num(value.visits),
    greetings: num(value.greetings),
    racing: value.racing !== null && value.racing !== undefined,
    races: num(value.races),
    wins: num(value.wins),
    bestMs: num(value.best_ms),
  };
}

/** A race room: a shared object that holds who is riding, the course and each time. */
const RoomBcs = bcs.struct("Room", {
  id: bcs.Address,
  host: bcs.Address,
  seed: bcs.u32(),
  opened_ms: bcs.u64(),
  started_ms: bcs.u64(),
  riders: bcs.vector(bcs.Address),
  times: bcs.vector(bcs.u64()),
});

export type RaceRoom = {
  id: string;
  /** The yeti that opened the room, and is the only one that can start the race. */
  host: string;
  /** What the course is built from. */
  seed: number;
  /** When the host set everyone off, or 0 while the room is still filling. */
  startedMs: number;
  /** Every rider, in the order they joined. `timeMs` is 0 until that rider has finished. */
  riders: { yeti: string; timeMs: number }[];
};

export function parseRoom(content: Uint8Array): RaceRoom {
  const room = RoomBcs.parse(content);
  return {
    id: room.id,
    host: room.host,
    seed: room.seed,
    startedMs: num(room.started_ms),
    riders: room.riders.map((yeti, index) => ({ yeti, timeMs: num(room.times[index] ?? 0) })),
  };
}

/** A yeti's fighting record, which is a dynamic field like its journal. */
const KombatFieldBcs = bcs.struct("Field", {
  id: bcs.Address,
  name: bcs.struct("RecordKey", { dummy_field: bcs.bool() }),
  value: bcs.struct("Record", {
    bouts: bcs.u64(),
    wins: bcs.u64(),
    rounds_won: bcs.u64(),
    rounds_lost: bcs.u64(),
    fighting: bcs.option(
      bcs.struct("Bout", { rival: bcs.Address, rival_level: bcs.u64(), seed: bcs.u32(), started_ms: bcs.u64() }),
    ),
  }),
});

export type Kombat = { bouts: number; wins: number };
export const NO_KOMBAT: Kombat = { bouts: 0, wins: 0 };

export function parseKombat(content: Uint8Array): Kombat {
  const { value } = KombatFieldBcs.parse(content);
  return { bouts: num(value.bouts), wins: num(value.wins) };
}

/** A yeti's `Kit`, which is a dynamic field too: what it has with it and what it has on. */
const KitFieldBcs = bcs.struct("Field", {
  id: bcs.Address,
  name: bcs.struct("KitKey", { dummy_field: bcs.bool() }),
  value: bcs.struct("Kit", {
    things: bcs.vector(bcs.struct("Thing", { kind: bcs.u8(), id: bcs.Address })),
    worn: bcs.vector(bcs.u8()),
  }),
});

/** A scarf, a jacket or a board, as an object in a wallet. */
const GearBcs = bcs.struct("Gear", {
  id: bcs.Address,
  kind: bcs.u8(),
  name: bcs.string(),
  made_for: bcs.Address,
  made_ms: bcs.u64(),
});

/** One thing a yeti or a wallet has: its kind in the catalogue, and its own ID on chain. */
export type Thing = { kind: number; id: string };

/** What a yeti has with it, and which of it is on: a scarf, a jacket, the board it carries. */
export type Kit = Worn & { things: Thing[] };
export const NO_KIT: Kit = { things: [], neck: 0, body: 0, board: 0 };

export function parseKit(content: Uint8Array): Kit {
  const { value } = KitFieldBcs.parse(content);
  const [neck = 0, body = 0, board = 0] = value.worn;
  return { things: value.things.map((thing) => ({ kind: thing.kind, id: thing.id })), neck, body, board };
}

export function parseGear(content: Uint8Array): Thing {
  const gear = GearBcs.parse(content);
  return { kind: gear.kind, id: gear.id };
}

/** How a yeti looks: indices into the palettes in game/palette.ts. */
export type Look = { fur: number; skin: number; tuft: number };

export type Yeti = {
  id: string;
  town: string;
  owner: string;
  /** The key that may make game moves for this yeti, and when that ends. */
  sessionKey: string;
  sessionExpiresMs: number;
  nameAdj: number;
  nameNoun: number;
  look: Look;
  origin: number;
  hat: number;
  den: number;
  lastEvent: number;
  snow: number;
  chill: number;
  chillAtMs: number;
  xp: number;
  ice: number;
  weekMs: number;
  nextThawMs: number;
  lastSnackMs: number;
  bornMs: number;
  streak: number;
  bestStreak: number;
  thawsSurvived: number;
  evictions: number;
  shifts: number;
  earned: number;
  gifted: number;
  giftsSent: number;
  giftsOpened: number;
  wellDonated: number;
};

/**
 * A yeti as one of a town's residents. `house` is its number in the order the town's yetis
 * were created, starting at 0. It never changes, so it fixes where the yeti's den stands.
 * `home` is what it has built there, `journal` what it has been up to, and `kit` what it
 * has with it and has on.
 */
export type Resident = Yeti & { house: number; home: Homestead; journal: Journal; kit: Kit };

export type Town = {
  id: string;
  name: string;
  weekMs: number;
  anchorMs: number;
  population: number;
  wellGoal: number;
  wellRaised: number;
  wellsBuilt: number;
  snowDonated: number;
};

export type Gift = {
  id: string;
  from: string;
  fromAdj: number;
  fromNoun: number;
  amount: number;
  emote: number;
};

export function parseYeti(content: Uint8Array): Yeti {
  const y = YetiBcs.parse(content);
  return {
    id: y.id,
    town: y.town,
    owner: y.owner,
    sessionKey: y.session.key,
    sessionExpiresMs: num(y.session.expires_ms),
    nameAdj: y.name_adj,
    nameNoun: y.name_noun,
    look: { fur: y.look.fur, skin: y.look.skin, tuft: y.look.tuft },
    origin: y.origin,
    hat: y.hat,
    den: y.den,
    lastEvent: y.last_event,
    snow: num(y.snow),
    chill: num(y.chill),
    chillAtMs: num(y.chill_at_ms),
    xp: num(y.xp),
    ice: num(y.ice),
    weekMs: num(y.week_ms),
    nextThawMs: num(y.next_thaw_ms),
    lastSnackMs: num(y.last_snack_ms),
    bornMs: num(y.born_ms),
    streak: num(y.streak),
    bestStreak: num(y.best_streak),
    thawsSurvived: num(y.thaws_survived),
    evictions: num(y.evictions),
    shifts: num(y.shifts),
    earned: num(y.earned),
    gifted: num(y.gifted),
    giftsSent: num(y.gifts_sent),
    giftsOpened: num(y.gifts_opened),
    wellDonated: num(y.well_donated),
  };
}

export function parseHomestead(content: Uint8Array): Homestead {
  const { value } = HomesteadFieldBcs.parse(content);
  return {
    owned: [...value.owned],
    placed: value.placed.map((piece) => ({ kind: piece.kind, x: piece.x, z: piece.z, turn: piece.turn })),
    addonsOwned: value.addons_owned,
    addonsShown: value.addons_shown,
  };
}

export function parseTown(content: Uint8Array): Town {
  const t = TownBcs.parse(content);
  return {
    id: t.id,
    name: t.name,
    weekMs: num(t.week_ms),
    anchorMs: num(t.anchor_ms),
    population: num(t.population),
    wellGoal: num(t.well_goal),
    wellRaised: num(t.well_raised),
    wellsBuilt: num(t.wells_built),
    snowDonated: num(t.snow_donated),
  };
}

export function parseGift(content: Uint8Array): Gift {
  const g = GiftBcs.parse(content);
  return {
    id: g.id,
    from: g.from,
    fromAdj: g.from_adj,
    fromNoun: g.from_noun,
    amount: num(g.amount),
    emote: g.emote,
  };
}
