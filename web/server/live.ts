/**
 * The live relay: what lets players see each other.
 *
 * It keeps who is connected and where they are standing, passes on invitations to a race,
 * and hands each rider's position to the others in its race room. That is all it does. It
 * holds nothing of value and decides nothing: who is in a race, the course and every time
 * are on chain, and each player's own device reads them from there.
 *
 * It trusts what a connection says about which yeti it is. Pretending to be another yeti
 * would let someone move that yeti's figure about on other screens and speak for it, and
 * nothing more: no move in the game is made here.
 *
 * Framework-free, like the sponsor: sockets in, text out. `socket.ts` puts it on a Node HTTP
 * server, which is how the dev server and `pnpm live` both run it.
 */

/** One connection, as far as the relay needs to know: somewhere to send text, and a way to hang up. */
export type Socket = { send(text: string): void; close(): void };

type Client = {
  socket: Socket;
  yeti: string;
  town: string;
  x: number;
  z: number;
  heading: number;
  /** 0 out in town, 1 indoors, 2 on the hill, 3 in the ring. */
  scene: number;
  /** True if it has moved since the others were last told. */
  moved: boolean;
  /** The race room it is in, if any. */
  room: string | null;
  /** For the rate limit: the second being counted, and how many messages it has had. */
  second: number;
  count: number;
};

const OBJECT_ID = /^0x[0-9a-f]{64}$/;
const MOST_CLIENTS = 300;
/** A rider sends its position a dozen times a second and a walker five, so this is generous. */
const MOST_A_SECOND = 60;
const LONGEST_MESSAGE = 2048;
const LONGEST_REMARK = 140;

const finite = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);

export class Hub {
  private clients = new Map<Socket, Client>();
  private byYeti = new Map<string, Client>();

  /** How many players are connected. */
  get size() {
    return this.clients.size;
  }

  receive(socket: Socket, text: string, now = Date.now()) {
    if (text.length > LONGEST_MESSAGE) return;
    let message: Record<string, unknown>;
    try {
      message = JSON.parse(text);
    } catch {
      return;
    }
    if (!message || typeof message !== "object") return;
    if (message.t === "hello") return this.hello(socket, message);
    const client = this.clients.get(socket);
    if (!client) return;
    const second = Math.floor(now / 1000);
    if (second !== client.second) {
      client.second = second;
      client.count = 0;
    }
    if (++client.count > MOST_A_SECOND) return;

    switch (message.t) {
      case "at":
        if (finite(message.x) && finite(message.z) && finite(message.h) && finite(message.s)) {
          Object.assign(client, { x: message.x, z: message.z, heading: message.h, scene: message.s, moved: true });
        }
        break;
      case "invite": {
        const { to, room } = message;
        if (typeof to === "string" && typeof room === "string" && OBJECT_ID.test(room)) {
          this.tell(this.byYeti.get(to), { t: "invite", from: client.yeti, room });
        }
        break;
      }
      case "room": {
        const before = client.room;
        client.room = typeof message.room === "string" && OBJECT_ID.test(message.room) ? message.room : null;
        if (before && before !== client.room) this.roomies(before);
        if (client.room) this.roomies(client.room);
        break;
      }
      case "go":
        this.toRoom(client, { t: "go", room: client.room, from: client.yeti }, true);
        break;
      case "ride":
        if (Array.isArray(message.d) && message.d.length <= 8 && message.d.every(finite)) {
          this.toRoom(client, { t: "ride", yeti: client.yeti, d: message.d }, false);
        }
        break;
      case "done":
        if (finite(message.ms)) this.toRoom(client, { t: "done", yeti: client.yeti, ms: message.ms }, false);
        break;
      case "say":
        if (typeof message.text === "string" && message.text.trim()) {
          const said = { t: "say", yeti: client.yeti, text: message.text.trim().slice(0, LONGEST_REMARK) };
          for (const other of this.clients.values()) {
            if (other !== client && other.town === client.town) this.tell(other, said);
          }
        }
        break;
    }
  }

  disconnect(socket: Socket) {
    const client = this.clients.get(socket);
    if (!client) return;
    this.clients.delete(socket);
    // A newer connection for the same yeti may have taken its place already.
    if (this.byYeti.get(client.yeti) !== client) return;
    this.byYeti.delete(client.yeti);
    this.everyone({ t: "gone", yeti: client.yeti });
    if (client.room) this.roomies(client.room);
  }

  /** Called five times a second: tell everyone where those that have moved now are. */
  tick() {
    const at: [string, number, number, number, number][] = [];
    for (const client of this.clients.values()) {
      if (!client.moved) continue;
      client.moved = false;
      at.push([client.yeti, round(client.x), round(client.z), round(client.heading), client.scene]);
    }
    if (at.length > 0) this.everyone({ t: "tick", at });
  }

  private hello(socket: Socket, message: Record<string, unknown>) {
    const { yeti, town } = message;
    if (typeof yeti !== "string" || typeof town !== "string" || !OBJECT_ID.test(yeti) || !OBJECT_ID.test(town)) return;
    if (this.clients.has(socket)) return;
    if (this.clients.size >= MOST_CLIENTS) return socket.close();
    // One connection a yeti: a second tab takes over from the first.
    const before = this.byYeti.get(yeti);
    if (before) {
      this.clients.delete(before.socket);
      before.socket.close();
      // The new connection starts outside any room, so the old one's room is a rider short.
      if (before.room) this.roomies(before.room);
    }
    const client: Client = { socket, yeti, town, x: 0, z: 0, heading: 0, scene: 0, moved: false, room: null, second: 0, count: 0 };
    const others = [...this.clients.values()].map((other) => ({
      yeti: other.yeti,
      town: other.town,
      x: round(other.x),
      z: round(other.z),
      h: round(other.heading),
      s: other.scene,
    }));
    this.clients.set(socket, client);
    this.byYeti.set(yeti, client);
    this.tell(client, { t: "peers", list: others });
    for (const other of this.clients.values()) {
      if (other !== client) this.tell(other, { t: "here", yeti, town });
    }
  }

  /** Tell everyone in a room who is in it now. */
  private roomies(room: string) {
    const here = [...this.clients.values()].filter((client) => client.room === room);
    const who = here.map((client) => client.yeti);
    for (const client of here) this.tell(client, { t: "roomies", room, who });
  }

  private toRoom(from: Client, message: object, andSender: boolean) {
    if (!from.room) return;
    const text = JSON.stringify(message);
    for (const client of this.clients.values()) {
      if (client.room === from.room && (andSender || client !== from)) client.socket.send(text);
    }
  }

  private everyone(message: object) {
    const text = JSON.stringify(message);
    for (const client of this.clients.values()) client.socket.send(text);
  }

  private tell(client: Client | undefined, message: object) {
    client?.socket.send(JSON.stringify(message));
  }
}

/** Positions are sent to the nearest centimetre: nothing needs them finer, and it keeps messages short. */
const round = (value: number) => Math.round(value * 100) / 100;

/** The path the relay answers on, on whichever server it is put. */
export const LIVE_PATH = "/live";
