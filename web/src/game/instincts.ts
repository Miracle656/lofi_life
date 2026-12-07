/**
 * A yeti's instincts: what it does on its own when nobody is at the controls.
 *
 * The player decides what it may do, by switching instincts on and off, and how much SNOW it
 * may spend while they are away. Each instinct is a plain rule that anyone can read here, so
 * what a yeti does on its own can always be explained, and it gives its reason every time.
 *
 * What it remembers changes what it does. A yeti that remembers its den melting keeps twice
 * the ice in. One that remembers a kindness goes and says hello to whoever did it, and returns
 * a visit it was paid. It does not go back to see what it remembers having seen.
 *
 * There is a great deal it will never do on its own, whatever is switched on: give SNOW away,
 * build on its den, buy clothes or boards, race, fight, trade, or touch the wallet.
 *
 * This file only decides. It makes no move. Whoever runs it (the game, in the browser) walks
 * the yeti to the place and makes the move with the play key, like any other move.
 */
import type { Projection } from "./rules";
import { iceNeed, jobChillCost, jobPayRange, levelOf, maxChill, snackReadyAt } from "./rules";
import { ICE_PRICE, JOBS, MAX_LEVEL, SNACK, TRAIN } from "./tables";

export type Instincts = {
  /** Whether it may act on its own at all. */
  on: boolean;
  /** Minutes without a key or a click before it takes over. */
  after: number;
  earn: boolean;
  thaw: boolean;
  cool: boolean;
  learn: boolean;
  friendly: boolean;
  wander: boolean;
  /** The most SNOW it may spend on its own before the player next takes the controls. */
  spend: number;
};

export type InstinctId = "earn" | "thaw" | "cool" | "learn" | "friendly" | "wander";

export const DEFAULT_INSTINCTS: Instincts = {
  on: false,
  after: 2,
  earn: true,
  thaw: true,
  cool: true,
  learn: false,
  friendly: true,
  wander: true,
  spend: 200,
};

/** The instincts a player can switch on, as the phone lists them, and as the yeti would put each one itself. */
export const INSTINCTS: { id: InstinctId; name: string; mine: string; does: string }[] = [
  {
    id: "earn",
    name: "Earn its keep",
    mine: "earn my keep",
    does: "Works a shift whenever it has the chill for one, at the best job its level allows.",
  },
  {
    id: "thaw",
    name: "Mind the Thaw",
    mine: "keep ice in for the Thaw",
    does: "Buys ice for the den before it runs short, out of what it is allowed to spend.",
  },
  {
    id: "cool",
    name: "Look after itself",
    mine: "look after myself",
    does: "Has its snow cone when it is running warm, and goes home to lie down.",
  },
  {
    id: "learn",
    name: "Keep learning",
    mine: "keep learning",
    does: "Studies at the Move Academy when it has SNOW to spare.",
  },
  {
    id: "friendly",
    name: "Be neighbourly",
    mine: "be neighbourly",
    does: "Says hello to yetis it meets, calls at a den, and opens gifts that are waiting.",
  },
  {
    id: "wander",
    name: "Go exploring",
    mine: "go exploring",
    does: "Heads out into the hills to find what it has not seen yet.",
  },
];

/** How long it waits before taking over, and how much it may spend: the choices on offer. */
export const WAITS = [1, 2, 5, 15] as const;
export const SPENDS = [0, 100, 200, 500, 1000] as const;

/** Read saved instincts, making good anything missing or out of range. */
export function instinctsFrom(saved: unknown): Instincts {
  const from = (saved ?? {}) as Partial<Record<keyof Instincts, unknown>>;
  const flag = (key: InstinctId | "on") => (typeof from[key] === "boolean" ? (from[key] as boolean) : DEFAULT_INSTINCTS[key]);
  const number = (key: "after" | "spend", allowed: readonly number[]) =>
    allowed.includes(Number(from[key])) ? Number(from[key]) : DEFAULT_INSTINCTS[key];
  return {
    on: flag("on"),
    after: number("after", WAITS),
    earn: flag("earn"),
    thaw: flag("thaw"),
    cool: flag("cool"),
    learn: flag("learn"),
    friendly: flag("friendly"),
    wander: flag("wander"),
    spend: number("spend", SPENDS),
  };
}

/** What a player has allowed, in one sentence, for the yeti to remember being told. */
export function instinctsInWords(instincts: Instincts): string {
  if (!instincts.on) return "I was told to wait for my player and do nothing on my own.";
  const allowed = INSTINCTS.filter((instinct) => instincts[instinct.id]).map((instinct) => instinct.mine);
  if (allowed.length === 0) return "I was told I may look after myself when my player is away, but nothing was switched on.";
  const list = allowed.length > 1 ? `${allowed.slice(0, -1).join(", ")} and ${allowed[allowed.length - 1]}` : allowed[0];
  return `I was told that when my player is away I may ${list}, and spend up to ${instincts.spend} SNOW.`;
}

/** What a yeti has to go on when it decides what to do next. */
export type Around = {
  now: number;
  /** The yeti as the chain has it, brought up to date. */
  yeti: Projection;
  /** SNOW it has spent on its own since the player last had the controls. */
  spent: number;
  giftsWaiting: number;
  /** The other yetis in town, with how far off each is, in metres. */
  others: { id: string; name: string; away: number }[];
  /** The yetis it has said hello to, and the dens it has called at, this time out. */
  greeted: ReadonlySet<string>;
  called: ReadonlySet<string>;
  /** The sights out in the hills it has not found yet. */
  unfound: { id: string; name: string }[];
  /** What it remembers, latest first, each in its own words. */
  memories: readonly string[];
  /** What it has done on its own this time out, latest last. */
  done: readonly Want["do"][];
};

/** What it means to do, and why, in its own words. */
export type Want =
  | { do: "ice"; blocks: number; why: string }
  | { do: "gifts"; why: string }
  | { do: "snack"; why: string }
  | { do: "work"; job: number; why: string }
  | { do: "study"; why: string }
  | { do: "greet"; who: string; why: string }
  | { do: "call"; who: string; why: string }
  | { do: "explore"; sight: string; why: string }
  | { do: "rest"; why: string };

/** The job that pays best on an ordinary day, among those it is up to and has the chill for. */
function bestJob(yeti: Projection, level: number): number | null {
  let best: number | null = null;
  let bestPay = 0;
  JOBS.forEach((job, index) => {
    if (level < job.level || yeti.chill < jobChillCost(index, yeti.origin)) return;
    const [low, high] = jobPayRange(index, level);
    const usual = (low + high) / 2;
    if (usual > bestPay) {
      bestPay = usual;
      best = index;
    }
  });
  return best;
}

/** True if any memory says both of these things: "Cozy Noodle" and "sent me a gift", say. */
const remembers = (memories: readonly string[], ...said: string[]) =>
  memories.some((memory) => said.every((words) => memory.includes(words)));

/**
 * What the yeti would do next, left to itself. The first of these that applies:
 *
 * 1. the den is short of ice for the Thaw, and it can pay for some: buy ice;
 * 2. a gift is waiting: go and open it;
 * 3. it is running warm: have its snow cone, or go home and lie down;
 * 4. it has the chill for a shift: work;
 * 5. it has SNOW to spare: study;
 * 6. there is a neighbour it has not greeted, or a visit to return: be neighbourly;
 * 7. there is somewhere in the hills it has not seen: go and look;
 * 8. otherwise, go home and rest.
 *
 * It does not do the same thing three times running if there is anything else to do.
 */
export function decide(may: Instincts, around: Around): Want {
  const { yeti, memories } = around;
  const level = levelOf(yeti.xp);
  const cap = maxChill(yeti.den);
  /** What it may still spend. */
  const left = Math.max(0, may.spend - around.spent);
  const can = (cost: number) => yeti.snow >= cost && left >= cost;

  // A yeti that remembers its den melting keeps two Thaws' worth of ice in, not one.
  const careful = remembers(memories, "melted");
  const need = iceNeed(yeti.den, yeti.origin);
  const wanted = yeti.den > 0 ? need * (careful ? 2 : 1) : 0;
  const shortOfIce = may.thaw && yeti.ice < wanted;

  const urgent: Want[] = [];
  const ordinary: Want[] = [];

  if (shortOfIce) {
    const blocks = Math.min(wanted - yeti.ice, Math.floor(Math.min(yeti.snow, left) / ICE_PRICE));
    if (blocks > 0) {
      urgent.push({
        do: "ice",
        blocks,
        why: careful
          ? `I remember my den melting. I am getting ${blocks} more ${blocks === 1 ? "block" : "blocks"} of ice in before the Thaw.`
          : `My den is short of ice for the Thaw. I am going to buy ${blocks} ${blocks === 1 ? "block" : "blocks"}.`,
      });
    }
  }
  if (may.friendly && around.giftsWaiting > 0) {
    urgent.push({ do: "gifts", why: "Somebody has sent me a gift. I am going to the post to open it." });
  }
  if (may.cool && yeti.chill < cap * 0.25) {
    if (around.now >= snackReadyAt(yeti) && can(SNACK.cost)) {
      urgent.push({ do: "snack", why: "I am running warm. A snow cone at the cafe will sort that out." });
    } else {
      urgent.push({ do: "rest", why: "I am running warm. I am going home to lie down until I have cooled off." });
    }
  }
  if (urgent.length > 0) return urgent[0];

  if (may.earn) {
    const job = bestJob(yeti, level);
    if (job !== null) {
      ordinary.push({
        do: "work",
        job,
        why: shortOfIce
          ? `I need SNOW for ice before the Thaw. I am off to work at the ${JOBS[job].name}.`
          : `I have the chill for a shift. I am off to work at the ${JOBS[job].name}.`,
      });
    }
  }
  // Studying comes out of what is spare: never out of what the den's ice will cost.
  const spare = yeti.snow - (shortOfIce ? (wanted - yeti.ice) * ICE_PRICE : 0);
  if (may.learn && level < MAX_LEVEL && yeti.chill >= TRAIN.chill && spare >= TRAIN.cost && left >= TRAIN.cost) {
    ordinary.push({ do: "study", why: "I have SNOW to spare. I am going to the Move Academy to study." });
  }
  if (may.friendly) {
    // Somebody near who has not been greeted yet: whoever it remembers a kindness from, first.
    const near = around.others.filter((other) => other.away < 90 && !around.greeted.has(other.id));
    const kind = near.find(
      (other) =>
        remembers(memories, other.name, "sent me a gift") ||
        remembers(memories, other.name, "came to visit") ||
        remembers(memories, other.name, "say hello to me"),
    );
    const someone = kind ?? [...near].sort((a, b) => a.away - b.away)[0];
    if (someone) {
      ordinary.push({
        do: "greet",
        who: someone.id,
        why: kind
          ? `I remember ${someone.name} being kind to me. I am going over to say hello.`
          : remembers(memories, someone.name)
            ? `There is ${someone.name}. I am going over to say hello again.`
            : `I do not think I have met ${someone.name}. I am going over to say hello.`,
      });
    }
    // One call at a den each time out: to return a visit, if it remembers being paid one.
    if (around.called.size === 0) {
      const owed = around.others.find(
        (other) => remembers(memories, other.name, "came to visit my den") && !remembers(memories, "I visited", other.name),
      );
      const host = owed ?? around.others.find((other) => !remembers(memories, "I visited", other.name));
      if (host) {
        ordinary.push({
          do: "call",
          who: host.id,
          why: owed
            ? `${host.name} came to see me, and I never went back. I am going to call at their den.`
            : `I have never called on ${host.name}. I am going round to their den.`,
        });
      }
    }
  }
  if (may.wander && around.unfound.length > 0) {
    const sight = around.unfound[0];
    ordinary.push({
      do: "explore",
      sight: sight.id,
      why: "There is country out in the hills I have never seen. I am going to have a look.",
    });
  }

  // Not the same thing a third time running, while there is something else to do.
  const [last, before] = [around.done[around.done.length - 1], around.done[around.done.length - 2]];
  const fresh = ordinary.find((want) => !(want.do === last && want.do === before));
  const next = fresh ?? ordinary[0];
  if (next) return next;
  return {
    do: "rest",
    why: may.earn
      ? "I have not the chill for another shift, and nothing else needs doing. I am going home to rest."
      : "Nothing needs doing. I am going home to put my feet up.",
  };
}
