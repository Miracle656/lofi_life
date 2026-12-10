/**
 * Quests, as the game shows them. The rules are the contract's (move/yeti_life/sources/quests.move):
 * this file mirrors its tables so the game can show what is set today and how far along each
 * one is. The chain checks again before it pays.
 */
import type { Journal, QuestLog, Yeti } from "../chain/types";
import type { PlaceId } from "../world/layout";
import { iceNeed } from "./rules";

export const DAY_MS = 86_400_000;
export const dayOf = (now: number) => Math.floor(now / DAY_MS);

export type QuestInfo = {
  name: string;
  /** How to do it, in a line. */
  how: string;
  /** How much there is to do. */
  target: number;
  /** Where to walk to start on it, if it starts at a place in town. */
  go?: PlaceId;
};

/** The seven daily quests, in the contract's order. Three are set each day. */
export const DAILY: QuestInfo[] = [
  { name: "Work 2 shifts", how: "Work at the Wharf, the Cafe, the Bazaar or the Lodge.", target: 2, go: "wharf" },
  { name: "Greet a yeti", how: "Click a yeti in town and say hello.", target: 1 },
  { name: "Call at a den", how: "Walk to a neighbour's front door and go in.", target: 1 },
  { name: "Run a race", how: "Click a yeti in town and race it down the hill.", target: 1 },
  { name: "Eat a snow cone", how: "Auntie Epoch sells them in the Ice Market.", target: 1, go: "market" },
  { name: "Give 5 SNOW to the Well", how: "The Well is in the middle of the square.", target: 5, go: "well" },
  { name: "Send a gift", how: "Send SNOW to a neighbour at Flurry Post. You need 3 shifts behind you first.", target: 1, go: "post" },
];
export const DAILY_XP = 15;
export const DAILY_SNOW = 10;
export const ALL_THREE_XP = 25;
export const STREAK_SNOW = 5;
export const STREAK_CAP = 7;

/** The three quests set on a day. */
export function todays(day: number): number[] {
  const first = day % DAILY.length;
  return [first, (first + 2) % DAILY.length, (first + 4) % DAILY.length];
}

export type Doings = { yeti: Yeti; journal: Journal; log: QuestLog; day: number };

/** Whether the yeti has begun today on chain. Until it has, nothing counts toward today's quests. */
export const begun = ({ log, day }: Doings) => log.day === day;

/** How much of a daily quest has been done since the day began. */
export function dailyProgress(quest: number, doings: Doings): number {
  if (!begun(doings)) return 0;
  const { yeti, journal, log, day } = doings;
  const dawn = log.atDawn;
  const made = [
    yeti.shifts - dawn.shifts,
    journal.greetings - dawn.greetings,
    journal.visits - dawn.visits,
    journal.races - dawn.races,
    yeti.lastSnackMs >= day * DAY_MS ? 1 : 0,
    yeti.wellDonated - dawn.well,
    yeti.giftsSent - dawn.gifts,
  ][quest];
  return Math.max(0, made ?? 0);
}

export const dailyPaid = (quest: number, doings: Doings) => begun(doings) && (doings.log.done & (1 << quest)) !== 0;

/** The streak as it stands: it lapses if a day has been missed. */
export function streakNow({ log, day }: Doings): number {
  return log.day === day || log.day === day - 1 ? log.streak : 0;
}

export type MissionInfo = QuestInfo & { xp: number; made: (doings: Doings) => number };

/** The missions, in the contract's order. Each is done once. */
export const MISSIONS: MissionInfo[] = [
  { name: "First day at work", how: "Work one shift anywhere in town.", target: 1, xp: 20, go: "wharf", made: (d) => d.yeti.shifts },
  {
    name: "Ready for the Thaw",
    how: "Hold as much ice as your den burns at a Thaw. Mysti sells it in the Ice Market.",
    target: 1,
    xp: 20,
    go: "market",
    made: (d) => (d.yeti.ice >= iceNeed(d.yeti.den, d.yeti.origin) ? 1 : 0),
  },
  { name: "Meet the neighbours", how: "Greet yetis in town three times.", target: 3, xp: 30, made: (d) => d.journal.greetings },
  { name: "House call", how: "Go into a neighbour's den.", target: 1, xp: 20, made: (d) => d.journal.visits },
  { name: "Down the hill", how: "Run a snowboard race.", target: 1, xp: 30, made: (d) => d.journal.races },
  { name: "First to the bottom", how: "Win a snowboard race.", target: 1, xp: 50, made: (d) => d.journal.wins },
  {
    name: "Moving up",
    how: "Upgrade your den to an Ice Cave, at the desk inside it.",
    target: 1,
    xp: 60,
    made: (d) => (d.yeti.den >= 2 ? 1 : 0),
  },
  { name: "Hat on", how: "Buy a hat from Bo Checker in the Ice Market.", target: 1, xp: 20, go: "market", made: (d) => (d.yeti.hat ? 1 : 0) },
  { name: "Good neighbour", how: "Give 50 SNOW to the Well in all.", target: 50, xp: 40, go: "well", made: (d) => d.yeti.wellDonated },
  { name: "Something for a friend", how: "Send a gift from Flurry Post.", target: 1, xp: 20, go: "post", made: (d) => d.yeti.giftsSent },
  { name: "Hard worker", how: "Work 20 shifts.", target: 20, xp: 60, go: "wharf", made: (d) => d.yeti.shifts },
  { name: "A week of days", how: "Play seven days in a row.", target: 7, xp: 100, made: (d) => streakNow(d) },
];

export const missionPaid = (mission: number, { log }: Doings) => Math.floor(log.missions / 2 ** mission) % 2 === 1;
