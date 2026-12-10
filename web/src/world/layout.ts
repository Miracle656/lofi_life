/** Where everything stands. Units are metres; x is east, z is south (toward the camera). */

export type PlaceId = "well" | "post" | "academy" | "lodge" | "cafe" | "bazaar" | "market" | "wharf";

export type Place = {
  id: PlaceId;
  name: string;
  blurb: string;
  x: number;
  z: number;
  /** Solid footprint, for collisions and for where its doorstep sits. */
  radius: number;
  /** How much bigger than its model it is built. The footprint already allows for it. */
  scale: number;
  /** Index into JOBS when this place is somewhere to work. */
  job?: number;
};

/**
 * The shops and workplaces form a horseshoe round the square, open to the south, so nothing
 * tall stands between the camera's starting place and the square.
 */
export const TOWN_CENTER = { x: 0, z: 2 };
/** How close to a doorstep you need to be to go in. */
export const ENTER_DISTANCE = 3.2;
export const SPAWN = { x: 0, z: 8 };

/** A place, built `scale` times the size of its model, whose footprint at full size is `radius`. */
const place = (
  id: PlaceId,
  name: string,
  blurb: string,
  x: number,
  z: number,
  radius: number,
  scale: number,
  job?: number,
): Place => ({ id, name, blurb, x, z, radius: radius * scale, scale, ...(job === undefined ? {} : { job }) });

/**
 * The order matters: a place's number on chain is its position here, counting from 1.
 * The shops stand well back from the square and well apart, each big enough to be a landmark.
 */
export const PLACES: Place[] = [
  place("well", "The Well", "Give SNOW to the town", 0, -3, 2.4, 1.15),
  place("post", "Flurry Post", "Neighbours and gifts", 11, -8, 1.9, 1.3),
  place("academy", "Move Academy", "Study to level up", 0, -54, 5.6, 1.3),
  place("lodge", "Validator Lodge", "Keep the night watch", 32, -36, 3.8, 1.3, 3),
  place("cafe", "Lofi Cafe", "Pour snow cones", -50, -10, 4.8, 1.45, 1),
  place("bazaar", "DeepBook Bazaar", "Run a market stall", 50, -10, 5, 1.45, 2),
  place("market", "Ice Market", "Ice, snacks, clothes and boards", -45, 32, 3.9, 1.5),
  place("wharf", "Walrus Wharf", "Haul storage crates", 46, 26, 4.6, 1.3, 0),
];

export const placeById = (id: PlaceId) => PLACES.find((place) => place.id === id)!;

/** Unit vector from a point toward the town centre. Buildings face this way. */
function toCentre(point: { x: number; z: number }) {
  const dx = TOWN_CENTER.x - point.x;
  const dz = TOWN_CENTER.z - point.z;
  const length = Math.hypot(dx, dz) || 1;
  return { x: dx / length, z: dz / length };
}

/** Y rotation that turns a building's front (+z) toward the town centre. */
export function facing(point: { x: number; z: number }): number {
  const direction = toCentre(point);
  return Math.atan2(direction.x, direction.z);
}

/** The spot just outside a building where you stand to go in. */
export function doorstep(place: { x: number; z: number; radius: number }): { x: number; z: number } {
  const direction = toCentre(place);
  const reach = place.radius + 1.4;
  return { x: place.x + direction.x * reach, z: place.z + direction.z * reach };
}

/** The frozen lake behind the wharf. */
export const LAKE = { x: 63, z: 34, radius: 13 };

/** A repeatable pseudo-random number in [0, 1) for a given seed, so the town looks the same every visit. */
export function seeded(seed: number): number {
  const value = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return value - Math.floor(value);
}

// ---------- the neighbourhood ----------

/**
 * Round the town run ring roads, and along the outside of each stand the dens of the yetis who
 * live here, one plot each, facing in toward the square. A ring fills as a row of neighbours,
 * starting where the main road from the square meets it and spreading both ways round; when
 * it is full the next ring out opens. So the town is as big as its population, and it grows
 * outward as yetis join.
 *
 * A yeti's plot follows from its house number alone (the order it was created in, which never
 * changes), so every player sees every den in the same place without anything being stored.
 */

/** A point `distance` from the town centre on a `bearing`: 0 is south, a quarter turn is east. */
export function fromCentre(bearing: number, distance: number): { x: number; z: number } {
  return { x: TOWN_CENTER.x + Math.sin(bearing) * distance, z: TOWN_CENTER.z + Math.cos(bearing) * distance };
}

/** How far a point is from the town centre. */
export const outFromCentre = (x: number, z: number) => Math.hypot(x - TOWN_CENTER.x, z - TOWN_CENTER.z);

const FIRST_ROAD = 80;
const RING_GAP = 22;
/** How far outside its road a ring's dens stand. */
export const HOUSE_SETBACK = 7;
/** The gap from one den's middle to the next, along the ring. */
const PLOT_SPACING = 10.5;
/**
 * How many rings a town can grow to: twelve of them hold about 1,250 dens. The limit is
 * only there to bound the arithmetic; nothing else in the layout depends on it.
 */
const MOST_RINGS = 12;
/** Every den takes up the same round footprint, whatever its tier. */
export const HOUSE_RADIUS = 4.3;
export const ROAD_HALF_WIDTH = 1.7;

/** The radius of a ring road, counting rings outward from 0. */
export const roadRadius = (ring: number) => FIRST_ROAD + ring * RING_GAP;

/**
 * Roads that run straight out from the town to the rings: the bearing each one follows and
 * how far from the centre it starts. The southern one starts at the square; the other two
 * start behind the shops, in the gaps between them.
 */
export const SPOKES = [
  { bearing: 0, from: 9 },
  { bearing: 2.16, from: 58 },
  { bearing: -2.44, from: 58 },
] as const;

/** The smaller angle between two bearings. */
function apart(a: number, b: number): number {
  const turn = Math.abs(a - b) % (Math.PI * 2);
  return turn > Math.PI ? Math.PI * 2 - turn : turn;
}

/** True where a road out from the town passes, within `margin` metres either side of it. */
export function onSpoke(x: number, z: number, margin: number): boolean {
  const distance = outFromCentre(x, z);
  const bearing = Math.atan2(x - TOWN_CENTER.x, z - TOWN_CENTER.z);
  return SPOKES.some(
    (spoke) =>
      distance > spoke.from - margin &&
      apart(bearing, spoke.bearing) < Math.PI / 2 &&
      Math.sin(apart(bearing, spoke.bearing)) * distance < ROAD_HALF_WIDTH + margin,
  );
}

export type Plot = {
  /** The house number this plot belongs to. */
  number: number;
  ring: number;
  x: number;
  z: number;
  /** Y rotation that turns the den's front toward the town. */
  facing: number;
  /** Where you stand to go in. */
  door: { x: number; z: number };
};

function layOutPlots(): Plot[] {
  const plots: Plot[] = [];
  for (let ring = 0; ring < MOST_RINGS; ring++) {
    const distance = roadRadius(ring) + HOUSE_SETBACK;
    const slots = Math.floor((Math.PI * 2 * distance) / PLOT_SPACING);
    for (let turn = 0; turn < slots; turn++) {
      // The main road arrives from the south, between the first two dens. From there the
      // row grows by turns to the east and to the west, until the two ends meet at the north.
      const along = Math.floor(turn / 2) + 0.5;
      const bearing = ((turn % 2 === 0 ? along : -along) / slots) * Math.PI * 2;
      const { x, z } = fromCentre(bearing, distance);
      // Leave the roads out from the town clear, and build nothing on the lake.
      if (onSpoke(x, z, HOUSE_RADIUS + 1.5)) continue;
      if (Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.radius + HOUSE_RADIUS + 2.5) continue;
      plots.push({
        number: plots.length,
        ring,
        x,
        z,
        facing: facing({ x, z }),
        door: doorstep({ x, z, radius: HOUSE_RADIUS }),
      });
    }
  }
  return plots;
}

/**
 * A spot on a plot, given in the plot's own terms: x runs along the street, and z runs from
 * the middle of the den toward the road.
 */
export function onPlot(plot: Plot, x: number, z: number): { x: number; z: number } {
  const cos = Math.cos(plot.facing);
  const sin = Math.sin(plot.facing);
  return { x: plot.x + x * cos + z * sin, z: plot.z - x * sin + z * cos };
}

/** Every plot there is, by house number. A town with more yetis than this needs more rings. */
export const PLOTS: Plot[] = layOutPlots();

/** How many rings a town with this many dens uses. Always at least one. */
export function ringsFor(houses: number): number {
  const last = PLOTS[Math.min(Math.max(houses, 1), PLOTS.length) - 1];
  return last.ring + 1;
}

/** How far from the centre you can walk in a town with this many rings: just past the outer dens. */
export const walkLimit = (rings: number) => roadRadius(rings - 1) + HOUSE_SETBACK + 15;

// ---------- spots ----------

export type HomeSpotId = "door" | "icebox" | "plans" | "keepsakes";
/** Something in a den that a yeti can sit or lie on: the bed, the bench, or a piece of furniture. */
export type SeatSpotId = `seat:${string}`;
/** A den out in the neighbourhood, named by the yeti it belongs to. */
export type HouseSpotId = `house:${string}`;
/** Anything the yeti can walk up to and use: a place in town, a den, or something inside a den. */
/** A counter inside a shop, where a yeti who works there serves. */
export type CounterSpotId = `counter:${string}`;
export type SpotId = PlaceId | HomeSpotId | HouseSpotId | SeatSpotId | CounterSpotId;
export const isCounterSpot = (id: string): id is CounterSpotId => id.startsWith("counter:");

export const houseSpot = (yetiId: string): HouseSpotId => `house:${yetiId}`;
export const isHouseSpot = (id: string): id is HouseSpotId => id.startsWith("house:");
export const houseOwner = (id: HouseSpotId) => id.slice("house:".length);
export const isSeatSpot = (id: string): id is SeatSpotId => id.startsWith("seat:");

// ---------- inside a den ----------

export type HomeSpot = {
  id: HomeSpotId;
  name: string;
  blurb: string;
  x: number;
  z: number;
  /** Solid footprint of the furniture. */
  radius: number;
};

/** Room radius by den tier: Snowbank, Snow Hut, Ice Cave, Glacier Lodge. */
const HOME_RADIUS = [5.4, 6.8, 8.2, 9.8];
/** How high the wall stands where it is not cut away to see in: a whole number of courses. */
const HOME_HEIGHT = [2.48, 3.72, 4.34, 4.96];

/** Directions round the wall, as angles from the door: 0 is south, and they grow to the east. */
const BACK_RIGHT = 2.42;
const BACK_LEFT = -2.42;

/**
 * The den's interior is a round room centred on the origin, with the door at the south and
 * the hearth facing it across the room. Everything is placed from the room's radius, so a
 * bigger den is a bigger room with the same furniture in the same directions.
 */
export function homeLayout(tier: number) {
  const index = Math.min(Math.max(tier, 0), HOME_RADIUS.length - 1);
  const radius = HOME_RADIUS[index];
  const out = radius * 0.84;
  const spots: HomeSpot[] = [
    { id: "door", name: "Front door", blurb: "Go outside", x: 0, z: radius - 0.35, radius: 0.5 },
    {
      id: "plans",
      name: "Den plans",
      blurb: "Upgrade your den",
      x: Math.sin(BACK_RIGHT) * out,
      z: Math.cos(BACK_RIGHT) * out,
      radius: 1.3,
    },
    {
      id: "keepsakes",
      name: "Keepsakes",
      blurb: "Your life so far",
      x: Math.sin(BACK_LEFT) * out,
      z: Math.cos(BACK_LEFT) * out,
      radius: 1.3,
    },
  ];
  // A snowbank has nowhere to keep ice.
  if (index > 0) {
    spots.push({ id: "icebox", name: "Ice stack", blurb: "Stock up for the Thaw", x: -radius + 1.6, z: 0.4, radius: 1.3 });
  }
  const hearth = { x: 0, z: -radius + 0.85, radius: 1.5 };
  const bed = { x: radius - 2.15, z: 0.3 };
  const bench = { x: -1.55, z: -radius + 2.6, radius: 0.55 };
  return {
    radius,
    height: HOME_HEIGHT[index],
    spots,
    hearth,
    /** The middle of the bed, which lies north to south with its head to the north. */
    bed,
    /** A bench by the fire. */
    bench,
    /** Everything else that stands on the floor for good, as circles a walker goes round. */
    blocks: [
      hearth,
      { x: bed.x, z: bed.z - 0.85, radius: 1.12 },
      { x: bed.x, z: bed.z + 0.85, radius: 1.12 },
      // the chest at the foot of the bed
      { x: bed.x, z: bed.z + 2.3, radius: 0.6 },
      bench,
    ],
    spawn: { x: 0, z: radius - 2.7 },
  };
}

/** Where to stand to use something in the den: just in front of it, toward the middle of the room. */
export function homeStandPoint(spot: HomeSpot): { x: number; z: number } {
  const distance = Math.hypot(spot.x, spot.z) || 1;
  const reach = spot.radius + 1.1;
  return { x: spot.x - (spot.x / distance) * reach, z: spot.z - (spot.z / distance) * reach };
}
