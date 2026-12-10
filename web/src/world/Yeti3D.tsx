/**
 * The yeti as a 3D figure, in the likeness of Lofi: tall and lanky, white fur with a ragged
 * outline, a pale face with heavy blue eyelids, a blue nose and wide blue lips, and blue ears,
 * hands and feet, all inside a thick dark line.
 *
 * Nothing is loaded from a file. The shapes, the painted face and the outline are made in
 * code (see yetiParts.ts), and the player's choice of fur, skin and hair only changes colours
 * and which tuft sits on top. How it stands, walks and runs is worked out each frame from its
 * speed (see gait.ts). The model stands on the origin and faces +z.
 */
import { useFrame } from "@react-three/fiber";
import { useRef } from "react";
import { AdditiveBlending, BackSide, CanvasTexture, Euler, Quaternion, SRGBColorSpace } from "three";
import type { BufferGeometry, Group, Material, Mesh } from "three";
import type { Look } from "../chain/types";
import type { Worn } from "../game/gear";
import { colours } from "../game/palette";
import {
  fightPose,
  gaitWeight,
  mixPose,
  newPose,
  PHONE_HOLD,
  phonePose,
  restPose,
  ridePose,
  stridesPerSecond,
  walkPose,
  type FightAnim,
  type PhoneHold,
  type Riding,
} from "./gait";
import type { RestKind } from "./seats";
import { CarriedBoard, JacketBody, JacketSleeve, Scarf } from "./wear";
import {
  BODY,
  FUR_GLOW,
  HEAD,
  HEAD_AT,
  INK_FUR,
  INK_SKIN,
  SKIN_GLOW,
  faceMaterial,
  setInkViewport,
  toon,
  yetiParts,
  type Detail,
} from "./yetiParts";

/** Model units to metres: the yeti stands a little over three metres tall. */
const MODEL_SCALE = 0.8;
// Kept between frames and shared by every yeti: working values for turning a phone to face its owner.
const carried = new Quaternion();
const facing = new Quaternion();
/** Turned round first, then tipped. */
const aim = new Euler(0, 0, 0, "YXZ");
/** Where the middle of a phone is from the middle of the hand that holds it: up the phone, and out from its back. */
const GRIP = { up: 0.16, out: 0.1 } as const;
/** The yeti's left (+x) and right (-x). Hands, feet and ears are mirrored for the right. */
const SIDES = [1, -1] as const;

type Props = {
  look: Look;
  hat?: number;
  /**
   * How fast the yeti is moving over the ground, in metres a second. Read every frame, so the
   * walk follows the movement without re-rendering.
   */
  speed: () => number;
  /** Overheated: low on chill. */
  hot?: boolean;
  /** Residents are drawn with coarser fur and fewer outlines than the player's own yeti. */
  detail?: Detail;
  /** Hold the walk at one point of its stride, from 0 to 1. Used by the model viewer. */
  stride?: number;
  /**
   * Set for a yeti that may be on a board: read every frame, it says what the rider is doing,
   * and the yeti takes up a riding stance in place of walking. Null while it is on its feet.
   */
  ride?: () => Riding | null;
  /** What it has on: a scarf, a jacket, and the board it carries on its back when not riding it. */
  wear?: Worn;
  /**
   * Set for a yeti that may sit or lie down: read every frame, it says what kind of rest it
   * is taking and how high off the floor, in metres, or null while it is on its feet.
   */
  rest?: () => { kind: RestKind; height: number } | null;
  /**
   * Set for a yeti in the ring: read every frame, it says what the fighter is doing and how
   * many seconds into it, and the yeti takes up a fighting stance in place of walking.
   */
  fight?: () => FightAnim;
  /**
   * Set for a yeti that has a phone: read every frame, it says whether the phone is out.
   * While it is, the yeti holds it up in one hand and looks down at it, standing, walking,
   * sitting or riding its board.
   */
  phone?: () => boolean;
  /** Read every frame: whether it is carrying something in both arms, held out in front of its chest. */
  carry?: () => boolean;
  /** Read every frame: whether it is eating a snow cone, held up to its mouth in its left hand. */
  eat?: () => boolean;
};

/** One part of the body, with its ink outline drawn behind it. */
function Piece({
  geometry,
  material,
  ink,
  shadow = false,
}: {
  geometry: BufferGeometry;
  material: Material;
  ink?: Material | false;
  shadow?: boolean;
}) {
  return (
    <>
      <mesh geometry={geometry} material={material} castShadow={shadow} />
      {ink && <mesh geometry={geometry} material={ink} />}
    </>
  );
}

type Joints = [Group | null, Group | null];
const noJoints = (): Joints => [null, null];

export function Yeti3D({
  look,
  hat = 0,
  speed,
  hot = false,
  detail = "full",
  stride,
  ride,
  rest,
  fight,
  phone,
  carry,
  eat,
  wear,
}: Props) {
  const parts = yetiParts(detail);
  const full = detail === "full";
  const tones = colours(look);
  const fur = toon(tones.fur, FUR_GLOW);
  const skin = toon(tones.skin, SKIN_GLOW);
  const eyesOpen = faceMaterial(look.skin, hot ? "hot" : "calm");
  // Only a yeti seen up close blinks, so the crowd does not need the extra texture.
  const eyesShut = full && !hot ? faceMaterial(look.skin, "blink") : eyesOpen;
  // A beanie or a crown covers the top of the head, so the hair is left off under one.
  const hair = hat === 1 || hat === 4 ? null : (parts.hair[look.tuft] ?? null);

  // The skeleton: hips, then chest and head; and for each side a hip, knee and ankle, and a
  // shoulder and elbow.
  const hips = useRef<Group>(null);
  const chest = useRef<Group>(null);
  const head = useRef<Group>(null);
  const face = useRef<Mesh>(null);
  const thighs = useRef<Joints>(noJoints());
  const knees = useRef<Joints>(noJoints());
  const ankles = useRef<Joints>(noJoints());
  const shoulders = useRef<Joints>(noJoints());
  const elbows = useRef<Joints>(noJoints());

  const pose = useRef(newPose());
  /** The speed the body is moving at, eased so that starting and stopping are not sudden. */
  const pace = useRef(0);
  /** How far through a stride it is. Each yeti starts somewhere different, so a crowd is not in step. */
  const through = useRef(Math.random());
  const breath = useRef(Math.random() * 10);
  const untilBlink = useRef(1 + Math.random() * 4);
  // The frame loop outlives renders, so it reads the latest values through a ref.
  const latest = useRef({ open: eyesOpen, shut: eyesShut, stride, ride, rest, fight, phone, carry, eat });
  latest.current = { open: eyesOpen, shut: eyesShut, stride, ride, rest, fight, phone, carry, eat };
  /** How far the cone is up at its mouth, from 0 to 1. */
  const eating = useRef(0);
  const cone = useRef<Group>(null);
  /** How far its arms are up round a load, from 0 to 1, eased like the phone. */
  const carrying = useRef(0);
  /** How far its phone is out, from 0 to 1, eased so that the arm comes up and goes down again. */
  const phoneOut = useRef(0);
  const handset = useRef<Group>(null);
  const hold = useRef<PhoneHold>({ ...PHONE_HOLD.upright });
  /** In a fight: the pose the body is in now, which chases the pose each move calls for. */
  const stance = useRef(newPose());
  /** What it is resting on, kept while it gets up again, and how far it has settled into it. */
  const resting = useRef<{ kind: RestKind; height: number } | null>(null);
  const settled = useRef(0);
  const atRest = useRef(newPose());
  const between = useRef(newPose());
  const mug = useRef<Group>(null);
  const phones = useRef<Group>(null);
  /** How far into a tuck a rider is, eased so that it folds down and stands up smoothly. */
  const crouch = useRef(0);
  /** How far into its riding stance it is, from 0 on its feet to 1 on the board. Not known before the first frame. */
  const mounted = useRef(-1);
  const riddenAs = useRef<Riding | null>(null);
  const onBoard = useRef(newPose());
  const stepping = useRef(newPose());
  /** The board on its back, which is not there while it is under its feet. */
  const stowed = useRef<Group>(null);

  useFrame((state, rawDelta) => {
    setInkViewport(state.size.width, state.size.height, state.viewport.dpr);
    const delta = Math.min(rawDelta, 0.05);

    pace.current += (speed() - pace.current) * (1 - Math.exp(-delta * 9));
    if (pace.current > 0.05) through.current = (through.current + stridesPerSecond(pace.current) * delta) % 1;
    const riding = latest.current.ride?.() ?? null;
    if (riding) {
      // It cannot tuck with a phone in its hand.
      const low = riding.tucked && phoneOut.current < 0.3;
      crouch.current += ((low ? 1 : 0) - crouch.current) * (1 - Math.exp(-delta * 7));
      riddenAs.current = riding;
    }
    // Getting on a board and off it again takes a moment: ease between walking and riding.
    if (mounted.current < 0) mounted.current = riding ? 1 : 0;
    mounted.current += ((riding ? 1 : 0) - mounted.current) * (1 - Math.exp(-delta * 11));
    let now = walkPose(latest.current.stride ?? through.current, pace.current, pose.current);
    if (riddenAs.current && mounted.current > 0.003) {
      const stance = ridePose(riddenAs.current, crouch.current, onBoard.current);
      now = mounted.current > 0.997 ? stance : mixPose(now, stance, mounted.current, stepping.current);
    }

    // In the ring, each move is eased into fast, so a blow snaps out without the limbs jumping.
    const fighting = latest.current.fight?.();
    if (fighting) {
      fightPose(fighting, now, atRest.current);
      // A spinning kick turns it right round. When the turn is done, the pose it is in is a
      // whole turn away from the one called for, though they look the same: step it round,
      // or it would unwind the spin.
      const turned = atRest.current.turn - stance.current.turn;
      if (Math.abs(turned) > Math.PI) stance.current.turn += Math.sign(turned) * Math.PI * 2;
      // Lying down and getting up are slower than a blow.
      const quick = fighting.move === "floor" || fighting.move === "down" || fighting.move === "rise" ? 12 : 26;
      now = mixPose(stance.current, atRest.current, 1 - Math.exp(-delta * quick), stance.current);
    }

    // Sitting or lying down: ease from standing into the pose, and back out of it.
    const seat = latest.current.rest?.() ?? null;
    if (seat) resting.current = seat;
    settled.current += ((seat ? 1 : 0) - settled.current) * (1 - Math.exp(-delta * 7));
    if (!seat && settled.current < 0.002) resting.current = null;
    const down = resting.current;
    if (down) {
      restPose(down.kind, down.height / MODEL_SCALE, atRest.current);
      const amount = settled.current * settled.current * (3 - 2 * settled.current);
      now = mixPose(now, atRest.current, amount, between.current);
    }
    const lying = down?.kind === "lie" && settled.current > 0.6;

    // With its phone out, its right hand holds it and it looks at it, whatever the rest of it
    // is doing (see phonePose).
    phoneOut.current += ((latest.current.phone?.() ? 1 : 0) - phoneOut.current) * (1 - Math.exp(-delta * 9));
    const held = fighting ? 0 : phoneOut.current * phoneOut.current * (3 - 2 * phoneOut.current);
    if (held > 0.01) phonePose(now, held, breath.current, hold.current, riding ? mounted.current : 0);

    // Carrying a load, both arms come up and forward to hold it, and it leans back a little
    // against the weight. The legs go on doing whatever they were doing.
    carrying.current += ((latest.current.carry?.() ? 1 : 0) - carrying.current) * (1 - Math.exp(-delta * 8));
    const laden = carrying.current;
    if (laden > 0.01) {
      for (const arm of now.arms) {
        arm.shoulder += (CARRY.shoulder - arm.shoulder) * laden;
        arm.elbow += (CARRY.elbow - arm.elbow) * laden;
        arm.splay += (CARRY.splay - arm.splay) * laden;
      }
      now.lean -= 0.07 * laden;
    }

    // Eating a snow cone, its left hand brings it up to its mouth and away again, a lick at a time.
    eating.current += ((latest.current.eat?.() ? 1 : 0) - eating.current) * (1 - Math.exp(-delta * 7));
    const munch = eating.current;
    if (munch > 0.01) {
      const lick = 0.5 + 0.5 * Math.sin(breath.current * 5.5);
      const arm = now.arms[0];
      arm.shoulder += (EAT.shoulder + lick * 0.22 - arm.shoulder) * munch;
      arm.elbow += (EAT.elbow - lick * 0.3 - arm.elbow) * munch;
      arm.splay += (EAT.splay - arm.splay) * munch;
      now.nod += 0.12 * munch * (1 - lick);
    }
    if (cone.current) {
      cone.current.visible = munch > 0.3;
      // Held upright, whatever the arm is doing.
      cone.current.rotation.x = -(now.recline + now.lean + now.arms[0].shoulder - now.arms[0].elbow);
    }

    // Standing still, the yeti breathes: the chest lifts a little and the head tips slowly.
    breath.current += delta;
    const still = 1 - gaitWeight(pace.current);
    const breathing = Math.sin(breath.current * 1.8) * still;

    hips.current?.position.set(now.shift, BODY.hipY + now.rise + breathing * 0.008, 0);
    hips.current?.rotation.set(now.recline, now.turn, 0);
    chest.current?.rotation.set(now.lean - breathing * 0.008, now.chestTurn, 0);
    head.current?.rotation.set(now.nod, now.headTurn, Math.sin(breath.current * 0.9) * 0.03 * still);
    SIDES.forEach((side, index) => {
      const leg = now.legs[index];
      const arm = now.arms[index];
      const thigh = thighs.current[index];
      const knee = knees.current[index];
      const ankle = ankles.current[index];
      const shoulder = shoulders.current[index];
      const elbow = elbows.current[index];
      // On a board the legs are swung apart, and the feet turned back to lie flat on it.
      // Stretched out in a chair they are swung in, to cross at the ankle.
      const apart = leg.splay * side;
      if (thigh) thigh.rotation.set(leg.hip, 0, apart);
      if (knee) knee.rotation.x = leg.knee;
      // The foot's tilt is measured against the ground, so take out the tilt of the shin
      // and of the body it hangs from.
      if (ankle) ankle.rotation.set(leg.foot - leg.hip - leg.knee - now.recline, 0, -apart);
      if (shoulder) shoulder.rotation.set(arm.shoulder + breathing * 0.012, 0, arm.splay * side);
      if (elbow) elbow.rotation.x = -arm.elbow;
    });

    // Blink: shut for a moment, then wait a few seconds before the next one.
    untilBlink.current -= delta;
    if (untilBlink.current < -0.13) untilBlink.current = 2.5 + Math.random() * 4;
    // Lying down its eyes are shut, unless it is looking at its phone.
    const shut = untilBlink.current < 0 || (lying && held < 0.5) || fighting?.move === "down" || fighting?.move === "floor";
    if (face.current) face.current.material = shut ? latest.current.shut : latest.current.open;

    // In an armchair it has a mug in its hand, held level whatever the arm is doing. Lying
    // down it has its headphones on.
    if (mug.current) {
      mug.current.visible = down?.kind === "lounge" && settled.current > 0.5;
      mug.current.rotation.x = -(now.recline + now.lean + now.arms[0].shoulder - now.arms[0].elbow);
    }
    if (phones.current) phones.current.visible = lying;
    // The board is off its back while it rides it, and put down while it sits or lies.
    if (stowed.current) stowed.current.visible = !riding && settled.current < 0.3;
    // The phone faces the eyes of whoever holds it, however the arm is bent: take out every
    // turn the body and the arm have given the hand, then turn it as the hold says.
    const [, shoulder] = shoulders.current;
    const [, elbow] = elbows.current;
    if (handset.current) {
      handset.current.visible = held > 0.3;
      if (handset.current.visible && hips.current && chest.current && shoulder && elbow) {
        carried
          .copy(hips.current.quaternion)
          .multiply(chest.current.quaternion)
          .multiply(shoulder.quaternion)
          .multiply(elbow.quaternion)
          .invert();
        handset.current.quaternion.copy(carried).multiply(facing.setFromEuler(aim.set(hold.current.tilt, hold.current.turn, 0)));
      }
    }
  });

  return (
    <group scale={MODEL_SCALE}>
      <group ref={hips} position={[0, BODY.hipY, 0]}>
        {SIDES.map((side, index) => (
          <group
            key={side}
            ref={(joint) => void (thighs.current[index] = joint)}
            position={[BODY.hipX * side, 0, 0]}
          >
            <group rotation={[0, 0, BODY.legSplay * side]}>
              <Piece geometry={parts.thigh} material={fur} ink={INK_FUR} shadow />
              <group ref={(joint) => void (knees.current[index] = joint)} position={[0, -BODY.thigh, 0]}>
                <group position={[0, BODY.overlap, 0]}>
                  <Piece geometry={parts.shin} material={fur} ink={INK_FUR} shadow />
                </group>
                <group ref={(joint) => void (ankles.current[index] = joint)} position={[0, -BODY.shin, 0]}>
                  <group
                    position={[0, -BODY.ankle, 0]}
                    rotation={[0, BODY.footTurn * side, 0]}
                    scale={[side, 1, 1]}
                  >
                    <Piece geometry={parts.foot} material={skin} ink={full && INK_SKIN} shadow />
                  </group>
                </group>
              </group>
            </group>
          </group>
        ))}

        <group ref={chest} position={[0, BODY.waistY - BODY.hipY, 0]}>
          <group position={[0, BODY.torsoTop - BODY.waistY, 0]}>
            <Piece geometry={parts.torso} material={fur} ink={INK_FUR} shadow />
          </group>
          {wear && wear.body > 0 && <JacketBody kind={wear.body} detail={detail} />}
          {wear && wear.neck > 0 && <Scarf kind={wear.neck} over={wear.body > 0} speed={speed} />}
          {wear && wear.board > 0 && (
            <group ref={stowed}>
              <CarriedBoard kind={wear.board} over={wear.body > 0} scale={1 / MODEL_SCALE} />
            </group>
          )}

          {SIDES.map((side, index) => (
            <group
              key={side}
              ref={(joint) => void (shoulders.current[index] = joint)}
              position={[BODY.shoulderX * side, BODY.shoulderY - BODY.waistY, 0]}
            >
              <Piece geometry={parts.upperArm} material={fur} ink={INK_FUR} shadow />
              {wear && wear.body > 0 && <JacketSleeve kind={wear.body} part="upper" detail={detail} />}
              <group ref={(joint) => void (elbows.current[index] = joint)} position={[0, -BODY.upperArm, 0]}>
                <group position={[0, BODY.overlap, 0]}>
                  <Piece geometry={parts.forearm} material={fur} ink={INK_FUR} shadow />
                </group>
                {wear && wear.body > 0 && <JacketSleeve kind={wear.body} part="lower" detail={detail} />}
                <group position={[0, -BODY.forearm - 0.08, 0.02]} scale={[side, 1, 1]}>
                  <Piece geometry={parts.hand} material={skin} ink={full && INK_SKIN} shadow />
                  {eat && index === 0 && (
                    <group ref={cone} visible={false} position={[0, -0.06, 0.12]}>
                      <mesh position={[0, 0.1, 0]} rotation={[Math.PI, 0, 0]}>
                        <coneGeometry args={[0.11, 0.3, 8]} />
                        <meshStandardMaterial color="#f2c08a" />
                      </mesh>
                      <mesh position={[0, 0.3, 0]}>
                        <sphereGeometry args={[0.14, 10, 8]} />
                        <meshStandardMaterial color="#ff8fb1" />
                      </mesh>
                    </group>
                  )}
                  {rest && index === 0 && (
                    <group ref={mug} visible={false} position={[0, -0.1, 0.1]}>
                      <Mug />
                    </group>
                  )}
                </group>
                {phone && index === 1 && (
                  // In the hand, and turned each frame to face its eyes. The hand is behind it
                  // and holds the lower half, so the phone is between the hand and the face.
                  <group ref={handset} visible={false} position={[0, -BODY.forearm - 0.12, 0.02]}>
                    <group position={[0, GRIP.up, -GRIP.out]}>
                      <Handset />
                    </group>
                  </group>
                )}
              </group>
            </group>
          ))}

          <group ref={head} position={[HEAD_AT[0], HEAD_AT[1] - BODY.waistY, HEAD_AT[2]]}>
            <Piece geometry={parts.head} material={fur} ink={INK_FUR} shadow />
            <mesh ref={face} geometry={parts.face} material={eyesOpen} />
            {SIDES.map((side) => (
              <group
                key={side}
                position={[HEAD.a * 0.97 * side, 0.05, -0.03]}
                rotation={[0, -0.35 * side, 0]}
                scale={[side, 1, 1]}
              >
                <Piece geometry={parts.ear} material={skin} ink={full && INK_SKIN} />
                {full && <mesh geometry={parts.earFold} material={toon(tones.dark, SKIN_GLOW)} />}
              </group>
            ))}
            {hair && <Piece geometry={hair} material={toon(tones.shade, SKIN_GLOW)} ink={full && INK_SKIN} />}
            {/* The hats were cut for a bigger head. */}
            <group scale={0.74}>
              <Hat hat={hat} />
            </group>
            {/* headphones for lying down in, unless it is wearing some already, or a crown */}
            {rest && hat !== 2 && hat !== 4 && (
              <group ref={phones} visible={false} scale={0.74}>
                <Hat hat={2} />
              </group>
            )}
          </group>
        </group>
      </group>
    </group>
  );
}

/** How the left arm holds a snow cone up to the mouth. */
const EAT = { shoulder: -0.98, elbow: 2.15, splay: -0.3 };

/** How the arms are held round a load: upper arms forward, forearms level, hands a little in. */
const CARRY = { shoulder: -0.62, elbow: 0.95, splay: 0.1 };

/** How wide, tall and thick a yeti's phone is. It is a big phone: it has big hands. */
const PHONE = { wide: 0.4, tall: 0.7, thick: 0.06 } as const;
/** The tiles on its home screen, in the colours of the ones on the player's own phone. */
const TILES = ["#4da2ff", "#ffb35c", "#63e6c4", "#b7a8ff", "#7fd8ff", "#5b8cff", "#5fe0d0", "#63dcc0", "#ff9ab8"];

const painted: { screen?: CanvasTexture; glow?: CanvasTexture } = {};

/** What a yeti's phone is showing: the home screen of the player's own, drawn small. Made once. */
function phoneScreen(): CanvasTexture {
  if (painted.screen) return painted.screen;
  const canvas = document.createElement("canvas");
  canvas.width = 96;
  canvas.height = 168;
  const pen = canvas.getContext("2d");
  if (pen) {
    // Lit up bright, so that from across a room it reads as a screen that is on.
    const light = pen.createLinearGradient(0, 0, 0, canvas.height);
    light.addColorStop(0, "#f4faff");
    light.addColorStop(1, "#bfe1ff");
    pen.fillStyle = light;
    pen.fillRect(0, 0, canvas.width, canvas.height);
    // The time until the Thaw in big figures, a line under it, and a notice.
    pen.fillStyle = "#12244a";
    pen.fillRect(10, 16, 46, 15);
    pen.fillStyle = "rgba(18, 36, 74, 0.45)";
    pen.fillRect(10, 36, 58, 5);
    pen.fillStyle = "rgba(18, 36, 74, 0.16)";
    pen.fillRect(8, 49, 80, 19);
    TILES.forEach((tone, index) => {
      pen.fillStyle = tone;
      pen.beginPath();
      pen.roundRect(9 + (index % 4) * 20.5, 78 + Math.floor(index / 4) * 27, 16, 16, 5);
      pen.fill();
    });
  }
  painted.screen = new CanvasTexture(canvas);
  painted.screen.colorSpace = SRGBColorSpace;
  return painted.screen;
}

/** The light a lit screen throws: bright in the middle and fading to nothing. Made once. */
function screenGlow(): CanvasTexture {
  if (painted.glow) return painted.glow;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const pen = canvas.getContext("2d");
  if (pen) {
    const fade = pen.createRadialGradient(32, 32, 0, 32, 32, 32);
    fade.addColorStop(0, "rgba(255, 255, 255, 0.85)");
    fade.addColorStop(0.4, "rgba(255, 255, 255, 0.28)");
    fade.addColorStop(1, "rgba(255, 255, 255, 0)");
    pen.fillStyle = fade;
    pen.fillRect(0, 0, 64, 64);
  }
  painted.glow = new CanvasTexture(canvas);
  return painted.glow;
}

/**
 * A yeti's phone, standing upright with its screen to the back (-z), which is toward whoever
 * holds it: a pink case inside a dark line like the yeti's own, a lit screen showing its home
 * screen, a camera on the back, and the glow of the screen on whatever is near it.
 */
function Handset() {
  const { wide, tall, thick } = PHONE;
  const front = -thick / 2;
  const back = thick / 2;
  return (
    <group>
      {/* the dark line round it: a slightly bigger box, seen from the inside */}
      <mesh scale={[1.12, 1.07, 1.7]}>
        <boxGeometry args={[wide, tall, thick]} />
        <meshBasicMaterial color="#0b1730" side={BackSide} />
      </mesh>
      <mesh castShadow>
        <boxGeometry args={[wide, tall, thick]} />
        <meshToonMaterial color="#ff5d8f" />
      </mesh>

      {/* the glass, and the screen lit up in the middle of it */}
      <mesh position={[0, 0, front - 0.003]} rotation={[0, Math.PI, 0]}>
        <planeGeometry args={[wide - 0.035, tall - 0.035]} />
        <meshBasicMaterial color="#0b1730" />
      </mesh>
      <mesh position={[0, 0, front - 0.006]} rotation={[0, Math.PI, 0]}>
        <planeGeometry args={[wide - 0.08, tall - 0.1]} />
        <meshBasicMaterial map={phoneScreen()} toneMapped={false} />
      </mesh>

      {/* on the back: the camera, two lenses on a dark island, and a pale spot for a badge */}
      <mesh position={[wide / 2 - 0.12, tall / 2 - 0.13, back + 0.008]}>
        <boxGeometry args={[0.16, 0.18, 0.016]} />
        <meshToonMaterial color="#1d2b4a" />
      </mesh>
      {[0.045, -0.04].map((up) => (
        <mesh key={up} position={[wide / 2 - 0.12, tall / 2 - 0.13 + up, back + 0.018]}>
          <circleGeometry args={[0.032, 12]} />
          <meshBasicMaterial color="#9fdcff" toneMapped={false} />
        </mesh>
      ))}
      <mesh position={[0, -0.06, back + 0.002]}>
        <circleGeometry args={[0.055, 14]} />
        <meshBasicMaterial color="#ffd9e6" />
      </mesh>

      {/* the glow, on the side the screen is on */}
      <sprite position={[0, 0, front - 0.1]} scale={[1.15, 1.15, 1]}>
        <spriteMaterial
          map={screenGlow()}
          color="#9fd4ff"
          transparent
          opacity={0.5}
          blending={AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </sprite>
    </group>
  );
}

/** A mug of something hot, for a yeti with its feet up. */
function Mug() {
  return (
    <group>
      <mesh>
        <cylinderGeometry args={[0.13, 0.11, 0.24, 10]} />
        <meshToonMaterial color="#ff8a5b" />
      </mesh>
      <mesh position={[0, 0.115, 0]}>
        <cylinderGeometry args={[0.11, 0.11, 0.02, 10]} />
        <meshToonMaterial color="#5a3a26" />
      </mesh>
      <mesh position={[0.15, 0, 0]}>
        <torusGeometry args={[0.07, 0.022, 6, 10]} />
        <meshToonMaterial color="#ffb38f" />
      </mesh>
    </group>
  );
}

/** Hats sit on the head, so positions here are relative to the middle of the head. */
function Hat({ hat }: { hat: number }) {
  if (hat === 1) {
    // Beanie
    return (
      <group position={[0, 0.14, 0]}>
        <mesh scale={[1, 0.86, 1]}>
          <sphereGeometry args={[0.56, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2]} />
          <meshToonMaterial color="#ff8a5b" />
        </mesh>
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.54, 0.08, 6, 16]} />
          <meshToonMaterial color="#ffb38f" />
        </mesh>
        <mesh position={[0, 0.54, 0]}>
          <sphereGeometry args={[0.14, 8, 6]} />
          <meshToonMaterial color="#ffd9c7" />
        </mesh>
      </group>
    );
  }
  if (hat === 2) {
    // Headphones
    return (
      <group>
        <mesh>
          <torusGeometry args={[0.6, 0.055, 6, 18, Math.PI]} />
          <meshToonMaterial color="#1d2b4a" />
        </mesh>
        {[-0.6, 0.6].map((x) => (
          <mesh key={x} position={[x, -0.03, 0]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.2, 0.2, 0.16, 12]} />
            <meshToonMaterial color="#ff5d8f" />
          </mesh>
        ))}
      </group>
    );
  }
  if (hat === 3) {
    // Goggles pushed up on the forehead
    return (
      <group position={[0, 0.41, 0.36]} rotation={[-0.75, 0, 0]}>
        {[-0.17, 0.17].map((x) => (
          <mesh key={x} position={[x, 0, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.14, 0.14, 0.12, 12]} />
            <meshToonMaterial color="#ffd166" />
          </mesh>
        ))}
        <mesh position={[0, 0, -0.07]}>
          <boxGeometry args={[0.72, 0.1, 0.05]} />
          <meshToonMaterial color="#1d2b4a" />
        </mesh>
      </group>
    );
  }
  if (hat === 4) {
    // Ice crown
    return (
      <group position={[0, 0.44, 0]}>
        {[0, 1, 2, 3, 4, 5].map((index) => {
          const angle = (index / 6) * Math.PI * 2;
          return (
            <mesh key={index} position={[Math.sin(angle) * 0.36, 0.14, Math.cos(angle) * 0.36]}>
              <coneGeometry args={[0.1, 0.42, 4]} />
              <meshStandardMaterial color="#bfeaff" emissive="#5fc8ff" emissiveIntensity={0.7} flatShading />
            </mesh>
          );
        })}
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.36, 0.06, 6, 16]} />
          <meshToonMaterial color="#9fdcff" />
        </mesh>
      </group>
    );
  }
  return null;
}
