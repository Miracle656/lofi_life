/**
 * A yeti's mind, as the player meets it: the Memories app, the Instincts app, and the thing
 * that takes the controls when the player is away.
 *
 * What it remembers is kept on Walrus (see chain/memory.ts). What it does on its own is
 * decided by plain rules the player switches on (see game/instincts.ts). This file carries
 * those decisions out: it walks the yeti to the place and makes the move with the play key,
 * exactly as the player's own hands would, so nothing it does is any different on chain.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { blobUrl, memoryReady, recall, type Memory } from "../chain/memory";
import { buyIceTx, greetTx, openGiftTx, snackTx, trainTx, visitTx, workTx } from "../chain/tx";
import type { Gift, Resident, Yeti } from "../chain/types";
import {
  INSTINCTS,
  SPENDS,
  WAITS,
  decide,
  instinctsFrom,
  instinctsInWords,
  type Instincts,
  type Want,
} from "../game/instincts";
import { project } from "../game/rules";
import { ICE_PRICE, JOBS, SNACK, TRAIN, yetiName } from "../game/tables";
import { useMemories, type RunMove } from "../hooks";
import { whereIs } from "../world/chatter";
import type { Sight } from "../world/land";
import { PLACES, PLOTS, doorstep, type PlaceId } from "../world/layout";
import { wake } from "../world/sfx";
import { player, setRiding } from "../world/state";
import { Button, toast } from "./kit";

// ---------- time, in words ----------

function ago(at: number, now: number): string {
  if (!at) return "";
  const minutes = Math.round((now - at) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  return days === 1 ? "yesterday" : `${days} days ago`;
}

// ---------- Memories ----------

/** The Memories app: what the yeti remembers, latest first, and a way to ask it about something. */
export function MemoriesApp({ yeti, name }: { yeti: Yeti; name: string }) {
  const [asked, setAsked] = useState("");
  const [about, setAbout] = useState("");
  const [ready, setReady] = useState<boolean | null>(null);
  useEffect(() => void memoryReady().then(setReady), []);
  const memories = useMemories(yeti.id, about || undefined, ready === true);
  const now = Date.now();
  const list = memories.data?.memories ?? [];
  const stored = list.filter((memory) => memory.blob).length;
  const waiting = memories.data?.waiting ?? 0;

  return (
    <>
      <section className="card">
        <h2>What {name} remembers</h2>
        <p className="fine">
          Everything your yeti does, and everything other yetis do to it, is written down in its own words and kept on
          Walrus, where it stays whatever happens to this game. It remembers things that happened while you were away,
          too.
        </p>
        <form
          className="ask"
          onSubmit={(event) => {
            event.preventDefault();
            setAbout(asked.trim());
          }}
        >
          <input
            className="input"
            value={asked}
            maxLength={120}
            placeholder="Ask about a yeti, a place, the Thaw…"
            onChange={(event) => {
              setAsked(event.target.value);
              if (!event.target.value.trim()) setAbout("");
            }}
          />
          <Button size="sm" variant="soft" onClick={() => setAbout(asked.trim())} disabled={!asked.trim()}>
            Ask
          </Button>
        </form>
      </section>

      <section className="card">
        <h2>{about ? `About “${about}”` : "Lately"}</h2>
        {ready === false ? (
          <p className="fine">This server has nowhere to keep memories yet. Whoever runs it needs to run pnpm memory-setup.</p>
        ) : ready === null || memories.isLoading ? (
          <p className="fine">Thinking back…</p>
        ) : memories.isError ? (
          <p className="fine">Walrus Memory is not answering just now. Nothing is lost: it will be here when it does.</p>
        ) : list.length === 0 ? (
          <p className="fine">
            {about
              ? "Nothing comes to mind."
              : "Nothing yet. Work a shift, say hello to somebody or go and look at the hills, and it will remember."}
          </p>
        ) : (
          <ol className="memories">
            {list.map((memory, index) => (
              <MemoryLine key={`${memory.at}:${index}`} memory={memory} now={now} />
            ))}
          </ol>
        )}
        {list.length > 0 && !about && (
          <p className="fine">
            {stored} of these {stored === 1 ? "is" : "are"} stored on Walrus.{" "}
            {memories.data?.busy
              ? `Walrus Memory's test service is short of room just now, so ${waiting} ${waiting === 1 ? "is" : "are"} being kept here and sent again until it takes ${waiting === 1 ? "it" : "them"}. Nothing is lost.`
              : waiting > 0
                ? `${waiting} more ${waiting === 1 ? "is" : "are"} on the way: a new one takes a minute or two to get there.`
                : "A new one takes a minute or two to get there."}
          </p>
        )}
      </section>
    </>
  );
}

function MemoryLine({ memory, now }: { memory: Memory; now: number }) {
  return (
    <li className="memory">
      <p>{memory.text}</p>
      <span>
        {ago(memory.at, now)}
        {memory.blob ? (
          <>
            {" · "}
            <a href={blobUrl(memory.blob)} target="_blank" rel="noreferrer">
              stored on Walrus
            </a>
          </>
        ) : (
          " · on its way to Walrus"
        )}
      </span>
    </li>
  );
}

/** A memory of somebody, turned round so that it can be said to their face. */
export function toYourFace(memory: string, yourName: string): string {
  // Where the memory names you, it says "you"; where it says "their", it meant yours.
  const turned = memory.split(yourName).join("you").replace(/\btheir\b/g, "your");
  return turned.startsWith("you") ? `Y${turned.slice(1)}` : turned;
}

/** What another yeti answers when asked what it remembers about you. */
export async function whatTheyRemember(them: Yeti, yourName: string): Promise<string> {
  let memories: Memory[];
  try {
    memories = (await recall(them.id, yourName, 8)).memories.filter((memory) => memory.text.includes(yourName));
  } catch {
    return "My mind has gone blank. Ask me again in a minute.";
  }
  if (memories.length === 0) return "I do not think we have had much to do with each other yet. Ask me again when we have.";
  const now = Date.now();
  const [first, second] = memories;
  const when = ago(first.at, now);
  const lines = [`I remember. ${toYourFace(first.text, yourName)}${when ? ` That was ${when}.` : ""}`];
  if (second) lines.push(`And before that: ${toYourFace(second.text, yourName)}`);
  return lines.join(" ");
}

// ---------- Instincts ----------

const storeKey = (yetiId: string) => `yeti-life:instincts:${yetiId}`;

/** A yeti's instincts as this browser has them saved, and a way to change them. */
export function useInstincts(yetiId: string): [Instincts, (next: Instincts) => void] {
  const read = useCallback((): Instincts => {
    try {
      return instinctsFrom(JSON.parse(localStorage.getItem(storeKey(yetiId)) ?? "null"));
    } catch {
      return instinctsFrom(null);
    }
  }, [yetiId]);
  const [instincts, setInstincts] = useState(read);
  useEffect(() => setInstincts(read()), [read]);
  const change = useCallback(
    (next: Instincts) => {
      setInstincts(next);
      try {
        localStorage.setItem(storeKey(yetiId), JSON.stringify(next));
      } catch {
        // Nowhere to keep it: it still holds until the page is closed.
      }
    },
    [yetiId],
  );
  return [instincts, change];
}

/** One thing the yeti did on its own, for the list of what it got up to. */
export type Deed = { at: number; text: string };

/** The Instincts app: what the yeti may do on its own, and what it did last time. */
export function InstinctsApp({
  name,
  instincts,
  onChange,
  onSettled,
  active,
  doing,
  deeds,
  onStart,
  onStop,
}: {
  name: string;
  instincts: Instincts;
  onChange: (next: Instincts) => void;
  /** The player has finished changing things: told once, with what they settled on. */
  onSettled: (settled: Instincts) => void;
  /** True while the yeti has the controls. */
  active: boolean;
  doing: string | null;
  deeds: Deed[];
  onStart: () => void;
  onStop: () => void;
}) {
  // When the app is put away, the yeti is told what was settled, if anything changed.
  const opened = useRef(JSON.stringify(instincts));
  const latest = useRef(instincts);
  latest.current = instincts;
  const settle = useRef(onSettled);
  settle.current = onSettled;
  useEffect(
    () => () => {
      if (JSON.stringify(latest.current) !== opened.current) settle.current(latest.current);
    },
    [],
  );
  const now = Date.now();

  return (
    <>
      <section className="card">
        <h2>When you are away</h2>
        <p className="fine">
          {name} can get on with its life when you are not at the controls. It only does what you switch on here, it says
          why each time, and it remembers what it did. Touch a key or click, and you have the controls back.
        </p>
        <button
          type="button"
          role="switch"
          aria-checked={instincts.on}
          className={`instinct instinct-main${instincts.on ? " on" : ""}`}
          onClick={() => onChange({ ...instincts, on: !instincts.on })}
        >
          <span className="instinct-knob" aria-hidden="true" />
          <span>
            <strong>Let {name} act on its own</strong>
            <em>{instincts.on ? "On" : "Off: it stands and waits for you"}</em>
          </span>
        </button>
        {active ? (
          <>
            <p className="fine">{doing ?? "It has the controls."}</p>
            <Button block variant="soft" onClick={onStop}>
              Take the controls back
            </Button>
          </>
        ) : (
          <Button block onClick={onStart} disabled={!instincts.on}>
            Hand it the controls now
          </Button>
        )}
      </section>

      <section className="card">
        <h2>What it may do</h2>
        <div className="instincts">
          {INSTINCTS.map((instinct) => (
            <button
              key={instinct.id}
              type="button"
              role="switch"
              aria-checked={instincts[instinct.id]}
              className={`instinct${instincts[instinct.id] ? " on" : ""}`}
              disabled={!instincts.on}
              onClick={() => onChange({ ...instincts, [instinct.id]: !instincts[instinct.id] })}
            >
              <span className="instinct-knob" aria-hidden="true" />
              <span>
                <strong>{instinct.name}</strong>
                <em>{instinct.does}</em>
              </span>
            </button>
          ))}
        </div>
      </section>

      <section className="card">
        <h2>Limits</h2>
        <p className="fine">It takes over after this long without a key or a click:</p>
        <div className="picks">
          {WAITS.map((minutes) => (
            <button
              key={minutes}
              type="button"
              className={`pill${instincts.after === minutes ? " active" : ""}`}
              onClick={() => onChange({ ...instincts, after: minutes })}
            >
              {minutes} min
            </button>
          ))}
        </div>
        <p className="fine">The most SNOW it may spend on its own each time you are away:</p>
        <div className="picks">
          {SPENDS.map((snow) => (
            <button
              key={snow}
              type="button"
              className={`pill${instincts.spend === snow ? " active" : ""}`}
              onClick={() => onChange({ ...instincts, spend: snow })}
            >
              {snow === 0 ? "None" : snow}
            </button>
          ))}
        </div>
        <p className="fine">
          Whatever is switched on, it never gives SNOW away, builds on your den, buys clothes or boards, races, fights,
          trades or touches your wallet. It acts while the game is open in this browser, whether or not you are looking
          at it.
        </p>
      </section>

      {deeds.length > 0 && (
        <section className="card">
          <h2>{active ? "This time out" : "Last time out"}</h2>
          <ol className="memories">
            {[...deeds].reverse().map((deed, index) => (
              <li key={index} className="memory">
                <p>{deed.text}</p>
                <span>{ago(deed.at, now)}</span>
              </li>
            ))}
          </ol>
        </section>
      )}
    </>
  );
}

// ---------- the yeti at the controls ----------

/** Everything the yeti needs from the game to act for itself. Read afresh at every step. */
export type Hands = {
  yeti: Yeti;
  name: string;
  scene: "town" | "home" | "slope" | "arena";
  /** True while the screen is taken up with something the player started: a panel, a chat, building, a race. */
  engaged: boolean;
  busy: string | null;
  gifts: Gift[];
  others: Resident[];
  /** The sights out in the hills, which of them it has found, and how to count one as found. */
  sights: Sight[];
  found: readonly string[];
  find: (sight: Sight) => void;
  run: RunMove;
  quiet: (tx: ReturnType<typeof greetTx>, memorable?: boolean) => void;
  /** Write something in the yeti's memory that the chain does not record. */
  jot: (text: string) => void;
  leaveDen: () => void;
  goHome: () => void;
  /** Lie down on the bed, if it is at home. */
  lieDown: () => void;
  /** Show a thought over the yeti's head, or clear it. */
  think: (text: string | null) => void;
};

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const placeOf = (id: PlaceId) => PLACES.find((place) => place.id === id)!;
const WORKPLACE: PlaceId[] = ["wharf", "cafe", "bazaar", "lodge"];

/** What it is up to, in a few words, for the line at the top of the screen. */
function inShort(want: Want, hands: Hands): string {
  const called = (id: string) => {
    const other = hands.others.find((resident) => resident.id === id);
    return other ? yetiName(other.nameAdj, other.nameNoun) : "a neighbour";
  };
  switch (want.do) {
    case "ice":
      return "buying ice for the Thaw";
    case "gifts":
      return "going to open a gift";
    case "snack":
      return "going for a snow cone";
    case "work":
      return `going to work at the ${JOBS[want.job].name}`;
    case "study":
      return "going to the Move Academy to study";
    case "greet":
      return `going to say hello to ${called(want.who)}`;
    case "call":
      return `calling at ${called(want.who)}'s den`;
    case "explore":
      return "off to look at the hills";
    case "rest":
      return "going home to rest";
  }
}

/**
 * The yeti at the controls. While `active`, it decides what to do (game/instincts.ts), goes
 * and does it, and decides again, until the player touches a key or clicks.
 *
 * It takes over by itself when instincts are on and nothing has been pressed for as long as
 * the player chose, and at once when `start` is called.
 */
export function useAutopilot(may: Instincts, hands: Hands) {
  const [active, setActive] = useState(false);
  const [doing, setDoing] = useState<string | null>(null);
  const [deeds, setDeeds] = useState<Deed[]>([]);
  const latest = useRef(hands);
  latest.current = hands;
  const allowed = useRef(may);
  allowed.current = may;
  /** Which outing this is. A loop that finds the number has moved on stops where it stands. */
  const outing = useRef(0);
  const lastTouch = useRef(Date.now());
  const startedAt = useRef(0);

  const stop = useCallback((back = true) => {
    if (outing.current === 0) return;
    outing.current = 0;
    setActive(false);
    setDoing(null);
    latest.current.think(null);
    Object.assign(player, { target: null, goal: null });
    if (back) toast("You have the controls back.", "info");
  }, []);

  const start = useCallback(() => {
    if (outing.current !== 0) return;
    const mine = Date.now();
    outing.current = mine;
    startedAt.current = mine;
    setActive(true);
    setDeeds([]);
    setDoing("thinking what to do");
    wake();

    const alive = () => outing.current === mine;
    const did = (text: string) => setDeeds((before) => [...before.slice(-30), { at: Date.now(), text }]);
    const state = {
      spent: 0,
      greeted: new Set<string>(),
      called: new Set<string>(),
      done: [] as Want["do"][],
      told: new Set<Want["do"]>(),
    };

    /**
     * With the game in a tab nobody is looking at, the browser stops drawing it, and a yeti
     * that is not drawn cannot walk. It is simply put where it was going: the walk is only
     * for show, and what it does when it gets there is the same.
     */
    const unseen = () => document.hidden;
    const putAt = (x: number, z: number) => {
      if (player.riding) setRiding(false);
      Object.assign(player, { x, z, target: null, goal: null });
    };

    /** Walk, or ride, to a spot. True if it got there. */
    const goTo = async (x: number, z: number): Promise<boolean> => {
      for (let attempt = 0; attempt < 2 && alive(); attempt++) {
        if (latest.current.scene === "home") {
          latest.current.leaveDen();
          await sleep(700);
        }
        if (unseen()) {
          putAt(x, z);
          return true;
        }
        const far = Math.hypot(x - player.x, z - player.z);
        if (far < 1.6) return true;
        Object.assign(player, { target: { x, z }, goal: null, hurry: far > 14 });
        // A long way is a ride, for a yeti that has a board.
        if (far > 45 && player.board > 0) setRiding(true);
        const deadline = Date.now() + 100_000;
        while (alive() && player.target && Date.now() < deadline) {
          if (unseen()) putAt(x, z);
          else await sleep(250);
        }
        if (player.riding) setRiding(false);
        if (Math.hypot(x - player.x, z - player.z) < 3.2) return true;
      }
      return false;
    };
    const toPlace = (id: PlaceId) => {
      const door = doorstep(placeOf(id));
      return goTo(door.x, door.z);
    };

    const carryOut = async (want: Want): Promise<void> => {
      const h = latest.current;
      const id = h.yeti.id;
      switch (want.do) {
        case "work": {
          if (!(await toPlace(WORKPLACE[want.job]))) return;
          const result = await latest.current.run("own-work", workTx(id, want.job));
          const paid = result?.events.find((event) => event.type.endsWith("::ShiftWorked"));
          if (paid) did(`Worked a shift at the ${JOBS[want.job].name} and earned ${Number(paid.json.pay)} SNOW.`);
          return;
        }
        case "study":
          if (!(await toPlace("academy"))) return;
          if (await latest.current.run("own-study", trainTx(id))) {
            state.spent += TRAIN.cost;
            did(`Studied at the Move Academy, for ${TRAIN.cost} SNOW.`);
          }
          return;
        case "snack":
          if (!(await toPlace("cafe"))) return;
          if (await latest.current.run("own-snack", snackTx(id))) {
            state.spent += SNACK.cost;
            did("Had a snow cone at the Lofi Cafe.");
          }
          return;
        case "ice":
          if (!(await toPlace("market"))) return;
          if (await latest.current.run("own-ice", buyIceTx(id, want.blocks))) {
            state.spent += want.blocks * ICE_PRICE;
            did(`Bought ${want.blocks} ${want.blocks === 1 ? "block" : "blocks"} of ice for ${want.blocks * ICE_PRICE} SNOW.`);
          }
          return;
        case "gifts": {
          if (!(await toPlace("post"))) return;
          for (const gift of latest.current.gifts.slice(0, 3)) {
            if (!alive()) return;
            if (await latest.current.run("own-gift", openGiftTx(id, gift.id))) {
              did(`Opened a gift of ${gift.amount} SNOW from ${yetiName(gift.fromAdj, gift.fromNoun)}.`);
            }
          }
          return;
        }
        case "greet": {
          const other = h.others.find((resident) => resident.id === want.who);
          if (!other) return;
          state.greeted.add(other.id);
          // It is walking about, so head for where it is now, and again for where it has got to.
          for (let chase = 0; chase < 4 && alive(); chase++) {
            const at = whereIs(other.id);
            if (!at) return;
            if (Math.hypot(at.x - player.x, at.z - player.z) < 4) break;
            const away = Math.hypot(at.x - player.x, at.z - player.z) || 1;
            await goTo(at.x + ((player.x - at.x) / away) * 2.4, at.z + ((player.z - at.z) / away) * 2.4);
          }
          const their = yetiName(other.nameAdj, other.nameNoun);
          latest.current.think(`Hello, ${their}!`);
          latest.current.quiet(greetTx(id, other.id), true);
          did(`Said hello to ${their}.`);
          await sleep(2600);
          return;
        }
        case "call": {
          const other = h.others.find((resident) => resident.id === want.who);
          const door = other && PLOTS[other.house]?.door;
          if (!other || !door) return;
          state.called.add(other.id);
          if (!(await goTo(door.x, door.z))) return;
          const their = yetiName(other.nameAdj, other.nameNoun);
          latest.current.think(`Anyone at home, ${their}?`);
          latest.current.quiet(visitTx(id, other.id), true);
          did(`Called at ${their}'s den.`);
          await sleep(3200);
          return;
        }
        case "explore": {
          const sight = h.sights.find((candidate) => candidate.id === want.sight);
          if (!sight) return;
          const reached = await goTo(
            sight.x + Math.sin(sight.turn) * (sight.pad - 2),
            sight.z + Math.cos(sight.turn) * (sight.pad - 2),
          );
          if (reached) {
            // Seen, the world notices it arrive. Unseen, nothing is drawn to notice, so it says so itself.
            if (!latest.current.found.includes(sight.id)) latest.current.find(sight);
            did(`Went out into the hills and found ${sight.name}.`);
            await sleep(4000);
          }
          return;
        }
        case "rest": {
          // Already at home, it stays where it is: resting is not a thing to set out and do again.
          const atHome = () => latest.current.scene === "home";
          // Unseen, it rests where it stands: going indoors is a walk through a door.
          if (unseen()) {
            for (let waited = 0; waited < 12 && alive(); waited++) await sleep(1000);
            return;
          }
          if (!atHome()) {
            latest.current.goHome();
            const deadline = Date.now() + 120_000;
            while (alive() && !atHome() && Date.now() < deadline) await sleep(400);
            if (!alive() || !atHome()) return;
            await sleep(900);
            did("Went home to rest.");
          }
          if (!player.rest) latest.current.lieDown();
          // It stays there a while, and then thinks again.
          for (let waited = 0; waited < 12 && alive(); waited++) await sleep(1000);
          return;
        }
      }
    };

    void (async () => {
      // It thinks back over what it remembers once, before it sets off.
      let memories: string[] = [];
      try {
        memories = (await recall(latest.current.yeti.id, undefined, 30)).memories.map((memory) => memory.text);
      } catch {
        // With no memory to go on, it does what any yeti would.
      }
      while (alive()) {
        const h = latest.current;
        if (h.engaged || h.busy || (h.scene !== "town" && h.scene !== "home")) {
          await sleep(1200);
          continue;
        }
        const now = Date.now();
        const want = decide(allowed.current, {
          now,
          yeti: project(h.yeti, now),
          spent: state.spent,
          giftsWaiting: h.gifts.length,
          others: h.others.map((other) => {
            const at = whereIs(other.id);
            return {
              id: other.id,
              name: yetiName(other.nameAdj, other.nameNoun),
              away: at ? Math.hypot(at.x - player.x, at.z - player.z) : 999,
            };
          }),
          greeted: state.greeted,
          called: state.called,
          unfound: h.sights.filter((sight) => !h.found.includes(sight.id)).map(({ id, name }) => ({ id, name })),
          memories,
          done: state.done,
        });
        setDoing(want.do === "rest" && h.scene === "home" ? "resting at home" : inShort(want, h));
        // What it thinks is said once: lying in bed it does not keep announcing that it is going to.
        if (!(want.do === "rest" && state.done[state.done.length - 1] === "rest")) h.think(want.why);
        // Its reasons are worth remembering the first time, and whenever memory decided the matter.
        if (!state.told.has(want.do) || /remember/.test(want.why)) {
          state.told.add(want.do);
          h.jot(`On my own, with my player away: ${want.why}`);
        }
        await sleep(1800);
        if (!alive()) break;
        await carryOut(want);
        state.done.push(want.do);
        // What it has just done is something it knows from now on, without asking Walrus again.
        memories = [want.why, ...memories];
        if (alive()) await sleep(2200 + Math.random() * 2500);
      }
    })();
  }, []);

  // Any key or click gives the controls back, and puts off the moment it takes them.
  useEffect(() => {
    const touched = (event: Event) => {
      // Alt, Ctrl and the like on their own, and shortcuts made with them, are for the
      // computer and not the game: switching to another window is how a player leaves.
      if (event instanceof KeyboardEvent) {
        const forTheComputer = event.altKey || event.ctrlKey || event.metaKey;
        if (forTheComputer || event.repeat || /^(Alt|Control|Meta|Shift|OS|CapsLock|Tab|F\d+)/.test(event.code)) return;
      }
      lastTouch.current = Date.now();
      // The click that handed over the controls must not take them straight back.
      if (outing.current !== 0 && Date.now() - startedAt.current > 900) stop();
    };
    window.addEventListener("keydown", touched);
    window.addEventListener("pointerdown", touched);
    window.addEventListener("wheel", touched);
    return () => {
      window.removeEventListener("keydown", touched);
      window.removeEventListener("pointerdown", touched);
      window.removeEventListener("wheel", touched);
    };
  }, [stop]);

  // Left alone for long enough, it takes over.
  useEffect(() => {
    if (!may.on) {
      stop(false);
      return;
    }
    const timer = window.setInterval(() => {
      const h = latest.current;
      const idle = Date.now() - lastTouch.current;
      if (outing.current === 0 && idle > may.after * 60_000 && !h.engaged && (h.scene === "town" || h.scene === "home")) {
        start();
      }
    }, 2000);
    return () => window.clearInterval(timer);
  }, [may.on, may.after, start, stop]);

  // Nothing is left running when the game is put away.
  useEffect(() => () => void (outing.current = 0), []);

  return { active, doing, deeds, start, stop };
}

export { instinctsInWords };
