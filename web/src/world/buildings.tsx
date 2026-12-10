/**
 * The town's buildings, modelled from boxes, cylinders and cones. Every building is drawn
 * facing +z with its base at the origin; the scene turns it toward the town square.
 */
import { useFrame } from "@react-three/fiber";
import { useRef } from "react";
import type { Mesh } from "three";
import type { PlaceId } from "./layout";

type Vec3 = [number, number, number];

export const WOOD = "#8a5a3c";
export const DARK_WOOD = "#553625";
export const SNOW = "#f4faff";
export const STONE = "#6f7f96";
export const ICE = "#aee4ff";
export const GLOW = "#ffd27a";

type ShapeProps = {
  p?: Vec3;
  r?: Vec3;
  c: string;
  /** Emissive colour, for lit windows and lamps. */
  e?: string;
  /** Opacity below 1, for ice. */
  t?: number;
  shadow?: boolean;
};

function Material({ c, e, t }: Pick<ShapeProps, "c" | "e" | "t">) {
  return (
    <meshStandardMaterial
      color={c}
      emissive={e ?? "#000000"}
      emissiveIntensity={e ? 1.5 : 0}
      roughness={t === undefined ? 0.95 : 0.15}
      transparent={t !== undefined}
      opacity={t ?? 1}
      flatShading
    />
  );
}

export function Box({ s, p, r, shadow = true, ...look }: ShapeProps & { s: Vec3 }) {
  return (
    <mesh position={p} rotation={r} castShadow={shadow} receiveShadow>
      <boxGeometry args={s} />
      <Material {...look} />
    </mesh>
  );
}

/** A cylinder: `a` is [top radius, bottom radius, height, sides]. */
export function Cyl({ a, p, r, shadow = true, ...look }: ShapeProps & { a: [number, number, number, number] }) {
  return (
    <mesh position={p} rotation={r} castShadow={shadow} receiveShadow>
      <cylinderGeometry args={a} />
      <Material {...look} />
    </mesh>
  );
}

/** A cone: `a` is [radius, height, sides]. */
export function Cone({ a, p, r, shadow = true, ...look }: ShapeProps & { a: [number, number, number] }) {
  return (
    <mesh position={p} rotation={r} castShadow={shadow}>
      <coneGeometry args={a} />
      <Material {...look} />
    </mesh>
  );
}

export function Ball({ radius, p, scale, shadow = true, ...look }: ShapeProps & { radius: number; scale?: Vec3 }) {
  return (
    <mesh position={p} scale={scale} castShadow={shadow} receiveShadow>
      <sphereGeometry args={[radius, 12, 9]} />
      <Material {...look} />
    </mesh>
  );
}

/** A cabin with a snow-covered pitched roof, a door and two lit windows on the front. */
export function Cabin({ w, d, h, wall }: { w: number; d: number; h: number; wall: string }) {
  const rise = w * 0.3;
  const slab = Math.hypot(w / 2, rise) + 0.35;
  const pitch = Math.atan2(rise, w / 2);
  return (
    <group>
      <Box s={[w, h, d]} p={[0, h / 2, 0]} c={wall} />
      <Box s={[w * 0.5, rise, d * 0.98]} p={[0, h + rise * 0.42, 0]} c={wall} />
      <Box s={[slab, 0.28, d + 0.7]} p={[-w / 4, h + rise / 2, 0]} r={[0, 0, pitch]} c={SNOW} />
      <Box s={[slab, 0.28, d + 0.7]} p={[w / 4, h + rise / 2, 0]} r={[0, 0, -pitch]} c={SNOW} />
      <Box s={[1.05, 1.8, 0.12]} p={[0, 0.9, d / 2 + 0.04]} c={DARK_WOOD} />
      <Box s={[0.95, 0.85, 0.1]} p={[-w * 0.3, h * 0.58, d / 2 + 0.04]} c={GLOW} e={GLOW} shadow={false} />
      <Box s={[0.95, 0.85, 0.1]} p={[w * 0.3, h * 0.58, d / 2 + 0.04]} c={GLOW} e={GLOW} shadow={false} />
    </group>
  );
}

/**
 * What makes a shop's cabin more than a box: a stone footing, posts at the corners, a framed
 * door with a step and a lantern, shutters and sills on the windows, a beam along the ridge
 * and icicles under the eaves. Sized to the same numbers as the `Cabin` it goes on.
 */
function Trim({ w, d, h, post = DARK_WOOD, shutter = "#3b4f7a" }: { w: number; d: number; h: number; post?: string; shutter?: string }) {
  const rise = w * 0.3;
  const front = d / 2;
  return (
    <group>
      <Box s={[w + 0.3, 0.5, d + 0.3]} p={[0, 0.25, 0]} c={STONE} />
      {[-1, 1].flatMap((x) =>
        [-1, 1].map((z) => (
          <Box key={`${x}${z}`} s={[0.3, h, 0.3]} p={[(x * w) / 2, h / 2, z * front]} c={post} />
        )),
      )}
      {/* planks: two bands along the front and the sides */}
      {[0.34, 0.68].map((up) => (
        <group key={up}>
          <Box s={[w + 0.06, 0.07, 0.06]} p={[0, h * up, front + 0.02]} c={post} shadow={false} />
          <Box s={[0.06, 0.07, d + 0.06]} p={[-w / 2 - 0.02, h * up, 0]} c={post} shadow={false} />
          <Box s={[0.06, 0.07, d + 0.06]} p={[w / 2 + 0.02, h * up, 0]} c={post} shadow={false} />
        </group>
      ))}
      {/* the door: frame, step, handle and a lantern beside it */}
      <Box s={[1.4, 0.16, 0.2]} p={[0, 1.92, front + 0.08]} c={post} />
      <Box s={[0.16, 1.9, 0.2]} p={[-0.62, 0.95, front + 0.08]} c={post} />
      <Box s={[0.16, 1.9, 0.2]} p={[0.62, 0.95, front + 0.08]} c={post} />
      <Box s={[1.9, 0.18, 0.9]} p={[0, 0.09, front + 0.5]} c={STONE} />
      <Ball radius={0.07} p={[0.32, 0.95, front + 0.13]} c={GLOW} shadow={false} />
      <Box s={[0.08, 0.08, 0.34]} p={[0.95, 2.05, front + 0.2]} c={post} shadow={false} />
      <Box s={[0.2, 0.28, 0.2]} p={[0.95, 1.86, front + 0.34]} c={GLOW} e={GLOW} shadow={false} />
      {/* windows: a sill, a cross bar and a shutter each side */}
      {[-1, 1].map((side) => {
        const x = side * w * 0.3;
        const y = h * 0.58;
        return (
          <group key={side}>
            <Box s={[1.2, 0.1, 0.22]} p={[x, y - 0.5, front + 0.1]} c={SNOW} shadow={false} />
            <Box s={[0.06, 0.85, 0.05]} p={[x, y, front + 0.11]} c={post} shadow={false} />
            <Box s={[0.95, 0.06, 0.05]} p={[x, y, front + 0.11]} c={post} shadow={false} />
            <Box s={[0.26, 0.95, 0.07]} p={[x - 0.62, y, front + 0.07]} c={shutter} shadow={false} />
            <Box s={[0.26, 0.95, 0.07]} p={[x + 0.62, y, front + 0.07]} c={shutter} shadow={false} />
          </group>
        );
      })}
      {/* a round window in the gable, a beam along the ridge, and icicles under the eaves */}
      <Cyl a={[0.34, 0.34, 0.1, 10]} p={[0, h + rise * 0.42, front - 0.02]} r={[Math.PI / 2, 0, 0]} c={GLOW} e={GLOW} shadow={false} />
      <Box s={[0.22, 0.22, d + 0.9]} p={[0, h + rise + 0.12, 0]} c={post} />
      {[-0.42, -0.26, -0.1, 0.1, 0.26, 0.42].map((along, index) => (
        <group key={along}>
          <Cone a={[0.06, 0.3 + (index % 3) * 0.12, 4]} p={[-w / 2 - 0.3, h - 0.28 - (index % 3) * 0.06, along * d]} r={[Math.PI, 0, 0]} c={ICE} t={0.8} shadow={false} />
          <Cone a={[0.06, 0.3 + ((index + 1) % 3) * 0.12, 4]} p={[w / 2 + 0.3, h - 0.28 - ((index + 1) % 3) * 0.06, along * d]} r={[Math.PI, 0, 0]} c={ICE} t={0.8} shadow={false} />
        </group>
      ))}
    </group>
  );
}

/** A board with a painted band, hung over a door to say what the place is. */
function SignBoard({ p, w, colour }: { p: Vec3; w: number; colour: string }) {
  return (
    <group position={p}>
      <Box s={[w, 0.7, 0.12]} c={DARK_WOOD} />
      <Box s={[w - 0.24, 0.42, 0.06]} p={[0, 0, 0.06]} c={colour} e={colour} shadow={false} />
    </group>
  );
}

/** A string of small lit flags between two points at the same height. */
function Bunting({ from, to, colours }: { from: Vec3; to: Vec3; colours: string[] }) {
  const count = 7;
  return (
    <group>
      {Array.from({ length: count }, (_, index) => {
        const t = (index + 0.5) / count;
        // The string sags in the middle.
        const sag = Math.sin(t * Math.PI) * 0.35;
        return (
          <Box
            key={index}
            s={[0.3, 0.34, 0.04]}
            p={[from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t - sag, from[2] + (to[2] - from[2]) * t]}
            r={[0, Math.atan2(to[0] - from[0], to[2] - from[2]) + Math.PI / 2, 0]}
            c={colours[index % colours.length]}
            shadow={false}
          />
        );
      })}
    </group>
  );
}

/** A barrel, stood on end. */
function Barrel({ p }: { p: Vec3 }) {
  return (
    <group position={p}>
      <Cyl a={[0.42, 0.42, 1, 9]} p={[0, 0.5, 0]} c="#7a5a3c" />
      <Cyl a={[0.45, 0.45, 0.08, 9]} p={[0, 0.25, 0]} c={DARK_WOOD} shadow={false} />
      <Cyl a={[0.45, 0.45, 0.08, 9]} p={[0, 0.78, 0]} c={DARK_WOOD} shadow={false} />
    </group>
  );
}

/** Smoke from a chimney: a few puffs that rise and thin away. */
export function Smoke({ p }: { p: Vec3 }) {
  const puffs = useRef<(Mesh | null)[]>([]);
  useFrame(({ clock }) => {
    puffs.current.forEach((puff, index) => {
      if (!puff) return;
      const life = (clock.elapsedTime * 0.35 + index / 3) % 1;
      puff.position.set(p[0] + Math.sin(life * 4 + index) * 0.25, p[1] + life * 2.6, p[2]);
      puff.scale.setScalar(0.35 + life * 0.7);
      (puff.material as { opacity: number }).opacity = 0.55 * (1 - life);
    });
  });
  return (
    <>
      {[0, 1, 2].map((index) => (
        <mesh key={index} ref={(mesh) => void (puffs.current[index] = mesh)}>
          <sphereGeometry args={[0.4, 8, 6]} />
          <meshStandardMaterial color="#dfe9f7" transparent opacity={0.5} depthWrite={false} flatShading />
        </mesh>
      ))}
    </>
  );
}

function Cafe() {
  return (
    <group>
      <Cabin w={7.4} d={5.4} h={3.2} wall="#9a5f43" />
      <Trim w={7.4} d={5.4} h={3.2} shutter="#ff5d8f" />
      <SignBoard p={[0, 4.15, 2.8]} w={2.6} colour="#ff8fb1" />
      <Bunting from={[-3.7, 3.1, 4.6]} to={[3.7, 3.1, 4.6]} colours={["#ff5d8f", "#ffd166", "#63dcc0", "#f4faff"]} />
      {/* posts for the bunting, a menu board and a planter either side of the door */}
      <Cyl a={[0.07, 0.07, 3.2, 5]} p={[-3.7, 1.6, 4.6]} c={DARK_WOOD} />
      <Cyl a={[0.07, 0.07, 3.2, 5]} p={[3.7, 1.6, 4.6]} c={DARK_WOOD} />
      <group position={[1.75, 0, 3.4]} rotation={[0, -0.3, 0]}>
        <Box s={[0.8, 1.2, 0.08]} p={[0, 0.62, 0]} r={[-0.2, 0, 0]} c={DARK_WOOD} />
        <Box s={[0.62, 0.9, 0.04]} p={[0, 0.66, 0.05]} r={[-0.2, 0, 0]} c="#22324f" shadow={false} />
      </group>
      {[-1.5, 1.5].map((x) => (
        <group key={x} position={[x * 0.75, 0, 3.1]}>
          <Box s={[0.6, 0.4, 0.5]} p={[x > 0 ? 2.3 : -2.3, 0.2, 0]} c={WOOD} />
          <Cone a={[0.28, 0.8, 6]} p={[x > 0 ? 2.3 : -2.3, 0.8, 0]} c="#1f5a46" />
        </group>
      ))}
      {/* stools at the tables */}
      {[-3.9, -1.7, 1.7, 3.9].map((x) => (
        <Cyl key={x} a={[0.3, 0.3, 0.5, 8]} p={[x, 0.25, 4.4 + (Math.abs(x) > 3 ? 0.5 : -0.2)]} c={DARK_WOOD} />
      ))}
      <Box s={[0.9, 1.6, 0.9]} p={[2.2, 5.1, -0.8]} c={STONE} />
      <Box s={[1.1, 0.2, 1.1]} p={[2.2, 5.95, -0.8]} c={SNOW} />
      <Smoke p={[2.2, 6.1, -0.8]} />
      {/* awning and a headphones sign over the door */}
      <Box s={[3.4, 0.16, 1.3]} p={[0, 2.35, 3.2]} r={[0.22, 0, 0]} c="#ff5d8f" />
      <mesh position={[0, 3.25, 2.78]}>
        <torusGeometry args={[0.42, 0.07, 6, 14, Math.PI]} />
        <meshStandardMaterial color="#ffe1ec" emissive="#ff5d8f" emissiveIntensity={1.2} />
      </mesh>
      <Cyl a={[0.16, 0.16, 0.14, 10]} p={[-0.42, 3.2, 2.78]} r={[0, 0, Math.PI / 2]} c="#ff5d8f" e="#ff5d8f" />
      <Cyl a={[0.16, 0.16, 0.14, 10]} p={[0.42, 3.2, 2.78]} r={[0, 0, Math.PI / 2]} c="#ff5d8f" e="#ff5d8f" />
      {/* tables outside */}
      {[-2.8, 2.8].map((x) => (
        <group key={x} position={[x, 0, 4.4]}>
          <Cyl a={[0.7, 0.7, 0.12, 10]} p={[0, 0.85, 0]} c={WOOD} />
          <Cyl a={[0.1, 0.1, 0.85, 6]} p={[0, 0.42, 0]} c={DARK_WOOD} />
          <Ball radius={0.16} p={[0.15, 1.02, 0.1]} c={GLOW} e={GLOW} shadow={false} />
        </group>
      ))}
      <pointLight position={[0, 2.4, 4.2]} color="#ffb764" intensity={55} distance={16} decay={2} />
    </group>
  );
}

function Wharf() {
  return (
    <group>
      <Cabin w={6.6} d={5} h={3.4} wall="#2f6f8f" />
      <Trim w={6.6} d={5} h={3.4} shutter="#e8f0fb" />
      <SignBoard p={[0, 4.25, 2.6]} w={2.4} colour="#7fd8ff" />
      {/* barrels, a coil of rope, a life ring by the door and a lamp at the end of the pier */}
      <Barrel p={[2.6, 0, 3.1]} />
      <Barrel p={[-2.4, 0, 3.2]} />
      <Barrel p={[-2.9, 0, 2.4]} />
      <mesh position={[-1.75, 1.7, 2.6]}>
        <torusGeometry args={[0.34, 0.1, 6, 14]} />
        <meshStandardMaterial color="#f4faff" />
      </mesh>
      <mesh position={[1.6, 0.14, 3.9]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.42, 0.13, 6, 12]} />
        <meshStandardMaterial color="#c9a36b" />
      </mesh>
      <Cyl a={[0.08, 0.08, 2.6, 5]} p={[1.3, 1.7, -13.8]} c={DARK_WOOD} />
      <Ball radius={0.24} p={[1.3, 3.1, -13.8]} c={GLOW} e={GLOW} shadow={false} />
      <pointLight position={[1.3, 3.1, -13.8]} color="#ffd9a0" intensity={30} distance={14} decay={2} />
      {/* planks across the pier, and a rail along one side */}
      {[-3, -5, -7, -9, -11, -13].map((z) => (
        <Box key={z} s={[2.84, 0.04, 0.08]} p={[0, 0.52, z]} c={DARK_WOOD} shadow={false} />
      ))}
      <Box s={[0.1, 0.1, 10.4]} p={[-1.3, 1.15, -8.6]} c={DARK_WOOD} />
      <pointLight position={[0, 2.6, 3.6]} color="#bfeaff" intensity={34} distance={14} decay={2} />
      {/* a pier running out toward the lake behind */}
      <Box s={[2.8, 0.3, 12]} p={[0, 0.35, -8.4]} c={WOOD} />
      {[-3.5, -7.5, -11.5, -13.8].map((z) => (
        <group key={z}>
          <Cyl a={[0.2, 0.2, 1.6, 6]} p={[-1.3, 0.4, z]} c={DARK_WOOD} />
          <Cyl a={[0.2, 0.2, 1.6, 6]} p={[1.3, 0.4, z]} c={DARK_WOOD} />
        </group>
      ))}
      {/* crates waiting to be hauled */}
      <Box s={[1.3, 1.3, 1.3]} p={[3.6, 0.65, 3.4]} c="#b98552" />
      <Box s={[1.3, 1.3, 1.3]} p={[5, 0.65, 3]} r={[0, 0.3, 0]} c="#a87446" />
      <Box s={[1.2, 1.2, 1.2]} p={[4.2, 1.9, 3.2]} r={[0, 0.5, 0]} c="#c79460" />
      <Box s={[1.1, 1.1, 1.1]} p={[-3.8, 0.55, 3.5]} c="#a87446" />
      {/* loading crane */}
      <Cyl a={[0.18, 0.22, 5.2, 6]} p={[-4.6, 2.6, -1.4]} c={DARK_WOOD} />
      <Box s={[0.25, 0.25, 3.6]} p={[-4.6, 5.1, 0.2]} c={DARK_WOOD} />
      <Cyl a={[0.03, 0.03, 1.8, 4]} p={[-4.6, 4.2, 1.9]} c="#1d2b4a" />
      <Box s={[0.8, 0.8, 0.8]} p={[-4.6, 3, 1.9]} c="#c79460" />
    </group>
  );
}

function Stall({ p, r, awning }: { p: Vec3; r: number; awning: string }) {
  return (
    <group position={p} rotation={[0, r, 0]}>
      {[
        [-1.4, -0.8],
        [1.4, -0.8],
        [-1.4, 0.8],
        [1.4, 0.8],
      ].map(([x, z]) => (
        <Cyl key={`${x}${z}`} a={[0.09, 0.09, 2.6, 5]} p={[x, 1.3, z]} c={DARK_WOOD} />
      ))}
      <Box s={[3.1, 0.9, 1]} p={[0, 0.45, 0.6]} c={WOOD} />
      <Box s={[3.5, 0.14, 2.3]} p={[0, 2.7, 0.15]} r={[0.2, 0, 0]} c={awning} />
      <Box s={[0.7, 0.14, 2.32]} p={[-0.7, 2.72, 0.15]} r={[0.2, 0, 0]} c={SNOW} />
      <Box s={[0.7, 0.14, 2.32]} p={[0.7, 2.72, 0.15]} r={[0.2, 0, 0]} c={SNOW} />
      <Ball radius={0.2} p={[-0.8, 1.05, 0.6]} c="#ff8a5b" />
      <Ball radius={0.2} p={[0, 1.05, 0.6]} c="#63dcc0" />
      <Ball radius={0.2} p={[0.8, 1.05, 0.6]} c="#ffd166" />
      <Ball radius={0.14} p={[0, 2.25, 1.15]} c={GLOW} e={GLOW} shadow={false} />
    </group>
  );
}

function Bazaar() {
  return (
    <group>
      <Stall p={[-3.4, 0, 0.4]} r={0.35} awning="#e5484d" />
      <Stall p={[0, 0, -0.8]} r={0} awning="#2f9c95" />
      <Stall p={[3.4, 0, 0.4]} r={-0.35} awning="#e0a526" />
      <Box s={[0.9, 0.9, 0.9]} p={[-1.7, 0.45, 2.6]} c="#b98552" />
      <Barrel p={[1.8, 0, 2.7]} />
      <Barrel p={[4.6, 0, 2.4]} />
      {/* a gateway over the way in, hung with flags and lanterns */}
      <Cyl a={[0.14, 0.16, 4.4, 6]} p={[-5.3, 2.2, 3.4]} c={DARK_WOOD} />
      <Cyl a={[0.14, 0.16, 4.4, 6]} p={[5.3, 2.2, 3.4]} c={DARK_WOOD} />
      <Box s={[11, 0.22, 0.22]} p={[0, 4.3, 3.4]} c={DARK_WOOD} />
      <SignBoard p={[0, 4.75, 3.4]} w={3.4} colour="#4da2ff" />
      <Bunting from={[-5.3, 4.05, 3.4]} to={[5.3, 4.05, 3.4]} colours={["#e5484d", "#2f9c95", "#e0a526", "#f4faff"]} />
      {[-3.6, 3.6].map((x) => (
        <group key={x}>
          <Cyl a={[0.02, 0.02, 0.5, 4]} p={[x, 3.95, 3.4]} c="#1d2b4a" shadow={false} />
          <Ball radius={0.2} p={[x, 3.6, 3.4]} c={GLOW} e={GLOW} shadow={false} />
        </group>
      ))}
      {/* sacks and a stack of crates between the stalls, and a rug in front */}
      <Ball radius={0.42} p={[-4.8, 0.3, 2.1]} scale={[1, 0.75, 1]} c="#c9b28a" />
      <Ball radius={0.36} p={[-4.2, 0.26, 2.6]} scale={[1, 0.75, 1]} c="#b89f77" />
      <Box s={[0.8, 0.8, 0.8]} p={[-1.7, 1.25, 2.6]} r={[0, 0.4, 0]} c="#a87446" />
      <Box s={[3.2, 0.04, 1.8]} p={[0, 0.03, 2.4]} c="#7d3f6e" shadow={false} />
      <Box s={[2.6, 0.045, 1.2]} p={[0, 0.035, 2.4]} c="#e0a526" shadow={false} />
      <pointLight position={[0, 2.6, 2.4]} color="#ffc673" intensity={45} distance={15} decay={2} />
    </group>
  );
}

function Lodge() {
  const beacon = useRef<Mesh>(null);
  useFrame(({ clock }) => {
    if (beacon.current) beacon.current.scale.setScalar(1 + Math.sin(clock.elapsedTime * 2) * 0.12);
  });
  return (
    <group>
      <Cyl a={[2.5, 3, 7.4, 8]} p={[0, 3.7, 0]} c={STONE} />
      <Cyl a={[3.2, 2.8, 0.6, 8]} p={[0, 7.6, 0]} c="#58677d" />
      {[0, 1, 2, 3, 4, 5, 6, 7].map((index) => {
        const angle = (index / 8) * Math.PI * 2;
        return (
          <Box
            key={index}
            s={[0.7, 0.7, 0.7]}
            p={[Math.sin(angle) * 2.85, 8.2, Math.cos(angle) * 2.85]}
            r={[0, angle, 0]}
            c="#58677d"
          />
        );
      })}
      <Cone a={[3.4, 0.5, 8]} p={[0, 7.95, 0]} c={SNOW} shadow={false} />
      <mesh ref={beacon} position={[0, 9.4, 0]}>
        <sphereGeometry args={[0.6, 12, 9]} />
        <meshStandardMaterial color="#baf3ff" emissive="#5fe0ff" emissiveIntensity={2.6} />
      </mesh>
      <pointLight position={[0, 9.4, 0]} color="#6fe6ff" intensity={90} distance={30} decay={2} />
      <Box s={[1.2, 2, 0.2]} p={[0, 1, 2.92]} c={DARK_WOOD} />
      {/* a stone skirt, a porch over the door, buttresses, a band of stone halfway up and a banner */}
      <Cyl a={[3.25, 3.45, 0.7, 8]} p={[0, 0.35, 0]} c="#58677d" />
      <Cyl a={[2.82, 2.86, 0.3, 8]} p={[0, 3.9, 0]} c="#58677d" />
      <Box s={[0.24, 2.3, 0.3]} p={[-0.85, 1.15, 3.2]} c="#58677d" />
      <Box s={[0.24, 2.3, 0.3]} p={[0.85, 1.15, 3.2]} c="#58677d" />
      <Box s={[2.3, 0.22, 1]} p={[0, 2.42, 3.25]} r={[0.25, 0, 0]} c={SNOW} />
      <Box s={[2, 0.2, 1]} p={[0, 0.1, 3.5]} c="#58677d" />
      {[1, 3, 5, 7].map((index) => {
        const angle = (index / 8) * Math.PI * 2;
        return (
          <Box key={index} s={[0.7, 3.2, 1.1]} p={[Math.sin(angle) * 3.05, 1.6, Math.cos(angle) * 3.05]} r={[0, angle, 0]} c="#58677d" />
        );
      })}
      <Box s={[0.9, 2.4, 0.06]} p={[0, 5.6, 2.62]} r={[-0.07, 0, 0]} c="#2f7fe0" shadow={false} />
      <Box s={[0.5, 0.5, 0.07]} p={[0, 5.9, 2.66]} r={[-0.07, 0, Math.PI / 4]} c="#baf3ff" e="#5fe0ff" shadow={false} />
      {[-1.9, 1.9].map((x) => (
        <Box key={x} s={[0.5, 0.9, 0.2]} p={[x, 2.6, 2.1]} r={[0, x > 0 ? 0.74 : -0.74, 0]} c={GLOW} e={GLOW} shadow={false} />
      ))}
      <Box s={[0.5, 0.9, 0.2]} p={[-1.9, 5.6, 1.9]} r={[0, -0.78, 0]} c={GLOW} e={GLOW} shadow={false} />
      <Box s={[0.5, 0.9, 0.2]} p={[0, 4.6, 2.72]} c={GLOW} e={GLOW} shadow={false} />
      <Box s={[0.5, 0.9, 0.2]} p={[1.9, 5.6, 1.9]} r={[0, 0.78, 0]} c={GLOW} e={GLOW} shadow={false} />
    </group>
  );
}

function Academy() {
  return (
    <group>
      <Box s={[10, 0.4, 7.2]} p={[0, 0.2, 0.4]} c="#93a3bb" />
      <Box s={[9.2, 0.4, 6.4]} p={[0, 0.6, 0.2]} c="#a3b2c8" />
      <Box s={[8.4, 3.6, 4.8]} p={[0, 2.6, -0.4]} c="#3b4f7a" />
      {[-3.3, -1.1, 1.1, 3.3].map((x) => (
        <Cyl key={x} a={[0.32, 0.36, 3.6, 8]} p={[x, 2.6, 2.6]} c="#e8f0fb" />
      ))}
      <Box s={[9.2, 0.5, 6.2]} p={[0, 4.65, 0.2]} c="#e8f0fb" />
      {/* pediment: a triangular prism lying on its side */}
      <Cyl a={[2.5, 2.5, 6, 3]} p={[0, 5.5, 0.2]} r={[Math.PI / 2, 0, 0]} c="#3b4f7a" />
      <Box s={[8.8, 0.22, 6.4]} p={[0, 4.95, 0.2]} c={SNOW} />
      <Box s={[1.4, 2.2, 0.2]} p={[0, 1.9, 2.02]} c={DARK_WOOD} />
      <Box s={[1, 1.3, 0.12]} p={[-2.6, 2.9, 2.02]} c={GLOW} e={GLOW} shadow={false} />
      <Box s={[1, 1.3, 0.12]} p={[2.6, 2.9, 2.02]} c={GLOW} e={GLOW} shadow={false} />
      {/* steps up to the door, a third window row, braziers either side and a crest on the pediment */}
      <Box s={[4.4, 0.27, 1.3]} p={[0, 0.14, 4.3]} c="#b3c0d4" />
      <Box s={[3.8, 0.27, 0.9]} p={[0, 0.4, 3.9]} c="#c2cde0" />
      <Box s={[1.8, 0.2, 0.3]} p={[0, 3.12, 2.06]} c="#e8f0fb" />
      {[-2.6, 2.6].map((x) => (
        <Box key={x} s={[1.2, 0.12, 0.2]} p={[x, 2.2, 2.06]} c="#e8f0fb" shadow={false} />
      ))}
      {[-3.6, 3.6].map((x) => (
        <Box key={x} s={[0.12, 2.2, 1.1]} p={[x > 0 ? 4.22 : -4.22, 2.9, -0.4]} c={GLOW} e={GLOW} shadow={false} />
      ))}
      {[-4.2, 4.2].map((x) => (
        <group key={x} position={[x, 0.8, 3.3]}>
          <Cyl a={[0.3, 0.2, 0.9, 6]} p={[0, 0.45, 0]} c="#58677d" />
          <Cone a={[0.24, 0.5, 6]} p={[0, 1.15, 0]} c="#ffb764" e="#ff8a3d" shadow={false} />
        </group>
      ))}
      <pointLight position={[0, 2.4, 4.6]} color="#ffb764" intensity={45} distance={16} decay={2} />
      <Cyl a={[0.62, 0.62, 0.12, 6]} p={[0, 5.55, 3.24]} r={[Math.PI / 2, 0, 0]} c="#4da2ff" e="#2f7fe0" shadow={false} />
      <Box s={[0.26, 1.9, 0.26]} p={[-4.3, 1.75, 3.1]} c="#e8f0fb" />
      {/* flag */}
      <Cyl a={[0.07, 0.07, 4.4, 5]} p={[4.9, 2.6, 3.4]} c="#dfe8f5" />
      <Box s={[1.5, 0.9, 0.06]} p={[5.68, 4.3, 3.4]} c="#4da2ff" />
    </group>
  );
}

function Market() {
  return (
    <group>
      <Cabin w={5.2} d={4} h={2.8} wall="#7a5a3c" />
      <Trim w={5.2} d={4} h={2.8} shutter="#2f9c95" />
      <SignBoard p={[0, 3.65, 2.1]} w={2.2} colour="#aee4ff" />
      {/* a striped awning over the front, on two posts */}
      <Box s={[5.6, 0.12, 1.7]} p={[0, 2.5, 2.8]} r={[0.24, 0, 0]} c="#2f9c95" />
      {[-2.1, -0.7, 0.7, 2.1].map((x) => (
        <Box key={x} s={[0.7, 0.13, 1.72]} p={[x, 2.51, 2.8]} r={[0.24, 0, 0]} c={SNOW} shadow={false} />
      ))}
      <Cyl a={[0.06, 0.06, 2.3, 5]} p={[-2.7, 1.15, 3.55]} c={DARK_WOOD} />
      <Cyl a={[0.06, 0.06, 2.3, 5]} p={[2.7, 1.15, 3.55]} c={DARK_WOOD} />
      {/* a sled loaded with ice, and a chimney */}
      <group position={[1.9, 0, 5.2]} rotation={[0, 0.5, 0]}>
        <Box s={[1.5, 0.1, 0.8]} p={[0, 0.3, 0]} c={WOOD} />
        <Box s={[1.7, 0.08, 0.08]} p={[0, 0.08, -0.34]} c={DARK_WOOD} />
        <Box s={[1.7, 0.08, 0.08]} p={[0, 0.08, 0.34]} c={DARK_WOOD} />
        <Box s={[0.6, 0.6, 0.6]} p={[-0.3, 0.66, 0]} c={ICE} e="#3aa9e0" t={0.72} shadow={false} />
        <Box s={[0.5, 0.5, 0.5]} p={[0.36, 0.61, 0.05]} r={[0, 0.3, 0]} c={ICE} e="#3aa9e0" t={0.72} shadow={false} />
      </group>
      <Box s={[0.7, 1.3, 0.7]} p={[-1.5, 4.1, -0.6]} c={STONE} />
      <Smoke p={[-1.5, 4.9, -0.6]} />
      <pointLight position={[0, 2.2, 3.4]} color="#bfeaff" intensity={40} distance={14} decay={2} />
      {/* ice for sale */}
      {[
        [2.9, 0.4, 2.6],
        [3.8, 0.4, 2.3],
        [3.3, 1.2, 2.5],
        [-3, 0.4, 2.6],
        [-3.9, 0.4, 2.2],
      ].map(([x, y, z]) => (
        <Box key={`${x}${y}`} s={[0.8, 0.8, 0.8]} p={[x, y, z]} c={ICE} e="#3aa9e0" t={0.72} shadow={false} />
      ))}
      {/* a snow cone on a pole */}
      <Cyl a={[0.06, 0.06, 3.2, 5]} p={[-2.9, 1.6, 2.9]} c={DARK_WOOD} />
      <Cone a={[0.42, 0.9, 8]} p={[-2.9, 3.4, 2.9]} r={[Math.PI, 0, 0]} c="#f2c08a" />
      <Ball radius={0.46} p={[-2.9, 4, 2.9]} c="#ff8fb1" e="#ff5d8f" />
      {/* hats on a rack */}
      <Cyl a={[0.05, 0.05, 1.9, 5]} p={[1.6, 0.95, 2.7]} c={DARK_WOOD} />
      <Ball radius={0.3} p={[1.6, 2, 2.7]} scale={[1, 0.7, 1]} c="#ff8a5b" />
      <Cone a={[0.24, 0.42, 4]} p={[1.6, 1.45, 2.7]} c="#bfeaff" e="#5fc8ff" />
    </group>
  );
}

function Post() {
  return (
    <group>
      <Cyl a={[0.1, 0.1, 2.6, 5]} p={[-1.1, 1.3, 0]} c={DARK_WOOD} />
      <Cyl a={[0.1, 0.1, 2.6, 5]} p={[1.1, 1.3, 0]} c={DARK_WOOD} />
      <Box s={[2.6, 1.5, 0.14]} p={[0, 1.75, 0]} c="#b98552" />
      <Box s={[2.9, 0.18, 0.5]} p={[0, 2.62, 0]} c={SNOW} />
      {[
        [-0.8, 2.05, "#ffd166"],
        [-0.1, 1.9, "#63dcc0"],
        [0.7, 2.1, "#ff8fb1"],
        [-0.5, 1.4, "#a99bff"],
        [0.4, 1.45, "#f4faff"],
      ].map(([x, y, colour]) => (
        <Box key={`${x}${y}`} s={[0.5, 0.42, 0.04]} p={[x as number, y as number, 0.1]} c={colour as string} shadow={false} />
      ))}
      {/* a little roof over the board, a parcel sled and a lamp */}
      <Box s={[1.7, 0.14, 0.9]} p={[-0.72, 2.95, 0]} r={[0, 0, 0.42]} c={SNOW} />
      <Box s={[1.7, 0.14, 0.9]} p={[0.72, 2.95, 0]} r={[0, 0, -0.42]} c={SNOW} />
      <Box s={[0.7, 0.5, 0.6]} p={[-1.9, 0.25, 0.7]} r={[0, 0.3, 0]} c="#b98552" />
      <Box s={[0.5, 0.4, 0.45]} p={[-1.85, 0.7, 0.68]} r={[0, 0.7, 0]} c="#c79460" />
      <Box s={[0.72, 0.06, 0.08]} p={[-1.9, 0.52, 0.7]} r={[0, 0.3, 0]} c="#e5484d" shadow={false} />
      {/* mailbox */}
      <Cyl a={[0.08, 0.08, 1.2, 5]} p={[1.9, 0.6, 0.6]} c={DARK_WOOD} />
      <Box s={[0.6, 0.45, 0.8]} p={[1.9, 1.35, 0.6]} c="#e5484d" />
    </group>
  );
}

/** The Well fills as the town donates. `progress` runs from 0 to 1; `built` counts finished wells. */
function Well({ progress, built }: { progress: number; built: number }) {
  return (
    <group>
      <Cyl a={[1.5, 1.6, 1.1, 10]} p={[0, 0.55, 0]} c={STONE} />
      <Cyl a={[1.2, 1.2, 0.08, 10]} p={[0, 0.2 + progress * 0.85, 0]} c="#7fd8ff" e="#3aa9e0" t={0.85} shadow={false} />
      <Cyl a={[0.1, 0.1, 2.6, 5]} p={[-1.35, 1.9, 0]} c={DARK_WOOD} />
      <Cyl a={[0.1, 0.1, 2.6, 5]} p={[1.35, 1.9, 0]} c={DARK_WOOD} />
      <Box s={[2, 0.2, 1.7]} p={[-0.82, 3.45, 0]} r={[0, 0, 0.5]} c={SNOW} />
      <Box s={[2, 0.2, 1.7]} p={[0.82, 3.45, 0]} r={[0, 0, -0.5]} c={SNOW} />
      <Cyl a={[0.07, 0.07, 2.7, 5]} p={[0, 3, 0]} r={[0, 0, Math.PI / 2]} c={DARK_WOOD} />
      <Cyl a={[0.26, 0.2, 0.4, 8]} p={[0, 2.1, 0]} c={WOOD} />
      {/* one flag per well the town has finished, up to six */}
      {Array.from({ length: Math.min(built, 6) }, (_, index) => {
        const angle = (index / 6) * Math.PI * 2 + 0.5;
        const x = Math.sin(angle) * 2.5;
        const z = Math.cos(angle) * 2.5;
        return (
          <group key={index} position={[x, 0, z]}>
            <Cyl a={[0.04, 0.04, 1.6, 4]} p={[0, 0.8, 0]} c="#dfe8f5" />
            <Box s={[0.5, 0.32, 0.04]} p={[0.27, 1.42, 0]} c="#63dcc0" shadow={false} />
          </group>
        );
      })}
    </group>
  );
}

export function Building({
  id,
  wellProgress,
  wellsBuilt,
}: {
  id: PlaceId;
  wellProgress: number;
  wellsBuilt: number;
}) {
  switch (id) {
    case "cafe":
      return <Cafe />;
    case "wharf":
      return <Wharf />;
    case "bazaar":
      return <Bazaar />;
    case "lodge":
      return <Lodge />;
    case "academy":
      return <Academy />;
    case "market":
      return <Market />;
    case "post":
      return <Post />;
    case "well":
      return <Well progress={wellProgress} built={wellsBuilt} />;
  }
}

export function Snowman({ p }: { p: Vec3 }) {
  return (
    <group position={p}>
      <Ball radius={0.75} p={[0, 0.7, 0]} c={SNOW} />
      <Ball radius={0.55} p={[0, 1.7, 0]} c={SNOW} />
      <Ball radius={0.4} p={[0, 2.45, 0]} c={SNOW} />
      <Cone a={[0.08, 0.4, 5]} p={[0, 2.45, 0.5]} r={[Math.PI / 2, 0, 0]} c="#ff8a5b" />
      <Ball radius={0.05} p={[-0.14, 2.56, 0.36]} c="#0a1428" shadow={false} />
      <Ball radius={0.05} p={[0.14, 2.56, 0.36]} c="#0a1428" shadow={false} />
    </group>
  );
}
