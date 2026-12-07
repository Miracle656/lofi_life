/**
 * What a den is furnished with before its owner buys anything: the bed, the hearth, the desk,
 * the shelf, the door and what hangs on the walls, and the snow outside.
 *
 * Each is one shape, painted by vertex colour, so a room full of detail is still only a
 * handful of things to draw. Anything that glows is left out here and drawn separately.
 */
import * as THREE from "three";
import { merged, part, type Vec3 } from "./instanced";

const WOOD = "#8a5a3c";
const DARK_WOOD = "#553625";
const PALE_WOOD = "#b98a5e";
const IRON = "#2a3040";
const BRASS = "#e0a526";
const SNOW = "#f4faff";
const SOOT = "#20242e";
const STONES = ["#7d8aa0", "#6b788f", "#8a97ab", "#5f6c83"];
const BOOKS = ["#e5484d", "#2f9c95", "#e0a526", "#4da2ff", "#a99bff", "#ff8fb1", "#63dcc0"];

const box = (size: Vec3, colour: string, at: Vec3, turn?: Vec3) => part(new THREE.BoxGeometry(...size), colour, at, turn);
const cyl = (top: number, bottom: number, tall: number, sides: number, colour: string, at: Vec3, turn?: Vec3) =>
  part(new THREE.CylinderGeometry(top, bottom, tall, sides), colour, at, turn);
const cone = (radius: number, tall: number, sides: number, colour: string, at: Vec3, turn?: Vec3) =>
  part(new THREE.ConeGeometry(radius, tall, sides), colour, at, turn);
/** A soft round shape: a ball, squashed by `scale`. */
const ball = (radius: number, colour: string, at: Vec3, scale?: Vec3) =>
  part(new THREE.SphereGeometry(radius, 12, 8), colour, at, undefined, scale, true);

/** The same scatter every time, so the snow outside does not move between visits. */
function scatter(seed: number) {
  let state = seed;
  return () => (state = (state * 16807) % 2147483647) / 2147483647;
}

// ---------- the bed ----------

/** The colours of each den's quilt. */
const QUILT = [
  ["#7a5a3c", "#c2573f", "#e0a526"],
  ["#c2573f", "#f0c987", "#2f6f8f", "#e98b6d"],
  ["#3f6fb5", "#7fd8ff", "#2c4f8a", "#a99bff"],
  ["#6a4fb3", "#ffd166", "#3d2f7a", "#ff8fb1"],
];

/**
 * The bed, lying along z with its head at -z, and a chest at its foot. A snowbank has only
 * a bedroll on a pallet; the other dens have a framed bed with a patchwork quilt.
 */
export function bedShape(tier: number): THREE.BufferGeometry {
  const quilt = QUILT[Math.min(Math.max(tier, 0), QUILT.length - 1)];
  const parts: THREE.BufferGeometry[] = [];
  if (tier <= 0) {
    for (let plank = 0; plank < 5; plank++) {
      parts.push(box([0.36, 0.1, 3.5], plank % 2 ? PALE_WOOD : "#a97c52", [-0.8 + plank * 0.4, 0.15, 0]));
    }
    for (const z of [-1.4, 0, 1.4]) parts.push(box([2, 0.1, 0.22], DARK_WOOD, [0, 0.05, z]));
    parts.push(box([1.8, 0.2, 3.3], "#e3d6bb", [0, 0.3, 0]));
    parts.push(box([1.84, 0.1, 2.1], quilt[0], [0, 0.45, 0.6]));
    parts.push(box([1.85, 0.11, 0.26], quilt[1], [0, 0.452, 0.25]));
    parts.push(box([1.85, 0.11, 0.26], quilt[2], [0, 0.452, 1.2]));
    parts.push(box([1.86, 0.13, 0.34], "#f1e6cf", [0, 0.46, -0.5]));
    parts.push(ball(0.42, SNOW, [0, 0.5, -1.25], [1.5, 0.42, 0.9]));
  } else {
    const wide = tier >= 3 ? 2.3 : 1.9;
    const half = wide / 2;
    for (const x of [-half, half]) {
      parts.push(box([0.2, 1.75, 0.2], DARK_WOOD, [x, 0.875, -1.75]));
      parts.push(ball(0.15, PALE_WOOD, [x, 1.84, -1.75]));
      parts.push(box([0.2, 0.95, 0.2], DARK_WOOD, [x, 0.475, 1.75]));
      parts.push(box([0.14, 0.3, 3.4], WOOD, [x, 0.5, 0]));
    }
    // a headboard of upright planks under a rail
    const planks = Math.round(wide / 0.38);
    for (let plank = 0; plank < planks; plank++) {
      parts.push(
        box([wide / planks - 0.03, 1.2, 0.1], plank % 2 ? WOOD : "#7d5035", [-half + (plank + 0.5) * (wide / planks), 1.05, -1.75]),
      );
    }
    parts.push(box([wide + 0.1, 0.14, 0.24], DARK_WOOD, [0, 1.7, -1.75]));
    parts.push(box([wide, 0.5, 0.1], WOOD, [0, 0.62, 1.75]));
    parts.push(box([wide - 0.12, 0.34, 3.36], "#f2ece0", [0, 0.67, 0]));
    // the quilt: patches over the lower two thirds, hanging a little down each side
    const across = 4;
    const along = 5;
    const patchWide = (wide - 0.08) / across;
    const patchLong = 2.2 / along;
    for (let row = 0; row < along; row++) {
      for (let column = 0; column < across; column++) {
        parts.push(
          box(
            [patchWide - 0.02, 0.08, patchLong - 0.02],
            quilt[(row + column * 2) % quilt.length],
            [-(wide - 0.08) / 2 + (column + 0.5) * patchWide, 0.88, -0.45 + (row + 0.5) * patchLong],
          ),
        );
      }
    }
    for (const x of [-half + 0.03, half - 0.03]) parts.push(box([0.06, 0.34, 2.2], quilt[0], [x, 0.72, 0.65]));
    parts.push(box([wide - 0.1, 0.1, 0.36], SNOW, [0, 0.9, -0.62]));
    for (const x of [-wide / 4, wide / 4]) parts.push(ball(0.4, "#dfeaf8", [x, 0.98, -1.25], [1.05, 0.42, 0.8]));
    parts.push(box([wide * 0.7, 0.12, 0.5], quilt[2 % quilt.length], [0, 0.98, 1.3], [0, 0.08, 0]));
  }
  // the chest at the foot of the bed, with a blanket and a book left on it
  const chest = 2.3;
  parts.push(box([1.3, 0.55, 0.75], WOOD, [0, 0.33, chest]));
  parts.push(box([1.36, 0.16, 0.81], DARK_WOOD, [0, 0.68, chest]));
  for (const x of [-0.42, 0.42]) parts.push(box([0.08, 0.74, 0.83], IRON, [x, 0.4, chest]));
  parts.push(box([0.14, 0.16, 0.06], BRASS, [0, 0.52, chest + 0.4]));
  parts.push(box([0.6, 0.12, 0.5], quilt[1], [-0.28, 0.82, chest], [0, 0.2, 0]));
  parts.push(box([0.34, 0.07, 0.26], BOOKS[3], [0.36, 0.8, chest + 0.05], [0, -0.3, 0]));
  return merged(parts);
}

// ---------- the hearth ----------

/**
 * A stone hearth, standing with its back to the wall and its mouth to +z. `top` is how high
 * the chimney goes. The fire itself is drawn separately, since it moves and glows.
 */
export function hearthShape(top: number): THREE.BufferGeometry {
  const stone = (index: number) => STONES[index % STONES.length];
  const parts: THREE.BufferGeometry[] = [];
  parts.push(box([3, 0.22, 1.95], stone(1), [0, 0.11, 0.17]));
  // two piers of stacked stones, no two quite alike
  for (const side of [-1, 1]) {
    for (let course = 0; course < 4; course++) {
      const odd = course % 2;
      parts.push(
        box(
          [0.62 - odd * 0.06, 0.42, 1.1 - odd * 0.08],
          stone(course + (side > 0 ? 2 : 0)),
          [side * (1.05 + odd * 0.03), 0.43 + course * 0.42, -0.25],
        ),
      );
    }
  }
  parts.push(box([1.6, 1.7, 0.2], SOOT, [0, 1.07, -0.7]));
  parts.push(box([1.5, 0.06, 0.9], "#2b2f3a", [0, 0.25, -0.25]));
  parts.push(box([2.9, 0.44, 1.15], stone(0), [0, 2.12, -0.25]));
  parts.push(box([0.5, 0.5, 1.2], stone(2), [0, 2.12, -0.23]));
  parts.push(box([3.3, 0.14, 1.3], DARK_WOOD, [0, 2.41, -0.2]));
  // the chimney breast steps in as it climbs
  const breast = Math.max(top - 2.48, 0.7);
  parts.push(box([2.5, breast * 0.5, 0.9], stone(3), [0, 2.48 + breast * 0.25, -0.35]));
  parts.push(box([1.9, breast * 0.5, 0.8], stone(1), [0, 2.48 + breast * 0.75, -0.4]));
  parts.push(box([2.1, 0.16, 0.95], stone(0), [0, 2.48 + breast + 0.08, -0.4]));
  parts.push(ball(0.9, SNOW, [0, 2.48 + breast + 0.2, -0.4], [1.1, 0.22, 0.5]));
  // the grate: two andirons and the logs across them
  for (const x of [-0.42, 0.42]) {
    parts.push(box([0.07, 0.3, 0.7], IRON, [x, 0.42, -0.2]));
    parts.push(ball(0.07, BRASS, [x, 0.66, 0.15]));
  }
  parts.push(cyl(0.13, 0.13, 1.25, 7, "#6b4a34", [0, 0.56, -0.3], [0, 0, Math.PI / 2]));
  parts.push(cyl(0.12, 0.12, 1.15, 7, "#7a5539", [0.04, 0.56, -0.02], [0, 0.2, Math.PI / 2]));
  parts.push(cyl(0.11, 0.11, 1, 7, "#5c3e2c", [-0.03, 0.77, -0.16], [0, -0.25, Math.PI / 2]));
  // on the mantel: a candle, a picture, a cup won at something, and a few books
  parts.push(cyl(0.07, 0.08, 0.3, 8, "#f6efe0", [-1.35, 2.63, -0.2]));
  parts.push(box([0.6, 0.5, 0.06], DARK_WOOD, [-0.72, 2.74, -0.3], [-0.16, 0, 0]));
  parts.push(box([0.48, 0.38, 0.02], "#9fd8f7", [-0.72, 2.74, -0.265], [-0.16, 0, 0]));
  parts.push(box([0.3, 0.12, 0.02], SNOW, [-0.72, 2.66, -0.25], [-0.16, 0, 0]));
  parts.push(cyl(0.13, 0.07, 0.24, 8, BRASS, [0.15, 2.72, -0.2]));
  parts.push(cyl(0.08, 0.1, 0.12, 8, BRASS, [0.15, 2.54, -0.2]));
  BOOKS.slice(0, 4).forEach((colour, index) => {
    parts.push(box([0.09 + (index % 2) * 0.03, 0.36 - index * 0.03, 0.26], colour, [0.9 + index * 0.13, 2.65 - index * 0.015, -0.25]));
  });
  parts.push(box([0.28, 0.08, 0.2], BOOKS[5], [1.42, 2.52, -0.2], [0, 0.4, 0]));
  // a basket of logs and a poker on the hearthstone
  parts.push(cyl(0.3, 0.24, 0.34, 9, "#a97c52", [1.12, 0.39, 0.72]));
  for (const [x, lean] of [
    [1.02, 0.25],
    [1.2, -0.2],
    [1.12, 0.05],
  ]) {
    parts.push(cyl(0.08, 0.08, 0.6, 6, "#6b4a34", [x, 0.62, 0.72], [lean, 0, lean * 0.6]));
  }
  parts.push(cyl(0.12, 0.14, 0.08, 8, IRON, [-1.15, 0.26, 0.78]));
  parts.push(cyl(0.025, 0.025, 1.15, 5, IRON, [-1.15, 0.8, 0.78], [0.08, 0, 0.06]));
  parts.push(cyl(0.025, 0.025, 1.05, 5, IRON, [-1.08, 0.75, 0.74], [-0.05, 0, -0.1]));
  return merged(parts);
}

// ---------- the desk and the shelf ----------

/** The desk the den's plans are drawn at. It faces +z, which is turned to the middle of the room. */
export function deskShape(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  parts.push(box([2.5, 0.12, 1.4], WOOD, [0, 1.15, 0]));
  parts.push(box([2.5, 0.06, 0.1], DARK_WOOD, [0, 1.07, 0.6]));
  // trestles
  for (const x of [-1, 1]) {
    for (const lean of [-0.22, 0.22]) {
      parts.push(box([0.12, 1.18, 0.12], DARK_WOOD, [x, 0.55, lean * 2.2], [lean, 0, 0]));
    }
    parts.push(box([0.1, 0.1, 0.9], DARK_WOOD, [x, 0.42, 0]));
  }
  parts.push(box([2, 0.08, 0.1], DARK_WOOD, [0, 0.42, 0]));
  // the plan itself, weighted down at the corners
  parts.push(box([1.5, 0.02, 1], "#3f7fd0", [-0.25, 1.22, 0.05], [0, 0.1, 0]));
  for (const [x, z, long, turn] of [
    [-0.45, -0.1, 0.8, 0.1],
    [-0.1, 0.2, 0.6, 1.67],
    [-0.5, 0.25, 0.5, 0.1],
    [0.1, -0.15, 0.4, 0.9],
  ]) {
    parts.push(box([long, 0.006, 0.03], "#dff1ff", [x, 1.234, z], [0, turn, 0]));
  }
  parts.push(box([0.34, 0.006, 0.34], "#dff1ff", [-0.55, 1.234, 0.05], [0, 0.1, 0]));
  parts.push(cyl(0.07, 0.07, 1.1, 8, "#5a98e0", [-0.2, 1.28, -0.5], [0, 0.05, Math.PI / 2]));
  parts.push(cyl(0.06, 0.06, 0.9, 8, "#dff1ff", [0.1, 1.27, -0.36], [0, -0.1, Math.PI / 2]));
  // pencils in a cup, a mug, and the foot of a lamp
  parts.push(cyl(0.09, 0.08, 0.2, 8, "#7fd8ff", [0.95, 1.31, 0.3]));
  for (const [lean, colour] of [
    [0.2, "#ffd166"],
    [-0.15, "#ff8a5b"],
    [0.02, "#63dcc0"],
  ] as const) {
    parts.push(cyl(0.016, 0.016, 0.34, 5, colour, [0.95 + lean * 0.2, 1.46, 0.3], [lean, 0, lean]));
  }
  parts.push(cyl(0.085, 0.07, 0.16, 8, "#ff8fb1", [0.55, 1.29, 0.42]));
  parts.push(cyl(0.16, 0.2, 0.08, 10, BRASS, [0.95, 1.25, -0.35]));
  parts.push(cyl(0.035, 0.035, 0.4, 6, BRASS, [0.95, 1.47, -0.35]));
  // a stool pushed half under it
  parts.push(cyl(0.34, 0.34, 0.1, 10, PALE_WOOD, [0.2, 0.72, 0.95]));
  for (let leg = 0; leg < 3; leg++) {
    const angle = (leg / 3) * Math.PI * 2;
    parts.push(cyl(0.05, 0.05, 0.7, 5, DARK_WOOD, [0.2 + Math.sin(angle) * 0.22, 0.35, 0.95 + Math.cos(angle) * 0.22]));
  }
  return merged(parts);
}

/** The shelf of keepsakes: what a yeti has won, found and been given. It faces +z. */
export function shelfShape(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const wide = 2.7;
  const tall = 3.1;
  parts.push(box([wide, tall, 0.08], DARK_WOOD, [0, tall / 2, -0.36]));
  for (const x of [-wide / 2 + 0.05, wide / 2 - 0.05]) parts.push(box([0.1, tall, 0.72], WOOD, [x, tall / 2, 0]));
  const levels = [0.14, 0.92, 1.68, 2.42];
  for (const y of levels) parts.push(box([wide - 0.12, 0.09, 0.7], WOOD, [0, y, 0]));
  parts.push(box([wide + 0.16, 0.12, 0.8], DARK_WOOD, [0, tall + 0.04, 0]));
  parts.push(ball(0.7, SNOW, [0.2, tall + 0.12, -0.05], [1.5, 0.2, 0.5]));
  // bottom: a row of books, and a crate
  let x = -1.15;
  for (let book = 0; book < 9; book++) {
    const thick = 0.1 + (book % 3) * 0.035;
    const high = 0.52 + ((book * 7) % 4) * 0.05;
    parts.push(box([thick, high, 0.42], BOOKS[book % BOOKS.length], [x + thick / 2, levels[0] + 0.045 + high / 2, 0.02]));
    x += thick + 0.012;
  }
  parts.push(box([0.72, 0.5, 0.52], PALE_WOOD, [0.82, levels[0] + 0.3, 0.02]));
  parts.push(box([0.74, 0.06, 0.54], DARK_WOOD, [0.82, levels[0] + 0.42, 0.02]));
  // second: a cup, a snow globe, a picture
  parts.push(cyl(0.2, 0.1, 0.34, 9, BRASS, [-0.9, levels[1] + 0.42, 0]));
  parts.push(cyl(0.1, 0.15, 0.16, 9, BRASS, [-0.9, levels[1] + 0.13, 0]));
  parts.push(cyl(0.2, 0.24, 0.12, 10, DARK_WOOD, [-0.1, levels[1] + 0.1, 0.02]));
  parts.push(ball(0.22, "#bfeaff", [-0.1, levels[1] + 0.36, 0.02]));
  parts.push(box([0.62, 0.5, 0.06], PALE_WOOD, [0.78, levels[1] + 0.31, -0.08], [-0.14, 0, 0]));
  parts.push(box([0.5, 0.38, 0.02], "#2c4f8a", [0.78, levels[1] + 0.31, -0.045], [-0.14, 0, 0]));
  parts.push(box([0.2, 0.14, 0.02], SNOW, [0.72, levels[1] + 0.25, -0.03], [-0.14, 0, 0]));
  // third: a little snowboard, a jar, an ice crystal, a present
  parts.push(box([0.9, 0.05, 0.24], "#ff5d8f", [-0.7, levels[2] + 0.22, 0.02], [0, 0.1, 0.35]));
  parts.push(cyl(0.14, 0.14, 0.34, 9, "#7fd8ff", [0.05, levels[2] + 0.22, 0]));
  parts.push(cyl(0.15, 0.15, 0.05, 9, DARK_WOOD, [0.05, levels[2] + 0.41, 0]));
  parts.push(cone(0.16, 0.5, 5, "#aee4ff", [0.5, levels[2] + 0.3, 0.05]));
  parts.push(cone(0.1, 0.32, 5, "#d9f3ff", [0.68, levels[2] + 0.21, 0.12]));
  parts.push(box([0.36, 0.3, 0.36], "#ff8a5b", [1.02, levels[2] + 0.2, 0]));
  parts.push(box([0.38, 0.06, 0.08], "#ffd166", [1.02, levels[2] + 0.37, 0]));
  // top: a globe, a lantern and a pine in a pot
  parts.push(ball(0.26, "#4da2ff", [-0.85, levels[3] + 0.4, 0]));
  parts.push(cyl(0.1, 0.16, 0.12, 8, DARK_WOOD, [-0.85, levels[3] + 0.1, 0]));
  parts.push(cyl(0.13, 0.11, 0.2, 8, "#b5483c", [0.1, levels[3] + 0.15, 0]));
  parts.push(cone(0.22, 0.34, 7, "#1f6b4f", [0.1, levels[3] + 0.4, 0]));
  parts.push(cone(0.16, 0.3, 7, "#27805e", [0.1, levels[3] + 0.58, 0]));
  parts.push(box([0.24, 0.34, 0.24], IRON, [0.85, levels[3] + 0.22, 0]));
  parts.push(cone(0.2, 0.14, 4, IRON, [0.85, levels[3] + 0.46, 0], [0, Math.PI / 4, 0]));
  return merged(parts);
}

// ---------- the door ----------

/** How wide the doorway is from its middle to the outside of a post. */
export const DOOR_HALF = 1.2;
/** How high the doorway is. The wall carries on over it only where it is taller than this. */
export const DOOR_TOP = 3.72;

/**
 * The foot of the doorway, which is always drawn: the threshold, the stumps of the posts,
 * a mat and a pair of boots just inside. `z` 0 is the middle of the wall, and -z is indoors.
 */
export function doorFootShape(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  parts.push(box([2.1, 0.1, 0.75], DARK_WOOD, [0, 0.05, 0]));
  for (const x of [-1.05, 1.05]) parts.push(box([0.3, 0.62, 0.62], DARK_WOOD, [x, 0.31, 0]));
  parts.push(box([1.8, 0.04, 1.1], "#b5483c", [0, 0.03, -1.05]));
  parts.push(box([1.56, 0.045, 0.86], "#f0c987", [0, 0.03, -1.05]));
  parts.push(box([1.3, 0.05, 0.6], "#b5483c", [0, 0.03, -1.05]));
  for (const x of [1.55, 1.85]) {
    parts.push(box([0.2, 0.34, 0.24], "#3d2f7a", [x, 0.17, -0.7], [0, 0.2, 0]));
    parts.push(box([0.2, 0.14, 0.42], "#3d2f7a", [x + 0.02, 0.07, -0.62], [0, 0.2, 0]));
    parts.push(box([0.22, 0.08, 0.26], SNOW, [x, 0.36, -0.7], [0, 0.2, 0]));
  }
  return merged(parts);
}

/** The rest of the doorway, drawn when the wall round it is standing: posts, lintel and the door, open inward. */
export function doorTopShape(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (const x of [-1.05, 1.05]) parts.push(box([0.3, DOOR_TOP - 0.62, 0.62], DARK_WOOD, [x, (DOOR_TOP + 0.62) / 2, 0]));
  parts.push(box([2.7, 0.32, 0.7], DARK_WOOD, [0, DOOR_TOP + 0.16, 0]));
  parts.push(ball(1.2, SNOW, [0, DOOR_TOP + 0.34, 0], [1.15, 0.2, 0.42]));
  // the door stands open into the room, hung on the west post
  const leaf: THREE.BufferGeometry[] = [];
  for (let plank = 0; plank < 4; plank++) {
    leaf.push(box([0.44, DOOR_TOP - 0.3, 0.1], plank % 2 ? WOOD : "#7d5035", [0.24 + plank * 0.45, (DOOR_TOP - 0.3) / 2 + 0.12, 0]));
  }
  for (const y of [0.7, DOOR_TOP - 0.6]) leaf.push(box([1.6, 0.14, 0.13], IRON, [0.86, y, 0]));
  leaf.push(cyl(0.3, 0.3, 0.12, 12, "#16305f", [0.92, DOOR_TOP - 1.25, 0], [Math.PI / 2, 0, 0]));
  leaf.push(cyl(0.35, 0.35, 0.1, 12, IRON, [0.92, DOOR_TOP - 1.25, 0], [Math.PI / 2, 0, 0]));
  leaf.push(ball(0.08, BRASS, [1.62, 1.7, -0.1]));
  const swung = merged(leaf);
  swung.rotateY(1.5);
  swung.translate(-0.9, 0, -0.28);
  parts.push(swung);
  return merged(parts);
}

// ---------- the bench, the beam and what hangs from it ----------

/** A split log on two stumps, with a cushion at one end. Whoever sits on it faces +z. */
export function benchShape(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  // a log lying on its side, flattened to half its height
  parts.push(part(new THREE.CylinderGeometry(0.32, 0.32, 1.6, 9), WOOD, [0, 0.56, 0], [0, 0, Math.PI / 2], [0.5, 1, 1]));
  parts.push(box([1.56, 0.06, 0.56], PALE_WOOD, [0, 0.69, 0]));
  for (const x of [-0.52, 0.52]) parts.push(cyl(0.2, 0.25, 0.42, 8, "#6b4a34", [x, 0.21, 0]));
  parts.push(box([0.5, 0.08, 0.46], "#c2573f", [0.5, 0.76, 0]));
  return merged(parts);
}

/**
 * Two slim poles, one at the east wall and one at the west, that the string of bulbs is hung
 * from. There is no beam between them: it would lie across the view of the hearth.
 */
export function polesShape(radius: number, post: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const out = radius - 0.3;
  for (const side of [-1, 1]) {
    parts.push(cyl(0.08, 0.12, post, 7, DARK_WOOD, [side * out, post / 2, 0]));
    parts.push(box([0.4, 0.1, 0.4], WOOD, [side * out, 0.05, 0]));
    parts.push(ball(0.13, PALE_WOOD, [side * out, post + 0.08, 0]));
  }
  return merged(parts);
}

const BULBS = ["#ffd27a", "#ff8fb1", "#7fd8ff", "#63dcc0", "#ffb38f"];

/**
 * A string of coloured bulbs, looped from the top of each post to the chimney. It is drawn
 * unlit, in its own colours, so each bulb shines.
 */
export function bulbsShape(radius: number, post: number, chimney: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const ends: [Vec3, Vec3][] = [
    [
      [radius - 0.3, post - 0.05, 0],
      [0.9, chimney, -radius + 0.6],
    ],
    [
      [-radius + 0.3, post - 0.05, 0],
      [-0.9, chimney, -radius + 0.6],
    ],
  ];
  let bulb = 0;
  for (const [from, to] of ends) {
    const long = Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]);
    const count = Math.max(4, Math.round(long / 0.6));
    let last: Vec3 = from;
    for (let step = 1; step <= count; step++) {
      const along = step / count;
      // it sags most in the middle
      const sag = 0.55 * 4 * along * (1 - along);
      const here: Vec3 = [
        from[0] + (to[0] - from[0]) * along,
        from[1] + (to[1] - from[1]) * along - sag,
        from[2] + (to[2] - from[2]) * along,
      ];
      const piece = Math.hypot(here[0] - last[0], here[1] - last[1], here[2] - last[2]);
      // one length of cord, turned to run from the last bulb to this one
      const cord = new THREE.CylinderGeometry(0.012, 0.012, piece, 4);
      const aim = new THREE.Quaternion().setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        new THREE.Vector3(here[0] - last[0], here[1] - last[1], here[2] - last[2]).normalize(),
      );
      cord.applyQuaternion(aim);
      parts.push(part(cord, "#3a4660", [(here[0] + last[0]) / 2, (here[1] + last[1]) / 2, (here[2] + last[2]) / 2]));
      if (step < count) parts.push(ball(0.09, BULBS[bulb++ % BULBS.length], [here[0], here[1] - 0.09, here[2]]));
      last = here;
    }
  }
  return merged(parts);
}

// ---------- on the walls ----------

/**
 * A window, seen from indoors: a frame with a sill and a pair of curtains. Its middle is the
 * origin, on the face of the wall, and +z is into the room. The pane is drawn separately.
 */
export function windowShape(curtain: string): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const wide = 1.6;
  const tall = 1.4;
  parts.push(box([wide + 0.2, 0.12, 0.16], DARK_WOOD, [0, tall / 2 + 0.06, 0.06]));
  parts.push(box([wide + 0.2, 0.12, 0.16], DARK_WOOD, [0, -tall / 2 - 0.06, 0.06]));
  for (const x of [-wide / 2 - 0.05, wide / 2 + 0.05]) parts.push(box([0.12, tall + 0.24, 0.16], DARK_WOOD, [x, 0, 0.06]));
  parts.push(box([0.07, tall, 0.08], WOOD, [0, 0, 0.05]));
  parts.push(box([wide, 0.07, 0.08], WOOD, [0, 0.08, 0.05]));
  parts.push(box([wide + 0.5, 0.1, 0.36], WOOD, [0, -tall / 2 - 0.16, 0.16]));
  parts.push(ball(0.5, SNOW, [0.2, -tall / 2 - 0.08, 0.05], [1.3, 0.16, 0.2]));
  parts.push(cyl(0.035, 0.035, wide + 0.7, 6, IRON, [0, tall / 2 + 0.24, 0.18], [0, 0, Math.PI / 2]));
  for (const side of [-1, 1]) {
    parts.push(box([0.4, tall + 0.34, 0.07], curtain, [side * (wide / 2 + 0.06), 0.02, 0.18]));
    parts.push(box([0.12, tall + 0.3, 0.09], curtain, [side * (wide / 2 - 0.2), 0.02, 0.2], [0, 0, side * 0.03]));
    parts.push(box([0.46, 0.08, 0.1], BRASS, [side * (wide / 2 + 0.04), -0.2, 0.2]));
  }
  // a pot on the sill
  parts.push(cyl(0.1, 0.08, 0.14, 7, "#b5483c", [-0.5, -tall / 2 - 0.04, 0.2]));
  parts.push(cone(0.14, 0.3, 6, "#27805e", [-0.5, -tall / 2 + 0.18, 0.2]));
  return merged(parts);
}

/** The size of a window's pane, which is drawn glowing behind the frame. */
export const PANE: [number, number] = [1.6, 1.4];

/** A lantern on an iron bracket. Its light is drawn separately, `SCONCE_REACH` out from the wall. */
export function sconceShape(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  parts.push(box([0.12, 0.56, 0.08], IRON, [0, 0, 0.04]));
  parts.push(box([0.07, 0.07, 0.46], IRON, [0, 0.2, 0.26]));
  parts.push(box([0.05, 0.36, 0.05], IRON, [0, 0.04, 0.3], [0.9, 0, 0]));
  parts.push(cone(0.2, 0.16, 4, IRON, [0, 0.12, SCONCE_REACH], [0, Math.PI / 4, 0]));
  for (let bar = 0; bar < 4; bar++) {
    const angle = (bar / 4) * Math.PI * 2 + Math.PI / 4;
    parts.push(cyl(0.014, 0.014, 0.34, 4, IRON, [Math.sin(angle) * 0.15, -0.13, SCONCE_REACH + Math.cos(angle) * 0.15]));
  }
  parts.push(box([0.3, 0.05, 0.3], IRON, [0, -0.31, SCONCE_REACH]));
  return merged(parts);
}

export const SCONCE_REACH = 0.46;

/** A framed picture of the hills. */
export function pictureShape(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  parts.push(box([1.3, 1, 0.08], DARK_WOOD, [0, 0, 0.04]));
  parts.push(box([1.12, 0.82, 0.02], "#2c4f8a", [0, 0, 0.09]));
  parts.push(box([1.12, 0.26, 0.02], "#dfeaf8", [0, -0.28, 0.1]));
  parts.push(cone(0.36, 0.5, 3, "#8fb4e6", [-0.22, -0.02, 0.1], [0, Math.PI / 6, 0]));
  parts.push(cone(0.28, 0.36, 3, "#b9d3f5", [0.24, -0.08, 0.105], [0, Math.PI / 6, 0]));
  parts.push(cyl(0.08, 0.08, 0.02, 10, "#fff1c9", [0.34, 0.24, 0.1], [Math.PI / 2, 0, 0]));
  return merged(parts);
}

/** A snowboard leant against the wall, standing on the floor: its foot is the origin. */
export function boardShape(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const lean: Vec3 = [-0.16, 0, 0.12];
  parts.push(box([0.46, 2.5, 0.06], "#ff5d8f", [0.14, 1.24, 0.24], lean));
  parts.push(box([0.47, 0.2, 0.07], "#ffd166", [0.2, 1.78, 0.16], lean));
  parts.push(box([0.47, 0.2, 0.07], "#ffd166", [0.08, 0.72, 0.33], lean));
  parts.push(box([0.3, 0.26, 0.12], IRON, [0.17, 1.5, 0.23], lean));
  parts.push(box([0.3, 0.26, 0.12], IRON, [0.11, 1, 0.31], lean));
  return merged(parts);
}

/** A row of pegs with a scarf and a beanie on them. */
export function pegsShape(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  parts.push(box([1.5, 0.16, 0.06], WOOD, [0, 0, 0.03]));
  for (const x of [-0.5, 0, 0.5]) parts.push(cyl(0.035, 0.035, 0.2, 6, DARK_WOOD, [x, 0, 0.13], [Math.PI / 2, 0, 0]));
  parts.push(box([0.2, 1.05, 0.08], "#e5484d", [-0.5, -0.5, 0.17]));
  parts.push(box([0.2, 0.75, 0.08], "#e5484d", [-0.36, -0.36, 0.2], [0, 0, 0.12]));
  for (const y of [-0.3, -0.7]) parts.push(box([0.21, 0.08, 0.085], SNOW, [-0.5, y, 0.172]));
  parts.push(ball(0.22, "#ff8a5b", [0.5, -0.12, 0.2], [1, 0.95, 0.8]));
  parts.push(ball(0.08, "#ffd9c7", [0.5, -0.34, 0.2]));
  return merged(parts);
}

// ---------- outside ----------

/** A mound of snow: a ball squashed nearly flat, round enough that its edge does not show. */
const mound = (colour: string, at: Vec3, scale: Vec3) =>
  part(new THREE.SphereGeometry(1, 20, 10), colour, at, undefined, scale, true);

/**
 * The snow round the den: the field, the drifts blown against the wall, the path trodden to
 * the door, and a few things left out in the yard. Nothing here stands tall, because the room
 * is looked into from every side and whatever is nearest the camera would be in the way.
 */
export function groundShape(radius: number, thick: number): THREE.BufferGeometry {
  const random = scatter(radius * 1000 + 17);
  const parts: THREE.BufferGeometry[] = [];
  const wall = radius + thick;
  /** A point `out` metres from the middle of the room, at `angle` round from the door. */
  const round = (angle: number, out: number, up = 0): Vec3 => [Math.sin(angle) * out, up, Math.cos(angle) * out];
  const nearDoor = (angle: number, within: number) => Math.abs(Math.atan2(Math.sin(angle), Math.cos(angle))) < within;
  parts.push(part(new THREE.CircleGeometry(110, 48), "#d3dff2", [0, -0.06, 0], [-Math.PI / 2, 0, 0], undefined, true));
  // drifts against the wall, leaving the doorway clear
  const count = Math.round((Math.PI * 2 * (wall + 0.9)) / 1.25);
  for (let index = 0; index < count; index++) {
    const angle = (index / count) * Math.PI * 2;
    if (nearDoor(angle, 0.42)) continue;
    parts.push(
      mound("#e6eefa", round(angle, wall + 0.75 + random() * 0.35, -0.08), [0.85 + random() * 0.4, 0.4 + random() * 0.22, 0.85 + random() * 0.3]),
    );
  }
  // long low swells further out
  for (let index = 0; index < 18; index++) {
    const angle = random() * Math.PI * 2;
    if (nearDoor(angle, 0.3)) continue;
    parts.push(
      mound("#dde7f6", round(angle, radius + 4 + random() * 16, -0.12), [2.4 + random() * 3, 0.32 + random() * 0.3, 1.8 + random() * 2.2]),
    );
  }
  // the path to the door: trodden snow, with a board laid every stride
  parts.push(box([2.3, 0.04, 18], "#c5d2e8", [0, -0.04, wall + 9]));
  for (let step = 0; step < 8; step++) {
    parts.push(
      box([1.5, 0.06, 0.42], step % 2 ? PALE_WOOD : "#a97c52", [(random() - 0.5) * 0.2, 0, wall + 0.9 + step * 1.25], [0, (random() - 0.5) * 0.2, 0]),
    );
  }
  for (let step = 0; step < 8; step++) {
    for (const side of [-1, 1]) {
      parts.push(mound("#e6eefa", [side * (1.55 + random() * 0.25), -0.06, wall + 1 + step * 2 + random()], [0.5, 0.26, 0.8]));
    }
  }
  // bushes with snow on them
  for (let index = 0; index < 9; index++) {
    const angle = 0.5 + random() * (Math.PI * 2 - 1);
    const out = wall + 2.4 + random() * 5.5;
    const size = 0.34 + random() * 0.2;
    parts.push(ball(size, "#1f5c4a", round(angle, out, size * 0.6), [1.2, 0.8, 1.2]));
    parts.push(ball(size * 0.9, SNOW, round(angle, out, size * 1.05), [1.15, 0.45, 1.15]));
  }
  for (let index = 0; index < 6; index++) {
    const angle = random() * Math.PI * 2;
    parts.push(
      box(
        [0.5 + random() * 0.5, 0.3 + random() * 0.25, 0.45 + random() * 0.4],
        STONES[index % STONES.length],
        round(angle, wall + 2.8 + random() * 7, 0.1),
        [random() * 0.3, random() * 3, random() * 0.3],
      ),
    );
  }
  // firewood stacked against the wall: three logs, two, then one
  const pile = 1.22;
  [3, 2, 1].forEach((logs, row) => {
    for (let log = 0; log < logs; log++) {
      const out = wall + 0.55 + (log - (logs - 1) / 2) * 0.36;
      parts.push(cyl(0.17, 0.17, 1.5, 7, log % 2 ? "#7a5539" : "#6b4a34", round(pile, out, 0.17 + row * 0.3), [0, pile, Math.PI / 2]));
    }
  });
  parts.push(mound(SNOW, round(pile, wall + 0.55, 0.88), [0.8, 0.12, 0.45]));
  // a chopping block with the axe left in it
  const block = round(0.78, wall + 2.7);
  parts.push(cyl(0.38, 0.42, 0.5, 9, WOOD, [block[0], 0.25, block[2]]));
  parts.push(cyl(0.035, 0.035, 0.9, 5, PALE_WOOD, [block[0] + 0.12, 0.82, block[2]], [0, 0, -0.5]));
  parts.push(box([0.3, 0.2, 0.06], IRON, [block[0] - 0.08, 0.56, block[2]], [0, 0, -0.5]));
  // a sled, pulled up on the other side
  const sled = round(-1.25, wall + 2.4);
  const sledParts: THREE.BufferGeometry[] = [];
  for (const side of [-0.34, 0.34]) {
    sledParts.push(box([0.07, 0.07, 1.8], DARK_WOOD, [side, 0.05, 0]));
    sledParts.push(box([0.07, 0.3, 0.07], DARK_WOOD, [side, 0.19, 0.6]));
    sledParts.push(box([0.07, 0.3, 0.07], DARK_WOOD, [side, 0.19, -0.6]));
  }
  for (let slat = 0; slat < 5; slat++) {
    sledParts.push(box([0.86, 0.05, 0.24], slat % 2 ? "#e5484d" : "#c2573f", [0, 0.36, -0.62 + slat * 0.31]));
  }
  const whole = merged(sledParts);
  whole.rotateY(0.6);
  whole.translate(sled[0], 0, sled[2]);
  parts.push(whole);
  // the post box at the end of the path
  parts.push(box([0.12, 1.1, 0.12], DARK_WOOD, [1.75, 0.55, wall + 2.4]));
  parts.push(box([0.5, 0.34, 0.34], "#4da2ff", [1.75, 1.22, wall + 2.4]));
  parts.push(mound(SNOW, [1.75, 1.4, wall + 2.4], [0.3, 0.08, 0.22]));
  parts.push(box([0.04, 0.26, 0.14], "#e5484d", [2.02, 1.34, wall + 2.4]));
  return merged(parts);
}

/**
 * Pines, standing well back from the den. They are far enough off that the camera, which
 * circles the room, is never behind one.
 */
export function pinesShape(radius: number): THREE.BufferGeometry {
  const random = scatter(radius * 977 + 5);
  const parts: THREE.BufferGeometry[] = [];
  for (let index = 0; index < 22; index++) {
    const angle = (index / 22) * Math.PI * 2 + random() * 0.2;
    const out = radius + 21 + random() * 24;
    const tall = 4.5 + random() * 4.5;
    const x = Math.sin(angle) * out;
    const z = Math.cos(angle) * out;
    parts.push(cyl(0.22, 0.3, tall * 0.3, 6, "#4a3526", [x, tall * 0.15, z]));
    for (let tier = 0; tier < 3; tier++) {
      const wide = tall * (0.34 - tier * 0.08);
      const at = tall * (0.36 + tier * 0.22);
      parts.push(cone(wide, tall * 0.42, 7, tier % 2 ? "#17574a" : "#125046", [x, at, z]));
      parts.push(cone(wide * 0.62, tall * 0.16, 7, "#e6f0fc", [x, at + tall * 0.15, z]));
    }
  }
  return merged(parts);
}
