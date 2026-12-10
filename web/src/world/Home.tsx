/**
 * The inside of a den: a round room that grows with the den's tier.
 *
 * The room is looked into from outside, so the wall is built of courses of blocks, and the
 * courses nearest the camera are taken down as the camera goes round. Whatever hangs on a
 * stretch of wall goes with it. That way the room always reads as a cutaway, with a low wall
 * in front and a full one behind, and the yeti is never hidden.
 *
 * What the den comes with is modelled in denModels.ts. What its owner has bought is drawn by
 * furniture.tsx, on top of it.
 */
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import { useLayoutEffect, useMemo, useRef, type ReactNode } from "react";
import * as THREE from "three";
import { FURNITURE, cells, metres, turnAngle, type Placed } from "../game/furnishings";
import { Box, ICE, WOOD } from "./buildings";
import {
  DOOR_HALF,
  DOOR_TOP,
  PANE,
  SCONCE_REACH,
  bedShape,
  benchShape,
  boardShape,
  bulbsShape,
  deskShape,
  doorFootShape,
  doorTopShape,
  groundShape,
  hearthShape,
  pegsShape,
  pictureShape,
  pinesShape,
  polesShape,
  sconceShape,
  shelfShape,
  windowShape,
} from "./denModels";
import { Piece, Pieces } from "./furniture";
import { BRIGHT, ICE_GLOW, LIT, PAINTED } from "./instanced";
import { SpotLabel } from "./labels";
import { homeLayout, type HomeSpot, type SpotId } from "./layout";
import { RESTS } from "./seats";
import { BOARD_LENGTH, BoardModel } from "./wear";

/** A course of the wall is one block high. */
export const COURSE = 0.62;
/** How thick the wall is, and about how long each block. */
export const THICK = 0.55;
const BLOCK = 1.15;

/** What each den's wall is built of: packed snow, cut ice, cave rock, and logs on a stone footing. */
const WALLS: { tones: string[]; foot?: string[]; rough: number }[] = [
  { tones: ["#f1f7ff", "#e4eefb", "#dae8f9", "#ecf3ff"], rough: 0.95 },
  { tones: ["#cfe9fb", "#bcdff7", "#daf1ff", "#aed6f3"], rough: 0.35 },
  { tones: ["#56688f", "#4c5d83", "#627599", "#45557a"], rough: 0.9 },
  { tones: ["#8a5a3c", "#7d5035", "#96633f", "#70472f"], foot: ["#7a879c", "#6d7a90", "#8793a8"], rough: 0.9 },
];
/** The floorboards: a light and a dark tone for each den. */
const BOARDS: [string, string][] = [
  ["#c2a377", "#9c7f58"],
  ["#bd8a52", "#8f6238"],
  ["#80594a", "#59392a"],
  ["#aa6e3e", "#7a4a28"],
];
const RUG = ["#7a5a3c", "#c2573f", "#3f6fb5", "#6a4fb3"];
const CURTAIN = ["#c2573f", "#c2573f", "#3f8fb5", "#e0a526"];

const smooth = (from: number, to: number, value: number) => {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/**
 * How much of the wall is left standing at `angle` round the room (0 is the door, at the
 * south): 1 where the camera sees its inner face, falling to 0 where the camera is outside
 * it and it would be in the way.
 */
function standing(angle: number, radius: number, camera: THREE.Camera): number {
  const outX = Math.sin(angle);
  const outZ = Math.cos(angle);
  const toX = camera.position.x - outX * radius;
  const toZ = camera.position.z - outZ * radius;
  const facing = (outX * toX + outZ * toZ) / (Math.hypot(toX, toZ) || 1);
  return 1 - smooth(-0.2, 0.3, facing);
}

// ---------- the wall ----------

type Block = { angle: number; course: number; long: number; tone: number; shade: number; up: number };

/**
 * Lay the wall: rings of blocks, each ring half a block round from the one below, with a gap
 * for the doorway. Half blocks at the ends of every other ring keep the sides of the gap
 * straight. Above the height of the door the rings go all the way round.
 */
function layBlocks(radius: number, courses: number): Block[] {
  const middle = radius + THICK / 2;
  const gap = Math.asin(DOOR_HALF / radius);
  const blocks: Block[] = [];
  let count = 0;
  const lay = (angle: number, course: number, long: number) => {
    count += 1;
    blocks.push({ angle, course, long, tone: (count * 7 + course * 3) % 4, shade: ((count * 37) % 11) / 11, up: -1 });
  };
  for (let course = 0; course < courses; course++) {
    const overDoor = course * COURSE >= DOOR_TOP - 0.01;
    const from = overDoor ? 0 : gap;
    const span = Math.PI * 2 - from * 2;
    const number = Math.max(8, Math.round((span * middle) / BLOCK));
    const step = span / number;
    const long = step * middle;
    if (course % 2 === 0) {
      for (let index = 0; index < number; index++) lay(from + (index + 0.5) * step, course, long);
    } else if (overDoor) {
      for (let index = 0; index < number; index++) lay(from + index * step, course, long);
    } else {
      lay(from + step / 4, course, long / 2);
      for (let index = 1; index < number; index++) lay(from + index * step, course, long);
      lay(from + span - step / 4, course, long / 2);
    }
  }
  return blocks;
}

const BLOCK_SHAPE = new THREE.BoxGeometry(1, COURSE * 0.95, THICK);
const brush = new THREE.Object3D();

export function Walls({ tier, radius, courses }: { tier: number; radius: number; courses: number }) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const blocks = useMemo(() => layBlocks(radius, courses), [radius, courses]);
  const look = WALLS[tier];
  const material = useMemo(() => new THREE.MeshStandardMaterial({ roughness: look.rough, flatShading: true }), [look]);
  useLayoutEffect(() => {
    const paint = new THREE.Color();
    blocks.forEach((block, index) => {
      const tones = block.course === 0 && look.foot ? look.foot : look.tones;
      // no two blocks quite the same, as if each was cut by hand
      paint.set(tones[block.tone % tones.length]).multiplyScalar(0.93 + block.shade * 0.1);
      mesh.current?.setColorAt(index, paint);
      block.up = -1;
    });
    if (mesh.current?.instanceColor) mesh.current.instanceColor.needsUpdate = true;
  }, [blocks, look]);

  useFrame(({ camera }, rawDelta) => {
    const wall = mesh.current;
    if (!wall) return;
    const delta = Math.min(rawDelta, 0.05);
    const middle = radius + THICK / 2;
    let moved = false;
    blocks.forEach((block, index) => {
      // The lowest course always stands; the rest come down, top first, toward the camera.
      const left = 1 + (courses - 1) * standing(block.angle, radius, camera);
      const wanted = block.course < left ? 1 : 0;
      if (block.up === wanted) return;
      // A block slides down into the one below it, and back up, in about a fifth of a second.
      block.up = block.up < 0 ? wanted : block.up + Math.sign(wanted - block.up) * Math.min(Math.abs(wanted - block.up), delta * 6);
      brush.position.set(
        Math.sin(block.angle) * middle,
        block.course * COURSE + (COURSE * block.up) / 2,
        Math.cos(block.angle) * middle,
      );
      brush.rotation.set(0, block.angle, 0);
      brush.scale.set(block.long * 0.975, Math.max(block.up, 0.0001), 1);
      brush.updateMatrix();
      wall.setMatrixAt(index, brush.matrix);
      moved = true;
    });
    if (moved) wall.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh
      // A different number of blocks needs a new mesh: the count is fixed when it is made.
      key={blocks.length}
      ref={mesh}
      args={[BLOCK_SHAPE, material, blocks.length]}
      receiveShadow
      frustumCulled={false}
    />
  );
}

/**
 * Something fixed to the wall at `angle`, `at` metres up, facing into the room. It is only
 * drawn while the wall there stands at least `top` metres high, so nothing is left hanging
 * in the air where the wall has been taken down.
 */
export function OnWall({
  angle,
  radius,
  courses,
  at = 0,
  top,
  children,
}: {
  angle: number;
  radius: number;
  courses: number;
  at?: number;
  top: number;
  children: ReactNode;
}) {
  const group = useRef<THREE.Group>(null);
  useFrame(({ camera }) => {
    if (!group.current) return;
    const left = 1 + (courses - 1) * standing(angle, radius, camera);
    group.current.visible = left * COURSE >= Math.min(top, courses * COURSE) - 0.05;
  });
  const out = radius - 0.03;
  return (
    <group ref={group} position={[Math.sin(angle) * out, at, Math.cos(angle) * out]} rotation={[0, angle + Math.PI, 0]}>
      {children}
    </group>
  );
}

export const Painted = ({ shape, shadow = true }: { shape: THREE.BufferGeometry; shadow?: boolean }) => (
  <mesh geometry={shape} material={PAINTED} castShadow={shadow} receiveShadow />
);

const NIGHT = new THREE.MeshStandardMaterial({
  color: "#12295a",
  emissive: "#2c5fbd",
  emissiveIntensity: 0.85,
  roughness: 0.2,
});
const MOON = new THREE.MeshBasicMaterial({ color: "#fff6d8", toneMapped: false });
const GLOBE = new THREE.SphereGeometry(1, 12, 9);

/** A window with the night outside it. */
export function Window({ curtain }: { curtain: string }) {
  const frame = useMemo(() => windowShape(curtain), [curtain]);
  return (
    <>
      <mesh position={[0, 0, 0.02]} material={NIGHT}>
        <planeGeometry args={PANE} />
      </mesh>
      <mesh position={[0.38, 0.32, 0.03]} material={MOON}>
        <circleGeometry args={[0.13, 16]} />
      </mesh>
      {[
        [-0.5, 0.45],
        [-0.2, 0.2],
        [0.55, -0.1],
        [-0.55, -0.25],
        [0.1, 0.5],
      ].map(([x, y]) => (
        <mesh key={`${x}${y}`} position={[x, y, 0.03]} material={MOON}>
          <circleGeometry args={[0.022, 6]} />
        </mesh>
      ))}
      <Painted shape={frame} shadow={false} />
    </>
  );
}

const SCONCE = sconceShape();
const PICTURE = pictureShape();
const BOARD = boardShape();
const PEGS = pegsShape();

export function Sconce() {
  return (
    <>
      <Painted shape={SCONCE} shadow={false} />
      <mesh geometry={GLOBE} material={LIT} position={[0, -0.13, SCONCE_REACH]} scale={0.11} />
    </>
  );
}

// ---------- the floor ----------

/** Floorboards, drawn once on a canvas and repeated across the room. */
function boards([light, dark]: [string, string]): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const pen = canvas.getContext("2d");
  if (pen) {
    const pale = new THREE.Color(light);
    const deep = new THREE.Color(dark);
    const tone = new THREE.Color();
    let seed = 7;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const rows = 8;
    const tall = size / rows;
    for (let row = 0; row < rows; row++) {
      // Each row is a few boards end to end, with the joints in different places row to row.
      let x = -random() * 200;
      while (x < size) {
        const long = 150 + random() * 170;
        pen.fillStyle = `#${tone.copy(pale).lerp(deep, random() * 0.85).getHexString()}`;
        pen.fillRect(x, row * tall, long, tall);
        pen.strokeStyle = "rgba(0, 0, 0, 0.07)";
        for (let line = 0; line < 3; line++) {
          const y = row * tall + 8 + random() * (tall - 16);
          pen.beginPath();
          pen.moveTo(x + 4, y);
          pen.lineTo(x + long - 4, y + (random() - 0.5) * 6);
          pen.stroke();
        }
        pen.fillStyle = "rgba(0, 0, 0, 0.32)";
        pen.fillRect(x + long - 2, row * tall, 2, tall);
        x += long;
      }
      pen.fillStyle = "rgba(0, 0, 0, 0.38)";
      pen.fillRect(0, row * tall, size, 2);
      pen.fillStyle = "rgba(255, 255, 255, 0.08)";
      pen.fillRect(0, row * tall + 2, size, 2);
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/** How much floor one copy of the board picture covers, in metres. */
const BOARDS_SPAN = 3.6;

export function Floor({ tier, radius }: { tier: number; radius: number }) {
  const planks = useMemo(() => {
    const texture = boards(BOARDS[tier]);
    texture.repeat.set((radius * 2) / BOARDS_SPAN, (radius * 2) / BOARDS_SPAN);
    return texture;
  }, [tier, radius]);
  const rug = radius * 0.34;
  const edge = WALLS[tier].foot?.[0] ?? WALLS[tier].tones[2];
  return (
    <>
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <circleGeometry args={[radius + 0.02, 56]} />
        <meshStandardMaterial map={planks} roughness={0.8} />
      </mesh>
      {/* a kerb where the boards meet the wall */}
      <mesh position={[0, 0.015, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <ringGeometry args={[radius - 0.28, radius + 0.04, 56]} />
        <meshStandardMaterial color={edge} roughness={0.9} />
      </mesh>
      {/* the big rug in the middle of the room */}
      {[
        [rug, RUG[tier], 0.02],
        [rug * 0.86, "#f1e3c4", 0.026],
        [rug * 0.78, RUG[tier], 0.032],
        [rug * 0.36, "#f1e3c4", 0.038],
        [rug * 0.28, RUG[tier], 0.044],
      ].map(([size, colour, y]) => (
        <mesh key={y} position={[0, y as number, 0.3]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
          <circleGeometry args={[size as number, 40]} />
          <meshStandardMaterial color={colour as string} roughness={1} />
        </mesh>
      ))}
      {Array.from({ length: 10 }, (_, index) => {
        const angle = (index / 10) * Math.PI * 2;
        return (
          <mesh
            key={index}
            position={[Math.sin(angle) * rug * 0.57, 0.05, 0.3 + Math.cos(angle) * rug * 0.57]}
            rotation={[-Math.PI / 2, 0, angle + Math.PI / 4]}
          >
            <planeGeometry args={[rug * 0.13, rug * 0.13]} />
            <meshStandardMaterial color="#f1e3c4" roughness={1} />
          </mesh>
        );
      })}
    </>
  );
}

// ---------- the fire ----------

const FLAME = new THREE.ConeGeometry(1, 1, 7).translate(0, 0.5, 0);
const FLAMES: { x: number; z: number; wide: number; tall: number; colour: string }[] = [
  { x: 0, z: -0.02, wide: 0.27, tall: 0.78, colour: "#ff8f2f" },
  { x: -0.27, z: 0.06, wide: 0.2, tall: 0.52, colour: "#ff6f24" },
  { x: 0.28, z: 0.02, wide: 0.21, tall: 0.58, colour: "#ffa53f" },
  { x: 0.03, z: 0.1, wide: 0.14, tall: 0.44, colour: "#ffe08a" },
];

/** The fire in the hearth: a few flames that lick and gutter, and the light they throw. */
function Fire({ strength, reach }: { strength: number; reach: number }) {
  const flames = useRef<THREE.Group>(null);
  const light = useRef<THREE.PointLight>(null);
  useFrame(({ clock }) => {
    const time = clock.elapsedTime;
    flames.current?.children.forEach((flame, index) => {
      const shape = FLAMES[index];
      const lick = 1 + Math.sin(time * (7 + index * 2.3) + index * 1.7) * 0.2 + Math.sin(time * 13.1 + index) * 0.09;
      flame.scale.set(shape.wide * (1.2 - lick * 0.2), shape.tall * lick, shape.wide * (1.2 - lick * 0.2));
      flame.rotation.z = Math.sin(time * 5 + index * 2) * 0.07;
    });
    if (light.current) {
      light.current.intensity = strength * (0.9 + Math.sin(time * 9.3) * 0.06 + Math.sin(time * 23.7) * 0.05);
    }
  });
  return (
    <>
      <group ref={flames} position={[0, 0.62, -0.2]}>
        {FLAMES.map((flame) => (
          <mesh key={flame.colour} geometry={FLAME} position={[flame.x, 0, flame.z]}>
            <meshBasicMaterial color={flame.colour} toneMapped={false} />
          </mesh>
        ))}
      </group>
      <Box s={[1.1, 0.07, 0.6]} p={[0, 0.3, -0.22]} c="#ff7a2f" e="#ff4d14" shadow={false} />
      <pointLight ref={light} position={[0, 1.15, 0.7]} color="#ffae63" distance={reach} decay={2} />
    </>
  );
}

// ---------- what the den comes with ----------

/** The ice you have stocked, stacked on a pallet. The same blocks you see outside your den. */
function IceStack({ ice }: { ice: number }) {
  return (
    <group>
      <Box s={[2.2, 0.16, 2.2]} p={[0, 0.08, 0]} c={WOOD} />
      {[-0.7, 0, 0.7].map((x) => (
        <Box key={x} s={[0.2, 0.1, 2.2]} p={[x, 0.2, 0]} c="#7d5035" />
      ))}
      {Array.from({ length: Math.min(ice, 18) }, (_, index) => (
        <Box
          key={index}
          s={[0.62, 0.62, 0.62]}
          p={[-0.66 + (index % 3) * 0.66, 0.58 + Math.floor(index / 6) * 0.64, -0.33 + (Math.floor(index / 3) % 2) * 0.66]}
          c={ICE}
          e="#3aa9e0"
          t={0.78}
          shadow={false}
        />
      ))}
    </group>
  );
}

const DESK = deskShape();
const SHELF = shelfShape();
const DOOR_FOOT = doorFootShape();
const DOOR_TOP_SHAPE = doorTopShape();
const BENCH = benchShape();

/** The doorway. Its foot is always there; the rest comes down with the wall it stands in. */
export function Door({ radius }: { radius: number }) {
  const top = useRef<THREE.Mesh>(null);
  useFrame(({ camera }) => {
    if (top.current) top.current.visible = standing(0, radius, camera) > 0.5;
  });
  return (
    // The spot to walk to is just inside the wall; the doorway itself is in it.
    <group position={[0, 0, 0.35 + THICK / 2]}>
      <Painted shape={DOOR_FOOT} />
      <mesh ref={top} geometry={DOOR_TOP_SHAPE} material={PAINTED} castShadow receiveShadow />
    </group>
  );
}

function Fixture({ spot, ice, radius }: { spot: HomeSpot; ice: number; radius: number }) {
  if (spot.id === "icebox") return <IceStack ice={ice} />;
  if (spot.id === "plans") {
    return (
      <>
        <Painted shape={DESK} />
        <mesh geometry={GLOBE} material={LIT} position={[0.95, 1.78, -0.35]} scale={0.17} />
      </>
    );
  }
  if (spot.id === "keepsakes") return <Painted shape={SHELF} />;
  return <Door radius={radius} />;
}

/** Where a board is left outside: this far round the wall from the door, and leaning this much. */
const BOARD_BY_DOOR = 0.3;
const BOARD_LEAN = 0.17;

/** The door's label sits low, in the doorway, where it shows whether or not the wall is standing. */
const LABEL_HEIGHT: Record<string, number> = { door: 1.7, icebox: 3.3, plans: 2.9, keepsakes: 4 };

/** Clusters of ice that grow from the foot of a cave's wall, as angles round the room. */
const CRYSTALS = [0.85, -0.95, 1.72, -1.7, 2.12, -2.14, 2.76, -2.78];

/** What the player is doing while they arrange their furniture. */
export type Build = {
  /** The piece in hand, about to be put down. */
  held: { kind: number; turn: number } | null;
  /** Whether a piece could stand where it is, given everything else that is out. */
  allowed: (piece: Placed) => boolean;
  onPlace: (piece: Placed) => void;
  onPickUp: (index: number) => void;
};

/**
 * The floor while furniture is being arranged. The piece in hand follows the pointer across
 * it, ringed green where it can go and red where it cannot, and a click puts it down.
 */
function BuildFloor({ radius, build }: { radius: number; build: Build }) {
  const ghost = useRef<THREE.Group>(null);
  const ring = useRef<THREE.MeshBasicMaterial>(null);
  const pointer = useRef<{ x: number; z: number } | null>(null);
  const latest = useRef(build);
  latest.current = build;
  /** The piece in hand, as it would be stored if it were put down under the pointer. */
  const underPointer = (): Placed | null => {
    const { held } = latest.current;
    const at = pointer.current;
    return held && at ? { kind: held.kind, x: cells(at.x), z: cells(at.z), turn: held.turn } : null;
  };
  useFrame(() => {
    if (!ghost.current) return;
    const piece = underPointer();
    ghost.current.visible = piece !== null;
    if (!piece) return;
    ghost.current.position.set(metres(piece.x), 0, metres(piece.z));
    ghost.current.rotation.y = turnAngle(piece.turn);
    ring.current?.color.set(latest.current.allowed(piece) ? "#63e6c4" : "#ff7d95");
  });
  const footprint = build.held ? (FURNITURE[build.held.kind]?.radius ?? 0.5) : 0;
  return (
    <>
      <mesh
        position={[0, 0.07, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        onPointerMove={(event) => void (pointer.current = { x: event.point.x, z: event.point.z })}
        onPointerLeave={() => void (pointer.current = null)}
        onClick={(event) => {
          if (event.delta > 6) return;
          event.stopPropagation();
          pointer.current = { x: event.point.x, z: event.point.z };
          const piece = underPointer();
          if (piece && latest.current.allowed(piece)) latest.current.onPlace(piece);
        }}
      >
        <circleGeometry args={[radius, 40]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
      {build.held && (
        <group ref={ghost} visible={false}>
          <Piece kind={build.held.kind} />
          <mesh position={[0, 0.1, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[footprint * 0.9, footprint + 0.14, 36]} />
            <meshBasicMaterial ref={ring} color="#63e6c4" transparent opacity={0.9} depthWrite={false} />
          </mesh>
        </group>
      )}
    </>
  );
}

export function HomeInterior({
  tier,
  ice,
  board = 0,
  furniture,
  build,
  onPick,
}: {
  tier: number;
  ice: number;
  /** The board of whoever has come in, by its kind, or 0 if they carry none. It waits outside. */
  board?: number;
  /** The furniture standing in this den. */
  furniture: Placed[];
  /** Set while the player is arranging that furniture. */
  build?: Build;
  /** Walk to something in the den and use it. */
  onPick?: (id: SpotId) => void;
}) {
  const layout = homeLayout(tier);
  const { radius, height, hearth, bed, bench } = layout;
  const courses = Math.round(height / COURSE);
  // The bulbs are strung high enough to clear a yeti's head, however low the wall is.
  const post = Math.max(height + 0.6, 4);
  const chimney = Math.max(height + 0.7, 3.6);
  const shapes = useMemo(
    () => ({
      ground: groundShape(radius, THICK),
      pines: pinesShape(radius),
      bed: bedShape(tier),
      hearth: hearthShape(chimney),
      poles: polesShape(radius, post),
      bulbs: bulbsShape(radius, post, chimney - 0.15),
    }),
    [radius, tier, chimney, post],
  );
  const pointer = (cursor: string) => () => void (document.body.style.cursor = cursor);
  /** What makes something in the room a thing to click: walk to it, and use it on arrival. */
  const usable = (id: SpotId) =>
    onPick
      ? {
          onClick: (event: ThreeEvent<MouseEvent>) => {
            if (event.delta > 6) return;
            event.stopPropagation();
            onPick(id);
          },
          onPointerOver: pointer("pointer"),
          onPointerOut: pointer("auto"),
        }
      : {};
  const wall = { radius, courses };
  return (
    <group>
      {/* the snow outside, so the room stands somewhere */}
      <mesh geometry={shapes.ground} material={PAINTED} receiveShadow />
      <Painted shape={shapes.pines} shadow={false} />

      <Floor tier={tier} radius={radius} />
      <Walls tier={tier} radius={radius} courses={courses} />

      {/* A yeti does not wear its board indoors. It is left stood in the snow by the door,
          tail down and leaning on the wall, with its deck to the room it will come out of. */}
      {board > 0 && (
        <group
          position={[
            Math.sin(BOARD_BY_DOOR) * (radius + THICK + 0.5),
            (BOARD_LENGTH / 2) * Math.cos(BOARD_LEAN) - 0.34,
            Math.cos(BOARD_BY_DOOR) * (radius + THICK + 0.5),
          ]}
          rotation={[Math.PI / 2 - BOARD_LEAN, Math.PI, 0.07]}
        >
          <BoardModel kind={board} />
        </group>
      )}

      {/* the hearth, opposite the door, with a rug in front of it */}
      <group position={[hearth.x, 0, hearth.z]}>
        <Painted shape={shapes.hearth} />
        <Fire strength={75 + tier * 22} reach={radius * 2.6} />
        <mesh position={[0, 0.024, 2]} rotation={[-Math.PI / 2, 0, 0]} scale={[1.5, 0.8, 1]} receiveShadow>
          <circleGeometry args={[1, 28]} />
          <meshStandardMaterial color="#f1e3c4" roughness={1} />
        </mesh>
        <mesh position={[0, 0.03, 2]} rotation={[-Math.PI / 2, 0, 0]} scale={[1.28, 0.62, 1]} receiveShadow>
          <circleGeometry args={[1, 28]} />
          <meshStandardMaterial color={RUG[tier]} roughness={1} />
        </mesh>
      </group>
      <group
        position={[bench.x, 0, bench.z]}
        rotation={[0, Math.atan2(hearth.x - bench.x, hearth.z - bench.z), 0]}
        {...usable("seat:bench")}
      >
        <Painted shape={BENCH} />
      </group>
      <group position={[bed.x, 0, bed.z]} {...usable("seat:bed")}>
        <Painted shape={shapes.bed} />
      </group>

      {/* a string of bulbs from pole to chimney to pole, and the light they give the room */}
      <Painted shape={shapes.poles} />
      <mesh geometry={shapes.bulbs} material={BRIGHT} />
      <pointLight position={[0, 3.6, 0.6]} color="#ffd9a0" intensity={80 + tier * 32} distance={radius * 3.4} decay={2} />

      {/* on the walls */}
      <OnWall angle={-1.18} top={1.2} {...wall}>
        <Painted shape={BOARD} />
      </OnWall>
      {tier >= 1 && (
        <>
          {[1.93, -1.93].map((angle) => (
            <OnWall key={angle} angle={angle} at={1.98} top={2.95} {...wall}>
              <Window curtain={CURTAIN[tier]} />
            </OnWall>
          ))}
          {[2.78, -2.78, 1.45, -1.45].map((angle) => (
            <OnWall key={angle} angle={angle} at={2.45} top={2.9} {...wall}>
              <Sconce />
            </OnWall>
          ))}
          <OnWall angle={1.14} at={2.15} top={2.9} {...wall}>
            <Painted shape={PICTURE} shadow={false} />
          </OnWall>
          <OnWall angle={-0.72} at={2.35} top={2.9} {...wall}>
            <Painted shape={PEGS} shadow={false} />
          </OnWall>
        </>
      )}
      {tier === 2 &&
        CRYSTALS.map((angle, index) => (
          <OnWall key={angle} angle={angle} top={0.6} {...wall}>
            {[0, 1, 2].map((shard) => (
              <mesh
                key={shard}
                material={ICE_GLOW}
                position={[(shard - 1) * 0.3, 0.35 + (shard === 1 ? 0.25 : 0), 0.3 + (shard % 2) * 0.12]}
                rotation={[0.25, index + shard, (shard - 1) * 0.3]}
              >
                <coneGeometry args={[0.2 + (shard === 1 ? 0.07 : 0), 0.8 + (shard === 1 ? 0.6 : 0), 5]} />
              </mesh>
            ))}
          </OnWall>
        ))}

      {layout.spots.map((spot) => (
        <group
          key={spot.id}
          position={[spot.x, 0, spot.z]}
          // Furniture faces the middle of the room; the door stays square to the wall.
          rotation={[0, spot.id === "door" ? 0 : Math.atan2(-spot.x, -spot.z), 0]}
          {...usable(spot.id)}
        >
          <Fixture spot={spot} ice={ice} radius={radius} />
          <SpotLabel name={spot.name} height={LABEL_HEIGHT[spot.id]} onPick={onPick ? () => onPick(spot.id) : undefined} />
        </group>
      ))}

      {/* With nothing in hand, clicking a piece picks it up; out of build mode, it is sat on. */}
      <Pieces
        tier={tier}
        placed={furniture}
        onPick={build && !build.held ? build.onPickUp : undefined}
        onUse={!build && onPick ? (index) => onPick(`seat:p${index}`) : undefined}
        usable={(kind) => kind in RESTS}
      />
      {build && <BuildFloor radius={radius} build={build} />}
    </group>
  );
}
