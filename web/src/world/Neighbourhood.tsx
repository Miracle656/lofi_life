/**
 * The dens of the town's yetis, standing on their plots along the ring roads, with whatever
 * each yeti has built outside.
 *
 * A town can have a lot of dens, so they are not drawn one mesh at a time: each tier of den is
 * a few merged shapes, drawn once for every den of that tier (see dens.ts and addons.tsx).
 */
import { useFrame } from "@react-three/fiber";
import { useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { Addons } from "./addons";
import { Box, DARK_WOOD, ICE } from "./buildings";
import { DEN_LABEL_HEIGHT, denLayers } from "./dens";
import { AtPlots, PAINTED, merged, part } from "./instanced";
import { SpotLabel } from "./labels";
import { PLOTS, houseSpot, type HouseSpotId, type Plot } from "./layout";
import { player } from "./state";

export type House = {
  /** The yeti that lives here. */
  id: string;
  /** Its house number, which fixes the plot. */
  number: number;
  name: string;
  /** Den tier: Snowbank, Snow Hut, Ice Cave, Glacier Lodge. */
  den: number;
  mine: boolean;
  /** The add-ons standing outside, one bit each. */
  addons: number;
  /** The colour this yeti's flag flies. */
  tint: string;
};

const tierOf = (house: House) => Math.min(Math.max(house.den, 0), 3);

/** How many empty plots are marked out past the last den, waiting for the next yetis to arrive. */
export const VACANT_SHOWN = 3;

let staked: THREE.BufferGeometry | undefined;
/** A plot marked out for a newcomer: four stakes, a line strung between them, and a board. */
function vacantPlot(): THREE.BufferGeometry {
  staked ??= merged([
    ...[-3.2, 3.2].flatMap((x) =>
      [-3.2, 3.2].flatMap((z) => [
        part(new THREE.CylinderGeometry(0.07, 0.07, 1, 5), DARK_WOOD, [x, 0.5, z]),
        part(new THREE.BoxGeometry(0.16, 0.16, 0.16), "#ff8a5b", [x, 1.05, z]),
      ]),
    ),
    ...[-3.2, 3.2].flatMap((side) => [
      part(new THREE.BoxGeometry(6.4, 0.04, 0.04), "#dfe8f5", [0, 0.8, side]),
      part(new THREE.BoxGeometry(0.04, 0.04, 6.4), "#dfe8f5", [side, 0.8, 0]),
    ]),
    part(new THREE.CylinderGeometry(0.07, 0.07, 1.3, 5), DARK_WOOD, [0, 0.65, 4]),
    part(new THREE.BoxGeometry(1.5, 0.6, 0.08), "#ffd166", [0, 1.35, 4]),
  ]);
  return staked;
}

/** A marker over the player's own den, so it can be picked out from across town and on the map. */
function HomeBeacon({ height }: { height: number }) {
  const pin = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    if (!pin.current) return;
    pin.current.position.y = height + 1.5 + Math.sin(clock.elapsedTime * 2.2) * 0.25;
    pin.current.rotation.y = clock.elapsedTime * 1.2;
  });
  return (
    <>
      <group ref={pin}>
        <mesh rotation={[Math.PI, 0, 0]}>
          <coneGeometry args={[0.6, 1.2, 4]} />
          <meshStandardMaterial color="#ffcf66" emissive="#ffb020" emissiveIntensity={1.6} flatShading />
        </mesh>
      </group>
      {/* a shaft of light, for seeing it from the far side of town */}
      <mesh position={[0, height + 16, 0]}>
        <cylinderGeometry args={[0.15, 0.55, 30, 8, 1, true]} />
        <meshBasicMaterial
          color="#ffcf66"
          transparent
          opacity={0.2}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          side={THREE.DoubleSide}
          fog={false}
        />
      </mesh>
    </>
  );
}

/** Names over the dens closest to the player. Naming every den at once would bury the view. */
function NearbyNames({ houses, onPick }: { houses: House[]; onPick?: (id: HouseSpotId) => void }) {
  const [shown, setShown] = useState("");
  const wait = useRef(0);
  useFrame((_, delta) => {
    wait.current -= delta;
    if (wait.current > 0) return;
    wait.current = 0.3;
    const nearest = houses
      .filter((house) => !house.mine && PLOTS[house.number])
      .map((house) => {
        const plot = PLOTS[house.number];
        return { id: house.id, away: Math.hypot(plot.x - player.x, plot.z - player.z) };
      })
      .filter((house) => house.away < 34)
      .sort((a, b) => a.away - b.away)
      .slice(0, 6)
      .map((house) => house.id)
      .join(",");
    setShown((before) => (before === nearest ? before : nearest));
  });
  const ids = shown ? shown.split(",") : [];
  return (
    <>
      {ids.map((id) => {
        const house = houses.find((candidate) => candidate.id === id);
        const plot = house && PLOTS[house.number];
        if (!house || !plot) return null;
        return (
          <group key={id} position={[plot.x, 0, plot.z]}>
            <SpotLabel
              name={house.name}
              height={DEN_LABEL_HEIGHT[tierOf(house)]}
              onPick={onPick ? () => onPick(houseSpot(house.id)) : undefined}
            />
          </group>
        );
      })}
    </>
  );
}

/** The ice a yeti has stocked for the next Thaw, stacked beside its den two blocks wide. */
function IceStack({ ice }: { ice: number }) {
  return (
    <>
      {Array.from({ length: Math.min(ice, 16) }, (_, index) => (
        <Box
          key={index}
          s={[0.68, 0.68, 0.68]}
          p={[3.7 + (index % 2) * 0.72, 0.34 + Math.floor(index / 4) * 0.7, 1.7 + (Math.floor(index / 2) % 2) * 0.72]}
          c={ICE}
          e="#3aa9e0"
          t={0.75}
          shadow={false}
        />
      ))}
    </>
  );
}

export function Houses({
  houses,
  myIce,
  names,
  onPick,
}: {
  houses: House[];
  /** The player's stock of ice, stacked beside their own den. */
  myIce: number;
  /** Whether to name the dens near the player. Off when looking at the map, where it would be clutter. */
  names: boolean;
  /** Clicking a den, or its name, walks to its door. */
  onPick?: (id: HouseSpotId) => void;
}) {
  const layers = denLayers();
  // Sort the dens by tier, since each tier is drawn in one go.
  const tiers = useMemo(() => {
    const byTier: { house: House; plot: Plot }[][] = [[], [], [], []];
    for (const house of houses) {
      const plot = PLOTS[house.number];
      if (plot) byTier[tierOf(house)].push({ house, plot });
    }
    return byTier;
  }, [houses]);
  const plotsByTier = useMemo(() => tiers.map((tier) => tier.map((entry) => entry.plot)), [tiers]);
  const mine = houses.find((house) => house.mine);
  const myPlot = mine && PLOTS[mine.number];
  // The next plots along the ring are staked out, so it is plain to see where the town grows.
  const taken = houses.reduce((most, house) => Math.max(most, house.number + 1), 0);
  const vacant = useMemo(() => (taken > 0 ? PLOTS.slice(taken, taken + VACANT_SHOWN) : []), [taken]);

  return (
    <>
      {layers.map((tierLayers, tier) =>
        tierLayers.map((layer, index) => (
          <AtPlots
            key={`${tier}:${index}`}
            shape={layer.shape}
            material={layer.material}
            plots={plotsByTier[tier]}
            shadow={layer.shadow}
            // The first layer is the den itself; clicking that is clicking the den.
            onPick={onPick && index === 0 ? (which) => onPick(houseSpot(tiers[tier][which].house.id)) : undefined}
          />
        )),
      )}
      <Addons dens={houses} />
      <AtPlots shape={vacantPlot()} material={PAINTED} plots={vacant} />
      {names && vacant[0] && (
        <group position={[vacant[0].x, 0, vacant[0].z]}>
          <SpotLabel name="The next yeti to arrive lives here" height={2.6} />
        </group>
      )}

      {mine && myPlot && (
        <group position={[myPlot.x, 0, myPlot.z]} rotation={[0, myPlot.facing, 0]}>
          <IceStack ice={myIce} />
          <HomeBeacon height={DEN_LABEL_HEIGHT[tierOf(mine)]} />
          <SpotLabel
            name="Your Den"
            height={DEN_LABEL_HEIGHT[tierOf(mine)]}
            onPick={onPick ? () => onPick(houseSpot(mine.id)) : undefined}
          />
        </group>
      )}

      {names && <NearbyNames houses={houses} onPick={onPick} />}
    </>
  );
}
