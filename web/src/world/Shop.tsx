/**
 * The inside of the Ice Market, drawn: the room, its three counters with what each sells
 * stacked behind it, and the yetis who work there (see shopLayout.ts).
 *
 * It is built from the same walls, floor and door as a den, so it is looked into the same
 * way, with the wall nearest the camera taken down.
 */
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import { useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { Ball, Box, Cone, Cyl, DARK_WOOD, GLOW, ICE, SNOW, WOOD } from "./buildings";
import { groundShape, pinesShape } from "./denModels";
import { COURSE, Door, Floor, OnWall, Painted, Sconce, THICK, Walls, Window } from "./Home";
import { PAINTED } from "./instanced";
import { NameTag, SpeechBubble, SpotLabel } from "./labels";
import { TOWN_KEEPERS, type TownKeeper } from "./benches";
import type { PlaceId, SpotId } from "./layout";
import {
  COUNTERS,
  COUNTER_WIDTH,
  SHOP_DOOR,
  SHOP_HEIGHT,
  SHOP_LOOK,
  SHOP_RADIUS,
  type Counter,
  type Keeper,
} from "./shopLayout";
import { player } from "./state";
import { BoardModel } from "./wear";
import { Yeti3D } from "./Yeti3D";

const pointer = (cursor: string) => () => void (document.body.style.cursor = cursor);
const STILL = () => 0;
const SCARVES = ["#d8453f", "#3f7fd8", "#63dcc0", "#e0a526", "#a99bff"];

/**
 * A yeti who works somewhere: behind a counter, or out in front of a shop. It faces `rest`
 * until a customer comes near, and then turns to them.
 */
export function KeeperYeti({
  at: keeperAt,
  rest,
  keeper,
  tag,
  saying,
  onPick,
}: {
  at: { x: number; z: number };
  /** The way it faces when nobody is near. */
  rest: number;
  keeper: Keeper;
  /** What its name tag says. */
  tag: string;
  saying: string | null;
  onPick?: () => void;
}) {
  const group = useRef<THREE.Group>(null);
  const heading = useRef(rest);
  useFrame((_, rawDelta) => {
    const delta = Math.min(rawDelta, 0.05);
    const near = Math.hypot(player.x - keeperAt.x, player.z - keeperAt.z) < 6.5;
    const toward = near ? Math.atan2(player.x - keeperAt.x, player.z - keeperAt.z) : rest;
    const turn = toward - heading.current;
    heading.current += Math.atan2(Math.sin(turn), Math.cos(turn)) * Math.min(1, delta * 4);
    if (group.current) group.current.rotation.y = heading.current;
  });
  return (
    <group position={[keeperAt.x, 0, keeperAt.z]}>
      <group ref={group}>
        <Yeti3D look={keeper.look} hat={keeper.hat} wear={keeper.wear} speed={STILL} />
      </group>
      <NameTag name={tag} height={3.7} dot="#ffd166" onPick={onPick} />
      {saying && <SpeechBubble text={saying} height={4.45} />}
    </group>
  );
}

/** One of the yetis who mind the shops in town. It speaks up when the player comes close. */
function TownKeeperYeti({ minder, onPick }: { minder: TownKeeper; onPick?: () => void }) {
  const [line, setLine] = useState<string | null>(null);
  const near = useRef(false);
  useFrame(() => {
    const close = Math.hypot(player.x - minder.at.x, player.z - minder.at.z) < 7;
    if (close === near.current) return;
    near.current = close;
    const lines = minder.keeper.lines;
    setLine(close ? lines[Math.floor(Math.random() * lines.length)] : null);
  });
  const click = (event: ThreeEvent<MouseEvent>) => {
    if (event.delta > 6) return;
    event.stopPropagation();
    onPick?.();
  };
  return (
    <group
      onClick={onPick ? click : undefined}
      onPointerOver={onPick ? pointer("pointer") : undefined}
      onPointerOut={onPick ? pointer("auto") : undefined}
    >
      <KeeperYeti
        at={minder.at}
        rest={minder.rest}
        keeper={minder.keeper}
        tag={`${minder.keeper.name} · ${minder.job}`}
        saying={line}
        onPick={onPick}
      />
    </group>
  );
}

/** The yetis who mind the shops, each out in front of its own. Clicking one walks to its shop. */
export function TownKeepers({ onPick }: { onPick?: (id: PlaceId) => void }) {
  return (
    <>
      {TOWN_KEEPERS.map((minder) => (
        <TownKeeperYeti key={minder.place} minder={minder} onPick={onPick ? () => onPick(minder.place) : undefined} />
      ))}
    </>
  );
}

/** The counter itself: a plank top on a boarded front, with a lamp at one end. */
function CounterTop() {
  return (
    <>
      <Box s={[COUNTER_WIDTH, 0.95, 0.8]} p={[0, 0.475, 0]} c={WOOD} />
      <Box s={[COUNTER_WIDTH + 0.24, 0.1, 1.02]} p={[0, 1, 0]} c="#b98a5e" />
      <Box s={[COUNTER_WIDTH, 0.12, 0.06]} p={[0, 0.3, 0.41]} c={DARK_WOOD} />
      <Box s={[COUNTER_WIDTH, 0.12, 0.06]} p={[0, 0.72, 0.41]} c={DARK_WOOD} />
      <Cyl a={[0.05, 0.07, 0.34, 6]} p={[COUNTER_WIDTH / 2 - 0.25, 1.22, 0]} c={DARK_WOOD} />
      <Ball radius={0.14} p={[COUNTER_WIDTH / 2 - 0.25, 1.46, 0]} c={GLOW} e={GLOW} shadow={false} />
    </>
  );
}

/** What stands on and behind each counter. Drawn facing the middle of the room, with the wall at its back. */
function Stock({ kind }: { kind: Counter["kind"] }) {
  if (kind === "ice") {
    return (
      <>
        {/* blocks cut from the lake, stacked against the wall, and one on the counter with the tongs */}
        {[
          [-1.5, 0.4, -2.6],
          [-0.6, 0.4, -2.7],
          [0.4, 0.4, -2.7],
          [1.4, 0.4, -2.6],
          [-1.05, 1.2, -2.7],
          [-0.1, 1.2, -2.75],
          [0.9, 1.2, -2.7],
          [-0.55, 2, -2.75],
          [0.4, 2, -2.75],
        ].map(([x, y, z], index) => (
          <Box
            key={index}
            s={[0.82, 0.78, 0.8]}
            p={[x, y, z]}
            r={[0, (index % 3) * 0.12 - 0.1, 0]}
            c={ICE}
            e="#3aa9e0"
            t={0.74}
            shadow={false}
          />
        ))}
        <Box s={[0.5, 0.46, 0.5]} p={[-0.7, 1.28, 0.05]} r={[0, 0.3, 0]} c={ICE} e="#3aa9e0" t={0.74} shadow={false} />
        <pointLight position={[0, 1.8, -2.2]} color="#7fd4ff" intensity={14} distance={7} decay={2} />
      </>
    );
  }
  if (kind === "cones") {
    return (
      <>
        {/* a row of cones in a stand on the counter */}
        {[-0.75, -0.25, 0.25].map((x, index) => (
          <group key={x} position={[x, 1.05, 0.05]}>
            <Cone a={[0.13, 0.34, 8]} p={[0, 0.17, 0]} r={[Math.PI, 0, 0]} c="#f2c08a" />
            <Ball radius={0.16} p={[0, 0.42, 0]} c={["#ff8fb1", "#bfeaff", "#c9f0a8"][index]} />
          </group>
        ))}
        {/* the big one on the wall behind, and tubs of syrup under it */}
        <group position={[0, 0, -2.75]}>
          <Cone a={[0.55, 1.3, 9]} p={[0, 2.5, 0]} r={[Math.PI, 0, 0]} c="#f2c08a" />
          <Ball radius={0.62} p={[0, 3.35, 0]} c="#ff8fb1" e="#ff5d8f" />
          {[-1.3, -0.45, 0.45, 1.3].map((x, index) => (
            <group key={x} position={[x, 0, 0.1]}>
              <Cyl a={[0.34, 0.3, 0.8, 9]} p={[0, 0.4, 0]} c={DARK_WOOD} />
              <Cyl a={[0.3, 0.3, 0.06, 9]} p={[0, 0.82, 0]} c={["#ff8fb1", "#7fd4ff", "#ffd166", "#b6f0a0"][index]} />
            </group>
          ))}
        </group>
      </>
    );
  }
  return (
    <>
      {/* a rail of scarves behind the counter, boards leaning on the wall, and a hat on the counter */}
      <group position={[-0.5, 0, -2.5]}>
        <Cyl a={[0.06, 0.07, 2.3, 6]} p={[-1.1, 1.15, 0]} c={DARK_WOOD} />
        <Cyl a={[0.06, 0.07, 2.3, 6]} p={[1.1, 1.15, 0]} c={DARK_WOOD} />
        <Cyl a={[0.045, 0.045, 2.3, 6]} p={[0, 2.25, 0]} r={[0, 0, Math.PI / 2]} c={DARK_WOOD} />
        {SCARVES.map((colour, index) => (
          <group key={colour} position={[-0.84 + index * 0.42, 0, 0]}>
            <Box s={[0.24, 1.15 - (index % 2) * 0.2, 0.08]} p={[0, 1.66 + (index % 2) * 0.1, 0.05]} c={colour} />
            <Box s={[0.24, 0.12, 0.09]} p={[0, 1.05 + (index % 2) * 0.2, 0.05]} c={SNOW} shadow={false} />
          </group>
        ))}
      </group>
      {[7, 8, 9].map((board, index) => (
        <group key={board} position={[1.25 + index * 0.5, 0.92, -2.82 + index * 0.02]} rotation={[Math.PI / 2 - 0.16, Math.PI, 0.05]}>
          <BoardModel kind={board} />
        </group>
      ))}
      <group position={[-0.75, 1.05, 0.05]}>
        <Ball radius={0.24} p={[0, 0.12, 0]} scale={[1, 0.72, 1]} c="#ff8a5b" />
        <Ball radius={0.08} p={[0, 0.33, 0]} c={SNOW} />
      </group>
    </>
  );
}

export function ShopInterior({
  board = 0,
  saying,
  onPick,
}: {
  /** The board of whoever has come in, by its kind, or 0 if they carry none. It waits outside. */
  board?: number;
  /** What one of the keepers is saying, and at which counter. */
  saying?: { counter: string; text: string } | null;
  /** Walk to something in the shop and use it. */
  onPick?: (id: SpotId) => void;
}) {
  const radius = SHOP_RADIUS;
  const courses = Math.round(SHOP_HEIGHT / COURSE);
  const shapes = useMemo(() => ({ ground: groundShape(radius, THICK), pines: pinesShape(radius) }), [radius]);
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
      <Floor tier={SHOP_LOOK} radius={radius} />
      <Walls tier={SHOP_LOOK} radius={radius} courses={courses} />

      {board > 0 && (
        <group position={[Math.sin(0.3) * (radius + THICK + 0.5), 0.9, Math.cos(0.3) * (radius + THICK + 0.5)]} rotation={[Math.PI / 2 - 0.17, Math.PI, 0.07]}>
          <BoardModel kind={board} />
        </group>
      )}

      {COUNTERS.map((counter) => (
        <group key={counter.id}>
          {/* turned so that its front faces the middle of the room */}
          <group position={[counter.x, 0, counter.z]} rotation={[0, counter.angle + Math.PI, 0]} {...usable(counter.id)}>
            <CounterTop />
            <Stock kind={counter.kind} />
          </group>
          <group {...usable(counter.id)}>
            <KeeperYeti
              at={counter.keeperAt}
              rest={Math.atan2(-counter.keeperAt.x, -counter.keeperAt.z)}
              keeper={counter.keeper}
              tag={`${counter.keeper.name} · ${counter.sells}`}
              saying={saying?.counter === counter.id ? saying.text : null}
              onPick={onPick ? () => onPick(counter.id) : undefined}
            />
          </group>
        </group>
      ))}

      {/* light: a lamp over the middle, and sconces and windows round the wall */}
      <pointLight position={[0, 3.8, 0]} color="#ffd9a0" intensity={150} distance={radius * 3.4} decay={2} />
      {[1.15, -1.15].map((angle) => (
        <OnWall key={angle} angle={angle} at={1.98} top={2.95} {...wall}>
          <Window curtain="#3f8fb5" />
        </OnWall>
      ))}
      {[0.62, -0.62, 1.68, -1.68, 2.72, -2.72].map((angle) => (
        <OnWall key={angle} angle={angle} at={2.45} top={2.9} {...wall}>
          <Sconce />
        </OnWall>
      ))}

      <group position={[SHOP_DOOR.x, 0, SHOP_DOOR.z]} {...usable("door")}>
        <Door radius={radius} />
        <SpotLabel name="Way out" height={1.7} onPick={onPick ? () => onPick("door") : undefined} />
      </group>
    </group>
  );
}
