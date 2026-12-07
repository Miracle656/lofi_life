/**
 * What a yeti wears and carries, as shapes: a scarf, a jacket and a board.
 *
 * Like the yeti itself, none of it is loaded from a file. Each piece is made once in code to
 * fit the body it goes on (see yetiParts.ts) and shared by every yeti that has one. A jacket
 * comes in five pieces, one for the body and two for each arm, because each has to move with
 * a different bone; the yeti puts each where it belongs (see Yeti3D.tsx). Which colours a
 * kind is comes from the catalogue (game/gear.ts).
 */
import { useFrame } from "@react-three/fiber";
import { useRef } from "react";
import * as THREE from "three";
import { gearOf } from "../game/gear";
import { BODY, INK_SKIN, TWO_TONES, furry, limb, toon, type Detail, type Surface } from "./yetiParts";

// ---------- shared shapes and paint ----------

const shapes = new Map<string, THREE.BufferGeometry>();

/** A shape made the first time it is asked for, and kept. */
function shape(key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
  let made = shapes.get(key);
  if (!made) {
    made = make();
    shapes.set(key, made);
  }
  return made;
}

/** A smooth skin over a surface: the yeti's fur with the tufts left out. */
const smooth = (surface: Surface, rows: number, columns: number) =>
  furry(surface, { rows, columns, tuft: 0, droop: 0, seed: 1 });

const mixed = new Map<string, THREE.MeshToonMaterial>();

/**
 * Cartoon paint for a shape that carries its own colours, point by point: stripes, or a
 * blend from one colour to another. `glow` lights it from inside.
 */
function toonMixed(glow: string | null): THREE.MeshToonMaterial {
  const key = glow ?? "";
  let material = mixed.get(key);
  if (!material) {
    material = new THREE.MeshToonMaterial({
      vertexColors: true,
      gradientMap: TWO_TONES,
      emissive: glow ?? "#000000",
      emissiveIntensity: glow ? 0.45 : 0,
    });
    mixed.set(key, material);
  }
  return material;
}

/** One piece of cloth: the shape in its colour, and the dark line round it on a yeti seen close up. */
function Cloth({
  geometry,
  colour,
  inked,
  glow = 0,
}: {
  geometry: THREE.BufferGeometry;
  colour: string;
  inked: boolean;
  glow?: number;
}) {
  return (
    <>
      <mesh geometry={geometry} material={toon(colour, glow)} castShadow />
      {inked && <mesh geometry={geometry} material={INK_SKIN} />}
    </>
  );
}

// ---------- the jacket ----------

/** How far below the top of the torso the body of a jacket starts, and how long it is. */
const SHELL_TOP = 0.07;
const SHELL_LENGTH = 1.2;
/**
 * The body of a jacket: the torso's own outline, a little under a tenth of a unit bigger all
 * round, which is enough to cover the longest tufts of fur under it.
 */
const SHELL: [number, number][] = [
  [0, 0.2],
  [0.04, 0.36],
  [0.1, 0.43],
  [0.2, 0.495],
  [0.35, 0.515],
  [0.55, 0.485],
  [0.75, 0.475],
  [0.9, 0.5],
  [1, 0.505],
];
const SHELL_DEPTH = 0.8;
/** A puffer jacket is quilted into this many rolls. */
const ROLLS = 6;

const UPPER_SLEEVE: [number, number][] = [
  [0, 0.05],
  [0.08, 0.19],
  [0.24, 0.235],
  [0.78, 0.225],
  [0.93, 0.2],
  [1, 0.1],
];
/** A sleeve stops short of the wrist, so the cuff of fur and the hand show below it. */
const LOWER_SLEEVE_LENGTH = 0.47;
const LOWER_SLEEVE: [number, number][] = [
  [0, 0.1],
  [0.14, 0.2],
  [0.3, 0.215],
  [0.86, 0.205],
  [1, 0.19],
];

const PUFFER = 4;
const PARKA = 5;
const SUMMIT = 6;

function shellSurface(puffy: boolean): Surface {
  const plain = limb(SHELL_LENGTH, SHELL, SHELL_DEPTH, 0.94);
  if (!puffy) return plain;
  return (t, turn) => {
    const [x, y, z] = plain(t, turn);
    const swell = 1 + 0.045 * (0.5 - 0.5 * Math.cos(t * Math.PI * 2 * ROLLS));
    return [x * swell, y, z * swell];
  };
}

function sleeveSurface(length: number, widths: [number, number][], puffy: boolean, rolls: number): Surface {
  const plain = limb(length, widths);
  if (!puffy) return plain;
  return (t, turn) => {
    const [x, y, z] = plain(t, turn);
    const swell = 1 + 0.06 * (0.5 - 0.5 * Math.cos(t * Math.PI * 2 * rolls));
    return [x * swell, y, z * swell];
  };
}

/** The zip: a thin strip that follows the front of the jacket from the collar to the hem. */
function zipShape(): THREE.BufferGeometry {
  const front = limb(SHELL_LENGTH, SHELL, SHELL_DEPTH, 0.94);
  const steps = 14;
  const positions: number[] = [];
  const indices: number[] = [];
  for (let step = 0; step <= steps; step++) {
    const [, y, z] = front(0.07 + (step / steps) * 0.86, 0.25);
    positions.push(-0.024, y, z + 0.022, 0.024, y, z + 0.022);
    if (step < steps) {
      const a = step * 2;
      indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  }
  const strip = new THREE.BufferGeometry();
  strip.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  strip.setIndex(indices);
  strip.computeVertexNormals();
  return strip;
}

/** The part of a jacket that goes on the body. It hangs from the top of the torso, in the chest's own space. */
export function JacketBody({ kind, detail }: { kind: number; detail: Detail }) {
  const info = gearOf(kind);
  if (!info) return null;
  const full = detail === "full";
  const [main, second, trim] = info.tones;
  const puffy = kind === PUFFER && full;
  const shell = shape(`shell:${puffy}:${detail}`, () =>
    smooth(shellSurface(puffy), full ? 30 : 12, full ? 20 : 10),
  );
  return (
    <group position={[0, BODY.torsoTop - BODY.waistY - SHELL_TOP, 0]}>
      <Cloth geometry={shell} colour={main} inked={full} />
      {full && <mesh geometry={shape("zip", zipShape)} material={toon(kind === PARKA ? second : trim)} />}
      {kind === PARKA ? (
        // a deep fleece collar
        <mesh position={[0, -0.05, 0.01]} rotation={[Math.PI / 2, 0, 0]} scale={[1, 0.86, 1]} castShadow>
          <torusGeometry args={[0.34, 0.12, 8, 18]} />
          <primitive object={toon(trim, 0.15)} attach="material" />
        </mesh>
      ) : (
        // a collar that stands up round the neck
        <mesh position={[0, -0.04, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[1, 0.84, 1.5]} castShadow>
          <torusGeometry args={[0.31, 0.07, 8, 18]} />
          <primitive object={toon(second)} attach="material" />
        </mesh>
      )}
      {kind === SUMMIT && (
        // a gold band round the chest
        <group position={[0, -0.37, 0]}>
          <Cloth
            geometry={shape(`band:${detail}`, () =>
              smooth(
                limb(
                  0.15,
                  [
                    [0, 0.3],
                    [0.14, 0.53],
                    [0.86, 0.53],
                    [1, 0.3],
                  ],
                  SHELL_DEPTH,
                  0.94,
                ),
                6,
                full ? 20 : 10,
              ),
            )}
            colour={trim}
            inked={false}
            glow={0.2}
          />
        </group>
      )}
      {kind === PARKA && full && (
        // two patch pockets
        <>
          {[-1, 1].map((side) => (
            <mesh key={side} position={[side * 0.23, -0.86, 0.365]} rotation={[0.08, side * 0.42, 0]}>
              <boxGeometry args={[0.24, 0.22, 0.05]} />
              <primitive object={toon(second)} attach="material" />
            </mesh>
          ))}
        </>
      )}
    </group>
  );
}

/**
 * One arm of a jacket, in two pieces. The upper one hangs from the shoulder; the lower one
 * goes where the forearm does, a little above the elbow joint, and ends in a cuff.
 */
export function JacketSleeve({ kind, part, detail }: { kind: number; part: "upper" | "lower"; detail: Detail }) {
  const info = gearOf(kind);
  if (!info) return null;
  const full = detail === "full";
  const [main, second] = info.tones;
  const puffy = kind === PUFFER && full;
  const rows = full ? 14 : 8;
  const columns = full ? 12 : 7;
  if (part === "upper") {
    const upper = shape(`upper:${puffy}:${detail}`, () =>
      smooth(sleeveSurface(BODY.upperArm + BODY.overlap, UPPER_SLEEVE, puffy, 3), rows, columns),
    );
    return <Cloth geometry={upper} colour={main} inked={full} />;
  }
  const lower = shape(`lower:${puffy}:${detail}`, () =>
    smooth(sleeveSurface(LOWER_SLEEVE_LENGTH, LOWER_SLEEVE, puffy, 2), rows, columns),
  );
  const cuff = shape(`cuff:${detail}`, () =>
    smooth(
      limb(0.09, [
        [0, 0.14],
        [0.2, 0.225],
        [0.8, 0.225],
        [1, 0.14],
      ]),
      6,
      columns,
    ),
  );
  return (
    <group position={[0, BODY.overlap, 0]}>
      <Cloth geometry={lower} colour={main} inked={full} />
      <group position={[0, -LOWER_SLEEVE_LENGTH + 0.07, 0]}>
        <Cloth geometry={cuff} colour={second} inked={false} />
      </group>
    </group>
  );
}

// ---------- the scarf ----------

const STRIPED = 2;
const AURORA = 3;

/** How a scarf's colours run along it: `along` goes from 0 at one end to 1 at the other. */
function scarfColour(kind: number, tones: [string, string, string], along: number, band: number, out: THREE.Color) {
  const [main, second] = tones;
  if (kind === AURORA) return out.set(main).lerp(new THREE.Color(second), 0.5 - 0.5 * Math.cos(along * Math.PI * 2));
  // Stripes on the striped one; on a plain one, ribs a shade apart, like knitting.
  return out.set(band % 2 === 0 ? main : second);
}

/** The loop round the neck, with its colours laid on it point by point. */
function ringShape(kind: number, tones: [string, string, string]): THREE.BufferGeometry {
  const ring = new THREE.TorusGeometry(0.36, 0.105, 8, 28);
  ring.rotateX(Math.PI / 2);
  ring.scale(1.06, 0.82, 0.9);
  ring.computeVertexNormals();
  const position = ring.getAttribute("position");
  const colours = new Float32Array(position.count * 3);
  const colour = new THREE.Color();
  const bands = kind === STRIPED ? 10 : 20;
  for (let index = 0; index < position.count; index++) {
    const along = Math.atan2(position.getZ(index), position.getX(index)) / (Math.PI * 2) + 0.5;
    scarfColour(kind, tones, along, Math.floor(along * bands), colour);
    colours.set([colour.r, colour.g, colour.b], index * 3);
  }
  ring.setAttribute("color", new THREE.Float32BufferAttribute(colours, 3));
  return ring;
}

const TAIL_WIDE = 0.21;
const TAIL_THICK = 0.06;

/** How many pieces the tail down the back is made of, and how long each is, by kind. */
const tailOf = (kind: number) => (kind === 1 ? { pieces: 3, long: 0.2 } : { pieces: 5, long: 0.19 });

/** One piece of a tail, hanging from its top edge, and under it the next piece or the fringe. */
function TailPiece({
  kind,
  tones,
  index,
  pieces,
  long,
  joints,
}: {
  kind: number;
  tones: [string, string, string];
  index: number;
  pieces: number;
  long: number;
  /** Where each piece's joint is kept, for whoever waves the tail. Left out for a tail that hangs still. */
  joints?: { current: (THREE.Group | null)[] };
}) {
  const colour = `#${scarfColour(kind, tones, (index + 0.5) / pieces, index, new THREE.Color()).getHexString()}`;
  const glow = kind === AURORA ? 0.45 : 0;
  return (
    <group
      ref={(joint) => {
        if (joints) joints.current[index] = joint;
      }}
      position={[0, index === 0 ? 0 : -long, 0]}
    >
      <mesh position={[0, -long / 2, 0]} castShadow>
        <boxGeometry args={[TAIL_WIDE, long + 0.012, TAIL_THICK]} />
        <primitive object={toon(colour, glow)} attach="material" />
      </mesh>
      {index + 1 < pieces ? (
        <TailPiece kind={kind} tones={tones} index={index + 1} pieces={pieces} long={long} joints={joints} />
      ) : (
        // the fringe
        [-0.075, -0.025, 0.025, 0.075].map((x) => (
          <mesh key={x} position={[x, -long - 0.05, 0]}>
            <boxGeometry args={[0.032, 0.1, 0.03]} />
            <primitive object={toon(tones[2], glow)} attach="material" />
          </mesh>
        ))
      )}
    </group>
  );
}

/**
 * A scarf, in the chest's own space: a loop round the neck, a short end hanging in front, and
 * a long end thrown over the shoulder, which flies out behind when the yeti gets up speed.
 * `over` says a jacket is on under it, so it sits a little further out.
 */
export function Scarf({ kind, over, speed }: { kind: number; over: boolean; speed: () => number }) {
  const info = gearOf(kind);
  const joints = useRef<(THREE.Group | null)[]>([]);
  const front = useRef<THREE.Group>(null);
  const wind = useRef(0);
  const clock = useRef(Math.random() * 10);

  useFrame((_, rawDelta) => {
    const delta = Math.min(rawDelta, 0.05);
    clock.current += delta;
    wind.current += (speed() - wind.current) * (1 - Math.exp(-delta * 5));
    const going = wind.current;
    // The faster it goes, the further out behind it the long end flies and the harder it flaps.
    const lift = Math.min(1.38, going * 0.115);
    const flap = 0.035 + Math.min(0.24, going * 0.018);
    joints.current.forEach((joint, index) => {
      if (!joint) return;
      const wave = Math.sin(clock.current * (2.6 + going * 0.5) - index * 0.85) * flap;
      joint.rotation.x = index === 0 ? lift + wave * 0.5 : wave;
    });
    if (front.current) front.current.rotation.x = -0.1 + Math.sin(clock.current * 2.1) * 0.025;
  });

  if (!info) return null;
  const tones = info.tones;
  const { pieces, long } = tailOf(kind);
  const out = over ? 1.13 : 1;
  const neck = BODY.torsoTop - BODY.waistY - 0.1 + (over ? 0.03 : 0);
  return (
    <group position={[0, neck, 0]}>
      <mesh
        geometry={shape(`ring:${kind}`, () => ringShape(kind, tones))}
        material={toonMixed(kind === AURORA ? tones[0] : null)}
        scale={[out, 1, out]}
        castShadow
      />
      <group ref={front} position={[0.17, -0.02, 0.31 * out + 0.02]}>
        <TailPiece kind={kind} tones={tones} index={0} pieces={2} long={0.19} />
      </group>
      <group position={[-0.13, 0, -0.3 * out - 0.03]}>
        <TailPiece kind={kind} tones={tones} index={0} pieces={pieces} long={long} joints={joints} />
      </group>
    </group>
  );
}

// ---------- the board ----------

/** A board is this long and this wide, in metres. */
export const BOARD_LENGTH = 2.5;
const BOARD_WIDE = 0.54;
const DECK = 0.07;

const AURORA_BOARD = 9;

let halo: THREE.CanvasTexture | null = null;

/** A patch of light that is bright in the middle and fades to nothing. Made once. */
function softLight(): THREE.CanvasTexture {
  if (halo) return halo;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const pen = canvas.getContext("2d");
  if (pen) {
    const fade = pen.createRadialGradient(32, 32, 0, 32, 32, 32);
    fade.addColorStop(0, "rgba(255, 255, 255, 0.9)");
    fade.addColorStop(0.5, "rgba(255, 255, 255, 0.3)");
    fade.addColorStop(1, "rgba(255, 255, 255, 0)");
    pen.fillStyle = fade;
    pen.fillRect(0, 0, 64, 64);
  }
  halo = new THREE.CanvasTexture(canvas);
  return halo;
}

/**
 * A board, lying flat with its length along z and its deck up, at its true size in metres:
 * a plank with rounded ends, a stripe down the middle and two straps for the feet. `ridden`
 * says it is on the snow under a yeti, where a board that is lit throws its light.
 */
export function BoardModel({ kind, ridden = false }: { kind: number; ridden?: boolean }) {
  const info = gearOf(kind) ?? gearOf(7)!;
  const [deck, stripe, detail] = info.tones;
  const lit = kind === AURORA_BOARD;
  const straight = BOARD_LENGTH - BOARD_WIDE;
  return (
    <group>
      <mesh position={[0, DECK / 2 + 0.015, 0]} castShadow>
        <boxGeometry args={[BOARD_WIDE, DECK, straight]} />
        <primitive object={toon(deck)} attach="material" />
      </mesh>
      {[-1, 1].map((end) => (
        <mesh key={end} position={[0, DECK / 2 + 0.015, (end * straight) / 2]} castShadow>
          <cylinderGeometry args={[BOARD_WIDE / 2, BOARD_WIDE / 2, DECK, 14]} />
          <primitive object={toon(deck)} attach="material" />
        </mesh>
      ))}
      {/* the stripe down the deck */}
      <mesh position={[0, DECK + 0.02, 0]}>
        <boxGeometry args={[0.15, 0.012, BOARD_LENGTH - 0.6]} />
        {lit ? <meshBasicMaterial color={stripe} toneMapped={false} /> : <primitive object={toon(stripe)} attach="material" />}
      </mesh>
      {lit ? (
        // The aurora board is lit along both edges, and throws its light on the snow under it.
        <>
          {[-1, 1].map((side) => (
            <mesh key={side} position={[side * (BOARD_WIDE / 2 - 0.035), DECK + 0.02, 0]}>
              <boxGeometry args={[0.035, 0.012, straight]} />
              <meshBasicMaterial color={detail} toneMapped={false} />
            </mesh>
          ))}
          {ridden && (
            <mesh position={[0, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]}>
              <planeGeometry args={[BOARD_WIDE + 2.2, BOARD_LENGTH + 1.6]} />
              <meshBasicMaterial
                map={softLight()}
                color={stripe}
                transparent
                opacity={0.55}
                blending={THREE.AdditiveBlending}
                depthWrite={false}
                toneMapped={false}
              />
            </mesh>
          )}
        </>
      ) : (
        // tips painted in the second colour
        [-1, 1].map((end) => (
          <mesh key={end} position={[0, DECK + 0.02, end * (BOARD_LENGTH / 2 - 0.2)]} rotation={[-Math.PI / 2, 0, 0]}>
            <circleGeometry args={[0.17, 14]} />
            <primitive object={toon(stripe)} attach="material" />
          </mesh>
        ))
      )}
      {/* straps for the feet */}
      {[-0.42, 0.42].map((z) => (
        <mesh key={z} position={[0, DECK + 0.045, z]}>
          <boxGeometry args={[BOARD_WIDE + 0.03, 0.05, 0.17]} />
          <primitive object={toon(lit ? "#2f4fb8" : "#1d2b4a")} attach="material" />
        </mesh>
      ))}
    </group>
  );
}

/**
 * A board slung on a yeti's back, in the chest's own space: the board itself, standing on end
 * and tipped across the back with its deck outward, and the strap that holds it, which runs
 * from the right shoulder to the left hip. `scale` undoes whatever the yeti's model is scaled
 * by, so that the board is the same size on its back as under its feet.
 */
export function CarriedBoard({ kind, over, scale }: { kind: number; over: boolean; scale: number }) {
  const back = over ? 0.47 : 0.42;
  const strap = over ? 0.57 : 0.5;
  return (
    <group>
      <group position={[0, 0.5, 0]} rotation={[0, 0, -0.72]}>
        <mesh rotation={[Math.PI / 2, 0, 0]} scale={[1, 0.84, 1]}>
          <torusGeometry args={[strap, 0.03, 6, 22]} />
          <primitive object={toon("#5a3a22")} attach="material" />
        </mesh>
      </group>
      <group position={[0, 0.52, -back]} rotation={[0, 0, 0.4]}>
        <group rotation={[-Math.PI / 2, 0, 0]} scale={scale}>
          <BoardModel kind={kind} />
        </group>
      </group>
    </group>
  );
}
