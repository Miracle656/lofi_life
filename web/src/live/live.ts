/**
 * This player's line to the live relay (see server/live.ts): who else is playing right now
 * and where they are, invitations to a race, and where the other riders in a race are.
 *
 * Like the player's own movement, it lives outside React. Positions arrive many times a
 * second and are read straight from here by the frame loop. React is only told when
 * something it shows has changed: who is here, a room's riders, an invitation, something said.
 *
 * Nothing here is trusted for anything that matters. The chain says who is in a race, what
 * the course is and what each time was; this only says where to draw the others meanwhile.
 */
import { useSyncExternalStore } from "react";

export type Peer = {
  yeti: string;
  town: string;
  x: number;
  z: number;
  heading: number;
  /** 0 out in town on foot, 1 indoors, 2 on the hill, 3 in the ring, 4 out in town on a board. */
  scene: number;
};

/** The scene a yeti says it is in while it rides its board about the town. */
export const ON_A_BOARD = 4;

/** Where a rider last said it was, and when that was heard. */
export type Ride = {
  z: number;
  x: number;
  speed: number;
  /** How high off the snow it is. */
  air: number;
  /** 1 tucked, 2 braking, 4 tumbling, 8 over the line. */
  flags: number;
  heard: number;
};

export const live = {
  status: "off" as "off" | "connecting" | "on",
  peers: new Map<string, Peer>(),
  /** The race room this player has stepped into, and who else is in it right now. */
  room: null as string | null,
  roomies: [] as string[],
  invites: [] as { from: string; room: string }[],
  rides: new Map<string, Ride>(),
  /** The times riders in the room have said they finished in, in milliseconds. */
  finished: new Map<string, number>(),
  /** Goes up each time the host of the room says go. */
  starts: 0,
  /** The last thing each yeti said out loud, and when. */
  said: new Map<string, { text: string; heard: number }>(),
};

const listeners = new Set<() => void>();
let version = 0;
/** Tell React that something it shows has changed. */
function changed() {
  version += 1;
  for (const listener of listeners) listener();
}

/** Re-render when who is here, the room, the invitations or what has been said changes. */
export function useLive(): number {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => version,
  );
}

let socket: WebSocket | null = null;
let me: { yeti: string; town: string } | null = null;
let retry: ReturnType<typeof setTimeout> | undefined;
let waited = 0;

const address = () =>
  (import.meta.env.VITE_LIVE_URL as string | undefined) ??
  `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/live`;

function send(message: object) {
  if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
}

type Message = Record<string, any>;

function hear(message: Message) {
  switch (message.t) {
    case "peers":
      live.peers.clear();
      for (const peer of message.list as Message[]) {
        live.peers.set(peer.yeti, { yeti: peer.yeti, town: peer.town, x: peer.x, z: peer.z, heading: peer.h, scene: peer.s });
      }
      return changed();
    case "here":
      live.peers.set(message.yeti, { yeti: message.yeti, town: message.town, x: 0, z: 0, heading: 0, scene: 0 });
      return changed();
    case "gone":
      live.peers.delete(message.yeti);
      live.rides.delete(message.yeti);
      return changed();
    case "tick":
      for (const [yeti, x, z, heading, scene] of message.at as [string, number, number, number, number][]) {
        const peer = live.peers.get(yeti);
        if (!peer) continue;
        const moved = peer.scene !== scene;
        Object.assign(peer, { x, z, heading, scene });
        // Going indoors or out to the hill is something the town shows; a step is not.
        if (moved) changed();
      }
      return;
    case "invite":
      if (!live.invites.some((invite) => invite.room === message.room)) {
        live.invites = [...live.invites, { from: message.from, room: message.room }];
        changed();
      }
      return;
    case "roomies":
      if (message.room === live.room) {
        live.roomies = message.who;
        changed();
      }
      return;
    case "go":
      if (message.room === live.room) {
        live.starts += 1;
        changed();
      }
      return;
    case "ride": {
      const [z, x, speed, air, flags] = message.d as number[];
      live.rides.set(message.yeti, { z, x, speed, air, flags, heard: performance.now() });
      return;
    }
    case "done":
      live.finished.set(message.yeti, message.ms);
      return changed();
    case "say":
      live.said.set(message.yeti, { text: message.text, heard: performance.now() });
      return changed();
  }
}

function open() {
  if (!me) return;
  live.status = "connecting";
  const mine = new WebSocket(address());
  socket = mine;
  mine.addEventListener("open", () => {
    if (socket !== mine || !me) return;
    waited = 0;
    live.status = "on";
    send({ t: "hello", ...me });
    // Back after a dropped connection: step into the room again.
    if (live.room) send({ t: "room", room: live.room });
    changed();
  });
  mine.addEventListener("message", (event) => {
    if (socket !== mine) return;
    try {
      hear(JSON.parse(String(event.data)));
    } catch {
      // Not something the relay sends; leave it.
    }
  });
  mine.addEventListener("close", () => {
    if (socket !== mine) return;
    socket = null;
    live.status = "off";
    live.peers.clear();
    live.roomies = [];
    changed();
    // Try again, a little later each time, for as long as the game is open.
    waited = Math.min(waited + 1, 5);
    retry = setTimeout(open, waited * 3000);
  });
}

/** Connect as this yeti. Returns what to call to disconnect. */
export function goLive(yeti: string, town: string): () => void {
  me = { yeti, town };
  open();
  return () => {
    me = null;
    clearTimeout(retry);
    const mine = socket;
    socket = null;
    mine?.close();
    live.status = "off";
    live.peers.clear();
    changed();
  };
}

/** Say where this yeti is. The caller decides how often. */
export function tellAt(x: number, z: number, heading: number, scene: number) {
  send({ t: "at", x, z, h: heading, s: scene });
}

/** Step into a race room, or out of the one this yeti is in. */
export function enterRoom(room: string | null) {
  if (live.room === room) return;
  live.room = room;
  live.roomies = [];
  live.rides.clear();
  live.finished.clear();
  send({ t: "room", room });
  changed();
}

export function invite(to: string, room: string) {
  send({ t: "invite", to, room });
}

/** Put an invitation aside, taken up or not. */
export function dropInvite(room: string) {
  live.invites = live.invites.filter((entry) => entry.room !== room);
  changed();
}

/** The host says go: everyone in the room sets off. */
export function tellGo() {
  send({ t: "go" });
}

export function tellRide(z: number, x: number, speed: number, air: number, flags: number) {
  send({ t: "ride", d: [Math.round(z * 100) / 100, Math.round(x * 100) / 100, Math.round(speed * 10) / 10, Math.round(air * 100) / 100, flags] });
}

export function tellDone(ms: number) {
  send({ t: "done", ms });
}

/** Say something out loud to whoever is in town. */
export function say(text: string) {
  send({ t: "say", text });
}
