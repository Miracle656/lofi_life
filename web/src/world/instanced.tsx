/**
 * Drawing one shape many times.
 *
 * A town can hold a lot of dens, each with things built round it, so those are not drawn one
 * mesh at a time. Each kind of thing is a single shape, painted by vertex colour, and drawn
 * in one go at every plot that has it.
 */
import type { ThreeEvent } from "@react-three/fiber";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Plot } from "./layout";

export type Vec3 = [number, number, number];
const turn = new THREE.Matrix4();

/**
 * One painted part of a model: a shape, scaled, turned and moved into place, in one colour.
 * Parts are faceted, like everything else in the town, unless `smooth` is set, which suits
 * drifts and mounds of snow.
 */
export function part(
  shape: THREE.BufferGeometry,
  colour: string,
  at: Vec3 = [0, 0, 0],
  rotation?: Vec3,
  scale?: Vec3,
  smooth = false,
): THREE.BufferGeometry {
  const flat = shape.index ? shape.toNonIndexed() : shape;
  if (scale) flat.scale(...scale);
  if (rotation) flat.applyMatrix4(turn.makeRotationFromEuler(new THREE.Euler(...rotation)));
  flat.translate(...at);
  // With no shared corners, this gives every face its own flat normal.
  if (!smooth) flat.computeVertexNormals();
  const tint = new THREE.Color(colour);
  const count = flat.getAttribute("position").count;
  const colours = new Float32Array(count * 3);
  for (let index = 0; index < count; index++) tint.toArray(colours, index * 3);
  flat.setAttribute("color", new THREE.BufferAttribute(colours, 3));
  // Parts can only be merged if they all carry the same attributes.
  flat.deleteAttribute("uv");
  return flat;
}

export function merged(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const whole = mergeGeometries(parts);
  if (!whole) throw new Error("Could not merge the parts of a model");
  parts.forEach((piece) => piece.dispose());
  return whole;
}

/** One layer of a model: a shape and what it is made of. */
export type Layer = {
  shape: THREE.BufferGeometry;
  material: THREE.Material;
  shadow?: boolean;
  /** True if each copy takes its own colour. */
  tinted?: boolean;
};

/** Shapes that are to share one material, joined into one. They are not painted. */
export function joined(shapes: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const whole = mergeGeometries(shapes);
  if (!whole) throw new Error("Could not join the shapes of a model");
  shapes.forEach((piece) => piece.dispose());
  return whole;
}

/**
 * Lit by the scene, in the colours painted on the shape. Whether a part looks faceted or
 * smooth is baked into the shape by `part`, so one model can mix the two.
 */
export const PAINTED = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
/** Ice that glows a little from within. */
export const ICE_GLOW = new THREE.MeshStandardMaterial({
  color: "#aee4ff",
  emissive: "#2f9bd6",
  emissiveIntensity: 0.6,
  roughness: 0.25,
  flatShading: true,
});
/** A warm lamp. */
export const LIT = new THREE.MeshStandardMaterial({ color: "#fff1c9", emissive: "#ffc673", emissiveIntensity: 1.6 });
/** Glows in the colours painted on the shape, whatever the light. For coloured bulbs. */
export const BRIGHT = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
/** Takes its colour from each copy, so one shape can be a different colour at every plot. */
export const TINTED = new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.9, flatShading: true });

/** Faceted, in the colours painted on the shape: what a model gathered up from many parts is drawn with. */
const GATHERED = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: true });

/**
 * Draws whatever is put inside it, with all the parts that never change gathered into one
 * shape. A building or a sight is made of dozens of small boxes and cylinders, and each one
 * drawn on its own costs far more than it shows: here they are collected once, painted in
 * their own colours, and drawn in one go.
 *
 * Whatever glows or is seen through is left as it was, and so is anything inside a group
 * marked `userData={{ live: true }}`, which is how a part that moves says so.
 */
export function Gathered({ children }: { children: ReactNode }) {
  const group = useRef<THREE.Group>(null);
  const [shape, setShape] = useState<THREE.BufferGeometry | null>(null);
  useLayoutEffect(() => {
    const root = group.current;
    if (!root) return;
    root.updateWorldMatrix(true, true);
    const home = new THREE.Matrix4().copy(root.matrixWorld).invert();
    const place = new THREE.Matrix4();
    const parts: THREE.BufferGeometry[] = [];
    const taken: THREE.Mesh[] = [];
    root.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh || (mesh as unknown as THREE.InstancedMesh).isInstancedMesh || mesh.userData.gathered) return;
      for (let up: THREE.Object3D | null = mesh; up && up !== root; up = up.parent) {
        if (up.userData.live) return;
      }
      const made = mesh.material as THREE.MeshStandardMaterial;
      if (Array.isArray(made) || !made.isMeshStandardMaterial || made.transparent) return;
      if (made.vertexColors || made.map) return;
      // Something glows if it has both a colour to glow in and some strength to glow with.
      if (made.emissiveIntensity > 0 && made.emissive.r + made.emissive.g + made.emissive.b > 0) return;
      const part = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
      part.applyMatrix4(place.multiplyMatrices(home, mesh.matrixWorld));
      const count = part.getAttribute("position").count;
      const paint = new Float32Array(count * 3);
      for (let index = 0; index < count; index++) made.color.toArray(paint, index * 3);
      // Parts can only be joined if they all carry the same things.
      for (const name of Object.keys(part.attributes)) {
        if (name !== "position") part.deleteAttribute(name);
      }
      part.setAttribute("color", new THREE.BufferAttribute(paint, 3));
      parts.push(part);
      taken.push(mesh);
    });
    if (parts.length < 2) {
      parts.forEach((part) => part.dispose());
      return;
    }
    const whole = merged(parts);
    whole.computeVertexNormals();
    taken.forEach((mesh) => (mesh.visible = false));
    setShape(whole);
    return () => {
      taken.forEach((mesh) => (mesh.visible = true));
      whole.dispose();
      setShape(null);
    };
  }, []);
  return (
    <group ref={group}>
      {children}
      {shape && <mesh geometry={shape} material={GATHERED} castShadow receiveShadow userData={{ gathered: true }} />}
    </group>
  );
}

const colour = new THREE.Color();

/** One shape drawn at many plots, each copy turned to face the way its plot faces. */
export function AtPlots({
  shape,
  material,
  plots,
  tints,
  shadow = false,
  onPick,
}: {
  shape: THREE.BufferGeometry;
  material: THREE.Material;
  plots: Plot[];
  /** A colour for each copy, for use with the `TINTED` material. */
  tints?: string[];
  shadow?: boolean;
  onPick?: (index: number) => void;
}) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    if (!mesh.current) return;
    const spot = new THREE.Object3D();
    plots.forEach((plot, index) => {
      spot.position.set(plot.x, 0, plot.z);
      spot.rotation.set(0, plot.facing, 0);
      spot.updateMatrix();
      mesh.current!.setMatrixAt(index, spot.matrix);
      if (tints) mesh.current!.setColorAt(index, colour.set(tints[index] ?? "#ffffff"));
    });
    mesh.current.instanceMatrix.needsUpdate = true;
    if (mesh.current.instanceColor) mesh.current.instanceColor.needsUpdate = true;
    // Clicks are found against this, so it has to cover every copy.
    mesh.current.computeBoundingSphere();
  }, [plots, tints]);
  if (plots.length === 0) return null;
  const click = (event: ThreeEvent<MouseEvent>) => {
    if (event.delta > 6 || event.instanceId === undefined) return;
    event.stopPropagation();
    onPick?.(event.instanceId);
  };
  return (
    <instancedMesh
      // A different count needs a new mesh: the number of copies is fixed when it is made.
      key={plots.length}
      ref={mesh}
      args={[shape, material, plots.length]}
      castShadow={shadow}
      receiveShadow={shadow}
      frustumCulled={false}
      onClick={onPick ? click : undefined}
      onPointerOver={onPick ? () => void (document.body.style.cursor = "pointer") : undefined}
      onPointerOut={onPick ? () => void (document.body.style.cursor = "auto") : undefined}
    />
  );
}
