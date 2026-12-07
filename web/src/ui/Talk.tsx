/**
 * A quick chat with a yeti you stopped in the street. You pick what to say from a short list,
 * and it answers from what the chain knows about it and about the town.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import type { Resident } from "../chain/types";
import { levelOf, project } from "../game/rules";
import { aboutThemselves, directions, greeting, spoken, townNews, type TownTalk } from "../game/talk";
import { DENS, ORIGINS, yetiName } from "../game/tables";
import { YetiArt } from "./art";
import { whatTheyRemember } from "./mind";

type Line = { from: "them" | "me"; text: string };

/** What a race takes out of a yeti. Mirrors `RACE_CHILL` in journal.move. */
const RACE_CHILL = 10;
/** What a bout takes. Mirrors `BOUT_CHILL` in kombat.move. */
const BOUT_CHILL = 15;

/** Somewhere the player can ask the way to. */
export type Landmark = { id: string; name: string; x: number; z: number };

export function Talk({
  them,
  myName,
  here,
  landmarks,
  town,
  onWalk,
  onGift,
  onVisit,
  onRace,
  chill,
  starting,
  onFight,
  squaringUp,
  onSay,
  onClose,
}: {
  them: Resident;
  /** What the player's own yeti is called, which is how the other one knows it. */
  myName: string;
  /** Where the player's yeti stands, for giving directions. */
  here: { x: number; z: number };
  landmarks: Landmark[];
  town: TownTalk;
  /** Walk to a landmark the yeti pointed out. */
  onWalk: (id: string) => void;
  onGift: () => void;
  onVisit: () => void;
  /** Challenge this yeti to a snowboard race. */
  onRace: () => void;
  /** How much chill the player's yeti has. A race takes ten. */
  chill: number;
  /** True while the chain is being asked for a course. */
  starting: boolean;
  /** Challenge this yeti to a bout in the ice ring. */
  onFight: () => void;
  /** True while the chain is being asked to start a bout. */
  squaringUp: boolean;
  /** Told what each side last said, so it can be shown over their heads. */
  onSay: (mine: string | null, theirs: string) => void;
  onClose: () => void;
}) {
  const view = useMemo(() => project(them, town.now), [them, town.now]);
  const name = yetiName(them.nameAdj, them.nameNoun);
  const [lines, setLines] = useState<Line[]>(() => [{ from: "them", text: greeting(view, them.house + them.shifts) }]);
  const [asking, setAsking] = useState<"menu" | "where">("menu");
  /** The place last asked about, so the yeti can be taken up on its directions. */
  const [pointed, setPointed] = useState<Landmark | null>(null);
  const asked = useRef(0);
  /** True while the other yeti is thinking back, which means asking Walrus what it has kept. */
  const [recalling, setRecalling] = useState(false);
  const log = useRef<HTMLDivElement>(null);

  // Keep the newest line in view, and say it out loud in the town.
  const tell = useRef(onSay);
  tell.current = onSay;
  useEffect(() => {
    log.current?.scrollTo({ top: log.current.scrollHeight });
    const last = (from: Line["from"]) => [...lines].reverse().find((line) => line.from === from)?.text ?? null;
    tell.current(last("me"), last("them") ?? "");
  }, [lines]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const say = (mine: string, theirs: string) =>
    setLines((before) => [...before, { from: "me", text: mine }, { from: "them", text: theirs }]);

  return (
    <div className="hud talk" role="dialog" aria-label={`Talking to ${name}`}>
      <header className="talk-head">
        <YetiArt look={them.look} hat={them.hat} size={46} />
        <div>
          <h2>{name}</h2>
          <p>
            {ORIGINS[view.origin].name} · Level {levelOf(view.xp)} · {DENS[view.den].name} at number {them.house + 1}
          </p>
        </div>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
          ×
        </button>
      </header>

      <div className="talk-log" ref={log} aria-live="polite">
        {lines.map((line, index) => (
          <p key={index} className={`bubble bubble-${line.from}`}>
            {line.text}
          </p>
        ))}
      </div>

      {asking === "where" ? (
        <div className="talk-options">
          <div className="talk-places">
            {landmarks.map((place) => (
              <button
                key={place.id}
                type="button"
                className="pill"
                onClick={() => {
                  say(`Where is ${spoken(place.name)}?`, directions(here, place, place.name));
                  setPointed(place);
                  setAsking("menu");
                }}
              >
                {place.name}
              </button>
            ))}
          </div>
          <button type="button" className="talk-option" onClick={() => setAsking("menu")}>
            Never mind
          </button>
        </div>
      ) : (
        <div className="talk-options">
          {pointed && (
            <button type="button" className="talk-option talk-go" onClick={() => onWalk(pointed.id)}>
              Thanks. Walk me to {spoken(pointed.name)}
            </button>
          )}
          <button type="button" className="talk-option" onClick={() => setAsking("where")}>
            Where can I find…?
          </button>
          <button
            type="button"
            className="talk-option"
            onClick={() => say("What is going on round here?", townNews(asked.current++, town))}
          >
            What is going on round here?
          </button>
          <button
            type="button"
            className="talk-option"
            onClick={() => say("How are you getting on?", aboutThemselves(them, town.now))}
          >
            How are you getting on?
          </button>
          <button
            type="button"
            className="talk-option"
            disabled={recalling}
            onClick={async () => {
              // It answers from its own memory, which is kept on Walrus: what you did together,
              // and what you did to it while its player was away.
              setRecalling(true);
              setLines((before) => [
                ...before,
                { from: "me", text: "What do you remember about me?" },
                { from: "them", text: "Let me think…" },
              ]);
              const answer = await whatTheyRemember(them, myName);
              setLines((before) => [...before.slice(0, -1), { from: "them", text: answer }]);
              setRecalling(false);
            }}
          >
            What do you remember about me?
          </button>
          <button
            type="button"
            className="talk-option talk-race"
            onClick={onRace}
            disabled={starting || squaringUp || chill < RACE_CHILL}
          >
            {starting
              ? "Getting a course from the chain…"
              : chill < RACE_CHILL
                ? `Race you down the hill! (needs ${RACE_CHILL} chill)`
                : `Race you down the hill! · ${RACE_CHILL} chill`}
          </button>
          <button
            type="button"
            className="talk-option talk-race"
            onClick={onFight}
            disabled={starting || squaringUp || chill < BOUT_CHILL}
          >
            {squaringUp
              ? "Stepping into the ring…"
              : chill < BOUT_CHILL
                ? `Fight me in the ice ring! (needs ${BOUT_CHILL} chill)`
                : `Fight me in the ice ring! · ${BOUT_CHILL} chill`}
          </button>
          <button type="button" className="talk-option" onClick={onVisit}>
            Can I see your den?
          </button>
          <button type="button" className="talk-option" onClick={onGift}>
            I have something for you
          </button>
          <button type="button" className="talk-option" onClick={onClose}>
            Bye
          </button>
        </div>
      )}
    </div>
  );
}
