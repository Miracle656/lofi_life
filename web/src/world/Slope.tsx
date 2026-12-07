/**
 * The snowboard run: a long piste down the mountain, the player and a rival riding it, and
 * the camera that follows the player down.
 *
 * The rules of the race are in game/race.ts and know nothing about drawing. This file turns
 * a course into a hillside and two riders into yetis on boards. Down the hill is away from
 * the camera, which is -z here, so the right of the screen is +x.
 */
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useRef, type ReactNode } from "react";
import * as THREE from "three";
import type { Look } from "../chain/types";
import type { Worn } from "../game/gear";
import { colours } from "../game/palette";
import {
  GATE_HALF,
  RAMP_HALF,
  RAMP_HEIGHT,
  RAMP_LENGTH,
  powerOf,
  rampLift,
  rivalInput,
  stepRider,
  type Course,
  type Rider,
} from "../game/race";
import { DARK_WOOD, SNOW, STONE } from "./buildings";
import type { Riding } from "./gait";
import { PAINTED, merged, part, type Vec3 } from "./instanced";
import { NameTag } from "./labels";
import { newRider } from "../game/race";
import { live, tellRide } from "../live/live";
import { race, startRace } from "./raceState";
import { keys } from "./state";
import { BoardModel } from "./wear";
import { Yeti3D } from "./Yeti3D";

export type RaceSetup = {
  /** Which course to lay out. */
  seed: number;
  /** How far across the start the player lines up. */
  lane?: number;
  /** In a race of two: the yeti the game rides against the player. */
  rival?: { name: string; look: Look; hat: number; skill: number };
  /** In a race room: the room, and the other players in it, each drawn where its own device says it is. */
  room?: string;
  crowd?: { id: string; name: string; look: Look; hat: number; lane: number }[];
};

/** How steeply the hill falls: metres down for each metre along. */
const FALL = 0.22;
const PITCH = Math.atan(FALL);
/** Snow beyond the course: how far it runs on before the start and after the finish. */
const BEFORE = 70;
const AFTER = 170;
const BANK = 34;

const smooth = (from: number, to: number, value: number) => {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/** The height of the snow at a spot: `along` is the distance down the hill. */
function snowHeight(course: Course, x: number, along: number): number {
  const rolling = Math.sin(along * 0.035) * 1.5 + Math.sin(along * 0.011 + 1) * 2.6;
  const bank = smooth(course.halfWidth, course.halfWidth + BANK, Math.abs(x));
  return -along * FALL + rolling + bank * bank * 10;
}

const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
const cyl = (top: number, bottom: number, height: number, sides: number) =>
  new THREE.CylinderGeometry(top, bottom, height, sides);
const cone = (radius: number, height: number, sides: number) => new THREE.ConeGeometry(radius, height, sides);
const ball = (radius: number) => new THREE.SphereGeometry(radius, 10, 8);

/** The shapes the hillside is made of. Built once, the first time a race is run. */
function slopeShapes() {
  const pine = merged([
    part(cyl(0.22, 0.3, 1.4, 6), DARK_WOOD, [0, 0.7, 0]),
    part(cone(1.5, 2.6, 7), "#2f6b5a", [0, 2.3, 0]),
    part(cone(1.05, 2.2, 7), "#3a8069", [0, 3.9, 0]),
    part(cone(0.62, 1.1, 7), SNOW, [0, 4.7, 0]),
  ]);
  const rock = merged([
    part(new THREE.IcosahedronGeometry(0.85, 0), STONE, [0, 0.35, 0], [0.4, 0.3, 0], [1, 0.8, 1]),
    part(ball(0.6), SNOW, [0, 0.82, 0], undefined, [1.1, 0.3, 1.1], true),
  ]);
  const snowman = merged([
    part(ball(0.7), SNOW, [0, 0.62, 0], undefined, undefined, true),
    part(ball(0.5), SNOW, [0, 1.55, 0], undefined, undefined, true),
    part(ball(0.37), SNOW, [0, 2.25, 0], undefined, undefined, true),
    part(cone(0.07, 0.36, 5), "#ff8a5b", [0, 2.25, 0.44], [Math.PI / 2, 0, 0]),
    part(cyl(0.22, 0.28, 0.3, 8), "#3b4f7a", [0, 2.72, 0]),
  ]);
  // A gate: a red flag to the left of the way through and a blue one to the right.
  const pole = (x: number, colour: string) => [
    part(cyl(0.06, 0.07, 2.7, 5), "#e8f0fb", [x, 1.35, 0]),
    part(box(0.8, 0.5, 0.05), colour, [x - Math.sign(x) * 0.42, 2.35, 0]),
  ];
  const gate = merged([...pole(-GATE_HALF, "#ff5d6c"), ...pole(GATE_HALF, "#4da2ff")]);
  // A kicker: a wedge of packed snow, low at the top of the hill and high at its lip.
  const wedge = box(RAMP_HALF * 2, RAMP_HEIGHT, RAMP_LENGTH);
  const corners = wedge.getAttribute("position");
  for (let index = 0; index < corners.count; index++) {
    if (corners.getY(index) > 0 && corners.getZ(index) > 0) corners.setY(index, -RAMP_HEIGHT / 2 + 0.02);
  }
  const kicker = merged([
    part(wedge, "#eaf2fc", [0, RAMP_HEIGHT / 2, 0]),
    part(box(0.14, 0.2, RAMP_LENGTH), "#ff8a5b", [-RAMP_HALF, 0.1, 0]),
    part(box(0.14, 0.2, RAMP_LENGTH), "#ff8a5b", [RAMP_HALF, 0.1, 0]),
  ]);
  const marker = merged([
    part(cyl(0.06, 0.06, 1.5, 5), "#ff8a5b", [0, 0.75, 0]),
    part(cyl(0.07, 0.07, 0.3, 5), "#1d2b4a", [0, 1.35, 0]),
  ]);
  // The arch over the start and the finish: two posts and a banner in two colours.
  const arch = (first: string, second: string) => {
    const span = 26;
    const squares = 13;
    const banner = Array.from({ length: squares }, (_, index) =>
      part(box(span / squares, 1.3, 0.2), index % 2 ? first : second, [-span / 2 + (index + 0.5) * (span / squares), 6.2, 0]),
    );
    return merged([
      part(cyl(0.22, 0.26, 7, 6), DARK_WOOD, [-span / 2, 3.5, 0]),
      part(cyl(0.22, 0.26, 7, 6), DARK_WOOD, [span / 2, 3.5, 0]),
      ...banner,
    ]);
  };
  return { pine, rock, snowman, gate, kicker, marker, start: arch("#4da2ff", "#eaf2fc"), finish: arch("#0c1a36", "#eaf2fc") };
}

let shapes: ReturnType<typeof slopeShapes> | undefined;

type Spot = { x: number; y: number; z: number; turn?: number; tilt?: number; size?: number };

/** One shape drawn at many spots on the hillside. */
function Scatter({ shape, spots }: { shape: THREE.BufferGeometry; spots: Spot[] }) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    if (!mesh.current) return;
    const at = new THREE.Object3D();
    at.rotation.order = "YXZ";
    spots.forEach((spot, index) => {
      at.position.set(spot.x, spot.y, spot.z);
      at.rotation.set(spot.tilt ?? 0, spot.turn ?? 0, 0);
      at.scale.setScalar(spot.size ?? 1);
      at.updateMatrix();
      mesh.current!.setMatrixAt(index, at.matrix);
    });
    mesh.current.instanceMatrix.needsUpdate = true;
  }, [spots]);
  if (spots.length === 0) return null;
  return <instancedMesh key={spots.length} ref={mesh} args={[shape, PAINTED, spots.length]} frustumCulled={false} />;
}

/** The hillside: the snow, everything standing on the course, and the forest either side. */
function Hillside({ course }: { course: Course }) {
  shapes ??= slopeShapes();
  const snow = useMemo(() => {
    const width = (course.halfWidth + BANK) * 2;
    const length = course.length + BEFORE + AFTER;
    const plane = new THREE.PlaneGeometry(width, length, 26, Math.round(length / 4));
    plane.rotateX(-Math.PI / 2);
    // The plane is centred on its own middle: slide it so that it runs from above the start.
    plane.translate(0, 0, -(length / 2 - BEFORE));
    const position = plane.getAttribute("position");
    for (let index = 0; index < position.count; index++) {
      position.setY(index, snowHeight(course, position.getX(index), -position.getZ(index)));
    }
    plane.computeVertexNormals();
    return plane;
  }, [course]);
  useEffect(() => () => snow.dispose(), [snow]);

  const spots = useMemo(() => {
    const on = (x: number, along: number, more: Partial<Spot> = {}): Spot => ({
      x,
      y: snowHeight(course, x, along),
      z: -along,
      ...more,
    });
    const standing = (kind: string) =>
      course.obstacles
        .filter((obstacle) => obstacle.kind === kind)
        .map((obstacle, index) =>
          on(obstacle.x, obstacle.z, { turn: index * 2.4, size: kind === "tree" ? 0.62 + (index % 3) * 0.07 : 1 }),
        );
    const forest: Spot[] = [];
    const markers: Spot[] = [];
    for (let along = -BEFORE + 6; along < course.length + AFTER - 10; along += 7) {
      for (const side of [-1, 1]) {
        // Two trees a row each side, set back from the piste and staggered so they do not line up.
        const jitter = Math.sin(along * 12.9898 + side * 78.233) * 43758.5453;
        const first = jitter - Math.floor(jitter);
        const second = (first * 7.31) % 1;
        forest.push(on(side * (course.halfWidth + 4 + first * 9), along + second * 5, { turn: first * 6, size: 0.9 + second * 0.8 }));
        forest.push(on(side * (course.halfWidth + 15 + second * 16), along + first * 5, { turn: second * 6, size: 1 + first }));
      }
    }
    for (let along = 0; along <= course.length; along += 20) {
      for (const side of [-1, 1]) markers.push(on(side * (course.halfWidth + 0.4), along));
    }
    return {
      trees: standing("tree"),
      rocks: standing("rock"),
      snowmen: standing("snowman"),
      forest,
      markers,
      gates: course.gates.map((gate) => on(gate.x, gate.z)),
      // Laid along the fall of the hill, so the wedge sits on the snow and not in it.
      kickers: course.ramps.map((ramp) => on(ramp.x, ramp.z + RAMP_LENGTH / 2, { tilt: -PITCH })),
      // The start arch stands a little way down, so the riders set off toward it and under it.
      start: [on(0, 16)],
      finish: [on(0, course.length)],
    };
  }, [course]);

  return (
    <>
      <mesh geometry={snow}>
        <meshStandardMaterial color="#dbe7f8" roughness={1} flatShading />
      </mesh>
      <Scatter shape={shapes.pine} spots={spots.forest} />
      <Scatter shape={shapes.pine} spots={spots.trees} />
      <Scatter shape={shapes.rock} spots={spots.rocks} />
      <Scatter shape={shapes.snowman} spots={spots.snowmen} />
      <Scatter shape={shapes.gate} spots={spots.gates} />
      <Scatter shape={shapes.kicker} spots={spots.kickers} />
      <Scatter shape={shapes.marker} spots={spots.markers} />
      <Scatter shape={shapes.start} spots={spots.start} />
      <Scatter shape={shapes.finish} spots={spots.finish} />
    </>
  );
}

const BOARD_LENGTH = 2.5;

/** A yeti on a snowboard. It is moved and tipped every frame by the race, through `place`. */
function RiderOnBoard({
  look,
  hat,
  name,
  mine,
  detail,
  rider,
  holder,
  shadow,
  wear,
}: {
  look: Look;
  hat: number;
  name: string;
  mine: boolean;
  detail: "full" | "lite";
  /** What it has on, if that is known. A yeti with a board of its own rides that one. */
  wear?: Worn;
  /** Which of the two riders in the race this is. */
  rider: () => Rider;
  holder: React.RefObject<THREE.Group | null>;
  shadow: React.RefObject<THREE.Mesh | null>;
}) {
  const riding = useRef<Riding>({ tucked: false, air: 0, carve: 0, braking: false, stumble: 0, time: 0 });
  const board = colours(look).skin;
  return (
    <>
      <group ref={holder}>
        {wear && wear.board > 0 && <BoardModel kind={wear.board} />}
        {/* otherwise a borrowed board: a plank with rounded ends */}
        <group visible={!wear || wear.board === 0}>
        <mesh position={[0, 0.05, 0]}>
          <boxGeometry args={[0.54, 0.07, BOARD_LENGTH - 0.54]} />
          <meshStandardMaterial color={board} roughness={0.5} />
        </mesh>
        {[-1, 1].map((end) => (
          <mesh key={end} position={[0, 0.05, (end * (BOARD_LENGTH - 0.54)) / 2]}>
            <cylinderGeometry args={[0.27, 0.27, 0.07, 14]} />
            <meshStandardMaterial color={board} roughness={0.5} />
          </mesh>
        ))}
        <mesh position={[0, 0.09, 0]}>
          <boxGeometry args={[0.14, 0.02, BOARD_LENGTH - 0.7]} />
          <meshStandardMaterial color="#f4faff" roughness={0.6} />
        </mesh>
        </group>
        <group position={[0, 0.08, 0]}>
          <Yeti3D
            look={look}
            hat={hat}
            detail={detail}
            wear={wear}
            // How fast it is going is what a scarf flies out behind by.
            speed={() => rider().speed}
            ride={() => {
              const now = rider();
              const pose = riding.current;
              pose.tucked = now.tucked;
              pose.air = now.y;
              pose.carve = now.carve;
              pose.braking = now.braking;
              pose.stumble = Math.max(0, now.stumble);
              pose.time = race.clock;
              return pose;
            }}
          />
        </group>
        <NameTag name={name} height={3.5} mine={mine} />
      </group>
      {/* a soft shadow on the snow, which shows how high a rider is when it is in the air */}
      <mesh ref={shadow} rotation={[-Math.PI / 2 + PITCH, 0, 0]}>
        <circleGeometry args={[0.95, 18]} />
        <meshBasicMaterial color="#1b3a72" transparent opacity={0.3} depthWrite={false} />
      </mesh>
    </>
  );
}

const SPRAY = 40;

/** Snow thrown up from the player's board when it carves or brakes. */
function Spray() {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const flakes = useRef(
    Array.from({ length: SPRAY }, () => ({ x: 0, y: -99, z: 0, vx: 0, vy: 0, vz: 0, life: 0 })),
  );
  const next = useRef(0);
  const owed = useRef(0);
  const at = useMemo(() => new THREE.Object3D(), []);
  useFrame((_, rawDelta) => {
    if (!mesh.current) return;
    const delta = Math.min(rawDelta, 0.05);
    const me = race.me;
    const throwing = me.y <= 0 ? Math.abs(me.carve) * me.speed * 1.6 + (me.braking ? me.speed * 2.2 : 0) : 0;
    owed.current += throwing * delta;
    while (owed.current > 1) {
      owed.current -= 1;
      const flake = flakes.current[next.current++ % SPRAY];
      // Snow comes off the edge of the board on the outside of the turn.
      const side = me.carve >= 0 ? -1 : 1;
      flake.x = me.x + side * 0.3;
      flake.y = snowHeight(race.course, me.x, me.z) + 0.1;
      flake.z = -(me.z - 0.9);
      flake.vx = side * (1.5 + Math.random() * 3);
      flake.vy = 1.5 + Math.random() * 2.5;
      flake.vz = -me.speed * 0.5 + Math.random() * 2;
      flake.life = 0.5 + Math.random() * 0.3;
    }
    flakes.current.forEach((flake, index) => {
      if (flake.life > 0) {
        flake.life -= delta;
        flake.vy -= 9 * delta;
        flake.x += flake.vx * delta;
        flake.y += flake.vy * delta;
        flake.z += flake.vz * delta;
      }
      at.position.set(flake.x, flake.life > 0 ? flake.y : -999, flake.z);
      at.scale.setScalar(Math.max(0.01, Math.min(1, flake.life * 3)));
      at.updateMatrix();
      mesh.current!.setMatrixAt(index, at.matrix);
    });
    mesh.current.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, SPRAY]} frustumCulled={false}>
      <sphereGeometry args={[0.16, 6, 5]} />
      <meshBasicMaterial color="#ffffff" transparent opacity={0.85} depthWrite={false} />
    </instancedMesh>
  );
}

/** Put a rider's board where the race says it is, tipped to the snow and leaning into its turn. */
function place(holder: THREE.Group | null, shadow: THREE.Mesh | null, rider: Rider, course: Course) {
  if (!holder) return;
  const onKicker = rider.y <= 0 ? rampLift(course, rider.x, rider.z) : 0;
  const snow = snowHeight(course, rider.x, rider.z);
  holder.position.set(rider.x, snow + onKicker + rider.y, -rider.z);
  // Nose down with the hill, up on a kicker, and a forward tumble when it has lost its balance.
  const tumble = rider.stumble > 0 ? (1 - rider.stumble / 0.85) * Math.PI * 2 : 0;
  const nose = PITCH - (onKicker > 0 ? Math.atan(RAMP_HEIGHT / RAMP_LENGTH) + PITCH : 0) - Math.min(0.35, rider.y * 0.12);
  holder.rotation.order = "YXZ";
  holder.rotation.set(nose + tumble, Math.PI - rider.heading, rider.carve * 0.34);
  if (shadow) {
    shadow.position.set(rider.x, snow + 0.06, -rider.z);
    shadow.scale.setScalar(Math.max(0.35, 1 - rider.y * 0.16));
  }
}

/** Another player in a race room, drawn where its own device last said it was. */
function LiveRider({ who, index }: { who: NonNullable<RaceSetup["crowd"]>[number]; index: number }) {
  const holder = useRef<THREE.Group>(null);
  const shadow = useRef<THREE.Mesh>(null);
  const rider = useRef(newRider(who.lane));
  const tumbling = useRef(false);
  useFrame((_, rawDelta) => {
    const delta = Math.min(rawDelta, 0.05);
    const here = rider.current;
    const said = live.rides.get(who.id);
    if (said) {
      const over = (said.flags & 8) !== 0;
      // Carry it on at the speed it gave, for the moment since it was last heard from.
      const since = Math.min((performance.now() - said.heard) / 1000, 0.4);
      const ease = 1 - Math.exp(-delta * 12);
      const before = here.x;
      here.z += ((over ? said.z : said.z + said.speed * since) - here.z) * ease;
      here.x += (said.x - here.x) * ease;
      here.y += (said.air - here.y) * ease;
      here.speed = said.speed;
      here.tucked = (said.flags & 1) !== 0;
      here.braking = (said.flags & 2) !== 0;
      // A tumble plays once through each time it loses its balance.
      const fell = (said.flags & 4) !== 0;
      if (fell && !tumbling.current) here.stumble = 0.85;
      tumbling.current = fell;
      here.stumble = Math.max(0, here.stumble - delta);
      const turn = Math.max(-0.6, Math.min(0.6, (here.x - before) / Math.max(delta, 0.001) / Math.max(here.speed, 5)));
      here.heading += (turn - here.heading) * ease;
      here.carve = Math.max(-1, Math.min(1, here.heading * 2.2));
    }
    place(holder.current, shadow.current, here, race.course);
    // The screen over the top reads the field from here.
    const done = live.finished.get(who.id);
    const entry = race.field[index] ?? (race.field[index] = { id: who.id, name: who.name, z: 0, finishedAt: null });
    entry.z = here.z;
    entry.finishedAt = done === undefined ? null : done / 1000;
  });
  return (
    <RiderOnBoard
      look={who.look}
      hat={who.hat}
      name={who.name}
      mine={false}
      detail="lite"
      rider={() => rider.current}
      holder={holder}
      shadow={shadow}
    />
  );
}

/** Runs the race, moves the riders, and flies the camera down the hill behind the player. */
function Run({ setup, me }: { setup: RaceSetup; me: { name: string; look: Look; hat: number; wear?: Worn } }) {
  const camera = useThree((state) => state.camera) as THREE.PerspectiveCamera;
  const mine = useRef<THREE.Group>(null);
  const theirs = useRef<THREE.Group>(null);
  const myShadow = useRef<THREE.Mesh>(null);
  const theirShadow = useRef<THREE.Mesh>(null);
  const hop = useRef(false);
  const eye = useMemo(() => new THREE.Vector3(), []);
  const aim = useMemo(() => new THREE.Vector3(), []);
  const settled = useRef(false);
  const basePower = powerOf(setup.rival?.skill ?? 0.5);
  /** In a race room: how long since the others were told where this rider is, and whether they know it has finished. */
  const sinceTold = useRef(0);
  const toldOver = useRef(false);

  // Space hops. It is read here and not with the walking keys, which are also live in town,
  // where Space has to go on pressing whatever button has the keyboard's attention.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.code !== "Space") return;
      event.preventDefault();
      if (!event.repeat) hop.current = true;
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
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
    const { course, me: rider, rival } = race;
    if (race.phase === "countdown") {
      race.clock += delta;
      if (race.clock >= 0) {
        race.phase = "racing";
        race.clock = 0;
      }
    } else {
      race.clock += delta;
      // Two short steps a frame keep a fast rider from skipping through a gate or a rock.
      for (let step = 0; step < 2; step++) {
        const time = race.clock - delta + (delta / 2) * (step + 1);
        stepRider(
          rider,
          {
            steer: (keys.right ? 1 : 0) - (keys.left ? 1 : 0),
            tuck: keys.up || keys.run,
            brake: keys.down,
            hop: hop.current,
          },
          course,
          time,
          delta / 2,
        );
        hop.current = false;
        if (setup.rival) {
          // The rival eases off a little when it is far ahead and pushes when it is far behind,
          // so that a race stays a race to the bottom.
          rival.power = basePower * (1 + Math.min(0.06, Math.max(-0.05, (rider.z - rival.z) / 500)));
          stepRider(rival, rivalInput(rival, course, setup.rival.skill, time, course.seed % 7), course, time, delta / 2);
        }
      }
      if (rider.finishedAt !== null) race.phase = "finished";
    }

    // In a race room, tell the other riders where this one is a dozen times a second, and
    // once more as it crosses the line.
    if (setup.room && race.phase !== "countdown") {
      sinceTold.current += delta;
      const over = rider.finishedAt !== null;
      if (sinceTold.current > 0.08 && !(over && toldOver.current)) {
        sinceTold.current = 0;
        toldOver.current = over;
        const flags = (rider.tucked ? 1 : 0) | (rider.braking ? 2 : 0) | (rider.stumble > 0 ? 4 : 0) | (over ? 8 : 0);
        tellRide(rider.z, rider.x, rider.speed, rider.y, flags);
      }
    }

    place(mine.current, myShadow.current, rider, course);
    if (setup.rival) {
      place(theirs.current, theirShadow.current, rival, course);
      const entry = race.field[0] ?? (race.field[0] = { id: "rival", name: setup.rival.name, z: 0, finishedAt: null });
      entry.z = rival.z;
      entry.finishedAt = rival.finishedAt;
    }

    // The camera rides behind and above, further back and wider the faster the player goes.
    const back = 7 + rider.speed * 0.12;
    const behind = rider.z - back;
    eye.set(rider.x * 0.82, snowHeight(course, rider.x * 0.82, behind) + 3.9 + rider.y * 0.5, -behind);
    aim.set(rider.x + Math.sin(rider.heading) * 3, snowHeight(course, rider.x, rider.z + 10) + 1.4 + rider.y * 0.4, -(rider.z + 10));
    if (settled.current) camera.position.lerp(eye, 1 - Math.exp(-delta * 9));
    else camera.position.copy(eye);
    settled.current = true;
    camera.lookAt(aim);
    const fov = 50 + rider.speed * 0.75;
    if (Math.abs(camera.fov - fov) > 0.05) {
      camera.fov += (fov - camera.fov) * (1 - Math.exp(-delta * 4));
      camera.updateProjectionMatrix();
    }
  });

  return (
    <>
      <RiderOnBoard
        look={me.look}
        hat={me.hat}
        name={me.name}
        mine
        detail="full"
        rider={() => race.me}
        holder={mine}
        shadow={myShadow}
        wear={me.wear}
      />
      {setup.rival && (
        <RiderOnBoard
          look={setup.rival.look}
          hat={setup.rival.hat}
          name={setup.rival.name}
          mine={false}
          detail="lite"
          rider={() => race.rival}
          holder={theirs}
          shadow={theirShadow}
        />
      )}
      {setup.crowd?.map((who, index) => (
        <LiveRider key={who.id} who={who} index={index} />
      ))}
      <Spray />
    </>
  );
}

/** Keeps something far off, such as the mountains, the same distance from the player all the way down. */
function Horizon({ children }: { children: ReactNode }) {
  const group = useRef<THREE.Group>(null);
  useFrame(() => {
    group.current?.position.set(0, -race.me.z * FALL - 30, -race.me.z);
  });
  return <group ref={group}>{children}</group>;
}

export function SlopeRace({
  setup,
  me,
  backdrop,
}: {
  setup: RaceSetup;
  me: { name: string; look: Look; hat: number; wear?: Worn };
  /** What stands on the horizon: the same mountains and sky lights as the town has. */
  backdrop?: ReactNode;
}) {
  // Line the riders up before the first frame is drawn.
  const course = useMemo(() => {
    startRace(setup.seed, powerOf(setup.rival?.skill ?? 0.5), setup.lane);
    return race.course;
  }, [setup.seed, setup.rival?.skill, setup.lane]);
  return (
    <>
      <Hillside course={course} />
      <Run setup={setup} me={me} />
      {backdrop && <Horizon>{backdrop}</Horizon>}
    </>
  );
}

export type { Vec3 };
