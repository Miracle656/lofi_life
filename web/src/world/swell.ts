/**
 * The sea in the bay: how high the water stands at a point and a moment, and the record of
 * the wave a yeti is riding.
 *
 * Swell comes in from the open sea in lines, one after another, and runs up the bay toward the
 * beach. It is low inshore and a good deal bigger out at the Break. A board rides the moving
 * water just as it rides snow: the front of a wave is a slope that goes along with it.
 *
 * Every browser works the sea out from the clock alone, so there is nothing to store.
 */
import type { Land } from "./land";

/** How far apart the lines of swell are, how fast they come in, and how wide each one is in front and behind. */
const APART = 36;
const SPEED = 9.5;
const FRONT = 5.2;
const BACK = 9.5;

/** How far out from the middle of the bay the Break is: where the boat puts a surfer down. */
export const BREAK_OUT = 52;

const smooth = (from: number, to: number, value: number) => {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/** The time the sea goes by, in seconds. The same for everything that draws or rides it. */
export const seaTime = () => performance.now() / 1000;

/** How high the water stands at a point, at a time. Only means anything where there is water. */
export function swell(land: Land, x: number, z: number, time: number): number {
  const { sea } = land;
  const depth = land.depth(x, z);
  if (depth <= 0) return sea.level;
  const dx = x - sea.x;
  const dz = z - sea.z;
  const out = dx * sea.ax + dz * sea.az;
  const across = dx * sea.az - dz * sea.ax;
  // Which line of swell is nearest, and how far in front of its crest (below nought) or behind it this point is.
  const lines = (out + SPEED * time) / APART;
  const line = Math.round(lines);
  const off = (lines - line) * APART;
  const bump = Math.exp(-((off / (off < 0 ? FRONT : BACK)) ** 2));
  // Bigger out at the Break; dying away in the shallows; and no line the same height all along.
  const size = (0.8 + 2 * smooth(5, 50, out)) * smooth(0.4, 3, depth) * (0.8 + 0.2 * Math.sin(across * 0.045 + line * 1.7));
  const chop = 0.07 * Math.sin(x * 0.6 + time * 1.4) * Math.cos(z * 0.5 + time * 1.1) * smooth(0.2, 1.5, depth);
  return sea.level + size * bump + chop;
}

/** The wave being ridden now, and the best there has been. Read by the game's status line. */
export const surf = {
  /** True while a yeti is on the water on its board. */
  afloat: false,
  /** True while a yeti is swimming. */
  swimming: false,
  /** When it was last tipped off its board, by the clock `performance.now()` reads. */
  wiped: 0,
  /** How many seconds the ride under way has lasted, and how far it has gone. Nought when there is none. */
  seconds: 0,
  metres: 0,
  /** The ride just finished, shown for a moment after it. */
  last: 0,
  best: Number(globalThis.localStorage?.getItem("yeti-life:best-wave") ?? 0) || 0,
};

/** Keep the record up to date. `riding` is true while the board is on the face of a wave and moving. */
export function trackSurf(afloat: boolean, riding: boolean, speed: number, delta: number) {
  surf.afloat = afloat;
  if (afloat && riding) {
    surf.seconds += delta;
    surf.metres += speed * delta;
    return;
  }
  if (surf.seconds > 1.5) {
    surf.last = surf.seconds;
    if (surf.seconds > surf.best) {
      surf.best = surf.seconds;
      globalThis.localStorage?.setItem("yeti-life:best-wave", surf.best.toFixed(1));
    }
  }
  surf.seconds = 0;
  surf.metres = 0;
}
