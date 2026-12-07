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
      <Box s={[0.9, 1.6, 0.9]} p={[2.2, 5.1, -0.8]} c={STONE} />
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
      <Cyl a={[0.45, 0.45, 1, 8]} p={[1.8, 0.5, 2.7]} c="#7a5a3c" />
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
