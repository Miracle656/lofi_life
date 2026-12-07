/**
 * The race room, as it appears on the phone: open one, ask the yetis that are playing right
 * now to join, and set everyone off down the same course.
 *
 * Who is in the room, the course and the times are on chain (rooms.move). Who is playing
 * right now, the invitations and where the riders are on the hill come over the live line
 * (live.ts), and a room still works without it: the chain sets everyone off, and they simply
 * do not see each other on the way down.
 */
import { useState } from "react";
import type { RaceRoom } from "../chain/types";
import { dropInvite, invite, live, useLive } from "../live/live";
import { Button, toast } from "./kit";
import { shorten } from "./panels";

/** What a race takes out of each rider. Mirrors `ENTRY_CHILL` in rooms.move. */
const ENTRY_CHILL = 10;
const MOST_RIDERS = 8;

const clockText = (ms: number) => `${Math.floor(ms / 60_000)}:${((ms % 60_000) / 1000).toFixed(1).padStart(4, "0")}`;

export function RaceRoomApp({
  me,
  chill,
  busy,
  roomId,
  room,
  nameOf,
  onOpen,
  onJoin,
  onStart,
  onLeave,
}: {
  me: { id: string; town: string };
  chill: number;
  busy: string | null;
  /** The room this yeti is in, and what the chain says of it. */
  roomId: string | null;
  room: RaceRoom | undefined;
  nameOf: (yetiId: string) => string;
  onOpen: () => void;
  onJoin: (roomId: string) => void;
  onStart: () => void;
  onLeave: () => void;
}) {
  useLive();
  const [asked, setAsked] = useState<string[]>([]);
  const [typed, setTyped] = useState("");
  const tooWarm = chill < ENTRY_CHILL;
  const connected = live.status === "on";
  // The yetis being played right now, in this town, that could be asked along.
  const playing = [...live.peers.values()].filter((peer) => peer.town === me.town && peer.yeti !== me.id);
  const address = typed.trim().toLowerCase();

  if (!roomId) {
    return (
      <>
        <section className="card">
          <h2>Race together</h2>
          <p className="fine">
            Open a room, ask up to seven other yetis in, and ride the same course at the same time. The chain
            draws the course and keeps every time.
          </p>
          <Button block onClick={onOpen} busy={busy === "room-open"} disabled={busy !== null || tooWarm}>
            {tooWarm ? `Open a race room (needs ${ENTRY_CHILL} chill)` : `Open a race room · ${ENTRY_CHILL} chill`}
          </Button>
          <p className="fine">
            {connected
              ? playing.length === 0
                ? "Nobody else is playing in this town right now. You can still open a room and pass its address on."
                : `${playing.length} other ${playing.length === 1 ? "yeti is" : "yetis are"} playing in this town right now.`
              : "You are not connected to other players right now, so you cannot see who is playing or be seen on the hill. Rooms still work."}
          </p>
        </section>

        {live.invites.length > 0 && (
          <section className="card">
            <h2>You are invited</h2>
            {live.invites.map((entry) => (
              <div key={entry.room} className="offer">
                <div className="offer-terms">
                  <strong>{nameOf(entry.from)}</strong>
                  <span>asks you to a snowboard race</span>
                </div>
                <Button size="sm" variant="ghost" onClick={() => dropInvite(entry.room)} disabled={busy !== null}>
                  Not now
                </Button>
                <Button size="sm" onClick={() => onJoin(entry.room)} busy={busy === "room-join"} disabled={busy !== null || tooWarm}>
                  Join · {ENTRY_CHILL} chill
                </Button>
              </div>
            ))}
          </section>
        )}

        <section className="card">
          <h2>Join by address</h2>
          <p className="fine">A room has an address on chain. Paste one here to join a race from any town.</p>
          <input
            className="input"
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            placeholder="0x…"
            autoComplete="off"
            spellCheck={false}
            aria-label="Room address"
          />
          <Button
            block
            variant="soft"
            onClick={() => onJoin(address)}
            busy={busy === "room-join"}
            disabled={busy !== null || tooWarm || !/^0x[0-9a-f]{64}$/.test(address)}
          >
            Join this room · {ENTRY_CHILL} chill
          </Button>
        </section>
      </>
    );
  }

  if (!room) {
    return (
      <section className="card">
        <h2>Your race room</h2>
        <p className="fine">Reading the room from the chain…</p>
      </section>
    );
  }

  const host = room.host === me.id;
  const started = room.startedMs > 0;
  const inRoom = new Set(room.riders.map((rider) => rider.yeti));
  const board = started ? [...room.riders].sort((a, b) => (a.timeMs || Infinity) - (b.timeMs || Infinity)) : room.riders;
  const toAsk = playing.filter((peer) => !inRoom.has(peer.yeti));
  return (
    <>
      <section className="card">
        <h2>{started ? "The race" : "Your race room"}</h2>
        <p className="fine">
          {started
            ? "Times are listed as each rider puts its own on chain."
            : `${room.riders.length} of ${MOST_RIDERS} riders. ${host ? "Start when everyone you want is in." : `Waiting for ${nameOf(room.host)} to start the race.`}`}
        </p>
        {board.map((rider, index) => (
          <div key={rider.yeti} className={`offer${rider.yeti === me.id ? " mine" : ""}`}>
            <div className="offer-terms">
              <strong>
                {started && rider.timeMs > 0 ? `${index + 1}. ` : ""}
                {rider.yeti === me.id ? "You" : nameOf(rider.yeti)}
              </strong>
              <span>
                {rider.yeti === room.host ? "opened the room" : "joined"}
                {live.roomies.includes(rider.yeti) || rider.yeti === me.id ? " · here now" : connected ? " · away" : ""}
              </span>
            </div>
            <strong>{rider.timeMs > 0 ? clockText(rider.timeMs) : started ? "riding" : ""}</strong>
          </div>
        ))}
        {!started && host && (
          <Button block onClick={onStart} busy={busy === "room-start"} disabled={busy !== null}>
            {room.riders.length === 1 ? "Start the race on your own" : `Start the race for all ${room.riders.length}`}
          </Button>
        )}
        <div className="row">
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              void navigator.clipboard?.writeText(room.id);
              toast("The room's address is copied", "good");
            }}
          >
            Copy address {shorten(room.id)}
          </Button>
          <Button size="sm" variant="ghost" onClick={onLeave} disabled={busy !== null}>
            {started ? "Close" : "Leave the room"}
          </Button>
        </div>
      </section>

      {!started && host && (
        <section className="card">
          <h2>Ask a yeti in</h2>
          {!connected && <p className="fine">You are not connected to other players, so there is nobody to ask from here.</p>}
          {connected && toAsk.length === 0 && (
            <p className="fine">
              {room.riders.length >= MOST_RIDERS ? "The room is full." : "Nobody else is playing in this town right now."}
            </p>
          )}
          {toAsk.map((peer) => (
            <div key={peer.yeti} className="offer">
              <div className="offer-terms">
                <strong>{nameOf(peer.yeti)}</strong>
                <span>{["out in town", "indoors", "on the hill", "in the ring"][peer.scene] ?? "playing"}</span>
              </div>
              <Button
                size="sm"
                variant={asked.includes(peer.yeti) ? "ghost" : "soft"}
                disabled={room.riders.length >= MOST_RIDERS}
                onClick={() => {
                  invite(peer.yeti, room.id);
                  setAsked((before) => [...before, peer.yeti]);
                }}
              >
                {asked.includes(peer.yeti) ? "Asked" : "Ask"}
              </Button>
            </div>
          ))}
        </section>
      )}
    </>
  );
}
