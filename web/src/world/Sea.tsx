/**
 * The sea, drawn: still water out to the horizon, the swell in the bay moving over it, and
 * what stands on the beach (see swell.ts for how the water moves).
 */
import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";
import { Box, Cyl, DARK_WOOD, GLOW, SNOW, WOOD } from "./buildings";
import { SpotLabel } from "./labels";
import type { Land } from "./land";
import { seaTime, swell } from "./swell";

/** The moving water is a square this far across, cut into this many strips each way. */
const SPAN = 300;
const STRIPS = 110;

const DEEP = new THREE.Color("#2f86c4");
const SHALLOW = new THREE.Color("#7fd0e0");
const FOAM = new THREE.Color("#eef8ff");

export function Sea({ land }: { land: Land }) {
  const { sea } = land;
  const mesh = useRef<THREE.Mesh>(null);
  /** Which way the bay faces, as a turn about the upright: the mesh's own z runs out to sea. */
  const turn = Math.atan2(sea.ax, sea.az);
  const middle = { x: sea.x + sea.ax * 40, z: sea.z + sea.az * 40 };
  const { geometry, spots } = useMemo(() => {
    const made = new THREE.PlaneGeometry(SPAN, SPAN, STRIPS, STRIPS).rotateX(-Math.PI / 2);
    const at = made.attributes.position;
    made.setAttribute("color", new THREE.BufferAttribute(new Float32Array(at.count * 3), 3));
    // Where each corner of the water is on the land, and how deep the water is there: worked out once.
    const cos = Math.cos(turn);
    const sin = Math.sin(turn);
    const where = new Float32Array(at.count * 3);
    for (let index = 0; index < at.count; index++) {
      const x = middle.x + at.getX(index) * cos + at.getZ(index) * sin;
      const z = middle.z - at.getX(index) * sin + at.getZ(index) * cos;
      where[index * 3] = x;
      where[index * 3 + 1] = z;
      where[index * 3 + 2] = land.depth(x, z);
    }
    return { geometry: made, spots: where };
  }, [land, turn, middle.x, middle.z]);

  useFrame(() => {
    const at = geometry.attributes.position as THREE.BufferAttribute;
    const colour = geometry.attributes.color as THREE.BufferAttribute;
    const time = seaTime();
    const paint = new THREE.Color();
    for (let index = 0; index < at.count; index++) {
      const depth = spots[index * 3 + 2];
      // Under the land the water is kept out of sight.
      const y = depth > -0.6 ? swell(land, spots[index * 3], spots[index * 3 + 1], time) : sea.level - 1;
      at.setY(index, y);
      const crest = Math.min(1, Math.max(0, (y - sea.level - 0.35) / 1.0));
      const lap = depth > 0 && depth < 0.7 ? 0.75 : 0;
      paint.copy(SHALLOW).lerp(DEEP, Math.min(1, Math.max(0, depth / 5))).lerp(FOAM, Math.max(crest * crest, lap));
      colour.setXYZ(index, paint.r, paint.g, paint.b);
    }
    at.needsUpdate = true;
    colour.needsUpdate = true;
  });

  // The beach hut stands at the head of the bay, on the side of the bay nearest the town.
  const hut = { x: sea.x - sea.ax * (sea.radius + 24) + sea.az * 14, z: sea.z - sea.az * (sea.radius + 24) - sea.ax * 14 };
  return (
    <group>
      {/* still water, out to the horizon between the mountains */}
      <mesh position={[sea.x + sea.ax * 900, sea.level - 0.12, sea.z + sea.az * 900]} rotation={[-Math.PI / 2, 0, -turn]}>
        <planeGeometry args={[2600, 2200]} />
        <meshStandardMaterial color={DEEP} roughness={0.5} />
      </mesh>
      <mesh ref={mesh} geometry={geometry} position={[middle.x, 0, middle.z]} rotation={[0, turn, 0]} frustumCulled={false} receiveShadow>
        <meshStandardMaterial vertexColors roughness={0.5} flatShading />
      </mesh>
      <group position={[hut.x, land.height(hut.x, hut.z), hut.z]} rotation={[0, turn, 0]}>
        {/* a hut on stilts with boards leaning on it, a rack, and a fire in a drum */}
        {[-1.4, 1.4].flatMap((x) => [-1.1, 1.1].map((z) => <Cyl key={`${x}${z}`} a={[0.12, 0.12, 1.2, 6]} p={[x, 0.6, z]} c={DARK_WOOD} />))}
        <Box s={[3.4, 0.2, 2.8]} p={[0, 1.2, 0]} c={WOOD} />
        <Box s={[3, 2, 2.4]} p={[0, 2.3, 0]} c="#2f9c95" />
        <Box s={[3.6, 0.2, 3]} p={[0, 3.4, 0]} r={[0.12, 0, 0]} c={SNOW} />
        <Box s={[1.4, 0.9, 0.1]} p={[0, 2.5, 1.22]} c={GLOW} e={GLOW} shadow={false} />
        <Box s={[0.5, 2.6, 0.08]} p={[2.2, 1.3, 0.4]} r={[0, 0, -0.2]} c="#ff8a5b" />
        <Box s={[0.5, 2.8, 0.08]} p={[2.7, 1.4, 0.2]} r={[0, 0, -0.26]} c="#ffd166" />
        <Box s={[0.5, 2.4, 0.08]} p={[-2.3, 1.2, 0.4]} r={[0, 0, 0.22]} c="#63dcc0" />
        <Cyl a={[0.45, 0.4, 0.8, 8]} p={[0.6, 0.4, 3.4]} c="#3b4252" />
        <Cyl a={[0.3, 0.1, 0.5, 6]} p={[0.6, 1, 3.4]} c="#ffb764" e="#ff8a3d" shadow={false} />
        <pointLight position={[0.6, 1.4, 3.4]} color="#ffb764" intensity={40} distance={16} decay={2} />
        <SpotLabel name="Surf Bay" height={5} />
      </group>
    </group>
  );
}
