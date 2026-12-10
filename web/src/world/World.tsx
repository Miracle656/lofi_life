/**
 * The 3D world. One canvas holds the mountain town and its neighbourhood, the inside of a den,
 * the player's yeti and the other residents.
 *
 * - "play": you walk around. Drag to turn the camera, scroll to zoom.
 * - "preview": the yeti you are designing stands in the square. Drag to turn it round.
 * - "backdrop": the camera circles the town behind a start-up card.
 *
 * The town is as big as its population: dens stand on ring roads round the square, and each
 * new ring that opens pushes the hills further out. Past the last dens the country is open
 * to walk and ride over, up the hills and as far as the rock at the foot of the mountains
 * (see land.ts).
 */
import { Stars } from "@react-three/drei";
import { Canvas, useFrame, type ThreeEvent } from "@react-three/fiber";
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import type { Look, Yeti } from "../chain/types";
import type { Placed } from "../game/furnishings";
import { rideOf, type Worn } from "../game/gear";
import { ORIGIN_COLOUR } from "../game/palette";
import { yetiName } from "../game/tables";
import { addonSolids } from "./addons";
import { Building, Snowman } from "./buildings";
import { HomeInterior, type Build } from "./Home";
import { Gathered } from "./instanced";
import { live, ON_A_BOARD, tellAt } from "../live/live";
import { Benches, claimSeat, freeSeats, lampSpots, outdoorSeats, seatTaken, SNOWMEN, streetSolids } from "./benches";
import { BoardFx, boardFx } from "./boardFx";
import { CELL, landFor, type Land, type Peak, type Sight, type Solid } from "./land";
import { forgetYeti, placeYeti, remarkOf, strikeUp } from "./chatter";
import { about, type Errand, nextErrand, pathLength, SNOW_SEAT, type Whereabouts } from "./errands";
import type { Riding } from "./gait";
import { NameTag, SpeechBubble, SpotLabel, TrickPop } from "./labels";
import {
  doorstep,
  ENTER_DISTANCE,
  facing,
  fromCentre,
  homeLayout,
  homeStandPoint,
  HOUSE_RADIUS,
  houseSpot,
  isHouseSpot,
  LAKE,
  outFromCentre,
  PLACES,
  PLOTS,
  ringsFor,
  ROAD_HALF_WIDTH,
  roadRadius,
  seeded,
  SPAWN,
  SPOKES,
  TOWN_CENTER,
  type PlaceId,
  type Plot,
  type SpotId,
} from "./layout";
import { Houses, VACANT_SHOWN, type House } from "./Neighbourhood";
import { fixtures, pieceSolids } from "./room";
import { COUNTERS, SHOP_DOOR, SHOP_RADIUS, shopSolids } from "./shopLayout";
import { ShopInterior, TownKeepers } from "./Shop";
import { Sea } from "./Sea";
import { seaTime, surf, swell, trackSurf } from "./swell";
import { HaulRun, type Haul } from "./haul";
import { seatsOf } from "./seats";
import { Arena, type BoutSetup } from "./Arena";
import { SlopeRace, type RaceSetup } from "./Slope";
import { setGlide, sfx, stopGlide } from "./sfx";
import { keys, MAX_PITCH, MIN_PITCH, player, setRiding, standUp, turntable, useMovementKeys } from "./state";
import { BoardModel } from "./wear";
import { Wilds } from "./wilds";
import { Yeti3D } from "./Yeti3D";

export type WorldProps = {
  mode: "play" | "preview" | "backdrop";
  /** Where the player is: out in town, inside a den, or on the snowboard run. */
  scene?: "town" | "home" | "slope" | "arena";
  /** The race being run on the slope. `run` goes up each time it is started afresh. */
  race?: RaceSetup & { run: number };
  /** The bout being fought in the ring. `run` goes up each time one is started afresh. */
  bout?: BoutSetup & { run: number };
  me?: {
    name: string;
    look: Look;
    origin: number;
    hat: number;
    den: number;
    ice: number;
    hot: boolean;
    /** What it has on: a scarf, a jacket, and the board it carries. */
    wear: Worn;
  };
  /**
   * The room shown indoors, when it is not the player's own: the den of a yeti being visited.
   */
  home?: { den: number; ice: number };
  /** The furniture standing in the room shown indoors. */
  furniture?: Placed[];
  /** A shift being worked: the loads to carry, how far along it is, and what to do when the yeti gets where it is going. */
  haul?: { run: Haul; done: number; carrying: boolean; onReach: () => void };
  /**
   * Set when indoors is a shop and not a den: the room shown is the shop's, with its counters
   * and the yetis who work there. `saying` is what one of them is saying, and at which counter.
   */
  shop?: { saying: { counter: string; text: string } | null };
  /** Set while the player is arranging that furniture: clicks put pieces down and pick them up. */
  build?: Build;
  /**
   * Set while the player is building: the camera circles this spot from this far off, in
   * place of following the yeti, which stays where it is.
   */
  overlook?: { x: number; z: number; distance: number; height: number } | null;
  /** The yeti shown in "preview" mode. Drag it to turn it round. */
  preview?: Look;
  /** The dens that stand in the neighbourhood, the player's own among them. */
  houses?: House[];
  /** The yetis seen walking about, each with what it has on, if that is known. */
  residents?: (Yeti & { kit?: Worn })[];
  wellProgress?: number;
  wellsBuilt?: number;
  /** True while a panel is open: the yeti stops listening to the keyboard and the mouse. */
  paused?: boolean;
  /** Look down on the whole town from above. */
  mapView?: boolean;
  /** The yeti the player is talking to, if any. It stands still and faces them. */
  talkingTo?: string | null;
  /**
   * What to show in bubbles over heads: the player's own last line, and in a conversation
   * the other yeti's reply.
   */
  speech?: { me: string | null; them: string } | null;
  /** The yeti got up from where it was sitting or lying, by walking off. */
  onStand?: () => void;
  /** True while the player has the phone open: their yeti holds one up too. */
  phoneOut?: boolean;
  /** The yeti got on its board, or off it. */
  onRide?: (riding: boolean) => void;
  /** The sights out in the hills that this yeti has found, by name. Those show their names. */
  found?: readonly string[];
  /** The yeti has walked on to the ground of a sight. Told each time it arrives at one. */
  onFind?: (sight: Sight) => void;
  onNear?: (id: SpotId | null) => void;
  onEnter?: (id: SpotId) => void;
  onPickResident?: (yeti: Yeti) => void;
  /** A place or a den was clicked, and the yeti is now walking to it. */
  onPickPlace?: (id: SpotId) => void;
};

/** What the yeti can bump into, how far it can roam, and where it can stop to use something. */
type Zone = {
  /** The middle of the zone, and how far from it you can go. */
  centre: { x: number; z: number };
  limit: number;
  /** How close to a stop you must be to use it. */
  reach: number;
  solids: { x: number; z: number; radius: number }[];
  stops: { id: SpotId; x: number; z: number }[];
  /**
   * Out of doors, the land the zone lies on: its hills, which are walked over and can be too
   * steep to climb, and its trees and boulders, which are walked round.
   */
  land?: Land;
};

/** Metres a second. A walk is the default; hold Shift, or click somewhere far off, to run. */
const WALK_SPEED = 3.8;
const RUN_SPEED = 7.6;
/** A click further away than this is run to. */
const HURRY_BEYOND = 14;
/** Residents stroll. */
const STROLL_SPEED = 2.4;
const BODY_RADIUS = 0.75;
const DOORS = PLACES.map((place) => ({ id: place.id as SpotId, ...doorstep(place) }));
const LABEL_HEIGHT: Partial<Record<PlaceId, number>> = { lodge: 11.6, academy: 9, well: 5.2, post: 4 };
/** A drag longer than this many pixels turns the camera; anything shorter is a click. */
const DRAG_THRESHOLD = 6;
const ROAD = "#c3d2e8";
const NO_HOUSES: House[] = [];
const NO_FURNITURE: Placed[] = [];
const NOTHING_FOUND: readonly string[] = [];

/** The town out of doors, and the country round it: the shops, every den on its plot, and the hills beyond. */
function townZone(houses: House[], land: Land): Zone {
  const dens = houses.flatMap((house) => (PLOTS[house.number] ? [{ house, plot: PLOTS[house.number] }] : []));
  return {
    centre: TOWN_CENTER,
    // The rock at the foot of the mountains stops a yeti well short of this.
    limit: land.reach,
    land,
    reach: ENTER_DISTANCE,
    solids: [
      ...PLACES,
      ...dens.flatMap(({ house, plot }) => [
        { x: plot.x, z: plot.z, radius: HOUSE_RADIUS },
        ...addonSolids(plot, house.addons, house.den),
      ]),
      ...streetSolids(land.rings),
    ],
    stops: [
      ...DOORS,
      ...dens.map(({ house, plot }) => ({ id: houseSpot(house.id) as SpotId, ...plot.door })),
      // a bench is used from in front of the place on it
      ...outdoorSeats(land.rings).map((seat) => ({ id: seat.id as SpotId, ...seat.stand })),
    ],
  };
}

function homeZone(tier: number, furniture: Placed[]): Zone {
  const layout = homeLayout(tier);
  return {
    centre: { x: 0, z: 0 },
    limit: layout.radius - BODY_RADIUS - 0.15,
    // A den is small, so you have to walk right up to the furniture.
    reach: 2,
    solids: [...fixtures(tier), ...pieceSolids(tier, furniture)],
    stops: [
      ...layout.spots.map((spot) => ({ id: spot.id as SpotId, ...homeStandPoint(spot) })),
      // somewhere to sit or lie is used from wherever a yeti gets on to it
      ...seatsOf(tier, furniture).map((seat) => ({ id: seat.id as SpotId, ...seat.stand })),
    ],
  };
}

/** The inside of the Ice Market: the door to leave by, and a place to stand at each counter. */
function shopZone(): Zone {
  return {
    centre: { x: 0, z: 0 },
    limit: SHOP_RADIUS - BODY_RADIUS - 0.15,
    reach: 2.2,
    solids: shopSolids(),
    stops: [
      { id: "door", x: SHOP_DOOR.x, z: SHOP_DOOR.z - 1.6 },
      ...COUNTERS.map((counter) => ({ id: counter.id as SpotId, ...counter.stand })),
    ],
  };
}
const SHOP_ZONE = shopZone();

/** Keep a walker out of solid things and inside the zone. Returns the corrected position. */
function resolve(x: number, z: number, zone: Zone): [number, number] {
  let px = x;
  let pz = z;
  const clear = (solid: Solid) => {
    const ox = px - solid.x;
    const oz = pz - solid.z;
    const distance = Math.hypot(ox, oz) || 0.0001;
    const minimum = solid.radius + BODY_RADIUS;
    if (distance < minimum) {
      px += (ox / distance) * (minimum - distance);
      pz += (oz / distance) * (minimum - distance);
    }
  };
  for (const solid of zone.solids) clear(solid);
  // Trees, boulders and whatever stands at a sight: only the few close by are looked at.
  zone.land?.near(px, pz, BODY_RADIUS, clear);
  const ox = px - zone.centre.x;
  const oz = pz - zone.centre.z;
  const out = Math.hypot(ox, oz);
  if (out > zone.limit) {
    px = zone.centre.x + (ox * zone.limit) / out;
    pz = zone.centre.z + (oz * zone.limit) / out;
  }
  return [px, pz];
}

/**
 * Take a step from one place toward another: round whatever is solid, and no further up a
 * slope than can be climbed.
 */
function advance(x0: number, z0: number, x1: number, z1: number, zone: Zone): [number, number] {
  const [x, z] = resolve(x1, z1, zone);
  return zone.land ? zone.land.climb(x0, z0, x, z) : [x, z];
}

/** How far ahead a walker looks for things to go round. */
const LOOK_AHEAD = 14;

/**
 * The direction to walk in to reach a target: straight at it, unless something solid stands
 * in the way, in which case the path bends round it on whichever side is shorter. Without
 * this a walker heads straight into a wall and treads on the spot against it. `sight` is how
 * far ahead to look, which is further for something going fast.
 */
function steer(x: number, z: number, tx: number, tz: number, zone: Zone, sight = LOOK_AHEAD): [number, number] {
  let dx = tx - x;
  let dz = tz - z;
  const left = Math.hypot(dx, dz);
  if (left < 0.0001) return [0, 0];
  dx /= left;
  dz /= left;
  let nearest = Math.min(left, sight);
  let bend = 0;
  const weigh = (solid: Solid) => {
    const clear = solid.radius + BODY_RADIUS + 0.35;
    // Nothing to go round if the target is right up against this thing: that is where we are going.
    if (Math.hypot(tx - solid.x, tz - solid.z) < clear) return;
    const ox = solid.x - x;
    const oz = solid.z - z;
    // How far along the path its middle lies, and how far to one side of the path.
    const ahead = ox * dx + oz * dz;
    const aside = ox * dz - oz * dx;
    if (ahead <= 0 || ahead - clear > nearest || Math.abs(aside) >= clear) return;
    nearest = Math.max(ahead - clear, 0);
    // Lean away from its middle, harder the more squarely it blocks the way and the closer it is.
    const squarely = 1 - Math.abs(aside) / clear;
    const close = 1 - Math.min(1, Math.max(0, ahead - clear) / sight);
    bend = (aside > 0 ? -1 : 1) * (0.35 + squarely * 1.5) * (0.4 + close * 0.9);
  };
  for (const solid of zone.solids) weigh(solid);
  // The trees and boulders along the way.
  const span = Math.min(left, sight) / 2;
  zone.land?.near(x + dx * span, z + dz * span, span + 1.5, weigh);
  if (bend === 0) return [dx, dz];
  // (dz, -dx) points to the side `aside` is measured toward.
  const sx = dx + dz * bend;
  const sz = dz - dx * bend;
  const length = Math.hypot(sx, sz);
  return [sx / length, sz / length];
}

const pointer = (cursor: string) => () => void (document.body.style.cursor = cursor);

// ---------- sky ----------

function Sky() {
  const geometry = useMemo(() => {
    const radius = 600;
    const sphere = new THREE.SphereGeometry(radius, 32, 16);
    const top = new THREE.Color("#050b1c");
    const middle = new THREE.Color("#12295a");
    const horizon = new THREE.Color("#3a6ea8");
    const colours: number[] = [];
    const positions = sphere.attributes.position;
    for (let index = 0; index < positions.count; index++) {
      const height = positions.getY(index) / radius;
      const colour =
        height > 0.22
          ? middle.clone().lerp(top, (height - 0.22) / 0.78)
          : horizon.clone().lerp(middle, Math.max(0, (height + 0.04) / 0.26));
      colours.push(colour.r, colour.g, colour.b);
    }
    sphere.setAttribute("color", new THREE.Float32BufferAttribute(colours, 3));
    return sphere;
  }, []);
  return (
    <mesh geometry={geometry}>
      <meshBasicMaterial vertexColors side={THREE.BackSide} fog={false} depthWrite={false} />
    </mesh>
  );
}

function Aurora() {
  const fade = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 4;
    canvas.height = 64;
    const context = canvas.getContext("2d")!;
    const gradient = context.createLinearGradient(0, 0, 0, 64);
    gradient.addColorStop(0, "#000000");
    gradient.addColorStop(0.55, "#ffffff");
    gradient.addColorStop(1, "#000000");
    context.fillStyle = gradient;
    context.fillRect(0, 0, 4, 64);
    return new THREE.CanvasTexture(canvas);
  }, []);
  const ribbons = useRef<(THREE.Mesh | null)[]>([]);
  useFrame(({ clock }) => {
    ribbons.current.forEach((ribbon, index) => {
      if (!ribbon) return;
      const material = ribbon.material as THREE.MeshBasicMaterial;
      material.opacity = 0.3 + Math.sin(clock.elapsedTime * 0.35 + index * 1.9) * 0.12;
      ribbon.rotation.y += 0.0003 * (index % 2 ? 1 : -1);
    });
  });
  const bands = [
    { radius: 440, y: 180, height: 130, start: 2.2, length: 1.5, colour: "#3ff0c0" },
    { radius: 460, y: 225, height: 105, start: 3.2, length: 1.2, colour: "#8f7bff" },
    { radius: 430, y: 160, height: 90, start: 1.5, length: 1, colour: "#5fd0ff" },
  ];
  return (
    <>
      {bands.map((band, index) => (
        <mesh key={index} ref={(mesh) => void (ribbons.current[index] = mesh)} position={[0, band.y, 0]}>
          <cylinderGeometry args={[band.radius, band.radius * 0.95, band.height, 48, 1, true, band.start, band.length]} />
          <meshBasicMaterial
            color={band.colour}
            alphaMap={fade}
            transparent
            opacity={0.3}
            side={THREE.DoubleSide}
            depthWrite={false}
            blending={THREE.AdditiveBlending}
            fog={false}
          />
        </mesh>
      ))}
    </>
  );
}

/**
 * Snowflakes are round and soft, and never drawn larger than a few pixels: a flake that drifts
 * right past the camera would otherwise cover a corner of the screen.
 */
const SNOW_MATERIAL = new THREE.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  uniforms: { uScale: { value: 400 }, uMax: { value: 8 } },
  vertexShader: `
    uniform float uScale;
    uniform float uMax;
    void main() {
      vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
      gl_Position = projectionMatrix * viewPosition;
      gl_PointSize = clamp(0.3 * uScale / -viewPosition.z, 1.5, uMax);
    }`,
  fragmentShader: `
    void main() {
      float fromCentre = length(gl_PointCoord - 0.5);
      if (fromCentre > 0.5) discard;
      gl_FragColor = vec4(1.0, 1.0, 1.0, 0.9 * smoothstep(0.5, 0.15, fromCentre));
    }`,
});

/** Snow falls in a box that travels with the player, so it is always snowing where you are. */
function Snowfall({ follow }: { follow: boolean }) {
  const COUNT = 1400;
  const points = useRef<THREE.Points>(null);
  const positions = useMemo(() => {
    const array = new Float32Array(COUNT * 3);
    for (let index = 0; index < COUNT; index++) {
      array[index * 3] = (seeded(index) - 0.5) * 90;
      array[index * 3 + 1] = seeded(index + 2000) * 36;
      array[index * 3 + 2] = (seeded(index + 4000) - 0.5) * 90;
    }
    return array;
  }, []);
  useFrame((state, delta) => {
    if (!points.current) return;
    // Sizes are in device pixels, so they follow the window and the screen density.
    const dpr = state.viewport.dpr;
    SNOW_MATERIAL.uniforms.uScale.value = (state.size.height * dpr) / 2;
    SNOW_MATERIAL.uniforms.uMax.value = 7 * dpr;
    const attribute = points.current.geometry.attributes.position as THREE.BufferAttribute;
    const array = attribute.array as Float32Array;
    const fall = Math.min(delta, 0.05) * 3.2;
    for (let index = 0; index < COUNT; index++) {
      const y = array[index * 3 + 1] - fall * (0.6 + (index % 5) * 0.14);
      array[index * 3 + 1] = y < 0 ? 36 : y;
    }
    attribute.needsUpdate = true;
    if (follow) points.current.position.set(player.x, player.y - 6, player.z);
  });
  return (
    <points ref={points} frustumCulled={false} material={SNOW_MATERIAL}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
    </points>
  );
}

/**
 * The sky is too far away ever to get nearer, so it goes wherever the camera goes. That
 * matters on the snowboard run, which carries the camera most of a kilometre from town.
 */
function Heavens() {
  const group = useRef<THREE.Group>(null);
  useFrame(({ camera }) => void group.current?.position.copy(camera.position));
  return (
    <group ref={group}>
      <Sky />
      <Stars radius={460} depth={60} count={2200} factor={9} fade speed={0.4} />
    </group>
  );
}

// ---------- land ----------

const SNOW_WHITE = new THREE.Color("#dbe7f8");
const THIN_SNOW = new THREE.Color("#aebbd6");
const BARE_ROCK = new THREE.Color("#76869f");

/**
 * The snow, drawn from the same grid of heights that everything stands on (see land.ts).
 * Every face is painted by how steep it is: snow where snow would lie, rock where it would
 * slide off, which is also about where it is too steep to climb.
 */
function Terrain({ land, onWalk }: { land: Land; onWalk?: (x: number, z: number) => void }) {
  const geometry = useMemo(() => {
    const { half, cells, heights } = land;
    const across = cells + 1;
    // Each square is two triangles, split the way land.ts takes them to be. No corner is
    // shared, so each face can be its own colour.
    const positions = new Float32Array(cells * cells * 18);
    const colours = new Float32Array(cells * cells * 18);
    const tint = new THREE.Color();
    let next = 0;
    /**
     * One triangle, by its three corners on the grid. `square` says which of them is the
     * square corner, the one whose two edges run along the grid: 0 for the first, 1 for the second.
     */
    const face = (
      ax: number,
      az: number,
      bx: number,
      bz: number,
      cx: number,
      cz: number,
      square: 0 | 1,
      shade: number,
    ) => {
      const ha = heights[ax + across * az];
      const hb = heights[bx + across * bz];
      const hc = heights[cx + across * cz];
      // How steep the face is: metres up for each metre along, the steepest way across it.
      const run = (square === 0 ? Math.hypot(hb - ha, hc - ha) : Math.hypot(ha - hb, hc - hb)) / CELL;
      if (run < 0.6) tint.copy(SNOW_WHITE);
      else if (run < 0.84) tint.copy(THIN_SNOW);
      // No two faces of rock are quite the same grey, or a wall of it would be one flat sheet.
      else tint.copy(BARE_ROCK).multiplyScalar(0.82 + shade * 0.36);
      for (const [ix, iz, h] of [
        [ax, az, ha],
        [bx, bz, hb],
        [cx, cz, hc],
      ]) {
        positions[next] = -half + ix * CELL;
        positions[next + 1] = h;
        positions[next + 2] = -half + iz * CELL;
        tint.toArray(colours, next);
        next += 3;
      }
    };
    for (let iz = 0; iz < cells; iz++) {
      for (let ix = 0; ix < cells; ix++) {
        face(ix, iz, ix, iz + 1, ix + 1, iz, 0, seeded(ix * 7 + iz * 131));
        face(ix, iz + 1, ix + 1, iz + 1, ix + 1, iz, 1, seeded(ix * 13 + iz * 71 + 5));
      }
    }
    const snow = new THREE.BufferGeometry();
    snow.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    snow.setAttribute("color", new THREE.BufferAttribute(colours, 3));
    snow.computeVertexNormals();
    return snow;
  }, [land]);
  /**
   * Finding where a click lands, by following its line until it goes under the snow. That
   * takes a few dozen looks at the height; trying every triangle would take a hundred thousand.
   */
  const hit = useMemo(
    () =>
      function (this: THREE.Mesh, caster: THREE.Raycaster, hits: THREE.Intersection[]) {
        const { origin, direction } = caster.ray;
        const over = (along: number) =>
          origin.y + direction.y * along - land.height(origin.x + direction.x * along, origin.z + direction.z * along);
        let gap = over(0);
        if (gap <= 0) return;
        let gone = 0;
        for (let step = 0; step < 400 && gone < 1400; step++) {
          // Shorter strides the nearer it is to the snow.
          const next = gone + Math.max(0.6, gap * 0.4);
          const high = over(next);
          if (high > 0) {
            gap = high;
            gone = next;
            continue;
          }
          // It went under between the last place and this one: close in on where.
          let from = gone;
          let to = next;
          for (let narrow = 0; narrow < 9; narrow++) {
            const middle = (from + to) / 2;
            if (over(middle) > 0) from = middle;
            else to = middle;
          }
          if (to >= caster.near && to <= caster.far) {
            hits.push({ distance: to, point: direction.clone().multiplyScalar(to).add(origin), object: this });
          }
          return;
        }
      },
    [land],
  );
  const click = (event: ThreeEvent<MouseEvent>) => {
    if (event.delta > DRAG_THRESHOLD) return;
    event.stopPropagation();
    onWalk?.(event.point.x, event.point.z);
  };
  return (
    <mesh geometry={geometry} raycast={hit} receiveShadow onClick={onWalk ? click : undefined}>
      <meshStandardMaterial vertexColors roughness={1} flatShading />
    </mesh>
  );
}

/** The trodden snow: the square, a path to each shop, the ring roads, and the roads out to them. */
function Roads({ rings }: { rings: number }) {
  const outer = roadRadius(rings - 1);
  return (
    <>
      <mesh position={[TOWN_CENTER.x, 0.02, TOWN_CENTER.z]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <circleGeometry args={[9, 28]} />
        <meshStandardMaterial color={ROAD} roughness={1} />
      </mesh>
      {DOORS.map((door) => {
        const dx = door.x - TOWN_CENTER.x;
        const dz = door.z - TOWN_CENTER.z;
        const length = Math.hypot(dx, dz);
        return (
          <mesh
            key={door.id}
            position={[TOWN_CENTER.x + dx / 2, 0.025, TOWN_CENTER.z + dz / 2]}
            rotation={[-Math.PI / 2, 0, -Math.atan2(dz, dx)]}
            receiveShadow
          >
            <planeGeometry args={[length, 2.6]} />
            <meshStandardMaterial color={ROAD} roughness={1} />
          </mesh>
        );
      })}
      {Array.from({ length: rings }, (_, ring) => (
        // A ring road crosses the frozen lake as a trodden track, so it lies just above the ice.
        <mesh key={ring} position={[TOWN_CENTER.x, 0.05, TOWN_CENTER.z]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
          <ringGeometry args={[roadRadius(ring) - ROAD_HALF_WIDTH, roadRadius(ring) + ROAD_HALF_WIDTH, 120]} />
          <meshStandardMaterial color={ROAD} roughness={1} />
        </mesh>
      ))}
      {SPOKES.map((spoke) => {
        const length = outer - spoke.from;
        const middle = fromCentre(spoke.bearing, spoke.from + length / 2);
        return (
          <mesh
            key={spoke.bearing}
            position={[middle.x, 0.024, middle.z]}
            // Laid flat, then turned so its length runs along the road's bearing.
            rotation={[-Math.PI / 2, 0, spoke.bearing]}
            receiveShadow
          >
            <planeGeometry args={[ROAD_HALF_WIDTH * 2, length]} />
            <meshStandardMaterial color={ROAD} roughness={1} />
          </mesh>
        );
      })}
    </>
  );
}

function Lake() {
  return (
    <mesh position={[LAKE.x, 0.04, LAKE.z]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
      <circleGeometry args={[LAKE.radius, 26]} />
      <meshStandardMaterial color="#8fd0f5" emissive="#1c6fa3" emissiveIntensity={0.35} roughness={0.12} metalness={0.2} />
    </mesh>
  );
}

/**
 * The mountains. Round the town they are the ones the land was made with, which stand on
 * the rock that closes the country in; anywhere else they are a ring `flat` metres off.
 */
function Mountains({ flat = 0, peaks: given }: { flat?: number; peaks?: Peak[] }) {
  const peaks = useMemo(
    () =>
      given ??
      Array.from({ length: 24 }, (_, index): Peak => {
        const angle = (index / 24) * Math.PI * 2 + seeded(index) * 0.22;
        const distance = Math.max(260, flat + 150) + seeded(index + 70) * 80;
        const height = 90 + seeded(index + 30) * 90;
        return { x: Math.cos(angle) * distance, z: Math.sin(angle) * distance, height, base: -2 };
      }),
    [flat, given],
  );
  return (
    <>
      {peaks.map((peak, index) => (
        <group key={index} position={[peak.x, peak.base, peak.z]}>
          <mesh position={[0, peak.height / 2, 0]}>
            <coneGeometry args={[peak.height * 0.72, peak.height, 6]} />
            <meshStandardMaterial color="#274b85" roughness={1} flatShading />
          </mesh>
          <mesh position={[0, peak.height * 0.79, 0]}>
            <coneGeometry args={[peak.height * 0.3, peak.height * 0.42, 6]} />
            <meshStandardMaterial color="#f4faff" roughness={1} flatShading />
          </mesh>
        </group>
      ))}
    </>
  );
}

/**
 * Pine trees, drawn as four instanced shapes so hundreds of trees cost four draw calls.
 * Where they stand is worked out with the land: behind the dens, and in woods out in the hills.
 */
function Forest({ land }: { land: Land }) {
  const trees = land.trees;
  const shapes = useMemo(
    () => ({
      trunk: new THREE.CylinderGeometry(0.22, 0.3, 1.4, 6).translate(0, 0.7, 0),
      lower: new THREE.ConeGeometry(1.5, 2.6, 7).translate(0, 2.3, 0),
      upper: new THREE.ConeGeometry(1.05, 2.2, 7).translate(0, 3.9, 0),
      cap: new THREE.ConeGeometry(0.62, 1.1, 7).translate(0, 4.7, 0),
    }),
    [],
  );
  const meshes = useRef<(THREE.InstancedMesh | null)[]>([]);
  useLayoutEffect(() => {
    const dummy = new THREE.Object3D();
    trees.forEach((tree, index) => {
      // On a slope it is sunk a little, so that no trunk stands clear of the snow on its lower side.
      dummy.position.set(tree.x, tree.y - (tree.y > 0.05 ? 0.22 * tree.size : 0), tree.z);
      dummy.scale.setScalar(tree.size);
      dummy.rotation.y = seeded(index + 1300) * Math.PI;
      dummy.updateMatrix();
      meshes.current.forEach((mesh) => mesh?.setMatrixAt(index, dummy.matrix));
    });
    meshes.current.forEach((mesh) => mesh && (mesh.instanceMatrix.needsUpdate = true));
  }, [trees]);
  const layers: [THREE.BufferGeometry, string][] = [
    [shapes.trunk, "#553625"],
    [shapes.lower, "#2f6b5a"],
    [shapes.upper, "#3a8069"],
    [shapes.cap, "#f4faff"],
  ];
  return (
    <>
      {layers.map(([geometry, colour], index) => (
        <instancedMesh
          // A different number of trees needs a new mesh.
          key={`${index}:${trees.length}`}
          ref={(mesh) => void (meshes.current[index] = mesh)}
          args={[geometry, undefined, trees.length]}
          castShadow
          frustumCulled={false}
        >
          <meshStandardMaterial color={colour} roughness={1} flatShading />
        </instancedMesh>
      ))}
    </>
  );
}

const LAMP_POST = new THREE.CylinderGeometry(0.08, 0.11, 3.4, 6).translate(0, 1.7, 0);
const LAMP_GLOBE = new THREE.SphereGeometry(0.3, 12, 9).translate(0, 3.55, 0);
const POST_PAINT = new THREE.MeshStandardMaterial({ color: "#2a3b5c", roughness: 0.95, flatShading: true });
const GLOBE_GLOW = new THREE.MeshStandardMaterial({ color: "#fff1c9", emissive: "#ffc673", emissiveIntensity: 1.5 });

/** Street lamps: round the square, down each road out of town, and along the ring roads. */
function Lamps({ rings }: { rings: number }) {
  const spots = useMemo(() => lampSpots(rings), [rings]);
  const meshes = useRef<(THREE.InstancedMesh | null)[]>([]);
  useLayoutEffect(() => {
    const dummy = new THREE.Object3D();
    spots.forEach((spot, index) => {
      dummy.position.set(spot.x, 0, spot.z);
      dummy.updateMatrix();
      meshes.current.forEach((mesh) => mesh?.setMatrixAt(index, dummy.matrix));
    });
    meshes.current.forEach((mesh) => mesh && (mesh.instanceMatrix.needsUpdate = true));
  }, [spots]);
  return (
    <>
      {[LAMP_POST, LAMP_GLOBE].map((shape, index) => (
        <instancedMesh
          key={`${index}:${spots.length}`}
          ref={(mesh) => void (meshes.current[index] = mesh)}
          args={[shape, index === 0 ? POST_PAINT : GLOBE_GLOW, spots.length]}
          castShadow={index === 0}
          frustumCulled={false}
        />
      ))}
      {SNOWMEN.map((snowman) => (
        <Snowman key={snowman.x} p={[snowman.x, 0, snowman.z]} />
      ))}
      <pointLight position={[0, 4.5, 3]} color="#ffd9a0" intensity={110} distance={30} decay={2} />
    </>
  );
}

// ---------- places ----------

function Places({
  wellProgress,
  wellsBuilt,
  named,
  onPick,
}: {
  wellProgress: number;
  wellsBuilt: number;
  /** Whether each place shows its name. From far out in the hills they would all sit in a heap. */
  named: boolean;
  /** Clicking a building or its name walks to its door and goes in. */
  onPick?: (id: PlaceId) => void;
}) {
  return (
    <>
      {PLACES.map((place) => {
        const click = (event: ThreeEvent<MouseEvent>) => {
          if (event.delta > DRAG_THRESHOLD) return;
          event.stopPropagation();
          onPick?.(place.id);
        };
        return (
          <group
            key={place.id}
            position={[place.x, 0, place.z]}
            rotation={[0, facing(place), 0]}
            scale={place.scale}
            onClick={onPick ? click : undefined}
            onPointerOver={onPick ? pointer("pointer") : undefined}
            onPointerOut={onPick ? pointer("auto") : undefined}
          >
            {/* Drawn as one shape. The well gains a flag with each one the town finishes, so it is gathered up afresh then. */}
            <Gathered key={place.id === "well" ? wellsBuilt : 0}>
              <Building id={place.id} wellProgress={wellProgress} wellsBuilt={wellsBuilt} />
            </Gathered>
            {named && (
              <SpotLabel
                name={place.name}
                height={LABEL_HEIGHT[place.id] ?? 7}
                onPick={onPick ? () => onPick(place.id) : undefined}
              />
            )}
          </group>
        );
      })}
    </>
  );
}

// ---------- yetis ----------

/** How hard a yeti off the snow is pulled back to it, and how hard it springs off a board. */
const GRAVITY = 20;
const JUMP = 7.4;
/** How far above the snow a yeti's feet are when it stands on a board. */
const DECK_HEIGHT = 0.085;
/** How far below the water a swimming yeti's feet are. */
const SWIM_SINK = 1.2;
/** A board this close to the snow still answers to steering and pushing, as if it were on it. */
const SKIM = 0.12;
/** How hard a hill pulls a board down it: metres a second, every second, on a slope of one in one. */
const SLOPE_PULL = 15;
/** The fastest a board goes, however steep the hill. */
const TOP_SPEED = 34;
/** Held in the air, a turn spins the yeti round this fast: once round in an ordinary jump. */
const SPIN_RATE = (Math.PI * 2) / ((2 * JUMP) / GRAVITY);
/** The shortest way round from one direction to another, in radians. */
const turnTo = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));
const newStance = (): Riding => ({ tucked: false, air: 0, carve: 0, braking: false, stumble: 0, time: 0 });

function PlayerYeti({
  me,
  zone,
  paused,
  saying,
  indoors,
  phoneOut,
  onNear,
  onEnter,
  onStand,
  onRide,
}: {
  me: NonNullable<WorldProps["me"]>;
  zone: Zone;
  paused: boolean;
  /** True while the player has the phone open. */
  phoneOut: boolean;
  /** True inside a den, which the other players are told. */
  indoors: boolean;
  /** What it has just said to the yeti it is talking to. */
  saying?: string | null;
  onNear?: (id: SpotId | null) => void;
  onEnter?: (id: SpotId) => void;
  onStand?: () => void;
  onRide?: (riding: boolean) => void;
}) {
  const group = useRef<THREE.Group>(null);
  /** The board under its feet, and the yeti itself, which stands on the deck while it rides. */
  const board = useRef<THREE.Group>(null);
  const feet = useRef<THREE.Group>(null);
  const near = useRef<SpotId | null>(null);
  const stuck = useRef(0);
  /** What the rider is doing, which its stance is taken from. */
  const stance = useRef(newStance());
  const wasRiding = useRef(false);
  const jumpHeld = useRef(false);
  /** Off the snow: whether it jumped to get there, and how high it has been. */
  const leapt = useRef(false);
  const highest = useRef(0);
  /** How the board lies on the snow: nose up or down, and rolled to one side. Eased, so it does not jerk from one fold of the snow to the next. */
  const lie = useRef({ tip: 0, roll: 0, raise: 0 });
  /** Whether it was in the water a moment ago, which way a board on the water is going, and when it last fell off. */
  const wet = useRef(false);
  const course = useRef(0);
  const sinceWipe = useRef(9);
  const rode = useRef(false);
  /** Where it was a frame ago, to tell a step from being put down somewhere new. */
  const was = useRef({ x: player.x, z: player.z });
  /** The turns it has just landed, shown over its head for a moment. */
  const [trick, setTrick] = useState<{ turns: number; id: number } | null>(null);
  const trickOver = useRef(0);
  // The frame loop outlives renders, so it reads the latest props through a ref.
  const latest = useRef({ paused, zone, onNear, onEnter, onStand, onRide, indoors, phoneOut });
  latest.current = { paused, zone, onNear, onEnter, onStand, onRide, indoors, phoneOut };
  /** How long since the other players were told where this yeti is. */
  const sinceTold = useRef(9);
  // Walking through a door changes the zone: report what is nearby afresh. So does moving
  // the furniture, and a yeti cannot stay sat on a chair that has been taken away.
  useEffect(() => {
    near.current = null;
    latest.current.onNear?.(null);
    if (player.rest) {
      standUp();
      latest.current.onStand?.();
    }
  }, [zone]);
  // Indoors its board is off its back: it is left outside by the door (see Home.tsx).
  const worn = useMemo(() => (indoors ? { ...me.wear, board: 0 } : me.wear), [indoors, me.wear]);
  // The hiss of the board stops with the yeti, when it goes off to the hill or the ring.
  useEffect(
    () => () => {
      stopGlide();
      window.clearTimeout(trickOver.current);
    },
    [],
  );

  useFrame((_, rawDelta) => {
    const delta = Math.min(rawDelta, 0.05);
    const { paused: frozen, zone: here } = latest.current;
    const land = here.land;
    // A board is for out of doors, and it takes a board to ride one.
    if (player.riding && (latest.current.indoors || player.board === 0)) setRiding(false);
    if (player.riding !== wasRiding.current) {
      wasRiding.current = player.riding;
      if (player.riding) sfx.mount();
      else {
        sfx.dismount();
        stopGlide();
      }
      boardFx.burst += 8;
      latest.current.onRide?.(player.riding);
    }
    // Tell the other players where this yeti is: five times a second on the move, now and
    // then standing still.
    sinceTold.current += delta;
    if (sinceTold.current > (player.moving ? 0.2 : 1.5)) {
      sinceTold.current = 0;
      tellAt(player.x, player.z, player.heading, latest.current.indoors ? 1 : player.riding ? ON_A_BOARD : 0);
    }
    const rest = player.rest;
    if (rest) {
      // Sat or lying down, it stays where it is until it is asked to walk somewhere.
      const leaving = !frozen && (keys.up || keys.down || keys.left || keys.right || player.target !== null);
      if (!leaving) {
        player.moving = false;
        player.speed = 0;
        player.x = rest.x;
        player.z = rest.z;
        player.y = land ? land.height(rest.x, rest.z) : 0;
        player.air = 0;
        player.lift = 0;
        was.current.x = rest.x;
        was.current.z = rest.z;
        const turn = rest.heading - player.heading;
        player.heading += Math.atan2(Math.sin(turn), Math.cos(turn)) * Math.min(1, delta * 10);
        if (group.current) {
          group.current.position.set(player.x, player.y, player.z);
          group.current.rotation.set(0, player.heading, 0);
        }
        if (near.current !== rest.id) {
          near.current = rest.id;
          latest.current.onNear?.(rest.id);
        }
        return;
      }
      standUp();
      latest.current.onStand?.();
    }

    const pressing = !frozen && (keys.up || keys.down || keys.left || keys.right);
    let dx = 0;
    let dz = 0;
    if (pressing && !player.riding) {
      // On foot, keys are relative to the camera: "up" walks away from it, whichever way it faces.
      const strafe = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
      const forward = (keys.up ? 1 : 0) - (keys.down ? 1 : 0);
      dx = Math.cos(player.yaw) * strafe - Math.sin(player.yaw) * forward;
      dz = -Math.sin(player.yaw) * strafe - Math.cos(player.yaw) * forward;
    }
    let running = keys.run;
    /** How far off the place it was sent to still is. */
    let left = 0;
    if (pressing) {
      player.target = null;
      player.goal = null;
    } else if (player.target && !frozen) {
      dx = player.target.x - player.x;
      dz = player.target.z - player.z;
      left = Math.hypot(dx, dz);
      if (left < 0.35) {
        player.target = null;
        dx = dz = 0;
      } else {
        // Head for it, going round whatever stands in the way. Something going fast looks further ahead.
        [dx, dz] = steer(
          player.x,
          player.z,
          player.target.x,
          player.target.z,
          here,
          Math.max(LOOK_AHEAD, player.speed * 1.15),
        );
      }
      // Run to somewhere far off, and drop to a walk for the last few steps.
      running = (running || player.hurry) && left > 3.5;
    }
    const length = Math.hypot(dx, dz);

    // How the snow lies where it stands: how steeply it rises the way it faces, and to its left.
    const facingX = Math.sin(player.heading);
    const facingZ = Math.cos(player.heading);
    // Out in the bay the water is the ground, and it moves: a wave is a slope that travels.
    const tide = seaTime();
    const deep = land ? land.depth(player.x, player.z) : 0;
    /** How high the water stands here, where there is any. */
    const level = land && deep > 0 ? swell(land, player.x, player.z, tide) : -Infinity;
    // A board lies on the water. A yeti without one floats in it up to its chest, and swims.
    const sink = player.riding ? 0 : SWIM_SINK;
    const afloat = land !== undefined && land !== null && level - sink > land.height(player.x, player.z);
    const swimming = afloat && !player.riding;
    const surface = (x: number, z: number) => (land ? Math.max(land.height(x, z), swell(land, x, z, tide)) : 0);
    // A yeti with a board gets on it as it walks into the water. Fallen off, it swims until it gets back on.
    const inWater = deep > 0.5;
    if (inWater && !wet.current && !player.riding && player.board > 0 && !frozen) setRiding(true);
    wet.current = inWater;
    // On water a board does not turn on the spot: it goes on the way it was going, and comes round after.
    course.current = afloat && player.riding
      ? course.current + turnTo(course.current, player.heading) * (1 - Math.exp(-delta * 3))
      : player.heading;
    if (swimming) {
      player.grade = 0;
      player.bank = 0;
    } else if (afloat && land) {
      player.grade = (surface(player.x + facingX * 0.9, player.z + facingZ * 0.9) - surface(player.x - facingX * 0.9, player.z - facingZ * 0.9)) / 1.8;
      player.bank = (surface(player.x + facingZ * 0.9, player.z - facingX * 0.9) - surface(player.x - facingZ * 0.9, player.z + facingX * 0.9)) / 1.8;
      // Caught side-on by a big wave with no speed, it is tipped off.
      sinceWipe.current += delta;
      if (
        sinceWipe.current > 2 &&
        player.air < SKIM &&
        player.speed < 3.5 &&
        Math.abs(player.bank) > 0.3 &&
        level - land.sea.level > 1.1
      ) {
        sinceWipe.current = 0;
        setRiding(false);
        player.speed = 0;
        boardFx.burst += 22;
        sfx.bump();
        surf.wiped = performance.now();
      }
    } else {
      player.grade = land ? land.grade(player.x, player.z, facingX, facingZ) : 0;
      player.bank = land ? land.grade(player.x, player.z, facingZ, -facingX) : 0;
    }
    surf.swimming = swimming;
    trackSurf(afloat && player.riding, player.grade < -0.02 && player.speed > 6.5, player.speed, delta);

    let braking = false;
    if (player.riding) {
      const ride = rideOf(player.board);
      const grounded = player.air < SKIM;
      const icy = !afloat && (land?.icy(player.x, player.z) ?? false);
      // Flat water holds a board back; the face of a wave does not.
      const drag = afloat ? (player.grade < -0.05 ? 0.72 : 0.3) : 1;
      // On a board the keys steer the board and not the yeti: forward, round to either side,
      // and stop. Sent somewhere by a click, it steers itself there.
      const sent = length > 0.001;
      let turn = 0;
      let push = 0;
      if (sent) {
        const off = turnTo(player.heading, Math.atan2(dx, dz));
        turn = THREE.MathUtils.clamp(off * 3, -1, 1);
        // Facing the wrong way, it comes round first and sets off after.
        push = Math.abs(off) > 1.9 ? 0.2 : 1;
      } else if (!frozen) {
        turn = (keys.left ? 1 : 0) - (keys.right ? 1 : 0);
        push = keys.up ? 1 : 0;
        braking = keys.down;
      }
      // It cannot crouch down for speed with a phone in its hand.
      player.tucked = keys.run && push > 0 && grounded && !frozen && !latest.current.phoneOut;
      if (grounded) {
        // A board comes round slower the faster it is going, and slower still on ice.
        const quick = ride.turn * (1 - 0.32 * Math.min(1, player.speed / ride.top)) * (icy ? 0.55 : 1);
        player.heading += turn * quick * delta;
        // A hill gives a board speed going down it, and takes speed off it going up.
        const slope = THREE.MathUtils.clamp(player.grade, -0.7, 0.7);
        const best = Math.min(
          TOP_SPEED,
          ride.top * drag * (player.tucked ? 1.22 : 1) * (1 - slope * (slope < 0 ? 0.85 : 1.1)),
        );
        // Left to itself it runs away down anything steep, and stays put on anything gentle.
        const runaway = frozen ? 0 : Math.min(best, Math.max(0, -slope - 0.1) * ride.top * 2.4);
        let wanted = braking ? 0 : push > 0 ? push * best : runaway;
        // It eases up as it gets to where it was sent.
        if (sent) wanted = Math.min(wanted, 2.4 + left * 1.5);
        const pull = -slope * SLOPE_PULL;
        const gain = push > 0 ? Math.max(1.5, ride.push + pull) : Math.max(0, pull);
        // Going faster than it can keep up, it loses the extra slowly: what a hill gave it
        // carries a long way out on to the flat.
        // Sent somewhere, it has to be able to pull up when it gets there.
        const drop =
          (frozen ? 30 : braking ? (icy ? 6 : 20) : sent ? 11 : icy ? 0.7 : 3.4) + Math.max(0, -pull) * 0.6;
        player.speed =
          wanted > player.speed
            ? Math.min(wanted, player.speed + gain * delta)
            : Math.max(wanted, player.speed - drop * delta);
        // A turn scrubs a little speed off.
        player.speed *= 1 - Math.abs(player.carve) * 0.16 * delta;
      }
      const lean = grounded ? turn * Math.min(1, player.speed / 7) : 0;
      player.carve += (lean - player.carve) * (1 - Math.exp(-delta * 7));
      player.stumble = Math.max(0, player.stumble - delta);

      const step = player.speed * delta;
      if (step > 0) {
        const nx = player.x + Math.sin(course.current) * step;
        const nz = player.z + Math.cos(course.current) * step;
        const [x, z] = advance(player.x, player.z, nx, nz, here);
        const made = Math.hypot(x - player.x, z - player.z);
        if (Math.hypot(x - nx, z - nz) > 0.001) {
          if (made < step * 0.55 && player.speed > 6) {
            // Square into something: the board stops, and the yeti all but comes off it.
            player.speed *= 0.25;
            player.stumble = 0.6;
            boardFx.burst += 14;
            sfx.bump();
          } else {
            // A glancing touch only slows it.
            player.speed *= 1 - Math.min(1, 2.2 * delta);
          }
        }
        if (sent) {
          stuck.current = made < step * 0.3 ? stuck.current + delta : 0;
          if (stuck.current > 0.5) {
            player.target = null;
            stuck.current = 0;
          }
        }
        player.x = x;
        player.z = z;
      }
      player.moving = player.speed > 0.3;

      // Space leaves the snow, on top of whatever the slope is already giving it: a jump off
      // a rise goes higher than one on the flat.
      if (keys.jump && !jumpHeld.current && grounded && !frozen) {
        player.lift += JUMP;
        player.air = Math.max(player.air, 0.001);
        leapt.current = true;
        highest.current = 0;
        sfx.hop();
      }
      jumpHeld.current = keys.jump;
      setGlide(grounded ? Math.min(1.6, player.speed / ride.top) : 0, Math.abs(player.carve));
    } else {
      player.moving = length > 0.001;
      // Uphill is slower going, and downhill a little quicker.
      const climb = player.moving && land ? land.grade(player.x, player.z, dx / length, dz / length) : 0;
      const pace = THREE.MathUtils.clamp(1 - climb * 0.9, 0.5, 1.15);
      // Ease up to speed and between a walk and a run; stop on the spot.
      const wanted = !player.moving ? 0 : swimming ? (running ? 3.3 : 2.1) : (running ? RUN_SPEED : WALK_SPEED) * pace;
      player.speed = player.moving ? player.speed + (wanted - player.speed) * (1 - Math.exp(-delta * 7)) : 0;
      if (player.moving) {
        const step = Math.max(player.speed, 0.6) * delta;
        let [x, z] = advance(
          player.x,
          player.z,
          player.x + (dx / length) * step,
          player.z + (dz / length) * step,
          here,
        );
        const blocked = Math.hypot(x - player.x, z - player.z) < step * 0.3;
        // A click can land somewhere unreachable, such as inside a building. Give up after a moment.
        if (player.target) {
          stuck.current = blocked ? stuck.current + delta : 0;
          if (stuck.current > 0.5) {
            player.target = null;
            stuck.current = 0;
          }
        }
        // Up against rock too steep to climb, or a wall, its legs slow to a shuffle: it is not getting anywhere.
        if (blocked) player.speed *= Math.exp(-delta * 9);
        player.x = x;
        player.z = z;
        const turn = Math.atan2(dx, dz) - player.heading;
        player.heading += Math.atan2(Math.sin(turn), Math.cos(turn)) * Math.min(1, delta * 12);
      } else {
        // The den changes size when it is upgraded or melts, so keep the yeti inside the walls.
        [player.x, player.z] = resolve(player.x, player.z, here);
      }
    }

    // A wave carries along whatever floats in it, toward the beach: a swimmer more than a board.
    if (afloat && land && !frozen) {
      const carry = Math.min(1, Math.max(0, (level - land.sea.level) / 2.2)) * (swimming ? 4.2 : 1.6) * delta;
      if (carry > 0.0005) {
        [player.x, player.z] = advance(player.x, player.z, player.x - land.sea.ax * carry, player.z - land.sea.az * carry, here);
      }
    }

    // ----- up and down -----
    const under = land ? land.height(player.x, player.z) : 0;
    const water = land && land.depth(player.x, player.z) > 0 ? swell(land, player.x, player.z, tide) - (player.riding ? 0 : SWIM_SINK) : -Infinity;
    const ground = Math.max(under, water);
    // Getting on or off a board in the water is not the water rising.
    const changed = rode.current !== player.riding;
    rode.current = player.riding;
    const strode = Math.hypot(player.x - was.current.x, player.z - was.current.z);
    was.current.x = player.x;
    was.current.z = player.z;
    // Put down somewhere new, it is simply there: the snow did not rise or fall under it.
    const stepped = !changed && strode < 4 && Math.abs(ground - player.y) < 2.5;
    const rose = stepped ? ground - player.y : 0;
    /** How fast the snow is carrying it up or down. */
    const carried = rose / Math.max(delta, 0.001);
    player.y = ground;
    if (!stepped && player.air <= 0) player.lift = 0;
    if (player.air > 0) {
      // Off the snow it goes its own way, while the snow below rises and falls.
      player.lift -= GRAVITY * delta;
      player.air += player.lift * delta - rose;
      highest.current = Math.max(highest.current, player.air);
      // A turn held in the air spins it round, after a jump or off anything big.
      if (player.riding && !frozen && (leapt.current || highest.current > 0.8)) {
        player.spin += ((keys.left ? 1 : 0) - (keys.right ? 1 : 0)) * SPIN_RATE * delta;
      }
      if (player.air <= 0) {
        // Down again. How hard depends on how fast the snow came up to meet it.
        const hard = Math.min(1, Math.max(0, carried - player.lift) / 12);
        player.air = 0;
        player.lift = carried;
        // It straightens out to the nearest way of facing forward. Only turns that were all
        // but finished count as landed.
        const over = player.spin - Math.round(player.spin / (Math.PI * 2)) * Math.PI * 2;
        const turns = Math.floor(Math.abs(player.spin) / (Math.PI * 2) + 0.15);
        player.spin = over;
        if (player.riding && highest.current > 0.3) {
          boardFx.burst += 6 + Math.round(hard * 12);
          sfx.land(0.2 + hard * 0.45);
          if (turns > 0) {
            sfx.trick(turns);
            setTrick({ turns, id: performance.now() });
            window.clearTimeout(trickOver.current);
            trickOver.current = window.setTimeout(() => setTrick(null), 1500);
          }
          // Coming down sideways, it all but loses the board.
          if (Math.abs(over) > 1.1) {
            player.stumble = Math.max(player.stumble, 0.45);
            player.speed *= 0.8;
          }
        }
        leapt.current = false;
        highest.current = 0;
      }
    } else {
      // Where the snow drops away faster than a yeti falls, it leaves the snow behind. A board
      // does that over any sharp rise; on foot it takes a ledge.
      const own = player.lift - GRAVITY * delta;
      if (stepped && own > carried + (player.riding ? 0.6 : 6)) {
        player.air = (own - carried) * delta;
        player.lift = own;
        highest.current = player.air;
      } else {
        player.lift = carried;
      }
      // Back on the snow, it straightens out of whatever was left of a spin.
      if (player.spin !== 0) {
        player.spin *= Math.exp(-delta * 10);
        if (Math.abs(player.spin) < 0.01) player.spin = 0;
      }
    }

    const pose = stance.current;
    pose.tucked = player.tucked || (player.air > 0.3 && player.spin !== 0);
    pose.air = player.air;
    pose.carve = player.carve;
    pose.braking = braking;
    pose.stumble = player.stumble;
    pose.time += delta;
    if (board.current) board.current.visible = player.riding;
    if (feet.current) feet.current.position.y = player.riding ? DECK_HEIGHT : 0;
    // A board lies along the snow under it; off the snow its nose comes up. On its feet a
    // yeti stands straight, whatever the slope.
    const flying = player.air >= SKIM;
    // Swimming, it lies forward in the water and strikes out; still, it treads water upright.
    const prone = swimming && player.moving;
    lie.current.raise += ((prone ? 0.8 : 0) - lie.current.raise) * (1 - Math.exp(-delta * 6));
    const tip = swimming ? (prone ? 1.2 : 0.12) : !player.riding ? 0 : flying ? -Math.min(0.32, player.air * 0.2) : -Math.atan(player.grade);
    const roll = !player.riding ? 0 : (flying ? 0 : Math.atan(player.bank)) - player.carve * 0.3;
    const settle = 1 - Math.exp(-delta * 12);
    lie.current.tip += (tip - lie.current.tip) * settle;
    lie.current.roll += (roll - lie.current.roll) * settle;
    if (group.current) {
      group.current.position.set(player.x, player.y + player.air + lie.current.raise, player.z);
      // Round to where it is heading, then tipped and rolled as the board lies.
      group.current.rotation.order = "YXZ";
      group.current.rotation.set(lie.current.tip, player.heading + player.spin, lie.current.roll);
    }

    let closest: SpotId | null = null;
    let best = here.reach;
    for (const stop of here.stops) {
      const distance = Math.hypot(stop.x - player.x, stop.z - player.z);
      if (distance < best) {
        best = distance;
        closest = stop.id;
      }
    }
    if (closest !== near.current) {
      near.current = closest;
      latest.current.onNear?.(closest);
    }
    if (player.goal && closest === player.goal && best < 1.4) {
      const arrived = player.goal as SpotId;
      player.goal = null;
      player.target = null;
      latest.current.onEnter?.(arrived);
    }
  });

  return (
    <group ref={group} position={[player.x, player.y, player.z]}>
      <group ref={board} visible={false}>
        {me.wear.board > 0 && <BoardModel kind={me.wear.board} ridden />}
      </group>
      <group ref={feet}>
        <Yeti3D
          look={me.look}
          hat={me.hat}
          hot={me.hot}
          speed={() => player.speed}
          rest={() => player.rest}
          phone={() => latest.current.phoneOut}
          carry={() => player.carrying}
          eat={() => performance.now() < player.eatUntil}
          ride={() => (player.riding ? stance.current : null)}
          wear={worn}
        />
      </group>
      <NameTag name={me.name} height={3.75} mine dot={ORIGIN_COLOUR[me.origin]} />
      {saying && <SpeechBubble text={saying} height={4.5} />}
      {trick && <TrickPop key={trick.id} turns={trick.turns} height={saying ? 5.6 : 4.7} />}
    </group>
  );
}

/** Above this window width the design card sits beside the yeti instead of below it. */
const PREVIEW_WIDE = 980;
/**
 * Which way the camera looks at the yeti being designed. These angles were picked so that no
 * lamp post stands directly behind the yeti's head, where its light looks like a bobble.
 */
const previewYaw = (wide: boolean) => (wide ? 0.35 : 0.52);

/** How far the yeti turns for each pixel it is dragged, and the fastest it will coast. */
const TURN_PER_PIXEL = 0.012;
const MAX_SPIN = 6;

/**
 * The yeti being designed. It sways from side to side to show itself off until the player
 * drags it; from then on it turns with the drag, coasts to a stop, and stays put.
 */
function PreviewYeti({ look }: { look: Look }) {
  const group = useRef<THREE.Group>(null);
  useFrame(({ clock, size }, rawDelta) => {
    if (!group.current) return;
    const delta = Math.min(rawDelta, 0.05);
    if (!turntable.touched) {
      turntable.angle = Math.sin(clock.elapsedTime * 0.5) * 0.7;
    } else if (turntable.held) {
      // Holding still should stop it dead, not leave it spinning on release.
      turntable.spin *= Math.exp(-delta * 14);
    } else {
      turntable.angle += turntable.spin * delta;
      turntable.spin *= Math.exp(-delta * 6);
    }
    group.current.rotation.y = previewYaw(size.width >= PREVIEW_WIDE) + turntable.angle;
  });
  return (
    <group ref={group} position={[SPAWN.x, 0, SPAWN.z]}>
      <Yeti3D look={look} speed={() => 0} />
    </group>
  );
}

/** Spots in the middle of town where residents like to stand: outside each doorway and around the square. */
const HANGOUTS = [
  ...DOORS.map((door) => ({ x: door.x, z: door.z })),
  { x: -5, z: 6 },
  { x: 5, z: 7 },
  { x: -7, z: -2 },
  { x: 3, z: 12 },
];

/**
 * Another player's yeti. Its looks come from the chain. While its player is in the game it
 * goes where its player takes it; the rest of the time it gets on with a life of its own,
 * about the town and out in the hills (see errands.ts), which is local to this browser.
 */
/** How fast a resident with a board rides it on a long trip, and how long a trip is worth getting it out for. */
const RESIDENT_RIDE = 11;
const WORTH_RIDING = 38;
/** How close to a point on its way a resident comes before making for the next. */
const PASSING = 1.6;

function Resident({
  yeti,
  index,
  plot,
  zone,
  land,
  named,
  listening,
  saying,
  onPick,
}: {
  yeti: Yeti & { kit?: Worn };
  index: number;
  /** The plot its own den stands on, if it has one in this town. */
  plot?: Plot;
  zone: Zone;
  /** The land it stands on, in town and out in the hills. */
  land: Land;
  /** Whether to show its name. Names are left off the map, where they would bury the town. */
  named: boolean;
  /** True while the player is talking to it: it stops and turns to face them. */
  listening: boolean;
  /** What it has just said to the player, while they are talking. */
  saying?: string | null;
  onPick?: (yeti: Yeti) => void;
}) {
  const group = useRef<THREE.Group>(null);
  /** The board under its feet while its player is riding, and the yeti that stands on it. */
  const board = useRef<THREE.Group>(null);
  const feet = useRef<THREE.Group>(null);
  const boarding = useRef(false);
  const stance = useRef(newStance());
  const latest = useRef({ zone, listening, plot, land });
  latest.current = { zone, listening, plot, land };
  /** What it needs to know about the town to choose where to go next. */
  const whereabouts = (): Whereabouts => {
    const now = latest.current;
    return {
      hangouts: HANGOUTS,
      home: now.plot,
      doors: now.zone.stops.filter((stop) => isHouseSpot(stop.id) && stop.id !== houseSpot(yeti.id)),
      seats: outdoorSeats(now.land.rings).filter((seat) => !seatTaken(seat.id, yeti.id) && player.rest?.id !== seat.id),
      land: now.land,
    };
  };
  /** What it is saying to another yeti in passing. Kept in step with chatter.ts by the frame loop. */
  const [remark, setRemark] = useState<string | null>(null);
  const shown = useRef<string | null>(null);
  /** Whether its player is in the game right now, for the mark on its name. */
  const [played, setPlayed] = useState(false);
  const playing = useRef(false);
  /** Whether it is near enough to the player for its name to be worth showing. */
  const [close, setClose] = useState(true);
  const isClose = useRef(true);
  useEffect(
    () => () => {
      forgetYeti(yeti.id);
      freeSeats(yeti.id);
    },
    [yeti.id],
  );
  const walk = useRef(
    (() => {
      // Everyone starts in the middle of something, somewhere of their own, and it is the
      // same somewhere on every visit.
      let turn = index * 13 + 5;
      const first = nextErrand(SPAWN, whereabouts(), () => seeded(turn++));
      if (first.seat) claimSeat(first.seat.id, yeti.id);
      const start = first.path[first.path.length - 1];
      const [x, z] = resolve(start.x, start.z, zone);
      return {
        x,
        z,
        tx: x,
        tz: z,
        wait: 2 + seeded(index + 47) * 14,
        pace: 0,
        stuck: 0,
        heading: first.face ? Math.atan2(first.face.x - x, first.face.z - z) : seeded(index) * 6,
        /** How long it has been standing here, and whether it has tried to chat to anyone. */
        stood: 0,
        chatted: false,
        /** What it is doing, the points still to pass on the way, and whether it is going by board. */
        errand: { ...first, path: [] } as Errand,
        ahead: [] as { x: number; z: number }[],
        byBoard: false,
        hurried: false,
        /** Whether it has arrived and settled to what it came to do, and whether it is getting up to go. */
        settled: true,
        leaving: false,
        /** The nearest it has come to where it is going, and how long since it last came any nearer. */
        nearest: Infinity,
        since: 0,
        /** How far on to its bench it has moved from where it stood in front of it, from 0 to 1. */
        perched: 0,
      };
    })(),
  );
  const sitting = useRef(walk.current.errand.doing === "sit");
  const onPhone = useRef(walk.current.errand.doing === "phone");
  const onSeat = useRef({ kind: "perch" as const, height: walk.current.errand.seat?.height ?? SNOW_SEAT });

  useFrame(({ clock }, rawDelta) => {
    const delta = Math.min(rawDelta, 0.05);
    const state = walk.current;
    const { zone: here, listening: stopped } = latest.current;
    const now = clock.elapsedTime;
    // A yeti whose player is in the game right now goes where its player takes it, and is
    // out of sight while its player is indoors or away at a race.
    const peer = live.peers.get(yeti.id);
    const led = peer !== undefined && (peer.scene === 0 || peer.scene === ON_A_BOARD);
    if (led) {
      state.tx = peer.x;
      state.tz = peer.z;
      // Whatever it was about on its own is dropped.
      if (state.errand.seat) {
        freeSeats(yeti.id);
        state.errand = { what: "road", path: [], stay: 0, doing: "stand" };
      }
      state.ahead.length = 0;
      state.byBoard = false;
      state.settled = false;
    }
    // On its own, it makes for each point on its way in turn.
    if (!led && state.ahead.length > 0 && Math.hypot(state.tx - state.x, state.tz - state.z) < PASSING) {
      [state.tx, state.tz] = resolve(state.ahead[0].x, state.ahead[0].z, here);
      state.ahead.shift();
    }
    const riding = led ? peer.scene === ON_A_BOARD : state.byBoard;
    if ((peer !== undefined) !== playing.current) {
      playing.current = peer !== undefined;
      setPlayed(playing.current);
    }
    if (group.current) group.current.visible = peer === undefined || led;
    // From across the hills a name is only a speck of clutter.
    const within = Math.hypot(state.x - player.x, state.z - player.z) < (isClose.current ? 95 : 85);
    if (within !== isClose.current) {
      isClose.current = within;
      setClose(within);
    }
    const left = Math.hypot(state.tx - state.x, state.tz - state.z);
    placeYeti(yeti.id, state.x, state.z, left < 0.4 && !stopped && !led);
    const chat = stopped || led ? null : remarkOf(yeti.id, now);
    // What its player has typed is said before any small talk of its own.
    const typed = live.said.get(yeti.id);
    const said =
      typed && performance.now() - typed.heard < 6000 ? typed.text : chat && now >= chat.from ? chat.text : null;
    if (said !== shown.current) {
      shown.current = said;
      setRemark(said);
    }
    let moved = 0;
    /** How hard it is turning, for the lean of a rider. */
    let carve = 0;
    if (stopped) {
      const turn = Math.atan2(player.x - state.x, player.z - state.z) - state.heading;
      state.heading += Math.atan2(Math.sin(turn), Math.cos(turn)) * Math.min(1, delta * 8);
    } else if (left < 0.4 && led) {
      // Where its player has stopped, it faces the way its player is facing.
      const turn = peer.heading - state.heading;
      state.heading += Math.atan2(Math.sin(turn), Math.cos(turn)) * Math.min(1, delta * 8);
    } else if (left < 0.4 && chat) {
      // Passing the time of day: it stays where it is, facing whoever it is talking to.
      state.wait = Math.max(state.wait, chat.until - now + 0.4);
      const turn = Math.atan2(chat.toward.x - state.x, chat.toward.z - state.z) - state.heading;
      state.heading += Math.atan2(Math.sin(turn), Math.cos(turn)) * Math.min(1, delta * 6);
    } else if (left < 0.4) {
      state.wait -= delta;
      state.stood += delta;
      state.byBoard = false;
      if (!state.leaving) state.settled = true;
      // It turns to what it came to look at.
      const sight = state.errand.face;
      if (sight) {
        const turn = Math.atan2(sight.x - state.x, sight.z - state.z) - state.heading;
        state.heading += Math.atan2(Math.sin(turn), Math.cos(turn)) * Math.min(1, delta * 5);
      }
      // A moment after it stops, it may have a word with whoever is standing nearest.
      if (!state.chatted && state.stood > 0.9) {
        state.chatted = true;
        if (Math.random() < 0.7) strikeUp(yeti.id, now);
      }
      if (state.wait <= 0 && state.settled && state.errand.doing === "sit") {
        // Up off the snow first, and then away.
        state.settled = false;
        state.leaving = true;
        state.wait = 0.9;
      } else if (state.wait <= 0) {
        // Something new to do. Where it stops is moved clear of the walls, so it can always be reached.
        freeSeats(yeti.id);
        const errand = nextErrand(state, whereabouts());
        if (errand.seat) claimSeat(errand.seat.id, yeti.id);
        const way = errand.path.map((point) => ({ x: point.x, z: point.z }));
        const last = way[way.length - 1];
        [last.x, last.z] = resolve(last.x, last.z, here);
        const length = pathLength(state, way);
        state.errand = errand;
        state.byBoard = Boolean(yeti.kit?.board) && length > WORTH_RIDING && errand.what !== "summit";
        state.hurried = length > 30;
        [state.tx, state.tz] = [way[0].x, way[0].z];
        state.ahead = way.slice(1);
        state.wait = errand.stay;
        state.stood = 0;
        state.chatted = false;
        state.settled = false;
        state.leaving = false;
      }
    } else {
      const [dx, dz] = steer(state.x, state.z, state.tx, state.tz, here, riding ? 22 : LOOK_AHEAD);
      // Led by its player it keeps up, running when it has fallen behind. On a board it goes
      // as fast as it takes to stay with where its player last said it was.
      const speed = !led
        ? riding
          ? RESIDENT_RIDE
          : state.hurried
            ? WALK_SPEED
            : STROLL_SPEED
        : riding
          ? Math.min(30, Math.max(5, left * 2.6))
          : left > 4
            ? RUN_SPEED
            : WALK_SPEED;
      const step = Math.min(speed * delta, left);
      // Its player may take it anywhere. On its own it keeps to ground it can climb.
      const [x, z] = led
        ? resolve(state.x + dx * step, state.z + dz * step, here)
        : advance(state.x, state.z, state.x + dx * step, state.z + dz * step, here);
      moved = Math.hypot(x - state.x, z - state.z);
      state.x = x;
      state.z = z;
      const turn = Math.atan2(dx, dz) - state.heading;
      const round = Math.atan2(Math.sin(turn), Math.cos(turn));
      state.heading += round * Math.min(1, delta * 8);
      carve = THREE.MathUtils.clamp(round * 1.6, -1, 1);
      // Blocked all the same: stop here, and think of somewhere else to go.
      state.stuck = moved < step * 0.3 ? state.stuck + delta : 0;
      // Or sliding to and fro between two things without getting any nearer.
      if (left < state.nearest - 0.5 || left > state.nearest + 3) {
        state.nearest = left;
        state.since = 0;
      } else state.since += delta;
      if (!led && state.since > 2.5) state.stuck = 1;
      if (state.stuck > 0.6) {
        state.since = 0;
        state.nearest = Infinity;
        state.tx = state.x;
        state.tz = state.z;
        state.ahead.length = 0;
        freeSeats(yeti.id);
        state.errand = { what: "road", path: [], stay: 0, doing: "stand" };
        state.stuck = 0;
        state.wait = 1 + Math.random() * 2;
      }
    }
    // Sat down or on its phone only once it is there, and not while its player or a chat has it.
    const idle = state.settled && !led && !stopped;
    // The player may have taken the place on the bench while it was on its way there.
    if (state.errand.seat && player.rest?.id === state.errand.seat.id) {
      freeSeats(yeti.id);
      state.errand = { ...state.errand, seat: undefined, doing: "stand", stay: 0 };
      state.wait = Math.min(state.wait, 1.5);
    }
    const bench = state.errand.seat;
    sitting.current = idle && state.errand.doing === "sit";
    onSeat.current.height = bench ? bench.height : SNOW_SEAT;
    // On to the bench from in front of it as it sits, and off again as it gets up.
    state.perched += ((sitting.current && bench ? 1 : 0) - state.perched) * Math.min(1, delta * 5);
    if (bench && state.settled) {
      const turn = bench.heading - state.heading;
      state.heading += Math.atan2(Math.sin(turn), Math.cos(turn)) * Math.min(1, delta * 6);
    }
    onPhone.current = idle && !chat && state.errand.doing === "phone";
    if (import.meta.env.DEV)
      about.set(
        yeti.id,
        `${led ? "led" : state.errand.what} ${state.errand.doing}${state.errand.seat ? " seat" : ""} left=${left.toFixed(1)} wait=${state.wait.toFixed(0)} ahead=${state.ahead.length}${state.settled ? " settled" : ""}${state.leaving ? " leaving" : ""}${stopped ? " listening" : ""}${chat ? " chat" : ""}`,
      );
    // Its legs go as fast as it is really moving, so it never treads on the spot.
    state.pace += ((delta > 0 ? moved / delta : 0) - state.pace) * Math.min(1, delta * 10);
    boarding.current = riding;
    stance.current.carve += ((riding ? carve : 0) - stance.current.carve) * Math.min(1, delta * 6);
    stance.current.time += delta;
    if (board.current) board.current.visible = riding;
    if (feet.current) feet.current.position.y = riding ? DECK_HEIGHT : 0;
    if (group.current) {
      const onto = bench ? state.perched : 0;
      const px = bench ? state.x + (bench.x - state.x) * onto : state.x;
      const pz = bench ? state.z + (bench.z - state.z) * onto : state.z;
      group.current.position.set(px, land.height(px, pz), pz);
      group.current.rotation.order = "YXZ";
      group.current.rotation.set(0, state.heading, riding ? -stance.current.carve * 0.3 : 0);
    }
  });

  const pick = (event: ThreeEvent<MouseEvent>) => {
    if (event.delta > DRAG_THRESHOLD) return;
    event.stopPropagation();
    onPick?.(yeti);
  };
  return (
    <group
      ref={group}
      onClick={onPick ? pick : undefined}
      onPointerOver={onPick ? pointer("pointer") : undefined}
      onPointerOut={onPick ? pointer("auto") : undefined}
    >
      <group ref={board} visible={false}>
        <BoardModel kind={yeti.kit?.board || 7} ridden />
      </group>
      <group ref={feet}>
        <Yeti3D
          look={yeti.look}
          hat={yeti.hat}
          detail="lite"
          speed={() => walk.current.pace}
          ride={() => (boarding.current ? stance.current : null)}
          rest={() => (sitting.current ? onSeat.current : null)}
          phone={() => onPhone.current}
          wear={yeti.kit}
        />
      </group>
      {/* a yeti on the move is a small thing to hit, so the space round it takes clicks too */}
      {onPick && (
        <mesh position={[0, 1.7, 0]}>
          <cylinderGeometry args={[1.05, 1.05, 3.6, 8]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
      )}
      {named && close && (
        <NameTag
          name={yetiName(yeti.nameAdj, yeti.nameNoun)}
          height={3.7}
          dot={ORIGIN_COLOUR[yeti.origin]}
          playing={played}
          onPick={onPick ? () => onPick(yeti) : undefined}
        />
      )}
      {/* what it says to the player comes a beat after the player has spoken */}
      {named && saying ? (
        <SpeechBubble text={saying} height={4.45} late />
      ) : (
        named && remark && <SpeechBubble text={remark} height={4.45} />
      )}
    </group>
  );
}

// ---------- camera ----------

function CameraRig({
  mode,
  scene,
  mapView,
  land,
  turning,
  overlook,
}: {
  mode: WorldProps["mode"];
  scene: "town" | "home";
  mapView: boolean;
  overlook: WorldProps["overlook"];
  /** True while the player is dragging the camera round by hand. */
  turning: { current: boolean };
  /** The land out of doors: the camera stays above its snow, and the map shows its settled part. */
  land: Land;
}) {
  const focus = useRef(new THREE.Vector3(player.x, 3, player.z));
  const wanted = useMemo(() => new THREE.Vector3(), []);
  const aim = useMemo(() => new THREE.Vector3(), []);
  const lastView = useRef("");

  useFrame((state, rawDelta) => {
    const { camera, clock } = state;
    if (mode === "backdrop") {
      const angle = clock.elapsedTime * 0.05;
      camera.position.set(Math.sin(angle) * 50, 13, Math.cos(angle) * 50 + 2);
      camera.lookAt(0, 5, 0);
      return;
    }
    if (mode === "preview") {
      // Stand in front of the yeti. On a wide screen the design card covers the right of the
      // screen, so aim to one side and the yeti sits in the open half. On a narrow one the
      // card covers the bottom, so stand further back and aim low: the yeti sits at the top.
      const wide = state.size.width >= PREVIEW_WIDE;
      const yaw = previewYaw(wide);
      // The wheel brings the camera in. As it closes it rises from the body to the face.
      const zoom = turntable.zoom;
      const closeness = THREE.MathUtils.clamp((1 - zoom) / 0.58, 0, 1);
      const back = (wide ? 6.6 : 13.2) * zoom;
      const side = wide ? back * 0.31 : 0;
      const aimY = (wide ? 1.75 : -1.6 * zoom) + closeness * 0.95;
      const aimX = SPAWN.x + side * Math.cos(yaw);
      const aimZ = SPAWN.z - side * Math.sin(yaw);
      wanted.set(aimX + back * Math.sin(yaw), aimY + (wide ? 0.9 : 3.8) * zoom, aimZ + back * Math.cos(yaw));
      aim.set(aimX, aimY, aimZ);
      // Glide, so a turn of the wheel does not jolt the picture.
      const ease = lastView.current === "preview" ? 1 - Math.exp(-Math.min(rawDelta, 0.05) * 8) : 1;
      lastView.current = "preview";
      camera.position.lerp(wanted, ease);
      focus.current.lerp(aim, ease);
      camera.lookAt(focus.current);
      return;
    }

    // A yeti that has been sent somewhere is not being steered, so the camera swings round
    // behind it to show where it is going. With the keys the player steers and the camera stays.
    if (player.target && player.moving && !turning.current) {
      const behind = player.heading + Math.PI - player.yaw;
      player.yaw += Math.atan2(Math.sin(behind), Math.cos(behind)) * Math.min(1, rawDelta * 1.6);
    } else if (player.riding && player.speed > 1.5 && !turning.current) {
      // A board is steered like a sledge, so the camera rides behind it, closer the faster it goes.
      const behind = player.heading + Math.PI - player.yaw;
      player.yaw += Math.atan2(Math.sin(behind), Math.cos(behind)) * Math.min(1, rawDelta * (0.9 + player.speed * 0.14));
    }
    // Speed widens the view, which is most of what makes it feel fast.
    const rush = player.riding && scene === "town" ? Math.min(1, player.speed / 28) : 0;
    const lens = camera as THREE.PerspectiveCamera;
    const wide = 46 + 13 * rush;
    if (Math.abs(lens.fov - wide) > 0.02) {
      lens.fov += (wide - lens.fov) * Math.min(1, rawDelta * 4);
      lens.updateProjectionMatrix();
    }

    const overhead = mapView && scene === "town";
    if (overhead) {
      // Look almost straight down from far enough away to fit the whole settled land, and
      // further still in a tall, narrow window, or when the yeti is out in the hills.
      const span = Math.max(land.flat - 6, outFromCentre(player.x, player.z) + 16);
      const away = 2.6 * span * Math.max(1, 1.05 / state.viewport.aspect);
      wanted.set(TOWN_CENTER.x, away * 0.94, TOWN_CENTER.z + away * 0.342);
      aim.set(TOWN_CENTER.x, 0, TOWN_CENTER.z);
    } else if (overlook) {
      // Building: circle what is being built, wherever the yeti happens to stand.
      const distance = overlook.distance * player.zoom;
      const level = Math.cos(player.pitch) * distance;
      // The phone covers the right of the screen while building, so look a little to the
      // right of what is being built: that brings it to the middle of what is left.
      const aside = state.size.width > 900 ? distance * 0.2 : 0;
      const middleX = overlook.x + Math.cos(player.yaw) * aside;
      const middleZ = overlook.z - Math.sin(player.yaw) * aside;
      wanted.set(
        middleX + Math.sin(player.yaw) * level,
        overlook.height + Math.sin(player.pitch) * distance,
        middleZ + Math.cos(player.yaw) * level,
      );
      if (scene === "town") wanted.y = Math.max(wanted.y, land.height(wanted.x, wanted.z) + 1.6);
      aim.set(middleX, overlook.height, middleZ);
    } else {
      const distance = (scene === "home" ? 12.5 : 16.8) * player.zoom;
      const level = Math.cos(player.pitch) * distance;
      const height = scene === "home" ? 2.2 : 3;
      // A knock on the board shakes the picture for a moment.
      const jolt = player.stumble > 0 ? Math.sin(clock.elapsedTime * 60) * player.stumble * 0.35 : 0;
      // It looks at the yeti wherever the yeti is: up a hill, or off the snow in a jump.
      const eye = player.y + height + player.air * 0.5;
      wanted.set(
        player.x + Math.sin(player.yaw) * level + jolt,
        eye + Math.sin(player.pitch) * distance + Math.abs(jolt) * 0.5,
        player.z + Math.cos(player.yaw) * level,
      );
      if (scene === "town") {
        // Out in the hills the snow rises: keep above it, and above any rise that stands
        // between the camera and the yeti.
        wanted.y = Math.max(wanted.y, land.height(wanted.x, wanted.z) + 1.6);
        const between = land.height((wanted.x + player.x) / 2, (wanted.z + player.z) / 2) + 1.2;
        wanted.y = Math.max(wanted.y, 2 * between - eye);
      }
      aim.set(player.x, eye, player.z);
    }

    // Fog gives the town its depth, but from high above it would hide the whole map.
    const fog = state.scene.fog as THREE.Fog | null;
    if (fog) {
      fog.near += ((overhead ? 500 : 70) - fog.near) * 0.1;
      fog.far += ((overhead ? 1700 : 340) - fog.far) * 0.1;
    }

    // Jump straight to the new view when the scene changes; glide the rest of the time.
    const ease = scene === lastView.current ? 1 - Math.exp(-Math.min(rawDelta, 0.05) * 6) : 1;
    lastView.current = scene;
    camera.position.lerp(wanted, ease);
    focus.current.lerp(aim, ease);
    camera.lookAt(focus.current);
  });
  return null;
}

// ---------- light ----------

/** Which way the light of the sky comes from, and the two directions square to it. */
const SUNWARD = new THREE.Vector3(-60, 85, 52).normalize();
const SUN_RIGHT = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), SUNWARD).normalize();
const SUN_UP = new THREE.Vector3().crossVectors(SUNWARD, SUN_RIGHT);
/** How far off the light stands from what it lights, and how far round the yeti its shadows reach. */
const SUN_OFF = 190;
const SHADOW_REACH = 100;
const SHADOW_MAP = 2048;

/**
 * The light of the sky, which is what casts the shadows. In a den it is fitted to the room.
 * Out of doors it goes with the yeti, so that there are shadows wherever it wanders and not
 * only in town; `follow` is off for the map, which shows the whole town at once.
 */
function Sun({ indoors, follow, lit }: { indoors: boolean; follow: boolean; lit: number }) {
  const light = useRef<THREE.DirectionalLight>(null);
  const latest = useRef({ follow, lit });
  latest.current = { follow, lit };
  useFrame(() => {
    const sun = light.current;
    if (!sun || indoors) return;
    const following = latest.current.follow;
    const span = following ? SHADOW_REACH : latest.current.lit;
    const view = sun.shadow.camera;
    if (view.right !== span) {
      view.left = -span;
      view.right = span;
      view.top = span;
      view.bottom = -span;
      view.updateProjectionMatrix();
    }
    const x = following ? player.x : 0;
    const y = following ? player.y : 0;
    const z = following ? player.z : 0;
    // It moves a whole dot of the shadow at a time. Slid smoothly, every shadow's edge would
    // crawl as the yeti walked.
    const dot = (span * 2) / SHADOW_MAP;
    const across = Math.round((x * SUN_RIGHT.x + y * SUN_RIGHT.y + z * SUN_RIGHT.z) / dot) * dot;
    const up = Math.round((x * SUN_UP.x + y * SUN_UP.y + z * SUN_UP.z) / dot) * dot;
    const deep = x * SUNWARD.x + y * SUNWARD.y + z * SUNWARD.z;
    sun.target.position
      .copy(SUN_RIGHT)
      .multiplyScalar(across)
      .addScaledVector(SUN_UP, up)
      .addScaledVector(SUNWARD, deep);
    sun.target.updateMatrixWorld();
    sun.position.copy(sun.target.position).addScaledVector(SUNWARD, SUN_OFF);
  });
  return (
    <directionalLight
      ref={light}
      // The shadows are fitted to what is on show when the light is made, so a den gets
      // a light of its own, with shadows as fine as the room is small.
      key={indoors ? "den" : "land"}
      position={[-60, 85, 52]}
      intensity={indoors ? 0.95 : 1.5}
      color="#cfe0ff"
      castShadow
      shadow-mapSize={[SHADOW_MAP, SHADOW_MAP]}
      shadow-camera-left={-lit}
      shadow-camera-right={lit}
      shadow-camera-top={lit}
      shadow-camera-bottom={-lit}
      shadow-camera-near={1}
      shadow-camera-far={indoors ? 320 : 460}
      shadow-bias={indoors ? -0.0006 : -0.00042}
    />
  );
}

// ---------- scene ----------

export const World = memo(function World({
  mode,
  scene = "town",
  race,
  bout,
  me,
  home,
  furniture = NO_FURNITURE,
  shop,
  haul,
  build,
  overlook = null,
  preview,
  houses = NO_HOUSES,
  residents = [],
  wellProgress = 0,
  wellsBuilt = 0,
  paused = false,
  mapView = false,
  talkingTo = null,
  speech = null,
  onStand,
  phoneOut = false,
  onRide,
  found = NOTHING_FOUND,
  onFind,
  onNear,
  onEnter,
  onPickResident,
  onPickPlace,
}: WorldProps) {
  const playing = mode === "play";
  const previewing = mode === "preview";
  const active = playing && !paused;
  const inTown = scene === "town";
  const onSlope = scene === "slope";
  const inRing = scene === "arena";
  /** Away at a race or a bout, where the town's yeti and camera have no part. */
  const away = onSlope || inRing;
  const indoors = scene === "home";
  // While building, the yeti stays put: the mouse is for placing things and turning the camera.
  const walking = active && !away && build === undefined && overlook === null;
  // The same keys steer the board on the slope.
  useMovementKeys(walking || (playing && away));
  useEffect(() => () => void (document.body.style.cursor = "auto"), []);

  // The town reaches as far as its furthest den, and the few empty plots waiting past it.
  const rings = ringsFor(houses.reduce((most, house) => Math.max(most, house.number + 1), 0) + VACANT_SHOWN);
  /** The lie of the land for a town of this size: its hills, its trees, and what there is to find. */
  const land = landFor(rings);
  const flat = land.flat;
  /** How far from the middle the moon's shadows have to reach, when the whole town is on show. */
  const lit = indoors ? 20 : flat + 12;
  const tier = home?.den ?? me?.den ?? 1;
  const town = useMemo(() => townZone(houses, land), [houses, land]);
  /** The plot each yeti's own den stands on, for the ones seen about town to go home to. */
  const plotOf = useMemo(
    () => new Map(houses.flatMap((house) => (PLOTS[house.number] ? [[house.id, PLOTS[house.number]] as const] : []))),
    [houses],
  );
  /**
   * True once the yeti is well out of town. From out there the names of the town's places
   * would all sit on top of one another, so they are put away until it comes back.
   */
  const [afield, setAfield] = useState(false);
  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => setAfield(outFromCentre(player.x, player.z) > flat + 45), 500);
    return () => window.clearInterval(timer);
  }, [playing, flat]);
  // The room is worked out apart from the town, which is brought up to date every few seconds:
  // a yeti sat indoors must not be got up because of something that changed outside.
  const room = useMemo(() => homeZone(tier, furniture), [tier, furniture]);
  const zone = inTown ? town : shop ? SHOP_ZONE : room;
  const drag = useRef<{ x: number; y: number; id: number; turning: boolean; time: number } | null>(null);
  const turning = useRef(false);

  const walkTo = (x: number, z: number) => {
    const [tx, tz] = resolve(x, z, { ...zone, solids: [] });
    player.target = { x: tx, z: tz };
    player.goal = null;
    player.hurry = Math.hypot(tx - player.x, tz - player.z) > HURRY_BEYOND;
  };
  const walkToStop = (id: SpotId) => {
    // Whatever the yeti is sitting on is used again from where it is, which gets it up.
    if (player.rest?.id === id) {
      onEnter?.(id);
      return;
    }
    const stop = zone.stops.find((candidate) => candidate.id === id);
    if (!stop) return;
    player.target = { x: stop.x, z: stop.z };
    player.goal = id;
    player.hurry = Math.hypot(stop.x - player.x, stop.z - player.z) > HURRY_BEYOND;
  };
  const pick = (id: SpotId) => {
    walkToStop(id);
    onPickPlace?.(id);
  };

  return (
    <div
      className={previewing ? "world world-turn" : "world"}
      onWheel={(event) => {
        if (previewing) turntable.zoom = Math.min(1.2, Math.max(0.42, turntable.zoom + event.deltaY * 0.001));
        else if (active && !mapView) player.zoom = Math.min(1.9, Math.max(0.45, player.zoom + event.deltaY * 0.0012));
      }}
      onContextMenu={(event) => event.preventDefault()}
      onPointerDown={(event) => {
        if (previewing) {
          // On the design screen the whole picture is a handle for turning the yeti.
          drag.current = { x: event.clientX, y: event.clientY, id: event.pointerId, turning: true, time: event.timeStamp };
          turntable.touched = true;
          turntable.held = true;
          turntable.spin = 0;
          event.currentTarget.setPointerCapture(event.pointerId);
        } else if (active && !mapView) {
          drag.current = { x: event.clientX, y: event.clientY, id: event.pointerId, turning: false, time: event.timeStamp };
        }
      }}
      onPointerMove={(event) => {
        const held = drag.current;
        if (!held || held.id !== event.pointerId) return;
        const dx = event.clientX - held.x;
        const dy = event.clientY - held.y;
        if (previewing) {
          const turned = dx * TURN_PER_PIXEL;
          const seconds = Math.max(event.timeStamp - held.time, 4) / 1000;
          held.x = event.clientX;
          held.time = event.timeStamp;
          turntable.angle += turned;
          turntable.spin = THREE.MathUtils.clamp(turned / seconds, -MAX_SPIN, MAX_SPIN);
          return;
        }
        if (!held.turning) {
          if (Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
          held.turning = true;
          turning.current = true;
          // Keep receiving the drag when the pointer passes over the status panels.
          event.currentTarget.setPointerCapture(event.pointerId);
        }
        held.x = event.clientX;
        held.y = event.clientY;
        player.yaw -= dx * 0.006;
        player.pitch = Math.min(MAX_PITCH, Math.max(MIN_PITCH, player.pitch + dy * 0.004));
      }}
      onPointerUp={() => {
        drag.current = null;
        turning.current = false;
        turntable.held = false;
      }}
      onPointerCancel={() => {
        drag.current = null;
        turning.current = false;
        turntable.held = false;
      }}
      onPointerLeave={() => {
        if (!drag.current?.turning) drag.current = null;
      }}
    >
      <Canvas shadows dpr={[1, 1.6]} camera={{ fov: 46, near: 0.5, far: 1500, position: [0, 8.2, 24] }}>
        <color attach="background" args={["#070f22"]} />
        <fog attach="fog" args={["#1b3a72", 70, 340]} />
        {/* polar twilight: cool, dim light from the sky, so lamps and windows read as warm */}
        <hemisphereLight args={["#7f9fe6", "#b8c9ea", indoors ? 0.62 : 0.95]} />
        <Sun indoors={indoors} follow={playing && inTown && !mapView} lit={lit} />
        <Heavens />

        {inTown ? (
          <>
            <Aurora />
            <Mountains peaks={land.peaks} />
            <Terrain land={land} onWalk={walking ? walkTo : undefined} />
            <Roads rings={rings} />
            <Lake />
            <Forest land={land} />
            <Sea land={land} />
            <Wilds
              land={land}
              found={found}
              fromAfar={mapView}
              onFind={playing ? onFind : undefined}
              // A found sight's name is a way back to it: the yeti goes to the near edge of its ground.
              onPick={
                walking && !mapView
                  ? (sight) =>
                      walkTo(
                        sight.x + Math.sin(sight.turn) * (sight.pad - 1.5),
                        sight.z + Math.cos(sight.turn) * (sight.pad - 1.5),
                      )
                  : undefined
              }
            />
            <Lamps rings={rings} />
            <Benches rings={rings} onPick={walking && !mapView ? pick : undefined} />
            {!mapView && <TownKeepers onPick={walking ? pick : undefined} />}
            {haul && <HaulRun haul={haul.run} done={haul.done} carrying={haul.carrying} onReach={haul.onReach} />}
            <Snowfall follow={playing} />
            {playing && <BoardFx />}
            <Places
              wellProgress={wellProgress}
              wellsBuilt={wellsBuilt}
              named={mapView || !afield}
              onPick={walking ? pick : undefined}
            />
            <Houses
              houses={houses}
              myIce={me?.ice ?? 0}
              names={playing && !mapView && !afield}
              onPick={walking ? pick : undefined}
            />
            {residents.map((yeti, index) => (
              <Resident
                key={yeti.id}
                yeti={yeti}
                index={index}
                plot={plotOf.get(yeti.id)}
                zone={town}
                land={land}
                named={!mapView}
                listening={talkingTo === yeti.id}
                saying={talkingTo === yeti.id ? speech?.them : null}
                onPick={walking && !mapView ? onPickResident : undefined}
              />
            ))}
          </>
        ) : inRing ? (
          bout &&
          me && (
            <Arena
              // A fresh bout starts everything again.
              key={bout.run}
              setup={bout}
              me={me}
              backdrop={
                <>
                  <Aurora />
                  <Mountains flat={46} />
                </>
              }
            />
          )
        ) : onSlope ? (
          race &&
          me && (
            <SlopeRace
              // A fresh run starts everything again from the top.
              key={race.run}
              setup={race}
              me={me}
              backdrop={
                <>
                  <Aurora />
                  <Mountains />
                </>
              }
            />
          )
        ) : (
          <>
            {/* the floor of the den takes clicks to walk, like the snow outside */}
            <mesh
              position={[0, 0.01, 0]}
              rotation={[-Math.PI / 2, 0, 0]}
              onClick={
                walking
                  ? (event) => {
                      if (event.delta > DRAG_THRESHOLD) return;
                      event.stopPropagation();
                      walkTo(event.point.x, event.point.z);
                    }
                  : undefined
              }
            >
              <circleGeometry args={[zone.limit + 1, 24]} />
              <meshBasicMaterial transparent opacity={0} depthWrite={false} />
            </mesh>
            {shop ? (
              <ShopInterior board={me?.wear.board ?? 0} saying={shop.saying} onPick={walking ? walkToStop : undefined} />
            ) : (
              <HomeInterior
                tier={tier}
                ice={home?.ice ?? me?.ice ?? 0}
                board={me?.wear.board ?? 0}
                furniture={furniture}
                build={build}
                onPick={walking ? walkToStop : undefined}
              />
            )}
          </>
        )}

        {playing && me && !away && (
          <PlayerYeti
            me={me}
            zone={zone}
            paused={paused || !walking}
            saying={speech?.me ?? null}
            indoors={indoors}
            phoneOut={phoneOut}
            onNear={onNear}
            onEnter={onEnter}
            onStand={onStand}
            onRide={onRide}
          />
        )}
        {previewing && preview && <PreviewYeti look={preview} />}
        {/* on the slope and in the ring the game flies the camera itself */}
        {!away && (
          <CameraRig
            mode={mode}
            scene={scene === "home" ? "home" : "town"}
            mapView={mapView}
            land={land}
            turning={turning}
            overlook={overlook}
          />
        )}
      </Canvas>
    </div>
  );
});
