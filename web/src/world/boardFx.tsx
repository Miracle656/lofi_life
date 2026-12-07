/**
 * What a board does to the snow in town: the spray thrown up from its edge, the track it
 * leaves behind, and, behind the best board, a trail of light. All of it follows the
 * player's own yeti, whose movement is read straight from `player` every frame.
 */
import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";
import { rideOf } from "../game/gear";
import { player } from "./state";

const SPRAY = 80;
const MARKS = 96;
/** A mark is laid down every this many metres of track. */
const MARK_EVERY = 0.75;
const MARK_LIFE = 3.2;
const LIT_LIFE = 5.5;

/**
 * Asks for a burst of snow where the yeti is: so many flakes, thrown out all round. Set by
 * whoever moves the yeti, when it lands or hits something, and used up here.
 */
export const boardFx = { burst: 0 };

const PLAIN = new THREE.Color("#8ea6d1");

export function BoardFx() {
  const spray = useRef<THREE.InstancedMesh>(null);
  const tracks = useRef<THREE.InstancedMesh>(null);
  const flakes = useRef(
    Array.from({ length: SPRAY }, () => ({ x: 0, y: -99, z: 0, vx: 0, vy: 0, vz: 0, life: 0, floor: 0 })),
  );
  /** Each mark lies on the snow as the snow lay under the board: how high, and tipped and rolled how far. */
  const marks = useRef(
    Array.from({ length: MARKS }, () => ({ x: 0, y: 0, z: 0, turn: 0, tip: 0, roll: 0, life: 0, lasts: 1 })),
  );
  const nextFlake = useRef(0);
  const nextMark = useRef(0);
  const owed = useRef(0);
  const sinceMark = useRef(0);
  const last = useRef({ x: player.x, z: player.z });
  const at = useMemo(() => {
    const spot = new THREE.Object3D();
    // Turned round first, then tipped to the slope.
    spot.rotation.order = "YXZ";
    return spot;
  }, []);
  const tint = useMemo(() => new THREE.Color(), []);
  const flat = useMemo(() => new THREE.PlaneGeometry(0.46, 1).rotateX(-Math.PI / 2), []);

  useFrame((_, rawDelta) => {
    const delta = Math.min(rawDelta, 0.05);
    const grounded = player.air < 0.12;
    const ahead = { x: Math.sin(player.heading), z: Math.cos(player.heading) };
    // The yeti's own left, which is the inside of a turn to the left.
    const left = { x: Math.cos(player.heading), z: -Math.sin(player.heading) };
    const moved = Math.hypot(player.x - last.current.x, player.z - last.current.z);
    last.current.x = player.x;
    last.current.z = player.z;

    // ----- spray: off the outside edge in a turn, and a little off the tail at speed -----
    if (player.riding && grounded) {
      owed.current += player.speed * (0.3 + Math.abs(player.carve) * 2.4) * delta;
    }
    const spawn = (ring: boolean) => {
      const flake = flakes.current[nextFlake.current++ % SPRAY];
      if (ring) {
        const angle = Math.random() * Math.PI * 2;
        const out = 2 + Math.random() * 3.5;
        flake.x = player.x + Math.cos(angle) * 0.5;
        flake.z = player.z + Math.sin(angle) * 0.5;
        flake.vx = Math.cos(angle) * out;
        flake.vz = Math.sin(angle) * out;
        flake.vy = 1.8 + Math.random() * 3;
      } else {
        const side = player.carve >= 0 ? -1 : 1;
        const back = 0.5 + Math.random() * 0.7;
        const fling = (1 + Math.random() * 3.2) * (0.25 + Math.abs(player.carve));
        flake.x = player.x - ahead.x * back + left.x * side * 0.28;
        flake.z = player.z - ahead.z * back + left.z * side * 0.28;
        flake.vx = left.x * side * fling + ahead.x * player.speed * 0.25;
        flake.vz = left.z * side * fling + ahead.z * player.speed * 0.25;
        flake.vy = 1.2 + Math.random() * 2.6;
      }
      flake.floor = player.y;
      flake.y = player.y + player.air + 0.12;
      flake.life = 0.45 + Math.random() * 0.35;
    };
    while (owed.current > 1) {
      owed.current -= 1;
      spawn(false);
    }
    while (boardFx.burst > 0) {
      boardFx.burst -= 1;
      spawn(true);
    }
    if (spray.current) {
      flakes.current.forEach((flake, index) => {
        if (flake.life > 0) {
          flake.life -= delta;
          flake.vy -= 9 * delta;
          flake.x += flake.vx * delta;
          flake.y += flake.vy * delta;
          flake.z += flake.vz * delta;
        }
        at.position.set(flake.x, flake.life > 0 ? Math.max(flake.y, flake.floor + 0.05) : -999, flake.z);
        at.rotation.set(0, 0, 0);
        at.scale.setScalar(Math.max(0.01, Math.min(1, flake.life * 3)));
        at.updateMatrix();
        spray.current!.setMatrixAt(index, at.matrix);
      });
      spray.current.instanceMatrix.needsUpdate = true;
    }

    // ----- the track: a mark every so often, each narrowing away to nothing -----
    if (player.riding && grounded && moved > 0) {
      sinceMark.current += moved;
      if (sinceMark.current >= MARK_EVERY) {
        sinceMark.current = 0;
        const slot = nextMark.current++ % MARKS;
        const mark = marks.current[slot];
        const lit = rideOf(player.board).trail;
        mark.x = player.x - ahead.x * 0.9;
        mark.z = player.z - ahead.z * 0.9;
        // The snow a little way behind the board is lower, or higher, by the slope it is on.
        mark.y = player.y - player.grade * 0.9;
        mark.tip = -Math.atan(player.grade);
        mark.roll = Math.atan(player.bank);
        mark.turn = player.heading;
        mark.lasts = lit ? LIT_LIFE : MARK_LIFE;
        mark.life = mark.lasts;
        tracks.current?.setColorAt(slot, lit ? tint.set(lit) : PLAIN);
        if (tracks.current?.instanceColor) tracks.current.instanceColor.needsUpdate = true;
      }
    }
    if (tracks.current) {
      marks.current.forEach((mark, index) => {
        if (mark.life > 0) mark.life -= delta;
        const left = Math.max(0, mark.life / mark.lasts);
        at.position.set(mark.x, mark.life > 0 ? mark.y + 0.06 : -999, mark.z);
        at.rotation.set(mark.tip, mark.turn, mark.roll);
        at.scale.set(Math.max(0.01, left), 1, 1);
        at.updateMatrix();
        tracks.current!.setMatrixAt(index, at.matrix);
      });
      tracks.current.instanceMatrix.needsUpdate = true;
    }
  });

  return (
    <>
      <instancedMesh ref={spray} args={[undefined, undefined, SPRAY]} frustumCulled={false}>
        <sphereGeometry args={[0.17, 6, 5]} />
        <meshBasicMaterial color="#ffffff" transparent opacity={0.88} depthWrite={false} />
      </instancedMesh>
      <instancedMesh ref={tracks} args={[flat, undefined, MARKS]} frustumCulled={false}>
        <meshBasicMaterial transparent opacity={0.5} depthWrite={false} toneMapped={false} />
      </instancedMesh>
    </>
  );
}
