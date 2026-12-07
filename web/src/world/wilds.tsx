/**
 * What there is out in the hills, past the last dens: the trail up the big hill and the
 * lanterns along it, the ramps of packed snow beside it, the boulders, and the sights a yeti
 * can find by going to look. Where everything stands is worked out in land.ts; this draws it.
 */
import { useFrame } from "@react-three/fiber";
import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import * as THREE from "three";
import { Ball, Box, Cabin, Cyl, DARK_WOOD, GLOW, Smoke, SNOW, STONE, WOOD } from "./buildings";
import { Gathered } from "./instanced";
import { SpotLabel } from "./labels";
import type { Kicker, Land, Sight, SightId } from "./land";
import { seeded } from "./layout";
import { player } from "./state";

type Vec3 = [number, number, number];

const TRODDEN = new THREE.MeshStandardMaterial({ color: "#c3d2e8", roughness: 1, flatShading: true });
const PACKED = new THREE.MeshStandardMaterial({ color: "#cbd9f1", roughness: 1, flatShading: true, side: THREE.DoubleSide });
const BOULDER = new THREE.MeshStandardMaterial({ color: "#55688f", roughness: 1, flatShading: true });
const SNOW_CAP = new THREE.MeshStandardMaterial({ color: "#f4faff", roughness: 1, flatShading: true });
const POST = new THREE.MeshStandardMaterial({ color: "#3a2a22", roughness: 0.95, flatShading: true });
const LANTERN = new THREE.MeshStandardMaterial({ color: "#fff1c9", emissive: "#ffb45e", emissiveIntensity: 1.7 });
const MARKER = new THREE.MeshStandardMaterial({ color: "#ff7a45", emissive: "#ff5a1f", emissiveIntensity: 0.9, flatShading: true });
const OLD_STONE = "#56678a";
const SUI_BLUE = "#4da2ff";

// ---------- the trail ----------

/** The trodden path up the hill: a ribbon laid on the snow, a little above it so that it shows. */
function Trail({ land }: { land: Land }) {
  const geometry = useMemo(() => {
    const points = land.trail;
    const positions: number[] = [];
    const indices: number[] = [];
    const HALF = 1.3;
    points.forEach((point, index) => {
      const before = points[Math.max(0, index - 1)];
      const after = points[Math.min(points.length - 1, index + 1)];
      const dx = after.x - before.x;
      const dz = after.z - before.z;
      const length = Math.hypot(dx, dz) || 1;
      for (const side of [1, -1]) {
        const x = point.x + (dz / length) * HALF * side;
        const z = point.z - (dx / length) * HALF * side;
        positions.push(x, land.height(x, z) + 0.09, z);
      }
      if (index > 0) {
        // Wound so that each face looks up, which is the side it is seen from.
        const at = index * 2;
        indices.push(at - 2, at - 1, at, at - 1, at + 1, at);
      }
    });
    const ribbon = new THREE.BufferGeometry();
    ribbon.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    ribbon.setIndex(indices);
    ribbon.computeVertexNormals();
    return ribbon;
  }, [land]);
  return <mesh geometry={geometry} material={TRODDEN} receiveShadow />;
}

const LANTERN_POST = new THREE.CylinderGeometry(0.07, 0.1, 2.3, 6).translate(0, 1.15, 0);
const LANTERN_GLOBE = new THREE.SphereGeometry(0.27, 10, 8).translate(0, 2.5, 0);

/** The lanterns that light the way up, on one side of the trail and then the other. */
function Lanterns({ land }: { land: Land }) {
  const meshes = useRef<(THREE.InstancedMesh | null)[]>([]);
  useLayoutEffect(() => {
    const dummy = new THREE.Object3D();
    land.lanterns.forEach((spot, index) => {
      dummy.position.set(spot.x, spot.y - 0.1, spot.z);
      dummy.updateMatrix();
      meshes.current.forEach((mesh) => mesh?.setMatrixAt(index, dummy.matrix));
    });
    meshes.current.forEach((mesh) => mesh && (mesh.instanceMatrix.needsUpdate = true));
  }, [land]);
  if (land.lanterns.length === 0) return null;
  return (
    <>
      {[LANTERN_POST, LANTERN_GLOBE].map((shape, index) => (
        <instancedMesh
          key={`${index}:${land.lanterns.length}`}
          ref={(mesh) => void (meshes.current[index] = mesh)}
          args={[shape, index === 0 ? POST : LANTERN, land.lanterns.length]}
          castShadow={index === 0}
          frustumCulled={false}
        />
      ))}
    </>
  );
}

// ---------- ramps ----------

/** One ramp: its face, its two sides and the drop at its lip, all standing on the snow as it lies. */
function rampShape(land: Land, kicker: Kicker): THREE.BufferGeometry {
  const ROWS = 9;
  const positions: number[] = [];
  const indices: number[] = [];
  const half = kicker.width / 2;
  // For each row across the ramp: the two top corners, and the snow just outside each of them.
  for (let row = 0; row <= ROWS; row++) {
    const forward = (row / ROWS) * (kicker.length - 0.02);
    for (const across of [half, -half]) {
      // Just inside the edge, where the ramp still is, and just outside it, where the snow is.
      const inside = across - Math.sign(across) * 0.01;
      const x = kicker.x + kicker.dx * forward + kicker.dz * inside;
      const z = kicker.z + kicker.dz * forward - kicker.dx * inside;
      positions.push(x, land.height(x, z) + 0.02, z);
      const out = across + Math.sign(across) * 0.12;
      const ox = kicker.x + kicker.dx * forward + kicker.dz * out;
      const oz = kicker.z + kicker.dz * forward - kicker.dx * out;
      positions.push(ox, land.height(ox, oz) - 0.25, oz);
    }
    if (row > 0) {
      const at = row * 4;
      const back = at - 4;
      // the face, then the side below each edge
      indices.push(back, at, back + 2, back + 2, at, at + 2);
      indices.push(back + 1, at + 1, back, back, at + 1, at);
      indices.push(back + 2, at + 2, back + 3, back + 3, at + 2, at + 3);
    }
  }
  // The drop at the lip: from the last row straight down to the snow beyond it.
  const last = ROWS * 4;
  const foot = positions.length / 3;
  for (const across of [half, -half]) {
    const x = kicker.x + kicker.dx * (kicker.length + 0.1) + kicker.dz * across;
    const z = kicker.z + kicker.dz * (kicker.length + 0.1) - kicker.dx * across;
    positions.push(x, land.height(x, z) - 0.25, z);
  }
  indices.push(last, foot, last + 2, last + 2, foot, foot + 1);
  const shape = new THREE.BufferGeometry();
  shape.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  shape.setIndex(indices);
  shape.computeVertexNormals();
  return shape;
}

/** The ramps beside the trail, each with a bright pole at either end of its lip, to be seen from up the hill. */
function Ramps({ land }: { land: Land }) {
  const shapes = useMemo(() => land.kickers.map((kicker) => rampShape(land, kicker)), [land]);
  return (
    <>
      {land.kickers.map((kicker, index) => (
        <group key={index}>
          <mesh geometry={shapes[index]} material={PACKED} castShadow receiveShadow />
          {[1, -1].map((side) => {
            const across = (kicker.width / 2 + 0.45) * side;
            const x = kicker.x + kicker.dx * kicker.length + kicker.dz * across;
            const z = kicker.z + kicker.dz * kicker.length - kicker.dx * across;
            return (
              <group key={side} position={[x, land.height(x, z), z]}>
                <mesh position={[0, 1.1, 0]} material={POST} castShadow>
                  <cylinderGeometry args={[0.06, 0.06, 2.2, 5]} />
                </mesh>
                <mesh position={[0, 2.3, 0]} material={MARKER}>
                  <boxGeometry args={[0.34, 0.34, 0.34]} />
                </mesh>
              </group>
            );
          })}
        </group>
      ))}
    </>
  );
}

// ---------- boulders ----------

const BOULDER_SHAPE = new THREE.DodecahedronGeometry(1, 0).scale(1, 0.72, 1).translate(0, 0.42, 0);
const BOULDER_CAP = new THREE.DodecahedronGeometry(0.8, 0).scale(1, 0.3, 1).translate(0, 1.04, 0);

function Boulders({ land }: { land: Land }) {
  const meshes = useRef<(THREE.InstancedMesh | null)[]>([]);
  useLayoutEffect(() => {
    const dummy = new THREE.Object3D();
    land.rocks.forEach((rock, index) => {
      dummy.position.set(rock.x, rock.y - 0.15 * rock.size, rock.z);
      dummy.rotation.set(0, rock.turn, 0);
      dummy.scale.set(rock.size, rock.size * (0.8 + seeded(index + 31) * 0.5), rock.size);
      dummy.updateMatrix();
      meshes.current.forEach((mesh) => mesh?.setMatrixAt(index, dummy.matrix));
    });
    meshes.current.forEach((mesh) => mesh && (mesh.instanceMatrix.needsUpdate = true));
  }, [land]);
  if (land.rocks.length === 0) return null;
  return (
    <>
      {[BOULDER_SHAPE, BOULDER_CAP].map((shape, index) => (
        <instancedMesh
          key={`${index}:${land.rocks.length}`}
          ref={(mesh) => void (meshes.current[index] = mesh)}
          args={[shape, index === 0 ? BOULDER : SNOW_CAP, land.rocks.length]}
          castShadow={index === 0}
          receiveShadow
          frustumCulled={false}
        />
      ))}
    </>
  );
}

// ---------- parts the sights are made of ----------

/** A lump of rock. `s` is how big it is each way. */
function Stone({ p, s, c = STONE, turn = 0 }: { p: Vec3; s: Vec3; c?: string; turn?: number }) {
  return (
    <mesh position={p} scale={s} rotation={[0, turn, 0]} castShadow receiveShadow>
      <dodecahedronGeometry args={[1, 0]} />
      <meshStandardMaterial color={c} roughness={1} flatShading />
    </mesh>
  );
}

/** A fire: a few flames that lick and lean, and the glow of it on the air above. */
function Flames({ p, size = 1 }: { p: Vec3; size?: number }) {
  const flames = useRef<(THREE.Mesh | null)[]>([]);
  useFrame(({ clock }) => {
    flames.current.forEach((flame, index) => {
      if (!flame) return;
      const beat = clock.elapsedTime * (7 + index * 1.7) + index * 2.1;
      flame.scale.set(1 + Math.sin(beat * 1.3) * 0.12, 1 + Math.sin(beat) * 0.22, 1 + Math.cos(beat * 1.1) * 0.12);
      flame.rotation.z = Math.sin(beat * 0.6) * 0.14;
    });
  });
  const tongues: { at: Vec3; radius: number; height: number; colour: string }[] = [
    { at: [0, 0.55, 0], radius: 0.34, height: 1.1, colour: "#ff8a3c" },
    { at: [0.2, 0.42, 0.12], radius: 0.24, height: 0.8, colour: "#ffc04a" },
    { at: [-0.18, 0.4, -0.1], radius: 0.22, height: 0.74, colour: "#ff6a2a" },
  ];
  return (
    <group position={p} scale={size}>
      {tongues.map((tongue, index) => (
        <mesh key={index} ref={(mesh) => void (flames.current[index] = mesh)} position={tongue.at}>
          <coneGeometry args={[tongue.radius, tongue.height, 6]} />
          <meshBasicMaterial color={tongue.colour} toneMapped={false} />
        </mesh>
      ))}
      <mesh position={[0, 0.7, 0]}>
        <sphereGeometry args={[1.25, 10, 8]} />
        <meshBasicMaterial color="#ff9a4a" transparent opacity={0.13} depthWrite={false} blending={THREE.AdditiveBlending} />
      </mesh>
    </group>
  );
}

/** Steam coming off warm water: soft puffs that rise, spread and thin away. */
function Steam({ radius }: { radius: number }) {
  const COUNT = 8;
  const puffs = useRef<(THREE.Mesh | null)[]>([]);
  useFrame(({ clock }) => {
    puffs.current.forEach((puff, index) => {
      if (!puff) return;
      const life = (clock.elapsedTime * 0.16 + index / COUNT) % 1;
      const round = seeded(index + 5) * Math.PI * 2;
      const out = seeded(index + 17) * radius;
      puff.position.set(
        Math.cos(round) * out + Math.sin(life * 3 + index) * 0.5,
        0.4 + life * 5.2,
        Math.sin(round) * out + Math.cos(life * 2.3 + index) * 0.4,
      );
      puff.scale.setScalar(0.7 + life * 1.9);
      (puff.material as THREE.MeshBasicMaterial).opacity = 0.34 * Math.sin(Math.PI * life);
    });
  });
  return (
    <>
      {Array.from({ length: COUNT }, (_, index) => (
        <mesh key={index} ref={(mesh) => void (puffs.current[index] = mesh)}>
          <sphereGeometry args={[0.6, 8, 6]} />
          <meshBasicMaterial color="#eaf4ff" transparent opacity={0.3} depthWrite={false} />
        </mesh>
      ))}
    </>
  );
}

// ---------- the sights ----------

/** The top of the hill: a cairn, a flag, a fire that can be seen from the town, and a bench to sit and look from. */
function Summit() {
  const flag = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    if (flag.current) flag.current.rotation.y = 0.5 + Math.sin(clock.elapsedTime * 1.4) * 0.3;
  });
  return (
    <>
      {/* the cairn */}
      <Stone p={[-3, 0.5, -1.2]} s={[1, 0.6, 0.9]} turn={0.4} />
      <Stone p={[-3.05, 1.25, -1.2]} s={[0.78, 0.45, 0.72]} c="#7d8ba3" turn={1.3} />
      <Stone p={[-2.95, 1.85, -1.25]} s={[0.58, 0.36, 0.55]} turn={2.2} />
      <Stone p={[-3, 2.35, -1.2]} s={[0.4, 0.28, 0.4]} c="#7d8ba3" turn={0.2} />
      <Stone p={[-3, 2.72, -1.2]} s={[0.24, 0.2, 0.24]} turn={0.9} />
      {/* the flag */}
      <Cyl a={[0.07, 0.1, 7.4, 6]} p={[0, 3.7, -2.6]} c={DARK_WOOD} />
      <group ref={flag} position={[0, 6.7, -2.6]} userData={{ live: true }}>
        <Box s={[2, 1, 0.05]} p={[1.05, 0, 0]} c="#34d9b0" e="#0e7f67" shadow={false} />
        <Box s={[0.5, 1, 0.06]} p={[0.3, 0, 0]} c="#f4faff" shadow={false} />
      </group>
      {/* the fire, in a bowl of stones */}
      <Cyl a={[0.95, 0.7, 0.9, 8]} p={[3, 0.45, -1.2]} c={STONE} />
      <Cyl a={[0.78, 0.78, 0.1, 8]} p={[3, 0.92, -1.2]} c="#ffb45e" e="#ff7a2a" shadow={false} />
      <Flames p={[3, 0.9, -1.2]} size={1.25} />
      {/* its light stands up into the sky, so the hill can be picked out from the town */}
      <mesh position={[3, 24, -1.2]}>
        <cylinderGeometry args={[0.18, 0.7, 46, 8, 1, true]} />
        <meshBasicMaterial
          color="#ff9d5c"
          transparent
          opacity={0.22}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          side={THREE.DoubleSide}
          fog={false}
        />
      </mesh>
      {/* a bench that looks out over the town */}
      <group position={[-4, 0, 2.6]}>
        <Box s={[2.4, 0.16, 0.62]} p={[0, 0.72, 0]} c={WOOD} />
        <Box s={[2.4, 0.5, 0.1]} p={[0, 1.2, -0.3]} c={WOOD} />
        <Cyl a={[0.2, 0.22, 0.66, 7]} p={[-0.85, 0.33, 0]} c={DARK_WOOD} />
        <Cyl a={[0.2, 0.22, 0.66, 7]} p={[0.85, 0.33, 0]} c={DARK_WOOD} />
        <Box s={[2.5, 0.08, 0.66]} p={[0, 1.48, -0.3]} c={SNOW} shadow={false} />
      </group>
      {/* a post with a board on it, where the trail comes up */}
      <Cyl a={[0.07, 0.08, 1.6, 6]} p={[3.8, 0.8, 3.2]} c={DARK_WOOD} />
      <Box s={[1.5, 0.55, 0.08]} p={[3.8, 1.5, 3.2]} r={[0, -0.4, 0]} c="#ffd166" />
    </>
  );
}

/** The frozen tarn: its ice, a jetty, and a hole somebody has been fishing through. */
function Tarn({ radius }: { radius: number }) {
  return (
    <>
      <mesh position={[0, 0.06, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <circleGeometry args={[radius, 30]} />
        <meshStandardMaterial color="#8fd0f5" emissive="#1c6fa3" emissiveIntensity={0.35} roughness={0.12} metalness={0.2} />
      </mesh>
      {/* the jetty, out from the bank on the side that faces town */}
      <Box s={[1.7, 0.14, 8.5]} p={[0, 0.42, radius - 2.6]} c={WOOD} />
      {[radius - 6.4, radius - 2.6, radius + 1.2].map((z) => (
        <group key={z}>
          <Cyl a={[0.12, 0.12, 1, 6]} p={[-0.8, 0.1, z]} c={DARK_WOOD} />
          <Cyl a={[0.12, 0.12, 1, 6]} p={[0.8, 0.1, z]} c={DARK_WOOD} />
        </group>
      ))}
      {/* the fishing hole, a stool, a rod and a bucket */}
      <mesh position={[5, 0.075, 3]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[0.6, 14]} />
        <meshStandardMaterial color="#0d2a4a" roughness={0.3} />
      </mesh>
      <Cyl a={[0.32, 0.28, 0.46, 8]} p={[6.1, 0.29, 3.5]} c={WOOD} />
      <Cyl a={[0.025, 0.035, 2.4, 5]} p={[5.5, 1.05, 3.25]} r={[0.2, 0, 1.05]} c={DARK_WOOD} />
      <Cyl a={[0.24, 0.2, 0.34, 8]} p={[6.4, 0.23, 2.5]} c="#7d8ba3" />
      {/* rocks on the bank */}
      <Stone p={[-22.5, 0.5, 2]} s={[1.3, 0.9, 1.1]} turn={0.7} />
      <Stone p={[-21.6, 0.3, -1.4]} s={[0.7, 0.5, 0.6]} c="#7d8ba3" turn={2} />
      <Ball radius={0.95} p={[-22.5, 1.25, 2]} scale={[1.05, 0.3, 0.9]} c={SNOW} shadow={false} />
    </>
  );
}

/** The hot spring: warm green water in a ring of stones, steam coming off it, and towels on a rack. */
function Spring() {
  const stones = useMemo(
    () =>
      Array.from({ length: 12 }, (_, index) => {
        const round = (index / 12) * Math.PI * 2 + seeded(index + 3) * 0.2;
        const size = 0.6 + seeded(index + 40) * 0.45;
        return { x: Math.cos(round) * 4.75, z: Math.sin(round) * 4.75, size, turn: seeded(index + 60) * 6, capped: index % 3 !== 1 };
      }),
    [],
  );
  return (
    <>
      <mesh position={[0, 0.18, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[4.5, 24]} />
        <meshStandardMaterial color="#63e6d0" emissive="#1fb5a0" emissiveIntensity={0.9} roughness={0.2} transparent opacity={0.92} />
      </mesh>
      {stones.map((stone, index) => (
        <group key={index}>
          <Stone p={[stone.x, stone.size * 0.45, stone.z]} s={[stone.size, stone.size * 0.75, stone.size]} c="#5a6a86" turn={stone.turn} />
          {stone.capped && (
            <Ball
              radius={stone.size * 0.75}
              p={[stone.x, stone.size * 1.05, stone.z]}
              scale={[1, 0.3, 1]}
              c={SNOW}
              shadow={false}
            />
          )}
        </group>
      ))}
      <Steam radius={3.4} />
      {/* towels on a rack, and a bucket */}
      <group position={[5.6, 0, 2.4]} rotation={[0, -0.6, 0]}>
        <Cyl a={[0.06, 0.06, 1.6, 5]} p={[-0.8, 0.8, 0]} c={DARK_WOOD} />
        <Cyl a={[0.06, 0.06, 1.6, 5]} p={[0.8, 0.8, 0]} c={DARK_WOOD} />
        <Cyl a={[0.05, 0.05, 1.8, 5]} p={[0, 1.5, 0]} r={[0, 0, Math.PI / 2]} c={DARK_WOOD} />
        <Box s={[0.55, 0.8, 0.07]} p={[-0.35, 1.1, 0]} c="#ff5d8f" />
        <Box s={[0.55, 0.65, 0.07]} p={[0.4, 1.17, 0]} c="#ffd166" />
      </group>
      <Cyl a={[0.3, 0.24, 0.42, 8]} p={[4.9, 0.21, 4]} c={WOOD} />
    </>
  );
}

/** The old stones: seven of them stood in a ring, each with a mark that glows, round a drop of light that turns in the air. */
function Stones() {
  const drop = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    if (!drop.current) return;
    drop.current.position.y = 2.5 + Math.sin(clock.elapsedTime * 1.3) * 0.22;
    drop.current.rotation.y = clock.elapsedTime * 0.8;
  });
  return (
    <>
      {Array.from({ length: 7 }, (_, index) => {
        const round = (index / 7) * Math.PI * 2 + 0.45;
        const tall = 3.3 + seeded(index + 80) * 1.3;
        return (
          <group
            key={index}
            position={[Math.sin(round) * 6.4, 0, Math.cos(round) * 6.4]}
            // Each one faces the middle, and leans a little, as they do after a few thousand winters.
            rotation={[(seeded(index + 90) - 0.5) * 0.14, round, (seeded(index + 95) - 0.5) * 0.16]}
          >
            <Box s={[1.3, tall, 0.8]} p={[0, tall / 2 - 0.2, 0]} c={index % 2 ? OLD_STONE : "#62749a"} />
            <Box s={[1.4, 0.16, 0.9]} p={[0, tall - 0.14, 0]} c={SNOW} shadow={false} />
            <Box s={[0.42, 0.95, 0.05]} p={[0, tall * 0.55, -0.42]} c={SUI_BLUE} e={SUI_BLUE} shadow={false} />
          </group>
        );
      })}
      <Cyl a={[1.05, 1.3, 0.6, 7]} p={[0, 0.3, 0]} c={OLD_STONE} />
      <group ref={drop} position={[0, 2.5, 0]}>
        <mesh scale={[0.5, 0.82, 0.5]}>
          <octahedronGeometry args={[1, 0]} />
          <meshStandardMaterial color="#9fd0ff" emissive={SUI_BLUE} emissiveIntensity={2.2} flatShading />
        </mesh>
        <mesh>
          <sphereGeometry args={[1.5, 12, 9]} />
          <meshBasicMaterial color={SUI_BLUE} transparent opacity={0.14} depthWrite={false} blending={THREE.AdditiveBlending} />
        </mesh>
      </group>
    </>
  );
}

/** The hermit's cabin: smoke from the chimney, a light by the door, wood stacked for the winter. */
function HermitCabin() {
  return (
    <>
      <group position={[0, 0, -0.6]}>
        <Cabin w={5.2} d={4.4} h={2.6} wall="#7a4f36" />
        <Box s={[0.85, 1.7, 0.85]} p={[1.5, 4, -1]} c={STONE} />
        <Smoke p={[1.5, 5, -1]} />
        {/* a lamp by the door, and a pair of skis leant against the wall */}
        <Ball radius={0.17} p={[0.95, 2.05, 2.32]} c={GLOW} e={GLOW} shadow={false} />
        <Box s={[0.13, 2.3, 0.04]} p={[-2.05, 1.12, 2.3]} r={[0.12, 0, 0.05]} c="#ff5d8f" />
        <Box s={[0.13, 2.3, 0.04]} p={[-1.8, 1.12, 2.3]} r={[0.12, 0, -0.04]} c="#ff5d8f" />
      </group>
      {/* the woodpile */}
      <group position={[-4.6, 0, 0.6]} rotation={[0, 0.3, 0]}>
        {[
          [-0.4, 0.2],
          [0, 0.2],
          [0.4, 0.2],
          [-0.2, 0.55],
          [0.2, 0.55],
          [0, 0.9],
        ].map(([x, y], index) => (
          <Cyl key={index} a={[0.19, 0.19, 1.7, 7]} p={[x, y, 0]} r={[Math.PI / 2, 0, 0]} c={index % 2 ? WOOD : DARK_WOOD} />
        ))}
        <Box s={[1.4, 0.1, 1.9]} p={[0, 1.14, 0]} c={SNOW} shadow={false} />
      </group>
      {/* the block the wood is split on, with the axe left in it */}
      <Cyl a={[0.42, 0.46, 0.5, 8]} p={[3.7, 0.25, 1.9]} c={DARK_WOOD} />
      <Box s={[0.07, 0.9, 0.07]} p={[3.85, 0.92, 1.9]} r={[0, 0, -0.5]} c={WOOD} />
      <Box s={[0.3, 0.2, 0.06]} p={[3.62, 0.62, 1.9]} r={[0, 0, -0.5]} c="#9aa7bd" />
    </>
  );
}

/** The camp: a tent, a fire with logs round it to sit on, and a sled with the packs still on it. */
function Camp() {
  return (
    <>
      {/* the tent: a long shape with three sides, lying down */}
      <group position={[-2.6, 0, -2.4]} rotation={[0, 0.5, 0]}>
        <mesh position={[0, 0.75, 0]} rotation={[-Math.PI / 2, 0, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[1.5, 1.5, 3.4, 3]} />
          <meshStandardMaterial color="#ff8a5b" roughness={0.9} flatShading />
        </mesh>
        <mesh position={[0, 0.42, 1.71]} rotation={[-Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.84, 0.84, 0.04, 3]} />
          <meshStandardMaterial color="#3a2530" roughness={1} flatShading />
        </mesh>
        <Box s={[0.2, 0.05, 3.5]} p={[0, 2.26, 0]} c={SNOW} shadow={false} />
      </group>
      {/* the fire */}
      <group position={[1.6, 0, 1]}>
        {Array.from({ length: 7 }, (_, index) => {
          const round = (index / 7) * Math.PI * 2;
          return <Stone key={index} p={[Math.cos(round) * 0.78, 0.12, Math.sin(round) * 0.78]} s={[0.22, 0.16, 0.2]} turn={index} />;
        })}
        <Cyl a={[0.09, 0.09, 1.1, 6]} p={[0, 0.16, 0]} r={[Math.PI / 2, 0, 0.5]} c={DARK_WOOD} />
        <Cyl a={[0.09, 0.09, 1.1, 6]} p={[0, 0.2, 0]} r={[Math.PI / 2, 0, -0.6]} c={WOOD} />
        <Flames p={[0, 0.15, 0]} />
      </group>
      {/* logs to sit on */}
      {[0.5, 2.6, 4.7].map((round) => (
        <Cyl
          key={round}
          a={[0.3, 0.3, 1.5, 8]}
          p={[1.6 + Math.sin(round) * 2.3, 0.3, 1 + Math.cos(round) * 2.3]}
          r={[Math.PI / 2, 0, -round]}
          c={WOOD}
        />
      ))}
      {/* the sled */}
      <group position={[4.4, 0, -1.8]} rotation={[0, -0.7, 0]}>
        <Box s={[0.95, 0.1, 2.1]} p={[0, 0.36, 0]} c={WOOD} />
        <Box s={[0.07, 0.3, 2.3]} p={[-0.4, 0.15, 0]} c={DARK_WOOD} />
        <Box s={[0.07, 0.3, 2.3]} p={[0.4, 0.15, 0]} c={DARK_WOOD} />
        <Box s={[0.7, 0.5, 0.8]} p={[0, 0.66, -0.4]} c="#3f8ae0" />
        <Box s={[0.6, 0.4, 0.6]} p={[0.05, 0.6, 0.5]} c="#ffd166" />
      </group>
      {/* a lantern on a pole */}
      <Cyl a={[0.05, 0.06, 2, 5]} p={[-0.2, 1, 2.9]} c={DARK_WOOD} />
      <Ball radius={0.2} p={[-0.2, 2.1, 2.9]} c={GLOW} e={GLOW} shadow={false} />
    </>
  );
}

/** Where each sight's light comes from, in its own terms, and what colour it is. */
const LIGHTS: Record<SightId, { at: Vec3; colour: string } | null> = {
  summit: { at: [3, 2.2, -1.2], colour: "#ffb070" },
  tarn: null,
  spring: { at: [0, 1.6, 0], colour: "#7cf0dc" },
  stones: { at: [0, 2.6, 0], colour: "#6fb4ff" },
  cabin: { at: [0.95, 2.1, 2.4], colour: "#ffc57a" },
  camp: { at: [1.6, 1.3, 1], colour: "#ffa860" },
};

/**
 * Everything at one sight. It is only drawn while the yeti is near enough to see it through
 * the haze; its name is shown once it has been found.
 */
function SightModel({
  sight,
  tarnRadius,
  named,
  fromAfar,
  onPick,
}: {
  sight: Sight;
  tarnRadius: number;
  /** True once it has been found, which is when it has a name to show. */
  named: boolean;
  /** Show the name however far off it is, as the map does. Otherwise only from fairly near. */
  fromAfar: boolean;
  onPick?: () => void;
}) {
  const group = useRef<THREE.Group>(null);
  const wait = useRef(0);
  const [near, setNear] = useState(false);
  const isNear = useRef(false);
  useFrame((_, delta) => {
    wait.current -= delta;
    if (wait.current > 0 || !group.current) return;
    wait.current = 0.4;
    const away = Math.hypot(sight.x - player.x, sight.z - player.z);
    group.current.visible = away < 330;
    // From the far side of the country its name would seem to hang over somewhere else.
    const close = away < (isNear.current ? 185 : 170);
    if (close !== isNear.current) {
      isNear.current = close;
      setNear(close);
    }
  });
  let model: ReactNode = null;
  if (sight.id === "summit") model = <Summit />;
  else if (sight.id === "tarn") model = <Tarn radius={tarnRadius} />;
  else if (sight.id === "spring") model = <Spring />;
  else if (sight.id === "stones") model = <Stones />;
  else if (sight.id === "cabin") model = <HermitCabin />;
  else if (sight.id === "camp") model = <Camp />;
  return (
    <group position={[sight.x, sight.y, sight.z]} rotation={[0, sight.turn, 0]}>
      <group ref={group}>
        <Gathered>{model}</Gathered>
      </group>
      {named && (fromAfar || near) && <SpotLabel name={sight.name} height={sight.label} onPick={onPick} />}
    </group>
  );
}

/**
 * One real light for all the fires out here: it is put at whichever of them the yeti is
 * nearest, and fades with distance. A light at every one would cost more than it shows.
 */
function NearestGlow({ land }: { land: Land }) {
  const light = useRef<THREE.PointLight>(null);
  const colour = useMemo(() => new THREE.Color(), []);
  useFrame(({ clock }) => {
    if (!light.current) return;
    let best: Sight | null = null;
    let nearest = 95;
    for (const sight of land.sights) {
      if (!LIGHTS[sight.id]) continue;
      const away = Math.hypot(sight.x - player.x, sight.z - player.z);
      if (away < nearest) {
        nearest = away;
        best = sight;
      }
    }
    const lit = best ? LIGHTS[best.id] : null;
    if (!best || !lit) {
      light.current.intensity = 0;
      return;
    }
    const cos = Math.cos(best.turn);
    const sin = Math.sin(best.turn);
    const [x, y, z] = lit.at;
    light.current.position.set(best.x + x * cos + z * sin, best.y + y, best.z - x * sin + z * cos);
    light.current.color.copy(colour.set(lit.colour));
    // A fire wavers; the brighter the nearer.
    const waver = 1 + Math.sin(clock.elapsedTime * 9) * 0.06 + Math.sin(clock.elapsedTime * 13.7) * 0.04;
    light.current.intensity = 95 * waver * Math.min(1, (95 - nearest) / 40);
  });
  return <pointLight ref={light} intensity={0} distance={26} decay={2} />;
}

/**
 * Tells whoever is listening when the yeti steps on to the ground of a sight. Told once each
 * time it arrives: it is for them to know whether it has been there before.
 */
function Finder({ land, onFind }: { land: Land; onFind: (sight: Sight) => void }) {
  const at = useRef<SightId | null>(null);
  const latest = useRef(onFind);
  latest.current = onFind;
  const wait = useRef(0);
  useFrame((_, delta) => {
    wait.current -= delta;
    if (wait.current > 0) return;
    wait.current = 0.25;
    const here = land.sightAt(player.x, player.z);
    if (here?.id === at.current) return;
    at.current = here?.id ?? null;
    if (here) latest.current(here);
  });
  return null;
}

export function Wilds({
  land,
  found,
  fromAfar,
  onFind,
  onPick,
}: {
  land: Land;
  /** The sights this yeti has found, which are the ones that show their names. */
  found: readonly string[];
  /** Show those names from any distance, for the map. */
  fromAfar: boolean;
  onFind?: (sight: Sight) => void;
  /** A found sight's name was clicked: go there. */
  onPick?: (sight: Sight) => void;
}) {
  return (
    <>
      <Trail land={land} />
      <Lanterns land={land} />
      <Ramps land={land} />
      <Boulders land={land} />
      {land.sights.map((sight) => (
        <SightModel
          key={sight.id}
          sight={sight}
          tarnRadius={land.tarn.radius}
          named={found.includes(sight.id)}
          fromAfar={fromAfar}
          onPick={onPick ? () => onPick(sight) : undefined}
        />
      ))}
      <NearestGlow land={land} />
      {onFind && <Finder land={land} onFind={onFind} />}
    </>
  );
}
