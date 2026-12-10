/**
 * A shift of real work: loads to carry from one shop to another, one at a time.
 *
 * Each job has its own run. The yeti picks a load up by walking to where they are stacked,
 * carries it in front of itself, and puts it down by walking to where it is wanted. When the
 * last load is down the shift is done, and only then is it worked on chain and paid.
 */
import { useFrame } from "@react-three/fiber";
import { useEffect, useRef } from "react";
import * as THREE from "three";
import { beside } from "./benches";
import { Ball, Box, Cyl, DARK_WOOD, ICE } from "./buildings";
import { SpotLabel } from "./labels";
import type { PlaceId } from "./layout";
import { player } from "./state";

export type Load = "crate" | "ice" | "sack" | "logs";

export type Haul = {
  /** What is carried, as the banner names one of them and several of them. */
  load: Load;
  one: string;
  many: string;
  /** Where the loads are stacked and where they are wanted: a shop, and a spot in front of it. */
  from: { place: PlaceId; name: string; x: number; z: number };
  to: { place: PlaceId; name: string; x: number; z: number };
  /** How many make a shift. */
  loads: number;
};

/** One run for each job, in the order of JOBS: the Wharf, the Cafe, the Bazaar, the Lodge. */
const RUNS: { load: Load; one: string; many: string; from: [PlaceId, string, number, number]; to: [PlaceId, string, number, number] }[] = [
  { load: "crate", one: "crate", many: "crates", from: ["wharf", "the Wharf", 4.4, 6], to: ["bazaar", "the Bazaar", -3.4, 5.2] },
  { load: "ice", one: "block of ice", many: "blocks of ice", from: ["market", "the Ice Market", 3.6, 5], to: ["cafe", "the Cafe", 3.2, 6.6] },
  { load: "sack", one: "sack of goods", many: "sacks of goods", from: ["bazaar", "the Bazaar", 3.4, 5.2], to: ["lodge", "the Lodge", -2.8, 5] },
  { load: "logs", one: "bundle of firewood", many: "bundles of firewood", from: ["lodge", "the Lodge", -2.8, 5], to: ["academy", "the Academy", 3.6, 6.2] },
];

/** How many loads make a shift. Each trip there and back is about 80 metres, so a shift is a few minutes. */
export const LOADS_A_SHIFT = 5;

const spot = ([place, name, x, z]: [PlaceId, string, number, number]) => ({ place, name, ...beside(place, x, z) });

export const HAULS: Haul[] = RUNS.map((run) => ({
  load: run.load,
  one: run.one,
  many: run.many,
  from: spot(run.from),
  to: spot(run.to),
  loads: LOADS_A_SHIFT,
}));

/** Where a load sits in the yeti's arms: this far in front of it, and this high. */
const HELD_OUT = 0.8;
const HELD_UP = 1.74;

/** How close the yeti has to come to pick a load up or put it down. */
const REACH = 2.6;

function LoadModel({ load }: { load: Load }) {
  if (load === "ice") return <Box s={[0.62, 0.62, 0.62]} c={ICE} e="#3aa9e0" t={0.78} shadow={false} />;
  if (load === "sack") {
    return (
      <group>
        <Ball radius={0.4} scale={[1, 0.82, 0.8]} c="#c9b28a" />
        <Cyl a={[0.1, 0.16, 0.2, 6]} p={[0, 0.36, 0]} c="#b89f77" />
      </group>
    );
  }
  if (load === "logs") {
    return (
      <group rotation={[0, 0, Math.PI / 2]}>
        {[
          [-0.13, -0.1],
          [0.13, -0.1],
          [0, 0.12],
        ].map(([y, z]) => (
          <Cyl key={`${y}${z}`} a={[0.13, 0.13, 0.9, 7]} p={[y, 0, z]} c="#8a5a3c" />
        ))}
        <Cyl a={[0.3, 0.3, 0.08, 8]} p={[0, 0, 0]} c={DARK_WOOD} shadow={false} />
      </group>
    );
  }
  return (
    <group>
      <Box s={[0.7, 0.6, 0.6]} c="#b98552" />
      <Box s={[0.74, 0.08, 0.64]} p={[0, 0.2, 0]} c="#8a5a3c" shadow={false} />
      <Box s={[0.74, 0.08, 0.64]} p={[0, -0.2, 0]} c="#8a5a3c" shadow={false} />
    </group>
  );
}

/** A lit ring on the snow where the yeti is to go next, with a stack of loads on it. */
function Marker({ at, label, load, stacked }: { at: { x: number; z: number }; label: string; load: Load; stacked: number }) {
  const ring = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => {
    if (ring.current) ring.current.scale.setScalar(1 + Math.sin(clock.elapsedTime * 3) * 0.08);
  });
  return (
    <group position={[at.x, 0, at.z]}>
      <mesh ref={ring} position={[0, 0.06, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[1.5, 1.85, 36]} />
        <meshBasicMaterial color="#ffd166" transparent opacity={0.9} toneMapped={false} />
      </mesh>
      {Array.from({ length: stacked }, (_, index) => (
        <group key={index} position={[((index % 3) - 1) * 0.78, 0.32 + Math.floor(index / 3) * 0.64, index % 2 ? 0.12 : -0.1]}>
          <LoadModel load={load} />
        </group>
      ))}
      <SpotLabel name={label} height={2.7} />
    </group>
  );
}

/**
 * The run on the ground: where to pick up, where to put down, and the load in the yeti's
 * arms. `onReach` is called once each time the yeti gets to where it is going.
 */
export function HaulRun({
  haul,
  done,
  carrying,
  onReach,
}: {
  haul: Haul;
  /** How many loads have been put down. */
  done: number;
  carrying: boolean;
  onReach: () => void;
}) {
  const held = useRef<THREE.Group>(null);
  const latest = useRef({ carrying, onReach, haul });
  latest.current = { carrying, onReach, haul };
  // Reaching a spot is told once: not again until the yeti has turned round for the other one.
  const told = useRef<boolean | null>(null);
  useEffect(() => () => void (player.carrying = false), []);
  useFrame(() => {
    const now = latest.current;
    player.carrying = now.carrying && !player.riding && !player.rest;
    const target = now.carrying ? now.haul.to : now.haul.from;
    if (told.current !== now.carrying && Math.hypot(player.x - target.x, player.z - target.z) < REACH && !player.riding) {
      told.current = now.carrying;
      now.onReach();
    }
    if (held.current) {
      held.current.visible = player.carrying;
      held.current.position.set(player.x + Math.sin(player.heading) * HELD_OUT, HELD_UP, player.z + Math.cos(player.heading) * HELD_OUT);
      held.current.rotation.y = player.heading;
    }
  });
  const left = haul.loads - done - (carrying ? 1 : 0);
  return (
    <>
      <Marker
        at={haul.from}
        load={haul.load}
        stacked={Math.max(left, 0)}
        label={carrying ? `${left} more here` : `Pick up a ${haul.one}`}
      />
      <Marker at={haul.to} load={haul.load} stacked={done} label={carrying ? `Put it down here` : `${done} of ${haul.loads} here`} />
      {carrying && (
        <group ref={held}>
          <LoadModel load={haul.load} />
        </group>
      )}
    </>
  );
}
