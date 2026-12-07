/**
 * Checks the live relay without a browser: starts it on a spare port, connects three players
 * to it over real WebSockets, and has them do what players do.
 *
 *   pnpm live-check
 *
 * It touches neither the chain nor the dev server.
 */
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { Hub, LIVE_PATH } from "../server/live";
import { relay } from "../server/socket";

function check(ok: boolean, what: string) {
  console.log(`  ${ok ? "ok" : "FAILED"}  ${what}`);
  if (!ok) process.exitCode = 1;
}

const hub = new Hub();
const server = createServer();
server.on("upgrade", relay(hub));
await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
const { port } = server.address() as AddressInfo;
const beat = setInterval(() => hub.tick(), 50);

const id = (digit: string) => `0x${digit.repeat(64)}`;
const TOWN = id("a");
const ROOM = id("f");

type Message = Record<string, any>;
type Player = { socket: WebSocket; heard: Message[]; yeti: string };

/** Connect a player and say who it is. */
async function join(digit: string, town = TOWN): Promise<Player> {
  const socket = new WebSocket(`ws://127.0.0.1:${port}${LIVE_PATH}`);
  const heard: Message[] = [];
  socket.addEventListener("message", (event) => heard.push(JSON.parse(String(event.data))));
  await new Promise<void>((resolve, reject) => {
    socket.addEventListener("open", () => resolve());
    socket.addEventListener("error", () => reject(new Error("could not connect")));
  });
  socket.send(JSON.stringify({ t: "hello", yeti: id(digit), town }));
  return { socket, heard, yeti: id(digit) };
}

const say = (player: Player, message: Message) => player.socket.send(JSON.stringify(message));
const pause = (ms = 120) => new Promise((resolve) => setTimeout(resolve, ms));
/** The last message of a kind a player has heard. */
const last = (player: Player, kind: string) => [...player.heard].reverse().find((message) => message.t === kind);

console.log("who is here");
const alice = await join("1");
await pause();
check(last(alice, "peers")?.list.length === 0, "the first to arrive is told nobody else is here");
const bob = await join("2");
const carol = await join("3", id("b"));
await pause();
check(last(bob, "peers")?.list.length === 1, "the second is told about the first");
check(last(alice, "here")?.yeti === carol.yeti, "and those already here are told who has arrived");
check(hub.size === 3, "three are connected");

console.log("where they are");
say(alice, { t: "at", x: 12.345, z: -6.5, h: 1.5, s: 0 });
await pause();
const tick = last(bob, "tick");
check(tick?.at[0][0] === alice.yeti && tick.at[0][1] === 12.35 && tick.at[0][2] === -6.5, "a move is passed on, to the nearest centimetre");
const ticks = bob.heard.filter((message) => message.t === "tick").length;
await pause();
check(bob.heard.filter((message) => message.t === "tick").length === ticks, "and nothing is sent while nobody moves");

console.log("talking");
say(alice, { t: "say", text: "  Brr.  " });
await pause();
check(last(bob, "say")?.text === "Brr." && last(bob, "say")?.yeti === alice.yeti, "what one says is heard in its own town");
check(last(carol, "say") === undefined, "and not in another");

console.log("a race room");
say(alice, { t: "invite", to: bob.yeti, room: ROOM });
await pause();
check(last(bob, "invite")?.from === alice.yeti && last(bob, "invite")?.room === ROOM, "an invitation reaches the yeti it is for");
check(last(carol, "invite") === undefined, "and nobody else");
say(alice, { t: "room", room: ROOM });
say(bob, { t: "room", room: ROOM });
await pause();
check(last(alice, "roomies")?.who.length === 2, "both are told who is in the room");
say(alice, { t: "go" });
await pause();
check(last(alice, "go")?.from === alice.yeti && last(bob, "go")?.room === ROOM, "the start reaches everyone in the room, the host too");
check(last(carol, "go") === undefined, "and nobody outside it");
say(alice, { t: "ride", d: [120.5, -2.25, 18.4, 0, 1] });
await pause();
check(last(bob, "ride")?.yeti === alice.yeti && last(bob, "ride")?.d[0] === 120.5, "a rider's position reaches the other riders");
check(last(alice, "ride") === undefined, "and is not sent back to the rider");
say(bob, { t: "done", ms: 41_250 });
await pause();
check(last(alice, "done")?.ms === 41_250, "a finishing time is passed on");

console.log("what it will not pass on");
say(alice, { t: "ride", d: [1, 2, "three"] });
say(alice, { t: "invite", to: bob.yeti, room: "not a room" });
alice.socket.send("not json");
alice.socket.send(JSON.stringify({ t: "say", text: "x".repeat(5000) }));
await pause();
check(bob.heard.filter((message) => message.t === "ride").length === 1, "a position that is not all numbers is dropped");
check(bob.heard.filter((message) => message.t === "invite").length === 1, "so is an invitation to something that is not a room");
check(bob.heard.filter((message) => message.t === "say").length === 1, "and a message far too long");
const before = bob.heard.length;
for (let index = 0; index < 200; index++) say(alice, { t: "ride", d: [index] });
await pause(200);
check(bob.heard.length - before <= 60, `a flood is cut off at sixty messages a second (${bob.heard.length - before} got through)`);

console.log("leaving");
const again = await join("2");
await pause();
check(hub.size === 3, "a second connection for the same yeti takes over from the first");
await new Promise<void>((resolve) => {
  if (bob.socket.readyState === WebSocket.CLOSED) resolve();
  else bob.socket.addEventListener("close", () => resolve());
  setTimeout(resolve, 500);
});
check(bob.socket.readyState === WebSocket.CLOSED, "and the first is hung up on");
again.socket.close();
await pause();
check(last(alice, "gone")?.yeti === again.yeti, "everyone is told when a player leaves");
check(last(alice, "roomies")?.who.length === 1, "and the room is told too");
check(hub.size === 2, "two are left");

clearInterval(beat);
alice.socket.close();
carol.socket.close();
server.close();
console.log(process.exitCode ? "\nSOME CHECKS FAILED" : "\nALL CHECKS PASSED");
