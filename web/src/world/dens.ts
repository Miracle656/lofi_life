/**
 * The four dens a yeti can live in, from a hollow in a snowdrift up to a lodge under the ice.
 *
 * Each is a few layers of merged shapes, so a street full of them costs a handful of draw
 * calls. Every den faces +z with its base at the origin and fits inside the same round
 * footprint, so anything built round one den fits round them all.
 */
import * as THREE from "three";
import { DARK_WOOD, ICE, SNOW, STONE, WOOD } from "./buildings";
import { ICE_GLOW, LIT, PAINTED, joined, merged, part, type Layer, type Vec3 } from "./instanced";

const DARK = "#0c1a36";
const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
const cyl = (top: number, bottom: number, height: number, sides: number) =>
  new THREE.CylinderGeometry(top, bottom, height, sides);
const cone = (radius: number, height: number, sides: number) => new THREE.ConeGeometry(radius, height, sides);
const sphere = (radius: number, around = 12, up = 9) => new THREE.SphereGeometry(radius, around, up);

/** A signpost stands by every door, with a lantern on top. */
const SIGN: Vec3 = [3.4, 0, 4.9];
const signpost = () => [
  part(cyl(0.07, 0.07, 1.5, 5), DARK_WOOD, [SIGN[0], 0.75, SIGN[2]]),
  part(box(1.1, 0.5, 0.08), WOOD, [SIGN[0], 1.4, SIGN[2]]),
  part(box(1.2, 0.1, 0.2), SNOW, [SIGN[0], 1.7, SIGN[2]]),
];
const signLamp = () => sphere(0.2, 8, 6).translate(SIGN[0], 2, SIGN[2]);

/**
 * A dome built of snow blocks. Each block is one flat face in one of a few close shades of
 * white, which is what makes it read as an igloo and not as a smooth ball.
 */
function blockDome(radius: number, around: number, up: number, shades: string[]): THREE.BufferGeometry {
  const dome = new THREE.SphereGeometry(radius, around, up, 0, Math.PI * 2, 0, Math.PI / 2).toNonIndexed();
  const position = dome.getAttribute("position");
  const normals = new Float32Array(position.count * 3);
  const colours = new Float32Array(position.count * 3);
  const [a, b, c, face, whole] = [0, 1, 2, 3, 4].map(() => new THREE.Vector3());
  const tint = new THREE.Color();
  let vertex = 0;
  for (let row = 0; row < up; row++) {
    for (let column = 0; column < around; column++) {
      // The blocks round the very top come to a point, so they are one triangle and not two.
      const triangles = row === 0 ? 1 : 2;
      whole.set(0, 0, 0);
      for (let index = 0; index < triangles; index++) {
        a.fromBufferAttribute(position, vertex + index * 3);
        b.fromBufferAttribute(position, vertex + index * 3 + 1);
        c.fromBufferAttribute(position, vertex + index * 3 + 2);
        whole.add(face.subVectors(b, a).cross(c.sub(a)));
      }
      whole.normalize();
      tint.set(shades[(row * 7 + column * 13 + ((row * column) % 5)) % shades.length]);
      for (let corner = 0; corner < triangles * 3; corner++) {
        whole.toArray(normals, (vertex + corner) * 3);
        tint.toArray(colours, (vertex + corner) * 3);
      }
      vertex += triangles * 3;
    }
  }
  dome.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
  dome.setAttribute("color", new THREE.BufferAttribute(colours, 3));
  dome.deleteAttribute("uv");
  return dome;
}

/**
 * Tier 0: a hollow dug into a snowdrift. It is the humblest den, but it is plainly somebody's
 * home: a timber doorway, a light on inside, a stovepipe through the snow and a shovel by the door.
 */
function snowbank(): Layer[] {
  return [
    {
      material: PAINTED,
      shadow: true,
      shape: merged([
        part(sphere(2.6, 18, 12), SNOW, [0, 0.1, -0.2], undefined, [1.15, 0.62, 1], true),
        part(sphere(1.6, 14, 10), "#e9f2fd", [-2.1, 0.05, -1], undefined, [1.15, 0.5, 1], true),
        part(sphere(1.3, 12, 8), SNOW, [2.2, 0.05, -0.8], undefined, [1.2, 0.5, 1], true),
        // the doorway: a timber frame set into the drift, dark inside
        part(box(1.2, 1.25, 0.9), DARK, [0, 0.62, 1.9]),
        part(box(0.18, 1.35, 0.2), DARK_WOOD, [-0.68, 0.67, 2.36]),
        part(box(0.18, 1.35, 0.2), DARK_WOOD, [0.68, 0.67, 2.36]),
        part(box(1.7, 0.18, 0.26), DARK_WOOD, [0, 1.42, 2.36]),
        // snow lying on the lintel and banked up either side of the door
        part(sphere(0.95, 12, 8), SNOW, [0, 1.5, 2.1], undefined, [1.05, 0.28, 0.6], true),
        part(sphere(0.8, 12, 8), SNOW, [-1.15, 0.1, 2.05], undefined, [0.8, 1, 0.8], true),
        part(sphere(0.8, 12, 8), SNOW, [1.15, 0.1, 2.05], undefined, [0.8, 1, 0.8], true),
        part(box(1.5, 0.1, 0.8), "#7a5a3c", [0, 0.06, 2.95]),
        // a stovepipe up through the snow
        part(cyl(0.1, 0.1, 0.9, 6), "#2a3040", [-0.9, 1.85, -0.5]),
        part(cyl(0.18, 0.1, 0.12, 6), "#1d2230", [-0.9, 2.34, -0.5]),
        // a shovel left standing by the door
        part(cyl(0.04, 0.04, 1.3, 5), DARK_WOOD, [2.3, 0.7, 1.9], [0, 0, -0.12]),
        part(box(0.3, 0.06, 0.06), DARK_WOOD, [2.38, 1.34, 1.9], [0, 0, -0.12]),
        part(box(0.32, 0.36, 0.05), "#9db3d2", [2.24, 0.16, 1.9], [0, 0, -0.12]),
        ...signpost(),
      ]),
    },
    { material: LIT, shape: joined([signLamp(), box(0.8, 0.7, 0.06).translate(0, 0.42, 2.37)]) },
  ];
}

/** Tier 1: an igloo of snow blocks, with a tunnel for a door and a window either side. */
function snowHut(): Layer[] {
  return [
    {
      material: PAINTED,
      shadow: true,
      shape: merged([
        blockDome(3.2, 18, 6, ["#f4faff", "#e7f0fc", "#dbe8f8", "#f4faff"]),
        // snow drifted up round the foot of the wall
        part(new THREE.TorusGeometry(3.2, 0.36, 6, 22), SNOW, [0, 0, 0], [Math.PI / 2, 0, 0], undefined, true),
        // the tunnel in
        part(cyl(1.15, 1.15, 2.3, 10), "#e6eef9", [0, 0, 3.05], [Math.PI / 2, 0, 0]),
        part(new THREE.TorusGeometry(1.05, 0.24, 6, 12, Math.PI), "#f4faff", [0, 0.05, 4.2]),
        part(sphere(0.86), DARK, [0, 0.42, 4.14], undefined, [1, 1.1, 0.22], true),
        part(cyl(0.22, 0.28, 0.3, 6), "#dfe8f5", [0, 3.22, 0]),
        ...signpost(),
      ]),
    },
    {
      material: LIT,
      shape: joined([
        signLamp(),
        sphere(0.5, 10, 8).scale(1, 0.85, 0.14).translate(0, 0.36, 4.3),
        sphere(0.32, 10, 8).translate(2.25, 1.5, 1.6),
        sphere(0.32, 10, 8).translate(-2.25, 1.5, 1.6),
      ]),
    },
  ];
}

/** Tier 2: a cave in a snow-capped crag, hung with icicles. */
function iceCave(): Layer[] {
  const rock = (radius: number, colour: string, at: Vec3, scale: Vec3, turn: Vec3) =>
    part(new THREE.IcosahedronGeometry(radius, 0), colour, at, turn, scale);
  const icicles = [-1.1, -0.55, 0, 0.5, 1.05].map((x, index) => {
    const length = 0.55 + (index % 2) * 0.35 + (index === 2 ? 0.25 : 0);
    return part(cone(0.16, length, 5), ICE, [x, 2.5 - length / 2 - Math.abs(x) * 0.28, 2.72], [Math.PI, 0, 0]);
  });
  const crystal = (radius: number, height: number, at: Vec3, lean: number) =>
    cone(radius, height, 5).rotateZ(lean).translate(...at);
  return [
    {
      material: PAINTED,
      shadow: true,
      shape: merged([
        rock(2.9, "#5c7396", [0, 1.5, -0.5], [1.3, 1.05, 1.05], [0.3, 0.5, 0]),
        rock(1.9, "#4f6687", [-2.3, 0.9, 0.3], [1, 1.1, 1], [0, 1.1, 0.4]),
        rock(1.7, "#66809f", [2.4, 0.8, 0.1], [1, 1, 1], [0.6, 0.2, 0]),
        part(sphere(1.5), DARK, [0, 0.85, 2.05], undefined, [1, 1.15, 0.5], true),
        ...icicles,
        part(sphere(3, 14, 10), SNOW, [0, 3.95, -0.5], undefined, [1.25, 0.32, 1.05], true),
        part(sphere(1.6, 12, 8), SNOW, [-2.3, 2.7, 0.3], undefined, [1.1, 0.3, 1], true),
        part(sphere(1.5, 12, 8), SNOW, [2.4, 2.35, 0.1], undefined, [1.1, 0.3, 1], true),
        ...signpost(),
      ]),
    },
    {
      material: ICE_GLOW,
      shape: joined([
        crystal(0.34, 1.9, [-3.2, 0.95, 2.3], 0.25),
        crystal(0.26, 1.4, [3.3, 0.7, 2.2], -0.3),
        crystal(0.2, 0.9, [2.7, 0.45, 2.8], 0.1),
      ]),
    },
    { material: LIT, shape: joined([signLamp(), sphere(0.55, 10, 8).scale(1, 0.75, 0.12).translate(0, 0.5, 2.86)]) },
  ];
}

/** Tier 3: a timber lodge with a steep roof of snow, built against spires of glacier ice. */
function glacierLodge(): Layer[] {
  const rise = 2.45;
  const span = 3.2;
  const pitch = Math.atan2(rise, span);
  const slab = Math.hypot(span, rise) + 0.25;
  const wall = "#8fcdf2";
  const spire = (radius: number, height: number, x: number, z: number) =>
    cyl(0, radius, height, 6).translate(x, height / 2, z);
  return [
    {
      material: PAINTED,
      shadow: true,
      shape: merged([
        part(box(6, 0.4, 5), STONE, [0, 0.2, -0.3]),
        part(box(5.4, 2.8, 4.2), wall, [0, 1.8, -0.3]),
        // the gable: a three-sided prism laid on its side, under the roof
        part(cyl(1, 1, 4.1, 3).rotateX(-Math.PI / 2), wall, [0, 3.85, -0.3], undefined, [3.55, 1.6, 1]),
        // timber frame
        ...[-2.7, 2.7].flatMap((x) => [-2.4, 1.8].map((z) => part(box(0.3, 2.8, 0.3), DARK_WOOD, [x, 1.8, z]))),
        part(box(5.9, 0.25, 0.3), DARK_WOOD, [0, 3.2, 1.85]),
        // the roof
        part(box(slab, 0.3, 5.1), SNOW, [-span / 2 - 0.02, 3.05 + rise / 2 + 0.06, -0.3], [0, 0, pitch]),
        part(box(slab, 0.3, 5.1), SNOW, [span / 2 + 0.02, 3.05 + rise / 2 + 0.06, -0.3], [0, 0, -pitch]),
        part(box(0.3, 0.3, 5.3), DARK_WOOD, [0, 3.05 + rise + 0.14, -0.3]),
        // the door, with its steps
        part(box(1.9, 2.5, 0.12), DARK_WOOD, [0, 1.65, 1.82]),
        part(box(1.5, 2.2, 0.14), "#6b3f2a", [0, 1.5, 1.86]),
        part(box(0.06, 2.2, 0.16), DARK_WOOD, [0, 1.5, 1.87]),
        part(box(2.4, 0.2, 0.8), STONE, [0, 0.1, 2.5]),
        // window frames
        part(box(1.3, 1.7, 0.1), DARK_WOOD, [-1.75, 2, 1.8]),
        part(box(1.3, 1.7, 0.1), DARK_WOOD, [1.75, 2, 1.8]),
        ...signpost(),
      ]),
    },
    {
      material: ICE_GLOW,
      shape: joined([
        spire(1, 7.6, 0, -2.4),
        spire(0.8, 5.4, -3, -2),
        spire(0.7, 4.2, 3.1, -1.8),
        spire(0.5, 2.8, 3.5, 0.2),
        spire(0.45, 2.4, -3.5, 0.4),
      ]),
    },
    {
      material: LIT,
      shape: joined([
        signLamp(),
        box(0.95, 1.35, 0.1).translate(-1.75, 2, 1.84),
        box(0.95, 1.35, 0.1).translate(1.75, 2, 1.84),
        sphere(0.42, 10, 8).scale(1, 1, 0.2).translate(0, 4.25, 1.78),
      ]),
    },
  ];
}

let dens: Layer[][] | undefined;
/** The layers of each tier of den. Built the first time a town is drawn, then shared. */
export function denLayers(): Layer[][] {
  dens ??= [snowbank(), snowHut(), iceCave(), glacierLodge()];
  return dens;
}

/** How high above the ground each tier's name floats. */
export const DEN_LABEL_HEIGHT = [3, 4.6, 6.4, 8.9];
