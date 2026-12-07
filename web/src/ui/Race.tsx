/**
 * What is on screen during a snowboard race: the countdown, the clock, who is ahead, how far
 * there is to go, and at the bottom of the hill, who won.
 *
 * The race itself runs in the 3D scene and keeps its state outside React (see raceState.ts).
 * This looks at that state a few times a second, which is all these numbers need.
 *
 * There are two kinds of race. In a race of two the other yeti is ridden by the game. In a
 * race room every rider is a player, seen live, and the times that count are the ones each
 * of them puts on chain.
 */
import { useEffect, useRef, useState } from "react";
import type { Journal } from "../chain/types";
import { txUrl } from "../config";
import { live } from "../live/live";
import { race } from "../world/raceState";
import { Button } from "./kit";

/** How a race went, as it is put on chain. Times are in milliseconds. */
export type RaceOutcome = { timeMs: number; rivalMs: number; gates: number; crashes: number };
/** Whether the chain has the run yet: not yet, saved in this transaction, or refused. */
export type RaceSaved = null | { digest: string } | "failed";
/** A rider in a race room, and the time the chain holds for it: 0 until it has finished. */
export type RoomRider = { id: string; name: string; timeMs: number };

function useTick(ms: number) {
  const [, redraw] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => redraw((count) => count + 1), ms);
    return () => clearInterval(timer);
  }, [ms]);
}

/** "0:48.3" from seconds. */
const clockText = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${(seconds % 60).toFixed(1).padStart(4, "0")}`;

const POPS = { gate: "Through the gate!", crash: "Ouch!", land: "Landed it", jump: "", "": "" } as const;
const ORDINAL = ["1st", "2nd", "3rd", "4th", "5th", "6th", "7th", "8th"];

export function RaceHud({
  rivalName,
  riders,
  myId,
  saved,
  record,
  busy,
  onFinished,
  onAgain,
  onLeave,
}: {
  /** The yeti raced against, in a race of two. */
  rivalName?: string;
  /** Everyone in the room, in a race room, with the times the chain has. */
  riders?: RoomRider[];
  myId: string;
  saved: RaceSaved;
  /** The player's racing record on chain. */
  record: Journal | undefined;
  busy: string | null;
  /** Called once, when the player crosses the line, so the run can be put on chain. */
  onFinished: (outcome: RaceOutcome) => void;
  /** Race the same yeti again. Not offered in a race room. */
  onAgain?: () => void;
  onLeave: () => void;
}) {
  useTick(90);
  const { phase, clock, me, rival, course, field } = race;
  const reported = useRef(false);
  useEffect(() => {
    if (reported.current || phase !== "finished" || me.finishedAt === null) return;
    reported.current = true;
    onFinished({
      timeMs: Math.round(me.finishedAt * 1000),
      // Zero says the rival had not reached the bottom. A room has no one rival.
      rivalMs: riders || rival.finishedAt === null ? 0 : Math.round(rival.finishedAt * 1000),
      gates: me.gates,
      crashes: me.crashes,
    });
  });
  // Ahead of the player: anyone already over the line, or further down the hill.
  const place = 1 + field.filter((other) => other.finishedAt !== null || other.z > me.z).length;
  const pop = clock - me.eventAt < 0.9 ? POPS[me.event] : "";
  const share = (z: number) => `${Math.min(100, Math.max(0, (z / course.length) * 100))}%`;
  const record_ = record && record.races > 0 && (
    <>
      {" "}
      Your record: {record.races} race{record.races === 1 ? "" : "s"}, {record.wins} won, best{" "}
      {clockText(record.bestMs / 1000)}.
    </>
  );
  const savedLine = (
    <p className={`race-saved${saved === "failed" ? " warn" : ""}`}>
      {saved === null && "Putting your run on chain…"}
      {saved === "failed" && "This run could not be put on chain."}
      {saved !== null && saved !== "failed" && (
        <>
          On chain.{" "}
          <a href={txUrl(saved.digest)} target="_blank" rel="noreferrer">
            See the transaction
          </a>
        </>
      )}
      {record_}
    </p>
  );

  if (phase === "finished" && me.finishedAt !== null && riders) {
    const mine = me.finishedAt;
    // The chain's times are the ones that count. Until a rider's is in, what it has said over
    // the live line stands in for it, and the player's own is known here first.
    const board = riders
      .map((rider) => ({
        ...rider,
        seconds:
          rider.timeMs > 0
            ? rider.timeMs / 1000
            : rider.id === myId
              ? mine
              : live.finished.has(rider.id)
                ? live.finished.get(rider.id)! / 1000
                : null,
        onChain: rider.timeMs > 0,
      }))
      .sort((a, b) => (a.seconds ?? Infinity) - (b.seconds ?? Infinity));
    const stood = board.findIndex((rider) => rider.id === myId);
    const waiting = board.some((rider) => rider.seconds === null);
    return (
      <div className="hud race-result" role="dialog" aria-label="Race result">
        <p className="eyebrow">{waiting ? "Down the hill" : "Everyone is down"}</p>
        <h2>{stood === 0 ? (waiting ? "You lead!" : "You won!") : `You are ${ORDINAL[stood] ?? `${stood + 1}th`}`}</h2>
        <ol className="race-board">
          {board.map((rider, index) => (
            <li key={rider.id} className={rider.id === myId ? "me" : ""}>
              <span>{rider.seconds === null ? "·" : (ORDINAL[index] ?? index + 1)}</span>
              <strong>{rider.id === myId ? "You" : rider.name}</strong>
              <em>{rider.seconds === null ? "still on the hill" : clockText(rider.seconds)}</em>
              <small>{rider.seconds === null ? "" : rider.onChain ? "on chain" : "coming in"}</small>
            </li>
          ))}
        </ol>
        {savedLine}
        <div className="row">
          <Button onClick={onLeave} disabled={busy !== null}>
            Back to town
          </Button>
        </div>
        <p className="fine">
          Everyone rode the course the chain drew when the room was opened, and each rider's own device put its
          time on chain. A time is taken on trust: the chain can only check that the race was started and that this
          much time has passed.
        </p>
      </div>
    );
  }

  if (phase === "finished" && me.finishedAt !== null) {
    const mine = me.finishedAt;
    const theirs = rival.finishedAt;
    const won = theirs === null || mine <= theirs;
    return (
      <div className="hud race-result" role="dialog" aria-label="Race result">
        <p className="eyebrow">{won ? "First down the hill" : "Second down the hill"}</p>
        <h2>{won ? "You won!" : `${rivalName} won`}</h2>
        <dl className="facts">
          <div>
            <dt>Your time</dt>
            <dd>{clockText(mine)}</dd>
          </div>
          <div>
            <dt>{rivalName}</dt>
            <dd>{theirs === null ? "still on the hill" : clockText(theirs)}</dd>
          </div>
          <div>
            <dt>Gates</dt>
            <dd>
              {me.gates} of {course.gates.length}
            </dd>
          </div>
          <div>
            <dt>Crashes</dt>
            <dd>{me.crashes}</dd>
          </div>
        </dl>
        {theirs !== null && (
          <p className="fine">
            {won ? `You beat ${rivalName} by` : `${rivalName} beat you by`} {Math.abs(theirs - mine).toFixed(1)} seconds.
          </p>
        )}
        {savedLine}
        <div className="row">
          <Button variant="soft" onClick={onLeave} disabled={busy !== null}>
            Back to town
          </Button>
          {onAgain && (
            <Button onClick={onAgain} busy={busy === "race-start"} disabled={busy !== null}>
              Race again · 10 chill
            </Button>
          )}
        </div>
        <p className="fine">
          The chain drew this course and keeps your record. You raced {rivalName}'s yeti, ridden by the game as
          well as its level allows. Your time is taken on trust: the chain can only check that the race was
          started and that this much time has passed.
        </p>
      </div>
    );
  }

  return (
    <>
      <div className="hud race-top">
        <span className={`race-place${place === 1 ? " first" : ""}`}>
          {ORDINAL[place - 1] ?? `${place}th`}
          {riders ? ` of ${riders.length}` : ""}
        </span>
        <strong>{clockText(Math.max(0, clock))}</strong>
        <span>{Math.round(me.speed * 3.6)} km/h</span>
        <span>
          Gates {me.gates}/{course.gates.length}
        </span>
      </div>

      {phase === "countdown" && <div className="hud race-count">{Math.min(3, Math.max(1, Math.ceil(-clock)))}</div>}
      {phase === "racing" && clock < 0.9 && <div className="hud race-count go">Go!</div>}
      {phase === "racing" && pop && <div className={`hud race-pop${me.event === "crash" ? " bad" : ""}`}>{pop}</div>}

      <div className="hud race-foot">
        <div className="race-track" aria-label="How far down the hill each rider is">
          {field.map((other) => (
            <span key={other.id} className="race-dot rival" style={{ left: share(other.z) }} title={other.name} />
          ))}
          <span className="race-dot me" style={{ left: share(me.z) }} title="You" />
        </div>
        <p className="hint">
          <kbd>A</kbd>
          <kbd>D</kbd> steer · <kbd>W</kbd> tuck for speed · <kbd>S</kbd> brake · <kbd>Space</kbd> hop a rock · ride
          between the flags for a boost · <kbd>Esc</kbd> to leave
        </p>
      </div>
    </>
  );
}
