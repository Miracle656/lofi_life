/** What you see when you walk into a place: one panel per building, built from small sections. */
import { player } from "../world/state";
import { HAULS } from "../world/haul";
import type { Counter } from "../world/shopLayout";
import { useMemo, useState } from "react";
import { resolveRecipient } from "../chain/queries";
import { FEE_RESERVE, formatSui, parseSui } from "../chain/sui";
import type { Gift, Kit, Town, Yeti } from "../chain/types";
import {
  buyHatTx,
  buyIceTx,
  donateTx,
  endSessionTx,
  openGiftTx,
  sendSuiTx,
  snackTx,
  trainTx,
  upgradeDenTx,
} from "../chain/tx";
import type { Wallet } from "../chain/wallet";
import { PACKAGE_ID, TOWNS, objectUrl, type TownInfo } from "../config";
import {
  formatDuration,
  iceNeed,
  jobChillCost,
  jobPayRange,
  levelOf,
  msUntilChill,
  project,
  snackReadyAt,
  type Projection,
} from "../game/rules";
import {
  DENS,
  EMOTES,
  HATS,
  ICE_PRICE,
  JOBS,
  LIFE_EVENTS,
  MAX_DEN,
  MIN_SHIFTS_TO_GIFT,
  ORIGINS,
  SNACK,
  TRAIN,
  yetiName,
} from "../game/tables";
import type { RunMove } from "../hooks";
import type { HomeSpotId, Place } from "../world/layout";
import { YetiArt } from "./art";
import { GearStalls } from "./gear";
import { Button, Meter, toast } from "./kit";

export const fmt = (n: number) => n.toLocaleString("en-US");
export const shorten = (address: string) => `${address.slice(0, 6)}…${address.slice(-4)}`;
/** "a Snow Hut", "an Ice Cave". */
export const withArticle = (name: string) => `${/^[aeiou]/i.test(name) ? "an" : "a"} ${name}`;

/** Everything a section needs, so each one stays a plain function of game state. */
export type Ctx = {
  yeti: Yeti;
  view: Projection;
  now: number;
  level: number;
  run: RunMove;
  busy: string | null;
};

export type ShiftResult = {
  job: number;
  pay: number;
  lifeEvent: number;
  levelBefore: number;
  levelAfter: number;
};

type PanelProps = {
  place: Place;
  ctx: Ctx;
  town: TownInfo;
  townState: Town | undefined;
  gifts: Gift[];
  /** What the yeti has with it, for the stalls that sell things to wear and ride. */
  kit: Kit;
  neighbours: Yeti[];
  neighboursState: "loading" | "error" | "ready";
  shift: ShiftResult | null;
  onWork: (job: number) => void;
  onGift: (yeti: Yeti) => void;
};

export function PlacePanel({
  place,
  ctx,
  town,
  townState,
  gifts,
  kit,
  neighbours,
  neighboursState,
  shift,
  onWork,
  onGift,
}: PanelProps) {
  if (place.job !== undefined) {
    return <JobSection job={place.job} ctx={ctx} shift={shift?.job === place.job ? shift : null} onWork={onWork} />;
  }
  switch (place.id) {
    case "academy":
      return <AcademySection {...ctx} />;
    case "market":
      return (
        <>
          <ThawSection {...ctx} />
          <SnackSection {...ctx} />
          <GearStalls ctx={ctx} kit={kit} />
          <HatSection {...ctx} />
        </>
      );
    case "well":
      return <WellSection ctx={ctx} town={town} townState={townState} />;
    case "post":
      return (
        <>
          <GiftsSection ctx={ctx} gifts={gifts} />
          <NeighboursSection ctx={ctx} neighbours={neighbours} state={neighboursState} onGift={onGift} />
        </>
      );
    default:
      return null;
  }
}

/** What you see at a counter in the Ice Market: what its keeper said, and what it sells. */
export function CounterPanel({ counter, said, ctx, kit }: { counter?: Counter; said: string | null; ctx: Ctx; kit: Kit }) {
  if (!counter) return null;
  return (
    <>
      <section className="card">
        <h2>{counter.keeper.name}</h2>
        <p>“{said ?? counter.keeper.lines[0]}”</p>
      </section>
      {counter.kind === "ice" && <ThawSection {...ctx} />}
      {counter.kind === "cones" && <SnackSection {...ctx} />}
      {counter.kind === "wear" && (
        <>
          <GearStalls ctx={ctx} kit={kit} />
          <HatSection {...ctx} />
        </>
      )}
    </>
  );
}

/** What you see when you use a piece of furniture inside your den. */
export function HomePanel({
  spot,
  ctx,
  onFurnish,
  onBuild,
}: {
  spot: Exclude<HomeSpotId, "door">;
  ctx: Ctx;
  onFurnish: () => void;
  onBuild: () => void;
}) {
  if (spot === "icebox") return <ThawSection {...ctx} />;
  if (spot === "plans") {
    return (
      <>
        <DenSection {...ctx} />
        <section className="card">
          <h2>Make it yours</h2>
          <p className="fine">Arrange furniture inside, and build onto the outside, where the whole street sees it.</p>
          <div className="row">
            <Button onClick={onFurnish} disabled={ctx.busy !== null}>
              Furnish my den
            </Button>
            <Button variant="soft" onClick={onBuild} disabled={ctx.busy !== null}>
              Build outside
            </Button>
          </div>
        </section>
      </>
    );
  }
  return <LifeSection {...ctx} />;
}

/** What you see when you use anything in a den you are visiting: who lives there, and how they are doing. */
export function GuestPanel({ host, now, onSend }: { host: Yeti; now: number; onSend: () => void }) {
  const theirs = project(host, now);
  const name = yetiName(theirs.nameAdj, theirs.nameNoun);
  const need = iceNeed(theirs.den, theirs.origin);
  return (
    <>
      <section className="card">
        <div className="guest-head">
          <YetiArt look={theirs.look} hat={theirs.hat} size={72} />
          <div>
            <h2>{name}</h2>
            <p>
              {ORIGINS[theirs.origin].name} · Level {levelOf(theirs.xp)}
            </p>
          </div>
        </div>
        <p>
          {name} lives in {withArticle(DENS[theirs.den].name)}
          {theirs.den === 0 ? (
            ", with nothing for the Thaw to melt."
          ) : (
            <>
              {" "}
              with <strong>{theirs.ice} ice</strong> in stock.{" "}
              {theirs.ice >= need ? (
                <span className="good">It will hold through the next Thaw.</span>
              ) : (
                <span className="warn">It needs {need} to hold through the next Thaw.</span>
              )}
            </>
          )}
        </p>
        <Button block onClick={onSend}>
          Send {name} something
        </Button>
      </section>
      <LifeSection view={theirs} />
    </>
  );
}

function ShiftCard({ shift }: { shift: ShiftResult }) {
  const lifeEvent = LIFE_EVENTS[shift.lifeEvent];
  return (
    <div className="summary">
      <p className="summary-job">Shift done</p>
      <p className="summary-pay">+{fmt(shift.pay)} SNOW</p>
      {lifeEvent && (
        <div className={`life-event ${lifeEvent.good ? "good" : "bad"}`}>
          <strong>{lifeEvent.title}</strong>
          <span>{lifeEvent.effect}</span>
        </div>
      )}
      {shift.levelAfter > shift.levelBefore && (
        <div className="life-event good">
          <strong>Level {shift.levelAfter}</strong>
          <span>
            {JOBS.filter((job) => job.level === shift.levelAfter)
              .map((job) => `${job.name} unlocked`)
              .join(", ") || "Every shift now pays a little more"}
          </span>
        </div>
      )}
    </div>
  );
}

function JobSection({
  job: index,
  ctx,
  shift,
  onWork,
}: {
  job: number;
  ctx: Ctx;
  shift: ShiftResult | null;
  onWork: (job: number) => void;
}) {
  const { yeti, view, now, level, busy } = ctx;
  const job = JOBS[index];
  const cost = jobChillCost(index, view.origin);
  const [low, high] = jobPayRange(index, level);
  const locked = level < job.level;
  const wait = msUntilChill(yeti, now, cost);
  return (
    <>
      {shift && <ShiftCard shift={shift} />}
      <section className={`card job${locked ? " locked" : ""}`}>
        <div className="job-head">
          <div>
            <h2>{job.role}</h2>
            <p>{job.note}</p>
          </div>
          <div className="job-pay">
            <strong>{low === high ? fmt(low) : `${fmt(low)}–${fmt(high)}`}</strong>
            <span>SNOW</span>
          </div>
        </div>
        <p className="fine">
          A shift is {HAULS[index].loads} {HAULS[index].many} to carry from {HAULS[index].from.name} to{" "}
          {HAULS[index].to.name}. It costs {cost} chill, and you are paid when the last one is down. You have{" "}
          {view.chill} chill.
          {job.spread > 0 && " The pay is rolled on chain, so nobody knows it until the shift is done."}
        </p>
        <Button
          block
          onClick={() => onWork(index)}
          busy={busy === `work-${index}`}
          disabled={busy !== null || locked || wait > 0}
        >
          {locked
            ? `Unlocks at level ${job.level} (you are level ${level})`
            : wait > 0
              ? `Too warm · ready in ${formatDuration(wait)}`
              : shift
                ? "Work another shift"
                : "Start a shift"}
        </Button>
      </section>
      <p className="fine panel-note">
        Any shift can set off a life event: a tip, a frozen fish, a slip on black ice, even an avalanche.
      </p>
    </>
  );
}

function AcademySection({ yeti, view, level, run, busy }: Ctx) {
  const next = JOBS.find((job) => job.level > level);
  return (
    <section className="card">
      <div className="job-head">
        <div>
          <h2>Take a class</h2>
          <p>Study to level up faster</p>
        </div>
        <div className="job-pay">
          <strong>+{TRAIN.xp}</strong>
          <span>XP</span>
        </div>
      </div>
      <p className="fine">
        Higher levels unlock better jobs and raise every wage. A class costs {TRAIN.cost} SNOW and{" "}
        {TRAIN.chill} chill.
        {next && ` Next unlock: ${next.name} at level ${next.level}.`}
      </p>
      <Button
        block
        onClick={() => run("train", trainTx(yeti.id))}
        busy={busy === "train"}
        disabled={busy !== null || view.snow < TRAIN.cost || view.chill < TRAIN.chill}
      >
        {view.snow < TRAIN.cost ? `Needs ${TRAIN.cost} SNOW` : "Take a class"}
      </Button>
    </section>
  );
}

export function ThawSection({ yeti, view, now, run, busy }: Ctx) {
  const need = iceNeed(view.den, view.origin);
  const missing = Math.max(0, need - view.ice);
  // null means "not chosen yet": default to whatever the den is short of.
  const [picked, setPicked] = useState<number | null>(null);
  const count = picked ?? Math.max(1, missing);
  const cost = count * ICE_PRICE;
  return (
    <section className="card">
      <h2>The Thaw · in {formatDuration(view.nextThawMs - now)}</h2>
      {view.den === 0 ? (
        <p>
          You are sleeping in a snowbank. There is nothing to melt, but your chill tops out at{" "}
          {DENS[0].maxChill}. A Snow Hut costs {DENS[1].cost} SNOW: use the plans inside your den.
        </p>
      ) : (
        <>
          <p>
            Your {DENS[view.den].name} burns <strong>{need} ice</strong> at each Thaw. You have{" "}
            <strong>{view.ice}</strong>.{" "}
            {missing > 0 ? (
              <span className="warn">You are {missing} short. Without it, your den melts down a tier.</span>
            ) : (
              <span className="good">Your den will hold.</span>
            )}
          </p>
          <div className="row">
            <div className="stepper">
              <button type="button" onClick={() => setPicked(Math.max(1, count - 1))} aria-label="Fewer">
                −
              </button>
              <span>{count}</span>
              <button type="button" onClick={() => setPicked(Math.min(100, count + 1))} aria-label="More">
                +
              </button>
            </div>
            <Button
              onClick={() =>
                run("ice", buyIceTx(yeti.id, count)).then((result) => {
                  setPicked(null);
                  if (result) {
                    toast(
                      `Bought ${count} ${count === 1 ? "block" : "blocks"} of ice for ${cost} SNOW. You now have ${view.ice + count}.`,
                      "good",
                    );
                  }
                })
              }
              busy={busy === "ice"}
              disabled={busy !== null || view.snow < cost}
            >
              Buy ice · {fmt(cost)} SNOW
            </Button>
          </div>
        </>
      )}
      <p className="fine">
        Streak {view.streak} · best {view.bestStreak} · dens lost {view.evictions}
      </p>
    </section>
  );
}

export function DenSection({ yeti, view, run, busy }: Ctx) {
  const next = view.den < MAX_DEN ? DENS[view.den + 1] : null;
  return (
    <section className="card">
      <h2>{DENS[view.den].name}</h2>
      {next ? (
        <>
          <p>
            Move up to <strong>{withArticle(next.name)}</strong>: chill cap {next.maxChill} (now{" "}
            {DENS[view.den].maxChill}), and it burns {iceNeed(view.den + 1, view.origin)} ice per Thaw.
          </p>
          <Button
            block
            onClick={() => run("den", upgradeDenTx(yeti.id))}
            busy={busy === "den"}
            disabled={busy !== null || view.snow < next.cost}
          >
            Upgrade · {fmt(next.cost)} SNOW
          </Button>
        </>
      ) : (
        <p>You live in a Glacier Lodge, the grandest den on the mountain.</p>
      )}
    </section>
  );
}

function SnackSection({ yeti, view, now, run, busy }: Ctx) {
  const wait = snackReadyAt(yeti) - now;
  return (
    <section className="card">
      <h2>Snow cone</h2>
      <p>Cools you down by {SNACK.chill} chill. One per day in this town.</p>
      <Button
        block
        variant="soft"
        onClick={() =>
          run("snack", snackTx(yeti.id)).then((result) => {
            if (!result) return;
            // The yeti eats it where it stands.
            player.eatUntil = performance.now() + 6000;
            toast(`A snow cone: +${SNACK.chill} chill, for ${SNACK.cost} SNOW.`, "good");
          })
        }
        busy={busy === "snack"}
        disabled={busy !== null || wait > 0 || view.snow < SNACK.cost}
      >
        {wait > 0 ? `Next cone in ${formatDuration(wait)}` : `Eat one · ${SNACK.cost} SNOW`}
      </Button>
    </section>
  );
}

function LifeSection({ view }: { view: Projection }) {
  const born = new Date(view.bornMs).toLocaleDateString(undefined, { dateStyle: "medium" });
  return (
    <section className="card">
      <h2>Life so far</h2>
      <p className="fine">
        {ORIGINS[view.origin].name}, on {born}. Best streak: {view.bestStreak} Thaw
        {view.bestStreak === 1 ? "" : "s"} in a row.
      </p>
      <dl className="facts">
        <div>
          <dt>Shifts worked</dt>
          <dd>{fmt(view.shifts)}</dd>
        </div>
        <div>
          <dt>SNOW earned</dt>
          <dd>{fmt(view.earned)}</dd>
        </div>
        <div>
          <dt>Thaws survived</dt>
          <dd>{fmt(view.thawsSurvived)}</dd>
        </div>
        <div>
          <dt>Given to the Well</dt>
          <dd>{fmt(view.wellDonated)}</dd>
        </div>
      </dl>
    </section>
  );
}

function HatSection({ yeti, view, run, busy }: Ctx) {
  return (
    <section className="card">
      <h2>Hat stall</h2>
      <p className="fine">Buying a hat puts it on. Hats are for showing off; they change nothing else.</p>
      <div className="hats">
        {HATS.map((hat, index) =>
          index === 0 ? null : (
            <div key={hat.name} className={`hat${view.hat === index ? " wearing" : ""}`}>
              <YetiArt look={yeti.look} hat={index} size={84} />
              <strong>{hat.name}</strong>
              <Button
                size="sm"
                variant={view.hat === index ? "ghost" : "soft"}
                onClick={() =>
                  run(`hat-${index}`, buyHatTx(yeti.id, index)).then((result) => {
                    if (result) toast(`Bought the ${HATS[index].name}. It is on your head.`, "good");
                  })
                }
                busy={busy === `hat-${index}`}
                disabled={busy !== null || view.hat === index || view.snow < hat.cost}
              >
                {view.hat === index ? "Wearing" : `${fmt(hat.cost)} SNOW`}
              </Button>
            </div>
          ),
        )}
      </div>
    </section>
  );
}

function WellSection({ ctx, town, townState }: { ctx: Ctx; town: TownInfo; townState: Town | undefined }) {
  const { yeti, view, run, busy } = ctx;
  return (
    <section className="card">
      <h2>Dig a well together</h2>
      <p>
        The whole town pools SNOW to dig wells. What you give is gone for good, which is why it counts.
      </p>
      {townState && (
        <>
          <Meter value={townState.wellRaised} max={townState.wellGoal} tone="well" label="Well progress" />
          <p className="fine">
            {fmt(townState.wellRaised)} of {fmt(townState.wellGoal)} SNOW toward well number{" "}
            {townState.wellsBuilt + 1} · {townState.wellsBuilt} built · you have given {fmt(view.wellDonated)}
          </p>
        </>
      )}
      <div className="row">
        {[10, 50, 200].map((amount) => (
          <Button
            key={amount}
            variant="soft"
            onClick={() => run(`well-${amount}`, donateTx(town.id, yeti.id, amount))}
            busy={busy === `well-${amount}`}
            disabled={busy !== null || view.snow < amount}
          >
            Give {amount}
          </Button>
        ))}
      </div>
    </section>
  );
}

function GiftsSection({ ctx, gifts }: { ctx: Ctx; gifts: Gift[] }) {
  const { yeti, run, busy } = ctx;
  return (
    <section className="card">
      <h2>Gifts for you</h2>
      {gifts.length === 0 && <p className="fine">Nothing waiting. Gifts from other yetis show up here.</p>}
      {gifts.map((gift) => (
        <div key={gift.id} className="gift-row">
          <span className="emote">{EMOTES[gift.emote] ?? "❄️"}</span>
          <div>
            <strong>{fmt(gift.amount)} SNOW</strong>
            <span>from {yetiName(gift.fromAdj, gift.fromNoun)}</span>
          </div>
          <Button
            size="sm"
            onClick={() => run(`open-${gift.id}`, openGiftTx(yeti.id, gift.id))}
            busy={busy === `open-${gift.id}`}
            disabled={busy !== null}
          >
            Open
          </Button>
        </div>
      ))}
    </section>
  );
}

type Sort = "generous" | "rich" | "streak";

export function NeighboursSection({
  ctx,
  neighbours,
  state,
  onGift,
}: {
  ctx: Ctx;
  neighbours: Yeti[];
  state: "loading" | "error" | "ready";
  onGift: (yeti: Yeti) => void;
}) {
  const { yeti, view, busy } = ctx;
  const [sort, setSort] = useState<Sort>("generous");
  const ranked = useMemo(() => {
    const key: Record<Sort, (y: Yeti) => number> = {
      generous: (y) => y.wellDonated,
      rich: (y) => y.snow,
      streak: (y) => y.bestStreak,
    };
    return [...neighbours].sort((a, b) => key[sort](b) - key[sort](a));
  }, [neighbours, sort]);

  return (
    <section className="card">
      <div className="job-head">
        <h2>Neighbours</h2>
        <div className="segmented" role="tablist" aria-label="Sort by">
          {(
            [
              ["generous", "Generous"],
              ["rich", "Rich"],
              ["streak", "Streak"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={sort === id}
              className={sort === id ? "active" : ""}
              onClick={() => setSort(id)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      {state === "loading" && <p className="fine">Looking around town…</p>}
      {state === "error" && <p className="fine warn">Could not load the neighbours right now.</p>}
      {ranked.map((other, index) => {
        const mine = other.id === yeti.id;
        return (
          <div key={other.id} className={`neighbour${mine ? " mine" : ""}`}>
            <span className="rank">{index + 1}</span>
            <YetiArt look={other.look} hat={other.hat} size={40} />
            <div className="neighbour-name">
              <strong>
                {yetiName(other.nameAdj, other.nameNoun)}
                {mine && " (you)"}
              </strong>
              <span>
                {ORIGINS[other.origin].name} · Lv {levelOf(other.xp)} · {DENS[other.den].name}
              </span>
            </div>
            <div className="neighbour-stat">
              <strong>
                {fmt(sort === "generous" ? other.wellDonated : sort === "rich" ? other.snow : other.bestStreak)}
              </strong>
              <span>{sort === "generous" ? "to the Well" : sort === "rich" ? "SNOW" : "best streak"}</span>
            </div>
            {!mine && (
              <Button size="sm" variant="soft" onClick={() => onGift(other)} disabled={busy !== null}>
                Send
              </Button>
            )}
          </div>
        );
      })}
      {view.shifts < MIN_SHIFTS_TO_GIFT && (
        <p className="fine">Work {MIN_SHIFTS_TO_GIFT} shifts before you can send gifts.</p>
      )}
    </section>
  );
}

export function GiftForm({
  snow,
  canGift,
  busy,
  onSend,
}: {
  snow: number;
  canGift: boolean;
  busy: string | null;
  onSend: (amount: number, emote: number) => void;
}) {
  const [amount, setAmount] = useState(10);
  const [emote, setEmote] = useState(0);
  return (
    <div className="gift-form">
      <div className="row">
        {[10, 25, 100].map((value) => (
          <button
            key={value}
            type="button"
            className={`pill${amount === value ? " active" : ""}`}
            onClick={() => setAmount(value)}
          >
            {value} SNOW
          </button>
        ))}
      </div>
      <div className="emotes" role="radiogroup" aria-label="Note">
        {EMOTES.map((symbol, index) => (
          <button
            key={symbol}
            type="button"
            role="radio"
            aria-checked={emote === index}
            className={emote === index ? "active" : ""}
            onClick={() => setEmote(index)}
          >
            {symbol}
          </button>
        ))}
      </div>
      <Button
        block
        onClick={() => onSend(amount, emote)}
        busy={busy === "gift"}
        disabled={busy !== null || !canGift || snow < amount}
      >
        {canGift ? `Send ${amount} SNOW` : `Work ${MIN_SHIFTS_TO_GIFT} shifts first`}
      </Button>
      <p className="fine">The gift is held by their yeti until they open it. You have {fmt(snow)} SNOW.</p>
    </div>
  );
}

/**
 * Send real SUI from the wallet. With `to` set, the recipient is fixed: a yeti the player
 * clicked on. Without it, the player picks a neighbour or types an address or a .sui name.
 */
export function SendSui({
  wallet,
  balance,
  to,
  neighbours = [],
  run,
  busy,
  onSent,
}: {
  wallet: Wallet;
  balance: bigint | undefined;
  to?: { address: string; name: string };
  neighbours?: Yeti[];
  run: RunMove;
  busy: string | null;
  onSent?: () => void;
}) {
  const [typed, setTyped] = useState("");
  const [picked, setPicked] = useState<Yeti | null>(null);
  const [amount, setAmount] = useState("0.05");
  const [checking, setChecking] = useState(false);
  const mist = parseSui(amount);
  // Leave enough behind to pay the network fee.
  const spendable = balance !== undefined && balance > FEE_RESERVE ? balance - FEE_RESERVE : 0n;
  const short = mist !== null && mist > spendable;
  const others = neighbours.filter((other) => other.owner !== wallet.address);
  const chosen = to ?? (picked ? { address: picked.owner, name: yetiName(picked.nameAdj, picked.nameNoun) } : null);

  async function send() {
    if (mist === null) return;
    let recipient = chosen;
    if (!recipient) {
      setChecking(true);
      const address = await resolveRecipient(typed);
      setChecking(false);
      if (!address) {
        toast("That is not a full Sui address or a registered .sui name.", "bad");
        return;
      }
      recipient = { address, name: shorten(address) };
    }
    if (recipient.address === wallet.address) {
      toast("That is your own wallet.", "bad");
      return;
    }
    const result = await run("send-sui", sendSuiTx(recipient.address, mist), wallet.signer, "wallet");
    if (result) {
      toast(`Sent ${formatSui(mist)} SUI to ${recipient.name}`, "good");
      onSent?.();
    }
  }

  return (
    <div className="send">
      {!to && (
        <label className="field">
          <span className="choice-label">To</span>
          {picked ? (
            <span className="picked">
              {chosen?.name}
              <button type="button" className="link" onClick={() => setPicked(null)}>
                change
              </button>
            </span>
          ) : (
            <input
              className="input"
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
              placeholder="0x… address or name.sui"
              spellCheck={false}
              autoComplete="off"
            />
          )}
        </label>
      )}
      {!to && !picked && others.length > 0 && (
        <div className="picks" aria-label="Neighbours">
          {others.slice(0, 8).map((other) => (
            <button key={other.id} type="button" className="pill" onClick={() => setPicked(other)}>
              {yetiName(other.nameAdj, other.nameNoun)}
            </button>
          ))}
        </div>
      )}
      <label className="field">
        <span className="choice-label">
          Amount <em>you have {balance === undefined ? "…" : formatSui(balance)} SUI</em>
        </span>
        <input
          className="input"
          value={amount}
          onChange={(event) => setAmount(event.target.value)}
          inputMode="decimal"
          autoComplete="off"
          aria-invalid={mist === null || short}
        />
      </label>
      <div className="row">
        {["0.01", "0.05", "0.1"].map((value) => (
          <button
            key={value}
            type="button"
            className={`pill${amount === value ? " active" : ""}`}
            onClick={() => setAmount(value)}
          >
            {value} SUI
          </button>
        ))}
      </div>
      <Button
        block
        onClick={send}
        busy={busy === "send-sui" || checking}
        disabled={busy !== null || mist === null || short || (!chosen && typed.trim() === "")}
      >
        {mist === null
          ? "Enter an amount"
          : short
            ? "Not enough SUI"
            : wallet.kind === "passkey"
              ? `Sign with my passkey and send ${formatSui(mist)} SUI`
              : `Send ${formatSui(mist)} SUI`}
      </Button>
      <p className="fine">
        This is real SUI on the test network, not SNOW. It leaves your wallet for theirs, your
        wallet pays the small network fee, and it cannot be undone.
      </p>
    </div>
  );
}

/**
 * The towns a wallet can live in. Each has its own yeti, its own neighbours and its own pace,
 * so the buttons say whether going there means going back to a yeti or starting a new one.
 */
export function Towns({
  town,
  lives,
  onSwitchTown,
}: {
  town: TownInfo;
  /** The towns this wallet has a yeti in, with each yeti's name. */
  lives: { town: TownInfo; name: string }[];
  onSwitchTown: (town: TownInfo) => void;
}) {
  return (
    <>
      {TOWNS.map((option) => {
        const here = option.id === town.id;
        const mine = lives.find((home) => home.town.id === option.id);
        return (
          <section key={option.id} className="card">
            <h2>{option.name}</h2>
            <p className="fine">
              {option.pace}. {option.blurb}
            </p>
            <p>{mine ? `${mine.name} lives here.` : "You have no yeti here yet."}</p>
            <Button block variant={here ? "ghost" : "soft"} disabled={here} onClick={() => onSwitchTown(option)}>
              {here ? "You are here" : mine ? `Go to ${mine.name}` : `Start a new yeti in ${option.name}`}
            </Button>
          </section>
        );
      })}
      <p className="fine panel-note">
        Each town has its own yeti. Starting one somewhere else changes nothing about the one you have, and
        you can come back to it from this screen whenever you like.
      </p>
    </>
  );
}

export function Account({
  wallet,
  yeti,
  balance,
  neighbours,
  run,
  busy,
  onSignOut,
}: {
  wallet: Wallet;
  yeti: Yeti;
  balance: bigint | undefined;
  neighbours: Yeti[];
  run: RunMove;
  busy: string | null;
  onSignOut: () => void;
}) {
  const copy = (text: string, what: string) =>
    navigator.clipboard.writeText(text).then(
      () => toast(`${what} copied`, "good"),
      () => toast("Could not copy", "bad"),
    );
  const until = new Date(yeti.sessionExpiresMs).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });

  return (
    <div className="account">
      <p>
        {wallet.kind === "passkey"
          ? "Your wallet is a passkey kept by your device. It owns your yeti, and the game pays the network fees, so the wallet never needs SUI. It is this game's own wallet: it is not the Slush app, and does not appear in it."
          : "You are using a throwaway test wallet kept in this browser. It is only offered in development builds."}
      </p>
      <dl className="facts facts-links">
        <div>
          <dt>Your wallet</dt>
          <dd>
            <button type="button" className="link" onClick={() => copy(wallet.address, "Address")}>
              {shorten(wallet.address)}
            </button>
          </dd>
        </div>
        <div>
          <dt>Your yeti on Sui</dt>
          <dd>
            <a href={objectUrl(yeti.id)} target="_blank" rel="noreferrer">
              {shorten(yeti.id)}
            </a>
          </dd>
        </div>
        <div>
          <dt>Game contract</dt>
          <dd>
            <a href={objectUrl(PACKAGE_ID)} target="_blank" rel="noreferrer">
              {shorten(PACKAGE_ID)}
            </a>
          </dd>
        </div>
      </dl>

      <h3>Your SUI</h3>
      <p className="balance">{balance === undefined ? "…" : formatSui(balance)} SUI</p>
      <p className="fine">
        This is test SUI on Sui's test network: real transactions, but no money value. To get some,
        paste your address into the{" "}
        <a href={`https://faucet.sui.io/?address=${wallet.address}`} target="_blank" rel="noreferrer">
          Sui faucet
        </a>{" "}
        with Testnet chosen. Playing never needs any: the game pays the fees for game moves.
      </p>
      <SendSui wallet={wallet} balance={balance} neighbours={neighbours} run={run} busy={busy} />

      <h3>This device</h3>
      <p className="fine">
        Your wallet approved this browser to make game moves for this yeti until {until}, so
        playing does not ask for your passkey on every move. The approval covers nothing else, and
        you can end it whenever you like.
      </p>
      <div className="row">
        <Button
          variant="soft"
          onClick={() => run("end-session", endSessionTx(yeti.id))}
          busy={busy === "end-session"}
          disabled={busy !== null}
        >
          End approval now
        </Button>
        <Button variant="soft" onClick={onSignOut} disabled={busy !== null}>
          Sign out
        </Button>
      </div>
      <p className="fine">
        Signing out forgets your wallet in this browser. Your passkey stays on your device, so you
        can sign back in with “I already have one”.
      </p>
    </div>
  );
}
