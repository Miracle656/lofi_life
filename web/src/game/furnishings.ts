/**
 * What a yeti can build at home: furniture inside the den and add-ons outside it.
 *
 * The prices, levels and limits mirror the constants in move/yeti_life/sources/game.move. The
 * chain is the source of truth: it charges and checks, and these numbers only let the game
 * show a price before you pay it. The sizes are the client's own; the chain only checks that
 * a piece stands somewhere inside the largest room.
 */

export type Furniture = {
  name: string;
  /** A small picture for the catalogue. */
  icon: string;
  cost: number;
  /** The level it can first be bought at. */
  level: number;
  /** How much floor it takes up, as the radius of a circle, in metres. */
  radius: number;
  /** False for things that lie flat, which can be walked over and have other pieces on them. */
  solid: boolean;
};

/** Indexed by kind, in the same order as `FURNITURE_COST` in game.move. */
export const FURNITURE: readonly Furniture[] = [
  { name: "Rug", icon: "🧶", cost: 40, level: 1, radius: 1.5, solid: false },
  { name: "Cushion", icon: "🟣", cost: 30, level: 1, radius: 0.6, solid: true },
  { name: "Armchair", icon: "🛋️", cost: 90, level: 1, radius: 0.92, solid: true },
  { name: "Tea Table", icon: "🍵", cost: 80, level: 1, radius: 0.75, solid: true },
  { name: "Potted Pine", icon: "🌲", cost: 50, level: 1, radius: 0.45, solid: true },
  { name: "Lantern", icon: "🏮", cost: 60, level: 1, radius: 0.32, solid: true },
  { name: "Crate Stack", icon: "📦", cost: 70, level: 1, radius: 0.75, solid: true },
  { name: "Bookshelf", icon: "📚", cost: 120, level: 2, radius: 0.9, solid: true },
  { name: "Wood Stove", icon: "🔥", cost: 200, level: 2, radius: 0.62, solid: true },
  { name: "Snow Globe", icon: "🔮", cost: 150, level: 2, radius: 0.42, solid: true },
  { name: "Record Player", icon: "🎶", cost: 250, level: 3, radius: 0.58, solid: true },
  { name: "Fish Tank", icon: "🐟", cost: 300, level: 3, radius: 0.78, solid: true },
  { name: "Ice Sculpture", icon: "💎", cost: 400, level: 4, radius: 0.55, solid: true },
  { name: "Arcade Cabinet", icon: "🕹️", cost: 500, level: 5, radius: 0.62, solid: true },
  { name: "Telescope", icon: "🔭", cost: 600, level: 6, radius: 0.6, solid: true },
  { name: "Ice Throne", icon: "👑", cost: 1500, level: 8, radius: 0.8, solid: true },
];

/** The most pieces that can be out in a den at once. */
export const MAX_PLACED = 24;
/** A piece faces one of this many directions. */
export const TURNS = 16;

/**
 * One piece of furniture, exactly as the chain stores it: `x` and `z` count tenths of a metre
 * with 128 at the middle of the room, and `turn` counts sixteenths of a full turn.
 */
export type Placed = { kind: number; x: number; z: number; turn: number };

/** Everything a yeti has built. */
export type Homestead = {
  /** How many of each kind of furniture it owns, out or put away. */
  owned: number[];
  placed: Placed[];
  /** Add-ons paid for, and add-ons standing now, one bit each. */
  addonsOwned: number;
  addonsShown: number;
};

export const NO_HOMESTEAD: Homestead = { owned: [], placed: [], addonsOwned: 0, addonsShown: 0 };

const MIDDLE = 128;
export const metres = (cells: number) => (cells - MIDDLE) / 10;
export const cells = (metresFromMiddle: number) =>
  Math.min(255, Math.max(0, Math.round(metresFromMiddle * 10) + MIDDLE));
/** The rotation, in radians, of a piece turned `turn` sixteenths. */
export const turnAngle = (turn: number) => (turn / TURNS) * Math.PI * 2;

/** The arrangement as the `furnish` move takes it: four bytes for each piece. */
export const layoutBytes = (placed: Placed[]) => placed.flatMap((piece) => [piece.kind, piece.x, piece.z, piece.turn]);

/** How many of each kind an arrangement uses. */
export function countByKind(placed: Placed[]): number[] {
  const counts = FURNITURE.map(() => 0);
  for (const piece of placed) if (piece.kind < counts.length) counts[piece.kind] += 1;
  return counts;
}

/**
 * What saving an arrangement would cost. Only pieces beyond those already owned are paid for,
 * so moving furniture, putting it away and bringing it back out are free.
 */
export function furnishBill(owned: number[], placed: Placed[]): number {
  return countByKind(placed).reduce(
    (total, wanted, kind) => total + Math.max(0, wanted - (owned[kind] ?? 0)) * FURNITURE[kind].cost,
    0,
  );
}

export type Addon = {
  name: string;
  icon: string;
  cost: number;
  level: number;
  /** True for things fixed to the den itself, which a Snowbank has nothing to hold. */
  attached: boolean;
  blurb: string;
};

/** Indexed by bit, in the same order as `ADDON_COST` in game.move. */
export const ADDONS: readonly Addon[] = [
  { name: "Snowman", icon: "⛄", cost: 60, level: 1, attached: false, blurb: "Someone to wave at on the way in." },
  { name: "Mailbox", icon: "📬", cost: 90, level: 1, attached: false, blurb: "By the door, with its flag up." },
  { name: "Woodpile", icon: "🪵", cost: 70, level: 1, attached: false, blurb: "Stacked and ready for winter." },
  { name: "Door Lanterns", icon: "🏮", cost: 80, level: 1, attached: false, blurb: "A warm light either side of the path." },
  { name: "Flag", icon: "🚩", cost: 100, level: 1, attached: false, blurb: "Flies in your own colour." },
  { name: "Chimney", icon: "🏠", cost: 120, level: 1, attached: true, blurb: "Smoke from the roof. Needs a Snow Hut or better." },
  { name: "Picket Fence", icon: "🚧", cost: 150, level: 2, attached: false, blurb: "Along the front, with a gap for the gate." },
  { name: "Pine Garden", icon: "🌲", cost: 180, level: 2, attached: false, blurb: "Young pines round the back." },
  { name: "String Lights", icon: "✨", cost: 250, level: 3, attached: false, blurb: "Coloured bulbs strung over the door." },
  { name: "Frozen Fountain", icon: "⛲", cost: 400, level: 4, attached: false, blurb: "Caught mid-splash." },
  { name: "Side Room", icon: "🛖", cost: 600, level: 3, attached: true, blurb: "A second room built on. Needs a Snow Hut or better." },
  { name: "Lookout Tower", icon: "🗼", cost: 1200, level: 5, attached: false, blurb: "The tallest thing on the street." },
];

export const hasAddon = (mask: number, kind: number) => (mask & (1 << kind)) !== 0;

/** What standing these add-ons up would cost: only ones not yet owned are paid for. */
export function buildBill(owned: number, wanted: number): number {
  return ADDONS.reduce(
    (total, addon, kind) => total + (hasAddon(wanted, kind) && !hasAddon(owned, kind) ? addon.cost : 0),
    0,
  );
}
