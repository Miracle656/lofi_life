/**
 * Fights whole bouts in the ice ring without a screen, the game playing both yetis, to check
 * that the rules hold together and that a better fighter does win more.
 *
 *   pnpm kombat-check
 */
import { RING, ROUNDS_TO_WIN, newBout, rivalInput, stepBout, winnerOf, type Bout } from "../src/game/kombat";
import { skillOf } from "../src/game/race";

function check(ok: boolean, what: string) {
  console.log(`  ${ok ? "ok" : "FAILED"}  ${what}`);
  if (!ok) process.exitCode = 1;
}

const STEP = 1 / 60;
/** Nothing should take longer than three full rounds and a replay, with their count-ins. */
const LONGEST = 300;

type Outcome = { winner: number; seconds: number; rounds: number; ends: Record<string, number>; sound: boolean };

function fight(seed: number, skills: [number, number]): Outcome {
  const bout: Bout = newBout(seed);
  const ends: Record<string, number> = {};
  let sound = true;
  let before: Bout["phase"] = bout.phase;
  while (bout.phase !== "done" && bout.time < LONGEST) {
    stepBout(bout, [rivalInput(bout, 0, skills[0], STEP), rivalInput(bout, 1, skills[1], STEP)], STEP);
    if (bout.phase === "over" && before === "fight" && bout.ended) ends[bout.ended.how] = (ends[bout.ended.how] ?? 0) + 1;
    before = bout.phase;
    for (const fighter of bout.fighters) {
      if (![fighter.x, fighter.z, fighter.health, fighter.facing].every(Number.isFinite)) sound = false;
      if (fighter.health < 0 || fighter.health > 100 || fighter.guard < 0 || fighter.chill > 100) sound = false;
    }
  }
  return { winner: bout.phase === "done" ? winnerOf(bout) : -1, seconds: bout.time, rounds: bout.wins[0] + bout.wins[1], ends, sound };
}

console.log("bouts between a yeti of level 3 and one of level 9");
const BOUTS = 60;
const uneven = Array.from({ length: BOUTS }, (_, seed) => fight(seed * 7919 + 3, [skillOf(3), skillOf(9)]));
check(uneven.every((bout) => bout.winner >= 0), "every bout is decided");
check(uneven.every((bout) => bout.sound), "nothing goes off the scale: positions are numbers, health and guard stay in range");
check(uneven.every((bout) => bout.rounds >= ROUNDS_TO_WIN && bout.rounds <= 3), "a bout is two or three rounds won");
const better = uneven.filter((bout) => bout.winner === 1).length;
check(better >= BOUTS * 0.65, `the better fighter wins most of them (${better} of ${BOUTS})`);
const close = Array.from({ length: BOUTS }, (_, seed) => fight(seed * 31337 + 5, [skillOf(5), skillOf(7)]));
const edged = close.filter((bout) => bout.winner === 1).length;
check(edged > BOUTS * 0.5 && edged < BOUTS, `a fighter two levels better wins more often than not, but not every time (${edged} of ${BOUTS})`);
const average = uneven.reduce((sum, bout) => sum + bout.seconds, 0) / BOUTS;
check(average > 20 && average < 150, `a bout takes a sensible time (${average.toFixed(0)} s on average)`);

console.log("bouts between two yetis of level 6");
const even = Array.from({ length: BOUTS }, (_, seed) => fight(seed * 104729 + 11, [skillOf(6), skillOf(6)]));
const first = even.filter((bout) => bout.winner === 0).length;
check(even.every((bout) => bout.winner >= 0), "every bout is decided");
check(first > BOUTS * 0.3 && first < BOUTS * 0.7, `neither corner is favoured (${first} of ${BOUTS} to the first)`);
const ends: Record<string, number> = {};
for (const bout of [...uneven, ...even]) for (const [how, count] of Object.entries(bout.ends)) ends[how] = (ends[how] ?? 0) + count;
console.log(`  rounds ended by: ${Object.entries(ends).map(([how, count]) => `${how} ${count}`).join(", ")}`);
check((ends.knockout ?? 0) > 0, "some rounds end in a knockout");
check((ends["ring out"] ?? 0) > 0, `and some with a yeti off the edge of the ice (${RING} m out)`);

console.log(process.exitCode ? "\nSOME CHECKS FAILED" : "\nALL CHECKS PASSED");
