/**
 * The rules of a den's floor: where furniture can stand, which pieces a den shows, and what
 * is in a walker's way.
 *
 * The chain only checks that a piece stands somewhere inside the largest room. Everything
 * finer is decided here, and is applied to whatever the chain holds, so a layout written by
 * some other client can never trap a visitor or bury the front door.
 */
import { FURNITURE, metres, type Placed } from "../game/furnishings";
import { homeLayout, homeStandPoint } from "./layout";

type Circle = { x: number; z: number; radius: number };

/** Where a piece stands, in metres from the middle of the room. */
export const spotOf = (piece: Placed) => ({ x: metres(piece.x), z: metres(piece.z) });

/** How close to the wall a piece may come. */
const WALL_GAP = 0.15;
/** How much room a yeti needs to stand in. */
const STANDING_ROOM = 0.85;

/**
 * True if a piece stands wholly inside a den of this tier. A den that melts gets smaller, and
 * simply does not show what no longer fits: it comes back when the den is rebuilt.
 */
export function fitsRoom(tier: number, piece: Placed): boolean {
  const kind = FURNITURE[piece.kind];
  if (!kind) return false;
  const { x, z } = spotOf(piece);
  return Math.hypot(x, z) + kind.radius <= homeLayout(tier).radius - WALL_GAP;
}

/** The pieces a den of this tier shows, each with its place in the stored list. */
export function shownPieces(tier: number, placed: Placed[]): { piece: Placed; index: number }[] {
  return placed.flatMap((piece, index) => (fitsRoom(tier, piece) ? [{ piece, index }] : []));
}

/** Where a yeti has to be able to stand: in front of everything it can use, and just inside the door. */
function standingAreas(tier: number): Circle[] {
  const layout = homeLayout(tier);
  return [
    ...layout.spots.map((spot) => ({ ...homeStandPoint(spot), radius: STANDING_ROOM })),
    { ...layout.spawn, radius: STANDING_ROOM + 0.2 },
  ];
}

/** The den's own furniture, which is always there: the hearth, the bed, the plans, the shelf and the ice. */
export function fixtures(tier: number): Circle[] {
  const layout = homeLayout(tier);
  return [...layout.spots.filter((spot) => spot.id !== "door"), ...layout.blocks];
}

const overlaps = (a: Circle, b: Circle, slack = 0) => Math.hypot(a.x - b.x, a.z - b.z) < a.radius + b.radius - slack;

/**
 * Whether a piece can be put down where it is, given the pieces already out. Rugs lie flat,
 * so they only have to be inside the room; anything else also has to leave the den's own
 * furniture, the door and the other pieces clear.
 */
export function canStand(tier: number, others: Placed[], piece: Placed): boolean {
  const kind = FURNITURE[piece.kind];
  if (!kind || !fitsRoom(tier, piece)) return false;
  if (!kind.solid) return true;
  const here = { ...spotOf(piece), radius: kind.radius };
  if ([...fixtures(tier), ...standingAreas(tier)].some((area) => overlaps(here, area))) return false;
  return !others.some((other) => {
    const otherKind = FURNITURE[other.kind];
    return otherKind?.solid && overlaps(here, { ...spotOf(other), radius: otherKind.radius }, 0.02);
  });
}

/**
 * What the furniture puts in a walker's way. A piece that would block the door, or the spot
 * in front of something the yeti uses, is left out: it is drawn, but can be walked through.
 */
export function pieceSolids(tier: number, placed: Placed[]): Circle[] {
  const keepClear = standingAreas(tier);
  return shownPieces(tier, placed).flatMap(({ piece }) => {
    const kind = FURNITURE[piece.kind];
    if (!kind.solid) return [];
    const here = { ...spotOf(piece), radius: kind.radius };
    return keepClear.some((area) => overlaps(here, area, 0.1)) ? [] : [here];
  });
}
