/**
 * The game screen: the 3D world fills the window, with status overlaid, a panel for each
 * place you walk into, a phone for everything else, and a chat when you stop a yeti.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { NO_JOURNAL, NO_KIT, NO_QUEST_LOG, type Resident, type Town, type Yeti } from "../chain/types";
import { formatSui } from "../chain/sui";
import {
  arriveTx,
  beginDayTx,
  buildTx,
  claimDailyTx,
  claimMissionTx,
  finishBoutTx,
  finishRaceTx,
  finishRoomTx,
  furnishTx,
  greetTx,
  joinRoomTx,
  openRoomTx,
  sendGiftTx,
  startBoutTx,
  startRaceTx,
  startRoomTx,
  visitTx,
  workTx,
} from "../chain/tx";
import type { Wallet } from "../chain/wallet";
import type { TownInfo } from "../config";
import { NO_HOMESTEAD, TURNS, layoutBytes, type Placed } from "../game/furnishings";
import { colours } from "../game/palette";
import { powerOf, skillOf } from "../game/race";
import {
  formatDuration,
  iceNeed,
  levelFloor,
  levelOf,
  maxChill,
  msUntilChill,
  project,
} from "../game/rules";
import { DENS, MAX_LEVEL, MIN_SHIFTS_TO_GIFT, ORIGINS, yetiName } from "../game/tables";
import {
  useGifts,
  useHomestead,
  useJournal,
  useQuestLog,
  useKit,
  useKombat,
  useNeighbours,
  useNow,
  useRoom,
  useSuiBalance,
  useWalletGear,
  useYetisById,
  type RunMove,
} from "../hooks";
import { dropInvite, enterRoom, goLive, live, say, tellAt, tellDone, tellGo, useLive } from "../live/live";
import type { Build } from "../world/Home";
import {
  isCounterSpot,
  PLACES,
  PLOTS,
  SPAWN,
  doorstep,
  homeLayout,
  houseOwner,
  houseSpot,
  isHouseSpot,
  placeById,
  ringsFor,
  type HomeSpotId,
  type HouseSpotId,
  type PlaceId,
  type SpotId,
} from "../world/layout";
import { SHOP_SPAWN, counterById } from "../world/shopLayout";
import { VACANT_SHOWN, type House } from "../world/Neighbourhood";
import { isSeatSpot } from "../world/layout";
import { canStand, shownPieces } from "../world/room";
import { outdoorSeats, seatTaken } from "../world/benches";
import { SNOW_SEAT } from "../world/errands";
import { seatsOf, type Seat } from "../world/seats";
import { SIGHT_COUNT, landFor, type Sight } from "../world/land";
import { sfx, wake } from "../world/sfx";
import { DEFAULT_PITCH, HOME_PITCH, player, resetCamera, setRiding, standUp } from "../world/state";
import { World } from "../world/World";
import { DropIcon, IceIcon, SnowIcon, YetiArt } from "./art";
import { FurnishScreen, PlotScreen } from "./build";
import { ThingsApp } from "./gear";
import { InstinctsApp, MemoriesApp, instinctsInWords, useAutopilot, useInstincts } from "./mind";
import { CetusApp, TokenList, TradeApp } from "./defi";
import { Button, Meter, Sheet, toast } from "./kit";
import { Quests } from "./quests";
import { whereIs } from "../world/chatter";
import { BREAK_OUT, surf } from "../world/swell";
import { HAULS } from "../world/haul";
import { ALL_THREE_XP, DAILY, DAILY_XP, MISSIONS, STREAK_CAP, STREAK_SNOW, dayOf, type Doings } from "../game/quests";
import {
  Account,
  GiftForm,
  GuestPanel,
  HomePanel,
  NeighboursSection,
  CounterPanel,
  PlacePanel,
  SendSui,
  Towns,
  fmt,
  withArticle,
  type Ctx,
  type ShiftResult,
} from "./panels";
import { DenApp, Phone, PhoneHome, ThawWatch, type AppId, type Notice, type TileId } from "./Phone";
import { laneOf, startRace } from "../world/raceState";
import { startBout } from "../world/kombatState";
import { KombatHud, type BoutOutcome } from "./Kombat";
import { RaceRoomApp } from "./rooms";
import { RaceHud, type RaceOutcome, type RaceSaved } from "./Race";
import { Talk, type Landmark } from "./Talk";

type Props = {
  town: TownInfo;
  townState: Town | undefined;
  yeti: Yeti;
  wallet: Wallet;
  /** The towns this wallet has a yeti in, with each yeti's name. */
  lives: { town: TownInfo; name: string }[];
  run: RunMove;
  /** Sends a move in the background: nothing on screen waits for it. */
  quiet: (tx: ReturnType<typeof arriveTx>, memorable?: boolean) => void;
  /** Write something in the yeti's memory that the chain does not record. */
  jot: (text: string) => void;
  busy: string | null;
  onSwitchTown: (town: TownInfo) => void;
  onSignOut: () => void;
};

/** The spot a yeti is on when it has sat down in the snow, wherever that is. */
const SNOW_SPOT = "seat:snow" as const;

/** How many other yetis to draw walking around town. */
const MAX_RESIDENTS = 18;

/** Dens and front doors are walked through; everything else opens a panel. */
type PanelId = Exclude<SpotId, "door" | HouseSpotId>;

/**
 * A development aid: with `?showcase` in the address, every den on the street is shown at a
 * different tier with everything built outside it, so the models can be looked over at once.
 */
const SHOWCASE = import.meta.env.DEV && new URLSearchParams(location.search).has("showcase");
const showcase = (house: number) => (SHOWCASE ? { den: house % 4, addons: 0xfff } : null);

/**
 * Another development aid: with `?room=2` in the address, going indoors shows a den of that
 * tier (0 to 3) with a sample of furniture in it, whatever the yeti really owns. Nothing is
 * read from or sent to the chain for it, so the rooms and the seats can be looked over.
 */
const ROOM = import.meta.env.DEV ? new URLSearchParams(location.search).get("room") : null;
const SAMPLE_TIER = ROOM === null ? null : Math.min(3, Math.max(0, Number(ROOM) || 0));
/** A sitting corner, a rug to lie on and a throne, all near enough the middle to fit any den. */
const SAMPLE_ROOM: Placed[] = [
  { kind: 0, x: 141, z: 131, turn: 0 },
  { kind: 2, x: 109, z: 141, turn: 7 },
  { kind: 3, x: 116, z: 124, turn: 0 },
  { kind: 1, x: 99, z: 122, turn: 0 },
  { kind: 4, x: 93, z: 147, turn: 0 },
  { kind: 5, x: 104, z: 157, turn: 0 },
  { kind: 15, x: 138, z: 149, turn: 8 },
];

/** Standing still with nowhere to go: how the yeti arrives anywhere it is put. */
/** Stood still, on its own feet: how the yeti is put whenever it is set down somewhere new. */
const STILL = {
  moving: false,
  speed: 0,
  hurry: false,
  target: null,
  goal: null,
  riding: false,
  air: 0,
  lift: 0,
  carve: 0,
  spin: 0,
  stumble: 0,
  tucked: false,
};
const NO_FURNITURE: Placed[] = [];
/** Where the chain is told a yeti is when it goes into its own den. Mirrors journal.move. */
const AT_HOME = 9;

const HOME_SPOTS: readonly string[] = ["door", "icebox", "plans", "keepsakes"];
const isHomeSpot = (id: SpotId): id is HomeSpotId => HOME_SPOTS.includes(id);
/** Where each job is done, in the order of JOBS. */
const WORKPLACES: PlaceId[] = HAULS.map((_, job) => PLACES.find((place) => place.job === job)!.id);
const isPlace = (id: string): id is PlaceId => PLACES.some((place) => place.id === id);
const isTyping = (event: KeyboardEvent) =>
  /^(INPUT|TEXTAREA|SELECT)$/.test((event.target as HTMLElement | null)?.tagName ?? "");

/** The name and one-line description of anything the yeti can walk up to. */
function describe(id: SpotId, den: number, houses: House[], shop = false): { name: string; blurb: string } | null {
  if (isCounterSpot(id)) return counterById(id) ?? null;
  if (shop && id === "door") return { name: "Way out", blurb: "Go back outside" };
  // Seats come and go with the furniture, so whoever asks describes those.
  if (isSeatSpot(id)) return null;
  if (isHouseSpot(id)) {
    const house = houses.find((candidate) => candidate.id === houseOwner(id));
    if (!house) return null;
    return house.mine ? { name: "Your Den", blurb: "Go inside" } : { name: `${house.name}'s den`, blurb: "Knock" };
  }
  if (isHomeSpot(id)) return homeLayout(den).spots.find((spot) => spot.id === id) ?? null;
  return placeById(id);
}

/** The sights a yeti has found out in the hills, as this browser remembers them. */
function foundBy(key: string): string[] {
  try {
    return (localStorage.getItem(key) ?? "").split(",").filter(Boolean);
  } catch {
    return [];
  }
}

/** Out on the water: how long the wave under the board has been ridden, and the best there has been. */
function SurfBanner({ onBoat }: { onBoat: () => void }) {
  const [now, setNow] = useState({ afloat: false, swimming: false, wiped: false, seconds: 0, last: 0, best: 0 });
  useEffect(() => {
    const timer = window.setInterval(
      () =>
        setNow({
          afloat: surf.afloat,
          swimming: surf.swimming,
          wiped: performance.now() - surf.wiped < 6000,
          seconds: surf.seconds,
          last: surf.last,
          best: surf.best,
        }),
      200,
    );
    return () => window.clearInterval(timer);
  }, []);
  if (now.swimming) {
    return (
      <div className="hud hud-banner hud-haul banner banner-own" role="status">
        <strong>{now.wiped ? "Wiped out!" : "Swimming."}</strong>{" "}
        {player.board > 0 ? "Press B to get on your board." : "With a board you could surf here. The Ice Market sells them."}
        <button type="button" className="banner-btn banner-btn-quiet" onClick={onBoat}>
          Boat back to the Wharf
        </button>
      </div>
    );
  }
  if (!now.afloat) return null;
  return (
    <div className="hud hud-banner hud-haul banner banner-own" role="status">
      {now.seconds > 0.4 ? (
        <strong>Riding a wave: {now.seconds.toFixed(1)} s. </strong>
      ) : (
        <>
          <strong>Surf Bay.</strong> Get in front of a wave, face the beach and push. Steer along it to stay on.{" "}
        </>
      )}
      {now.last > 0 && now.seconds <= 0.4 && <>Last ride {now.last.toFixed(1)} s. </>}
      {now.best > 0 && <>Best {now.best.toFixed(1)} s.</>}
      <button type="button" className="banner-btn banner-btn-quiet" onClick={onBoat}>
        Boat back to the Wharf
      </button>
    </div>
  );
}

/** How high up the yeti is, shown once it has left the flat ground of the town. */
function HeightChip() {
  const [height, setHeight] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => setHeight(Math.round(player.y)), 400);
    return () => window.clearInterval(timer);
  }, []);
  if (height < 2) return null;
  return (
    <span className="chip" title="How high you are above the town square">
      {height} m up
    </span>
  );
}

export function Game({ town, townState, yeti, wallet, lives, run, quiet, jot, busy, onSwitchTown, onSignOut }: Props) {
  const now = useNow();
  // Redrawn when another player arrives or leaves, a race room changes or an invitation comes in.
  const liveNow = useLive();
  const view = useMemo(() => project(yeti, now), [yeti, now]);
  const level = levelOf(view.xp);
  const [scene, setScene] = useState<"town" | "home" | "slope" | "arena">("town");
  const [mapView, setMapView] = useState(false);
  const [near, setNear] = useState<SpotId | null>(null);
  const [panel, setPanel] = useState<PanelId | null>(null);
  const [shift, setShift] = useState<ShiftResult | null>(null);
  /** Which screen the phone is showing, or null when it is put away. */
  const [phone, setPhone] = useState<AppId | null>(null);
  /** The yeti being talked to in the street. */
  const [talkTo, setTalkTo] = useState<Resident | null>(null);
  const [giftTo, setGiftTo] = useState<Yeti | null>(null);
  /** Whose den the yeti is in when it is indoors and not at home. */
  const [host, setHost] = useState<Yeti | null>(null);
  /** True while indoors is the Ice Market and not a den. */
  const [inShop, setInShop] = useState(false);
  /** What the yeti behind a counter said when the player last walked up to it. */
  const [keeperSaid, setKeeperSaid] = useState<{ counter: string; text: string } | null>(null);
  /** What to send the yeti that was clicked on: SNOW from the game, or real SUI from the wallet. */
  const [sending, setSending] = useState<"snow" | "sui">("snow");
  /** The furniture as it is being arranged, before it is saved. Null when not arranging. */
  const [draft, setDraft] = useState<Placed[] | null>(null);
  /** The piece in hand. `from` is where it stood, if it was picked up and not newly chosen. */
  const [held, setHeld] = useState<{ kind: number; turn: number; from: Placed | null } | null>(null);
  /** The add-ons ticked while building outside, before they are saved. Null when not building. */
  const [plan, setPlan] = useState<number | null>(null);
  /**
   * The snowboard race under way, if any: who it is against, how well they ride, and which
   * course. `run` goes up each time the race is started afresh.
   */
  const [racing, setRacing] = useState<{
    seed: number;
    run: number;
    /** How far across the start the player lines up. */
    lane?: number;
    /** In a race of two: the yeti the game rides against the player. */
    rivalId?: string;
    rival?: { name: string; look: Yeti["look"]; hat: number; skill: number };
    /** In a race room: the room, and the other players in it. */
    room?: string;
    crowd?: { id: string; name: string; look: Yeti["look"]; hat: number; lane: number }[];
  } | null>(null);
  /** Whether the chain has the run that has just finished. */
  const [raceSaved, setRaceSaved] = useState<RaceSaved>(null);
  /** The bout being fought in the ring, and whether the chain has its result. */
  const [fighting, setFighting] = useState<{
    seed: number;
    run: number;
    rivalId: string;
    rival: { name: string; look: Yeti["look"]; hat: number; skill: number };
  } | null>(null);
  const [boutSaved, setBoutSaved] = useState<RaceSaved>(null);
  /** Away at a race or in the ring, where the town's own controls are put aside. */
  const away = racing !== null || fighting !== null;
  const sui = useSuiBalance(wallet.address);
  const gifts = useGifts(yeti.id);
  const neighbours = useNeighbours(town.id, true);
  const homestead = useHomestead(yeti.id);
  const journal = useJournal(yeti.id);
  const questLog = useQuestLog(yeti.id);
  const fights = useKombat(yeti.id);
  /** What the yeti has with it and has on: scarves, jackets and boards, each an object on chain. */
  const kit = useKit(yeti.id);
  const things = kit.data ?? NO_KIT;
  const walletGear = useWalletGear(wallet.address);
  /** True while the yeti is on its board, as the world reports it. */
  const [riding, setRidingNow] = useState(false);
  /**
   * The sights out in the hills that this yeti has found. Finding them is the player's own
   * business and changes nothing in the game, so it is kept in this browser and not on chain.
   */
  const foundKey = `yeti-life:found:${yeti.id}`;
  const [found, setFound] = useState(() => foundBy(foundKey));
  const foundNow = useRef(found);
  useEffect(() => {
    foundNow.current = foundBy(foundKey);
    setFound(foundNow.current);
  }, [foundKey]);
  const onFind = useCallback(
    (sight: Sight) => {
      if (foundNow.current.includes(sight.id)) return;
      foundNow.current = [...foundNow.current, sight.id];
      setFound(foundNow.current);
      try {
        localStorage.setItem(foundKey, foundNow.current.join(","));
      } catch {
        // Nowhere to keep it: it is still found until the page is closed.
      }
      sfx.find();
      toast(
        `${sight.name}: ${sight.blurb}. ${foundNow.current.length} of ${SIGHT_COUNT} places found in the hills.`,
        "good",
      );
      // The chain does not know about this, so the yeti is told to remember it.
      jot(`I found ${sight.name.replace(/^The /, "the ")} out in the hills. ${sight.blurb}.`);
    },
    [foundKey, jot],
  );
  const mine = homestead.data ?? NO_HOMESTEAD;
  const ctx: Ctx = { yeti, view, now, level, run, busy };

  // ---------- quests ----------
  const questDay = dayOf(now);
  const doings = useMemo<Doings>(
    () => ({ yeti, journal: journal.data ?? NO_JOURNAL, log: questLog.data ?? NO_QUEST_LOG, day: questDay }),
    [yeti, journal.data, questLog.data, questDay],
  );
  // The day is begun on chain as soon as the player turns up: that counts it toward the streak
  // and notes where the yeti's counts stand, so that what it does next counts toward questDay's quests.
  const begunFor = useRef("");
  useEffect(() => {
    const log = questLog.data;
    if (!log || log.day >= questDay) return;
    const key = `${yeti.id}:${questDay}`;
    if (begunFor.current === key) return;
    begunFor.current = key;
    const streak = log.days > 0 && log.day === questDay - 1 ? log.streak + 1 : 1;
    quiet(beginDayTx(yeti.id));
    toast(
      streak > 1
        ? `Day ${streak} in a row: +${STREAK_SNOW * Math.min(streak, STREAK_CAP)} SNOW`
        : `A new day: +${STREAK_SNOW} SNOW for turning up. Come back tomorrow to start a streak.`,
      "good",
    );
  }, [questLog.data, questDay, yeti.id, quiet]);
  const collectDaily = async (quest: number) => {
    const result = await run(`quest-${quest}`, claimDailyTx(yeti.id, quest));
    const paid = result?.events.find((event) => event.type.endsWith("::QuestDone"));
    if (paid) {
      toast(
        paid.json.all_three
          ? `All three done: +${DAILY_XP + ALL_THREE_XP} XP. New quests tomorrow.`
          : `${DAILY[quest].name}: +${Number(paid.json.xp)} XP, +${Number(paid.json.snow)} SNOW`,
        "good",
      );
    }
  };
  const collectMission = async (mission: number) => {
    const result = await run(`mission-${mission}`, claimMissionTx(yeti.id, mission));
    const paid = result?.events.find((event) => event.type.endsWith("::MissionDone"));
    if (paid) toast(`${MISSIONS[mission].name}: +${Number(paid.json.xp)} XP, +${Number(paid.json.snow)} SNOW`, "good");
  };

  const cap = maxChill(view.den);
  const need = iceNeed(view.den, view.origin);
  const iceShort = view.den > 0 && view.ice < need;
  /** The Thaw is close, and the den has not the ice to come through it. */
  const thawIn = view.nextThawMs - now;
  const thawNear = iceShort && thawIn > 0 && thawIn < Math.min(yeti.weekMs * 0.35, 2 * 86_400_000);
  const nextFloor = levelFloor(level + 1);
  const thisFloor = levelFloor(level);
  const name = yetiName(view.nameAdj, view.nameNoun);
  const hot = view.chill < cap * 0.25;
  const anySheetOpen = panel !== null || giftTo !== null || talkTo !== null;
  const furnishing = draft !== null;
  const plotting = plan !== null;
  const building = furnishing || plotting;

  // The room indoors is the player's own den, or the den of the yeti being visited. A den
  // can melt while its owner is away, so a visited one is brought up to date the same way.
  const hostView = useMemo(() => (host ? project(host, now) : null), [host, now]);
  const hostName = hostView ? yetiName(hostView.nameAdj, hostView.nameNoun) : "";
  const hostHome = host ? (neighbours.data?.find((other) => other.id === host.id)?.home ?? NO_HOMESTEAD) : null;
  const roomDen = SAMPLE_TIER ?? hostView?.den ?? view.den;
  const roomIce = hostView?.ice ?? view.ice;
  const room = useMemo(() => ({ den: roomDen, ice: roomIce }), [roomDen, roomIce]);
  const furniture =
    scene !== "home" || inShop
      ? NO_FURNITURE
      : SAMPLE_TIER !== null
        ? SAMPLE_ROOM
        : hostHome
          ? hostHome.placed
          : (draft ?? mine.placed);
  // Where a yeti can sit or lie down in the room on show, and what it is resting on now.
  /** How many ring roads the town has, which fixes where its benches stand. */
  const townRings = ringsFor((neighbours.data ?? []).reduce((most, other) => Math.max(most, other.house + 1), 0) + VACANT_SHOWN);
  const seats = useMemo(
    () =>
      scene === "home" ? (inShop ? [] : seatsOf(roomDen, furniture)) : scene === "town" ? outdoorSeats(townRings) : [],
    [scene, inShop, roomDen, furniture, townRings],
  );
  const seatsNow = useRef(seats);
  seatsNow.current = seats;
  const [resting, setResting] = useState<string | null>(null);
  const onStand = useCallback(() => setResting(null), []);
  /** What each side last said in the chat that is open, for the bubbles over their heads. */
  const [speech, setSpeech] = useState<{ me: string | null; them: string } | null>(null);
  const onSay = useCallback((me: string | null, them: string) => setSpeech({ me, them }), []);

  // Read through a ref so `use` keeps one identity and the world does not re-render for it.
  const denTier = useRef(view.den);
  denTier.current = view.den;

  /** Step into a den of the given size, through the door at the south wall, facing in. */
  const stepInside = useCallback((tier: number) => {
    const { spawn } = homeLayout(tier);
    player.rest = null;
    setResting(null);
    Object.assign(player, { x: spawn.x, z: spawn.z, heading: Math.PI, ...STILL });
    resetCamera(HOME_PITCH);
    setMapView(false);
    setScene("home");
  }, []);

  /** Where the yeti stood when it went indoors, so it comes back out at the same door. */
  const cameIn = useRef({ x: SPAWN.x, z: SPAWN.z, heading: 0 });
  const everyone = useRef<Resident[]>([]);
  everyone.current = neighbours.data ?? [];

  /** Where the chain was last told the yeti is, so that it is not told the same thing twice running. */
  const lastSeen = useRef("");
  /** The yetis already greeted this visit to town, so that a second chat is not a second transaction. */
  const greeted = useRef(new Set<string>());
  /** Tell the chain where the yeti has turned up, in the background, unless it was there already. */
  const seenAt = useCallback(
    (where: string, tx: ReturnType<typeof arriveTx>, memorable = false) => {
      if (lastSeen.current === where) return;
      lastSeen.current = where;
      quiet(tx, memorable);
    },
    [quiet],
  );

  /** Go into a den: the player's own when `other` is null, or one they are visiting. */
  const goInside = useCallback(
    (other: Yeti | null) => {
      if (scene === "town") cameIn.current = { x: player.x, z: player.z, heading: player.heading };
      setGiftTo(null);
      setTalkTo(null);
      setPanel(null);
      setHost(other);
      setInShop(false);
      stepInside(other ? project(other, Date.now()).den : denTier.current);
      // Calling at a den, or going home, is a move like any other, sent without holding the door.
      if (other) seenAt(`den:${other.id}`, visitTx(yeti.id, other.id), true);
      else seenAt("home", arriveTx(yeti.id, AT_HOME));
    },
    [stepInside, scene, seenAt, yeti.id],
  );

  /** Go into the Ice Market, where the yetis who work there serve at their counters. */
  const goInShop = useCallback(() => {
    cameIn.current = { x: player.x, z: player.z, heading: player.heading };
    setGiftTo(null);
    setTalkTo(null);
    setPanel(null);
    setShift(null);
    setPhone(null);
    setHost(null);
    setKeeperSaid(null);
    setInShop(true);
    player.rest = null;
    setResting(null);
    Object.assign(player, { x: SHOP_SPAWN.x, z: SHOP_SPAWN.z, heading: Math.PI, ...STILL });
    resetCamera(HOME_PITCH);
    setMapView(false);
    setScene("home");
    const place = PLACES.findIndex((candidate) => candidate.id === "market") + 1;
    if (place > 0) seenAt(`place:${place}`, arriveTx(yeti.id, place));
  }, [seenAt, yeti.id]);

  /**
   * Knock at another yeti's door and wait. A yeti that is at home comes to the door and lets
   * the caller in; if it is out, nobody answers and the caller stays outside. Walking off
   * while waiting calls it off.
   */
  const [knocking, setKnocking] = useState<{ name: string; answered: boolean | null } | null>(null);
  const knockTimer = useRef(0);
  useEffect(() => () => window.clearTimeout(knockTimer.current), []);
  const knock = useCallback(
    (other: Resident) => {
      const door = PLOTS[other.house]?.door;
      if (!door) return;
      const hostName = yetiName(other.nameAdj, other.nameNoun);
      window.clearTimeout(knockTimer.current);
      setKnocking({ name: hostName, answered: null });
      Object.assign(player, { target: null, goal: null });
      const stillThere = () => Math.hypot(player.x - door.x, player.z - door.z) < 5;
      knockTimer.current = window.setTimeout(() => {
        if (!stillThere()) return setKnocking(null);
        // It is at home if it is standing at its own den, where everyone in town can see it.
        const at = whereIs(other.id);
        const home = at !== undefined && at !== null && Math.hypot(at.x - door.x, at.z - door.z) < 9;
        setKnocking({ name: hostName, answered: home });
        knockTimer.current = window.setTimeout(
          () => {
            setKnocking(null);
            if (home && stillThere()) goInside(other);
          },
          home ? 1100 : 3200,
        );
      }, 2600);
    },
    [goInside],
  );

  /** Back out where it came in, turned to face away from the door. */
  const leaveDen = useCallback(() => {
    const { x, z, heading } = cameIn.current;
    player.rest = null;
    setResting(null);
    Object.assign(player, { x, z, heading: heading + Math.PI, ...STILL });
    resetCamera();
    setHost(null);
    setInShop(false);
    setScene("town");
  }, []);

  /** Use whatever the yeti has walked up to: go through a door, or open a place's panel. */
  const use = useCallback(
    (id: SpotId) => {
      if (isSeatSpot(id)) {
        // Sit or lie down on it; used again, get up.
        const seat = seatsNow.current.find((candidate) => candidate.id === id);
        if (!seat) return;
        if (player.rest?.id === id) {
          standUp();
          setResting(null);
        } else if (seatTaken(id, yeti.id)) {
          // Another yeti is sitting there, or on its way to.
          return;
        } else {
          Object.assign(player, { rest: seat, target: null, goal: null });
          setResting(id);
        }
        return;
      }
      if (isHouseSpot(id)) {
        const owner = houseOwner(id);
        const other = everyone.current.find((resident) => resident.id === owner);
        if (owner === yeti.id) goInside(null);
        else if (other) knock(other);
      } else if (id === "door") {
        leaveDen();
      } else if (id === "market") {
        goInShop();
      } else if (isCounterSpot(id)) {
        const counter = counterById(id);
        if (!counter) return;
        const lines = counter.keeper.lines;
        setKeeperSaid({ counter: id, text: lines[Math.floor(Math.random() * lines.length)] });
        setPhone(null);
        setPanel(id);
      } else {
        setShift(null);
        setPhone(null);
        setPanel(id);
        // Turning up at a place goes on chain, once for each time the yeti moves on.
        const place = PLACES.findIndex((candidate) => candidate.id === id) + 1;
        if (place > 0) seenAt(`place:${place}`, arriveTx(yeti.id, place));
      }
    },
    [goInside, goInShop, knock, leaveDen, yeti.id, seenAt],
  );

  const resetView = useCallback(() => resetCamera(scene === "home" ? HOME_PITCH : DEFAULT_PITCH), [scene]);

  // Say so when SUI arrives, since nothing else on screen would.
  const lastSui = useRef<bigint | undefined>(undefined);
  useEffect(() => {
    const before = lastSui.current;
    lastSui.current = sui.data;
    if (before !== undefined && sui.data !== undefined && sui.data > before) {
      toast(`You received ${formatSui(sui.data - before)} SUI`, "good");
    }
  }, [sui.data]);

  // Arriving in a town always starts you in the square.
  useEffect(() => {
    Object.assign(player, { x: SPAWN.x, z: SPAWN.z, heading: 0, ...STILL });
    resetCamera();
  }, []);

  // The world only re-renders when one of these values changes, not on every clock tick.
  const { fur, skin, tuft } = yeti.look;
  const me = useMemo(
    () => ({
      name,
      look: { fur, skin, tuft },
      origin: view.origin,
      hat: view.hat,
      den: view.den,
      ice: view.ice,
      hot,
      wear: { neck: things.neck, body: things.body, board: things.board },
    }),
    [name, fur, skin, tuft, view.origin, view.hat, view.den, view.ice, hot, things.neck, things.body, things.board],
  );
  // The world moves the yeti outside React, so it is told what board there is to ride this way.
  useEffect(() => {
    player.board = things.board;
  }, [things.board]);
  /**
   * Who lives in this town, counted from the chain: every yeti with a den here, and those that
   * did something on chain in the last day. With the live relay on, also who is in the game now.
   */
  const today = Math.floor(now / 60_000);
  const census = useMemo(() => {
    const all = neighbours.data ?? [];
    const since = today * 60_000 - 24 * 60 * 60_000;
    return {
      living: Math.max(all.length, 1),
      today: Math.max(
        all.filter((other) => other.id === yeti.id || Math.max(other.journal.sinceMs, other.chillAtMs, other.bornMs) > since).length,
        1,
      ),
      here: 1 + all.filter((other) => other.id !== yeti.id && live.peers.has(other.id)).length,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [neighbours.data, yeti.id, today, liveNow]);
  // Only so many yetis are drawn walking about, and those whose players are here come first.
  const residents = useMemo(
    () =>
      (neighbours.data ?? [])
        .filter((other) => other.id !== yeti.id)
        .sort((a, b) => Number(live.peers.has(b.id)) - Number(live.peers.has(a.id)))
        .slice(0, MAX_RESIDENTS),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [neighbours.data, yeti.id, liveNow],
  );
  // Every yeti's den, on the plot its house number gives it, with what stands outside it. A den
  // can melt while its owner is away, so each is brought up to date now and then, not on every
  // tick of the clock. The player's own shows what they are choosing as they choose it.
  const sometimes = Math.floor(now / 15_000);
  const myAddons = plan ?? mine.addonsShown;
  const houses = useMemo<House[]>(
    () =>
      (neighbours.data ?? []).map((resident) => {
        const own = resident.id === yeti.id;
        return {
          id: resident.id,
          number: resident.house,
          name: yetiName(resident.nameAdj, resident.nameNoun),
          den: own ? view.den : project(resident, (sometimes + 1) * 15_000).den,
          mine: own,
          addons: own ? myAddons : resident.home.addonsShown,
          tint: colours(resident.look).skin,
          ...showcase(resident.house),
        };
      }),
    [neighbours.data, yeti.id, view.den, sometimes, myAddons],
  );
  const myHouse = houses.find((house) => house.mine) ?? null;
  const myPlot = myHouse ? PLOTS[myHouse.number] : undefined;
  const wellProgress = townState ? townState.wellRaised / townState.wellGoal : 0;
  const closeMap = useCallback(() => setMapView(false), []);
  const closePanel = useCallback(() => setPanel(null), []);
  const closeGift = useCallback(() => setGiftTo(null), []);
  const closeTalk = useCallback(() => {
    setTalkTo(null);
    setSpeech(null);
  }, []);
  const stopYeti = useCallback(
    (other: Yeti) => {
      setSpeech(null);
      setTalkTo(everyone.current.find((resident) => resident.id === other.id) ?? null);
      // Stopping a yeti for a chat goes on chain, the first time each is stopped.
      if (!greeted.current.has(other.id)) {
        greeted.current.add(other.id);
        quiet(greetTx(yeti.id, other.id), true);
      }
    },
    [quiet, yeti.id],
  );

  // ---------- the snowboard race ----------

  /** Where the yeti stood in town when a race began, so it comes back to the same spot. */
  const racedFrom = useRef({ x: SPAWN.x, z: SPAWN.z, heading: 0 });
  /** How many races have been started in this sitting. Each gets a number of its own. */
  const runs = useRef(0);

  /**
   * Race a yeti down the hill. The race starts with a transaction: it takes the chill, and
   * the chain draws the course and says how well the rival rides, from its level.
   */
  async function challenge(rival: Resident) {
    const result = await run("race-start", startRaceTx(yeti.id, rival.id));
    const started = result?.events.find((event) => event.type.endsWith("::RaceStarted"));
    if (!started) return;
    const theirs = project(rival, Date.now());
    if (scene !== "slope") racedFrom.current = { x: player.x, z: player.z, heading: player.heading };
    setTalkTo(null);
    setPhone(null);
    setMapView(false);
    setRaceSaved(null);
    // The chain has already put the yeti on the hill.
    lastSeen.current = "hill";
    const seed = Number(started.json.seed);
    const skill = skillOf(Number(started.json.rival_level));
    // The riders are lined up here and now, before anything is drawn, so that the screen over
    // the slope never takes the end of the last race for the end of this one.
    startRace(seed, powerOf(skill));
    runs.current += 1;
    setRacing({
      seed,
      run: runs.current,
      rivalId: rival.id,
      rival: { name: yetiName(theirs.nameAdj, theirs.nameNoun), look: rival.look, hat: theirs.hat, skill },
    });
    setScene("slope");
  }

  /** Put a finished run on the record: the room's, if it was ridden in one, and the yeti's own. */
  async function recordRace(outcome: RaceOutcome) {
    // The other riders hear the time at once; the chain has it a moment later.
    if (racing?.room) tellDone(outcome.timeMs);
    const tx = racing?.room ? finishRoomTx(racing.room, yeti.id, outcome.timeMs) : finishRaceTx(yeti.id, outcome);
    const result = await run("race-finish", tx);
    setRaceSaved(result ? { digest: result.digest } : "failed");
  }

  function raceAgain() {
    const rival = everyone.current.find((resident) => resident.id === racing?.rivalId);
    if (rival) void challenge(rival);
  }

  // ---------- playing together: who is here, race rooms, and talking out loud ----------

  useEffect(() => goLive(yeti.id, town.id), [yeti.id, town.id]);
  // Out on the hill or in the ring nothing else says where the yeti is, so say it here.
  useEffect(() => {
    tellAt(player.x, player.z, player.heading, scene === "town" ? 0 : scene === "home" ? 1 : scene === "slope" ? 2 : 3);
  }, [scene, liveNow]);

  /** The race room this yeti is in, as the chain has it. */
  const [roomId, setRoomId] = useState<string | null>(null);
  const raceRoom = useRoom(roomId);
  const roomRiders = useMemo(() => raceRoom.data?.riders.map((rider) => rider.yeti) ?? [], [raceRoom.data]);
  // Riders can be from any town, so their looks and names are read by ID.
  const roomYetis = useYetisById(roomRiders);
  /** The room whose race this yeti has already set off on, so that it does not set off twice. */
  const rodeRoom = useRef<string | null>(null);

  /** A yeti's name, wherever it lives. */
  const nameOf = useCallback(
    (id: string) => {
      const known = everyone.current.find((other) => other.id === id) ?? roomYetis.data?.find((other) => other.id === id);
      return known ? yetiName(known.nameAdj, known.nameNoun) : `${id.slice(0, 6)}…${id.slice(-4)}`;
    },
    [roomYetis.data],
  );

  async function openRoom() {
    const result = await run("room-open", openRoomTx(yeti.id));
    const opened = result?.events.find((event) => event.type.endsWith("::RoomOpened"));
    if (!opened) return;
    const id = String(opened.json.room);
    setRoomId(id);
    enterRoom(id);
  }

  async function joinRoom(id: string) {
    const result = await run("room-join", joinRoomTx(id, yeti.id));
    if (!result) return;
    dropInvite(id);
    setRoomId(id);
    enterRoom(id);
    setPhone("races");
  }

  /** Set the room off. The chain is what starts everyone; saying go only makes them look sooner. */
  async function startRoom() {
    if (!roomId) return;
    const result = await run("room-start", startRoomTx(roomId, yeti.id));
    if (result) tellGo();
  }

  function leaveRoom() {
    setRoomId(null);
    enterRoom(null);
  }

  const { refetch: lookAtRoom } = raceRoom;
  const starts = live.starts;
  useEffect(() => {
    if (starts > 0) void lookAtRoom();
  }, [starts, lookAtRoom]);

  // Once the chain says the room has set off, this yeti does too.
  useEffect(() => {
    const data = raceRoom.data;
    if (!data || data.startedMs === 0 || rodeRoom.current === data.id) return;
    const mine = data.riders.findIndex((rider) => rider.yeti === yeti.id);
    const others = roomYetis.data ?? [];
    // Not in this race, already down, or still waiting for the other riders' looks.
    if (mine < 0 || data.riders[mine].timeMs > 0 || others.length < data.riders.length) return;
    rodeRoom.current = data.id;
    const count = data.riders.length;
    const crowd = data.riders.flatMap((rider, index) => {
      const other = rider.yeti === yeti.id ? undefined : others.find((candidate) => candidate.id === rider.yeti);
      if (!other) return [];
      const theirs = project(other, Date.now());
      return [
        { id: other.id, name: yetiName(theirs.nameAdj, theirs.nameNoun), look: other.look, hat: theirs.hat, lane: laneOf(index, count) },
      ];
    });
    // It comes back to where it was in town, or to its doorstep if it was indoors.
    if (scene === "town") racedFrom.current = { x: player.x, z: player.z, heading: player.heading };
    else if (scene === "home") racedFrom.current = { ...cameIn.current };
    player.rest = null;
    setResting(null);
    setHost(null);
    setTalkTo(null);
    setPanel(null);
    setPhone(null);
    setMapView(false);
    setRaceSaved(null);
    lastSeen.current = "hill";
    const lane = laneOf(mine, count);
    startRace(data.seed, 1, lane);
    runs.current += 1;
    setRacing({ seed: data.seed, run: runs.current, lane, room: data.id, crowd });
    setScene("slope");
  }, [raceRoom.data, roomYetis.data, yeti.id, scene]);

  /** The riders of the race in hand, with the times the chain holds, for the board at the bottom. */
  const roomBoard = useMemo(
    () => (raceRoom.data?.riders ?? []).map((rider) => ({ id: rider.yeti, name: nameOf(rider.yeti), timeMs: rider.timeMs })),
    [raceRoom.data, nameOf],
  );

  /** What the player has typed to say out loud, shown over its own head for a few seconds. */
  const [typing, setTyping] = useState(false);
  const [spoken, setSpoken] = useState<string | null>(null);
  function sayAloud(text: string) {
    const line = text.trim().slice(0, 140);
    setTyping(false);
    if (!line) return;
    say(line);
    setSpoken(line);
    setTimeout(() => setSpoken((now) => (now === line ? null : now)), 6000);
  }

  // ---------- the ice ring ----------

  /**
   * Fight a yeti in the ice ring. Like a race it starts with a transaction: the chain takes
   * the chill, draws the seed, and says how well the other yeti fights, from its level.
   */
  async function spar(rival: Resident) {
    const result = await run("bout-start", startBoutTx(yeti.id, rival.id));
    const started = result?.events.find((event) => event.type.endsWith("::BoutStarted"));
    if (!started) return;
    const theirs = project(rival, Date.now());
    if (scene === "town") racedFrom.current = { x: player.x, z: player.z, heading: player.heading };
    setTalkTo(null);
    setPhone(null);
    setMapView(false);
    setBoutSaved(null);
    const skill = skillOf(Number(started.json.rival_level));
    // The fighters are stood up here and now, before anything is drawn, so the screen over
    // the ring never takes the end of the last bout for the end of this one.
    startBout(Number(started.json.seed), skill);
    runs.current += 1;
    setFighting({
      seed: Number(started.json.seed),
      run: runs.current,
      rivalId: rival.id,
      rival: { name: yetiName(theirs.nameAdj, theirs.nameNoun), look: rival.look, hat: theirs.hat, skill },
    });
    setScene("arena");
  }

  /** Put a finished bout on the record. */
  async function recordBout(outcome: BoutOutcome) {
    const result = await run("bout-finish", finishBoutTx(yeti.id, outcome.roundsWon, outcome.roundsLost));
    setBoutSaved(result ? { digest: result.digest } : "failed");
  }

  function fightAgain() {
    const rival = everyone.current.find((resident) => resident.id === fighting?.rivalId);
    if (rival) void spar(rival);
  }

  const leaveRing = useCallback(() => {
    Object.assign(player, { ...racedFrom.current, ...STILL });
    resetCamera();
    setFighting(null);
    setScene("town");
    lastSeen.current = "";
  }, []);

  const leaveRace = useCallback(() => {
    Object.assign(player, { ...racedFrom.current, ...STILL });
    resetCamera();
    setRacing(null);
    setScene("town");
    // Back in the street: wherever it goes next is news again.
    lastSeen.current = "";
  }, []);

  /** Run home: to the player's own front door, and in through it. */
  const goHome = useCallback(() => {
    if (!myPlot) return;
    if (scene === "home") leaveDen();
    setMapView(false);
    setPhone(null);
    Object.assign(player, {
      target: { x: myPlot.door.x, z: myPlot.door.z },
      goal: houseSpot(yeti.id),
      hurry: true,
    });
    // Home is a long way off for running: a yeti with a board rides it there.
    if (player.board > 0 && Math.hypot(myPlot.door.x - player.x, myPlot.door.z - player.z) > 20) {
      wake();
      setRiding(true);
    }
  }, [myPlot, scene, leaveDen, yeti.id]);

  /** Get on the board, or off it. The button that was clicked must not keep the space bar, which is the jump. */
  const toggleBoard = useCallback(() => {
    wake();
    if (player.rest) {
      standUp();
      setResting(null);
    }
    setRiding(!player.riding);
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  }, []);

  /** Sit down in the snow where the yeti stands, out of doors, or get up again. Walking off gets it up too. */
  const toggleSit = useCallback(() => {
    wake();
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    if (player.rest) {
      standUp();
      setResting(null);
      return;
    }
    setRiding(false);
    const here = { x: player.x, z: player.z };
    const seat: Seat = { id: SNOW_SPOT, name: "the snow", blurb: "Sit down", kind: "perch", ...here, heading: player.heading, height: SNOW_SEAT, stand: here };
    Object.assign(player, { rest: seat, target: null, goal: null });
    setResting(SNOW_SPOT);
  }, []);

  // ---------- on its own ----------

  /** What the yeti may do when the player is away (set on the phone), and the yeti doing it. */
  const [instincts, setInstincts] = useInstincts(yeti.id);
  const mostHouses = houses.reduce((most, house) => Math.max(most, house.number + 1), 0);
  const land = useMemo(() => landFor(ringsFor(mostHouses + VACANT_SHOWN)), [mostHouses]);
  /** The boat between the Wharf and the Break out in Surf Bay. */
  const boatTo = (where: "break" | "wharf") => {
    const { sea } = land;
    const wharf = placeById("wharf");
    const at =
      where === "break"
        ? { x: sea.x + sea.ax * BREAK_OUT, z: sea.z + sea.az * BREAK_OUT, heading: Math.atan2(-sea.ax, -sea.az) }
        : { x: wharf.x - 6, z: wharf.z - 10, heading: 0 };
    Object.assign(player, { ...at, target: null, goal: null, speed: 0 });
    setRiding(where === "break");
    setPanel(null);
    toast(
      where === "break"
        ? "The boat drops you at the Break. Face the beach, push, and catch a wave."
        : "Back at the Wharf.",
      "good",
    );
  };
  /** What it is thinking, over its head for a few seconds. */
  const think = useCallback((text: string | null) => {
    setSpoken(text);
    if (text) setTimeout(() => setSpoken((now) => (now === text ? null : now)), 7000);
  }, []);
  const autopilot = useAutopilot(instincts, {
    yeti,
    name,
    scene,
    engaged: anySheetOpen || building || away || mapView,
    busy,
    gifts: gifts.data ?? [],
    others: everyone.current.filter((other) => other.id !== yeti.id),
    sights: land.sights,
    found,
    find: onFind,
    run,
    quiet,
    jot,
    leaveDen,
    goHome,
    lieDown: () => use("seat:bed"),
    think,
  });

  /** Send the yeti walking to a place or a den, from wherever it is. */
  function walkTo(id: SpotId) {
    const house = isHouseSpot(id) ? houses.find((candidate) => candidate.id === houseOwner(id)) : undefined;
    const spot = house ? PLOTS[house.number]?.door : isPlace(id) ? doorstep(placeById(id)) : undefined;
    if (!spot) return;
    if (scene === "home") leaveDen();
    setMapView(false);
    Object.assign(player, {
      target: { x: spot.x, z: spot.z },
      goal: id,
      hurry: Math.hypot(spot.x - player.x, spot.z - player.z) > 14,
    });
  }

  // ---------- building ----------

  /** Leave either kind of building without saving, and give the camera back to the yeti. */
  const stopBuilding = useCallback(() => {
    setDraft(null);
    setHeld(null);
    setPlan(null);
    resetView();
  }, [resetView]);

  /** Start arranging the furniture. The yeti is taken home first if it is anywhere else. */
  function startFurnishing() {
    standUp();
    setResting(null);
    setPanel(null);
    setPlan(null);
    if (scene !== "home" || host || inShop) goInside(null);
    // A den that has melted cannot show what stood beyond its smaller walls. Those pieces go
    // back into storage, to be put out again wherever there is room.
    setDraft(shownPieces(view.den, mine.placed).map((entry) => entry.piece));
    setHeld(null);
    setPhone("furnish");
    Object.assign(player, { yaw: 0, pitch: 0.95, zoom: 1 });
  }

  /** Start choosing add-ons. The yeti is stood at its own front door to watch. */
  function startBuildingOutside() {
    if (!myPlot) return;
    setPanel(null);
    setDraft(null);
    setHeld(null);
    Object.assign(player, { x: myPlot.door.x, z: myPlot.door.z, heading: myPlot.facing + Math.PI, ...STILL });
    setHost(null);
    setScene("town");
    setMapView(false);
    setPlan(mine.addonsShown);
    setPhone("plot");
    Object.assign(player, { yaw: myPlot.facing + 0.55, pitch: 0.36, zoom: 1 });
  }

  const allowed = useCallback((piece: Placed) => canStand(view.den, draft ?? [], piece), [view.den, draft]);
  const putDown = useCallback((piece: Placed) => {
    setDraft((before) => (before ? [...before, piece] : before));
    setHeld(null);
  }, []);
  const pickUp = useCallback(
    (index: number) => {
      const piece = draft?.[index];
      if (!draft || !piece) return;
      setDraft(draft.filter((_, at) => at !== index));
      setHeld({ kind: piece.kind, turn: piece.turn, from: piece });
    },
    [draft],
  );
  /** Put a piece that was picked up back where it stood, or let a newly chosen one go. */
  const letGo = useCallback(() => {
    const back = held?.from;
    if (back) setDraft((before) => (before ? [...before, back] : before));
    setHeld(null);
  }, [held]);
  const hold = (kind: number) => {
    letGo();
    setHeld({ kind, turn: 0, from: null });
  };
  const turnHeld = useCallback(
    (step: number) => setHeld((hand) => hand && { ...hand, turn: (hand.turn + step + TURNS) % TURNS }),
    [],
  );

  const heldKind = held?.kind;
  const heldTurn = held?.turn;
  const build = useMemo<Build | undefined>(
    () =>
      furnishing && scene === "home" && !host && !inShop
        ? {
            held: heldKind === undefined || heldTurn === undefined ? null : { kind: heldKind, turn: heldTurn },
            allowed,
            onPlace: putDown,
            onPickUp: pickUp,
          }
        : undefined,
    [furnishing, scene, host, heldKind, heldTurn, allowed, putDown, pickUp],
  );
  const roomRadius = homeLayout(view.den).radius;
  const overlook = useMemo(
    () =>
      furnishing
        ? { x: 0, z: 0, distance: roomRadius * 2 + 7, height: 0.8 }
        : plotting && myPlot
          ? { x: myPlot.x, z: myPlot.z, distance: 23, height: 2.6 }
          : null,
    [furnishing, plotting, myPlot, roomRadius],
  );

  /** The pieces on chain that fit the den as it is now. */
  const stored = useMemo(() => shownPieces(view.den, mine.placed).map((entry) => entry.piece), [view.den, mine.placed]);
  const furnitureChanged = draft !== null && layoutBytes(draft).join() !== layoutBytes(mine.placed).join();

  async function saveFurniture() {
    if (!draft) return;
    const result = await run("furnish", furnishTx(yeti.id, draft));
    if (!result) return;
    toast("Your den is saved, and stored with your yeti on Sui", "good");
    stopBuilding();
    setPhone("den");
  }

  async function savePlot() {
    if (plan === null) return;
    const result = await run("build", buildTx(yeti.id, plan));
    if (!result) return;
    toast("Built. The whole street can see it now", "good");
    stopBuilding();
    setPhone("den");
  }

  // ---------- the phone ----------

  /** Show a phone screen, leaving any building that was under way. */
  function showApp(app: AppId | null) {
    if (building) stopBuilding();
    setPhone(app);
  }

  function openTile(id: TileId) {
    if (id === "map") {
      if (scene === "home") leaveDen();
      showApp(null);
      setMapView(true);
    } else {
      showApp(id);
    }
  }

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey || isTyping(event)) return;
      if (racing) {
        // On the slope the keys ride the board. Only Escape does anything else.
        if (event.code === "Escape") leaveRace();
        return;
      }
      if (fighting) {
        // In the ring the keys are the fight. Only Escape does anything else.
        if (event.code === "Escape") leaveRing();
        return;
      }
      if (furnishing) {
        // While arranging furniture the keys work on the piece in hand.
        if (event.code === "KeyQ") turnHeld(-1);
        else if (event.code === "KeyE") turnHeld(1);
        else if (event.code === "Delete" || event.code === "Backspace") setHeld(null);
        else if (event.code === "Escape") letGo();
        else if (event.code === "KeyR") resetView();
        return;
      }
      if (anySheetOpen) return;
      if (event.code === "KeyP") {
        if (building) stopBuilding();
        setPhone((open) => (open ? null : "home"));
      } else if (event.code === "KeyR") {
        resetView();
      } else if (event.code === "KeyH" && !building && !(scene === "home" && !host && !inShop)) {
        goHome();
      } else if (plotting) {
        return;
      } else if (event.code === "KeyT" && live.status === "on") {
        // Say something out loud. The key itself must not land in the box.
        event.preventDefault();
        setTyping(true);
      } else if (event.code === "KeyE" && near) {
        event.preventDefault();
        use(near);
      } else if (event.code === "KeyB" && scene === "town" && things.board > 0 && !mapView) {
        toggleBoard();
      } else if (event.code === "KeyC" && scene === "town" && !mapView) {
        toggleSit();
      } else if (event.code === "KeyM" && scene === "town") {
        setMapView((open) => !open);
      } else if (event.code === "Escape") {
        setMapView(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [near, anySheetOpen, use, scene, resetView, furnishing, plotting, building, stopBuilding, turnHeld, letGo, racing, leaveRace, fighting, leaveRing, goHome, host, things.board, mapView, toggleBoard, toggleSit]);

  // ---------- a shift of real work: carrying loads from one shop to another ----------
  const [haul, setHaul] = useState<{ job: number; done: number; carrying: boolean } | null>(null);
  /** Start a shift. The yeti is sent to where the loads are stacked; the chain is told when the last is down. */
  function startShift(job: number) {
    const run = HAULS[job];
    if (!run) return void work(job);
    setPanel(null);
    setShift(null);
    setHaul({ job, done: 0, carrying: false });
    if (scene === "home") leaveDen();
    setMapView(false);
    Object.assign(player, { target: { x: run.from.x, z: run.from.z }, goal: null, hurry: true });
  }
  const haulNow = useRef(haul);
  haulNow.current = haul;
  /** The yeti has got to where it was going: pick a load up, or put one down. */
  const onHaulReach = useCallback(() => {
    const now = haulNow.current;
    if (!now) return;
    const run = HAULS[now.job];
    if (!now.carrying) {
      setHaul({ ...now, carrying: true });
      return;
    }
    const done = now.done + 1;
    if (done < run.loads) {
      setHaul({ ...now, done, carrying: false });
      return;
    }
    // The last one is down: the shift is worked on chain, and its pay shown at the workplace.
    setHaul(null);
    void workRef.current(now.job).then(() => setPanel(WORKPLACES[now.job] ?? null));
  }, []);
  const haulProp = useMemo(
    () => (haul && scene === "town" ? { run: HAULS[haul.job], done: haul.done, carrying: haul.carrying, onReach: onHaulReach } : undefined),
    [haul, scene, onHaulReach],
  );
  const workRef = useRef<(job: number) => Promise<void>>(async () => {});

  async function work(job: number) {
    const result = await run(`work-${job}`, workTx(yeti.id, job));
    const event = result?.events.find((e) => e.type.endsWith("::ShiftWorked"));
    if (!event) return;
    setShift({
      job,
      pay: Number(event.json.pay),
      lifeEvent: Number(event.json.life_event),
      levelBefore: level,
      levelAfter: Number(event.json.level),
    });
  }

  workRef.current = work;

  const nearSeat = near && isSeatSpot(near) ? seats.find((seat) => seat.id === near) : undefined;
  const nearInfo = nearSeat
    ? {
        name: nearSeat.name,
        blurb: resting === nearSeat.id ? "Get up" : seatTaken(nearSeat.id, yeti.id) ? "Taken" : nearSeat.blurb,
      }
    : near
      ? describe(near, roomDen, houses, inShop)
      : null;
  const panelInfo = panel ? describe(panel, roomDen, houses, inShop) : null;
  const atHome = scene === "home" && !host && !inShop;
  const shopNow = useMemo(
    () => (inShop ? { saying: panel && keeperSaid?.counter === panel ? keeperSaid : null } : undefined),
    [inShop, panel, keeperSaid],
  );
  const atMyDoor = scene === "town" && near === houseSpot(yeti.id);
  const waiting = gifts.data?.length ?? 0;

  const notices: Notice[] = [];
  if (iceShort) {
    notices.push({
      key: "ice",
      tone: "warn",
      text: `Your ${DENS[view.den].name} needs ${need} ice for the Thaw and has ${view.ice}. Without it, it melts down a size.`,
      onClick: () => showApp("weather"),
    });
  } else if (view.den === 0) {
    notices.push({
      key: "snowbank",
      text: `You are sleeping in a snowbank. A Snow Hut costs ${DENS[1].cost} SNOW.`,
      onClick: () => showApp("den"),
    });
  }
  if (waiting > 0) {
    notices.push({
      key: "gifts",
      tone: "good",
      text: `${waiting} gift${waiting === 1 ? "" : "s"} waiting at the Flurry Post. Walk there`,
      onClick: () => {
        showApp(null);
        walkTo("post");
      },
    });
  }

  const landmarks: Landmark[] = [
    ...PLACES.map((place) => ({ id: place.id, name: place.name, ...doorstep(place) })),
    ...(myHouse && myPlot ? [{ id: houseSpot(myHouse.id), name: "my den", ...myPlot.door }] : []),
  ];

  return (
    <div className="game">
      <World
        mode="play"
        scene={scene}
        race={racing ?? undefined}
        bout={fighting ?? undefined}
        me={me}
        home={host || SAMPLE_TIER !== null ? room : undefined}
        furniture={furniture}
        shop={shopNow}
        haul={haulProp}
        build={build}
        overlook={overlook}
        houses={houses}
        residents={residents}
        wellProgress={wellProgress}
        wellsBuilt={townState?.wellsBuilt ?? 0}
        paused={anySheetOpen}
        mapView={mapView}
        talkingTo={talkTo?.id ?? null}
        phoneOut={phone !== null}
        speech={talkTo ? speech : spoken ? { me: spoken, them: "" } : null}
        onStand={onStand}
        onRide={setRidingNow}
        found={found}
        onFind={onFind}
        onNear={setNear}
        onEnter={use}
        onPickResident={stopYeti}
        onPickPlace={closeMap}
      />

      {live.invites.length > 0 && !away && !roomId && (
        <div className="invite" role="alert">
          <p>
            <strong>{nameOf(live.invites[0].from)}</strong> asks you to a snowboard race.
          </p>
          <Button size="sm" variant="ghost" onClick={() => dropInvite(live.invites[0].room)} disabled={busy !== null}>
            Not now
          </Button>
          <Button
            size="sm"
            onClick={() => void joinRoom(live.invites[0].room)}
            busy={busy === "room-join"}
            disabled={busy !== null || view.chill < 10}
          >
            Join · 10 chill
          </Button>
        </div>
      )}

      {fighting && (
        <KombatHud
          // A fresh bout gets a fresh screen, so each result is reported once.
          key={fighting.run}
          myName={name}
          rivalName={fighting.rival.name}
          saved={boutSaved}
          record={fights.data}
          busy={busy}
          onFinished={recordBout}
          onAgain={fightAgain}
          onLeave={leaveRing}
        />
      )}

      {racing && (
        <RaceHud
          // A fresh run gets a fresh screen, so each finish is reported once.
          key={racing.run}
          rivalName={racing.rival?.name}
          riders={racing.room ? roomBoard : undefined}
          myId={yeti.id}
          saved={raceSaved}
          record={journal.data}
          busy={busy}
          onFinished={recordRace}
          onAgain={racing.room ? undefined : raceAgain}
          onLeave={leaveRace}
        />
      )}

      <section className="hud hud-me" aria-label="Your yeti" hidden={away}>
        <div className="hud-id">
          <YetiArt look={yeti.look} hat={view.hat} chill={view.chill / cap} size={52} />
          <div>
            <h1>{name}</h1>
            <p>
              {ORIGINS[view.origin].name} · Level {level} · {DENS[view.den].name}
            </p>
          </div>
        </div>
        <Meter value={view.xp - thisFloor} max={nextFloor - thisFloor} tone="xp" label="Experience" />
        <p className="hud-xp">
          {level >= MAX_LEVEL ? "Top level" : `${fmt(nextFloor - view.xp)} XP to level ${level + 1}`}
        </p>
        <div className="hud-stats">
          <div>
            <span className="stat-label">
              <SnowIcon /> SNOW
            </span>
            <strong>{fmt(view.snow)}</strong>
          </div>
          <div className="hud-chill">
            <span className="stat-label">
              Chill
              <em>
                {view.chill >= cap ? "full" : `full in ${formatDuration(msUntilChill(yeti, now, cap))}`}
              </em>
            </span>
            <Meter value={view.chill} max={cap} tone={hot ? "warn" : "chill"} label="Chill" />
            <strong>
              {view.chill} / {cap}
            </strong>
          </div>
          <div>
            <span className="stat-label">
              <IceIcon /> Ice
            </span>
            <strong className={iceShort ? "warn" : ""}>
              {view.ice}
              {view.den > 0 && <small> / {need}</small>}
            </strong>
          </div>
        </div>
        {questLog.data && (
          <Quests
            doings={doings}
            busy={busy}
            onCollectDaily={(quest) => void collectDaily(quest)}
            onCollectMission={(mission) => void collectMission(mission)}
            onGo={walkTo}
          />
        )}
      </section>

      {!phone && !away && (
        <div className="hud hud-town">
          <button type="button" className="chip chip-btn" onClick={() => showApp("towns")}>
            {town.name}
            <span className="chip-sub">{town.pace}</span>
          </button>
          <span
            className="chip"
            title={`${census.living} yetis have a den in ${town.name}. ${census.today} of them did something on chain in the last 24 hours.${
              live.status === "on" ? ` ${census.here} are in the game right now.` : ""
            }`}
          >
            {census.living} {census.living === 1 ? "yeti lives" : "yetis live"} here
            <span className="chip-sub">
              {census.today} active today{live.status === "on" ? ` · ${census.here} here now` : ""}
            </span>
          </span>
          <button
            type="button"
            className="chip chip-btn"
            title="Your wallet's SUI on the test network"
            onClick={() => showApp("wallet")}
          >
            <DropIcon />
            {sui.data === undefined ? "…" : formatSui(sui.data, 3)} SUI
          </button>
          <button
            type="button"
            className={`chip chip-btn${iceShort ? " chip-warn" : ""}`}
            title="When the Thaw comes, your den burns ice"
            onClick={() => showApp("weather")}
          >
            Thaw in {formatDuration(view.nextThawMs - now)}
          </button>
          {scene === "town" && <HeightChip />}
          {waiting > 0 && (
            <button
              type="button"
              className="chip chip-btn chip-gift"
              onClick={() => {
                if (scene === "home") use("door");
                use("post");
              }}
            >
              {waiting} gift{waiting === 1 ? "" : "s"} waiting
            </button>
          )}
        </div>
      )}

      {knocking && !away && (
        <div className={`hud hud-banner hud-haul banner ${knocking.answered === false ? "banner-bad" : "banner-own"}`} role="status">
          {knocking.answered === null ? (
            <>
              <strong>Knock, knock.</strong> Waiting at {knocking.name}'s door…
            </>
          ) : knocking.answered ? (
            <>
              <strong>{knocking.name} opens the door.</strong> Come in.
            </>
          ) : (
            <>
              <strong>Nobody answers.</strong> {knocking.name} is out. Try again when you see them at their den.
            </>
          )}
        </div>
      )}

      {scene === "town" && !away && <SurfBanner onBoat={() => boatTo("wharf")} />}

      {haul && !away && (
        <div className="hud hud-banner hud-haul banner banner-good" role="status">
          <strong>
            On shift: {haul.done} of {HAULS[haul.job].loads} {HAULS[haul.job].many} moved.
          </strong>{" "}
          {busy === `work-${haul.job}`
            ? "Clocking off…"
            : haul.carrying
              ? `Carry it to ${HAULS[haul.job].to.name}.`
              : `Fetch a ${HAULS[haul.job].one} from ${HAULS[haul.job].from.name}.`}
          <button
            type="button"
            className="banner-btn"
            onClick={() => {
              const run = HAULS[haul.job];
              const spot = haul.carrying ? run.to : run.from;
              Object.assign(player, { target: { x: spot.x, z: spot.z }, goal: null, hurry: true });
            }}
          >
            Walk there
          </button>
          <button type="button" className="banner-btn banner-btn-quiet" onClick={() => setHaul(null)}>
            Stop
          </button>
        </div>
      )}

      {autopilot.active && !away && (
        <div className="hud hud-banner banner banner-own" role="status">
          <strong>{name} is on its own:</strong> {autopilot.doing ?? "thinking what to do"}
          <span>Press any key, or click, to take the controls back</span>
        </div>
      )}

      {(view.pendingSurvived > 0 || view.pendingTiersLost > 0) && !building && !away && !autopilot.active && (
        <div className={`hud hud-banner banner ${view.pendingTiersLost > 0 ? "banner-bad" : "banner-good"}`}>
          {view.pendingTiersLost > 0
            ? `The Thaw came and your den had not enough ice, so it melted down to ${withArticle(DENS[view.den].name)}. Ice from the Ice Market stops that.${
                yeti.weekMs < 86_400_000 ? ` In ${town.name} the Thaw comes every ${formatDuration(yeti.weekMs)}.` : ""
              }`
            : `The Thaw came and your den held. Streak: ${view.streak}.`}
        </div>
      )}

      {/* Said before it happens, so that a den melting is never a surprise. */}
      {thawNear &&
        view.pendingSurvived === 0 &&
        view.pendingTiersLost === 0 &&
        !building &&
        !away &&
        !autopilot.active &&
        !anySheetOpen &&
        phone !== "weather" && (
          <div className="hud hud-banner banner banner-bad" role="alert">
            The Thaw comes in {formatDuration(thawIn)}. Your den has {view.ice} of the {need} blocks of ice it needs:
            without them it melts down to {withArticle(DENS[view.den - 1].name)}.
            <button type="button" className="banner-btn" onClick={() => showApp("weather")}>
              Get ice
            </button>
          </div>
        )}

      {!anySheetOpen && !phone && !away && (
        <div className="hud hud-view">
          {atHome && (
            <button type="button" className="chip chip-btn chip-on" onClick={startFurnishing}>
              Furnish my den
            </button>
          )}
          {atMyDoor && (
            <button type="button" className="chip chip-btn chip-on" onClick={startBuildingOutside}>
              Build outside my den
            </button>
          )}
          {scene === "home" && (
            <button type="button" className="chip chip-btn" onClick={() => use("door")}>
              {inShop ? "Leave the Ice Market" : host ? `Leave ${hostName}'s den` : "Leave your den"}
            </button>
          )}
          {scene === "town" && things.board > 0 && !mapView && (
            <button
              type="button"
              className={`chip chip-btn${riding ? " chip-on" : ""}`}
              aria-pressed={riding}
              onClick={toggleBoard}
            >
              <kbd>B</kbd>
              {riding ? "Get off your board" : "Ride your board"}
            </button>
          )}
          {scene === "town" && !mapView && !riding && (
            <button
              type="button"
              className={`chip chip-btn${resting === SNOW_SPOT ? " chip-on" : ""}`}
              aria-pressed={resting === SNOW_SPOT}
              onClick={toggleSit}
            >
              <kbd>C</kbd>
              {resting === SNOW_SPOT ? "Get up" : "Sit down"}
            </button>
          )}
          {myPlot && !atHome && (
            <button
              type="button"
              className="chip chip-btn"
              onClick={goHome}
              title={things.board > 0 ? "Ride to your own den" : "Run to your own den"}
            >
              <kbd>H</kbd>
              Home
            </button>
          )}
          <button type="button" className="chip chip-btn" onClick={() => showApp("home")}>
            <kbd>P</kbd>
            Phone
          </button>
          {scene === "town" && (
            <button
              type="button"
              className={`chip chip-btn${mapView ? " chip-on" : ""}`}
              aria-pressed={mapView}
              onClick={() => setMapView((open) => !open)}
            >
              <kbd>M</kbd>
              {mapView ? "Close map" : "Map"}
            </button>
          )}
          {!mapView && (
            <button type="button" className="chip chip-btn" onClick={resetView}>
              <kbd>R</kbd>
              Reset view
            </button>
          )}
        </div>
      )}

      {!anySheetOpen && !away && (
        <div className="hud hud-bottom">
          {furnishing ? (
            <p className="hint">
              {held ? (
                <>
                  Click the floor to put it down · <kbd>Q</kbd>
                  <kbd>E</kbd> turn it · <kbd>Del</kbd> put it away · <kbd>Esc</kbd> let go
                </>
              ) : (
                "Pick a piece on your phone, or click one in the room to move it · drag to look round"
              )}
            </p>
          ) : plotting ? (
            <p className="hint">Tick things on your phone to see them outside your den · drag to look round</p>
          ) : mapView ? (
            <p className="hint">Click a place to walk there, or anywhere on the snow.</p>
          ) : near && nearInfo ? (
            <button type="button" className="prompt" onClick={() => use(near)}>
              <kbd>E</kbd>
              <span>
                <strong>{nearInfo.name}</strong>
                {nearInfo.blurb}
              </span>
            </button>
          ) : typing ? (
            <form
              className="say"
              onSubmit={(event) => {
                event.preventDefault();
                sayAloud(new FormData(event.currentTarget).get("line")?.toString() ?? "");
              }}
            >
              <input
                className="input"
                name="line"
                maxLength={140}
                autoFocus
                autoComplete="off"
                placeholder="Say something to the yetis nearby, then press Enter"
                onKeyDown={(event) => event.key === "Escape" && setTyping(false)}
                onBlur={() => setTyping(false)}
              />
            </form>
          ) : inShop && scene === "home" ? (
            <p className="hint">
              Drag to look round the shop · scroll to zoom · click a counter, or the yeti behind it, to buy there
            </p>
          ) : scene === "home" ? (
            <p className="hint">
              Drag to look round the room · scroll to zoom · click the bed, the bench or a chair to sit or lie down on it ·
              walk off to get up
            </p>
          ) : riding ? (
            <p className="hint">
              <kbd>W</kbd> go · <kbd>A</kbd>
              <kbd>D</kbd> turn · <kbd>S</kbd> brake · hold <kbd>Shift</kbd> to tuck and go faster · <kbd>Space</kbd> jump, with{" "}
              <kbd>A</kbd> or <kbd>D</kbd> held for a spin · click somewhere to ride there · <kbd>B</kbd> get off · the
              hills past the dens are open: up is slow, down is fast
            </p>
          ) : (
            <p className="hint">
              Drag to look around · scroll to zoom · walk with <kbd>W</kbd>
              <kbd>A</kbd>
              <kbd>S</kbd>
              <kbd>D</kbd> or click where you want to go · hold <kbd>Shift</kbd> to run ·{" "}
              {things.board > 0 && (
                <>
                  <kbd>B</kbd> rides your board ·{" "}
                </>
              )}
              <kbd>C</kbd> sits you down · <kbd>H</kbd> {things.board > 0 ? "takes" : "runs"} you home · click a yeti to talk{live.status === "on" && (
                <>
                  {" "}
                  · <kbd>T</kbd> to say something out loud
                </>
              )}
            </p>
          )}
        </div>
      )}

      {phone && !anySheetOpen && (
        <Phone app={phone} onHome={() => showApp("home")} onClose={() => showApp(null)}>
          {phone === "home" && (
            <PhoneHome townName={town.name} thawInMs={view.nextThawMs - now} notices={notices} onOpen={openTile} />
          )}
          {phone === "wallet" && <TokenList owner={wallet.address} />}
          {phone === "deepbook" && (
            <TradeApp wallet={wallet} run={run} busy={busy} neighbours={neighbours.data ?? []} />
          )}
          {phone === "cetus" && <CetusApp wallet={wallet} run={run} busy={busy} />}
          {phone === "races" && (
            <RaceRoomApp
              me={{ id: yeti.id, town: town.id }}
              chill={view.chill}
              busy={busy}
              roomId={roomId}
              room={raceRoom.data}
              nameOf={nameOf}
              onOpen={openRoom}
              onJoin={joinRoom}
              onStart={startRoom}
              onLeave={leaveRoom}
            />
          )}
          {phone === "wallet" && (
            <Account
              wallet={wallet}
              yeti={yeti}
              balance={sui.data}
              neighbours={neighbours.data ?? []}
              run={run}
              busy={busy}
              onSignOut={onSignOut}
            />
          )}
          {phone === "things" && (
            <ThingsApp
              ctx={ctx}
              kit={things}
              inWallet={walletGear.data ?? []}
              wallet={wallet}
              onWalkToMarket={() => {
                showApp(null);
                walkTo("market");
              }}
            />
          )}
          {phone === "memories" && <MemoriesApp yeti={yeti} name={name} />}
          {phone === "instincts" && (
            <InstinctsApp
              name={name}
              instincts={instincts}
              onChange={setInstincts}
              // What it has been allowed is something it remembers being told.
              onSettled={(settled) => jot(instinctsInWords(settled))}
              active={autopilot.active}
              doing={autopilot.doing}
              deeds={autopilot.deeds}
              onStart={() => {
                showApp(null);
                autopilot.start();
              }}
              onStop={() => autopilot.stop()}
            />
          )}
          {phone === "weather" && (
            <ThawWatch
              ctx={ctx}
              town={town}
              onWalkToMarket={() => {
                showApp(null);
                walkTo("market");
              }}
              onTowns={() => showApp("towns")}
            />
          )}
          {phone === "den" && (
            <DenApp
              ctx={ctx}
              home={mine}
              houseNumber={myHouse?.number ?? null}
              shown={stored.length}
              onFurnish={startFurnishing}
              onBuild={startBuildingOutside}
              onWalkHome={() => {
                showApp(null);
                walkTo(houseSpot(yeti.id));
              }}
            />
          )}
          {phone === "furnish" && draft !== null && (
            <FurnishScreen
              owned={mine.owned}
              draft={draft}
              held={held}
              level={level}
              snow={view.snow}
              changed={furnitureChanged}
              busy={busy}
              onHold={hold}
              onTurn={turnHeld}
              onPutAway={() => setHeld(null)}
              onSave={saveFurniture}
              onCancel={() => showApp("den")}
            />
          )}
          {phone === "plot" && plan !== null && (
            <PlotScreen
              owned={mine.addonsOwned}
              standing={mine.addonsShown}
              plan={plan}
              level={level}
              snow={view.snow}
              den={view.den}
              busy={busy}
              onToggle={(kind) => setPlan((before) => (before === null ? before : before ^ (1 << kind)))}
              onSave={savePlot}
              onCancel={() => showApp("den")}
            />
          )}
          {phone === "yetis" && (
            <NeighboursSection
              ctx={ctx}
              neighbours={neighbours.data ?? []}
              state={neighbours.isPending ? "loading" : neighbours.isError ? "error" : "ready"}
              onGift={setGiftTo}
            />
          )}
          {phone === "towns" && (
            <Towns
              town={town}
              lives={lives}
              onSwitchTown={(next) => {
                showApp(null);
                onSwitchTown(next);
              }}
            />
          )}
        </Phone>
      )}

      {talkTo && (
        <Talk
          key={talkTo.id}
          them={talkTo}
          myName={name}
          here={{ x: player.x, z: player.z }}
          landmarks={landmarks}
          town={{
            townName: town.name,
            town: townState,
            nextThawMs: view.nextThawMs,
            now,
            neighbours: neighbours.data ?? [],
          }}
          onWalk={(id) => {
            setTalkTo(null);
            walkTo(id as SpotId);
          }}
          onGift={() => {
            setGiftTo(talkTo);
            setTalkTo(null);
          }}
          onVisit={() => goInside(talkTo)}
          onRace={() => void challenge(talkTo)}
          chill={view.chill}
          starting={busy === "race-start"}
          onFight={() => void spar(talkTo)}
          squaringUp={busy === "bout-start"}
          onSay={onSay}
          onClose={closeTalk}
        />
      )}

      <Sheet
        variant="drawer"
        open={panel !== null}
        title={panel && isHomeSpot(panel) && host ? `${hostName}'s den` : (panelInfo?.name ?? "")}
        onClose={closePanel}
      >
        {panel &&
          (isHomeSpot(panel) && host ? (
            // In someone else's den you can look, but nothing there is yours to use.
            <GuestPanel
              host={host}
              now={now}
              onSend={() => {
                setPanel(null);
                setGiftTo(host);
              }}
            />
          ) : isHomeSpot(panel) ? (
            <HomePanel spot={panel} ctx={ctx} onFurnish={startFurnishing} onBuild={startBuildingOutside} />
          ) : isSeatSpot(panel) ? null : isCounterSpot(panel) ? (
            <CounterPanel counter={counterById(panel)} said={keeperSaid?.counter === panel ? keeperSaid.text : null} ctx={ctx} kit={things} />
          ) : (
            <>
              {panel === "wharf" && (
                <section className="boat">
                  <h3>The boat to Surf Bay</h3>
                  <p className="fine">
                    It puts you down out at the Break, where the waves are biggest. You can also walk: the bay is east
                    of town, past the last dens.
                  </p>
                  {things.board === 0 ? (
                    <p className="fine">It takes a board to surf. The Ice Market sells them.</p>
                  ) : (
                    <Button onClick={() => boatTo("break")}>Take the boat out</Button>
                  )}
                </section>
              )}
            <PlacePanel
              place={placeById(panel)}
              ctx={ctx}
              town={town}
              townState={townState}
              gifts={gifts.data ?? []}
              kit={things}
              neighbours={neighbours.data ?? []}
              neighboursState={neighbours.isPending ? "loading" : neighbours.isError ? "error" : "ready"}
              shift={shift}
              onWork={startShift}
              onGift={setGiftTo}
            />
            </>
          ))}
      </Sheet>

      <Sheet
        variant="modal"
        open={giftTo !== null}
        title={giftTo ? yetiName(giftTo.nameAdj, giftTo.nameNoun) : ""}
        onClose={closeGift}
      >
        {giftTo && (
          <div className="segmented wide send-kind" role="tablist" aria-label="What to send">
            <button
              type="button"
              role="tab"
              aria-selected={sending === "snow"}
              className={sending === "snow" ? "active" : ""}
              onClick={() => setSending("snow")}
            >
              Gift SNOW
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={sending === "sui"}
              className={sending === "sui" ? "active" : ""}
              onClick={() => setSending("sui")}
            >
              Send SUI
            </button>
          </div>
        )}
        {giftTo && sending === "sui" && (
          <SendSui
            wallet={wallet}
            balance={sui.data}
            to={{ address: giftTo.owner, name: yetiName(giftTo.nameAdj, giftTo.nameNoun) }}
            run={run}
            busy={busy}
            onSent={closeGift}
          />
        )}
        {giftTo && sending === "snow" && (
          <GiftForm
            snow={view.snow}
            canGift={view.shifts >= MIN_SHIFTS_TO_GIFT}
            busy={busy}
            onSend={async (amount, emote) => {
              const result = await run("gift", sendGiftTx(yeti.id, giftTo.owner, amount, emote));
              if (result) {
                toast(`Sent ${amount} SNOW to ${yetiName(giftTo.nameAdj, giftTo.nameNoun)}`, "good");
                setGiftTo(null);
              }
            }}
          />
        )}
        {giftTo && host?.id !== giftTo.id && (
          <div className="visit">
            <Button block variant="soft" onClick={() => goInside(giftTo)}>
              Visit {yetiName(giftTo.nameAdj, giftTo.nameNoun)}'s den
            </Button>
          </div>
        )}
      </Sheet>
    </div>
  );
}
