/**
 * Where the yetis in town go, and what they do when they get there.
 *
 * A yeti whose player is away is not left standing in the square. It has a den to go back
 * to, neighbours to call on, roads to walk, a lake to sit by and hills to climb, and it picks
 * among them here. Like the small talk, this is only for show: it is worked out afresh in
 * each browser, nothing is sent anywhere, and no two players see the same yeti in the same
 * place. A yeti whose player is in the game goes where its player takes it instead.
 */
import type { Land } from "./land";
import { HOUSE_RADIUS, LAKE, type Plot, TOWN_CENTER, fromCentre, onPlot, roadRadius } from "./layout";
import type { Seat } from "./seats";

type Point = { x: number; z: number };

export type Errand = {
  /** What it is off to do, in a word. Only read by the checks. */
  what: "square" | "home" | "neighbour" | "road" | "bench" | "lake" | "sight" | "hills" | "summit";
  /** The way there, a point at a time. The last point is where it stops. */
  path: Point[];
  /** How many seconds it stays once it is there. */
  stay: number;
  /** What it does while it is there. */
  doing: "stand" | "sit" | "phone";
  /** What it turns to look at while it is there, if anything. */
  face?: Point;
  /** The place on a bench it is going to sit on, if it is one. Sat down without one, it sits in the snow. */
  seat?: Seat;
};

/** What a yeti needs to know about the town to choose somewhere to go. */
export type Whereabouts = {
  /** Where residents stand about in the middle of town: the doorways and the square. */
  hangouts: Point[];
  /** Its own plot, if it has one. */
  home?: Plot;
  /** The doorsteps of the other dens. */
  doors: Point[];
  /** The places on benches that nobody is sitting on. */
  seats: Seat[];
  land: Land;
};

/** How high a yeti sits when it sits down in the snow, as the height of a seat. */
export const SNOW_SEAT = 0.13;
/** Above this a yeti is up on the big hill, and the trail is the only sure way down. */
const UP_THE_HILL = 12;
/** One point in this many along the trail is walked to. The trail's own points are a couple of metres apart. */
const TRAIL_STEP = 4;

const far = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);

/** The trail from one of its points to another, thinned out, going either way. */
function alongTrail(trail: Point[], from: number, to: number): Point[] {
  const way: Point[] = [];
  const step = from < to ? TRAIL_STEP : -TRAIL_STEP;
  for (let at = from; step > 0 ? at < to : at > to; at += step) way.push(trail[at]);
  way.push(trail[to]);
  return way;
}

/**
 * Choose what a yeti does next, from where it is standing. `random` is the source of chance,
 * so that where everyone starts can be the same on every visit.
 */
export function nextErrand(from: Point, town: Whereabouts, random: () => number = Math.random): Errand {
  const { land, home, doors, hangouts, seats } = town;
  const between = (least: number, most: number) => least + random() * (most - least);
  const spread = (reach: number) => (random() - 0.5) * 2 * reach;
  const trail = land.trail;

  // Up on the big hill, the first thing is to come back down the way it went up.
  let down: Point[] = [];
  if (trail.length > 1 && land.height(from.x, from.z) > UP_THE_HILL) {
    let nearest = 0;
    for (let at = 1; at < trail.length; at++) if (far(trail[at], from) < far(trail[nearest], from)) nearest = at;
    if (far(trail[nearest], from) < 25) down = alongTrail(trail, nearest, 0);
  }
  const go = (errand: Errand): Errand => ({
    ...errand,
    path: [...down, ...errand.path],
  });

  const sights = land.sights.filter((sight) => sight.id !== "summit");
  const summit = land.sights.find((sight) => sight.id === "summit");
  /** Each thing to do, and how often it is chosen against the others. */
  const choices: [number, () => Errand][] = [
    [
      0.3,
      () => {
        const spot = hangouts[Math.floor(random() * hangouts.length)];
        return {
          what: "square",
          path: [{ x: spot.x + spread(2), z: spot.z + spread(2) }],
          stay: between(6, 16),
          doing: random() < 0.25 ? "phone" : "stand",
        };
      },
    ],
    [
      home ? 0.2 : 0,
      () => {
        // Out in front of its own den: on the step, or pottering in the yard.
        const sits = random() < 0.2;
        const at = onPlot(home!, spread(3), HOUSE_RADIUS + between(1.2, 3.2));
        return {
          what: "home",
          path: [at],
          stay: between(8, 20),
          doing: sits ? "sit" : random() < 0.3 ? "phone" : "stand",
          // Sat down it looks out at the road; on its feet it looks its den over.
          face: sits ? onPlot(home!, 0, HOUSE_RADIUS + 12) : { x: home!.x, z: home!.z },
        };
      },
    ],
    [
      doors.length > 0 ? 0.14 : 0,
      () => {
        const door = doors[Math.floor(random() * doors.length)];
        return {
          what: "neighbour",
          path: [{ x: door.x + spread(1), z: door.z + spread(1) }],
          stay: between(5, 12),
          doing: "stand",
        };
      },
    ],
    [
      0.14,
      () => {
        // A walk along one of the ring roads.
        const ring = Math.floor(random() * land.rings);
        return {
          what: "road",
          path: [fromCentre(random() * Math.PI * 2, roadRadius(ring) + spread(1))],
          stay: between(1, 4),
          doing: "stand",
        };
      },
    ],
    [
      seats.length > 0 ? 0.24 : 0,
      () => {
        // A sit on a bench: the nearer ones are likelier, but any will do.
        const few = [0, 0, 0].map(() => seats[Math.floor(random() * seats.length)]);
        const seat =
          random() < 0.5 ? few[0] : few.reduce((best, next) => (far(next, from) < far(best, from) ? next : best));
        return { what: "bench", path: [seat.stand], stay: between(14, 38), doing: "sit", seat };
      },
    ],
    [
      0.04,
      () => {
        // Sat on the shore, looking out over the ice.
        const round = random() * Math.PI * 2;
        const out = LAKE.radius + between(1.2, 2.4);
        return {
          what: "lake",
          path: [
            {
              x: LAKE.x + Math.sin(round) * out,
              z: LAKE.z + Math.cos(round) * out,
            },
          ],
          stay: between(14, 36),
          doing: "sit",
          face: LAKE,
        };
      },
    ],
    [
      sights.length > 0 ? 0.11 : 0,
      () => {
        // Out to one of the things there are to find in the hills.
        const sight = sights[Math.floor(random() * sights.length)];
        const round = sight.turn + spread(0.9);
        const out = Math.max(1.5, sight.pad - 1.5);
        const cosy = sight.id === "camp" || sight.id === "spring" || sight.id === "tarn";
        return {
          what: "sight",
          path: [
            {
              x: sight.x + Math.sin(round) * out,
              z: sight.z + Math.cos(round) * out,
            },
          ],
          stay: between(18, 45),
          doing: cosy && random() < 0.7 ? "sit" : "stand",
          face: sight,
        };
      },
    ],
    [
      0.08,
      () => {
        // A walk in the snow past the last dens, with a stop to look back at the town.
        let at = fromCentre(random() * Math.PI * 2, land.flat + between(8, 55));
        // Not into the sea.
        for (let tries = 0; tries < 8 && land.depth(at.x, at.z) > -1.5; tries++) {
          at = fromCentre(random() * Math.PI * 2, land.flat + between(8, 40));
        }
        return {
          what: "hills",
          path: [at],
          stay: between(6, 16),
          doing: random() < 0.3 ? "sit" : "stand",
          face: TOWN_CENTER,
        };
      },
    ],
    [
      summit && trail.length > 1 && down.length === 0 ? 0.03 : 0,
      () => ({
        what: "summit",
        path: [...alongTrail(trail, 0, trail.length - 1), { x: summit!.x + spread(2), z: summit!.z + spread(2) }],
        stay: between(20, 40),
        doing: "stand",
        face: TOWN_CENTER,
      }),
    ],
  ];

  const total = choices.reduce((sum, [weight]) => sum + weight, 0);
  let pick = random() * total;
  for (const [weight, make] of choices) {
    pick -= weight;
    if (weight > 0 && pick <= 0) return go(make());
  }
  return go(choices[0][1]());
}

/** What each yeti is about, for the development view of the town (/?streets) to list. */
export const about = new Map<string, string>();

/** How far it is along a path from a starting point. */
export function pathLength(from: Point, path: Point[]): number {
  let length = 0;
  let at = from;
  for (const point of path) {
    length += far(at, point);
    at = point;
  }
  return length;
}
