/**
 * How a yeti holds and moves its body: standing, walking and running.
 *
 * Nothing is keyframed. Each frame the pose is worked out from two numbers: how far through
 * a stride the yeti is, and how fast it is going. A stride is two steps, left then right.
 *
 * The walk is upright, like a person's. Each leg spends a little over half the stride on the
 * ground: the heel lands with the leg forward and the toes up, the knee gives as it takes the
 * weight, the body rides over the foot, the heel peels up and the toe pushes off. Then the
 * knee folds and the foot swings through under the hip. The arms swing against the legs, bent
 * a little at the elbow. A run uses the same cycle with longer reaches, a deeper knee, bent
 * elbows, a slight lean and a moment in the air between steps.
 *
 * Angles are in radians about the yeti's side-to-side axis: positive carries a limb backward
 * or tips the toes down, negative carries it forward or lifts the toes.
 */
import type { RestKind } from "./seats";
import { BODY } from "./yetiParts";

const TAU = Math.PI * 2;

export type LegPose = {
  hip: number;
  /** How far the knee is bent. Never negative. */
  knee: number;
  /** The tilt of the foot against the ground, not against the shin. */
  foot: number;
  /** How far the leg is swung out to the side. Zero when walking. */
  splay: number;
};

export type ArmPose = {
  shoulder: number;
  /** How far the elbow is bent. Never negative. */
  elbow: number;
  /** How far the arm hangs out from the side of the body. */
  splay: number;
};

export type Pose = {
  /** The hips: how far above standing height, how far to the yeti's left, and turned how much. */
  rise: number;
  /**
   * The whole body tipped back from the hips: nothing standing, a little sunk into a chair,
   * and a quarter turn flat on its back.
   */
  recline: number;
  shift: number;
  turn: number;
  /** The chest, relative to the hips: tipped forward, and turned. */
  lean: number;
  chestTurn: number;
  /** The head, relative to the chest. */
  headTurn: number;
  nod: number;
  /** Left then right. */
  legs: [LegPose, LegPose];
  arms: [ArmPose, ArmPose];
};

const newLeg = (): LegPose => ({ hip: 0, knee: 0, foot: 0, splay: 0 });
const newArm = (): ArmPose => ({ shoulder: 0, elbow: 0, splay: 0 });

export const newPose = (): Pose => ({
  rise: 0,
  recline: 0,
  shift: 0,
  turn: 0,
  lean: 0,
  chestTurn: 0,
  headTurn: 0,
  nod: 0,
  legs: [newLeg(), newLeg()],
  arms: [newArm(), newArm()],
});

/** Arms at rest: hanging a little out from the body, with a soft bend at the elbow. */
const REST = { shoulder: 0.03, elbow: 0.26, splay: 0.2 };

/** Where the foot touches down, as distances from the ankle: the ball of the foot and the heel. */
const BALL = 0.42;
const HEEL = 0.22;

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
const mix = (from: number, to: number, amount: number) => from + (to - from) * amount;
/** Eases from 0 at `start` to 1 at `end`, flat at both ends. */
function ease(start: number, end: number, value: number): number {
  const t = clamp01((value - start) / (end - start));
  return t * t * (3 - 2 * t);
}
const hump = (offset: number) => Math.exp(-offset * offset);

/** How much of the full walking motion to use: none standing still, all of it by a slow walk. */
export const gaitWeight = (speed: number) => ease(0.15, 1.3, speed);
/** 0 at a walk, 1 at a run. Speeds are in metres a second. */
const runBlend = (speed: number) => ease(4.6, 7.2, speed);
/** The share of a stride each foot is on the ground. Under half means time in the air. */
const groundedShare = (run: number) => mix(0.58, 0.4, run);

/**
 * Strides a second at a given speed. A tall yeti takes long, unhurried steps: about two a
 * second at a walk and three at a run.
 */
export function stridesPerSecond(speed: number): number {
  const walking = mix(0.85, 1.1, clamp01((speed - 1.5) / 2.3));
  return mix(walking, 1.5, runBlend(speed));
}

/** One leg, `through` its stride: 0 is the foot landing. */
function leg(through: number, run: number, weight: number, out: LegPose): LegPose {
  const grounded = groundedShare(run);
  /** How far the thigh swings either side of its middle, and how far forward that middle is. */
  const reach = mix(0.48, 0.6, run);
  const carried = mix(0.03, 0.1, run);
  /** A runner's knee is never quite straight. */
  const slack = mix(0.05, 0.25, run);
  /** The knee gives as the leg takes the weight: early at a walk, deepest mid-step at a run. */
  const give = mix(0.2, 0.5, run);
  const giveAt = mix(0.25, 0.42, run);
  const giveOver = mix(0.18, 0.27, run);
  /** A walker's knee is already bending at toe-off; a runner pushes off a straighter leg. */
  const pushOff = mix(0.5, 0.12, run);
  /** How far the knee folds as the foot swings through. */
  const fold = mix(0.75, 1.45, run);
  const toesDown = mix(0.55, 0.85, run);
  /** Toes up as the heel lands. A runner lands flatter. */
  const toesUp = mix(0.22, 0.04, run);

  let hip: number;
  let knee: number;
  let foot: number;
  if (through < grounded) {
    const stance = through / grounded;
    hip = -carried - reach * Math.cos(Math.PI * stance);
    knee = slack + give * hump((stance - giveAt) / giveOver) + pushOff * ease(0.72, 1, stance);
    foot = -toesUp * (1 - ease(0, 0.2, stance)) + toesDown * ease(0.6, 1, stance);
  } else {
    const swing = (through - grounded) / (1 - grounded);
    hip = -carried + reach * Math.cos(Math.PI * swing);
    knee =
      slack +
      // Carry on from where the stance ended, and arrive where the next one starts, so the
      // knee never jumps.
      (pushOff + give * hump((1 - giveAt) / giveOver)) * (1 - ease(0, 0.55, swing)) +
      fold * Math.sin(Math.PI * swing ** 0.85) ** 2 +
      give * hump(giveAt / giveOver) * ease(0.7, 1, swing);
    foot = toesDown * (1 - ease(0, 0.5, swing)) - toesUp * ease(0.65, 1, swing);
  }
  out.hip = hip * weight;
  out.knee = knee * weight;
  out.foot = foot * weight;
  return out;
}

/** One arm. `through` is how far the leg on the same side is through its stride. */
function arm(through: number, run: number, weight: number, out: ArmPose) {
  // The arm is back when the leg on its side is forward, trailing it by a moment.
  const back = Math.cos(TAU * (through - 0.04));
  const reach = mix(0.36, 0.7, run);
  const forward = Math.max(0, -back);
  out.shoulder = mix(REST.shoulder, mix(0.02, -0.1, run) + reach * back, weight);
  out.elbow = mix(REST.elbow, mix(0.28, 1.3, run) + mix(0.3, 0.25, run) * forward, weight);
  out.splay = mix(REST.splay, mix(0.1, 0.16, run), weight);
}

/** How far below the hip the lowest point of a foot is. */
function drop(pose: LegPose): number {
  const sole =
    BODY.ankle * Math.cos(pose.foot) + Math.max(BALL * Math.sin(pose.foot), -HEEL * Math.sin(pose.foot));
  return BODY.thigh * Math.cos(pose.hip) + BODY.shin * Math.cos(pose.hip + pose.knee) + sole;
}

const scratch = newLeg();

/**
 * Work out the pose `stride` of the way through a stride (0 to 1) at `speed` metres a second,
 * and write it into `pose`.
 */
export function walkPose(stride: number, speed: number, pose: Pose): Pose {
  const weight = gaitWeight(speed);
  const run = runBlend(speed);
  const left = stride - Math.floor(stride);
  const right = left + 0.5 - Math.floor(left + 0.5);

  leg(left, run, weight, pose.legs[0]);
  leg(right, run, weight, pose.legs[1]);
  pose.recline = 0;
  pose.legs[0].splay = pose.legs[1].splay = 0;
  arm(left, run, weight, pose.arms[0]);
  arm(right, run, weight, pose.arms[1]);

  // The hips sit wherever puts the lower foot on the ground. That one rule gives the gentle
  // rise and fall over each step, and keeps the standing foot from floating or sinking.
  const grounded = groundedShare(run);
  const step = left < 0.5 ? left : left - 0.5;
  if (grounded < 0.5 && step > grounded) {
    // Both feet are off the ground: glide from the height the back foot pushed off at to the
    // height the front foot will land at, with a small hop between.
    const air = (step - grounded) / (0.5 - grounded);
    const takeOff = drop(leg(grounded, run, weight, scratch));
    const landing = drop(leg(0, run, weight, scratch));
    pose.rise = mix(takeOff, landing, air) + 0.04 * weight * 4 * air * (1 - air) - 0.01 - BODY.hipY;
  } else {
    const a = drop(pose.legs[0]);
    const b = drop(pose.legs[1]);
    // The larger of the two, rounded off where they cross so the hips do not jerk.
    pose.rise = 0.5 * (a + b + Math.sqrt((a - b) * (a - b) + 0.0004)) - 0.01 - BODY.hipY;
  }

  // The hips sway over the standing foot and turn to lengthen the step; the chest turns the
  // other way, which is what swings the arms; the head stays facing ahead.
  pose.shift = 0.03 * weight * Math.sin(TAU * left);
  pose.turn = -mix(0.07, 0.1, run) * weight * Math.cos(TAU * left);
  pose.chestTurn = -1.7 * pose.turn;
  pose.lean = mix(0.015, 0.12, run) * weight;
  pose.headTurn = -0.85 * (pose.turn + pose.chestTurn);
  pose.nod = 0.015 * weight * Math.cos(2 * TAU * left);
  return pose;
}

// ---------- on a snowboard ----------

/** What a rider is doing, which is all its stance depends on. */
export type Riding = {
  /** True in a tuck: crouched low for speed. */
  tucked: boolean;
  /** How high off the snow it is, in metres. */
  air: number;
  /** Which way and how hard it is turning, from -1 to 1. */
  carve: number;
  braking: boolean;
  /** Seconds left before it has its balance back after a crash. Zero when riding. */
  stumble: number;
  /** A clock, for the flailing of the arms while it is off balance. */
  time: number;
};

/** How far the stance has eased into a tuck, kept between frames so the crouch is not sudden. */
const STANCE_WIDTH = 0.3;

/**
 * The stance on a snowboard. The yeti stands side on, left foot forward, with its feet apart
 * and its knees bent over its toes; its chest and head turn to look down the hill, and its
 * arms are out for balance. A tuck folds it right down with its arms behind.
 */
export function ridePose(riding: Riding, crouch: number, pose: Pose): Pose {
  const airborne = clamp01(riding.air / 0.6);
  // How bent the legs are: more in a tuck, less in the air, where the legs reach for the snow.
  const flex = clamp01(0.5 + 0.5 * crouch - 0.3 * airborne + (riding.braking ? 0.15 : 0));
  const thigh = mix(0.35, 0.95, flex);
  const knee = mix(0.7, 1.75, flex);
  const shin = thigh - knee;
  const reach = (BODY.thigh * Math.cos(thigh) + BODY.shin * Math.cos(shin)) * Math.cos(STANCE_WIDTH);
  pose.rise = reach - BODY.thigh - BODY.shin;
  pose.recline = 0;
  pose.shift = 0;
  pose.turn = -1.3;
  pose.lean = mix(0.3, 0.75, crouch) - (riding.braking ? 0.25 : 0);
  pose.chestTurn = mix(0.35, 0.15, crouch);
  pose.headTurn = 0.8;
  pose.nod = mix(-0.05, -0.45, crouch);
  for (const leg of pose.legs) {
    leg.hip = -thigh;
    leg.knee = knee;
    leg.foot = 0;
    leg.splay = STANCE_WIDTH;
  }
  // Off balance, the arms windmill.
  const flail = riding.stumble > 0 ? Math.sin(riding.time * 19) : 0;
  const [leading, trailing] = pose.arms;
  leading.shoulder = mix(-0.25, 0.75, crouch) + flail * 0.5;
  trailing.shoulder = mix(0.2, 0.8, crouch) - flail * 0.5;
  leading.splay = mix(0.95, 0.25, crouch) + riding.carve * 0.25 + airborne * 0.35 + Math.abs(flail) * 0.4;
  trailing.splay = mix(0.85, 0.25, crouch) - riding.carve * 0.25 + airborne * 0.35 + Math.abs(flail) * 0.4;
  leading.elbow = mix(0.45, 1.3, crouch);
  trailing.elbow = mix(0.5, 1.3, crouch);
  return pose;
}

// ---------- at rest ----------

/** Half the thickness of a thigh, and of the body from back to front. */
const THIGH = 0.2;
const BACK = 0.34;

/**
 * How a yeti sits or lies. `height` is how high off the floor it is resting, in the model's
 * own units.
 *
 * Sat upright, on a bench, a cushion or a throne, its thighs go out as near level as the
 * height of the seat allows and its shins hang straight down to the floor, so on something
 * low its knees come up. In an armchair it sinks back with its legs out in front, crossed at
 * the ankle and heels on the floor, one arm along the arm of the chair and a mug in the other
 * hand. Lying down it is flat on its back with one knee up and a hand behind its head.
 */
export function restPose(kind: RestKind, height: number, pose: Pose): Pose {
  const [left, right] = pose.legs;
  const [leftArm, rightArm] = pose.arms;
  pose.shift = 0;
  pose.turn = 0;
  pose.chestTurn = 0;
  pose.headTurn = 0;
  if (kind === "lie") {
    pose.recline = -Math.PI / 2;
    pose.rise = height + BACK - BODY.hipY;
    // The pillow props its shoulders and head up a little.
    pose.lean = 0.1;
    pose.nod = 0.2;
    Object.assign(left, { hip: -0.8, knee: 2, foot: 0, splay: 0.1 });
    Object.assign(right, { hip: 0.07, knee: 0.08, foot: -1.3, splay: 0.06 });
    Object.assign(leftArm, { shoulder: -2.75, elbow: 2.1, splay: 0.55 });
    // The other arm lies on the bed beside it.
    Object.assign(rightArm, { shoulder: 0.06, elbow: 0.2, splay: 0.3 });
    return pose;
  }
  /** How high the hip joints are. */
  const joint = height + THIGH;
  pose.rise = joint - BODY.hipY;
  if (kind === "lounge") {
    pose.recline = -0.4;
    pose.lean = 0.08;
    // Its head comes forward again, to look across the room and not at the ceiling.
    pose.nod = 0.3;
    const thigh = 1.2;
    // The shins slope down from the knees as steeply as it takes to put the heels on the floor.
    const fall = joint - BODY.thigh * Math.cos(thigh) - BODY.ankle - 0.12;
    const shin = Math.acos(Math.min(1, Math.max(0.2, fall / BODY.shin)));
    const knee = Math.max(0.05, thigh - shin);
    Object.assign(right, { hip: -thigh - pose.recline, knee, foot: -0.95, splay: -0.26 });
    // The left ankle rests on the right one.
    Object.assign(left, { hip: -thigh - pose.recline - 0.09, knee: Math.max(0.05, knee - 0.03), foot: -0.95, splay: -0.26 });
    Object.assign(leftArm, { shoulder: -0.55, elbow: 1.25, splay: 0.2 });
    Object.assign(rightArm, { shoulder: -0.25, elbow: 1.2, splay: 0.45 });
    return pose;
  }
  const regal = kind === "throne";
  pose.recline = regal ? -0.06 : 0.04;
  const level = Math.min(1, Math.max(-0.5, (joint - BODY.shin - BODY.ankle - 0.02) / BODY.thigh));
  const thigh = Math.acos(level);
  for (const leg of pose.legs) Object.assign(leg, { hip: -thigh - pose.recline, knee: thigh, foot: 0, splay: regal ? 0.1 : 0.16 });
  pose.lean = regal ? 0.03 : 0.16;
  pose.nod = regal ? -0.06 : -0.08;
  // On a throne the arms lie along its arms; otherwise the hands rest on the knees.
  for (const arm of pose.arms) {
    Object.assign(arm, regal ? { shoulder: -0.2, elbow: 1.3, splay: 0.45 } : { shoulder: -0.5, elbow: 0.8, splay: 0.14 });
  }
  return pose;
}

// ---------- on the phone ----------

/** One way of holding a phone: where the arm that holds it and the head go, and how the phone sits in the hand. */
export type PhoneHold = {
  shoulder: number;
  elbow: number;
  splay: number;
  /** Added to the head's nod and turn, to bring its eyes to the screen. */
  nod: number;
  headTurn: number;
  /**
   * Which way the phone faces, measured against the yeti as it stands and not against its
   * arm: how far its top is tipped away from the yeti, and how far it is turned round to the
   * yeti's right. At nought and nought it stands upright with its screen to the yeti's back.
   */
  tilt: number;
  turn: number;
};

/**
 * The ways a yeti holds its phone, in its right hand. On its feet or sat up it holds it up
 * at the side of its head, elbow out, and turns its head to it: in front of its chest would
 * be more usual, but there its own body hides it from a camera that is behind it. Flat on its
 * back the arm is up in the air and the phone is over its right shoulder, tipped so that the
 * screen looks back down at its eyes: right over its face would hide the face from a camera
 * at the foot of the bed. In between, leaning back in a chair, it is some of each.
 *
 * On a board it stands side on, so its right hand is the one that trails. That hand brings
 * the phone up in front of its face, and its head comes round from the hill to the screen;
 * the other arm stays out for balance.
 */
export const PHONE_HOLD: { upright: PhoneHold; flat: PhoneHold; riding: PhoneHold } = {
  upright: { shoulder: -0.9, elbow: 1.55, splay: 0.45, nod: 0.14, headTurn: -0.5, tilt: 0.32, turn: -0.85 },
  flat: { shoulder: -1, elbow: 0.85, splay: 0.12, nod: 0.34, headTurn: -0.45, tilt: -0.7, turn: -0.6 },
  riding: { shoulder: -0.9, elbow: 1.55, splay: 0.45, nod: 0.3, headTurn: -1.25, tilt: 0.32, turn: -0.8 },
};

const HOLD_PARTS = ["shoulder", "elbow", "splay", "nod", "headTurn", "tilt", "turn"] as const;

/**
 * Takes a pose and puts a phone in its right hand: `held` is how far out the phone is, from 0
 * to 1, and `time` keeps its thumb busy. `riding` is how far into its stance on a board it
 * is, from 0 on its feet to 1. The hold is written into `hold`, for whoever draws the phone,
 * which needs its tilt and turn.
 */
export function phonePose(pose: Pose, held: number, time: number, hold: PhoneHold, riding = 0): PhoneHold {
  // How far it is lying back: 0 upright, 1 flat. Squared, so that leaning back in a chair hardly counts.
  const back = Math.min(1, Math.max(0, -pose.recline / (Math.PI / 2))) ** 2;
  for (const part of HOLD_PARTS) {
    const afoot = PHONE_HOLD.upright[part] + (PHONE_HOLD.flat[part] - PHONE_HOLD.upright[part]) * back;
    hold[part] = afoot + (PHONE_HOLD.riding[part] - afoot) * riding;
  }
  const arm = pose.arms[1];
  arm.shoulder += (hold.shoulder - arm.shoulder) * held;
  arm.elbow += (hold.elbow + 0.05 * Math.sin(time * 3.1) - arm.elbow) * held;
  arm.splay += (hold.splay - arm.splay) * held;
  // On a board it cannot keep its eyes on the screen for long: every few seconds it looks up
  // at where it is going, and back down again.
  const eyes = 1 - riding * ease(0.55, 0.9, Math.sin(time * 1.9));
  pose.nod += hold.nod * held * eyes;
  pose.headTurn += hold.headTurn * held * eyes;
  return hold;
}

// ---------- in the ring ----------

/** What a fighter is doing, as far as its body needs to know (see game/kombat.ts). */
export type FightAnim = { move: string; since: number; reel?: number };

/** Up to 1 at `peak` seconds and back to 0 by `end`: the shape of a limb going out and coming back. */
const there = (since: number, peak: number, end: number) =>
  since < peak ? ease(0, peak, since) : 1 - ease(peak, end, since);

/**
 * How a yeti holds itself in a fight: `move` is what it is doing and `since` how many seconds
 * into it. `walk` is the walking pose for the speed it is going, whose legs are used while it
 * is only moving about.
 *
 * It stands side on with its left foot forward, knees bent, fists up, bouncing on its toes.
 * The left hand jabs; the right throws the cross and the uppercut; the right leg kicks. Each
 * pose here is where the body is heading; the figure eases toward it fast, which is what makes
 * a blow snap out and come back. Flips and leaps turn the whole figure over, which is done by
 * whoever is drawing it, not here.
 */
export function fightPose(anim: FightAnim, walk: Pose, pose: Pose): Pose {
  const { move, since } = anim;
  const [left, right] = pose.legs;
  const [lead, rear] = pose.arms;
  // The guard, which everything else starts from.
  pose.recline = 0;
  pose.shift = 0;
  pose.rise = -0.07;
  pose.turn = -0.45;
  pose.lean = 0.2;
  pose.chestTurn = 0.3;
  pose.headTurn = 0.15;
  pose.nod = 0.05;
  for (const leg of pose.legs) Object.assign(leg, { hip: -0.3, knee: 0.6, foot: 0, splay: 0.14 });
  Object.assign(lead, { shoulder: -1.2, elbow: 1.75, splay: 0.18 });
  Object.assign(rear, { shoulder: -0.95, elbow: 2.05, splay: 0.3 });
  const flat = 0.3 - BODY.hipY;

  switch (move) {
    case "intro": {
      // Beating its chest, one fist and then the other.
      const beat = Math.sin(since * 13);
      pose.turn = 0;
      pose.chestTurn = 0.12 * beat;
      pose.headTurn = 0;
      pose.lean = -0.12;
      pose.nod = -0.22;
      pose.rise = -0.03 + 0.04 * Math.abs(beat);
      for (const leg of pose.legs) Object.assign(leg, { hip: -0.12, knee: 0.26, splay: 0.24 });
      Object.assign(lead, { shoulder: -0.85 - 0.3 * Math.max(0, beat), elbow: 2.05 + 0.3 * Math.max(0, beat), splay: 0.12 });
      Object.assign(rear, { shoulder: -0.85 - 0.3 * Math.max(0, -beat), elbow: 2.05 + 0.3 * Math.max(0, -beat), splay: 0.12 });
      break;
    }
    case "idle":
      // Moving about, its legs walk; standing, it bounces on its toes. Its hands stay up.
      if (walk.legs[0].knee + walk.legs[1].knee > 0.25) {
        for (let side = 0; side < 2; side++) Object.assign(pose.legs[side], walk.legs[side], { knee: walk.legs[side].knee + 0.18 });
        pose.rise = walk.rise - 0.04;
      } else {
        const bounce = Math.abs(Math.sin(since * 6.5));
        pose.rise = -0.07 + 0.045 * bounce;
        for (const leg of pose.legs) leg.knee = 0.6 - 0.14 * bounce;
        lead.shoulder += 0.05 * Math.sin(since * 6.5);
      }
      break;
    case "jab": {
      // The front hand, straight out and straight back.
      const out = there(since, 0.09, 0.26);
      Object.assign(lead, { shoulder: mix(-1.2, -1.55, out), elbow: mix(1.75, 0.08, out), splay: mix(0.18, 0.04, out) });
      pose.chestTurn = mix(0.3, 0.62, out);
      pose.lean = mix(0.2, 0.3, out);
      break;
    }
    case "cross": {
      // The back hand, with the whole body turned in behind it.
      const out = there(since, 0.11, 0.32);
      Object.assign(rear, { shoulder: mix(-0.95, -1.52, out), elbow: mix(2.05, 0.1, out), splay: mix(0.3, 0.02, out) });
      pose.chestTurn = mix(0.3, -0.5, out);
      pose.turn = mix(-0.45, -0.1, out);
      pose.lean = mix(0.2, 0.38, out);
      right.foot = 0.5 * out;
      right.knee = 0.6 + 0.2 * out;
      break;
    }
    case "upper": {
      // Down, then up through the other's chin, coming right up on to its toes.
      const dip = there(since, 0.09, 0.17);
      const up = ease(0.1, 0.19, since) * (1 - ease(0.34, 0.54, since));
      Object.assign(rear, { shoulder: mix(-0.95 + 0.5 * dip, -2.75, up), elbow: mix(2.05, 0.9, up), splay: mix(0.3, 0.1, up) });
      pose.rise = -0.07 - 0.24 * dip + 0.16 * up;
      pose.lean = 0.2 + 0.22 * dip - 0.34 * up;
      pose.chestTurn = 0.3 - 0.75 * up;
      pose.nod = -0.2 * up;
      for (const leg of pose.legs) Object.assign(leg, { hip: mix(-0.3 - 0.3 * dip, -0.04, up), knee: mix(0.6 + 0.6 * dip, 0.1, up), foot: 0.45 * up });
      break;
    }
    case "kick": {
      // The knee comes up, the leg snaps straight, and it is drawn back again.
      const up = ease(0, 0.12, since);
      const out = ease(0.12, 0.2, since) * (1 - ease(0.3, 0.54, since));
      const back = ease(0.3, 0.54, since);
      right.hip = mix(mix(-0.3, -1.3, up), -0.3, back) - 0.25 * out;
      right.knee = mix(mix(mix(0.6, 1.7, up), 0.08, out), 0.6, back);
      right.foot = 0.4 * out;
      Object.assign(left, { hip: -0.16, knee: 0.34 });
      pose.rise = -0.02;
      pose.lean = mix(0.2, -0.34, out);
      lead.splay = 0.55;
      rear.splay = 0.7;
      break;
    }
    case "spin": {
      // A whole turn on the front foot, the back leg coming round level with the other's head.
      const round = ease(0.03, 0.44, since);
      const out = ease(0.14, 0.3, since) * (1 - ease(0.46, 0.74, since));
      pose.turn = -0.45 - round * Math.PI * 2;
      pose.chestTurn = 0.3 * (1 - out);
      pose.headTurn = 0.15 * (1 - out);
      pose.lean = 0.2 - 0.5 * out;
      pose.rise = -0.07 + 0.08 * out;
      Object.assign(right, { hip: mix(-0.3, -1.45, out), knee: mix(0.6, 0.06, out), foot: 0.4 * out, splay: 0.14 + 0.35 * out });
      Object.assign(left, { hip: mix(-0.3, -0.05, out), knee: mix(0.6, 0.18, out) });
      for (const arm of pose.arms) Object.assign(arm, { shoulder: mix(arm.shoulder, -0.5, out), elbow: mix(arm.elbow, 0.5, out), splay: arm.splay + 0.75 * out });
      break;
    }
    case "fly": {
      // Through the air feet first: one leg straight out, the other tucked under.
      const out = ease(0, 0.12, since) * (1 - ease(0.46, 0.7, since));
      Object.assign(right, { hip: mix(-0.3, -1.52, out), knee: mix(0.6, 0.04, out), foot: 0.5 * out });
      Object.assign(left, { hip: mix(-0.3, -1.15, out), knee: mix(0.6, 2.1, out) });
      pose.turn = mix(-0.45, -0.1, out);
      pose.lean = mix(0.2, -0.5, out);
      pose.rise = -0.07 * (1 - out);
      Object.assign(lead, { shoulder: mix(-1.2, -1.0, out), elbow: 1.5, splay: 0.3 });
      Object.assign(rear, { shoulder: mix(-0.95, 0.7, out), elbow: mix(2.05, 0.5, out), splay: 0.55 });
      break;
    }
    case "throw": {
      // The arm goes back with the snowball, then comes over the top.
      const cocked = ease(0, 0.18, since) * (1 - ease(0.2, 0.28, since));
      const over = ease(0.2, 0.28, since) * (1 - ease(0.34, 0.5, since));
      Object.assign(rear, {
        shoulder: -0.95 + 1.85 * cocked - 0.8 * over,
        elbow: mix(2.05, 1.4, cocked) - 1.7 * over,
        splay: 0.3 + 0.25 * cocked,
      });
      pose.chestTurn = 0.3 + 0.45 * cocked - 0.8 * over;
      pose.lean = 0.2 + 0.18 * over;
      break;
    }
    case "slam": {
      // Rolled up tight on the way over, and down on one fist.
      const tucked = ease(0.04, 0.26, since) * (1 - ease(0.6, 0.74, since));
      const landed = ease(0.72, 0.78, since) * (1 - ease(1.02, 1.32, since));
      pose.turn = mix(-0.45, 0, Math.max(tucked, landed));
      pose.chestTurn = 0.3 * (1 - Math.max(tucked, landed));
      pose.rise = mix(-0.07, -0.52, landed);
      pose.lean = 0.2 + 0.65 * tucked + 0.55 * landed;
      pose.nod = 0.4 * tucked - 0.25 * landed;
      for (const leg of pose.legs) {
        Object.assign(leg, { hip: mix(mix(-0.3, -1.95, tucked), -0.95, landed), knee: mix(mix(0.6, 2.35, tucked), 1.7, landed) });
      }
      Object.assign(lead, { shoulder: mix(mix(-1.2, -1.1, tucked), 0.8, landed), elbow: mix(1.75, 0.5, landed), splay: 0.25 + 0.4 * landed });
      Object.assign(rear, { shoulder: mix(mix(-0.95, -1.1, tucked), -0.75, landed), elbow: mix(2.05, 0.12, landed), splay: 0.12 });
      break;
    }
    case "block":
      // Down behind its forearms, chin tucked in.
      pose.rise = -0.16;
      pose.turn = -0.2;
      pose.lean = 0.12;
      pose.nod = 0.22;
      for (const leg of pose.legs) Object.assign(leg, { hip: -0.45, knee: 0.9 });
      for (const arm of pose.arms) Object.assign(arm, { shoulder: -1.45, elbow: 2.35, splay: 0.02 });
      break;
    case "dodge":
      // Rolled into a ball, for going over.
      pose.turn = 0;
      pose.chestTurn = 0;
      pose.rise = -0.3;
      pose.lean = 0.75;
      pose.nod = 0.45;
      for (const leg of pose.legs) Object.assign(leg, { hip: -1.75, knee: 2.3 });
      for (const arm of pose.arms) Object.assign(arm, { shoulder: -1.05, elbow: 1.9, splay: 0.12 });
      break;
    case "hit": {
      // Its head goes one way and its arms the other, less and less as it comes round.
      const rocked = 1 - 0.55 * ease(0.05, 0.4, since);
      const side = anim.reel ?? 1;
      pose.rise = -0.04;
      pose.lean = -0.34 * rocked;
      pose.nod = -0.4 * rocked;
      pose.chestTurn = 0.3 + 0.55 * side * rocked;
      pose.headTurn = 0.7 * side * rocked;
      for (const leg of pose.legs) Object.assign(leg, { hip: -0.08, knee: 0.34 });
      for (const arm of pose.arms) Object.assign(arm, { shoulder: -0.45, elbow: 0.8, splay: 0.2 + 0.75 * rocked });
      break;
    }
    case "crush":
      // Seeing stars: slumped, swaying, arms hanging.
      pose.turn = 0;
      pose.chestTurn = 0.1 * Math.sin(since * 5);
      pose.headTurn = 0.35 * Math.sin(since * 7);
      pose.shift = 0.06 * Math.sin(since * 5);
      pose.lean = 0.34;
      pose.nod = 0.5;
      for (const leg of pose.legs) Object.assign(leg, { hip: -0.2, knee: 0.5 + 0.08 * Math.sin(since * 10), splay: 0.2 });
      for (const arm of pose.arms) Object.assign(arm, { shoulder: 0.1, elbow: 0.2, splay: 0.16 });
      break;
    case "air":
      // Off its feet and going over backwards, arms and legs flung out.
      pose.turn = 0;
      pose.chestTurn = 0;
      pose.headTurn = 0;
      pose.rise = 0;
      pose.recline = -1.15 * ease(0, 0.25, since);
      pose.lean = -0.1;
      pose.nod = -0.3;
      Object.assign(left, { hip: -0.55, knee: 0.5, splay: 0.32 });
      Object.assign(right, { hip: -0.15, knee: 0.75, splay: 0.28 });
      for (const arm of pose.arms) Object.assign(arm, { shoulder: -1.3, elbow: 0.35, splay: 1.05 });
      break;
    case "floor":
    case "down":
      // Flat out on the ice.
      pose.recline = -Math.PI / 2;
      pose.rise = flat;
      pose.turn = 0;
      pose.lean = 0;
      pose.chestTurn = 0;
      pose.headTurn = move === "down" ? 0.5 : 0;
      pose.nod = 0.1;
      Object.assign(left, { hip: 0.05, knee: 0.1, foot: -1.2, splay: 0.3 });
      Object.assign(right, { hip: -0.25, knee: 0.6, foot: -0.6, splay: 0.2 });
      for (const arm of pose.arms) Object.assign(arm, { shoulder: -0.3, elbow: 0.35, splay: 1.2 });
      break;
    case "rise": {
      // Rolling up off its back on to its feet.
      const up = ease(0, 0.38, since);
      pose.recline = (-Math.PI / 2) * (1 - up);
      pose.rise = mix(flat, -0.07, up);
      pose.turn = mix(0, -0.45, up);
      pose.lean = mix(0.5, 0.2, up);
      for (const leg of pose.legs) Object.assign(leg, { hip: mix(-1.1, -0.3, up), knee: mix(1.6, 0.6, up) });
      break;
    }
    case "win": {
      // Fists in the air, bouncing.
      const pump = Math.sin(since * 9);
      pose.rise = 0.07 * Math.abs(pump);
      pose.turn = 0;
      pose.lean = -0.1;
      pose.chestTurn = 0;
      pose.headTurn = 0;
      pose.nod = -0.2;
      for (const leg of pose.legs) Object.assign(leg, { hip: 0, knee: 0.1 + 0.2 * Math.max(0, -pump), splay: 0.2 });
      Object.assign(lead, { shoulder: -2.85 + 0.25 * pump, elbow: 0.3 + 0.5 * Math.max(0, pump), splay: 0.5 });
      Object.assign(rear, { shoulder: -2.85 - 0.25 * pump, elbow: 0.3 + 0.5 * Math.max(0, -pump), splay: 0.5 });
      break;
    }
  }
  return pose;
}

/** A pose part of the way from one to another, written into `out`: 0 is all `from`, 1 all `to`. */
export function mixPose(from: Pose, to: Pose, amount: number, out: Pose): Pose {
  out.rise = mix(from.rise, to.rise, amount);
  out.recline = mix(from.recline, to.recline, amount);
  out.shift = mix(from.shift, to.shift, amount);
  out.turn = mix(from.turn, to.turn, amount);
  out.lean = mix(from.lean, to.lean, amount);
  out.chestTurn = mix(from.chestTurn, to.chestTurn, amount);
  out.headTurn = mix(from.headTurn, to.headTurn, amount);
  out.nod = mix(from.nod, to.nod, amount);
  for (let side = 0; side < 2; side++) {
    const leg = out.legs[side];
    leg.hip = mix(from.legs[side].hip, to.legs[side].hip, amount);
    leg.knee = mix(from.legs[side].knee, to.legs[side].knee, amount);
    leg.foot = mix(from.legs[side].foot, to.legs[side].foot, amount);
    leg.splay = mix(from.legs[side].splay, to.legs[side].splay, amount);
    const arm = out.arms[side];
    arm.shoulder = mix(from.arms[side].shoulder, to.arms[side].shoulder, amount);
    arm.elbow = mix(from.arms[side].elbow, to.arms[side].elbow, amount);
    arm.splay = mix(from.arms[side].splay, to.arms[side].splay, amount);
  }
  return out;
}
