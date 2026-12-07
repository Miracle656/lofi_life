/**
 * What the yetis you meet in town have to say.
 *
 * Other players are not here live, so their yetis answer for them from what the chain knows:
 * where they live, how their den is doing, and what is going on in town. Nothing here is made
 * up about a player; every line is put together from their yeti's real record.
 */
import type { Resident, Town } from "../chain/types";
import { ADDONS, hasAddon } from "./furnishings";
import { formatDuration, levelOf, project, type Projection } from "./rules";
import { DENS, ORIGINS, yetiName } from "./tables";

const pick = <T>(list: readonly T[], seed: number): T => list[Math.abs(Math.floor(seed)) % list.length];
const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;
const listed = (names: string[]) =>
  names.length <= 1 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;

const GREETINGS = [
  "Oh, hello! Cold enough for you?",
  "Hey, neighbour. Mind the ice.",
  "Brr. Lovely evening for it.",
  "Hello there! The aurora is out again.",
  "Well met. Going anywhere nice?",
] as const;

/** The first thing a yeti says when you stop it in the street. */
export function greeting(them: Projection, seed: number): string {
  if (them.chill < 25) return "Phew. I have been working flat out and I am boiling. What is it?";
  return pick(GREETINGS, seed);
}

/** A yeti's answer to "how are you getting on?". */
export function aboutThemselves(resident: Resident, now: number): string {
  const them = project(resident, now);
  const lines = [
    `I am ${ORIGINS[them.origin].name}, level ${levelOf(them.xp)}. I live at number ${resident.house + 1} on the ring, in ${
      them.den === 0 ? "a snowbank" : `${/^[aeiou]/i.test(DENS[them.den].name) ? "an" : "a"} ${DENS[them.den].name}`
    }.`,
  ];
  if (them.den === 0 && them.evictions > 0) {
    lines.push("My den melted at a Thaw, so it is a hollow in the snow for now. I am saving up for ice.");
  } else if (them.streak > 0) {
    lines.push(`My den has stood through ${plural(them.streak, "Thaw")} in a row.`);
  }
  if (them.shifts > 0) lines.push(`I have worked ${plural(them.shifts, "shift")} so far.`);
  const built = ADDONS.filter((_, kind) => hasAddon(resident.home.addonsShown, kind)).map((addon) =>
    addon.name.toLowerCase(),
  );
  if (built.length > 0) {
    lines.push(`Outside I have built ${built.length > 3 ? "all sorts" : `my ${listed(built)}`}. Come and look.`);
  } else if (resident.home.placed.length > 0) {
    lines.push("I have been doing the place up inside. Come and see.");
  }
  return lines.join(" ");
}

export type TownTalk = {
  townName: string;
  town: Town | undefined;
  /** When the next Thaw reaches the player's own den. */
  nextThawMs: number;
  now: number;
  neighbours: Resident[];
};

/**
 * Something that is going on in town. Asking again gives the next thing, so `turn` counts how
 * many times the player has asked.
 */
export function townNews(turn: number, { townName, town, nextThawMs, now, neighbours }: TownTalk): string {
  const news: string[] = [
    `The Thaw is due in ${formatDuration(nextThawMs - now)}. Any den without enough ice melts down a size, so keep some in stock. The Ice Market sells it.`,
  ];
  if (town) {
    news.push(
      `The town has put ${town.wellRaised.toLocaleString("en-US")} of ${town.wellGoal.toLocaleString("en-US")} SNOW into the Well${
        town.wellsBuilt > 0 ? `, and finished ${plural(town.wellsBuilt, "well")} before this one` : ""
      }. What goes in is given away for good.`,
    );
  }
  if (neighbours.length > 0) {
    news.push(
      `There are ${neighbours.length} of us in ${townName} now. Every new yeti gets the next plot along the ring.`,
    );
    const steady = [...neighbours].sort((a, b) => b.bestStreak - a.bestStreak)[0];
    if (steady.bestStreak > 0) {
      news.push(
        `${yetiName(steady.nameAdj, steady.nameNoun)} once kept a den standing through ${plural(steady.bestStreak, "Thaw")} in a row. Nobody here has done better.`,
      );
    }
    const melted = neighbours.filter((other) => project(other, now).den === 0).length;
    if (melted > 0) {
      news.push(
        `${plural(melted, "den")} on the ring ${melted === 1 ? "is" : "are"} down to a snowbank. A few blocks of ice before the Thaw is all it takes to stop that.`,
      );
    }
    const builders = neighbours.filter((other) => other.home.addonsShown !== 0).length;
    if (builders > 0) {
      news.push(`${plural(builders, "yeti")} ${builders === 1 ? "has" : "have"} been building outside. Take a walk round the ring and see.`);
    }
  }
  news.push("The Validator Lodge pays the best steady wage, but only from level 5. The Move Academy is how you get there.");
  return news[turn % news.length];
}

const COMPASS = ["south", "south-east", "east", "north-east", "north", "north-west", "west", "south-west"] as const;

/** A place's name as it is said in the middle of a sentence: "the Ice Market", "the Well", "my den". */
export const spoken = (name: string) =>
  name.startsWith("The ") ? `the ${name.slice(4)}` : /^(my|your) /.test(name) ? name : `the ${name}`;

/** How to get somewhere from where you stand, in a sentence, as the yeti you asked would say it. */
export function directions(from: { x: number; z: number }, to: { x: number; z: number }, place: string): string {
  const theirs = spoken(place).replace(/^my /, "your ");
  const name = theirs.charAt(0).toUpperCase() + theirs.slice(1);
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const away = Math.hypot(dx, dz);
  if (away < 9) return `${name}? You are standing right by it.`;
  // East is +x and south is +z, so the bearing runs from south round through east.
  const bearing = (Math.round(Math.atan2(dx, dz) / (Math.PI / 4)) + 8) % 8;
  const metres = Math.max(10, Math.round(away / 5) * 5);
  return `${name} is about ${metres} metres to the ${COMPASS[bearing]} of here.`;
}
