/**
 * The race in progress. Like the player's movement (see state.ts) this lives outside React:
 * it changes every frame, the slope reads and writes it directly, and the screen over the top
 * looks at it a few times a second.
 */
import { makeCourse, newRider, type Course, type Rider } from "../game/race";

export type RacePhase = "countdown" | "racing" | "finished";

/** Someone else in the race, as far as the screen over the top needs to know. */
export type Entrant = {
  id: string;
  name: string;
  /** How far down the hill it is. */
  z: number;
  /** When it crossed the line, in seconds, or null if it has not. */
  finishedAt: number | null;
};

export const race: {
  phase: RacePhase;
  /** Counts down from -3 before the start, then up from zero. */
  clock: number;
  course: Course;
  me: Rider;
  /** The yeti the game rides against the player in a race of two. Unused in a race room. */
  rival: Rider;
  /** Everyone else in the race, kept up to date by the slope as it draws them. */
  field: Entrant[];
} = {
  phase: "countdown",
  clock: -3,
  course: makeCourse(1),
  me: newRider(-2.2),
  rival: newRider(2.2),
  field: [],
};

/** Line the riders up at the top of a course. `lane` is how far across the player starts. */
export function startRace(seed: number, rivalPower: number, lane = -2.2) {
  race.phase = "countdown";
  race.clock = -3.2;
  race.course = makeCourse(seed);
  race.me = newRider(lane);
  race.rival = newRider(2.2, rivalPower);
  race.field = [];
}

/** How far across the start each of `count` riders lines up, in the order they joined. */
export const laneOf = (index: number, count: number) => (index - (count - 1) / 2) * Math.min(2.6, 20 / Math.max(count, 1));
