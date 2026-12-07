/**
 * The ice ring: a round slab of ice out on the water, where two yetis fight the best of
 * three rounds.
 *
 * The rules are in game/kombat.ts and the bout's state in kombatState.ts. This draws the
 * ring, reads the player's keys, steps the bout and moves the two figures. It is also where a
 * blow is made to feel like one. The rules only say that something happened and how hard;
 * everything a player sees and hears of it is here: the instant everything stops as a blow
 * lands, the camera jolting, the word that bursts out of it, the shards of ice, the ring that
 * spreads across the floor, the thump, the crowd.
 *
 * The camera stands side on to the two fighters, as far back as it takes to keep both in the
 * picture, and goes round with them as they circle, so left and right on the keys always
 * mean left and right on the screen.
 */
import { Html } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import * as THREE from "three";
import type { Look } from "../chain/types";
import type { Worn } from "../game/gear";
import { RING, noInput, rivalInput, stepBout, type Fighter, type Happening } from "../game/kombat";
import { LIT, PAINTED, merged, part, type Vec3 } from "./instanced";
import { kombat } from "./kombatState";
import { NameTag } from "./labels";
import { sfx, wake } from "./sfx";
import { keys } from "./state";
import { Yeti3D } from "./Yeti3D";

export type BoutSetup = {
  /** What the bout's chances are drawn from. */
  seed: number;
  rival: { name: string; look: Look; hat: number; skill: number };
};

const TURN = Math.PI * 2;
const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
const smooth = (value: number) => {
  const t = clamp01(value);
  return t * t * (3 - 2 * t);
};

/** The same scatter every time. */
function scatter(seed: number) {
  let state = seed;
  return () => (state = (state * 16807) % 2147483647) / 2147483647;
}

const HATS = ["#e5484d", "#4da2ff", "#ffd166", "#63dcc0", "#a99bff"];

/** The floes that lie round the ring, and the lamps along its edge. */
function floes(): THREE.BufferGeometry {
  const random = scatter(4242);
  const parts: THREE.BufferGeometry[] = [];
  for (let index = 0; index < 34; index++) {
    const angle = random() * Math.PI * 2;
    const out = RING + 3.5 + random() * 40;
    const wide = 1.6 + random() * 3.8;
    parts.push(
      part(
        new THREE.CylinderGeometry(wide, wide * 0.9, 0.5, 6 + (index % 3)),
        index % 2 ? "#dbe9fa" : "#c9def5",
        [Math.sin(angle) * out, -0.95, Math.cos(angle) * out],
        [0, random() * 3, 0],
      ),
    );
  }
  for (let post = 0; post < 16; post++) {
    const angle = (post / 16) * Math.PI * 2;
    parts.push(part(new THREE.CylinderGeometry(0.16, 0.22, 0.7, 7), "#2a3b5c", [Math.sin(angle) * (RING - 0.2), 0.35, Math.cos(angle) * (RING - 0.2)]));
  }
  return merged(parts);
}

/** The snowmen that have come to watch, each on a floe of its own. They jump when something lands. */
function crowd(): THREE.BufferGeometry {
  const random = scatter(977);
  const parts: THREE.BufferGeometry[] = [];
  const ball = (radius: number, colour: string, at: Vec3) => part(new THREE.SphereGeometry(radius, 12, 8), colour, at, undefined, undefined, true);
  for (let index = 0; index < 26; index++) {
    const angle = (index / 26) * Math.PI * 2 + random() * 0.2;
    const out = RING + 13 + random() * 8;
    const x = Math.sin(angle) * out;
    const z = Math.cos(angle) * out;
    parts.push(ball(0.8, "#f4faff", [x, 0.1, z]));
    parts.push(ball(0.58, "#f4faff", [x, 1.15, z]));
    parts.push(ball(0.4, "#f4faff", [x, 1.92, z]));
    parts.push(part(new THREE.ConeGeometry(0.08, 0.36, 5), "#ff8a5b", [x - Math.sin(angle) * 0.5, 1.92, z - Math.cos(angle) * 0.5], [Math.PI / 2, 0, 0]));
    parts.push(part(new THREE.CylinderGeometry(0.3, 0.3, 0.3, 8), HATS[index % HATS.length], [x, 2.38, z]));
    // arms up
    for (const side of [-1, 1]) {
      parts.push(
        part(new THREE.CylinderGeometry(0.035, 0.035, 0.9, 4), "#553625", [x + Math.cos(angle) * side * 0.75, 1.55, z - Math.sin(angle) * side * 0.75], [
          0,
          0,
          side * 0.9 * Math.cos(angle),
        ]),
      );
    }
  }
  return merged(parts);
}

/** A star of cracks, for where an Avalanche has come down. */
function cracks(): THREE.BufferGeometry {
  const shapes: THREE.BufferGeometry[] = [];
  for (let arm = 0; arm < 7; arm++) {
    const shape = new THREE.PlaneGeometry(0.09 + (arm % 3) * 0.04, 2.2 + (arm % 4) * 0.7);
    shape.translate(0, 1.2 + (arm % 4) * 0.3, 0);
    shape.rotateZ((arm / 7) * TURN + (arm % 2) * 0.2);
    shape.rotateX(-Math.PI / 2);
    shapes.push(shape);
  }
  return merged(shapes.map((shape) => part(shape, "#ffffff", [0, 0, 0], undefined, undefined, true)));
}

const FLOES = floes();
const CROWD = crowd();
const CRACKS = cracks();
const ICE_TOP = new THREE.MeshStandardMaterial({ color: "#d3ecfb", roughness: 0.2, metalness: 0.05 });
const ICE_SIDE = new THREE.MeshStandardMaterial({ color: "#8fc3ea", roughness: 0.35 });
const LINE = new THREE.MeshBasicMaterial({ color: "#3f8fe0", transparent: true, opacity: 0.75 });
const WATER = new THREE.MeshStandardMaterial({ color: "#0c2452", roughness: 0.25, metalness: 0.2 });
const SNOWBALL = new THREE.MeshStandardMaterial({ color: "#f4faff", roughness: 0.9 });
/** The flash of a blow adds its light to whatever is behind it, so it reads as a flash and not as a bubble. */
const FLASH = new THREE.MeshBasicMaterial({
  color: "#fff6d8",
  transparent: true,
  toneMapped: false,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
});
const SHARDS = new THREE.MeshBasicMaterial({ toneMapped: false });
const SHARD = new THREE.IcosahedronGeometry(1, 0);
const WAVE = new THREE.RingGeometry(0.82, 1, 44).rotateX(-Math.PI / 2);
const GLOBE = new THREE.SphereGeometry(1, 10, 8);

/** The slab, the lines on it, the lamps round its edge, and the water it floats on. */
function Ring() {
  return (
    <>
      <mesh position={[0, -0.6, 0]} material={[ICE_SIDE, ICE_TOP, ICE_SIDE]} receiveShadow>
        <cylinderGeometry args={[RING, RING - 0.8, 1.2, 64]} />
      </mesh>
      <mesh position={[0, 0.012, 0]} rotation={[-Math.PI / 2, 0, 0]} material={LINE}>
        <ringGeometry args={[RING - 1.15, RING - 0.85, 64]} />
      </mesh>
      {[2.4, 6.2].map((radius) => (
        <mesh key={radius} position={[0, 0.012, 0]} rotation={[-Math.PI / 2, 0, 0]} material={LINE}>
          <ringGeometry args={[radius, radius + 0.14, 48]} />
        </mesh>
      ))}
      {[0, 1, 2].map((arm) => (
        <mesh key={arm} position={[0, 0.012, 0]} rotation={[-Math.PI / 2, 0, (arm * Math.PI) / 3]} material={LINE}>
          <planeGeometry args={[4.2, 0.12]} />
        </mesh>
      ))}
      <mesh position={[0, -1.1, 0]} rotation={[-Math.PI / 2, 0, 0]} material={WATER}>
        <circleGeometry args={[460, 40]} />
      </mesh>
      <mesh geometry={FLOES} material={PAINTED} />
      {Array.from({ length: 16 }, (_, post) => {
        const angle = (post / 16) * TURN;
        return (
          <mesh
            key={post}
            geometry={GLOBE}
            material={LIT}
            position={[Math.sin(angle) * (RING - 0.2), 0.86, Math.cos(angle) * (RING - 0.2)]}
            scale={0.22}
          />
        );
      })}
      <pointLight position={[0, 12, 0]} color="#fff1d6" intensity={520} distance={60} decay={2} />
    </>
  );
}

/** How a figure is turned over and lifted by what it is doing: a turn forward, a turn sideways, and a height. */
function flips(fighter: Fighter): [number, number, number] {
  const { move, since } = fighter;
  if (move === "dodge") {
    // A flip is a roll forward or back, or a cartwheel, according to which way it goes.
    const through = smooth(since / 0.38);
    const along = fighter.dodgeX * Math.sin(fighter.facing) + fighter.dodgeZ * Math.cos(fighter.facing);
    const across = fighter.dodgeX * Math.cos(fighter.facing) - fighter.dodgeZ * Math.sin(fighter.facing);
    const hop = 0.6 * Math.sin(Math.PI * through);
    return Math.abs(along) >= Math.abs(across) ? [Math.sign(along) * TURN * through, 0, hop] : [0, -Math.sign(across) * TURN * through, hop];
  }
  if (move === "slam") return [TURN * smooth((since - 0.1) / 0.5), 0, 0];
  if (move === "fly") return [0, 0, 1.15 * Math.sin(Math.PI * clamp01(since / 0.5))];
  if (move === "upper") return [0, 0, 0.34 * Math.sin(Math.PI * clamp01((since - 0.1) / 0.4))];
  // Knocked out, it goes right over backwards before it comes down.
  if (move === "air" && fighter.beaten) return [-TURN * clamp01(since / 0.78), 0, 0];
  if (move === "win") {
    const through = clamp01((since - 0.22) / 0.6);
    return [-TURN * smooth(through), 0, 1.5 * Math.sin(Math.PI * through)];
  }
  return [0, 0, 0];
}

const MOST_BALLS = 4;
const MOST_SHARDS = 200;
const MOST_WAVES = 5;

/** The words that burst out of a blow, by how hard it was. */
const WORDS = [
  ["POW!", "BAP!", "TOK!", "BIFF!"],
  ["BAM!", "WHACK!", "THWACK!", "SMACK!"],
  ["WHAM!", "KA-POW!", "CRACK!", "BOOM!"],
];

type Burst = { id: number; text: string; at: Vec3; tone: string; tilt: number };

/** Steps the bout and draws what moves in it. */
function Fight({ setup, me }: { setup: BoutSetup; me: { name: string; look: Look; hat: number; wear?: Worn } }) {
  const camera = useThree((state) => state.camera) as THREE.PerspectiveCamera;
  const figures = useRef<(THREE.Group | null)[]>([null, null]);
  const tumblers = useRef<(THREE.Group | null)[]>([null, null]);
  const bodies = useRef<(THREE.Group | null)[]>([null, null]);
  const shadows = useRef<(THREE.Mesh | null)[]>([null, null]);
  const balls = useRef<(THREE.Mesh | null)[]>([]);
  const waves = useRef<(THREE.Mesh | null)[]>([]);
  const shards = useRef<THREE.InstancedMesh>(null);
  const flash = useRef<THREE.Mesh>(null);
  const glare = useRef<THREE.PointLight>(null);
  const watchers = useRef<THREE.Mesh>(null);
  const crack = useRef<THREE.Mesh>(null);
  /** What the player has asked for since the bout last moved on. Blows are asked for once; a block is held. */
  const asked = useRef(noInput());
  const eye = useMemo(() => new THREE.Vector3(), []);
  const aim = useMemo(() => new THREE.Vector3(), []);
  const ahead = useMemo(() => new THREE.Vector3(), []);
  const brush = useMemo(() => new THREE.Object3D(), []);
  const paint = useMemo(() => new THREE.Color(), []);
  const settled = useRef(false);
  const [bursts, setBursts] = useState<Burst[]>([]);

  /** Everything about how the fight feels that is not in its rules. */
  const feel = useRef({
    /** Seconds for which everything stands still, as a blow lands. */
    freeze: 0,
    /** Seconds of slow motion left, after a knockout. */
    slow: 0,
    /** How hard the camera is being shaken, and how far it has been punched in. */
    shake: 0,
    punch: 0,
    /** How much each figure is squashed by the blow it has just taken. */
    squash: [0, 0],
    /** How worked up the crowd is. */
    cheer: 0,
    flash: 0,
    flashAt: [0, 2, 0] as Vec3,
    crack: 0,
    phase: "",
    count: 0,
    time: 0,
  });
  const bits = useMemo(
    () => ({
      at: new Float32Array(MOST_SHARDS * 3),
      going: new Float32Array(MOST_SHARDS * 3),
      left: new Float32Array(MOST_SHARDS),
      span: new Float32Array(MOST_SHARDS),
      size: new Float32Array(MOST_SHARDS),
      next: 0,
    }),
    [],
  );
  const rings = useMemo(() => Array.from({ length: MOST_WAVES }, () => ({ left: 0, span: 1, wide: 1, x: 0, z: 0 })), []);
  const waveMaterials = useMemo(
    () => Array.from({ length: MOST_WAVES }, () => new THREE.MeshBasicMaterial({ color: "#eaf6ff", transparent: true, depthWrite: false, toneMapped: false })),
    [],
  );
  const crackMaterial = useMemo(() => new THREE.MeshBasicMaterial({ color: "#2d6fc0", transparent: true, opacity: 0, depthWrite: false }), []);

  /** Throw out a spray of shards from a point. */
  const spray = (at: Vec3, count: number, speed: number, colours: string[], up = 1) => {
    const mesh = shards.current;
    if (!mesh) return;
    for (let made = 0; made < count; made++) {
      const index = bits.next++ % MOST_SHARDS;
      const round = Math.random() * TURN;
      const rise = Math.random() * 0.9 + 0.1 * up;
      const fast = speed * (0.35 + Math.random() * 0.75);
      bits.at.set(at, index * 3);
      bits.going.set([Math.cos(round) * fast * (1 - rise * 0.5), rise * fast * up, Math.sin(round) * fast * (1 - rise * 0.5)], index * 3);
      bits.left[index] = bits.span[index] = 0.3 + Math.random() * 0.5;
      bits.size[index] = 0.07 + Math.random() * 0.15;
      mesh.setColorAt(index, paint.set(colours[made % colours.length]));
    }
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  };
  /** Send a ring spreading across the ice. */
  const ripple = (x: number, z: number, wide: number, span: number) => {
    const ring = rings.reduce((oldest, candidate) => (candidate.left < oldest.left ? candidate : oldest));
    Object.assign(ring, { left: span, span, wide, x, z });
  };
  /** Burst a word out of a point. */
  const shout = (text: string, at: Vec3, tone: string) => {
    const id = performance.now() + Math.random();
    setBursts((before) => [...before.slice(-5), { id, text, at, tone, tilt: (Math.random() - 0.5) * 26 }]);
    // It is taken away as its flourish ends (see the `pow` styles).
    setTimeout(() => setBursts((before) => before.filter((burst) => burst.id !== id)), tone === "huge" ? 1500 : 800);
  };

  /** Make something of what the rules say has happened. */
  const react = (event: Happening) => {
    const now = feel.current;
    const at: Vec3 = [event.x, event.y, event.z];
    switch (event.kind) {
      case "swing":
        sfx.swing(event.power);
        break;
      case "hit": {
        const weight = event.power < 0.4 ? 0 : event.power < 0.7 ? 1 : 2;
        now.freeze = Math.max(now.freeze, 0.045 + 0.085 * event.power);
        now.shake = Math.max(now.shake, 0.1 + 0.5 * event.power);
        now.punch = Math.max(now.punch, 5 * event.power);
        now.squash[event.by] = 1;
        now.cheer = Math.min(1, now.cheer + 0.14 + 0.3 * event.power);
        now.flash = 0.5 + 0.5 * event.power;
        now.flashAt = at;
        spray(at, Math.round(8 + 22 * event.power), 4 + 7 * event.power, ["#ffffff", "#ffd166", "#bfeaff"]);
        if (weight === 2) ripple(event.x, event.z, 4.5, 0.4);
        const words = WORDS[weight];
        shout(words[Math.floor(Math.random() * words.length)], at, ["small", "mid", "big"][weight]);
        sfx.hit(event.power);
        if (weight === 2) sfx.cheer(0.5);
        break;
      }
      case "block":
        now.shake = Math.max(now.shake, 0.08);
        now.flash = 0.35;
        now.flashAt = at;
        spray(at, 7, 4, ["#a99bff", "#dcd6ff"]);
        sfx.block();
        break;
      case "break":
        now.shake = Math.max(now.shake, 0.3);
        spray(at, 22, 7, ["#a99bff", "#ffffff"]);
        shout("GUARD CRUSH!", at, "cold");
        sfx.crush();
        break;
      case "land":
        now.shake = Math.max(now.shake, 0.22 * event.power);
        spray([event.x, 0.15, event.z], 12, 3.5, ["#ffffff", "#dbe9fa"], 0.5);
        ripple(event.x, event.z, 2.6, 0.32);
        sfx.land(event.power);
        break;
      case "knockout":
        // Everything stops, then goes on slowly while it sails through the air.
        now.freeze = 0.2;
        now.slow = 1.25;
        now.shake = 0.9;
        now.punch = 9;
        now.squash[event.by] = 1;
        now.cheer = 1;
        now.flash = 1;
        now.flashAt = at;
        spray(at, 56, 12, ["#ffffff", "#ffd166", "#ff8fb1", "#7fd8ff"]);
        ripple(event.x, event.z, 7, 0.6);
        shout("K.O.!", at, "huge");
        sfx.hit(1);
        sfx.knockout();
        break;
      case "throw":
        sfx.throwing();
        break;
      case "splat":
        spray(at, 22, 5, ["#ffffff", "#eaf6ff"]);
        shout("SPLAT!", at, "cold");
        sfx.splat();
        break;
      case "leap":
        spray([event.x, 0.15, event.z], 16, 4, ["#ffffff", "#dbe9fa"], 0.4);
        ripple(event.x, event.z, 3, 0.35);
        sfx.leap();
        break;
      case "slam":
        now.freeze = 0.12;
        now.shake = 1.1;
        now.punch = 8;
        now.cheer = 1;
        now.crack = 1;
        if (crack.current) crack.current.position.set(event.x, 0.02, event.z);
        spray([event.x, 0.2, event.z], 80, 11, ["#ffffff", "#bfeaff", "#7fd8ff"]);
        ripple(event.x, event.z, 9, 0.55);
        ripple(event.x, event.z, 5, 0.38);
        shout("AVALANCHE!", [event.x, 2.4, event.z], "huge");
        sfx.slam();
        sfx.cheer(0.8);
        break;
      case "splash":
        now.shake = Math.max(now.shake, 0.4);
        now.cheer = 1;
        spray([event.x, -0.6, event.z], 60, 9, ["#7fd8ff", "#ffffff", "#4da2ff"]);
        shout("SPLASH!", [event.x, 1.2, event.z], "cold");
        sfx.splash();
        sfx.cheer(0.8);
        break;
      case "bell":
        sfx.bell();
        break;
    }
  };

  useEffect(() => {
    const press = (down: boolean) => (event: KeyboardEvent) => {
      const input = asked.current;
      // The first key pressed is what lets the ring make a noise.
      if (down) wake();
      if (event.code === "KeyL" || event.code === "ShiftLeft" || event.code === "ShiftRight") input.block = down;
      else if (down && !event.repeat) {
        if (event.code === "KeyJ") input.punch = true;
        else if (event.code === "KeyK") input.kick = true;
        else if (event.code === "KeyU") input.throw = true;
        else if (event.code === "KeyI") input.slam = true;
        else if (event.code === "Space") input.dodge = true;
        else return;
      } else return;
      event.preventDefault();
    };
    const down = press(true);
    const up = press(false);
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, []);

  // Give the camera back as it was found.
  useEffect(() => {
    const fov = camera.fov;
    return () => {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    };
  }, [camera]);

  useFrame((_, rawDelta) => {
    const delta = Math.min(rawDelta, 0.05);
    const { bout } = kombat;
    const now = feel.current;
    now.time += delta;

    // The walking keys are read against the camera: up is away from it, right is to its right.
    camera.getWorldDirection(ahead);
    const flat = Math.hypot(ahead.x, ahead.z) || 1;
    const fx = ahead.x / flat;
    const fz = ahead.z / flat;
    const strafe = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
    const forward = (keys.up ? 1 : 0) - (keys.down ? 1 : 0);
    const input = asked.current;
    input.x = -fz * strafe + fx * forward;
    input.z = fx * strafe + fz * forward;

    // Time stands still for an instant when a blow lands, and runs slow after a knockout.
    let step = delta;
    if (now.freeze > 0) {
      now.freeze -= delta;
      step = 0;
    } else if (now.slow > 0) {
      now.slow -= delta;
      step = delta * 0.27;
    }
    if (step > 0) {
      stepBout(bout, [input, rivalInput(bout, 1, kombat.skill, step)], step);
      Object.assign(input, { punch: false, kick: false, dodge: false, throw: false, slam: false });
    }
    for (const event of bout.events) react(event);
    bout.events.length = 0;
    // A drum as each round is called.
    if (bout.phase !== now.phase) {
      now.phase = bout.phase;
      if (bout.phase === "ready") sfx.drum();
    }

    bout.fighters.forEach((fighter, index) => {
      const figure = figures.current[index];
      if (!figure) return;
      const [pitch, roll, hop] = flips(fighter);
      // Over the edge, it drops into the water.
      const fall = fighter.out ? Math.min(4, fighter.since * fighter.since * 7) : 0;
      figure.position.set(fighter.x, fighter.y + hop - fall, fighter.z);
      figure.rotation.y = fighter.facing;
      tumblers.current[index]?.rotation.set(pitch, 0, roll);
      // A blow squashes it for a moment.
      now.squash[index] = Math.max(0, now.squash[index] - delta * 7);
      const squash = now.squash[index];
      bodies.current[index]?.scale.set(1 + 0.18 * squash, 1 - 0.15 * squash, 1 + 0.18 * squash);
      const shadow = shadows.current[index];
      if (shadow) {
        shadow.position.set(fighter.x, 0.02, fighter.z);
        shadow.visible = !fighter.out;
        shadow.scale.setScalar(Math.max(0.4, 1 - (fighter.y + hop) * 0.13));
      }
    });

    for (let index = 0; index < MOST_BALLS; index++) {
      const mesh = balls.current[index];
      const ball = bout.balls[index];
      if (!mesh) continue;
      mesh.visible = ball !== undefined;
      if (ball) {
        mesh.position.set(ball.x, 1.9, ball.z);
        mesh.rotation.x += delta * 14;
      }
    }

    // Shards fly, fall and bounce once on the ice.
    const mesh = shards.current;
    if (mesh) {
      for (let index = 0; index < MOST_SHARDS; index++) {
        const at = index * 3;
        if (bits.left[index] > 0) {
          bits.left[index] -= delta;
          bits.going[at + 1] -= 16 * delta;
          bits.at[at] += bits.going[at] * delta;
          bits.at[at + 1] += bits.going[at + 1] * delta;
          bits.at[at + 2] += bits.going[at + 2] * delta;
          if (bits.at[at + 1] < 0.05 && bits.going[at + 1] < 0 && Math.hypot(bits.at[at], bits.at[at + 2]) < RING) {
            bits.at[at + 1] = 0.05;
            bits.going[at + 1] *= -0.35;
          }
        }
        const scale = bits.left[index] > 0 ? bits.size[index] * (bits.left[index] / bits.span[index]) : 0;
        brush.position.set(bits.at[at], bits.at[at + 1], bits.at[at + 2]);
        brush.rotation.set(now.time * 9 + index, index, 0);
        brush.scale.setScalar(scale);
        brush.updateMatrix();
        mesh.setMatrixAt(index, brush.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    }

    rings.forEach((ring, index) => {
      const wave = waves.current[index];
      if (!wave) return;
      ring.left = Math.max(0, ring.left - delta);
      wave.visible = ring.left > 0;
      if (ring.left <= 0) return;
      const through = 1 - ring.left / ring.span;
      wave.position.set(ring.x, 0.03, ring.z);
      wave.scale.setScalar(0.4 + ring.wide * smooth(through));
      waveMaterials[index].opacity = 0.85 * (1 - through);
    });

    // A flash and a glare of light where the last blow landed.
    now.flash = Math.max(0, now.flash - delta * 6.5);
    if (flash.current) {
      flash.current.visible = now.flash > 0.02;
      flash.current.position.set(...now.flashAt);
      flash.current.scale.setScalar(0.35 + (1 - now.flash) * 1.1);
      FLASH.opacity = now.flash * 0.7;
    }
    if (glare.current) {
      glare.current.position.set(now.flashAt[0], now.flashAt[1] + 0.6, now.flashAt[2]);
      glare.current.intensity = now.flash * 900;
    }

    // The cracks an Avalanche leaves fade over a few seconds.
    now.crack = Math.max(0, now.crack - delta * 0.22);
    crackMaterial.opacity = Math.min(0.7, now.crack * 1.4);

    // The crowd jumps while it is worked up.
    now.cheer = Math.max(0, now.cheer - delta * 0.45);
    if (watchers.current) watchers.current.position.y = Math.abs(Math.sin(now.time * 10)) * 0.55 * now.cheer;

    // The camera stands side on to the two of them, on whichever side it already is, and
    // further back the further apart they are. After a knockout it comes in close.
    const [a, b] = bout.fighters;
    const midX = (a.x + b.x) / 2;
    const midZ = (a.z + b.z) / 2;
    const apart = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    const high = Math.max(a.y, b.y);
    let sideX = -(b.z - a.z) / apart;
    let sideZ = (b.x - a.x) / apart;
    if (sideX * (camera.position.x - midX) + sideZ * (camera.position.z - midZ) < 0) {
      sideX = -sideX;
      sideZ = -sideZ;
    }
    const back = Math.min(19, 8.2 + apart * 0.82) * (now.slow > 0 ? 0.74 : 1);
    eye.set(midX + sideX * back, 3.9 + apart * 0.15 + high * 0.35, midZ + sideZ * back);
    // It never goes out among the crowd.
    const out = Math.hypot(eye.x, eye.z);
    if (out > RING + 10.5) eye.multiplyScalar((RING + 10.5) / out).setY(3.9 + apart * 0.15 + high * 0.35);
    aim.set(midX, 1.75 + high * 0.45, midZ);
    if (settled.current) camera.position.lerp(eye, 1 - Math.exp(-delta * 4));
    else camera.position.set(midX, 4.6, midZ + 13);
    settled.current = true;
    now.shake *= Math.exp(-delta * 9);
    if (now.shake > 0.01) {
      camera.position.x += (Math.random() - 0.5) * now.shake;
      camera.position.y += (Math.random() - 0.5) * now.shake;
      camera.position.z += (Math.random() - 0.5) * now.shake;
    }
    camera.lookAt(aim);
    now.punch *= Math.exp(-delta * 8);
    const fov = 44 - now.punch;
    if (Math.abs(camera.fov - fov) > 0.05) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
  });

  // It fights in what it has on, but leaves its board at the ringside.
  const dressed: Worn | undefined = me.wear ? { ...me.wear, board: 0 } : undefined;
  const who = [
    { name: me.name, look: me.look, hat: me.hat, mine: true, wear: dressed },
    { name: setup.rival.name, look: setup.rival.look, hat: setup.rival.hat, mine: false, wear: undefined },
  ];
  return (
    <>
      {who.map((fighter, index) => (
        <group key={index}>
          <group ref={(figure) => void (figures.current[index] = figure)}>
            {/* Flips turn it about its middle, not about its feet. */}
            <group ref={(tumbler) => void (tumblers.current[index] = tumbler)} position={[0, 1.45, 0]}>
              <group ref={(body) => void (bodies.current[index] = body)} position={[0, -1.45, 0]}>
                <Yeti3D
                  look={fighter.look}
                  hat={fighter.hat}
                  detail="full"
                  wear={fighter.wear}
                  speed={() => kombat.bout.fighters[index].speed}
                  fight={() => kombat.bout.fighters[index]}
                />
              </group>
            </group>
            <NameTag name={fighter.name} height={3.9} mine={fighter.mine} />
          </group>
          <mesh ref={(shadow) => void (shadows.current[index] = shadow)} rotation={[-Math.PI / 2, 0, 0]}>
            <circleGeometry args={[0.95, 20]} />
            <meshBasicMaterial color="#1b3a72" transparent opacity={0.32} depthWrite={false} />
          </mesh>
        </group>
      ))}
      {Array.from({ length: MOST_BALLS }, (_, index) => (
        <mesh key={index} ref={(ball) => void (balls.current[index] = ball)} material={SNOWBALL} visible={false} castShadow>
          <icosahedronGeometry args={[0.36, 1]} />
        </mesh>
      ))}
      <instancedMesh ref={shards} args={[SHARD, SHARDS, MOST_SHARDS]} frustumCulled={false} />
      {waveMaterials.map((material, index) => (
        <mesh key={index} ref={(wave) => void (waves.current[index] = wave)} geometry={WAVE} material={material} visible={false} />
      ))}
      <mesh ref={crack} geometry={CRACKS} material={crackMaterial} />
      <mesh ref={flash} geometry={GLOBE} material={FLASH} visible={false} />
      <pointLight ref={glare} color="#fff1c9" intensity={0} distance={16} decay={2} />
      <mesh ref={watchers} geometry={CROWD} material={PAINTED} />
      {bursts.map((burst) => (
        <Html key={burst.id} position={burst.at} center zIndexRange={[12, 10]} pointerEvents="none">
          <div className={`pow ${burst.tone}`} style={{ rotate: `${burst.tilt}deg` }}>
            {burst.text}
          </div>
        </Html>
      ))}
    </>
  );
}

export function Arena({
  setup,
  me,
  backdrop,
}: {
  setup: BoutSetup;
  me: { name: string; look: Look; hat: number; wear?: Worn };
  /** What stands on the horizon: the same mountains and sky lights as the town has. */
  backdrop?: ReactNode;
}) {
  return (
    <>
      <Ring />
      <Fight setup={setup} me={me} />
      {backdrop}
    </>
  );
}
