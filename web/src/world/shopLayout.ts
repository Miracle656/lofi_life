/**
 * The inside of the Ice Market: a round room like a den's, with three counters and a yeti
 * working behind each.
 *
 * The yetis who work here belong to the game, not to any player. Their names nod at how Sui
 * works (its fast agreement, its epochs, Move's rule that everything has an owner); they are
 * made up, and are nobody real. What they sell is what the market always sold: the counters
 * open the same on-chain moves as before.
 */
import type { Look } from "../chain/types";
import type { Worn } from "../game/gear";
import type { CounterSpotId } from "./layout";

/** What a counter sells, which decides what its panel shows. */
export type CounterKind = "ice" | "cones" | "wear";

export type Keeper = {
  name: string;
  look: Look;
  hat: number;
  wear: Worn;
  /** What it says when a customer walks up. One is picked each time. */
  lines: string[];
};

export type Counter = {
  id: CounterSpotId;
  kind: CounterKind;
  /** What the counter is, for the prompt: named by what you do there. */
  name: string;
  blurb: string;
  /** What it sells, in a word or two, to go beside its keeper's name. */
  sells: string;
  /** Which way from the middle of the room it stands: 0 is the door, at the south. */
  angle: number;
  /** The middle of the counter, where its keeper stands behind it, and where a customer stands in front. */
  x: number;
  z: number;
  keeperAt: { x: number; z: number };
  stand: { x: number; z: number };
  keeper: Keeper;
};

/** The room is as big as an Ice Cave and built like a Glacier Lodge: logs on a stone footing. */
export const SHOP_RADIUS = 8.2;
export const SHOP_HEIGHT = 4.34;
export const SHOP_LOOK = 3;

const COUNTER_OUT = 4.7;
const KEEPER_OUT = 6.15;
const CUSTOMER_OUT = 3.1;

const at = (angle: number, out: number) => ({ x: Math.sin(angle) * out, z: Math.cos(angle) * out });

const counter = (kind: CounterKind, name: string, sells: string, blurb: string, angle: number, keeper: Keeper): Counter => ({
  id: `counter:${kind}`,
  kind,
  name,
  sells,
  blurb,
  angle,
  ...at(angle, COUNTER_OUT),
  keeperAt: at(angle, KEEPER_OUT),
  stand: at(angle, CUSTOMER_OUT),
  keeper,
});

export const COUNTERS: Counter[] = [
  counter("ice", "Ice counter", "Ice", "Buy ice for the Thaw", -2.2, {
    name: "Mysti",
    look: { fur: 1, skin: 0, tuft: 2 },
    hat: 1,
    wear: { neck: 2, body: 0, board: 0 },
    lines: [
      "Ice, cut and settled before you can blink.",
      "The Thaw waits for nobody. How many blocks?",
      "Fresh off the lake this morning. Final the moment you pay.",
      "A den with no ice is a snowbank by Sunday.",
    ],
  }),
  counter("cones", "Snow cone counter", "Snow cones", "Have a snow cone", Math.PI, {
    name: "Auntie Epoch",
    look: { fur: 4, skin: 2, tuft: 3 },
    hat: 0,
    wear: { neck: 3, body: 0, board: 0 },
    lines: [
      "One cone a day, dear. A new day, a new cone.",
      "You look overheated. Sit, eat, cool down.",
      "Same recipe every day since the first one.",
      "Too much work and not enough chill. I can fix one of those.",
    ],
  }),
  counter("wear", "Clothes and boards", "Clothes and boards", "Buy a scarf, a jacket, a board or a hat", 2.2, {
    name: "Bo Checker",
    look: { fur: 7, skin: 1, tuft: 1 },
    hat: 3,
    wear: { neck: 1, body: 5, board: 0 },
    lines: [
      "Nothing leaves this stall without an owner.",
      "Try it on. It is yours and nobody else's the moment you buy it.",
      "One of each, made once. No copies in my shop.",
      "That board will get you to the far hills and back. Yours to keep, or to give away.",
    ],
  }),
];

export const counterById = (id: string) => COUNTERS.find((candidate) => candidate.id === id);

/** The door, at the south wall, and where a yeti stands on coming in. */
export const SHOP_DOOR = { x: 0, z: SHOP_RADIUS - 0.35 };
export const SHOP_SPAWN = { x: 0, z: SHOP_RADIUS - 2.7 };

/** How wide a counter is, and how far apart the two round posts are that stand for it to a walker. */
export const COUNTER_WIDTH = 2.7;

/** Everything in the room that a walker goes round: each counter as three posts, each keeper, and the stock by the walls. */
export function shopSolids(): { x: number; z: number; radius: number }[] {
  return COUNTERS.flatMap((spot) => {
    const along = { x: Math.cos(spot.angle), z: -Math.sin(spot.angle) };
    return [
      ...[-0.9, 0, 0.9].map((side) => ({ x: spot.x + along.x * side, z: spot.z + along.z * side, radius: 0.62 })),
      { ...spot.keeperAt, radius: 0.7 },
    ];
  });
}
