/**
 * The furniture a yeti can put in its den, modelled from boxes, cylinders, cones and balls.
 * Every piece is drawn standing on the origin and facing +z.
 */
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import { useRef, type JSX } from "react";
import type { Group } from "three";
import { FURNITURE, turnAngle, type Placed } from "../game/furnishings";
import { Ball, Box, Cone, Cyl, DARK_WOOD, GLOW, ICE, SNOW, STONE, WOOD } from "./buildings";
import { shownPieces, spotOf } from "./room";

const IRON = "#2a3040";
const SOOT = "#1d2230";
const BRASS = "#e0a526";
const BOOKS = ["#e5484d", "#2f9c95", "#e0a526", "#4da2ff", "#a99bff", "#ff8fb1", "#63dcc0"];

const Rug = () => (
  <group>
    <Cyl a={[1.5, 1.5, 0.03, 28]} p={[0, 0.045, 0]} c="#b5483c" shadow={false} />
    <Cyl a={[1.24, 1.24, 0.03, 28]} p={[0, 0.052, 0]} c="#f0c987" shadow={false} />
    <Cyl a={[1.06, 1.06, 0.03, 28]} p={[0, 0.059, 0]} c="#b5483c" shadow={false} />
    <Cyl a={[0.5, 0.5, 0.03, 20]} p={[0, 0.066, 0]} c="#2f6f8f" shadow={false} />
  </group>
);

/** A floor cushion, big enough for a yeti to sit on. */
const Cushion = () => (
  <group>
    <Ball radius={0.6} p={[0, 0.2, 0]} scale={[1, 0.34, 1]} c="#a985e0" />
    <Ball radius={0.56} p={[0, 0.24, 0]} scale={[1, 0.28, 1]} c="#b596e8" shadow={false} />
    <Ball radius={0.09} p={[0, 0.4, 0]} scale={[1, 0.5, 1]} c="#f1e8ff" shadow={false} />
    {[0, 1, 2, 3].map((corner) => (
      <Ball
        key={corner}
        radius={0.07}
        p={[Math.sin(corner * 1.571 + 0.785) * 0.56, 0.2, Math.cos(corner * 1.571 + 0.785) * 0.56]}
        c="#ffd166"
        shadow={false}
      />
    ))}
  </group>
);

/**
 * An armchair cut for a yeti: wide and deep, with a back to sink into and arms to rest on.
 * The top of its seat is 0.7 m up, which seats.ts relies on.
 */
const Armchair = () => (
  <group>
    <Box s={[1.56, 0.4, 1.34]} p={[0, 0.36, -0.02]} c="#2c8f88" />
    <Box s={[1.04, 0.16, 1.02]} p={[0, 0.62, 0.12]} c="#63dcc0" />
    <Box s={[1.56, 1.4, 0.3]} p={[0, 1.2, -0.6]} r={[-0.2, 0, 0]} c="#2c8f88" />
    <Box s={[1.02, 0.95, 0.16]} p={[0, 1.24, -0.43]} r={[-0.2, 0, 0]} c="#3aa69e" />
    <Cyl a={[0.16, 0.16, 1.56, 8]} p={[0, 1.92, -0.74]} r={[0, 0, Math.PI / 2]} c="#247a74" />
    {[-1, 1].map((side) => (
      <group key={side}>
        <Box s={[0.28, 0.5, 1.26]} p={[side * 0.66, 0.78, 0]} c="#247a74" />
        <Cyl a={[0.17, 0.17, 1.28, 8]} p={[side * 0.66, 1.03, 0]} r={[Math.PI / 2, 0, 0]} c="#2c8f88" />
        <Cyl a={[0.17, 0.17, 0.04, 8]} p={[side * 0.66, 1.03, 0.65]} r={[Math.PI / 2, 0, 0]} c="#63dcc0" shadow={false} />
      </group>
    ))}
    {/* a throw over one arm */}
    <Box s={[0.34, 0.06, 0.7]} p={[0.66, 1.22, -0.1]} c="#ffd166" shadow={false} />
    <Box s={[0.06, 0.4, 0.7]} p={[0.83, 1.02, -0.1]} c="#ffd166" shadow={false} />
    {[
      [-0.64, -0.52],
      [0.64, -0.52],
      [-0.64, 0.5],
      [0.64, 0.5],
    ].map(([x, z]) => (
      <Cyl key={`${x}${z}`} a={[0.08, 0.06, 0.18, 6]} p={[x, 0.09, z]} c={DARK_WOOD} />
    ))}
  </group>
);

const TeaTable = () => (
  <group>
    <Cyl a={[0.72, 0.72, 0.1, 14]} p={[0, 0.56, 0]} c={WOOD} />
    <Cyl a={[0.1, 0.14, 0.5, 6]} p={[0, 0.27, 0]} c={DARK_WOOD} />
    <Cyl a={[0.38, 0.42, 0.06, 10]} p={[0, 0.03, 0]} c={DARK_WOOD} />
    <Ball radius={0.17} p={[-0.08, 0.76, -0.05]} scale={[1, 0.85, 1]} c={SNOW} />
    <Cone a={[0.05, 0.2, 5]} p={[0.14, 0.78, -0.05]} r={[0, 0, -1.1]} c={SNOW} />
    <Ball radius={0.05} p={[-0.08, 0.92, -0.05]} c="#4da2ff" shadow={false} />
    <Cyl a={[0.075, 0.06, 0.1, 8]} p={[0.3, 0.66, 0.25]} c="#7fd8ff" />
    <Cyl a={[0.075, 0.06, 0.1, 8]} p={[-0.34, 0.66, 0.22]} c="#ff8fb1" />
  </group>
);

const PottedPine = () => (
  <group>
    <Cyl a={[0.34, 0.25, 0.42, 8]} p={[0, 0.21, 0]} c="#b5653f" />
    <Cyl a={[0.07, 0.07, 0.3, 5]} p={[0, 0.5, 0]} c={DARK_WOOD} />
    <Cone a={[0.46, 0.75, 7]} p={[0, 0.95, 0]} c="#2f6b5a" />
    <Cone a={[0.35, 0.65, 7]} p={[0, 1.4, 0]} c="#3a8069" />
    <Cone a={[0.22, 0.5, 7]} p={[0, 1.82, 0]} c="#3a8069" />
    <Ball radius={0.08} p={[0, 2.12, 0]} c="#fff1c9" e={GLOW} shadow={false} />
    <Ball radius={0.06} p={[0.25, 0.9, 0.2]} c="#ff8fb1" e="#ff5d8f" shadow={false} />
    <Ball radius={0.06} p={[-0.2, 1.3, 0.17]} c="#7fd8ff" e="#3aa9e0" shadow={false} />
  </group>
);

const Lantern = () => (
  <group>
    <Cyl a={[0.2, 0.26, 0.08, 6]} p={[0, 0.04, 0]} c={DARK_WOOD} />
    <Cyl a={[0.04, 0.04, 1.5, 5]} p={[0, 0.83, 0]} c={DARK_WOOD} />
    <Box s={[0.34, 0.05, 0.34]} p={[0, 1.56, 0]} c={DARK_WOOD} />
    <Box s={[0.3, 0.38, 0.3]} p={[0, 1.76, 0]} c="#fff1c9" e={GLOW} shadow={false} />
    <Cone a={[0.27, 0.2, 4]} p={[0, 2.05, 0]} r={[0, Math.PI / 4, 0]} c={DARK_WOOD} />
  </group>
);

const CrateStack = () => (
  <group>
    <Box s={[0.8, 0.8, 0.8]} p={[-0.22, 0.4, -0.05]} c="#b98552" />
    <Box s={[0.82, 0.12, 0.82]} p={[-0.22, 0.4, -0.05]} c="#4da2ff" />
    <Box s={[0.66, 0.66, 0.66]} p={[0.45, 0.33, 0.22]} r={[0, 0.35, 0]} c="#a87446" />
    <Box s={[0.6, 0.6, 0.6]} p={[-0.1, 1.1, 0]} r={[0, 0.5, 0]} c="#c79460" />
    <Box s={[0.62, 0.1, 0.62]} p={[-0.1, 1.1, 0]} r={[0, 0.5, 0]} c="#4da2ff" />
  </group>
);

const Bookshelf = () => (
  <group>
    <Box s={[1.7, 2.05, 0.1]} p={[0, 1.02, -0.2]} c={DARK_WOOD} />
    <Box s={[0.1, 2.05, 0.46]} p={[-0.8, 1.02, 0]} c={DARK_WOOD} />
    <Box s={[0.1, 2.05, 0.46]} p={[0.8, 1.02, 0]} c={DARK_WOOD} />
    {[0.05, 0.55, 1.05, 1.55, 2.02].map((y) => (
      <Box key={y} s={[1.6, 0.07, 0.44]} p={[0, y, 0]} c={WOOD} />
    ))}
    {[0, 1, 2].flatMap((row) =>
      [0, 1, 2, 3, 4].map((column) => {
        const height = 0.3 + ((row * 5 + column * 3) % 4) * 0.035;
        return (
          <Box
            key={`${row}:${column}`}
            s={[0.2, height, 0.3]}
            p={[-0.56 + column * 0.27, 0.09 + row * 0.5 + height / 2, 0.02]}
            c={BOOKS[(row * 2 + column) % BOOKS.length]}
            shadow={false}
          />
        );
      }),
    )}
    <Ball radius={0.14} p={[-0.4, 1.73, 0.02]} c="#7fd8ff" e="#3aa9e0" shadow={false} />
    <Box s={[0.5, 0.1, 0.3]} p={[0.25, 1.64, 0.02]} c={BOOKS[3]} shadow={false} />
    <Box s={[0.44, 0.1, 0.28]} p={[0.25, 1.74, 0.02]} r={[0, 0.2, 0]} c={BOOKS[0]} shadow={false} />
  </group>
);

const WoodStove = () => (
  <group>
    <Cyl a={[0.5, 0.55, 0.85, 8]} p={[0, 0.62, 0]} c={IRON} />
    {[0, 2.09, 4.19].map((angle) => (
      <Cyl key={angle} a={[0.05, 0.05, 0.2, 5]} p={[Math.sin(angle) * 0.4, 0.1, Math.cos(angle) * 0.4]} c={SOOT} />
    ))}
    <Cyl a={[0.58, 0.58, 0.07, 8]} p={[0, 1.08, 0]} c={SOOT} />
    <Box s={[0.56, 0.46, 0.05]} p={[0, 0.6, 0.47]} c={SOOT} />
    <Box s={[0.44, 0.34, 0.08]} p={[0, 0.6, 0.49]} c="#ffb35c" e="#ff7a1a" shadow={false} />
    <Cyl a={[0.13, 0.13, 2.1, 6]} p={[0, 2.15, -0.22]} c={IRON} />
    <Cyl a={[0.2, 0.13, 0.12, 6]} p={[0, 3.2, -0.22]} c={SOOT} />
    <Ball radius={0.14} p={[0.15, 1.23, 0.1]} scale={[1, 0.8, 1]} c="#9db3d2" />
  </group>
);

const SnowGlobe = () => (
  <group>
    <Cyl a={[0.28, 0.36, 0.72, 8]} p={[0, 0.36, 0]} c={WOOD} />
    <Cyl a={[0.3, 0.3, 0.1, 12]} p={[0, 0.77, 0]} c={DARK_WOOD} />
    <Cyl a={[0.25, 0.25, 0.05, 12]} p={[0, 0.84, 0]} c={SNOW} shadow={false} />
    <Cone a={[0.1, 0.28, 6]} p={[0, 1, 0]} c="#3a8069" shadow={false} />
    <Ball radius={0.05} p={[0.1, 0.9, 0.06]} c={SNOW} shadow={false} />
    <Ball radius={0.34} p={[0, 1.1, 0]} c="#dff1ff" t={0.35} shadow={false} />
  </group>
);

/** The record turns, slowly, all the time. */
function RecordPlayer() {
  const record = useRef<Group>(null);
  useFrame((_, delta) => {
    if (record.current) record.current.rotation.y -= delta * 2.2;
  });
  return (
    <group>
      <Box s={[0.95, 0.6, 0.6]} p={[0, 0.42, 0]} c={WOOD} />
      {[
        [-0.4, -0.22],
        [0.4, -0.22],
        [-0.4, 0.22],
        [0.4, 0.22],
      ].map(([x, z]) => (
        <Cyl key={`${x}${z}`} a={[0.05, 0.04, 0.14, 5]} p={[x, 0.07, z]} c={DARK_WOOD} />
      ))}
      <Box s={[0.82, 0.3, 0.04]} p={[0, 0.42, 0.31]} c="#c9a36a" />
      <Box s={[0.9, 0.07, 0.56]} p={[0, 0.755, 0]} c={DARK_WOOD} />
      <group ref={record} position={[-0.14, 0.8, 0]}>
        <Cyl a={[0.25, 0.25, 0.025, 18]} c="#141a2b" shadow={false} />
        <Cyl a={[0.085, 0.085, 0.03, 12]} p={[0, 0.005, 0]} c="#ff8fb1" e="#ff5d8f" shadow={false} />
        <Box s={[0.03, 0.032, 0.14]} p={[0.15, 0.002, 0]} c="#3a4460" shadow={false} />
      </group>
      <Box s={[0.04, 0.03, 0.34]} p={[0.24, 0.84, 0]} r={[0, 0.5, 0]} c="#dfe8f5" />
      <Cyl a={[0.04, 0.04, 0.08, 6]} p={[0.32, 0.83, -0.14]} c="#dfe8f5" />
      <Cyl a={[0.04, 0.04, 0.4, 6]} p={[0.3, 1, -0.2]} c={BRASS} />
      <Cone a={[0.34, 0.5, 10]} p={[0.24, 1.36, -0.04]} r={[-2.2, 0, 0]} c={BRASS} />
    </group>
  );
}

/** Two fish swim back and forth. */
function FishTank() {
  const fish = useRef<(Group | null)[]>([]);
  useFrame(({ clock }) => {
    fish.current.forEach((one, index) => {
      if (!one) return;
      const along = Math.sin(clock.elapsedTime * (0.5 + index * 0.2) + index * 2);
      one.position.x = along * 0.36;
      one.rotation.y = Math.cos(clock.elapsedTime * (0.5 + index * 0.2) + index * 2) > 0 ? 0 : Math.PI;
    });
  });
  return (
    <group>
      <Box s={[1.3, 0.62, 0.56]} p={[0, 0.31, 0]} c={DARK_WOOD} />
      <Box s={[1.2, 0.07, 0.48]} p={[0, 0.66, 0]} c="#e8d7a8" shadow={false} />
      <Cone a={[0.07, 0.34, 5]} p={[-0.42, 0.86, -0.08]} c="#3a8069" shadow={false} />
      <Cone a={[0.06, 0.26, 5]} p={[-0.3, 0.82, 0.05]} c="#63dcc0" shadow={false} />
      <Ball radius={0.12} p={[0.44, 0.74, 0]} c={STONE} shadow={false} />
      {[
        ["#ff8a5b", 1, 0.02],
        ["#ffd166", 1.14, -0.1],
      ].map(([colour, y, z], index) => (
        <group key={colour} ref={(group) => void (fish.current[index] = group)} position={[0, y as number, z as number]}>
          <Ball radius={0.085} scale={[1.6, 1, 0.6]} c={colour as string} shadow={false} />
          <Cone a={[0.07, 0.1, 4]} p={[-0.17, 0, 0]} r={[0, 0, -Math.PI / 2]} c={colour as string} shadow={false} />
        </group>
      ))}
      <Box s={[1.24, 0.7, 0.5]} p={[0, 0.98, 0]} c="#7fd0f5" e="#1c6fa3" t={0.4} shadow={false} />
      <Box s={[1.3, 0.06, 0.56]} p={[0, 1.36, 0]} c={DARK_WOOD} />
    </group>
  );
}

const IceSculpture = () => (
  <group>
    <Cyl a={[0.42, 0.5, 0.3, 6]} p={[0, 0.15, 0]} c={STONE} />
    <Cone a={[0.3, 1.35, 5]} p={[0, 0.97, 0]} c={ICE} e="#3aa9e0" />
    <Cone a={[0.17, 0.75, 5]} p={[-0.24, 0.62, 0.05]} r={[0, 0, 0.38]} c={ICE} e="#3aa9e0" />
    <Cone a={[0.15, 0.62, 5]} p={[0.24, 0.56, -0.04]} r={[0, 0, -0.42]} c={ICE} e="#3aa9e0" />
  </group>
);

const ArcadeCabinet = () => (
  <group>
    <Box s={[0.9, 1.9, 0.8]} p={[0, 0.95, -0.05]} c="#3b2f7a" />
    <Box s={[0.94, 0.1, 0.84]} p={[0, 0.05, -0.05]} c="#1d1b3a" />
    <Box s={[0.7, 0.55, 0.06]} p={[0, 1.38, 0.36]} r={[-0.18, 0, 0]} c="#0e1a33" e="#35d6ff" shadow={false} />
    <Box s={[0.9, 0.26, 0.08]} p={[0, 1.8, 0.36]} c="#ff8fb1" e="#ff5d8f" shadow={false} />
    <Box s={[0.9, 0.1, 0.4]} p={[0, 1, 0.5]} r={[0.28, 0, 0]} c="#1d1b3a" />
    <Cyl a={[0.025, 0.025, 0.16, 5]} p={[-0.2, 1.1, 0.5]} c="#dfe8f5" />
    <Ball radius={0.06} p={[-0.2, 1.2, 0.5]} c="#e5484d" shadow={false} />
    <Ball radius={0.045} p={[0.12, 1.07, 0.56]} c="#ffd166" e="#ffd166" shadow={false} />
    <Ball radius={0.045} p={[0.27, 1.09, 0.5]} c="#63dcc0" e="#63dcc0" shadow={false} />
    <Box s={[0.03, 1.5, 0.7]} p={[-0.46, 1, -0.05]} c="#63dcc0" shadow={false} />
    <Box s={[0.03, 1.5, 0.7]} p={[0.46, 1, -0.05]} c="#63dcc0" shadow={false} />
  </group>
);

const LEG_LEAN = Math.atan(0.45 / 1.15);
const LEG_LENGTH = Math.hypot(0.45, 1.15);

const Telescope = () => (
  <group>
    {[0, 2.09, 4.19].map((angle) => (
      <group key={angle} rotation={[0, angle, 0]}>
        <Cyl a={[0.03, 0.035, LEG_LENGTH, 5]} p={[0.225, 0.575, 0]} r={[0, 0, LEG_LEAN]} c={DARK_WOOD} />
      </group>
    ))}
    <Ball radius={0.09} p={[0, 1.17, 0]} c={IRON} />
    <group position={[0, 1.3, 0]} rotation={[0.75, 0, 0]}>
      <Cyl a={[0.13, 0.1, 1.25, 10]} p={[0, 0.2, 0]} c={BRASS} />
      <Cyl a={[0.15, 0.15, 0.1, 10]} p={[0, 0.83, 0]} c={IRON} />
      <Cyl a={[0.05, 0.05, 0.2, 6]} p={[0, -0.5, 0]} c={IRON} />
    </group>
  </group>
);

const IceThrone = () => (
  <group>
    <Box s={[1.15, 0.5, 1.05]} p={[0, 0.25, 0]} c="#9fd8f7" e="#1d6fa8" t={0.9} />
    <Box s={[1.15, 1.7, 0.26]} p={[0, 1.35, -0.4]} c="#9fd8f7" e="#1d6fa8" t={0.9} />
    <Box s={[0.22, 0.42, 0.9]} p={[-0.47, 0.71, 0.05]} c="#bfeaff" e="#1d6fa8" t={0.9} />
    <Box s={[0.22, 0.42, 0.9]} p={[0.47, 0.71, 0.05]} c="#bfeaff" e="#1d6fa8" t={0.9} />
    <Box s={[0.66, 0.1, 0.7]} p={[0, 0.55, 0.12]} c="#6a4fb3" />
    <Cone a={[0.2, 0.75, 5]} p={[0, 2.55, -0.4]} c={ICE} e="#3aa9e0" />
    <Cone a={[0.15, 0.5, 5]} p={[-0.4, 2.42, -0.4]} c={ICE} e="#3aa9e0" />
    <Cone a={[0.15, 0.5, 5]} p={[0.4, 2.42, -0.4]} c={ICE} e="#3aa9e0" />
    <Ball radius={0.09} p={[0, 1.85, -0.25]} c="#ffd166" e="#e0a526" shadow={false} />
  </group>
);

/** Indexed by kind, in the same order as `FURNITURE`. */
const MODELS: (() => JSX.Element)[] = [
  Rug,
  Cushion,
  Armchair,
  TeaTable,
  PottedPine,
  Lantern,
  CrateStack,
  Bookshelf,
  WoodStove,
  SnowGlobe,
  RecordPlayer,
  FishTank,
  IceSculpture,
  ArcadeCabinet,
  Telescope,
  IceThrone,
];

/** One piece of furniture, by kind. Kinds this version does not know are drawn as nothing. */
export function Piece({ kind }: { kind: number }) {
  const Model = MODELS[kind];
  return Model ? <Model /> : null;
}

/** The furniture standing in a den. With `onPick`, clicking a piece picks it up. */
export function Pieces({
  tier,
  placed,
  onPick,
  onUse,
  usable,
}: {
  tier: number;
  placed: Placed[];
  /** Pick a piece up, while the furniture is being arranged. */
  onPick?: (index: number) => void;
  /** Use a piece: walk over and sit or lie on it. Only asked of the kinds `usable` allows. */
  onUse?: (index: number) => void;
  usable?: (kind: number) => boolean;
}) {
  const hover = (cursor: string) => () => void (document.body.style.cursor = cursor);
  return (
    <>
      {shownPieces(tier, placed).map(({ piece, index }) => {
        const at = spotOf(piece);
        const used = !onPick && onUse !== undefined && (usable?.(piece.kind) ?? true);
        const click = (event: ThreeEvent<MouseEvent>) => {
          if (event.delta > 6) return;
          event.stopPropagation();
          if (onPick) onPick(index);
          else onUse?.(index);
        };
        return (
          <group
            key={`${index}:${piece.kind}:${piece.x}:${piece.z}:${piece.turn}`}
            // Rugs can overlap; a hair's difference in height stops them flickering.
            position={[at.x, FURNITURE[piece.kind].solid ? 0 : index * 0.004, at.z]}
            rotation={[0, turnAngle(piece.turn), 0]}
            onClick={onPick || used ? click : undefined}
            onPointerOver={onPick ? hover("grab") : used ? hover("pointer") : undefined}
            onPointerOut={onPick || used ? hover("auto") : undefined}
          >
            <Piece kind={piece.kind} />
          </group>
        );
      })}
    </>
  );
}
