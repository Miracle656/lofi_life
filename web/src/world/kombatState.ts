/**
 * The bout in progress. Like the race (see raceState.ts) it lives outside React: it changes
 * every frame, the ring reads and writes it directly, and the screen over the top looks at it
 * a few times a second.
 */
import { newBout, type Bout } from "../game/kombat";

export const kombat: { bout: Bout; skill: number } = { bout: newBout(1), skill: 0.4 };

/** Stand two fighters up for a new bout. `skill` is how well the yeti the game fights for does. */
export function startBout(seed: number, skill: number) {
  kombat.bout = newBout(seed);
  kombat.skill = skill;
}
