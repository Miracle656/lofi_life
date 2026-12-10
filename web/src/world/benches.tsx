/**
 * What stands about the town out of doors: the benches, and everything else a yeti has to
 * walk round and not through (the lamps, the snowmen, the crates and tables by the shops).
 *
 * Benches stand round the square, on the lake shore and along the ring roads, and each seats
 * two. The lone crate at the wharf and the ice blocks at the market can be sat on as well. The player sits on one by walking up to it and using it, or by clicking
 * it; the yetis about town sit on them of their own accord (see errands.ts). Where the
 * benches stand follows from the size of the town alone, so every player sees the same ones.
 */
import type { Keeper } from "./shopLayout";
import type { ThreeEvent } from "@react-three/fiber";
import { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { merged, part, type Vec3 } from "./instanced";
import {
  facing,
  fromCentre,
  HOUSE_RADIUS,
  LAKE,
  onSpoke,
  placeById,
  PLACES,
  PLOTS,
  type PlaceId,
  ROAD_HALF_WIDTH,
  roadRadius,
  SPOKES,
  TOWN_CENTER,
  type SeatSpotId,
} from "./layout";
import type { Seat } from "./seats";

export type Bench = {
  x: number;
  z: number;
  /** The way whoever sits on it faces. */
  facing: number;
};

/** How high the seat is, and how far either side of the middle its two places are. */
export const BENCH_SEAT = 0.58;
const PLACE_APART = 0.58;
/** How far in front of its place a yeti stands to sit down, and stands again when it gets up. */
const STAND_OFF = 1.5;

const toward = (from: { x: number; z: number }, to: { x: number; z: number }) =>
  Math.atan2(to.x - from.x, to.z - from.z);

/** True where a bench would stand on a road, in a building, on the ice or in somebody's yard. */
function inTheWay(x: number, z: number, rings: number): boolean {
  if (onSpoke(x, z, 2)) return true;
  if (PLACES.some((place) => Math.hypot(place.x - x, place.z - z) < place.radius + 2.2)) return true;
  if (Math.hypot(LAKE.x - x, LAKE.z - z) < LAKE.radius + 1) return true;
  const out = Math.hypot(x - TOWN_CENTER.x, z - TOWN_CENTER.z);
  for (let ring = 0; ring < rings; ring++) if (Math.abs(out - roadRadius(ring)) < ROAD_HALF_WIDTH + 1.2) return true;
  return PLOTS.some((plot) => plot.ring < rings && Math.hypot(plot.x - x, plot.z - z) < HOUSE_RADIUS + 3.5);
}

const known = new Map<number, Bench[]>();

/** Every bench in a town with this many ring roads. */
export function benchesFor(rings: number): Bench[] {
  const before = known.get(rings);
  if (before) return before;
  const benches: Bench[] = [];
  const put = (at: { x: number; z: number }, facing: number) => {
    if (!inTheWay(at.x, at.z, rings)) benches.push({ ...at, facing });
  };
  // Four round the square, looking in at the well.
  for (const bearing of [1.05, -1.05, 2.3, -2.3]) {
    const at = fromCentre(bearing, 8);
    put(at, toward(at, TOWN_CENTER));
  }
  // Four on the lake shore, looking out over the ice.
  for (const round of [-0.9, 0.3, 1.5, -3.0]) {
    const out = LAKE.radius + 2.4;
    const at = { x: LAKE.x + Math.sin(round) * out, z: LAKE.z + Math.cos(round) * out };
    put(at, toward(at, LAKE));
  }
  // And along the inside of each ring road, looking across it at the dens.
  for (let ring = 0; ring < rings; ring++) {
    const inside = roadRadius(ring) - ROAD_HALF_WIDTH - 2.4;
    const count = Math.round((Math.PI * 2 * inside) / 52);
    for (let index = 0; index < count; index++) {
      const bearing = ((index + 0.25) / count) * Math.PI * 2;
      put(fromCentre(bearing, inside), bearing);
    }
  }
  known.set(rings, benches);
  return benches;
}

const seatsKnown = new Map<number, Seat[]>();

/** The places to sit on those benches, two to a bench. */
export function benchSeats(rings: number): Seat[] {
  const before = seatsKnown.get(rings);
  if (before) return before;
  const seats = benchesFor(rings).flatMap((bench, index) =>
    [-1, 1].map((side): Seat => {
      const x = bench.x + Math.cos(bench.facing) * PLACE_APART * side;
      const z = bench.z - Math.sin(bench.facing) * PLACE_APART * side;
      return {
        id: `seat:bench${index}${side < 0 ? "a" : "b"}`,
        name: "Bench",
        blurb: "Sit down",
        kind: "perch",
        x,
        z,
        heading: bench.facing,
        height: BENCH_SEAT,
        stand: { x: x + Math.sin(bench.facing) * STAND_OFF, z: z + Math.cos(bench.facing) * STAND_OFF },
      };
    }),
  );
  seatsKnown.set(rings, seats);
  return seats;
}

// ---------- the rest of what stands about ----------

/** A spot beside a place, given in the place's own terms: x runs along its front, z out from its middle toward the square. */
export function beside(id: PlaceId, x: number, z: number): { x: number; z: number } {
  const place = placeById(id);
  const turn = facing(place);
  // The place is built bigger than its model, and what stands beside it is that much further out.
  const [across, out] = [x * place.scale, z * place.scale];
  return { x: place.x + across * Math.cos(turn) + out * Math.sin(turn), z: place.z - across * Math.sin(turn) + out * Math.cos(turn) };
}

/** The crate and the ice that can be sat on, where they stand and how high they are. See buildings.tsx. */
const PERCHES: { place: PlaceId; x: number; z: number; height: number; name: string; blurb: string }[] = [
  { place: "wharf", x: -3.8, z: 3.5, height: 1.1, name: "Crate", blurb: "Sit on the crate" },
  { place: "market", x: -3.45, z: 2.4, height: 0.8, name: "Ice block", blurb: "Sit on the ice" },
];

const perches: Seat[] = PERCHES.map((perch, index) => {
  // Sat near the front edge, so that its legs hang down in front of the thing and not through it.
  const at = beside(perch.place, perch.x, perch.z + 0.42);
  return {
    id: `seat:perch${index}`,
    name: perch.name,
    blurb: perch.blurb,
    kind: "perch",
    ...at,
    heading: facing(placeById(perch.place)),
    height: perch.height * placeById(perch.place).scale,
    stand: beside(perch.place, perch.x, perch.z + STAND_OFF + 0.2),
  };
});

const allSeats = new Map<number, Seat[]>();

/** Everywhere out of doors a yeti can sit down that is not the snow: the benches, the crate and the ice. */
export function outdoorSeats(rings: number): Seat[] {
  let seats = allSeats.get(rings);
  if (!seats) allSeats.set(rings, (seats = [...benchSeats(rings), ...perches]));
  return seats;
}

/** Where the street lamps stand: round the square, along the roads out of it, and inside each ring road. */
export function lampSpots(rings: number): { x: number; z: number }[] {
  const list: { x: number; z: number }[] = [];
  for (let index = 0; index < 6; index++) list.push(fromCentre((index / 6) * Math.PI * 2 + 0.52, 9.6));
  const outer = roadRadius(rings - 1);
  for (const spoke of SPOKES) {
    // Alternate sides of the road, a lamp every dozen metres.
    for (let out = spoke.from + 8, side = 1; out < outer - 3; out += 12, side = -side) {
      const along = fromCentre(spoke.bearing, out);
      const across = ROAD_HALF_WIDTH + 1.1;
      list.push({
        x: along.x + Math.cos(spoke.bearing) * across * side,
        z: along.z - Math.sin(spoke.bearing) * across * side,
      });
    }
  }
  for (let ring = 0; ring < rings; ring++) {
    const inside = roadRadius(ring) - ROAD_HALF_WIDTH - 1.1;
    const count = Math.round((Math.PI * 2 * inside) / 26);
    for (let index = 0; index < count; index++) {
      const spot = fromCentre(((index + 0.5) / count) * Math.PI * 2, inside);
      const onLake = Math.hypot(spot.x - LAKE.x, spot.z - LAKE.z) < LAKE.radius + 1;
      if (!onLake && !onSpoke(spot.x, spot.z, 2.5)) list.push(spot);
    }
  }
  return list;
}

/** Where the two snowmen in the square stand. */
export const SNOWMEN = [
  { x: 9, z: 9 },
  { x: -12, z: 6 },
];

/**
 * The yetis who mind the shops, each stood out in front of its own. They belong to the game,
 * not to any player. Like the ones inside the Ice Market, their names nod at how Sui works
 * and they are nobody real.
 */
export type TownKeeper = { place: PlaceId; at: { x: number; z: number }; rest: number; job: string; keeper: Keeper };

const minds = (place: PlaceId, x: number, z: number, job: string, keeper: Keeper): TownKeeper => ({
  place,
  at: beside(place, x, z),
  rest: facing(placeById(place)),
  job,
  keeper,
});

export const TOWN_KEEPERS: TownKeeper[] = [
  minds("cafe", -1.5, 3.8, "Cafe", {
    name: "Mellow Byte",
    look: { fur: 3, skin: 2, tuft: 3 },
    hat: 2,
    wear: { neck: 3, body: 0, board: 0 },
    lines: ["Shift going? The cones will not pour themselves.", "Slow beats, cold cones. Come and work a shift."],
  }),
  minds("bazaar", 0, -1.25, "Bazaar", {
    name: "Ledger Lou",
    look: { fur: 5, skin: 1, tuft: 0 },
    hat: 0,
    wear: { neck: 1, body: 0, board: 0 },
    lines: ["Every bid, every ask, all out in the open. Want to run a stall?", "Best prices on the mountain, and the book to prove it."],
  }),
  minds("wharf", -1.3, 4, "Wharf", {
    name: "Captain Blob",
    look: { fur: 2, skin: 0, tuft: 2 },
    hat: 1,
    wear: { neck: 0, body: 5, board: 0 },
    lines: ["Crates in, crates out, and not one ever lost. Lend a hand?", "Whatever you store here is still here next year."],
  }),
  minds("lodge", 1.9, 4, "Lodge", {
    name: "Quorum Quinn",
    look: { fur: 7, skin: 3, tuft: 1 },
    hat: 0,
    wear: { neck: 2, body: 4, board: 0 },
    lines: ["Two thirds of us awake at all times. Care to keep the watch?", "The night watch pays well, if your level is up to it."],
  }),
  minds("academy", -2.9, 4.4, "Academy", {
    name: "Professor Borrow",
    look: { fur: 1, skin: 3, tuft: 2 },
    hat: 3,
    wear: { neck: 1, body: 0, board: 0 },
    lines: ["You may look at it, or you may change it. Not both at once. Come and study.", "A lesson costs a little SNOW and makes you a level wiser."],
  }),
  minds("post", 1.05, 1.35, "Post", {
    name: "Postie Ping",
    look: { fur: 6, skin: 1, tuft: 3 },
    hat: 1,
    wear: { neck: 2, body: 0, board: 0 },
    lines: ["Anything for a neighbour? It gets there in under a second.", "Gifts waiting are pinned up on the board."],
  }),
];

/** What stands outside the shops, beyond the round footprint each shop already has. See buildings.tsx. */
const CLUTTER: [PlaceId, number, number, number][] = [
  // the wharf's crates
  ["wharf", 3.6, 3.4, 0.8],
  ["wharf", 5, 3, 0.8],
  ["wharf", -3.8, 3.5, 0.7],
  // the market's ice, its snow cone on a pole and its rack of hats
  ["market", 3.35, 2.45, 0.85],
  ["market", -3.45, 2.4, 0.8],
  ["market", 1.6, 2.7, 0.25],
  // the sled of ice in front of it
  ["market", 1.9, 5.2, 0.8],
  // the posts of the bazaar's gateway, and of the cafe's string of flags
  ["bazaar", -5.3, 3.4, 0.2],
  ["bazaar", 5.3, 3.4, 0.2],
  ["cafe", -3.7, 4.6, 0.15],
  ["cafe", 3.7, 4.6, 0.15],
  // the cafe's tables
  ["cafe", -2.8, 4.4, 0.75],
  ["cafe", 2.8, 4.4, 0.75],
  // the post's letter box
  ["post", 1.9, 0.6, 0.4],
];

const solidsKnown = new Map<number, { x: number; z: number; radius: number }[]>();

/** Everything here that a walker goes round: each bench as two round posts, and the rest as one. */
export function streetSolids(rings: number): { x: number; z: number; radius: number }[] {
  let solids = solidsKnown.get(rings);
  if (!solids) {
    solids = [
      ...benchSeats(rings).map((seat) => ({ x: seat.x, z: seat.z, radius: 0.55 })),
      ...lampSpots(rings).map((lamp) => ({ ...lamp, radius: 0.2 })),
      ...SNOWMEN.map((snowman) => ({ ...snowman, radius: 0.75 })),
      ...TOWN_KEEPERS.map((keeper) => ({ ...keeper.at, radius: 0.6 })),
      ...CLUTTER.map(([place, x, z, radius]) => ({ ...beside(place, x, z), radius: radius * placeById(place).scale })),
    ];
    solidsKnown.set(rings, solids);
  }
  return solids;
}

// ---------- who is sitting where ----------

/** The yeti on each place, or on its way to it. Only this browser's idea of it, like the rest of what residents do. */
const taken = new Map<string, string>();

/** Take a place for a yeti, if nobody else has it. */
export function claimSeat(id: string, who: string): boolean {
  const holder = taken.get(id);
  if (holder && holder !== who) return false;
  taken.set(id, who);
  return true;
}

/** Give up whatever place a yeti had. */
export function freeSeats(who: string) {
  for (const [id, holder] of taken) if (holder === who) taken.delete(id);
}

export const seatTaken = (id: string, who: string) => {
  const holder = taken.get(id);
  return holder !== undefined && holder !== who;
};

// ---------- how one looks ----------

const WOOD = "#8a5a3c";
const DARK_WOOD = "#553625";
const PALE_WOOD = "#b98a5e";
const SNOW = "#f4faff";

/** A park bench of planks on two log ends, with snow lying along the top of its back. Whoever sits on it faces +z. */
function benchShape(): THREE.BufferGeometry {
  const box = (size: Vec3, colour: string, at: Vec3, turn?: Vec3) =>
    part(new THREE.BoxGeometry(...size), colour, at, turn);
  const parts: THREE.BufferGeometry[] = [];
  // the seat, as three planks
  for (const [z, colour] of [
    [-0.2, WOOD],
    [0.02, PALE_WOOD],
    [0.24, WOOD],
  ] as const)
    parts.push(box([2.3, 0.08, 0.2], colour, [0, BENCH_SEAT - 0.04, z]));
  // the back, leaning a little, and the snow on it
  for (const y of [0.86, 1.1])
    parts.push(box([2.3, 0.18, 0.07], y > 1 ? PALE_WOOD : WOOD, [0, y, -0.36 - (y - 0.8) * 0.18], [-0.18, 0, 0]));
  parts.push(box([2.34, 0.07, 0.16], SNOW, [0, 1.225, -0.44]));
  // two ends: a log to stand on, and an upright that carries the back
  for (const x of [-0.98, 0.98]) {
    parts.push(
      part(new THREE.CylinderGeometry(0.17, 0.2, BENCH_SEAT - 0.08, 8), DARK_WOOD, [x, (BENCH_SEAT - 0.08) / 2, 0]),
    );
    parts.push(box([0.09, 0.75, 0.09], DARK_WOOD, [x, 0.86, -0.38], [-0.18, 0, 0]));
    parts.push(box([0.1, 0.06, 0.5], DARK_WOOD, [x, BENCH_SEAT + 0.2, -0.08]));
  }
  return merged(parts);
}

let shape: THREE.BufferGeometry | undefined;
const PAINT = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true });

/** Every bench in the town, drawn in one go. Clicking one picks the nearer of its two places. */
export function Benches({ rings, onPick }: { rings: number; onPick?: (id: SeatSpotId) => void }) {
  const benches = useMemo(() => benchesFor(rings), [rings]);
  const mesh = useRef<THREE.InstancedMesh>(null);
  shape ??= benchShape();
  useLayoutEffect(() => {
    const dummy = new THREE.Object3D();
    benches.forEach((bench, index) => {
      dummy.position.set(bench.x, 0, bench.z);
      dummy.rotation.set(0, bench.facing, 0);
      dummy.updateMatrix();
      mesh.current?.setMatrixAt(index, dummy.matrix);
    });
    if (mesh.current) {
      mesh.current.instanceMatrix.needsUpdate = true;
      mesh.current.computeBoundingSphere();
    }
  }, [benches]);
  const pick = (event: ThreeEvent<MouseEvent>) => {
    if (event.delta > 6 || event.instanceId === undefined) return;
    event.stopPropagation();
    const seats = benchSeats(rings).slice(event.instanceId * 2, event.instanceId * 2 + 2);
    const nearer = seats.sort(
      (a, b) =>
        Math.hypot(a.x - event.point.x, a.z - event.point.z) - Math.hypot(b.x - event.point.x, b.z - event.point.z),
    )[0];
    if (nearer) onPick?.(nearer.id);
  };
  return (
    <instancedMesh
      ref={mesh}
      key={benches.length}
      args={[shape, PAINT, benches.length]}
      castShadow
      receiveShadow
      onClick={onPick ? pick : undefined}
      onPointerOver={onPick ? () => void (document.body.style.cursor = "pointer") : undefined}
      onPointerOut={onPick ? () => void (document.body.style.cursor = "auto") : undefined}
    />
  );
}
