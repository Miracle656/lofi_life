/**
 * The rules of a bout in the ice ring: two yetis, the best of three rounds, on a round slab
 * of ice with nothing round its edge.
 *
 * Like the race, the rules are kept apart from how they are drawn, so whole bouts can be
 * fought without a screen (`pnpm kombat-check`) and so the yeti the game fights for is held
 * to exactly the rules the player is.
 *
 * A fighter always turns to face the other, and can walk any way it likes, which is what
 * makes the ring matter: a blow is only blocked from the front, a flip to one side opens the
 * other's flank, and anyone knocked past the edge has lost the round.
 *
 * Blows chain. A jab that connects can be followed at once by a cross, and that by an
 * uppercut, which lifts the other yeti off the ice, where it can be hit again before it comes
 * down. A kick can be followed by a spinning kick that floors it. A flip can be turned into a
 * flying kick. Landing and taking blows fills a fighter's chill: some of it throws a snowball,
 * and all of it buys the Avalanche, a leap that comes down on the other's head.
 *
 * Everything that happens worth a noise or a flash is put in `bout.events`, for whatever is
 * drawing the bout to make something of.
 */

/** How far from the middle the ice reaches. */
export const RING = 12.5;
export const ROUND_SECONDS = 60;
export const ROUNDS_TO_WIN = 2;
/** What a snowball costs, out of a chill of 100. The Avalanche takes all of it. */
export const SNOWBALL_CHILL = 40;

export type Move =
  | "intro"
  | "idle"
  | "jab"
  | "cross"
  | "upper"
  | "kick"
  | "spin"
  | "fly"
  | "throw"
  | "slam"
  | "block"
  | "dodge"
  | "hit"
  | "crush"
  | "air"
  | "floor"
  | "rise"
  | "down"
  | "win";

export type Fighter = {
  x: number;
  z: number;
  /** How high off the ice it is, and how fast it is rising. */
  y: number;
  lift: number;
  /** Which way it faces, as a turn about the vertical: 0 faces +z. */
  facing: number;
  /** How fast a blow has sent it sliding. It dies away over half a second or so. */
  slideX: number;
  slideZ: number;
  health: number;
  /** Fills as blows land and are taken. */
  chill: number;
  /** How much guard it has left. Blocking wears it down; resting brings it back. */
  guard: number;
  move: Move;
  /** Seconds into the move it is making. */
  since: number;
  /** True once the blow it is throwing has landed or missed, so it lands only once. */
  struck: boolean;
  /** True if that blow touched the other yeti, which is what lets the next follow straight on. */
  connected: boolean;
  /** What it was last asked to throw and has not thrown yet, so a press a moment early still counts. */
  wish: "" | "punch" | "kick";
  wishAge: number;
  /** How long it is stunned for, when it has been hit. */
  stun: number;
  /** How many blows it has taken in a row, and how many of them in the air. */
  taken: number;
  juggled: number;
  /** Which way its head snaps when it is hit: it alternates. */
  reel: number;
  /** Seconds until it can flip again, and which way it is flipping. */
  dodgeWait: number;
  dodgeX: number;
  dodgeZ: number;
  /** Where an Avalanche leaps from and comes down. */
  fromX: number;
  fromZ: number;
  aimX: number;
  aimZ: number;
  /** How fast it is walking, for its legs. */
  speed: number;
  /** True once it has gone over the edge, and once it has been knocked out. */
  out: boolean;
  beaten: boolean;
};

export type Snowball = { x: number; z: number; vx: number; vz: number; from: number; live: boolean };

/** What a fighter is asked to do this instant. `x` and `z` say which way to walk. */
export type Input = {
  x: number;
  z: number;
  punch: boolean;
  kick: boolean;
  block: boolean;
  dodge: boolean;
  throw: boolean;
  slam: boolean;
};

export const noInput = (): Input => ({ x: 0, z: 0, punch: false, kick: false, block: false, dodge: false, throw: false, slam: false });

/** Something that has just happened, for whatever is drawing the bout to show and sound. */
export type Happening = {
  kind: "swing" | "hit" | "block" | "break" | "land" | "knockout" | "throw" | "splat" | "leap" | "slam" | "splash" | "bell";
  x: number;
  y: number;
  z: number;
  /** How hard, from 0 to 1. */
  power: number;
  /** Which fighter did it, or had it done to them. */
  by: number;
};

/** What the yeti the game fights for is in the middle of doing, between one decision and the next. */
type Mind = { wait: number; input: Input; side: number };

export type Bout = {
  fighters: [Fighter, Fighter];
  balls: Snowball[];
  /** 1, 2 or 3. */
  round: number;
  wins: [number, number];
  /** Squaring up, fighting, a round just decided, or the whole bout decided. */
  phase: "ready" | "fight" | "over" | "done";
  /** Seconds into this phase. */
  phaseTime: number;
  /** Seconds left in the round. */
  clock: number;
  /** How the last round ended: who took it (-1 if nobody did), how, and whether untouched. */
  ended: { winner: number; how: "knockout" | "ring out" | "time" | "draw"; perfect: boolean } | null;
  /** The last blow to land, for the number that pops up. */
  blow: { on: number; damage: number; blocked: boolean; at: number } | null;
  /** How many blows in a row each fighter has landed, and when the last of them was. */
  combo: [number, number];
  comboAt: [number, number];
  events: Happening[];
  time: number;
  minds: [Mind, Mind];
  /** A repeatable source of chance, seeded by the chain, for the yeti the game fights for. */
  random: () => number;
};

// How fast things happen, in seconds and metres.
const WALK = 6.2;
const BODY = 0.68;
const GRAVITY = 22;
const READY = 2.1;
const OVER = 3.4;

type Blow = {
  /** When it lands, for how long after that it can still land, and when the fighter can move again. */
  lands: number;
  window: number;
  ends: number;
  /** When the next blow of a chain can begin, if this one connected. */
  chain?: number;
  reach: number;
  damage: number;
  shove: number;
  stun: number;
  /** How fast it throws the other yeti up into the air, if it does. */
  launch?: number;
  /** How much chill it earns, how much guard it costs to block, and how heavy it is from 0 to 1. */
  chill: number;
  guard: number;
  power: number;
};

const BLOWS: Record<"jab" | "cross" | "upper" | "kick" | "spin" | "fly", Blow> = {
  jab: { lands: 0.09, window: 0.05, ends: 0.3, chain: 0.15, reach: 2.5, damage: 4, shove: 1.8, stun: 0.3, chill: 7, guard: 8, power: 0.3 },
  cross: { lands: 0.11, window: 0.05, ends: 0.36, chain: 0.19, reach: 2.65, damage: 5, shove: 2.6, stun: 0.34, chill: 8, guard: 10, power: 0.42 },
  upper: { lands: 0.16, window: 0.06, ends: 0.54, chain: 0.27, reach: 2.55, damage: 8, shove: 1.2, stun: 0.4, launch: 8.2, chill: 12, guard: 18, power: 0.8 },
  kick: { lands: 0.2, window: 0.06, ends: 0.54, chain: 0.3, reach: 3.05, damage: 8, shove: 4.8, stun: 0.38, chill: 10, guard: 14, power: 0.55 },
  spin: { lands: 0.3, window: 0.1, ends: 0.8, reach: 3.25, damage: 13, shove: 7.5, stun: 0.5, launch: 4.4, chill: 16, guard: 28, power: 0.9 },
  fly: { lands: 0.12, window: 0.3, ends: 0.72, reach: 2.6, damage: 11, shove: 6.5, stun: 0.5, launch: 4.2, chill: 14, guard: 22, power: 0.85 },
};
type BlowName = keyof typeof BLOWS;
const isBlow = (move: Move): move is BlowName => move in BLOWS;

/** What can follow what: after this blow has connected, a punch or a kick becomes that. */
const NEXT: Partial<Record<Move, { punch?: BlowName; kick?: BlowName }>> = {
  jab: { punch: "cross", kick: "kick" },
  cross: { punch: "upper", kick: "kick" },
  upper: { punch: "jab", kick: "spin" },
  kick: { kick: "spin" },
};

const THROW = { lets: 0.24, ends: 0.5, speed: 20, damage: 9, shove: 4.5, stun: 0.42, guard: 18, power: 0.5 };
/** The Avalanche: up, a moment at the top, down, and what it does to anyone under it. */
const SLAM = { up: 0.4, lands: 0.74, ends: 1.32, high: 4.8, far: 9, wide: 4.6, damage: 24, shove: 6, launch: 8.4, guard: 62, safeFrom: 0.1 };
const DODGE = { ends: 0.38, speed: 12.5, wait: 0.65, safeFrom: 0.03, safeTo: 0.3 };
const FLOORED = 0.75;
const RISING = 0.4;
/** A blow is blocked only if it comes from within this angle of where the blocker is facing. */
const FRONT = 1.2;
/** A yeti in the air can be hit this many times before it is let fall. */
const MOST_JUGGLES = 3;

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
/** The smallest turn from one heading to another. */
const turnTo = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));
const smooth = (value: number) => {
  const t = clamp(value, 0, 1);
  return t * t * (3 - 2 * t);
};

function mulberry(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

function newFighter(x: number, facing: number, chill: number): Fighter {
  return {
    x,
    z: 0,
    y: 0,
    lift: 0,
    facing,
    slideX: 0,
    slideZ: 0,
    health: 100,
    chill,
    guard: 100,
    move: "intro",
    since: 0,
    struck: false,
    connected: false,
    wish: "",
    wishAge: 0,
    stun: 0,
    taken: 0,
    juggled: 0,
    reel: 1,
    dodgeWait: 0,
    dodgeX: 0,
    dodgeZ: 0,
    fromX: 0,
    fromZ: 0,
    aimX: 0,
    aimZ: 0,
    speed: 0,
    out: false,
    beaten: false,
  };
}

/** Stand the two fighters up facing each other for a round. Chill is kept from round to round. */
function faceOff(bout: Bout) {
  // The first time there is nobody to carry chill over from.
  const [left, right]: (Fighter | undefined)[] = bout.fighters ?? [];
  bout.fighters = [newFighter(-3.4, Math.PI / 2, left?.chill ?? 25), newFighter(3.4, -Math.PI / 2, right?.chill ?? 25)];
  bout.balls = [];
  bout.combo = [0, 0];
  bout.clock = ROUND_SECONDS;
  bout.phase = "ready";
  bout.phaseTime = 0;
}

export function newBout(seed: number): Bout {
  const random = mulberry(seed);
  const bout = {
    balls: [],
    round: 1,
    wins: [0, 0],
    ended: null,
    blow: null,
    combo: [0, 0],
    comboAt: [0, 0],
    events: [],
    time: 0,
    minds: [
      { wait: 0, input: noInput(), side: 1 },
      { wait: 0, input: noInput(), side: random() < 0.5 ? 1 : -1 },
    ],
    random,
  } as unknown as Bout;
  faceOff(bout);
  return bout;
}

function tell(bout: Bout, kind: Happening["kind"], at: { x: number; y?: number; z: number }, power: number, by: number) {
  // Nothing may be listening, as when a bout is fought without a screen, so the list is kept short.
  if (bout.events.length > 40) bout.events.shift();
  bout.events.push({ kind, x: at.x, y: (at.y ?? 0) + 1.9, z: at.z, power, by });
}

/** Set a fighter doing something new. */
function begin(fighter: Fighter, move: Move) {
  fighter.move = move;
  fighter.since = 0;
  fighter.struck = false;
  fighter.connected = false;
}

/** How high an Avalanche is, `since` seconds into it. */
function leapHeight(since: number): number {
  if (since < SLAM.up) return SLAM.high * Math.sin((since / SLAM.up) * (Math.PI / 2));
  if (since < SLAM.lands) return SLAM.high * (1 - smooth((since - SLAM.up - 0.16) / (SLAM.lands - SLAM.up - 0.16)));
  return 0;
}

/** One fighter's turn: what it was doing carries on, and if it is free it does as it is asked. */
function act(bout: Bout, index: number, input: Input, dt: number) {
  const fighter = bout.fighters[index];
  const foe = bout.fighters[1 - index];
  fighter.since += dt;
  fighter.dodgeWait -= dt;
  fighter.speed = 0;
  // A press is remembered for a moment, so that the next blow of a chain can be asked for early.
  if (input.punch) [fighter.wish, fighter.wishAge] = ["punch", 0];
  else if (input.kick) [fighter.wish, fighter.wishAge] = ["kick", 0];
  else if ((fighter.wishAge += dt) > 0.3) fighter.wish = "";
  // Sliding from a blow, slower and slower. In the air there is much less to slow it.
  fighter.x += fighter.slideX * dt;
  fighter.z += fighter.slideZ * dt;
  const grip = Math.exp(-dt * (fighter.y <= 0 ? 5.5 : 1.8));
  fighter.slideX *= grip;
  fighter.slideZ *= grip;

  const toFoe = Math.atan2(foe.x - fighter.x, foe.z - fighter.z);
  /** Turn to face the other, as fast as a yeti can. */
  const face = () => {
    fighter.facing += clamp(turnTo(fighter.facing, toFoe), -dt * 10, dt * 10);
  };
  /** Throw a blow, facing the other squarely as it starts. */
  const strike = (move: BlowName) => {
    begin(fighter, move);
    fighter.wish = "";
    fighter.facing += clamp(turnTo(fighter.facing, toFoe), -0.9, 0.9);
    tell(bout, "swing", fighter, BLOWS[move].power, index);
  };

  switch (fighter.move) {
    case "intro":
    case "down":
    case "win":
      return;
    case "hit":
    case "crush":
      if (fighter.since >= fighter.stun) {
        // Its head has cleared: the run of blows against it is over.
        fighter.taken = 0;
        bout.combo[1 - index] = 0;
        begin(fighter, "idle");
      }
      return;
    case "air":
      fighter.lift -= GRAVITY * dt;
      fighter.y += fighter.lift * dt;
      if (fighter.y <= 0 && fighter.lift < 0) {
        tell(bout, "land", fighter, clamp(-fighter.lift / 10, 0.3, 1), index);
        fighter.y = 0;
        fighter.lift = 0;
        fighter.slideX *= 0.45;
        fighter.slideZ *= 0.45;
        begin(fighter, fighter.beaten ? "down" : "floor");
      }
      return;
    case "floor":
      if (fighter.since >= FLOORED) begin(fighter, "rise");
      return;
    case "rise":
      if (fighter.since >= RISING) {
        fighter.taken = 0;
        fighter.juggled = 0;
        bout.combo[1 - index] = 0;
        begin(fighter, "idle");
      }
      return;
    case "jab":
    case "cross":
    case "upper":
    case "kick":
    case "spin":
    case "fly": {
      const blow = BLOWS[fighter.move];
      // A punch steps in as it is thrown, and a flying kick flies.
      const step = fighter.move === "fly" ? (fighter.since < 0.42 ? 12 : 0) : fighter.since < blow.lands ? 2.6 : 0;
      fighter.x += Math.sin(fighter.facing) * step * dt;
      fighter.z += Math.cos(fighter.facing) * step * dt;
      // Once it has connected, the next blow asked for follows without waiting for this one to end.
      const next = fighter.wish ? NEXT[fighter.move]?.[fighter.wish] : undefined;
      if (next && fighter.connected && blow.chain !== undefined && fighter.since >= blow.chain) strike(next);
      else if (fighter.since >= blow.ends) begin(fighter, "idle");
      return;
    }
    case "throw":
      if (fighter.since >= THROW.ends) begin(fighter, "idle");
      return;
    case "slam": {
      // Up and over to where the other was standing, and down.
      const across = smooth((fighter.since - 0.08) / (SLAM.lands - 0.14));
      fighter.x = fighter.fromX + (fighter.aimX - fighter.fromX) * across;
      fighter.z = fighter.fromZ + (fighter.aimZ - fighter.fromZ) * across;
      fighter.y = leapHeight(fighter.since);
      if (fighter.since >= SLAM.ends) begin(fighter, "idle");
      return;
    }
    case "dodge": {
      const ease = 1 - fighter.since / DODGE.ends;
      fighter.x += fighter.dodgeX * DODGE.speed * ease * dt;
      fighter.z += fighter.dodgeZ * DODGE.speed * ease * dt;
      face();
      // Out of a flip, a kick becomes a flying kick.
      if (fighter.wish === "kick" && fighter.since > 0.1) strike("fly");
      else if (fighter.since >= DODGE.ends) begin(fighter, "idle");
      return;
    }
    case "block":
      face();
      fighter.guard -= 14 * dt;
      if (fighter.guard <= 0) {
        // Its guard is worn through: it reels, wide open.
        fighter.guard = 0;
        fighter.stun = 0.9;
        begin(fighter, "crush");
        tell(bout, "break", fighter, 0.8, index);
      } else if (!input.block) begin(fighter, "idle");
      return;
  }

  // Free to act.
  face();
  fighter.guard = Math.min(100, fighter.guard + 16 * dt);
  fighter.chill = Math.min(100, fighter.chill + 2 * dt);
  const walking = Math.hypot(input.x, input.z);
  if (input.dodge && fighter.dodgeWait <= 0) {
    // Flip the way it is walking, or straight back if it is standing still.
    fighter.dodgeX = walking > 0.1 ? input.x / walking : -Math.sin(fighter.facing);
    fighter.dodgeZ = walking > 0.1 ? input.z / walking : -Math.cos(fighter.facing);
    fighter.dodgeWait = DODGE.wait;
    fighter.wish = "";
    begin(fighter, "dodge");
    tell(bout, "swing", fighter, 0.2, index);
  } else if (input.slam && fighter.chill >= 100) {
    fighter.chill = 0;
    fighter.fromX = fighter.x;
    fighter.fromZ = fighter.z;
    // It comes down where the other is standing now, if that is in reach and on the ice.
    const far = Math.hypot(foe.x - fighter.x, foe.z - fighter.z) || 1;
    const reach = Math.min(far, SLAM.far) / far;
    const aimX = fighter.x + (foe.x - fighter.x) * reach;
    const aimZ = fighter.z + (foe.z - fighter.z) * reach;
    const edge = Math.hypot(aimX, aimZ);
    const keep = edge > RING - 1 ? (RING - 1) / edge : 1;
    fighter.aimX = aimX * keep;
    fighter.aimZ = aimZ * keep;
    begin(fighter, "slam");
    tell(bout, "leap", fighter, 1, index);
  } else if (input.throw && fighter.chill >= SNOWBALL_CHILL) {
    fighter.chill -= SNOWBALL_CHILL;
    begin(fighter, "throw");
  } else if (fighter.wish === "kick") strike("kick");
  else if (fighter.wish === "punch") strike("jab");
  else if (input.block && fighter.guard > 12) begin(fighter, "block");
  else if (walking > 0.1) {
    // Backing away from the other is slower than closing in.
    const away = (input.x * Math.sin(toFoe) + input.z * Math.cos(toFoe)) / walking < -0.3;
    fighter.speed = WALK * (away ? 0.76 : 1);
    fighter.x += (input.x / walking) * fighter.speed * dt;
    fighter.z += (input.z / walking) * fighter.speed * dt;
  }
}

/** Whether `fighter` is covering itself against something coming from where `from` stands. */
function guards(fighter: Fighter, from: { x: number; z: number }): boolean {
  if (fighter.move !== "block") return false;
  return Math.abs(turnTo(fighter.facing, Math.atan2(from.x - fighter.x, from.z - fighter.z))) < FRONT;
}

/** Whether nothing can touch a fighter just now: mid-flip, on the floor, getting up, or already beaten. */
function untouchable(fighter: Fighter): boolean {
  if (fighter.beaten || fighter.move === "floor" || fighter.move === "rise" || fighter.move === "intro") return true;
  if (fighter.move === "dodge") return fighter.since > DODGE.safeFrom && fighter.since < DODGE.safeTo;
  if (fighter.move === "slam") return fighter.since > SLAM.safeFrom && fighter.since < SLAM.lands;
  return fighter.move === "air" && fighter.juggled >= MOST_JUGGLES;
}

/** Give a round to `winner` (or to nobody, on a draw) and stop the fighting. */
function decide(bout: Bout, winner: number, how: NonNullable<Bout["ended"]>["how"]) {
  bout.ended = { winner, how, perfect: winner >= 0 && bout.fighters[winner].health >= 100 };
  bout.phase = "over";
  bout.phaseTime = 0;
  if (winner < 0) return;
  bout.wins[winner] += 1;
  const loser = bout.fighters[1 - winner];
  loser.beaten = true;
  // On time the loser is still on its feet, and hangs its head.
  if (how === "time") {
    loser.stun = 99;
    begin(loser, "crush");
  }
  const victor = bout.fighters[winner];
  if (victor.y <= 0) begin(victor, "win");
}

/**
 * A blow, a snowball or an Avalanche lands on a fighter, or is blocked by it. Says whether it
 * was blocked.
 */
function land(
  bout: Bout,
  on: number,
  from: { x: number; z: number },
  blow: { damage: number; shove: number; stun: number; guard: number; power: number; launch?: number },
): boolean {
  const target = bout.fighters[on];
  const blocked = guards(target, from);
  const far = Math.hypot(target.x - from.x, target.z - from.z) || 1;
  const awayX = (target.x - from.x) / far;
  const awayZ = (target.z - from.z) / far;
  if (blocked) {
    const chip = Math.max(1, Math.round(blow.damage * 0.15));
    target.health = Math.max(1, target.health - chip);
    target.guard = Math.max(0, target.guard - blow.guard);
    target.slideX += awayX * blow.shove * 0.4;
    target.slideZ += awayZ * blow.shove * 0.4;
    bout.blow = { on, damage: chip, blocked: true, at: bout.time };
    bout.combo[1 - on] = 0;
    tell(bout, "block", target, blow.power, on);
    return true;
  }
  // The longer a run of blows goes on, the less each one takes.
  const scale = Math.max(0.45, 1 - 0.1 * Math.max(0, target.taken - 2));
  const damage = Math.max(1, Math.round(blow.damage * scale));
  target.health = Math.max(0, target.health - damage);
  target.taken += 1;
  target.reel = -target.reel;
  target.chill = Math.min(100, target.chill + 5);
  bout.blow = { on, damage, blocked: false, at: bout.time };
  bout.combo[1 - on] += 1;
  bout.comboAt[1 - on] = bout.time;
  const flying = target.y > 0 || target.move === "air";
  if (target.health <= 0) {
    // The last blow of the round sends it right off its feet.
    target.beaten = true;
    target.lift = 8.6;
    target.y = Math.max(target.y, 0.05);
    target.slideX = awayX * clamp(blow.shove * 1.2, 6, 8.5);
    target.slideZ = awayZ * clamp(blow.shove * 1.2, 6, 8.5);
    begin(target, "air");
    tell(bout, "knockout", target, 1, on);
    return false;
  }
  target.slideX += awayX * blow.shove * (flying ? 0.5 : 1);
  target.slideZ += awayZ * blow.shove * (flying ? 0.5 : 1);
  if (flying || blow.launch) {
    // Up it goes, or up again, a little less each time.
    if (flying) target.juggled += 1;
    target.lift = flying ? Math.max(3.2, 5.6 - target.juggled) : (blow.launch ?? 4);
    target.y = Math.max(target.y, 0.05);
    begin(target, "air");
  } else {
    target.stun = blow.stun;
    begin(target, "hit");
  }
  tell(bout, "hit", target, blow.power, on);
  return false;
}

/** Move a bout on by `dt` seconds. `inputs` are what each fighter is asked to do. */
export function stepBout(bout: Bout, inputs: [Input, Input], dt: number) {
  bout.time += dt;
  bout.phaseTime += dt;
  const [a, b] = bout.fighters;
  if (bout.phase !== "fight") {
    // Nobody is fighting, but a yeti that is flying goes on flying.
    bout.fighters.forEach((fighter, index) => {
      fighter.since += dt;
      fighter.speed = 0;
      fighter.x += fighter.slideX * dt;
      fighter.z += fighter.slideZ * dt;
      if (fighter.move === "air") {
        fighter.lift -= GRAVITY * dt;
        fighter.y += fighter.lift * dt;
        if (fighter.y <= 0 && fighter.lift < 0) {
          tell(bout, "land", fighter, 0.9, index);
          fighter.y = 0;
          fighter.lift = 0;
          begin(fighter, fighter.beaten ? "down" : "floor");
        }
      } else if (fighter.y > 0) fighter.y = Math.max(0, fighter.y - 14 * dt);
      const grip = Math.exp(-dt * (fighter.y <= 0 ? 5.5 : 1.8));
      fighter.slideX *= grip;
      fighter.slideZ *= grip;
    });
    if (bout.phase === "ready" && bout.phaseTime >= READY) {
      bout.phase = "fight";
      bout.phaseTime = 0;
      for (const fighter of bout.fighters) begin(fighter, "idle");
      tell(bout, "bell", { x: 0, z: 0 }, 1, 0);
    } else if (bout.phase === "over") {
      // The winner throws its arms up as soon as its feet are on the ice.
      const winner = bout.ended && bout.ended.winner >= 0 ? bout.fighters[bout.ended.winner] : null;
      if (winner && winner.move !== "win" && winner.y <= 0) begin(winner, "win");
      if (bout.phaseTime >= OVER) {
        if (Math.max(...bout.wins) >= ROUNDS_TO_WIN) bout.phase = "done";
        else {
          // A drawn round is fought again; otherwise it is on to the next.
          if (bout.ended && bout.ended.winner >= 0) bout.round += 1;
          faceOff(bout);
        }
      }
    }
    return;
  }

  bout.clock -= dt;
  act(bout, 0, inputs[0], dt);
  act(bout, 1, inputs[1], dt);

  // Blows land in their moment, if the other is in reach, in front, and can be touched. Who
  // lands is settled for both before either is felt, so two blows thrown together both land
  // and neither corner has the edge.
  const landing = bout.fighters.map((fighter, index) => {
    const foe = bout.fighters[1 - index];
    if (isBlow(fighter.move)) {
      const blow = BLOWS[fighter.move];
      if (fighter.struck || fighter.since < blow.lands) return null;
      const far = Math.hypot(foe.x - fighter.x, foe.z - fighter.z);
      const aim = Math.abs(turnTo(fighter.facing, Math.atan2(foe.x - fighter.x, foe.z - fighter.z)));
      const inReach = far <= blow.reach && aim <= 1 && foe.y < 2.7 && !untouchable(foe);
      // It has until its moment is over to find its mark.
      if (!inReach && fighter.since < blow.lands + blow.window) return null;
      fighter.struck = true;
      return inReach ? blow : null;
    }
    if (fighter.move === "throw" && !fighter.struck && fighter.since >= THROW.lets) {
      fighter.struck = true;
      bout.balls.push({
        x: fighter.x + Math.sin(fighter.facing) * 1.1,
        z: fighter.z + Math.cos(fighter.facing) * 1.1,
        vx: Math.sin(fighter.facing) * THROW.speed,
        vz: Math.cos(fighter.facing) * THROW.speed,
        from: index,
        live: true,
      });
      tell(bout, "throw", fighter, 0.4, index);
    } else if (fighter.move === "slam" && !fighter.struck && fighter.since >= SLAM.lands) {
      fighter.struck = true;
      tell(bout, "slam", { x: fighter.x, y: -1.9, z: fighter.z }, 1, index);
      const far = Math.hypot(foe.x - fighter.x, foe.z - fighter.z);
      if (far <= SLAM.wide && foe.y < 3 && !untouchable(foe)) return { ...SLAM, stun: 0.6, power: 1, chill: 0 };
    }
    return null;
  });
  landing.forEach((blow, index) => {
    if (!blow) return;
    const fighter = bout.fighters[index];
    const blocked = land(bout, 1 - index, fighter, blow);
    fighter.connected = true;
    fighter.chill = Math.min(100, fighter.chill + (blocked ? Math.min(3, blow.chill) : blow.chill));
  });

  for (const ball of bout.balls) {
    if (!ball.live) continue;
    ball.x += ball.vx * dt;
    ball.z += ball.vz * dt;
    const target = bout.fighters[1 - ball.from];
    if (Math.hypot(ball.x, ball.z) > RING + 9) ball.live = false;
    else if (Math.hypot(target.x - ball.x, target.z - ball.z) < 1.05 && target.y < 2.4 && !untouchable(target)) {
      ball.live = false;
      tell(bout, "splat", { x: ball.x, z: ball.z }, 0.5, 1 - ball.from);
      // It is as if it came from where it was thrown: straight back along its path.
      const blocked = land(bout, 1 - ball.from, { x: ball.x - ball.vx, z: ball.z - ball.vz }, THROW);
      if (!blocked) bout.fighters[ball.from].chill = Math.min(100, bout.fighters[ball.from].chill + 6);
    }
  }
  bout.balls = bout.balls.filter((ball) => ball.live);

  // Two yetis cannot stand in the same place, though one can go over the other.
  const gap = Math.hypot(b.x - a.x, b.z - a.z) || 0.001;
  if (gap < BODY * 2 && Math.abs(a.y - b.y) < 2) {
    const push = (BODY * 2 - gap) / 2;
    const nx = (b.x - a.x) / gap;
    const nz = (b.z - a.z) / gap;
    a.x -= nx * push;
    a.z -= nz * push;
    b.x += nx * push;
    b.z += nz * push;
  }

  // Who, if anyone, has lost the round. A knockout is settled the moment it lands.
  bout.fighters.forEach((fighter, index) => {
    if (fighter.out || Math.hypot(fighter.x, fighter.z) <= RING + 0.25) return;
    fighter.out = true;
    tell(bout, "splash", { x: fighter.x, y: -2.6, z: fighter.z }, 1, index);
  });
  const lost = bout.fighters.map((fighter) => fighter.out || fighter.health <= 0);
  if (lost[0] && lost[1]) decide(bout, -1, "draw");
  else if (lost[0] || lost[1]) {
    const loser = lost[0] ? 0 : 1;
    const over = bout.fighters[loser].out;
    if (over) {
      bout.fighters[loser].beaten = true;
      begin(bout.fighters[loser], "down");
    }
    decide(bout, 1 - loser, over ? "ring out" : "knockout");
  } else if (bout.clock <= 0) {
    bout.clock = 0;
    if (a.health === b.health) decide(bout, -1, "draw");
    else decide(bout, a.health > b.health ? 0 : 1, "time");
  }
}

/** Who won the bout, once it is done: 0 or 1. */
export const winnerOf = (bout: Bout) => (bout.wins[0] >= ROUNDS_TO_WIN ? 0 : 1);

/**
 * What the yeti the game fights for does. `skill` runs from 0 to 1: a better fighter makes up
 * its mind more often, sees a blow coming and covers or flips away from it, keeps off the
 * edge, follows one blow with the next, and saves its chill for when it will count.
 */
export function rivalInput(bout: Bout, index: number, skill: number, dt: number): Input {
  const mind = bout.minds[index];
  mind.wait -= dt;
  if (mind.wait <= 0 && bout.phase === "fight") {
    const { random } = bout;
    mind.wait = (0.36 - 0.24 * skill) * (0.7 + random() * 0.6);
    const me = bout.fighters[index];
    const foe = bout.fighters[1 - index];
    const far = Math.hypot(foe.x - me.x, foe.z - me.z) || 1;
    const toX = (foe.x - me.x) / far;
    const toZ = (foe.z - me.z) / far;
    const edge = Math.hypot(me.x, me.z) || 1;
    const input = noInput();
    const swinging = isBlow(foe.move) && !foe.struck && far < BLOWS[foe.move].reach + 0.5;
    const leaping = foe.move === "slam" && foe.since < SLAM.lands && Math.hypot(foe.aimX - me.x, foe.aimZ - me.z) < SLAM.wide + 1;
    const incoming = bout.balls.some(
      (ball) => ball.from !== index && Math.hypot(ball.x - me.x, ball.z - me.z) < 9 && ball.vx * toX + ball.vz * toZ < 0,
    );
    const helpless = foe.move === "hit" || foe.move === "crush" || foe.move === "air";
    const mine = isBlow(me.move) && me.connected;
    if (random() < 0.12) mind.side = -mind.side;
    if (mine && random() < 0.3 + skill * 0.65) {
      // The last one connected: keep going. A better fighter finishes with something heavier.
      if (me.move === "cross" || me.move === "kick" || me.move === "upper") {
        if (random() < 0.35 + skill * 0.5) input.kick = true;
        else input.punch = true;
      } else input.punch = true;
    } else if (leaping && random() < 0.25 + skill * 0.7) {
      // Something is about to come down on it: get out from under.
      if (me.dodgeWait <= 0) {
        input.dodge = true;
        input.x = -toZ * mind.side;
        input.z = toX * mind.side;
      } else input.block = true;
    } else if ((swinging || incoming) && random() < 0.2 + skill * 0.6) {
      if (me.dodgeWait <= 0 && random() < 0.35) {
        // Flip to one side of it.
        input.dodge = true;
        input.x = -toZ * mind.side;
        input.z = toX * mind.side;
      } else if (me.guard > 20) input.block = true;
    } else if (me.chill >= 100 && far < SLAM.far && (helpless || random() < 0.2 + skill * 0.3)) input.slam = true;
    else if (me.chill >= SNOWBALL_CHILL + 15 && far > 4.5 && random() < 0.25 + skill * 0.3) input.throw = true;
    else if (edge > RING - 2.2 && random() < 0.35 + skill * 0.65) {
      // Too near the edge: make for the middle, round the other if it is in the way.
      input.x = -me.x / edge - toZ * mind.side * 0.5;
      input.z = -me.z / edge + toX * mind.side * 0.5;
    } else if (far > 2.5) {
      if (far > 4 && far < 7.5 && me.dodgeWait <= 0 && random() < 0.06 + skill * 0.14) {
        // Close the distance all at once: flip in, and kick on the way out of it.
        mind.wait = 0.14;
        mind.input = { ...noInput(), kick: true };
        return { ...noInput(), dodge: true, x: toX, z: toZ };
      }
      // Close in, a little to one side.
      input.x = toX - toZ * mind.side * 0.35;
      input.z = toZ + toX * mind.side * 0.35;
    } else {
      const open = helpless || (isBlow(foe.move) && foe.struck);
      if (random() < 0.36 + skill * 0.4 + (open ? 0.3 : 0)) {
        if (random() < (open ? 0.45 : 0.3)) input.kick = true;
        else input.punch = true;
      } else if (random() < 0.45) {
        // Circle, giving a little ground.
        input.x = -toZ * mind.side - toX * 0.25;
        input.z = toX * mind.side - toZ * 0.25;
      } else if (me.guard > 40 && random() < 0.35) input.block = true;
    }
    mind.input = input;
  } else if (bout.phase !== "fight") mind.input = noInput();
  // Blows are asked for once; walking and blocking are kept up until it next makes up its mind.
  const now = { ...mind.input };
  Object.assign(mind.input, { punch: false, kick: false, dodge: false, throw: false, slam: false });
  return now;
}
