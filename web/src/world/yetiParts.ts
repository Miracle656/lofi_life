/**
 * The pieces a yeti is built from. Everything here is made in code, once, and shared by every
 * yeti on screen: the shaggy fur shapes, the hands, feet and ears, the painted face, and the
 * ink outline.
 *
 * The look follows Lofi: a tall, lanky body in flat colour, its fur drawn as an outline of
 * small teeth, with a thick dark line round everything.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { FACE_SIZE, faceLayers, type Expression } from "../game/face";
import { INK, SKINS } from "../game/palette";

export type Detail = "full" | "lite";

/**
 * Where the parts join, in model units. The yeti stands on y = 0, faces +z, and is about four
 * units tall: a little under five heads, with legs that are close to half of it.
 */
export const BODY = {
  hipX: 0.2,
  /** Hip to knee, knee to ankle, and ankle to the ground: together, the height of the hip. */
  hipY: 1.74,
  thigh: 0.84,
  shin: 0.76,
  ankle: 0.14,
  /** How far each leg leans outward, and each foot turns outward, in radians. */
  legSplay: 0.07,
  footTurn: 0.3,
  /** Where the chest bends and turns against the hips. */
  waistY: 1.95,
  torsoTop: 3.08,
  torsoLength: 1.52,
  shoulderX: 0.47,
  shoulderY: 2.8,
  /** Shoulder to elbow, and elbow to wrist. */
  upperArm: 0.6,
  forearm: 0.58,
  /** How far each piece of a limb runs past its joint, so a bent knee or elbow shows no gap. */
  overlap: 0.06,
} as const;

/** The middle of the head. */
export const HEAD_AT: [number, number, number] = [0, 3.44, 0.07];
/**
 * The head is a rounded box rather than a ball: `a`, `b` and `c` are its half-sizes, and the
 * two powers say how square it is across and up (1 would be a plain ellipsoid).
 */
export const HEAD = { a: 0.38, b: 0.39, c: 0.36, across: 0.72, up: 0.8 } as const;
/**
 * The part of the head the face covers: how far it reaches to each side, up and down, as
 * fractions of the head's half-width and half-height.
 */
const FACE = { side: 0.82, above: 0.63, below: 0.8 } as const;

// ---------- small helpers ----------

/** A shape, as a point for every place down its length (`t`, 0 to 1) and round it (`turn`, 0 to 1). */
export type Surface = (t: number, turn: number) => [number, number, number];

/** A repeatable source of random numbers, so every yeti's fur is cut the same way. */
function randomFrom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = state;
    mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

/** A smooth hump: 1 at zero, falling away either side. */
const bump = (offset: number) => Math.exp(-offset * offset);

/** A power that keeps the sign, for drawing rounded boxes. */
const spow = (value: number, power: number) => Math.sign(value) * Math.abs(value) ** power;

/** Read a width off a list of [position, width] points, easing from one to the next. */
function along(points: readonly (readonly [number, number])[], t: number): number {
  if (t <= points[0][0]) return points[0][1];
  for (let index = 1; index < points.length; index++) {
    const [t1, width1] = points[index];
    if (t <= t1) {
      const [t0, width0] = points[index - 1];
      const ease = 0.5 - 0.5 * Math.cos(((t - t0) / (t1 - t0)) * Math.PI);
      return width0 + (width1 - width0) * ease;
    }
  }
  return points[points.length - 1][1];
}

function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const merged = mergeGeometries(parts);
  if (!merged) throw new Error("Could not merge the parts of a yeti");
  parts.forEach((part) => part.dispose());
  return merged;
}

// ---------- shapes ----------

/**
 * A piece of a limb, or the torso: a tube that hangs down from the origin, `length` long,
 * with the given half-widths along it. `depth` flattens it front to back, and `square` below
 * 1 squares off its cross-section.
 */
export function limb(
  length: number,
  widths: readonly (readonly [number, number])[],
  depth = 1,
  square = 1,
): Surface {
  return (t, turn) => {
    if (t <= 0) return [0, 0, 0];
    if (t >= 1) return [0, -length, 0];
    const width = along(widths, t);
    const angle = turn * Math.PI * 2;
    return [spow(Math.cos(angle), square) * width, -t * length, spow(Math.sin(angle), square) * width * depth];
  };
}

/** A point on the head, by angle above the middle and angle round from the right ear. */
function headPoint(above: number, round: number, target: THREE.Vector3): THREE.Vector3 {
  const ring = Math.cos(above) ** HEAD.up;
  return target.set(
    HEAD.a * ring * spow(Math.cos(round), HEAD.across),
    HEAD.b * spow(Math.sin(above), HEAD.up),
    HEAD.c * ring * spow(Math.sin(round), HEAD.across),
  );
}

const scratch = new THREE.Vector3();
const head: Surface = (t, turn) => {
  headPoint((0.5 - t) * Math.PI, turn * Math.PI * 2, scratch);
  return [scratch.x, scratch.y, scratch.z];
};

/** Fur stands up everywhere on the head except under the face, and lies flatter on top. */
function headFur(t: number, turn: number): number {
  const above = (0.5 - t) * Math.PI;
  const round = turn * Math.PI * 2;
  // Shorter on the crown, longest round the jaw.
  const flatter = (above > 0.95 ? 0.55 : 1) * (1 + 0.9 * bump((above + 0.55) / 0.32));
  // The back half of the head has no face on it.
  if (Math.sin(round) <= 0) return flatter;
  const across = Math.abs(Math.cos(round)) ** HEAD.across;
  const up = spow(Math.sin(above), HEAD.up);
  // How far outside the face this point is. Negative means under the face.
  const outside = Math.max(across - FACE.side, up - FACE.above, -FACE.below - up);
  return THREE.MathUtils.clamp((outside - 0.03) / 0.12, 0, 1) * flatter;
}

export type Fur = {
  /** Rings from top to bottom, and points round each ring. */
  rows: number;
  columns: number;
  /** How far a tuft stands out from the body, and how far its tip hangs down. */
  tuft: number;
  droop: number;
  seed: number;
  /** Scales the tufts from place to place. 0 leaves the surface smooth there. */
  mask?: (t: number, turn: number) => number;
};

/**
 * Wrap a surface in shaggy fur.
 *
 * The surface is covered in a net of triangles, and every other ring of the net is pulled
 * outward and downward by a random amount. Seen edge-on that gives the body an outline of
 * small teeth, as in the cartoon.
 *
 * The normals are taken from the smooth shape, before the tufts are raised. Light then falls
 * on the fur as if it were smooth, so the inside of the outline stays flat and clean.
 */
export function furry(surface: Surface, fur: Fur): THREE.BufferGeometry {
  const { rows, columns } = fur;
  const points: THREE.Vector3[] = [];
  const places: { t: number; turn: number; tip: boolean }[] = [];
  const add = (t: number, turn: number, tip: boolean) => {
    points.push(new THREE.Vector3(...surface(t, turn)));
    places.push({ t, turn, tip });
  };

  add(0, 0, false);
  for (let row = 1; row < rows; row++) {
    // Odd rings are shifted half a step round, and are the ones raised into tufts.
    const odd = row % 2 === 1;
    for (let column = 0; column < columns; column++) {
      add(row / rows, (column + (odd ? 0.5 : 0)) / columns, odd);
    }
  }
  add(1, 0, false);
  const top = 0;
  const bottom = points.length - 1;
  const at = (row: number, column: number) => 1 + (row - 1) * columns + (((column % columns) + columns) % columns);

  // The middle of each ring, to tell which side of a triangle faces out.
  const centres: THREE.Vector3[] = [points[top]];
  for (let row = 1; row < rows; row++) {
    const centre = new THREE.Vector3();
    for (let column = 0; column < columns; column++) centre.add(points[at(row, column)]);
    centres.push(centre.divideScalar(columns));
  }
  centres.push(points[bottom]);

  const indices: number[] = [];
  const first = new THREE.Vector3();
  const second = new THREE.Vector3();
  const outward = new THREE.Vector3();
  const triangle = (a: number, b: number, c: number, inside: THREE.Vector3) => {
    first.subVectors(points[b], points[a]);
    second.subVectors(points[c], points[a]);
    outward.copy(points[a]).add(points[b]).add(points[c]).divideScalar(3).sub(inside);
    if (first.cross(second).dot(outward) >= 0) indices.push(a, b, c);
    else indices.push(a, c, b);
  };

  for (let column = 0; column < columns; column++) {
    triangle(top, at(1, column), at(1, column + 1), centres[2]);
    triangle(bottom, at(rows - 1, column + 1), at(rows - 1, column), centres[rows - 2]);
  }
  const inside = new THREE.Vector3();
  for (let row = 1; row < rows - 1; row++) {
    inside.addVectors(centres[row], centres[row + 1]).multiplyScalar(0.5);
    for (let column = 0; column < columns; column++) {
      if (row % 2 === 0) {
        triangle(at(row, column), at(row + 1, column), at(row, column + 1), inside);
        triangle(at(row, column + 1), at(row + 1, column), at(row + 1, column + 1), inside);
      } else {
        triangle(at(row, column), at(row + 1, column), at(row + 1, column + 1), inside);
        triangle(at(row, column), at(row + 1, column + 1), at(row, column + 1), inside);
      }
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(
      points.flatMap((point) => [point.x, point.y, point.z]),
      3,
    ),
  );
  geometry.setIndex(indices);
  geometry.computeVertexNormals();

  const position = geometry.getAttribute("position");
  const normal = geometry.getAttribute("normal");
  const next = randomFrom(fur.seed);
  places.forEach((place, index) => {
    // Roll for every point, so the pattern does not depend on the mask.
    const roll = next();
    if (!place.tip || fur.tuft <= 0) return;
    const size = fur.tuft * (0.45 + 0.9 * roll) * (fur.mask ? fur.mask(place.t, place.turn) : 1);
    position.setXYZ(
      index,
      position.getX(index) + normal.getX(index) * size,
      position.getY(index) + normal.getY(index) * size - fur.droop * (size / fur.tuft),
      position.getZ(index) + normal.getZ(index) * size,
    );
  });
  return geometry;
}

/**
 * How far each part of the face stands out from the head: the lips most, then the nose, with
 * a slight ridge at the brow. `u` runs left to right and `v` bottom to top, both 0 to 1.
 */
function relief(u: number, v: number): number {
  const aside = u - 0.5;
  return (
    0.04 * bump(aside / 0.42) * bump((v - 0.3) / 0.12) +
    0.03 * bump(aside / 0.1) * bump((v - 0.48) / 0.07) +
    0.012 * bump(aside / 0.5) * bump((v - 0.84) / 0.09)
  );
}

/**
 * The face: a patch that lies just over the front of the head and carries the painted
 * texture. Outside the outline of the face the texture is clear, so the fur shows round it.
 */
function facePatch(steps: number): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const point = new THREE.Vector3();
  const outward = new THREE.Vector3();
  for (let row = 0; row <= steps; row++) {
    const v = row / steps;
    // Step evenly up the head and across it, and work back to the angles that land there.
    // Seen from the front the painting then keeps its proportions.
    const above = Math.asin(spow(-FACE.below + v * (FACE.above + FACE.below), 1 / HEAD.up));
    for (let column = 0; column <= steps; column++) {
      const u = column / steps;
      // u = 0 is the left of the picture, which is the yeti's right: the -x side.
      const round = Math.acos(spow((u * 2 - 1) * FACE.side, 1 / HEAD.across));
      headPoint(above, round, point);
      outward.set(point.x / HEAD.a ** 2, point.y / HEAD.b ** 2, point.z / HEAD.c ** 2).normalize();
      point.addScaledVector(outward, 0.014 + relief(u, v));
      positions.push(point.x, point.y, point.z);
      uvs.push(u, v);
    }
  }
  for (let row = 0; row < steps; row++) {
    for (let column = 0; column < steps; column++) {
      const a = row * (steps + 1) + column;
      const b = a + 1;
      const c = a + steps + 1;
      const d = c + 1;
      indices.push(a, b, d, a, d, c);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/** A loose fist for the yeti's left side (+x): a palm, four knuckles, and a thumb toward the body. */
function fist(round: number): THREE.BufferGeometry {
  const palm = new THREE.SphereGeometry(0.15, round, Math.max(6, round - 2));
  palm.scale(0.95, 1.05, 0.82);
  const parts = [palm];
  [-0.085, -0.03, 0.028, 0.082].forEach((x, index) => {
    const knuckle = new THREE.SphereGeometry(0.052, 8, 6);
    knuckle.translate(x, -0.098 - Math.abs(index - 1.5) * 0.006, 0.075);
    parts.push(knuckle);
  });
  const thumb = new THREE.SphereGeometry(0.058, 8, 6);
  thumb.scale(0.9, 1.3, 0.9);
  thumb.translate(-0.125, -0.02, 0.06);
  parts.push(thumb);
  const hand = merge(parts);
  hand.scale(1.15, 1.15, 1.15);
  return hand;
}

/** A foot for the yeti's left side (+x), standing on y = 0: a long sole and four toes, big toe inside. */
function foot(round: number): THREE.BufferGeometry {
  const sole = new THREE.SphereGeometry(0.2, round, Math.max(6, round - 4));
  sole.scale(0.8, 0.52, 1.5);
  sole.translate(0, 0.104, 0.1);
  const parts = [sole];
  const toes: [number, number, number][] = [
    [-0.108, 0.37, 0.072],
    [-0.035, 0.4, 0.064],
    [0.035, 0.395, 0.062],
    [0.105, 0.36, 0.056],
  ];
  for (const [x, z, size] of toes) {
    const toe = new THREE.SphereGeometry(size, 8, 6);
    toe.translate(x, size * 0.95, z);
    parts.push(toe);
  }
  const whole = merge(parts);
  whole.scale(1.22, 1.22, 1.22);
  return whole;
}

type Spike = { at: [number, number, number]; lean: [number, number]; height: number; width: number };

/** Spikes of hair. `lean` tips a spike forward (first number) and toward the yeti's right (second). */
function spikes(list: Spike[]): THREE.BufferGeometry {
  return merge(
    list.map((spike) => {
      const cone = new THREE.ConeGeometry(spike.width, spike.height, 5);
      // Sink the base a little into the head so no gap shows under it.
      cone.translate(0, spike.height / 2 - 0.04, 0);
      cone.rotateX(spike.lean[0]);
      cone.rotateZ(spike.lean[1]);
      cone.translate(...spike.at);
      return cone;
    }),
  );
}

/** Hair by style: Lofi's small tuft, a mohawk, nothing, and hair swept to one side. */
function hairStyles(): (THREE.BufferGeometry | null)[] {
  const point = new THREE.Vector3();
  const mohawk: Spike[] = [0.2, 0.26, 0.3, 0.27, 0.2].map((height, index) => {
    // Step over the top of the head from front to back along the middle.
    const over = THREE.MathUtils.degToRad(52 + index * 19);
    const forward = over < Math.PI / 2;
    headPoint(Math.PI / 2 - Math.abs(over - Math.PI / 2), forward ? Math.PI / 2 : -Math.PI / 2, point);
    return { at: [0, point.y, point.z], lean: [(Math.PI / 2 - over) * 0.7, 0], height, width: 0.075 };
  });
  return [
    spikes([
      { at: [-0.055, 0.395, 0.02], lean: [-0.15, 0.5], height: 0.15, width: 0.05 },
      { at: [0.005, 0.41, 0], lean: [-0.2, 0.12], height: 0.2, width: 0.055 },
      { at: [0.06, 0.405, 0.02], lean: [-0.1, -0.35], height: 0.14, width: 0.048 },
    ]),
    spikes(mohawk),
    null,
    spikes(
      [0.12, 0.04, -0.04, -0.12].map((x, index) => ({
        at: [x, 0.4 + (index === 1 || index === 2 ? 0.015 : 0), 0.03] as [number, number, number],
        lean: [0, 0.95 + index * 0.08] as [number, number],
        height: 0.24,
        width: 0.07,
      })),
    ),
  ];
}

// ---------- the finished set of parts ----------

export type Parts = {
  torso: THREE.BufferGeometry;
  head: THREE.BufferGeometry;
  /**
   * Each limb is two tubes. The upper one hangs from its joint and ends in a rounded stump a
   * little past the next joint; the lower one starts in a rounded stump a little before it.
   * The stumps sit inside each other, so the limb stays whole however far it bends.
   */
  upperArm: THREE.BufferGeometry;
  forearm: THREE.BufferGeometry;
  thigh: THREE.BufferGeometry;
  shin: THREE.BufferGeometry;
  /** Hand, foot and ear are made for the yeti's left side (+x) and mirrored for its right. */
  hand: THREE.BufferGeometry;
  foot: THREE.BufferGeometry;
  ear: THREE.BufferGeometry;
  earFold: THREE.BufferGeometry;
  face: THREE.BufferGeometry;
  hair: (THREE.BufferGeometry | null)[];
};

function build(fine: number): Parts {
  // Ring counts are kept even, so the last ring before each end is a ring of tufts and the
  // cuffs at the wrists and ankles come out ragged.
  const even = (count: number) => {
    const scaled = Math.max(8, Math.round(count * fine));
    return scaled % 2 === 0 ? scaled : scaled + 1;
  };
  const round = (count: number, least: number) => Math.max(least, Math.round(count * fine));

  const ear = new THREE.SphereGeometry(0.15, round(12, 8), round(8, 6));
  ear.scale(0.38, 1, 0.9);
  const earFold = new THREE.SphereGeometry(0.09, 10, 6);
  earFold.scale(0.25, 1, 0.9);
  earFold.translate(0.042, 0, 0.012);

  return {
    torso: furry(
      limb(
        BODY.torsoLength,
        [
          [0, 0.12],
          [0.05, 0.23],
          [0.11, 0.33],
          [0.2, 0.41],
          [0.32, 0.43],
          [0.56, 0.38],
          [0.8, 0.42],
          [0.93, 0.35],
          [1, 0.2],
        ],
        0.74,
        0.94,
      ),
      { rows: even(38), columns: round(22, 9), tuft: 0.042, droop: 0.034, seed: 11 },
    ),
    head: furry(head, {
      rows: even(24),
      columns: round(26, 10),
      tuft: 0.045,
      droop: 0.03,
      seed: 23,
      mask: headFur,
    }),
    upperArm: furry(
      limb(BODY.upperArm + BODY.overlap, [
        [0, 0.02],
        [0.1, 0.11],
        [0.24, 0.16],
        [0.78, 0.15],
        [0.92, 0.13],
        [1, 0.07],
      ]),
      { rows: even(16), columns: round(12, 6), tuft: 0.038, droop: 0.032, seed: 37 },
    ),
    forearm: furry(
      limb(BODY.forearm + BODY.overlap, [
        [0, 0.06],
        [0.1, 0.125],
        [0.22, 0.148],
        [0.7, 0.134],
        [1, 0.168],
      ]),
      { rows: even(16), columns: round(12, 6), tuft: 0.038, droop: 0.032, seed: 41 },
    ),
    thigh: furry(
      limb(BODY.thigh + BODY.overlap, [
        [0, 0.17],
        [0.14, 0.215],
        [0.74, 0.19],
        [0.91, 0.172],
        [1, 0.09],
      ]),
      { rows: even(22), columns: round(13, 6), tuft: 0.042, droop: 0.034, seed: 53 },
    ),
    shin: furry(
      limb(BODY.shin + BODY.overlap, [
        [0, 0.07],
        [0.08, 0.15],
        [0.18, 0.186],
        [0.5, 0.18],
        [0.84, 0.176],
        [1, 0.245],
      ]),
      { rows: even(22), columns: round(13, 6), tuft: 0.042, droop: 0.034, seed: 59 },
    ),
    hand: fist(round(12, 7)),
    foot: foot(round(14, 8)),
    ear,
    earFold,
    face: facePatch(round(20, 10)),
    hair: hairStyles(),
  };
}

const built: Partial<Record<Detail, Parts>> = {};

/** The shared parts, at full detail for a yeti seen up close or coarser for a crowd. */
export function yetiParts(detail: Detail): Parts {
  return (built[detail] ??= build(detail === "full" ? 1 : 0.45));
}

// ---------- materials ----------

/**
 * Two tones and nothing between: full colour on whatever faces the light, and one step of
 * shadow on whatever faces away. That is how the cartoon is shaded.
 */
export const TWO_TONES = (() => {
  const ramp = new THREE.DataTexture(new Uint8Array([158, 255]), 2, 1, THREE.RedFormat);
  ramp.minFilter = ramp.magFilter = THREE.NearestFilter;
  ramp.needsUpdate = true;
  return ramp;
})();

const toons = new Map<string, THREE.MeshToonMaterial>();

/**
 * Flat cartoon colour. One material per colour, shared. `glow` lifts the colour a little
 * whatever the light, which keeps white fur white in the blue of the polar night.
 */
export function toon(colour: string, glow = 0): THREE.MeshToonMaterial {
  const key = `${colour}:${glow}`;
  let material = toons.get(key);
  if (!material) {
    material = new THREE.MeshToonMaterial({
      color: colour,
      gradientMap: TWO_TONES,
      emissive: colour,
      emissiveIntensity: glow,
    });
    toons.set(key, material);
  }
  return material;
}

/** How much fur, skin and the face are lifted above the light that falls on them. */
export const FUR_GLOW = 0.2;
export const SKIN_GLOW = 0.1;
const FACE_GLOW = 0.14;

const faces = new Map<string, THREE.MeshToonMaterial>();

/** The face, painted from the shared drawing onto a texture. One per skin and expression. */
export function faceMaterial(skin: number, expression: Expression): THREE.MeshToonMaterial {
  const key = `${skin}:${expression}`;
  let material = faces.get(key);
  if (!material) {
    const size = 512;
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = size;
    const context = canvas.getContext("2d")!;
    context.scale(size / FACE_SIZE, size / FACE_SIZE);
    context.lineJoin = "round";
    context.lineCap = "round";
    for (const layer of faceLayers(SKINS[skin] ?? SKINS[0], expression)) {
      const path = new Path2D(layer.d);
      if (layer.fill) {
        context.fillStyle = layer.fill;
        context.fill(path);
      }
      if (layer.stroke) {
        context.strokeStyle = layer.stroke;
        context.lineWidth = layer.width ?? 1;
        context.stroke(path);
      }
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    // alphaTest cuts the face out along its outline with a hard edge, so it needs no sorting.
    material = new THREE.MeshToonMaterial({
      map: texture,
      alphaTest: 0.5,
      gradientMap: TWO_TONES,
      emissive: "#ffffff",
      emissiveMap: texture,
      emissiveIntensity: FACE_GLOW,
    });
    faces.set(key, material);
  }
  return material;
}

/** How thick the outline is, in CSS pixels, on a yeti close to the camera. */
const INK_WIDTH = 3;
const inkShared = { uSize: { value: new THREE.Vector2(1, 1) }, uWidth: { value: INK_WIDTH } };

/** Tell the outline how big the picture is. Call it once a frame. */
export function setInkViewport(width: number, height: number, pixelRatio: number) {
  inkShared.uSize.value.set(width * pixelRatio, height * pixelRatio);
  inkShared.uWidth.value = INK_WIDTH * pixelRatio;
}

/**
 * The ink outline. Each part is drawn a second time, turned inside out and swollen by a few
 * pixels, so a dark rim shows round it.
 *
 * `bias` pushes that rim away from the camera by a distance in model units. A rim then only
 * shows where the thing behind it is further away than that: round the whole yeti and where
 * an arm crosses the body, but not round every tuft of fur.
 */
function ink(bias: number, weight = 1): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: {
      uSize: inkShared.uSize,
      uWidth: inkShared.uWidth,
      uWeight: { value: weight },
      uBias: { value: bias },
      uColor: { value: new THREE.Color(INK) },
    },
    vertexShader: /* glsl */ `
      uniform vec2 uSize;
      uniform float uWidth;
      uniform float uWeight;
      uniform float uBias;
      void main() {
        vec4 seen = modelViewMatrix * vec4(position, 1.0);
        float away = length(seen.xyz);
        seen.xyz += (seen.xyz / away) * uBias;
        vec4 clip = projectionMatrix * seen;
        // Which way the surface points on screen, in pixels.
        vec4 clipNormal = projectionMatrix * modelViewMatrix * vec4(normal, 0.0);
        vec2 direction = (clipNormal.xy * clip.w - clip.xy * clipNormal.w) * uSize;
        float reach = length(direction);
        // Thinner lines on a yeti far from the camera, so it does not turn into a dark blob.
        float lineWidth = uWidth * uWeight * clamp(14.0 / away, 0.3, 1.0);
        if (reach > 0.000001) clip.xy += (direction / reach) * lineWidth * 2.0 / uSize * clip.w;
        gl_Position = clip;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      void main() {
        gl_FragColor = vec4(uColor, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

/** The outline round fur, and a finer one that also separates small parts such as fingers. */
export const INK_FUR = ink(0.09);
export const INK_SKIN = ink(0.015, 0.8);
