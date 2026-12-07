/**
 * Where a yeti can sit or lie down in a den: the bed, the bench by the fire, and whichever
 * pieces of furniture are made for it.
 *
 * Resting is only how the yeti is drawn. Nothing about it is sent to the chain.
 */
import { FURNITURE, turnAngle, type Placed } from "../game/furnishings";
import { homeLayout, type SeatSpotId } from "./layout";
import { fixtures, pieceSolids, shownPieces, spotOf } from "./room";

/**
 * How a yeti rests: upright on something low, sunk back in an armchair with its feet out,
 * upright with its arms on the rests, or flat on its back.
 */
export type RestKind = "perch" | "lounge" | "throne" | "lie";

export type Seat = {
  id: SeatSpotId;
  name: string;
  /** What using it does, for the prompt: "Lie down", "Sit by the fire". */
  blurb: string;
  kind: RestKind;
  /** Where the yeti's hips go, and which way it faces. */
  x: number;
  z: number;
  heading: number;
  /** How high off the floor it is sat or lain on, in metres. */
  height: number;
  /** Where the yeti gets on from, and stands when it gets up. */
  stand: { x: number; z: number };
};

/** How high the top of the bed is, by den tier. */
export const BED_TOP = [0.5, 0.92, 0.92, 0.92];
/** How high the bench by the fire is. */
export const BENCH_TOP = 0.72;

/** The furniture that can be rested on, by kind as listed in `FURNITURE`. */
export const RESTS: Record<number, { kind: RestKind; height: number; blurb: string }> = {
  0: { kind: "lie", height: 0.07, blurb: "Lie down" },
  1: { kind: "perch", height: 0.4, blurb: "Sit down" },
  2: { kind: "lounge", height: 0.7, blurb: "Put your feet up" },
  15: { kind: "throne", height: 0.6, blurb: "Take your seat" },
};

/** How much room a yeti takes up where it stands, as the radius of a circle. */
const BODY = 0.75;
/** Which way to try getting on to a seat: from in front first, then further and further round. */
const APPROACHES = [0, 0.75, -0.75, 1.5, -1.5, 2.3, -2.3, Math.PI];

/** Every seat in a den of this tier with this furniture out. */
export function seatsOf(tier: number, placed: Placed[]): Seat[] {
  const layout = homeLayout(tier);
  const { bed, bench, hearth } = layout;
  // A yeti gets on from somewhere it can stand: inside the walls, and clear of everything
  // else in the room. Other furniture may be in the way of the obvious place.
  const reach = layout.radius - 1.1;
  const solids = [...fixtures(tier), ...pieceSolids(tier, placed)];
  const free = (x: number, z: number) =>
    Math.hypot(x, z) <= reach &&
    solids.every((solid) => Math.hypot(solid.x - x, solid.z - z) >= solid.radius + BODY - 0.05);
  const inside = (x: number, z: number) => {
    const far = Math.hypot(x, z);
    return far > reach ? { x: (x / far) * reach, z: (z / far) * reach } : { x, z };
  };
  /** The first of these places a yeti can stand in, or failing that the first of them. */
  const first = (places: [number, number][]) => {
    const [x, z] = places.find(([px, pz]) => free(px, pz)) ?? places[0];
    return inside(x, z);
  };
  /** Somewhere to stand `out` metres from a seat, starting with the way it faces. */
  const beside = (at: { x: number; z: number }, facing: number, out: number) =>
    first(APPROACHES.map((turn) => [at.x + Math.sin(facing + turn) * out, at.z + Math.cos(facing + turn) * out]));
  const seats: Seat[] = [
    {
      id: "seat:bed",
      name: "Bed",
      blurb: "Lie down",
      kind: "lie",
      x: bed.x,
      z: bed.z + 0.15,
      // Its head goes to the north end, on the pillow.
      heading: 0,
      height: BED_TOP[Math.min(Math.max(tier, 0), BED_TOP.length - 1)],
      // It gets in from the side of the bed that faces the room, or from its foot.
      stand: first([
        [bed.x - 1.95, bed.z + 0.4],
        [bed.x - 1.95, bed.z - 0.7],
        [bed.x - 1.95, bed.z + 1.5],
        [bed.x - 1.4, bed.z + 3.3],
      ]),
    },
    {
      id: "seat:bench",
      name: "Fireside bench",
      blurb: "Sit by the fire",
      kind: "perch",
      x: bench.x,
      z: bench.z,
      heading: Math.atan2(hearth.x - bench.x, hearth.z - bench.z),
      height: BENCH_TOP,
      stand: first([
        [bench.x - 0.55, bench.z + 1.35],
        [bench.x + 0.6, bench.z + 1.4],
        [bench.x - 1.4, bench.z + 0.5],
      ]),
    },
  ];
  for (const { piece, index } of shownPieces(tier, placed)) {
    const how = RESTS[piece.kind];
    if (!how) continue;
    const kind = FURNITURE[piece.kind];
    const at = spotOf(piece);
    const facing = turnAngle(piece.turn);
    // A rug is walked on to; anything else is got on to from beside it, in front if it can be.
    seats.push({
      id: `seat:p${index}`,
      name: kind.name,
      blurb: how.blurb,
      kind: how.kind,
      x: at.x,
      z: at.z,
      heading: facing,
      height: how.height,
      stand: kind.solid ? beside(at, facing, kind.radius + BODY + 0.1) : inside(at.x, at.z),
    });
  }
  return seats;
}
