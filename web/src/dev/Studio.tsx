/**
 * A plain stage for looking at the yeti model from every side while working on it.
 *
 * Development only: open /?studio. It never loads the game, so it touches no wallet and makes
 * no network calls. Options go in the address:
 *
 *   look=1,2,3   fur, skin and hair to show (default 0,0,0, which is Lofi)
 *   hat=2        a hat
 *   walk=1       play the walk; walk=2.4 sets the speed in metres a second (3.8 if not given)
 *   run=1        play the run
 *   strip=side   eight yetis frozen at eight points of one stride, seen from the side;
 *                strip=front and strip=back show the same from in front and behind
 *   hot=1        the overheated face
 *   rest=lie     lying down, on a slab as high as a bed; also lounge, perch and throne, on a
 *                block as high as the seat. seat=0.7 sets the height
 *   phone=1      with its phone out
 *   wear=2,4,7   what it has on: the kind of scarf, of jacket and of board (0 for none)
 *   ride=1       on its board, in its riding stance; ride=tuck is the crouch
 *   gap=4.4      how far apart the four stand (2.8 if not given, 4.4 lying down)
 *   spin=3.14    turns all four round by this much, to see them from behind
 *   detail=lite  the coarser model used for a crowd
 *   cam=face     close on the head; also body (default), top, far, and bed, which looks
 *                down on them from as high as the camera in a den
 *   looks=1      four different looks instead of four views of one
 *   art=1        the flat portraits, with each hat and the overheated face
 */
import { Canvas, useFrame } from "@react-three/fiber";
import type { Look } from "../chain/types";
import type { Worn } from "../game/gear";
import { YetiArt } from "../ui/art";
import type { RestKind } from "../world/seats";
import type { Riding } from "../world/gait";
import { BoardModel } from "../world/wear";
import { Yeti3D } from "../world/Yeti3D";

const params = new URLSearchParams(window.location.search);
const [fur = 0, skin = 0, tuft = 0] = (params.get("look") ?? "").split(",").filter(Boolean).map(Number);
const look: Look = { fur, skin, tuft };
const hat = Number(params.get("hat") ?? 0);
const speed = params.has("run") ? 7.6 : params.has("walk") ? Number(params.get("walk")) || 3.8 : 0;
const strip = params.get("strip");
const hot = params.has("hot");
const detail = params.get("detail") === "lite" ? "lite" : "full";
const view = params.get("cam") ?? (strip ? "strip" : "body");
const RESTS: Record<string, number> = { lie: 0.5, lounge: 0.7, perch: 0.5, throne: 0.8 };
const kind = params.get("rest") ?? "";
/** What they are resting on, if anything: the kind of rest, and how high off the ground its top is. */
const seat = kind in RESTS ? { kind: kind as RestKind, height: Number(params.get("seat")) || RESTS[kind] } : null;
const resting = seat ? () => seat : undefined;
const onPhone = params.has("phone") ? () => true : undefined;
const gap = Number(params.get("gap")) || (seat?.kind === "lie" ? 4.4 : 2.8);
const spin = Number(params.get("spin")) || 0;
const [neck = 0, body = 0, board = 0] = (params.get("wear") ?? "").split(",").filter(Boolean).map(Number);
const wear: Worn | undefined = params.has("wear") ? { neck, body, board } : undefined;
const stance: Riding | null = params.has("ride")
  ? { tucked: params.get("ride") === "tuck", air: 0, carve: 0, braking: false, stumble: 0, time: 0 }
  : null;
const riding = stance ? () => stance : undefined;

/** Where the camera stands and what it looks at, for each named view. */
const CAMERAS: Record<string, { from: [number, number, number]; at: [number, number, number]; fov: number }> = {
  body: { from: [0, 2, 13.5], at: [0, 1.65, 0], fov: 32 },
  strip: { from: [0, 1.9, 24], at: [0, 1.6, 0], fov: 32 },
  face: { from: [-2.8, 2.78, 4.5], at: [-2.8, 2.62, 0], fov: 32 },
  top: { from: [0, 9.5, 8.5], at: [0, 1.3, 0], fov: 32 },
  far: { from: [0, 4, 32], at: [0, 1.5, 0], fov: 46 },
  bed: { from: [0, 8.2, 12.5], at: [0, 0.7, -0.2], fov: 34 },
};

/** Front, three-quarter, side and back. */
const TURNS = [0, 0.65, Math.PI / 2, Math.PI];
const VARIETY: Look[] = [
  { fur: 0, skin: 0, tuft: 0 },
  { fur: 3, skin: 4, tuft: 1 },
  { fur: 6, skin: 2, tuft: 3 },
  { fur: 7, skin: 1, tuft: 2 },
];
/** Which way the yetis in a strip face: to the right when seen from the side. */
const STRIP_TURN: Record<string, number> = { side: Math.PI / 2, front: 0, back: Math.PI };
const moving = () => speed;

function Camera() {
  const camera = CAMERAS[view] ?? CAMERAS.body;
  useFrame((state) => {
    state.camera.position.set(...camera.from);
    state.camera.lookAt(...camera.at);
  });
  return null;
}

export default function Studio() {
  const camera = CAMERAS[view] ?? CAMERAS.body;
  return (
    <div style={{ position: "fixed", inset: 0 }}>
      <Canvas shadows dpr={[1, 1.6]} camera={{ fov: camera.fov, near: 0.5, far: 200 }}>
        <color attach="background" args={[params.get("bg") === "light" ? "#9fb6d9" : "#1b2a52"]} />
        {/* the same light as the town, so colours here match what the game shows */}
        <hemisphereLight args={["#7f9fe6", "#b8c9ea", 0.95]} />
        <directionalLight position={[-40, 55, 34]} intensity={1.5} color="#cfe0ff" castShadow />
        <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
          <planeGeometry args={[80, 80]} />
          <meshStandardMaterial color="#dbe7f8" roughness={1} />
        </mesh>
        {strip
          ? Array.from({ length: 8 }, (_, index) => (
              <group key={index} position={[-8.4 + index * 2.4, 0, 0]} rotation={[0, STRIP_TURN[strip] ?? Math.PI / 2, 0]}>
                <Yeti3D look={look} hat={hat} detail={detail} speed={moving} stride={index / 8} />
              </group>
            ))
          : TURNS.map((turn, index) => (
              <group
                key={index}
                position={[(index - 1.5) * gap, 0, 0]}
                rotation={[0, params.has("looks") ? 0.3 : turn + spin, 0]}
              >
                {seat && (
                  // Something to rest on: a slab under the whole of a yeti lying down, a block under one sitting.
                  <mesh position={[0, seat.height / 2, seat.kind === "lie" ? -0.15 : -0.12]} receiveShadow castShadow>
                    <boxGeometry args={seat.kind === "lie" ? [1.7, seat.height, 3.7] : [1.15, seat.height, 0.95]} />
                    <meshStandardMaterial color="#6f86b5" roughness={1} />
                  </mesh>
                )}
                <Yeti3D
                  look={params.has("looks") ? VARIETY[index] : look}
                  hat={hat}
                  hot={hot}
                  detail={detail}
                  speed={moving}
                  rest={resting}
                  phone={onPhone}
                  wear={wear}
                  ride={riding}
                />
                {stance && <BoardModel kind={board || 7} />}
              </group>
            ))}
        <Camera />
      </Canvas>
      {params.has("art") && (
        <div style={{ position: "fixed", left: 16, bottom: 16, display: "flex", gap: 12, alignItems: "end" }}>
          <YetiArt look={look} size={220} />
          {[1, 2, 3, 4].map((worn) => (
            <YetiArt key={worn} look={VARIETY[worn - 1]} hat={worn} size={130} />
          ))}
          <YetiArt look={look} chill={0} size={130} />
          <YetiArt look={look} size={52} />
        </div>
      )}
    </div>
  );
}
