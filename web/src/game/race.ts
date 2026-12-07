/**
 * The snowboard race: the course, how a rider moves down it, and how a rival yeti rides.
 *
 * Nothing here draws anything, so a whole race can be run without a screen (see
 * scripts/race-check.ts). Distances are in metres and times in seconds. `z` is how far down
 * the hill a rider is, and `x` how far across it, with the middle of the piste at zero.
 */

export type Obstacle = { kind: "tree" | "rock" | "snowman"; x: number; z: number; radius: number };
/** Two poles to ride between. Passing between them gives a burst of speed. */
export type Gate = { x: number; z: number };
/** A kicker: ride off its lip and you are in the air. `z` is where it starts. */
export type Ramp = { x: number; z: number };

export type Course = {
  seed: number;
  length: number;
  halfWidth: number;
  /** Sorted by how far down the hill they are. */
  obstacles: Obstacle[];
  gates: Gate[];
  ramps: Ramp[];
  /** The clear way down: where it lies across the piste, every `LINE_STEP` metres. */
  line: number[];
};

export const GATE_HALF = 2.7;
export const RAMP_HALF = 2.3;
export const RAMP_LENGTH = 5;
export const RAMP_HEIGHT = 1.15;
const LINE_STEP = 10;

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

/** A repeatable stream of numbers in [0, 1), so the same seed always makes the same course. */
function stream(seed: number): () => number {
  let state = seed >>> 0 || 1;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

/** Where the clear way down lies across the piste, at a distance down the hill. */
export function lineAt(course: Course, z: number): number {
  const at = clamp(z / LINE_STEP, 0, course.line.length - 1.001);
  const before = Math.floor(at);
  return course.line[before] + (course.line[before + 1] - course.line[before]) * (at - before);
}

/** How wide the clear way is, either side of its middle. It narrows toward the bottom. */
const laneHalf = (course: { length: number }, z: number) => 3.7 - 0.8 * clamp(z / course.length, 0, 1);

/** How far a kicker lifts whoever is on it, at a spot on the piste. Zero anywhere else. */
export function rampLift(course: Course, x: number, z: number): number {
  for (const ramp of course.ramps) {
    if (z < ramp.z) break;
    if (z <= ramp.z + RAMP_LENGTH && Math.abs(x - ramp.x) < RAMP_HALF) return ((z - ramp.z) / RAMP_LENGTH) * RAMP_HEIGHT;
  }
  return 0;
}

/**
 * Lay out a course. There is always a clear way down, which wanders from side to side: the
 * gates and kickers stand on it, and the trees, rocks and snowmen stand everywhere else.
 */
export function makeCourse(seed: number): Course {
  const random = stream(seed);
  const length = 780;
  const halfWidth = 15;

  const line: number[] = [];
  const points = Math.ceil(length / LINE_STEP) + 4;
  let from = 0;
  let to = 0;
  let begun = 0;
  // Straight to begin with, so nobody starts in a bend.
  let until = 6;
  for (let index = 0; index < points; index++) {
    if (index >= until) {
      from = to;
      to = (random() * 2 - 1) * (halfWidth - 5.5);
      begun = index;
      until = index + Math.round(7 + random() * 5);
    }
    const along = (index - begun) / (until - begun);
    line.push(from + (to - from) * (along * along * (3 - 2 * along)));
  }
  const shape = { seed, length, halfWidth, line, obstacles: [], gates: [], ramps: [] } as Course;

  for (const part of [0.22, 0.44, 0.65, 0.84]) {
    const z = Math.round(length * part + (random() - 0.5) * 30);
    shape.ramps.push({ x: lineAt(shape, z + RAMP_LENGTH / 2), z });
  }
  // Where riders come down after a kicker has to be clear, and so does the run up to it.
  const nearRamp = (x: number, z: number, wide: number) =>
    shape.ramps.some((ramp) => z > ramp.z - 10 && z < ramp.z + 34 && Math.abs(x - ramp.x) < wide);

  for (let z = 85; z < length - 30; z += 55) {
    if (!nearRamp(lineAt(shape, z), z, 99)) shape.gates.push({ x: lineAt(shape, z), z });
  }

  for (let row = 78; row < length - 36; row += 8) {
    if (random() < 0.18) continue;
    const count = 1 + Math.floor(random() * 2.3);
    const inRow: number[] = [];
    for (let index = 0; index < count; index++) {
      const pick = random();
      const kind = pick < 0.55 ? "tree" : pick < 0.83 ? "rock" : "snowman";
      const radius = kind === "tree" ? 0.9 : kind === "rock" ? 0.75 : 0.7;
      const x = (random() * 2 - 1) * (halfWidth - 1.2);
      const z = row + (random() - 0.5) * 5;
      if (Math.abs(x - lineAt(shape, z)) < laneHalf(shape, z) + radius) continue;
      if (nearRamp(x, z, 6.5) || inRow.some((other) => Math.abs(other - x) < 2.2)) continue;
      inRow.push(x);
      shape.obstacles.push({ kind, x, z, radius });
    }
  }
  shape.obstacles.sort((a, b) => a.z - b.z);
  return shape;
}

export type RiderEvent = "" | "gate" | "crash" | "land" | "jump";

export type Rider = {
  x: number;
  z: number;
  /** How high above the snow it is. Zero when riding. */
  y: number;
  /** How fast it is rising. */
  lift: number;
  speed: number;
  /** Which way the board points: zero is straight down the hill. */
  heading: number;
  /** Seconds left before it has its balance back after a crash. */
  stumble: number;
  /** How hard it is turning, from -1 to 1, eased for drawing. */
  carve: number;
  tucked: boolean;
  braking: boolean;
  /** How strongly the hill pulls it. The player's is 1. */
  power: number;
  gates: number;
  crashes: number;
  /** When it crossed the line, or null if it has not. */
  finishedAt: number | null;
  /** The last thing that happened to it, and when, for sounds and sparkles. */
  event: RiderEvent;
  eventAt: number;
  nextGate: number;
  nextRamp: number;
  nextObstacle: number;
  /** The obstacle it last ran into, so one crash is not counted twice. */
  lastHit: number;
};

export const newRider = (x: number, power = 1): Rider => ({
  x,
  z: 0,
  y: 0,
  lift: 0,
  speed: 0,
  heading: 0,
  stumble: 0,
  carve: 0,
  tucked: false,
  braking: false,
  power,
  gates: 0,
  crashes: 0,
  finishedAt: null,
  event: "",
  eventAt: -9,
  nextGate: 0,
  nextRamp: 0,
  nextObstacle: 0,
  lastHit: -1,
});

export type Input = {
  /** -1 is hard left, 1 hard right. */
  steer: number;
  /** Crouch low: faster, but slower to turn. */
  tuck: boolean;
  brake: boolean;
  hop: boolean;
};

// Tuned so that a rider cruises at about 60 km/h and tops out near 75 in a tuck: quick
// enough to feel fast, slow enough to see a tree coming.
const PULL = 4.2;
const DRAG = 0.0145;
const TUCK_DRAG = 0.0098;
const CARVE_DRAG = 0.07;
const BRAKING = 8;
const GATE_BOOST = 2.6;
export const TOP_SPEED = 26;

function mark(rider: Rider, event: RiderEvent, time: number) {
  rider.event = event;
  rider.eventAt = time;
}

/** Move one rider on by `dt` seconds. */
export function stepRider(rider: Rider, input: Input, course: Course, time: number, dt: number): void {
  const done = rider.finishedAt !== null;
  const riding = rider.y <= 0;
  const stumbling = rider.stumble > 0;
  if (stumbling) rider.stumble -= dt;
  const steer = done || stumbling ? 0 : clamp(input.steer, -1, 1);
  const tuck = !done && !stumbling && input.tuck && !input.brake;
  const brake = done || input.brake;
  rider.tucked = tuck;
  rider.braking = brake && riding;
  rider.carve += (steer - rider.carve) * Math.min(1, dt * 8);

  // Turning is quick on the snow, slow in a tuck, and close to nothing in the air.
  rider.heading += steer * (riding ? (tuck ? 1 : 1.75) : 0.3) * dt;
  if (steer === 0) rider.heading *= Math.exp(-dt * (done ? 3 : 1.5));
  rider.heading = clamp(rider.heading, -1.05, 1.05);

  // The hill pulls hardest on a board pointing straight down it.
  const pull = done ? 0 : PULL * rider.power * Math.cos(rider.heading);
  const drag = (tuck ? TUCK_DRAG : DRAG) * rider.speed * rider.speed;
  const scrub = riding ? CARVE_DRAG * Math.abs(steer) * rider.speed + (brake ? BRAKING : 0) + (stumbling ? 5 : 0) : 0;
  rider.speed = clamp(rider.speed + (pull - drag - scrub) * dt, done ? 0 : 2.5, TOP_SPEED);

  const before = rider.z;
  rider.x += Math.sin(rider.heading) * rider.speed * dt;
  rider.z += Math.cos(rider.heading) * rider.speed * dt;

  // Deep snow along both edges: it stops you leaving, and slows you while you are in it.
  const edge = course.halfWidth - 0.8;
  if (Math.abs(rider.x) > edge) {
    rider.x = Math.sign(rider.x) * edge;
    rider.heading *= 0.6;
    rider.speed *= 1 - Math.min(1, dt * 1.6);
  }

  if (!riding) {
    rider.lift -= 21 * dt;
    rider.y += rider.lift * dt;
    if (rider.y <= 0) {
      rider.y = 0;
      rider.lift = 0;
      mark(rider, "land", time);
      // Landing pointing down the hill carries the speed through.
      if (Math.abs(rider.heading) < 0.45 && !stumbling) rider.speed = Math.min(TOP_SPEED, rider.speed + 1.3);
    }
  } else if (!done && !stumbling && input.hop) {
    rider.lift = 5.6;
    rider.y = 0.001;
    mark(rider, "jump", time);
  }
  if (done) return;

  // Kickers: riding off the lip throws you into the air, further the faster you are going.
  while (rider.nextRamp < course.ramps.length && course.ramps[rider.nextRamp].z + RAMP_LENGTH < before) rider.nextRamp++;
  const ramp = course.ramps[rider.nextRamp];
  if (ramp) {
    const lip = ramp.z + RAMP_LENGTH;
    if (before < lip && rider.z >= lip && rider.y <= 0.001 && Math.abs(rider.x - ramp.x) < RAMP_HALF) {
      rider.lift = 3.2 + rider.speed * 0.2;
      rider.y = RAMP_HEIGHT;
      rider.nextRamp++;
      mark(rider, "jump", time);
    }
  }

  while (rider.nextGate < course.gates.length && course.gates[rider.nextGate].z <= rider.z) {
    const gate = course.gates[rider.nextGate++];
    if (Math.abs(rider.x - gate.x) < GATE_HALF) {
      rider.gates++;
      rider.speed = Math.min(TOP_SPEED, rider.speed + GATE_BOOST);
      mark(rider, "gate", time);
    }
  }

  while (rider.nextObstacle < course.obstacles.length && course.obstacles[rider.nextObstacle].z < rider.z - 3) {
    rider.nextObstacle++;
  }
  for (let index = rider.nextObstacle; index < course.obstacles.length; index++) {
    const obstacle = course.obstacles[index];
    if (obstacle.z > rider.z + 3) break;
    if (index === rider.lastHit) continue;
    // A rock can be hopped, and a snowman cleared off a kicker. Nothing gets you over a tree.
    const over = obstacle.kind === "rock" ? rider.y > 0.7 : obstacle.kind === "snowman" ? rider.y > 2.3 : false;
    if (over || Math.hypot(rider.x - obstacle.x, rider.z - obstacle.z) >= obstacle.radius + 0.55) continue;
    rider.lastHit = index;
    rider.crashes++;
    rider.speed *= 0.32;
    rider.stumble = 0.85;
    rider.heading = 0;
    rider.x += (rider.x >= obstacle.x ? 1 : -1) * 0.9;
    mark(rider, "crash", time);
    break;
  }

  if (rider.z >= course.length) rider.finishedAt = time;
}

/** How well a yeti rides, from 0 to 1, by its level. A level 1 yeti wanders; by level 15 it holds the line. */
export const skillOf = (level: number) => clamp(0.32 + level * 0.045, 0.32, 0.97);
/** How hard the hill pulls a rival of a given skill. Even the best is a shade slower than a player who rides well. */
export const powerOf = (skill: number) => 0.84 + skill * 0.12;

/**
 * How a rival rides. It aims at the clear way down a little ahead of itself, and strays from
 * it more the less skilled it is, which is what puts it into trees and past gates.
 */
export function rivalInput(rider: Rider, course: Course, skill: number, time: number, quirk: number): Input {
  const ahead = 8 + rider.speed * 0.55;
  const loose = (1 - skill) * (1 - skill);
  const stray = loose * 15 * Math.sin(time * 0.8 + quirk) + loose * 5 * Math.sin(time * 2.1 + quirk * 3);
  const aim = lineAt(course, rider.z + ahead) + stray;
  const steer = clamp((Math.atan2(aim - rider.x, ahead) - rider.heading) * 3.2, -1, 1);
  // A good rider hops a rock that is dead ahead.
  let hop = false;
  if (skill > 0.62) {
    for (let index = rider.nextObstacle; index < course.obstacles.length; index++) {
      const obstacle = course.obstacles[index];
      const away = obstacle.z - rider.z;
      if (away > rider.speed * 0.32 + 1) break;
      if (away > 0 && obstacle.kind === "rock" && Math.abs(obstacle.x - rider.x) < 1.1) hop = true;
    }
  }
  return { steer, tuck: skill > 0.55 && Math.abs(steer) < 0.22, brake: false, hop };
}

/** The course a yeti is raced on today: each has its own, and it changes with the day. */
export function courseSeed(house: number, now: number): number {
  return (house + 1) * 7919 + Math.floor(now / 86_400_000);
}
