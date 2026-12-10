/**
 * Movement and camera state for the player's yeti.
 *
 * This lives outside React on purpose: it changes every frame, and the render loop reads and
 * writes it directly. React state is only updated when something the interface shows changes,
 * such as which doorstep the yeti is standing at.
 */
import { useEffect } from "react";
import { SPAWN } from "./layout";
import type { Seat } from "./seats";

/** Camera angles the game starts with: behind the yeti, looking slightly down. */
export const DEFAULT_YAW = 0;
export const DEFAULT_PITCH = 0.32;
/** Indoors the camera starts higher, looking down into the room over the front door. */
export const HOME_PITCH = 0.8;
export const MIN_PITCH = 0.08;
export const MAX_PITCH = 1.35;

export const player = {
  x: SPAWN.x,
  z: SPAWN.z,
  /** How high the snow is where it stands, in metres above the town square. */
  y: 0,
  /**
   * How steeply the snow rises the way it is facing, and to its left: metres up for each
   * metre along. Both are nought in town and indoors.
   */
  grade: 0,
  bank: 0,
  /** Direction the yeti faces, as a rotation around the vertical axis. */
  heading: 0,
  moving: false,
  /** How fast the yeti is going, in metres a second. It picks up speed over a few steps. */
  speed: 0,
  /** True when a click asked for somewhere far off, so the yeti runs most of the way. */
  hurry: false,
  /** Where a click or tap asked the yeti to walk. */
  target: null as { x: number; z: number } | null,
  /** The spot to enter on arrival, when the click was on a building or its label. */
  goal: null as string | null,
  /** What the yeti is sitting or lying on, while it is. It stays put until it gets up. */
  rest: null as Seat | null,
  /** The board on the yeti's back, by its kind in the catalogue, or 0 when it carries none. */
  board: 0,
  /** True while it is riding that board, which it only does out of doors. */
  riding: false,
  /** True while it has a load in its arms, on a shift. */
  carrying: false,
  /** Until when it is eating a snow cone, by the clock `performance.now()` reads. */
  eatUntil: 0,
  /** On the board: how hard it is turning, from -1 to 1. Turning to its left is positive. */
  carve: 0,
  /**
   * How high off the snow it is, in metres, and how fast it is going up, in metres a second.
   * On the snow, the second is how fast the slope is carrying it up or down.
   */
  air: 0,
  lift: 0,
  /** How far round a spin in the air it has turned, in radians. */
  spin: 0,
  /** Seconds left before it has its balance back after running into something. */
  stumble: 0,
  /** Crouched low on the board, for speed. */
  tucked: false,
  /** Camera distance multiplier, changed with the mouse wheel. */
  zoom: 1,
  /** Camera angle around the yeti. 0 puts the camera to the south, looking north. */
  yaw: DEFAULT_YAW,
  /** Camera angle above the horizon, in radians. */
  pitch: DEFAULT_PITCH,
};

/** How hard a yeti hops on to its board, and off it again: metres a second, upward. */
const HOP = 3.6;

/**
 * Get on the board, or off it. It takes a board to get on, and getting on or off is a small
 * hop. Returns whether the yeti is riding afterwards.
 */
export function setRiding(on: boolean): boolean {
  const riding = on && player.board > 0;
  if (riding === player.riding) return riding;
  player.riding = riding;
  player.lift = HOP;
  player.air = Math.max(player.air, 0.01);
  player.carve = 0;
  player.spin = 0;
  player.stumble = 0;
  player.tucked = false;
  return riding;
}

/** Get the yeti up from whatever it is resting on, and stand it beside it. */
export function standUp() {
  const rest = player.rest;
  if (!rest) return;
  player.rest = null;
  player.x = rest.stand.x;
  player.z = rest.stand.z;
}

export function resetCamera(pitch = DEFAULT_PITCH) {
  player.yaw = DEFAULT_YAW;
  player.pitch = pitch;
  player.zoom = 1;
}

/**
 * The yeti on the design screen. It sways on its own until you drag it; after that it is
 * yours to turn, and stays where you leave it.
 */
export const turntable = {
  /** How far it is turned from facing the camera, in radians. */
  angle: 0,
  /** How fast it is turning, in radians a second, so it can coast to a stop when let go. */
  spin: 0,
  held: false,
  touched: false,
  /** Camera distance multiplier, changed with the mouse wheel: below 1 is closer. */
  zoom: 1,
};

export const keys = { up: false, down: false, left: false, right: false, run: false, jump: false };

const KEY_MAP: Record<string, keyof typeof keys> = {
  KeyW: "up",
  ArrowUp: "up",
  KeyS: "down",
  ArrowDown: "down",
  KeyA: "left",
  ArrowLeft: "left",
  KeyD: "right",
  ArrowRight: "right",
  ShiftLeft: "run",
  ShiftRight: "run",
  Space: "jump",
};

function releaseAll() {
  keys.up = keys.down = keys.left = keys.right = keys.run = keys.jump = false;
}

/** Listen for movement keys while `enabled`. Keys typed into a form field are left alone. */
export function useMovementKeys(enabled: boolean) {
  useEffect(() => {
    if (!enabled) {
      releaseAll();
      return;
    }
    const set = (pressed: boolean) => (event: KeyboardEvent) => {
      const direction = KEY_MAP[event.code];
      if (!direction) return;
      const element = event.target as HTMLElement | null;
      if (element && /^(INPUT|TEXTAREA|SELECT)$/.test(element.tagName)) return;
      keys[direction] = pressed;
      // On a board the space bar is the jump, and must not also press whichever button was
      // clicked last or scroll the page.
      if (event.code.startsWith("Arrow") || (event.code === "Space" && player.riding)) event.preventDefault();
    };
    const down = set(true);
    const up = set(false);
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", releaseAll);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", releaseAll);
      releaseAll();
    };
  }, [enabled]);
}
