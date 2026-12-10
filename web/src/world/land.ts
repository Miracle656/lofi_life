/**
 * The lie of the land round a town.
 *
 * The town stands on flat ground. Past its last dens the snow rises into hills, and the
 * country stays open from there to the foot of the mountains, where rock too steep to climb
 * closes it in. One hill stands over all the rest, with a trail of lanterns up it from the
 * town; a board comes down it a great deal faster than it goes up. Out in the hills there are
 * a few things to find: a frozen tarn, a hot spring, an old ring of stones, a cabin, a camp.
 *
 * All of it follows from how many ring roads the town has, so every player sees the same
 * hills, the same trees and the same sights in the same places, and nothing is stored.
 *
 * The heights are worked out once on a grid, and the snow is drawn from that same grid, so a
 * yeti stands exactly on the snow that is drawn and not a hand's breadth above or below it.
 */
import {
  facing,
  fromCentre,
  HOUSE_RADIUS,
  HOUSE_SETBACK,
  LAKE,
  onSpoke,
  PLACES,
  roadRadius,
  seeded,
  TOWN_CENTER,
  walkLimit,
} from "./layout";

/** Metres between one worked-out height and the next. */
export const CELL = 5;
/** How far past the settled land the open country runs before the rock, give or take. */
const WILD = 196;
/** The rock at the foot of the mountains: how far it rises, and over what distance. */
const CLIFF_RISE = 46;
const CLIFF_RUN = 30;
/** How far past the settled land the snow is drawn: far enough that its edge is lost in the haze. */
const BEYOND = 440;
/** Ground that rises more than this for each metre forward cannot be climbed. */
export const MAX_GRADE = 1.05;
/** How high the top of the big hill is above the town square, in metres. */
export const SUMMIT_TOP = 54;
/** No tree grows higher up than this. */
const TREE_LINE = 41;

/** How high the sea lies. The town's flat ground is at nought, and the lowest dip in the hills is above this. */
export const SEA_LEVEL = -2.2;
/** The bay: the bearing from the town it lies on, how far past the settled land its middle is, and how wide it is. */
const BAY_BEARING = 1.2;
const BAY_OUT = 175;
const BAY_RADIUS = 95;

export type Solid = { x: number; z: number; radius: number };
export type Peak = { x: number; z: number; height: number; base: number };
export type Tree = Solid & { y: number; size: number };
export type Rock = Solid & { y: number; size: number; turn: number };

export type SightId = "summit" | "tarn" | "spring" | "stones" | "cabin" | "camp";

export type Sight = {
  id: SightId;
  name: string;
  /** What is said when it is first found. */
  blurb: string;
  x: number;
  z: number;
  /** How high the ground it stands on is. */
  y: number;
  /** The level ground it stands on, as a radius. Walking on to it finds it. */
  pad: number;
  /** Y rotation that turns its front toward the town. */
  turn: number;
  /** How high over it its name floats. */
  label: number;
};

/** A ramp of packed snow for a board to leave the ground from. */
export type Kicker = {
  /** The middle of its lower edge, where a rider comes on to it. */
  x: number;
  z: number;
  /** The way a rider crosses it, as a unit vector. */
  dx: number;
  dz: number;
  length: number;
  width: number;
  /** How far its lip stands above the snow. */
  rise: number;
};

export type Land = {
  rings: number;
  /** How far from the middle of town the settled land reaches. It is flat as far as this. */
  flat: number;
  /** Nothing can be walked on further from the middle of town than this. The rock stops a yeti well short of it. */
  reach: number;
  /** The grid of heights: it runs `half` metres either side of the origin, `cells` squares each way. */
  half: number;
  cells: number;
  heights: Float32Array;
  /** How high the snow is at a point. */
  height: (x: number, z: number) => number;
  /** How steeply the snow rises going from a point in a direction (a unit vector): metres up for each metre along. */
  grade: (x: number, z: number, dx: number, dz: number) => number;
  /**
   * Take a step from one point toward another, as far as the slope allows: rock too steep to
   * climb stops it, and it goes along the foot of the rock instead if it can.
   */
  climb: (x0: number, z0: number, x1: number, z1: number) => [number, number];
  /** Call `visit` with every tree, boulder and other solid thing within `reach` metres of a point. */
  near: (x: number, z: number, reach: number, visit: (solid: Solid) => void) => void;
  /**
   * The sea: a bay cut into the hills, open to the horizon. `x`, `z` is the middle of the bay,
   * `ax`, `az` the way out to sea from there, and `level` how high the water lies when it is still.
   */
  sea: { x: number; z: number; ax: number; az: number; radius: number; level: number };
  /** How deep the still water is at a point. Nought and below is dry land. */
  depth: (x: number, z: number) => number;
  /** True on ice, which a board slides over. */
  icy: (x: number, z: number) => boolean;
  /** The sight whose ground a point is on, if it is on any. */
  sightAt: (x: number, z: number) => Sight | null;
  peaks: Peak[];
  trees: Tree[];
  rocks: Rock[];
  sights: Sight[];
  /** The frozen tarn: its middle, the height of its ice, and how far the ice reaches. */
  tarn: { x: number; z: number; y: number; radius: number };
  /** The trail up the big hill from the town, as points a couple of metres apart, and its lanterns. */
  trail: { x: number; z: number }[];
  lanterns: { x: number; y: number; z: number }[];
  kickers: Kicker[];
};

const smoothstep = (edge0: number, edge1: number, value: number) => {
  const t = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
};
/** The length of a step. This is asked a million times while the land is made, and Math.hypot is slow. */
const far = (dx: number, dz: number) => Math.sqrt(dx * dx + dz * dz);
const fromTown = (x: number, z: number) => far(x - TOWN_CENTER.x, z - TOWN_CENTER.z);

/** The wharf's pier, as two round patches the forest keeps out of. */
const PIER = [
  { x: 27.5, z: 15.2, radius: 6 },
  { x: 33, z: 17.7, radius: 6 },
];

/**
 * Where each sight is: the bearing from the town it lies on (0 is south, a quarter turn is
 * east), how far past the settled land, and how much level ground it has.
 */
const SIGHTS: {
  id: SightId;
  name: string;
  blurb: string;
  bearing: number;
  out: number;
  pad: number;
  label: number;
  /** What is solid there, as circles in its own terms: x to its left as it faces town, z toward town. */
  solids: [number, number, number][];
}[] = [
  {
    id: "summit",
    name: "The Summit",
    blurb: "The top of the hill. The whole town is below you",
    bearing: -2.72,
    out: 150,
    pad: 9,
    label: 8.6,
    solids: [
      [-3, -1.2, 1],
      [0, -2.6, 0.25],
      [3, -1.2, 0.95],
      [-4, 2.6, 1.15],
    ],
  },
  {
    id: "tarn",
    name: "Mirror Tarn",
    blurb: "A frozen pool in the hills. A board slides a long way on ice",
    bearing: 1.9,
    out: 112,
    pad: 21,
    label: 5,
    solids: [
      [-22.5, 2, 1.2],
      // the jetty
      [0, 14.5, 0.9],
      [0, 16.5, 0.9],
      [0, 18.5, 0.9],
      [0, 20.5, 0.9],
    ],
  },
  {
    id: "spring",
    name: "Hot Spring",
    blurb: "Warm water coming up through the snow",
    bearing: -1.25,
    out: 96,
    pad: 9,
    label: 5.4,
    solids: [
      [0, 0, 4.9],
      [5.6, 2.4, 0.5],
    ],
  },
  {
    id: "stones",
    name: "Genesis Stones",
    blurb: "A ring of old stones, and something in the middle that still glows",
    bearing: 0.5,
    out: 138,
    pad: 10,
    label: 7.2,
    solids: [
      ...Array.from({ length: 7 }, (_, index): [number, number, number] => [
        Math.sin((index / 7) * Math.PI * 2 + 0.45) * 6.4,
        Math.cos((index / 7) * Math.PI * 2 + 0.45) * 6.4,
        0.75,
      ]),
      [0, 0, 1.1],
    ],
  },
  {
    id: "cabin",
    name: "Hermit's Cabin",
    blurb: "Somebody lives out here. The fire is lit",
    bearing: 2.75,
    out: 132,
    pad: 9,
    label: 6.4,
    solids: [
      [-1.3, -0.6, 2.5],
      [1.3, -0.6, 2.5],
      [-4.6, 0.6, 1],
    ],
  },
  {
    id: "camp",
    name: "The Camp",
    blurb: "A tent, a fire and somewhere to sit",
    bearing: -0.45,
    out: 122,
    pad: 8,
    label: 5.4,
    solids: [
      [-2.6, -2.4, 1.9],
      [1.6, 1, 0.8],
      [4.4, -1.8, 1],
    ],
  },
];

/** How many sights there are to find. */
export const SIGHT_COUNT = SIGHTS.length;

/** A smooth curve through some points, as points `gap` metres apart. */
function curveThrough(points: { x: number; z: number }[], gap: number): { x: number; z: number }[] {
  const out: { x: number; z: number }[] = [];
  const at = (index: number) => points[Math.min(points.length - 1, Math.max(0, index))];
  for (let index = 0; index < points.length - 1; index++) {
    const [p0, p1, p2, p3] = [at(index - 1), at(index), at(index + 1), at(index + 2)];
    const steps = Math.max(1, Math.round(Math.hypot(p2.x - p1.x, p2.z - p1.z) / gap));
    for (let step = 0; step < steps; step++) {
      const t = step / steps;
      const blend = (a: number, b: number, c: number, d: number) =>
        0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
      out.push({ x: blend(p0.x, p1.x, p2.x, p3.x), z: blend(p0.z, p1.z, p2.z, p3.z) });
    }
  }
  out.push(points[points.length - 1]);
  return out;
}

function build(rings: number): Land {
  const flat = walkLimit(rings);
  const half = Math.ceil((flat + BEYOND) / CELL) * CELL;
  const cells = (half * 2) / CELL;
  const across = cells + 1;

  // ----- the bay, where the hills come down to the sea -----
  const bay = fromCentre(BAY_BEARING, flat + BAY_OUT);
  const seaward = { x: Math.sin(BAY_BEARING), z: Math.cos(BAY_BEARING) };
  /**
   * How far a point is from the water's edge as the bay is laid out: below nought it is in
   * the bay, or out in the channel that runs from it to the open sea.
   */
  const ashore = (x: number, z: number) => {
    const dx = x - bay.x;
    const dz = z - bay.z;
    const along = dx * seaward.x + dz * seaward.z;
    return (along <= 0 ? far(dx, dz) : Math.abs(dx * seaward.z - dz * seaward.x)) - BAY_RADIUS;
  };

  // ----- the mountains, which stand well back behind the rock -----
  // None stands out to sea: the bay looks out between them to the horizon.
  const peaks: Peak[] = Array.from({ length: 24 }, (_, index) => {
    const angle = (index / 24) * Math.PI * 2 + seeded(index) * 0.22;
    const distance = flat + 360 + seeded(index + 70) * 70;
    return {
      x: Math.cos(angle) * distance,
      z: Math.sin(angle) * distance,
      height: 110 + seeded(index + 30) * 90,
      base: 30,
    };
  }).filter((peak) => ashore(peak.x, peak.z) > 170);

  // ----- the shape of the snow, before anything is levelled for a sight -----
  const rolling = (x: number, z: number) => {
    const rim = smoothstep(flat + 4, flat + 84, fromTown(x, z));
    const hills =
      Math.sin(x * 0.07) * Math.cos(z * 0.06) * 3 + Math.sin(x * 0.021 + 1.3) * Math.sin(z * 0.027) * 7;
    return hills * rim + rim * rim * 14;
  };
  const top = fromCentre(SIGHTS[0].bearing, flat + SIGHTS[0].out);
  /** Which way the town lies from the top of the big hill. */
  const townward = Math.atan2(TOWN_CENTER.x - top.x, TOWN_CENTER.z - top.z);
  /**
   * How far down from its top the big hill has come, as a share of its whole height, `t` of
   * the way from the top to the foot. The slope is the same nearly all the way, like a
   * mountain's and not like a dome's, and is rounded off at the top and at the foot.
   */
  const ROUNDED_TOP = 0.15;
  const ROUNDED_FOOT = 0.12;
  const STEADY = 1 / (1 - (ROUNDED_TOP + ROUNDED_FOOT) / 2);
  const fall = (t: number) => {
    if (t < ROUNDED_TOP) return (STEADY * t * t) / (2 * ROUNDED_TOP);
    if (t < 1 - ROUNDED_FOOT) return STEADY * (t - ROUNDED_TOP / 2);
    return 1 - (STEADY * (1 - t) * (1 - t)) / (2 * ROUNDED_FOOT);
  };
  /**
   * The snow with the big hill standing on it. The hill is broad and easy on the side that
   * faces the town, and short and steep behind, where it runs into the rock. Its foot stops
   * short of the settled land.
   */
  const rough = (x: number, z: number) => {
    const low = rolling(x, z);
    const dx = x - top.x;
    const dz = z - top.z;
    const away = dx * dx + dz * dz;
    if (away > 144 * 144) return low;
    const round = Math.atan2(dx, dz) - townward;
    const radius = 100 + 34 * Math.cos(round) + 8 * Math.cos(3 * round + 1);
    const t = Math.sqrt(away) / radius;
    if (t >= 1) return low;
    // A little unevenness, so that it is not a perfect cone.
    const bumps = 1.2 * Math.sin(x * 0.11 + 0.7) * Math.cos(z * 0.09 - 1.1) * smoothstep(0, 0.2, t);
    const high = SUMMIT_TOP * (1 - fall(t)) + bumps;
    // The hills it stands among give way to it over the lower part of its slopes.
    return low + (high - low) * (1 - smoothstep(0.4, 1, t));
  };

  const sights: Sight[] = SIGHTS.map((sight) => {
    const { x, z } = fromCentre(sight.bearing, flat + sight.out);
    // The tarn lies in a hollow, a little below the snow round it.
    const y = sight.id === "summit" ? SUMMIT_TOP : rough(x, z) - (sight.id === "tarn" ? 3 : 0);
    return {
      id: sight.id,
      name: sight.name,
      blurb: sight.blurb,
      x,
      z,
      y,
      pad: sight.pad,
      turn: facing({ x, z }),
      label: sight.label,
    };
  });
  const tarnSight = sights.find((sight) => sight.id === "tarn")!;
  const tarn = { x: tarnSight.x, z: tarnSight.z, y: tarnSight.y, radius: tarnSight.pad - 1 };

  // The rock is up to its full height a little way before each mountain starts.
  const feet = peaks.map((peak) => peak.height * 0.72 + CLIFF_RUN + 6);
  /** Nearer the town than this there is no rock at all. */
  const allSnow = flat + WILD - 60;
  /**
   * How far into the rock a point is: nought and below is open snow, 1 is the top of the rise.
   * Below nought it is only roughly how far off the rock is.
   */
  const wall = (x: number, z: number) => {
    const out = fromTown(x, z);
    if (out < allSnow) return (out - allSnow) / CLIFF_RUN - 1;
    const bearing = Math.atan2(x - TOWN_CENTER.x, z - TOWN_CENTER.z);
    const edge = flat + WILD + 16 * Math.sin(3 * bearing + 0.7) + 9 * Math.sin(7 * bearing + 2.1);
    let into = (out - edge) / CLIFF_RUN;
    for (let index = 0; index < peaks.length; index++) {
      const dx = x - peaks[index].x;
      const dz = z - peaks[index].z;
      const span = feet[index] + 45;
      const away = dx * dx + dz * dz;
      if (away < span * span) into = Math.max(into, (feet[index] - Math.sqrt(away)) / CLIFF_RUN);
    }
    return into;
  };

  const shape = (x: number, z: number) => {
    let y = rough(x, z);
    for (const sight of sights) {
      const dx = x - sight.x;
      const dz = z - sight.z;
      const span = sight.pad + (sight.id === "tarn" ? 22 : 13);
      if (dx * dx + dz * dz < span * span) y = sight.y + (y - sight.y) * smoothstep(sight.pad, span, far(dx, dz));
    }
    // The rock does not go up evenly: it has shelves and steps, where the snow can lie.
    let into = wall(x, z) + 0.17 * Math.sin(x * 0.23 + 1.1) * Math.cos(z * 0.21 - 0.6);
    // Round the bay there is no rock, and the snow comes down to a beach and on under the water.
    const shore = ashore(x, z);
    if (shore < 45) into = Math.min(into, (shore - 12) / 33);
    if (into > 0) y += CLIFF_RISE * smoothstep(0, 1, into);
    return shore < 30 ? y + (SEA_LEVEL - 6 - y) * smoothstep(34, -46, shore) : y;
  };

  // ----- the grid -----
  const heights = new Float32Array(across * across);
  for (let iz = 0; iz < across; iz++) {
    for (let ix = 0; ix < across; ix++) {
      heights[ix + across * iz] = shape(-half + ix * CELL, -half + iz * CELL);
    }
  }
  /** The snow as it is drawn: each square of the grid is two flat triangles, split corner to corner. */
  const onGrid = (x: number, z: number) => {
    const fx = Math.min(cells - 0.0001, Math.max(0, (x + half) / CELL));
    const fz = Math.min(cells - 0.0001, Math.max(0, (z + half) / CELL));
    const ix = Math.floor(fx);
    const iz = Math.floor(fz);
    const u = fx - ix;
    const v = fz - iz;
    const a = heights[ix + across * iz];
    const b = heights[ix + across * (iz + 1)];
    const c = heights[ix + 1 + across * (iz + 1)];
    const d = heights[ix + 1 + across * iz];
    return u + v <= 1 ? a + u * (d - a) + v * (b - a) : c + (1 - u) * (b - c) + (1 - v) * (d - c);
  };

  // ----- the trail up the hill, and the ramps beside it -----
  // It leaves town by the north-west road, through the gap the dens leave for it.
  const trail = curveThrough(
    [
      fromCentre(-2.44, roadRadius(rings - 1) + 1.7),
      fromCentre(-2.44, flat + 8),
      fromCentre(-2.5, flat + 42),
      fromCentre(-2.6, flat + 80),
      fromCentre(-2.68, flat + 116),
      { x: top.x, z: top.z },
    ],
    2,
  );
  const lanterns: Land["lanterns"] = [];
  const kickers: Kicker[] = [];
  {
    let walked = 0;
    let nextLantern = 5;
    let side = 1;
    /** How far along the trail each point is, so that things can be placed by how far they are from the top. */
    const along: number[] = [0];
    for (let index = 1; index < trail.length; index++) {
      along.push(along[index - 1] + far(trail[index].x - trail[index - 1].x, trail[index].z - trail[index - 1].z));
    }
    const whole = along[along.length - 1];
    for (let index = 1; index < trail.length; index++) {
      walked = along[index];
      if (walked < nextLantern || whole - walked < 12) continue;
      nextLantern = walked + 13;
      const dx = trail[index].x - trail[index - 1].x;
      const dz = trail[index].z - trail[index - 1].z;
      const length = Math.hypot(dx, dz) || 1;
      const x = trail[index].x + (dz / length) * 2.3 * side;
      const z = trail[index].z - (dx / length) * 2.3 * side;
      lanterns.push({ x, y: onGrid(x, z), z });
      side = -side;
    }
    // Three ramps on the way down, off to one side of the trail and pointing down the hill.
    for (const fromTop of [34, 62, 92]) {
      const index = along.findIndex((distance) => whole - distance <= fromTop);
      if (index < 1) continue;
      const dx = trail[index - 1].x - trail[index].x;
      const dz = trail[index - 1].z - trail[index].z;
      const length = Math.hypot(dx, dz) || 1;
      const ux = dx / length;
      const uz = dz / length;
      kickers.push({
        x: trail[index].x - uz * 11,
        z: trail[index].z + ux * 11,
        dx: ux,
        dz: uz,
        length: 7,
        width: 5.2,
        rise: 1.5,
      });
    }
  }
  /** How far a point is from the trail. */
  const offTrail = (x: number, z: number) => {
    let nearest = Infinity;
    for (let index = 0; index < trail.length; index += 2) {
      const dx = x - trail[index].x;
      const dz = z - trail[index].z;
      nearest = Math.min(nearest, dx * dx + dz * dz);
    }
    return Math.sqrt(nearest);
  };

  /** How far up a ramp's face a point is, in metres above the snow under the ramp. */
  const onRamp = (x: number, z: number) => {
    let up = 0;
    for (const kicker of kickers) {
      const ox = x - kicker.x;
      const oz = z - kicker.z;
      const forward = ox * kicker.dx + oz * kicker.dz;
      if (forward < 0 || forward > kicker.length) continue;
      if (Math.abs(ox * kicker.dz - oz * kicker.dx) > kicker.width / 2) continue;
      up = Math.max(up, kicker.rise * (forward / kicker.length) ** 1.7);
    }
    return up;
  };
  const height = kickers.length > 0 ? (x: number, z: number) => onGrid(x, z) + onRamp(x, z) : onGrid;
  const grade = (x: number, z: number, dx: number, dz: number) =>
    (height(x + dx * 0.6, z + dz * 0.6) - height(x - dx * 0.6, z - dz * 0.6)) / 1.2;

  const reach = flat + WILD + 25 + CLIFF_RUN + 12;
  const climb = (x0: number, z0: number, x1: number, z1: number): [number, number] => {
    const stride = far(x1 - x0, z1 - z0);
    if (stride < 0.00001) return [x1, z1];
    const ux = (x1 - x0) / stride;
    const uz = (z1 - z0) / stride;
    const from = height(x0, z0);
    const probe = Math.max(stride, 0.7);
    if (height(x0 + ux * probe, z0 + uz * probe) - from <= probe * MAX_GRADE) return [x1, z1];
    // Too steep to go up. Along the slope is square to the way up it: take what there is of
    // the step in that direction.
    const east = height(x0 + 1, z0) - height(x0 - 1, z0);
    const south = height(x0, z0 + 1) - height(x0, z0 - 1);
    const steep = far(east, south);
    if (steep < 0.0001) return [x0, z0];
    const sx = -south / steep;
    const sz = east / steep;
    const share = ux * sx + uz * sz;
    const nx = x0 + sx * share * stride;
    const nz = z0 + sz * share * stride;
    const slid = far(nx - x0, nz - z0);
    if (slid < 0.00001) return [x0, z0];
    const check = Math.max(slid, 0.7);
    const rise = height(x0 + ((nx - x0) / slid) * check, z0 + ((nz - z0) / slid) * check) - from;
    return rise <= check * MAX_GRADE ? [nx, nz] : [x0, z0];
  };

  // ----- what stands on it -----
  const steepness = (x: number, z: number) =>
    far(onGrid(x + 2, z) - onGrid(x - 2, z), onGrid(x, z + 2) - onGrid(x, z - 2)) / 4;
  /** The trail and the run down beside it lie inside this circle, so nothing outside it need ask about them. */
  const run = {
    x: (trail[0].x + top.x) / 2,
    z: (trail[0].z + top.z) / 2,
    radius: far(trail[0].x - top.x, trail[0].z - top.z) / 2 + 40,
  };
  /** True where nothing may be planted: on a sight, the tarn, the trail or the run down beside it. */
  const keptClear = (x: number, z: number, room: number) => {
    for (const sight of sights) {
      if (far(x - sight.x, z - sight.z) < sight.pad + 5 + room) return true;
    }
    if (far(x - run.x, z - run.z) > run.radius) return false;
    // The trail is a path through the trees low down, and a wide open run higher up.
    if (offTrail(x, z) < 5 + room + 13 * smoothstep(flat + 26, flat + 64, fromTown(x, z))) return true;
    for (const kicker of kickers) {
      if (far(x - kicker.x - kicker.dx * 12, z - kicker.z - kicker.dz * 12) < 16 + room) return true;
    }
    return false;
  };

  /**
   * True in front of a shop: on its forecourt, or beside the path that runs to it from the
   * square. Nothing is planted there, so a shop is seen from the square and from its path.
   */
  const inFrontOf = (place: { x: number; z: number; radius: number }, x: number, z: number) => {
    const dx = TOWN_CENTER.x - place.x;
    const dz = TOWN_CENTER.z - place.z;
    const length = Math.hypot(dx, dz) || 1;
    // How far along the path from the shop toward the square, and how far to one side of it.
    const along = ((x - place.x) * dx + (z - place.z) * dz) / length;
    const aside = Math.abs((x - place.x) * dz - (z - place.z) * dx) / length;
    if (along < 0 || along > length) return false;
    // A wide apron by the shop, narrowing to a clear strip either side of the path.
    const apron = place.radius + 16;
    return aside < (along < apron ? place.radius + 5 : 6);
  };

  const trees: Tree[] = [];
  // Round the town the trees are where they have always been: behind the dens, clear of the roads.
  for (let index = 0, planted = 0; index < 2600 && planted < 520; index++) {
    const angle = seeded(index) * Math.PI * 2;
    const out = 34 + seeded(index + 500) * (flat + 66);
    const x = TOWN_CENTER.x + Math.cos(angle) * out;
    const z = TOWN_CENTER.z + Math.sin(angle) * out;
    if (out < flat && seeded(index + 77) > 0.42) continue;
    let blocked =
      ashore(x, z) < 36 ||
      PLACES.some((place) => far(x - place.x, z - place.z) < place.radius + 6 || inFrontOf(place, x, z)) ||
      PIER.some((patch) => far(x - patch.x, z - patch.z) < patch.radius) ||
      far(x - LAKE.x, z - LAKE.z) < LAKE.radius + 3 ||
      (out < roadRadius(rings - 1) + 2 && onSpoke(x, z, 3.5));
    for (let ring = 0; ring < rings && !blocked; ring++) {
      blocked = out > roadRadius(ring) - 16 && out < roadRadius(ring) + HOUSE_SETBACK + HOUSE_RADIUS + 4;
    }
    if (blocked) continue;
    planted++;
    if (out >= flat || keptClear(x, z, 0)) continue;
    const size = 0.9 + seeded(index + 900) * 1.1;
    trees.push({ x, y: 0, z, size, radius: size * 0.5 });
  }
  // Out in the hills they stand in woods with open snow between, and thin out toward the top.
  for (let index = 0, planted = 0; index < 5200 && planted < 860; index++) {
    const angle = seeded(index + 7000) * Math.PI * 2;
    const inner = flat;
    const outer = flat + WILD + 34;
    const out = Math.sqrt(inner * inner + seeded(index + 9000) * (outer * outer - inner * inner));
    const x = TOWN_CENTER.x + Math.cos(angle) * out;
    const z = TOWN_CENTER.z + Math.sin(angle) * out;
    const wood = Math.sin(x * 0.031 + 1.7) * Math.cos(z * 0.027 - 0.4) + 0.6 * Math.sin(x * 0.011 - z * 0.017 + 2.2);
    // Right behind the dens the forest is as thick as it has always looked from the town.
    const belt = 1 - smoothstep(flat + 8, flat + 58, out);
    const chance = Math.max(0.07, smoothstep(-0.25, 0.65, wood), belt * 0.85);
    if (seeded(index + 11000) > chance) continue;
    if (wall(x, z) > 0.03 || keptClear(x, z, 0) || ashore(x, z) < 36) continue;
    const y = onGrid(x, z);
    if (y > TREE_LINE - seeded(index + 13000) * 6 || steepness(x, z) > 0.58) continue;
    planted++;
    // Smaller the higher they grow.
    const size = (0.9 + seeded(index + 12000) * 1.1) * (1 - 0.3 * smoothstep(20, TREE_LINE, y));
    trees.push({ x, y, z, size, radius: size * 0.5 });
  }

  const rocks: Rock[] = [];
  for (let index = 0; index < 1400 && rocks.length < 96; index++) {
    const angle = seeded(index + 21000) * Math.PI * 2;
    const inner = flat + 8;
    const outer = flat + WILD + 30;
    const out = Math.sqrt(inner * inner + seeded(index + 22000) * (outer * outer - inner * inner));
    const x = TOWN_CENTER.x + Math.cos(angle) * out;
    const z = TOWN_CENTER.z + Math.sin(angle) * out;
    // Boulders lie thickest under the rock they fell from, and on steep ground.
    const under = smoothstep(-1.2, -0.1, wall(x, z));
    if (seeded(index + 23000) > Math.max(0.12, under, smoothstep(0.3, 0.55, steepness(x, z)))) continue;
    if (wall(x, z) > 0.1 || keptClear(x, z, 2) || ashore(x, z) < 30) continue;
    const size = 0.7 + seeded(index + 24000) ** 2 * 1.9;
    let crowded = false;
    for (const tree of trees) {
      const dx = tree.x - x;
      const dz = tree.z - z;
      const room = tree.radius + size + 0.6;
      if (dx * dx + dz * dz < room * room) {
        crowded = true;
        break;
      }
    }
    if (crowded) continue;
    rocks.push({ x, y: onGrid(x, z), z, size, radius: size * 0.82, turn: seeded(index + 25000) * 6.28 });
  }

  // ----- finding what is near a point without looking at everything -----
  const BIN = 16;
  const bins = new Map<number, Solid[]>();
  const binOf = (x: number, z: number) => (Math.floor(x / BIN) + 512) * 1024 + Math.floor(z / BIN) + 512;
  const put = (solid: Solid) => {
    const key = binOf(solid.x, solid.z);
    const bin = bins.get(key);
    if (bin) bin.push(solid);
    else bins.set(key, [solid]);
  };
  trees.forEach(put);
  rocks.forEach(put);
  SIGHTS.forEach((kind, index) => {
    const sight = sights[index];
    const cos = Math.cos(sight.turn);
    const sin = Math.sin(sight.turn);
    for (const [x, z, radius] of kind.solids) {
      put({ x: sight.x + x * cos + z * sin, z: sight.z - x * sin + z * cos, radius });
    }
  });
  /** Nothing solid out here is wider than this, so a search need look no further past its reach. */
  const WIDEST = 5;
  const near: Land["near"] = (x, z, within, visit) => {
    const span = within + WIDEST;
    const x0 = Math.floor((x - span) / BIN);
    const x1 = Math.floor((x + span) / BIN);
    const z0 = Math.floor((z - span) / BIN);
    const z1 = Math.floor((z + span) / BIN);
    for (let bx = x0; bx <= x1; bx++) {
      for (let bz = z0; bz <= z1; bz++) {
        const bin = bins.get((bx + 512) * 1024 + bz + 512);
        if (!bin) continue;
        for (const solid of bin) {
          if (far(solid.x - x, solid.z - z) <= within + solid.radius) visit(solid);
        }
      }
    }
  };

  return {
    rings,
    flat,
    reach,
    half,
    cells,
    heights,
    height,
    grade,
    climb,
    near,
    sea: { x: bay.x, z: bay.z, ax: seaward.x, az: seaward.z, radius: BAY_RADIUS, level: SEA_LEVEL },
    depth: (x, z) => SEA_LEVEL - onGrid(x, z),
    icy: (x, z) => far(x - tarn.x, z - tarn.z) < tarn.radius || far(x - LAKE.x, z - LAKE.z) < LAKE.radius,
    sightAt: (x, z) => sights.find((sight) => far(x - sight.x, z - sight.z) < sight.pad + 1.5) ?? null,
    peaks,
    trees,
    rocks,
    sights,
    tarn,
    trail,
    lanterns,
    kickers,
  };
}

const made = new Map<number, Land>();

/** The land round a town with this many ring roads. Worked out once for each size of town. */
export function landFor(rings: number): Land {
  let land = made.get(rings);
  if (!land) {
    land = build(rings);
    made.set(rings, land);
  }
  return land;
}
