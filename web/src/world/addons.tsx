/**
 * What yetis have built outside their dens: snowmen, fences, chimneys, towers and the rest.
 *
 * Every add-on has a fixed place on the plot, so two never collide and none strays onto the
 * road or a neighbour's ground. Places are given in the plot's own terms: x runs along the
 * street, and z runs from the den toward the road.
 */
import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";
import { ADDONS, hasAddon } from "../game/furnishings";
import { DARK_WOOD, ICE, SNOW, STONE, WOOD } from "./buildings";
import { AtPlots, BRIGHT, LIT, PAINTED, TINTED, joined, merged, part, type Layer, type Vec3 } from "./instanced";
import { PLOTS, onPlot, type Plot } from "./layout";

/** A den as the add-ons need to know it. */
export type Built = {
  /** Its house number, which fixes the plot. */
  number: number;
  /** Den tier: Snowbank, Snow Hut, Ice Cave, Glacier Lodge. */
  den: number;
  /** The add-ons standing outside it, one bit each. */
  addons: number;
  /** The colour its flag flies. */
  tint: string;
};

const SNOWMAN = 0;
const MAILBOX = 1;
const WOODPILE = 2;
const LANTERNS = 3;
const FLAG = 4;
const CHIMNEY = 5;
const FENCE = 6;
const GARDEN = 7;
const LIGHTS = 8;
const FOUNTAIN = 9;
const SIDE_ROOM = 10;
const TOWER = 11;

const DARK = "#0c1a36";
const IRON = "#2a3b5c";
const PICKET = "#eef4fb";

/** Where things stand on the plot: [x, z]. */
const AT = {
  snowman: [-4.3, 2.3],
  mailbox: [-3.4, 4.45],
  woodpile: [4.45, -1.9],
  lantern: [1.6, 4.6],
  flag: [-4.7, 3.7],
  fountain: [-4.3, -4.4],
  sideRoom: [-3.3, -1.2],
  tower: [0, -6.3],
  lightPole: [4.3, 4.3],
} as const;
/** The fence runs along the front, either side of a gap for the gate. */
const FENCE_Z = 5.2;
const FENCE_FROM = 1.95;
const FENCE_TO = 4.75;
/** Young pines round the back: [x, z, size]. */
const PINES: Vec3[] = [
  [3.7, -5.3, 0.7],
  [4.7, -4.1, 0.55],
  [2.3, -6.2, 0.5],
];
/** Where the chimney sits on each tier's roof. A Snowbank has no roof to hold one. */
const CHIMNEY_AT: (Vec3 | null)[] = [null, [-1.3, 2.45, -0.9], [-1.6, 4.5, -0.8], [-1.7, 4, 0.3]];
const CHIMNEY_HEIGHT = 1.4;
const BULBS = ["#ff8a5b", "#ffd166", "#63dcc0", "#7fd8ff", "#ff8fb1"];

const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
const cyl = (top: number, bottom: number, height: number, sides: number) =>
  new THREE.CylinderGeometry(top, bottom, height, sides);
const cone = (radius: number, height: number, sides: number) => new THREE.ConeGeometry(radius, height, sides);
const ball = (radius: number) => new THREE.SphereGeometry(radius, 10, 8);

function snowman(): Layer[] {
  const [x, z] = AT.snowman;
  return [
    {
      shadow: true,
      material: PAINTED,
      shape: merged([
        part(ball(0.75), SNOW, [x, 0.7, z]),
        part(ball(0.55), SNOW, [x, 1.7, z]),
        part(ball(0.4), SNOW, [x, 2.45, z]),
        part(cone(0.08, 0.4, 5), "#ff8a5b", [x, 2.45, z + 0.5], [Math.PI / 2, 0, 0]),
        part(ball(0.05), "#0a1428", [x - 0.14, 2.56, z + 0.36]),
        part(ball(0.05), "#0a1428", [x + 0.14, 2.56, z + 0.36]),
        part(ball(0.05), "#0a1428", [x, 1.86, z + 0.52]),
        part(ball(0.05), "#0a1428", [x, 1.56, z + 0.53]),
        part(cyl(0.03, 0.03, 0.9, 4), DARK_WOOD, [x - 0.78, 1.9, z], [0, 0, 1.1]),
        part(cyl(0.03, 0.03, 0.9, 4), DARK_WOOD, [x + 0.78, 1.9, z], [0, 0, -1.1]),
        part(cyl(0.24, 0.3, 0.34, 8), "#3b4f7a", [x, 2.94, z]),
        part(cyl(0.4, 0.4, 0.05, 8), "#3b4f7a", [x, 2.78, z]),
      ]),
    },
  ];
}

function mailbox(): Layer[] {
  const [x, z] = AT.mailbox;
  return [
    {
      shadow: true,
      material: PAINTED,
      shape: merged([
        part(cyl(0.07, 0.07, 1.1, 5), DARK_WOOD, [x, 0.55, z]),
        part(box(0.46, 0.34, 0.7), "#e5484d", [x, 1.25, z]),
        part(cyl(0.23, 0.23, 0.7, 8), "#e5484d", [x, 1.42, z], [Math.PI / 2, 0, 0]),
        part(box(0.36, 0.05, 0.6), SNOW, [x, 1.67, z]),
        part(box(0.04, 0.36, 0.04), "#ffd166", [x + 0.26, 1.52, z + 0.2]),
        part(box(0.04, 0.14, 0.2), "#ffd166", [x + 0.26, 1.63, z + 0.1]),
      ]),
    },
  ];
}

function woodpile(): Layer[] {
  const [x, z] = AT.woodpile;
  const rows: [number, number[]][] = [
    [0.17, [-0.51, -0.17, 0.17, 0.51]],
    [0.46, [-0.34, 0, 0.34]],
    [0.75, [-0.17, 0.17]],
  ];
  const logs = rows.flatMap(([y, across]) =>
    across.flatMap((dx) => [
      part(cyl(0.17, 0.17, 1.2, 7), WOOD, [x + dx, y, z], [Math.PI / 2, 0, 0]),
      // the sawn end, facing the road
      part(cyl(0.12, 0.12, 0.02, 7), "#dcb88f", [x + dx, y, z + 0.61], [Math.PI / 2, 0, 0]),
    ]),
  );
  return [
    {
      shadow: true,
      material: PAINTED,
      shape: merged([
        ...logs,
        part(box(1.3, 0.08, 1.25), SNOW, [x, 0.97, z]),
        part(cyl(0.05, 0.05, 1.15, 5), DARK_WOOD, [x - 0.74, 0.57, z]),
        part(cyl(0.05, 0.05, 1.15, 5), DARK_WOOD, [x + 0.74, 0.57, z]),
      ]),
    },
  ];
}

function lanterns(): Layer[] {
  const [x, z] = AT.lantern;
  const posts = [-x, x].flatMap((side) => [
    part(cyl(0.06, 0.07, 1.25, 5), DARK_WOOD, [side, 0.62, z]),
    part(box(0.32, 0.05, 0.32), DARK_WOOD, [side, 1.27, z]),
    part(cone(0.25, 0.2, 4), DARK_WOOD, [side, 1.74, z], [0, Math.PI / 4, 0]),
  ]);
  const lamps = [-x, x].map((side) => box(0.24, 0.34, 0.24).translate(side, 1.47, z));
  return [
    { shape: merged(posts), material: PAINTED, shadow: true },
    { shape: joined(lamps), material: LIT },
  ];
}

function flag(): Layer[] {
  const [x, z] = AT.flag;
  return [
    {
      shadow: true,
      material: PAINTED,
      shape: merged([
        part(cyl(0.2, 0.26, 0.2, 6), STONE, [x, 0.1, z]),
        part(cyl(0.05, 0.06, 5.2, 6), "#dfe8f5", [x, 2.6, z]),
        part(ball(0.11), "#ffd166", [x, 5.26, z]),
      ]),
    },
    // The flag itself is plain white here; each den's copy is tinted with its yeti's colour.
    { shape: box(1.5, 0.85, 0.05).translate(x + 0.8, 4.66, z), material: TINTED, tinted: true },
  ];
}

function chimney(tier: number): Layer[] {
  const at = CHIMNEY_AT[tier];
  if (!at) return [];
  const [x, y, z] = at;
  return [
    {
      shadow: true,
      material: PAINTED,
      shape: merged([
        part(box(0.7, 1.3, 0.7), STONE, [x, y + 0.65, z]),
        part(box(0.9, 0.14, 0.9), "#58677d", [x, y + 1.3, z]),
        part(box(0.5, 0.05, 0.5), "#1d2230", [x, y + 1.39, z]),
      ]),
    },
  ];
}

function fence(): Layer[] {
  const parts: THREE.BufferGeometry[] = [];
  const middle = (FENCE_FROM + FENCE_TO) / 2;
  for (const side of [-1, 1]) {
    for (const x of [FENCE_FROM, FENCE_TO]) {
      parts.push(part(box(0.16, 1, 0.16), PICKET, [side * x, 0.5, FENCE_Z]));
      parts.push(part(cone(0.14, 0.16, 4), PICKET, [side * x, 1.08, FENCE_Z], [0, Math.PI / 4, 0]));
    }
    for (const y of [0.36, 0.68]) {
      parts.push(part(box(FENCE_TO - FENCE_FROM, 0.07, 0.05), PICKET, [side * middle, y, FENCE_Z]));
    }
    for (let x = FENCE_FROM + 0.4; x < FENCE_TO - 0.2; x += 0.4) {
      parts.push(part(box(0.11, 0.8, 0.05), PICKET, [side * x, 0.42, FENCE_Z + 0.05]));
      parts.push(part(cone(0.08, 0.14, 4), PICKET, [side * x, 0.89, FENCE_Z + 0.05], [0, Math.PI / 4, 0]));
    }
  }
  return [{ shape: merged(parts), material: PAINTED, shadow: true }];
}

function garden(): Layer[] {
  const pines = PINES.flatMap(([x, z, size]) => {
    const scale: Vec3 = [size, size, size];
    return [
      part(cyl(0.22, 0.3, 1.4, 6).translate(0, 0.7, 0), DARK_WOOD, [x, 0, z], undefined, scale),
      part(cone(1.5, 2.6, 7).translate(0, 2.3, 0), "#2f6b5a", [x, 0, z], undefined, scale),
      part(cone(1.05, 2.2, 7).translate(0, 3.9, 0), "#3a8069", [x, 0, z], undefined, scale),
      part(cone(0.62, 1.1, 7).translate(0, 4.7, 0), SNOW, [x, 0, z], undefined, scale),
    ];
  });
  const bush = (x: number, z: number) => [
    part(ball(0.5), "#2f6b5a", [x, 0.3, z], undefined, [1, 0.7, 1]),
    part(ball(0.4), SNOW, [x, 0.58, z], undefined, [1, 0.35, 1]),
  ];
  return [{ shape: merged([...pines, ...bush(4.6, -5.4), ...bush(3.0, -4.9)]), material: PAINTED, shadow: true }];
}

function lights(): Layer[] {
  const [x, z] = AT.lightPole;
  const top = 3.55;
  const sag = 0.6;
  const along = (t: number): [number, number] => [-x + t * 2 * x, top - sag * 4 * t * (1 - t)];
  const parts = [-x, x].map((side) => part(cyl(0.05, 0.07, 3.6, 5), DARK_WOOD, [side, 1.8, z]));
  const pieces = 12;
  for (let index = 0; index < pieces; index++) {
    const [x0, y0] = along(index / pieces);
    const [x1, y1] = along((index + 1) / pieces);
    parts.push(
      part(box(Math.hypot(x1 - x0, y1 - y0) + 0.02, 0.03, 0.03), IRON, [(x0 + x1) / 2, (y0 + y1) / 2, z], [
        0,
        0,
        Math.atan2(y1 - y0, x1 - x0),
      ]),
    );
  }
  const bulbs = Array.from({ length: pieces - 1 }, (_, index) => {
    const [bx, by] = along((index + 1) / pieces);
    return part(new THREE.SphereGeometry(0.12, 7, 5), BULBS[index % BULBS.length], [bx, by - 0.12, z]);
  });
  return [
    { shape: merged(parts), material: PAINTED, shadow: true },
    { shape: merged(bulbs), material: BRIGHT },
  ];
}

function fountain(): Layer[] {
  const [x, z] = AT.fountain;
  const icicles = Array.from({ length: 7 }, (_, index) => {
    const angle = (index / 7) * Math.PI * 2;
    const length = 0.45 + (index % 3) * 0.16;
    return part(
      cone(0.06, length, 5),
      ICE,
      [x + Math.sin(angle) * 0.42, 1.42 - length / 2, z + Math.cos(angle) * 0.42],
      [Math.PI, 0, 0],
    );
  });
  return [
    {
      shadow: true,
      material: PAINTED,
      shape: merged([
        part(cyl(1, 1.1, 0.45, 10), STONE, [x, 0.22, z]),
        part(cyl(0.88, 0.88, 0.06, 10), ICE, [x, 0.47, z]),
        part(cyl(0.14, 0.2, 1, 6), STONE, [x, 0.95, z]),
        part(cyl(0.5, 0.2, 0.2, 8), STONE, [x, 1.5, z]),
        part(cone(0.2, 0.95, 6), ICE, [x, 2.05, z]),
        part(cone(0.1, 0.5, 5), ICE, [x - 0.2, 1.8, z + 0.05], [0, 0, 0.5]),
        part(cone(0.1, 0.5, 5), ICE, [x + 0.2, 1.8, z - 0.05], [0, 0, -0.5]),
        ...icicles,
      ]),
    },
  ];
}

/** A second room built onto the side, in the same style as the den it joins. */
function sideRoom(tier: number): Layer[] {
  const [x, z] = AT.sideRoom;
  if (tier === 1) {
    return [
      {
        shadow: true,
        material: PAINTED,
        shape: merged([
          part(new THREE.SphereGeometry(1.75, 10, 7, 0, Math.PI * 2, 0, Math.PI / 2), SNOW, [x, 0, z]),
          part(box(0.62, 0.62, 0.1), DARK_WOOD, [x, 0.85, z + 1.5]),
        ]),
      },
      { shape: box(0.46, 0.46, 0.1).translate(x, 0.85, z + 1.53), material: LIT },
    ];
  }
  if (tier === 2) {
    return [
      {
        shadow: true,
        material: PAINTED,
        shape: merged([
          part(new THREE.DodecahedronGeometry(1.9, 0), "#5c7396", [x, 0.9, z], undefined, [1, 0.85, 1]),
          part(ball(0.8), DARK, [x, 0.6, z + 1.4], undefined, [1, 1.1, 0.5]),
          part(ball(1.9), SNOW, [x, 2.3, z], undefined, [1.05, 0.3, 1.05]),
        ]),
      },
    ];
  }
  if (tier === 3) {
    return [
      {
        shadow: true,
        material: PAINTED,
        shape: merged([
          part(box(2, 2.2, 2.4), "#7fc4ee", [x - 0.4, 1.1, z + 0.3]),
          part(cyl(0, 0.9, 2.1, 6), ICE, [x - 0.4, 3.25, z + 0.3]),
        ]),
      },
      { shape: box(0.8, 0.9, 0.1).translate(x - 0.4, 1.25, z + 1.52), material: LIT },
    ];
  }
  return [];
}

function tower(): Layer[] {
  const [x, z] = AT.tower;
  const half = 0.9;
  const parts: THREE.BufferGeometry[] = [];
  for (const dx of [-half, half]) {
    for (const dz of [-half, half]) {
      parts.push(part(cyl(0.1, 0.12, 6, 5), DARK_WOOD, [x + dx, 3, z + dz]));
      parts.push(part(cyl(0.06, 0.06, 1.9, 5), DARK_WOOD, [x + dx * 1.35, 7.05, z + dz * 1.35]));
    }
  }
  // Cross-braces on all four sides, in two tiers.
  const brace = Math.hypot(half * 2, 2.2);
  const lean = Math.atan2(2.2, half * 2);
  for (const y of [1.6, 4.2]) {
    for (const side of [-half, half]) {
      for (const way of [-1, 1]) {
        parts.push(part(box(brace, 0.07, 0.07), DARK_WOOD, [x, y, z + side], [0, 0, way * lean]));
        parts.push(part(box(0.07, 0.07, brace), DARK_WOOD, [x + side, y, z], [way * lean, 0, 0]));
      }
    }
  }
  parts.push(part(box(2.7, 0.16, 2.7), WOOD, [x, 6.05, z]));
  for (const side of [-1.25, 1.25]) {
    parts.push(part(box(2.6, 0.07, 0.07), DARK_WOOD, [x, 6.95, z + side]));
    parts.push(part(box(0.07, 0.07, 2.6), DARK_WOOD, [x + side, 6.95, z]));
  }
  parts.push(part(cone(2.2, 1.3, 4), SNOW, [x, 8.62, z], [0, Math.PI / 4, 0]));
  // a ladder up the front
  for (const dx of [-0.3, 0.3]) parts.push(part(box(0.06, 6, 0.06), WOOD, [x + dx, 3, z + half + 0.16]));
  for (let y = 0.5; y < 6; y += 0.5) parts.push(part(box(0.6, 0.05, 0.05), WOOD, [x, y, z + half + 0.16]));
  return [
    { shape: merged(parts), material: PAINTED, shadow: true },
    { shape: ball(0.24).translate(x, 7.6, z), material: LIT },
  ];
}

/** Builders for the add-ons that look the same beside any den. */
const FREE_STANDING: Partial<Record<number, () => Layer[]>> = {
  [SNOWMAN]: snowman,
  [MAILBOX]: mailbox,
  [WOODPILE]: woodpile,
  [LANTERNS]: lanterns,
  [FLAG]: flag,
  [FENCE]: fence,
  [GARDEN]: garden,
  [LIGHTS]: lights,
  [FOUNTAIN]: fountain,
  [TOWER]: tower,
};
/** Builders for the add-ons fixed to the den, which differ by tier. */
const ATTACHED: Partial<Record<number, (tier: number) => Layer[]>> = {
  [CHIMNEY]: chimney,
  [SIDE_ROOM]: sideRoom,
};

const built = new Map<string, Layer[]>();
/** The layers of an add-on beside a den of a given tier. Each is built once, then shared. */
function layersOf(kind: number, tier: number): { key: string; layers: Layer[] } {
  const attached = ATTACHED[kind];
  const key = attached ? `${kind}:${tier}` : `${kind}`;
  let layers = built.get(key);
  if (!layers) {
    layers = attached ? attached(tier) : (FREE_STANDING[kind]?.() ?? []);
    built.set(key, layers);
  }
  return { key, layers };
}

const tierOf = (den: number) => Math.min(Math.max(den, 0), 3);
/** Whether a den of this tier shows an add-on. A Snowbank has nothing to fix a chimney to. */
const shows = (kind: number, den: number) => !ADDONS[kind]?.attached || tierOf(den) > 0;

/**
 * What the add-ons round a den put in a walker's way, as circles on the ground. Small things
 * such as posts are left out: brushing past a mailbox is fine, walking through a tower is not.
 */
export function addonSolids(plot: Plot, addons: number, den: number): { x: number; z: number; radius: number }[] {
  if (addons === 0) return [];
  const solids: { x: number; z: number; radius: number }[] = [];
  const add = (x: number, z: number, radius: number) => solids.push({ ...onPlot(plot, x, z), radius });
  const has = (kind: number) => hasAddon(addons, kind) && shows(kind, den);
  if (has(SNOWMAN)) add(AT.snowman[0], AT.snowman[1], 0.75);
  if (has(WOODPILE)) add(AT.woodpile[0], AT.woodpile[1], 0.8);
  if (has(FOUNTAIN)) add(AT.fountain[0], AT.fountain[1], 1.1);
  if (has(SIDE_ROOM)) add(AT.sideRoom[0], AT.sideRoom[1], 1.8);
  if (has(TOWER)) add(AT.tower[0], AT.tower[1], 1.5);
  if (has(GARDEN)) for (const [x, z, size] of PINES) add(x, z, size * 0.8);
  if (has(FENCE)) {
    for (const side of [-1, 1]) {
      for (let x = FENCE_FROM + 0.15; x <= FENCE_TO; x += 0.65) add(side * x, FENCE_Z, 0.3);
    }
  }
  return solids;
}

/** Smoke rising from every chimney in town, drawn as one batch of puffs. */
function Smoke({ spots }: { spots: { x: number; y: number; z: number }[] }) {
  const PUFFS = 3;
  const mesh = useRef<THREE.InstancedMesh>(null);
  const puff = useMemo(() => new THREE.Object3D(), []);
  useFrame(({ clock }) => {
    if (!mesh.current) return;
    spots.forEach((spot, index) => {
      for (let step = 0; step < PUFFS; step++) {
        const life = (clock.elapsedTime * 0.3 + step / PUFFS + index * 0.37) % 1;
        puff.position.set(spot.x + Math.sin(life * 4 + step + index) * 0.3, spot.y + life * 3, spot.z);
        // A puff swells as it rises, then thins away to nothing.
        puff.scale.setScalar((0.3 + life * 0.75) * Math.min(1, (1 - life) * 4));
        puff.updateMatrix();
        mesh.current!.setMatrixAt(index * PUFFS + step, puff.matrix);
      }
    });
    mesh.current.instanceMatrix.needsUpdate = true;
  });
  if (spots.length === 0) return null;
  return (
    <instancedMesh key={spots.length} ref={mesh} args={[undefined, undefined, spots.length * PUFFS]} frustumCulled={false}>
      <sphereGeometry args={[0.42, 8, 6]} />
      <meshStandardMaterial color="#dfe9f7" transparent opacity={0.45} depthWrite={false} flatShading />
    </instancedMesh>
  );
}

/** One layer of one add-on, at every plot that has it. */
function LayerAtPlots({ layer, dens }: { layer: Layer; dens: Built[] }) {
  const plots = useMemo(() => dens.map((den) => PLOTS[den.number]), [dens]);
  const tints = useMemo(() => (layer.tinted ? dens.map((den) => den.tint) : undefined), [layer.tinted, dens]);
  return <AtPlots shape={layer.shape} material={layer.material} plots={plots} tints={tints} shadow={layer.shadow} />;
}

/** Everything built outside the town's dens. */
export function Addons({ dens }: { dens: Built[] }) {
  // Sort the dens by what they have, since each add-on is drawn in one go wherever it stands.
  const groups = useMemo(() => {
    const byShape = new Map<string, { layers: Layer[]; dens: Built[] }>();
    for (const den of dens) {
      if (den.addons === 0 || !PLOTS[den.number]) continue;
      for (let kind = 0; kind < ADDONS.length; kind++) {
        if (!hasAddon(den.addons, kind) || !shows(kind, den.den)) continue;
        const { key, layers } = layersOf(kind, tierOf(den.den));
        const group = byShape.get(key) ?? { layers, dens: [] };
        group.dens.push(den);
        byShape.set(key, group);
      }
    }
    return [...byShape.entries()];
  }, [dens]);

  const chimneys = useMemo(
    () =>
      dens.flatMap((den) => {
        const plot = PLOTS[den.number];
        const at = CHIMNEY_AT[tierOf(den.den)];
        if (!plot || !at || !hasAddon(den.addons, CHIMNEY)) return [];
        return [{ ...onPlot(plot, at[0], at[2]), y: at[1] + CHIMNEY_HEIGHT }];
      }),
    [dens],
  );

  return (
    <>
      {groups.map(([key, group]) =>
        group.layers.map((layer, index) => <LayerAtPlots key={`${key}:${index}`} layer={layer} dens={group.dens} />),
      )}
      <Smoke spots={chimneys} />
    </>
  );
}
