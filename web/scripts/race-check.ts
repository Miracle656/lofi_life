/**
 * Runs whole snowboard races without a screen, to check that every course can be ridden and
 * that rivals of different levels finish in sensible times.
 *
 *   pnpm race-check
 *
 * It touches no network and no chain: the race is plain arithmetic (see src/game/race.ts).
 */
import {
  lineAt,
  makeCourse,
  newRider,
  powerOf,
  rivalInput,
  skillOf,
  stepRider,
  type Course,
  type Input,
  type Rider,
} from "../src/game/race";

function check(condition: boolean, message: string) {
  if (!condition) throw new Error(`CHECK FAILED: ${message}`);
  console.log(`  ok  ${message}`);
}

const STEP = 1 / 60;

/** Ride a course from top to bottom. Gives up after three minutes. */
function ride(course: Course, rider: Rider, input: (rider: Rider, time: number) => Input): Rider {
  for (let time = 0; time < 180 && rider.finishedAt === null; time += STEP) stepRider(rider, input(rider, time), course, time, STEP);
  return rider;
}

const noHands: Input = { steer: 0, tuck: false, brake: false, hop: false };
const seeds = [7919, 15838, 23757, 31676, 39595, 47514, 55433, 63352];

console.log("every course has a clear way down");
for (const seed of seeds) {
  const course = makeCourse(seed);
  const blocked = course.obstacles.filter((obstacle) => Math.abs(obstacle.x - lineAt(course, obstacle.z)) < obstacle.radius + 2.4);
  if (blocked.length > 0) throw new Error(`CHECK FAILED: course ${seed} has ${blocked.length} obstacle(s) on the clear way`);
}
const sample = makeCourse(seeds[0]);
check(true, `${seeds.length} courses checked; one has ${sample.obstacles.length} obstacles, ${sample.gates.length} gates and ${sample.ramps.length} kickers`);

console.log("rivals finish, and better ones finish sooner");
const times: Record<number, number> = {};
for (const level of [1, 3, 6, 10, 20]) {
  const skill = skillOf(level);
  let total = 0;
  let crashes = 0;
  let gates = 0;
  for (const seed of seeds) {
    const rider = ride(makeCourse(seed), newRider(2, powerOf(skill)), (who, time) => rivalInput(who, makeCourseOnce(seed), skill, time, seed % 7));
    if (rider.finishedAt === null) throw new Error(`CHECK FAILED: a level ${level} rival never finished course ${seed}`);
    total += rider.finishedAt;
    crashes += rider.crashes;
    gates += rider.gates;
  }
  times[level] = total / seeds.length;
  console.log(
    `  level ${String(level).padStart(2)}: ${times[level].toFixed(1)} s on average, ${(crashes / seeds.length).toFixed(1)} crashes and ${(gates / seeds.length).toFixed(1)} gates a run`,
  );
}
check(times[1] > times[10] + 2, "a level 10 rival is clearly quicker than a level 1");
check(times[20] > 38 && times[1] < 95, "runs last between about 40 seconds and a minute and a half");

console.log("a rider who does nothing still gets down");
const idle = ride(makeCourse(seeds[2]), newRider(-2), () => noHands);
check(idle.finishedAt !== null, `straight down with no steering takes ${idle.finishedAt?.toFixed(1)} s and ${idle.crashes} crashes`);

console.log("a player who rides the clear way and tucks beats a level 10 rival's raw pace");
const best = ride(makeCourse(seeds[1]), newRider(-2, 1), (who, time) => ({
  ...rivalInput(who, makeCourseOnce(seeds[1]), 0.97, time, 1),
  tuck: true,
}));
const rival = ride(makeCourse(seeds[1]), newRider(2, powerOf(skillOf(10))), (who, time) =>
  rivalInput(who, makeCourseOnce(seeds[1]), skillOf(10), time, 1),
);
check(
  best.finishedAt !== null && rival.finishedAt !== null && best.finishedAt < rival.finishedAt,
  `a clean, tucked run takes ${best.finishedAt?.toFixed(1)} s against the rival's ${rival.finishedAt?.toFixed(1)} s`,
);

console.log("\nALL CHECKS PASSED");

/** Courses are the same for the same seed, so they are made once and kept. */
function makeCourseOnce(seed: number): Course {
  const kept = (makeCourseOnce as unknown as { made?: Map<number, Course> }).made ?? new Map<number, Course>();
  (makeCourseOnce as unknown as { made?: Map<number, Course> }).made = kept;
  if (!kept.has(seed)) kept.set(seed, makeCourse(seed));
  return kept.get(seed)!;
}
