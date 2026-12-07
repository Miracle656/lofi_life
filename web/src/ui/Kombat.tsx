/**
 * What is on screen during a bout in the ice ring: each yeti's health, guard and chill, the
 * clock, the rounds won, the run of blows in progress, the call that opens and closes each
 * round, and at the end who won.
 *
 * The bout itself runs in the 3D scene and keeps its state outside React (see kombatState.ts).
 * This looks at that state twenty times a second.
 */
import { useEffect, useRef, useState } from "react";
import type { Kombat } from "../chain/types";
import { txUrl } from "../config";
import { ROUNDS_TO_WIN, SNOWBALL_CHILL, winnerOf } from "../game/kombat";
import { kombat } from "../world/kombatState";
import { setSound, soundIsOn, wake } from "../world/sfx";
import { Button } from "./kit";
import type { RaceSaved } from "./Race";

/** How a bout went, as it is put on chain. */
export type BoutOutcome = { roundsWon: number; roundsLost: number };

function useTick(ms: number) {
  const [, redraw] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => redraw((count) => count + 1), ms);
    return () => clearInterval(timer);
  }, [ms]);
}

const ENDED = { knockout: "K.O.!", "ring out": "RING OUT!", time: "TIME!", draw: "DRAW" } as const;

/**
 * One corner: a name, the rounds it has won, the health left with what the last blows took
 * still draining away behind it, and under that the guard and the chill.
 */
function Corner({ name, side, wins, trail }: { name: string; side: 0 | 1; wins: number; trail: number }) {
  const { bout } = kombat;
  const fighter = bout.fighters[side];
  const stung = bout.blow && bout.blow.on === side && bout.time - bout.blow.at < 0.7 ? bout.blow : null;
  // The run of blows this corner is landing on the other.
  const run = bout.combo[side] >= 2 && bout.time - bout.comboAt[side] < 1.3 ? bout.combo[side] : 0;
  return (
    <div className={`kombat-corner ${side === 0 ? "mine" : "theirs"}`}>
      <div className="kombat-name">
        <strong>{name}</strong>
        <span className="kombat-pips" aria-label={`${wins} of ${ROUNDS_TO_WIN} rounds won`}>
          {Array.from({ length: ROUNDS_TO_WIN }, (_, pip) => (
            <i key={pip} className={pip < wins ? "won" : ""} />
          ))}
        </span>
      </div>
      <div className="kombat-health" role="meter" aria-label={`${name}'s health`} aria-valuenow={fighter.health}>
        <b style={{ width: `${trail}%` }} />
        <span style={{ width: `${fighter.health}%` }} className={fighter.health <= 30 ? "low" : ""} />
      </div>
      <div className="kombat-small">
        <div className="kombat-bar guard" title="Guard: blocking wears it down">
          <span style={{ width: `${fighter.guard}%` }} />
        </div>
        <div
          className={`kombat-bar chill${fighter.chill >= 100 ? " full" : fighter.chill >= SNOWBALL_CHILL ? " some" : ""}`}
          title="Chill: 40 throws a snowball, a full bar is an Avalanche"
        >
          <span style={{ width: `${fighter.chill}%` }} />
        </div>
      </div>
      {stung && <em className={`kombat-pop${stung.blocked ? " blocked" : ""}`}>{stung.blocked ? "Blocked" : `-${stung.damage}`}</em>}
      {run > 0 && (
        // Keyed by the count, so each blow makes it jump.
        <div key={run} className={`kombat-run${run >= 5 ? " hot" : ""}`}>
          {run} <small>HITS</small>
        </div>
      )}
    </div>
  );
}

export function KombatHud({
  myName,
  rivalName,
  saved,
  record,
  busy,
  onFinished,
  onAgain,
  onLeave,
}: {
  myName: string;
  rivalName: string;
  saved: RaceSaved;
  /** The player's fighting record on chain. */
  record: Kombat | undefined;
  busy: string | null;
  /** Called once, when the bout is decided, so it can be put on chain. */
  onFinished: (outcome: BoutOutcome) => void;
  onAgain: () => void;
  onLeave: () => void;
}) {
  useTick(50);
  const { bout } = kombat;
  const [sound, setSoundOn] = useState(soundIsOn);
  const reported = useRef(false);
  useEffect(() => {
    if (reported.current || bout.phase !== "done") return;
    reported.current = true;
    onFinished({ roundsWon: bout.wins[0], roundsLost: bout.wins[1] });
  });
  // What a blow took drains away a moment after the bar itself has dropped.
  const trails = useRef<[number, number]>([100, 100]);
  bout.fighters.forEach((fighter, side) => {
    const before = trails.current[side];
    trails.current[side] = fighter.health >= before ? fighter.health : Math.max(fighter.health, before - 1.6);
  });

  if (bout.phase === "done") {
    const won = winnerOf(bout) === 0;
    return (
      <div className={`hud race-result kombat-result${won ? " won" : ""}`} role="dialog" aria-label="Bout result">
        <p className="eyebrow">Best of three</p>
        <h2>{won ? "YOU WIN!" : "YOU LOSE"}</h2>
        <p className="kombat-score">
          <span>{myName}</span>
          <strong>
            {bout.wins[0]} – {bout.wins[1]}
          </strong>
          <span>{rivalName}</span>
        </p>
        <p className={`race-saved${saved === "failed" ? " warn" : ""}`}>
          {saved === null && "Putting the bout on chain…"}
          {saved === "failed" && "This bout could not be put on chain."}
          {saved !== null && saved !== "failed" && (
            <>
              On chain.{" "}
              <a href={txUrl(saved.digest)} target="_blank" rel="noreferrer">
                See the transaction
              </a>
            </>
          )}
          {record && record.bouts > 0 && (
            <>
              {" "}
              Your record: {record.bouts} bout{record.bouts === 1 ? "" : "s"}, {record.wins} won.
            </>
          )}
        </p>
        <div className="row">
          <Button variant="soft" onClick={onLeave} disabled={busy !== null}>
            Back to town
          </Button>
          <Button onClick={onAgain} busy={busy === "bout-start"} disabled={busy !== null}>
            Fight again · 15 chill
          </Button>
        </div>
        <p className="fine">
          You fought {rivalName}'s yeti, which the game played as well as its level, read from the chain, allows. The
          result is taken on trust: the chain can only check that the bout was started, that it lasted long enough,
          and that the score is one a best of three can end on. Nothing is paid for it.
        </p>
      </div>
    );
  }

  // The round that decides it is called as such.
  const deciding = bout.wins[0] === ROUNDS_TO_WIN - 1 && bout.wins[1] === ROUNDS_TO_WIN - 1;
  const ended = bout.phase === "over" ? bout.ended : null;
  const call =
    bout.phase === "ready"
      ? deciding
        ? "FINAL ROUND"
        : `ROUND ${bout.round}`
      : bout.phase === "fight" && bout.phaseTime < 0.9
        ? "FIGHT!"
        : ended
          ? ENDED[ended.how]
          : "";
  const under =
    bout.phase === "ready"
      ? "Best of three: first to win two rounds"
      : ended
        ? ended.winner < 0
          ? "Nobody takes it: the round is fought again"
          : `${ended.perfect ? "PERFECT! " : ""}${ended.winner === 0 ? "You take" : `${rivalName} takes`} round ${bout.round}`
        : "";
  const mine = bout.fighters[0];
  return (
    <>
      <div className="hud kombat-top">
        <Corner name={myName} side={0} wins={bout.wins[0]} trail={trails.current[0]} />
        <div className="kombat-clock">
          <strong>{Math.ceil(bout.clock)}</strong>
          <span>{deciding ? "Final round" : `Round ${bout.round} of 3`}</span>
        </div>
        <Corner name={rivalName} side={1} wins={bout.wins[1]} trail={trails.current[1]} />
      </div>

      {call && (
        // Keyed by its words, so each new call slams in afresh.
        <div key={call} className={`hud kombat-call${ended ? " ended" : ""}${call === "FIGHT!" ? " go" : ""}`}>
          {call}
          {under && <small>{under}</small>}
          {ended && ended.winner >= 0 && (
            <span className="kombat-tally">
              {myName} {bout.wins[0]} – {bout.wins[1]} {rivalName}
            </span>
          )}
        </div>
      )}

      {bout.phase === "fight" && mine.chill >= SNOWBALL_CHILL && (
        <div className={`hud kombat-ready${mine.chill >= 100 ? " full" : ""}`}>
          {mine.chill >= 100 ? (
            <>
              AVALANCHE READY: press <kbd>I</kbd>
            </>
          ) : (
            <>
              Snowball ready: press <kbd>U</kbd>
            </>
          )}
        </div>
      )}

      <button
        type="button"
        className="hud kombat-sound"
        onClick={() => {
          wake();
          setSound(!sound);
          setSoundOn(!sound);
        }}
      >
        Sound {sound ? "on" : "off"}
      </button>

      <div className="hud race-foot kombat-keys">
        <p className="hint">
          <kbd>W</kbd>
          <kbd>A</kbd>
          <kbd>S</kbd>
          <kbd>D</kbd> move · <kbd>Space</kbd> flip out of the way, then <kbd>K</kbd> for a flying kick · hold{" "}
          <kbd>L</kbd> to block · <kbd>Esc</kbd> to leave
        </p>
        <p className="hint">
          <kbd>J</kbd>
          <kbd>J</kbd>
          <kbd>J</kbd> jab, cross, uppercut · <kbd>K</kbd>
          <kbd>K</kbd> kick, spinning kick · after an uppercut, hit it again in the air · <kbd>U</kbd> snowball ·{" "}
          <kbd>I</kbd> Avalanche
        </p>
      </div>
    </>
  );
}
