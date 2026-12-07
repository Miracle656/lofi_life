/**
 * The yeti's phone: the way into everything that is not a place you walk to. It sits at the
 * side of the screen, so the town stays in view and the yeti can keep walking while it is out.
 */
import type { ReactNode } from "react";
import type { TownInfo } from "../config";
import { ADDONS, hasAddon, type Homestead } from "../game/furnishings";
import { formatDuration } from "../game/rules";
import { Button } from "./kit";
import { DenSection, ThawSection, type Ctx } from "./panels";

/** The screens the phone can show. "home" is the grid of apps. */
export type AppId =
  | "home"
  | "wallet"
  | "weather"
  | "den"
  | "furnish"
  | "plot"
  | "yetis"
  | "towns"
  | "deepbook"
  | "cetus"
  | "races"
  | "things"
  | "memories"
  | "instincts";
/** What a tile on the home screen can open: an app, or the map, which is drawn in the world. */
export type TileId = Exclude<AppId, "home" | "furnish" | "plot"> | "map";

export const APP_TITLE: Record<AppId, string> = {
  home: "",
  wallet: "Wallet",
  weather: "Thaw Watch",
  den: "My Den",
  furnish: "Furnish my den",
  plot: "Build outside",
  yetis: "Yetis",
  towns: "Towns",
  deepbook: "Trade",
  cetus: "Cetus",
  races: "Race room",
  things: "My things",
  memories: "Memories",
  instincts: "Instincts",
};

/**
 * The tiles on the home screen. A tile is drawn either from a picture or as a glyph on a
 * coloured square. The wallet and the trading app wear the Slush and DeepBook icons, which
 * belong to their owners: they are here as a familiar look, and the screens behind them say
 * plainly what each one really is.
 */
const TILES: { id: TileId; name: string; tone: [string, string]; glyph: ReactNode; image?: string }[] = [
  {
    id: "wallet",
    name: "Wallet",
    image: "/apps/slush.png",
    tone: ["#4da2ff", "#2a62d6"],
    glyph: (
      <>
        <rect x="3" y="6" width="18" height="13" rx="3" />
        <path d="M3 10.5h18" />
        <circle cx="16.5" cy="15" r="1.3" fill="currentColor" stroke="none" />
      </>
    ),
  },
  {
    id: "weather",
    name: "Thaw Watch",
    tone: ["#ffb35c", "#f0607c"],
    glyph: (
      <>
        <circle cx="12" cy="8.5" r="3.2" />
        <path d="M12 2.4v1.6M6.3 4.3l1.1 1.1M17.7 4.3l-1.1 1.1M4.4 9h1.6M18 9h1.6" />
        <path d="M3.5 16.5c2-1.8 4-1.8 6 0s4 1.8 6 0 3.5-1.6 5-.8M3.5 20.5c2-1.8 4-1.8 6 0s4 1.8 6 0 3.5-1.6 5-.8" />
      </>
    ),
  },
  {
    id: "den",
    name: "My Den",
    tone: ["#63e6c4", "#23877f"],
    glyph: (
      <>
        <path d="M3 19a9 9 0 0 1 18 0z" />
        <path d="M9.5 19v-3a2.5 2.5 0 0 1 5 0v3" />
        <path d="M6.2 13h3.6M14.2 13h3.6M9 9.6h6" />
      </>
    ),
  },
  {
    id: "yetis",
    name: "Yetis",
    tone: ["#b7a8ff", "#6247c2"],
    glyph: (
      <>
        <circle cx="9" cy="9" r="3" />
        <path d="M3.5 19a5.5 5.5 0 0 1 11 0" />
        <circle cx="17" cy="10.2" r="2.3" />
        <path d="M16.3 14.8A4.4 4.4 0 0 1 20.8 19" />
      </>
    ),
  },
  {
    id: "map",
    name: "Map",
    tone: ["#7fd8ff", "#2f7fc4"],
    glyph: (
      <>
        <path d="M9 4 3.5 6v14L9 18l6 2 5.5-2V4L15 6z" />
        <path d="M9 4v14M15 6v14" />
      </>
    ),
  },
  {
    id: "deepbook",
    name: "Trade",
    image: "/apps/deepbook.png",
    tone: ["#5b8cff", "#1d3fb8"],
    // an order book: offers to sell on one side, offers to buy on the other
    glyph: (
      <>
        <path d="M4 6.5h6.5M4 10.5h4.5M4 14.5h6.5M4 18.5h3.5" />
        <path d="M13.5 6.5H20M15.5 10.5H20M13.5 14.5H20M16.5 18.5H20" />
      </>
    ),
  },
  {
    id: "cetus",
    name: "Cetus",
    tone: ["#5fe0d0", "#1f8f9c"],
    // a swap: one thing out, another back
    glyph: (
      <>
        <path d="M5 8.5h13l-3.2-3.2" />
        <path d="M19 15.5H6l3.2 3.2" />
      </>
    ),
  },
  {
    id: "races",
    name: "Race room",
    tone: ["#63dcc0", "#2f7fe0"],
    glyph: (
      <>
        <path d="M5 3v18" />
        <path d="M5 4h13l-2.6 4 2.6 4H5" />
        <path d="M9.3 4v8M13.6 4v8M5 8h13" />
      </>
    ),
  },
  {
    id: "things",
    name: "My things",
    tone: ["#ff9f6b", "#d9534f"],
    // a coat hanger
    glyph: (
      <>
        <path d="M12 8.2V7a2.2 2.2 0 1 0-2.2-2.2" />
        <path d="M12 8.2 3.6 14.6a1.6 1.6 0 0 0 1 2.9h14.8a1.6 1.6 0 0 0 1-2.9z" />
      </>
    ),
  },
  {
    id: "memories",
    name: "Memories",
    tone: ["#c9a6ff", "#6b4fd8"],
    // an open book
    glyph: (
      <>
        <path d="M3 5.5c3-1 6-1 9 1 3-2 6-2 9-1v13c-3-1-6-1-9 1-3-2-6-2-9-1z" />
        <path d="M12 6.5v13" />
      </>
    ),
  },
  {
    id: "instincts",
    name: "Instincts",
    tone: ["#ffd166", "#e07a2f"],
    // a paw print
    glyph: (
      <>
        <circle cx="7.3" cy="9" r="1.6" />
        <circle cx="12" cy="6.6" r="1.6" />
        <circle cx="16.7" cy="9" r="1.6" />
        <path d="M12 11.6c-2.9 0-4.9 2.3-4.9 4.7 0 1.6 1.3 2.5 2.8 2.2.8-.2 1.3-.5 2.1-.5s1.3.3 2.1.5c1.5.3 2.8-.6 2.8-2.2 0-2.4-2-4.7-4.9-4.7z" />
      </>
    ),
  },
  {
    id: "towns",
    name: "Towns",
    tone: ["#ff9ab8", "#c4503f"],
    glyph: (
      <>
        <path d="M2.5 19 9 7l4 7 2.5-4 6 9z" />
        <path d="M7.3 10.2 9 11.6l1.7-1.4" />
      </>
    ),
  },
];

/** The phone's case, its status line, and whichever screen is showing. */
export function Phone({
  app,
  onHome,
  onClose,
  children,
}: {
  app: AppId;
  onHome: () => void;
  onClose: () => void;
  children: ReactNode;
}) {
  const clock = new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  return (
    <aside className="hud phone" aria-label="Your phone">
      <div className="phone-case">
        <div className="phone-status">
          <span>{clock}</span>
          <span className="phone-notch" />
          <span>Sui testnet</span>
        </div>
        {app !== "home" && (
          <header className="phone-bar">
            <button type="button" className="phone-back" onClick={onHome} aria-label="Back to the home screen">
              ‹
            </button>
            <h2>{APP_TITLE[app]}</h2>
          </header>
        )}
        <div className={`phone-screen${app === "home" ? " phone-home" : ""}`}>{children}</div>
        <button type="button" className="phone-homebar" onClick={onHome} aria-label="Home screen" />
      </div>
      <button type="button" className="chip chip-btn phone-close" onClick={onClose}>
        <kbd>P</kbd>
        Put the phone away
      </button>
    </aside>
  );
}

export type Notice = { key: string; text: string; tone?: "warn" | "good"; onClick: () => void };

/** The home screen: the time left before the Thaw, anything that needs attention, and the apps. */
export function PhoneHome({
  townName,
  thawInMs,
  notices,
  onOpen,
}: {
  townName: string;
  thawInMs: number;
  notices: Notice[];
  onOpen: (id: TileId) => void;
}) {
  return (
    <>
      <button type="button" className="phone-clock" onClick={() => onOpen("weather")}>
        <strong>{formatDuration(thawInMs)}</strong>
        <span>until the Thaw · {townName}</span>
      </button>
      {notices.map((notice) => (
        <button
          key={notice.key}
          type="button"
          className={`phone-notice${notice.tone ? ` phone-notice-${notice.tone}` : ""}`}
          onClick={notice.onClick}
        >
          {notice.text}
        </button>
      ))}
      <div className="phone-apps">
        {TILES.map((tile) => (
          <button key={tile.id} type="button" className="phone-app" onClick={() => onOpen(tile.id)}>
            {tile.image ? (
              <img className="phone-icon" src={tile.image} alt="" />
            ) : (
              <span
                className="phone-icon"
                style={{ background: `linear-gradient(160deg, ${tile.tone[0]}, ${tile.tone[1]})` }}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  {tile.glyph}
                </svg>
              </span>
            )}
            {tile.name}
          </button>
        ))}
      </div>
    </>
  );
}

/** Thaw Watch: when the Thaw comes, whether the den will hold, and what the Thaw is. */
export function ThawWatch({
  ctx,
  town,
  onWalkToMarket,
  onTowns,
}: {
  ctx: Ctx;
  town: TownInfo;
  onWalkToMarket: () => void;
  onTowns: () => void;
}) {
  const { view, now, yeti } = ctx;
  return (
    <>
      <section className="card forecast">
        <strong>{formatDuration(view.nextThawMs - now)}</strong>
        <span>until the Thaw reaches {town.name}</span>
      </section>
      <ThawSection {...ctx} />
      <section className="card">
        <h2>What the Thaw does</h2>
        <p className="fine">
          Once a week a warm wind comes over the mountain. A den with enough ice holds, and the ice is used up.
          A den without melts down one size: Glacier Lodge, Ice Cave, Snow Hut, Snowbank.
        </p>
        <p className="fine">
          Your furniture and whatever you built outside are never lost. Anything that no longer fits waits
          under the snow until the den is built up again.
        </p>
        <p className="fine">
          A week in {town.name} lasts {formatDuration(yeti.weekMs)}.
          {yeti.weekMs < 86_400_000 &&
            " That is very fast: it is the town for trying everything quickly. Flurry Peak runs in real time, with one Thaw a week."}
        </p>
        <div className="row">
          <Button variant="soft" onClick={onWalkToMarket}>
            Walk to the Ice Market
          </Button>
          {yeti.weekMs < 86_400_000 && (
            <Button variant="ghost" onClick={onTowns}>
              See the towns
            </Button>
          )}
        </div>
      </section>
    </>
  );
}

/** My Den: its size, what is inside and outside it, and the way into building. */
export function DenApp({
  ctx,
  home,
  houseNumber,
  shown,
  onFurnish,
  onBuild,
  onWalkHome,
}: {
  ctx: Ctx;
  home: Homestead;
  /** The den's number on the ring, once the town list has loaded. */
  houseNumber: number | null;
  /** How many of the placed pieces fit in the den as it is now. */
  shown: number;
  onFurnish: () => void;
  onBuild: () => void;
  onWalkHome: () => void;
}) {
  const owned = home.owned.reduce((total, count) => total + count, 0);
  const buried = home.placed.length - shown;
  const standing = ADDONS.filter((_, kind) => hasAddon(home.addonsShown, kind)).map((addon) => addon.name);
  return (
    <>
      <DenSection {...ctx} />
      <section className="card">
        <h2>Inside</h2>
        <p className="fine">
          {owned === 0
            ? "No furniture yet. Buy a piece and put it wherever you like."
            : `${shown} out, ${owned - home.placed.length} put away.${
                buried > 0 ? ` ${buried} under the snow until the den is bigger again.` : ""
              }`}
        </p>
        <Button block onClick={onFurnish} disabled={ctx.busy !== null}>
          Furnish my den
        </Button>
      </section>
      <section className="card">
        <h2>Outside</h2>
        <p className="fine">
          {standing.length === 0
            ? "Nothing built yet. A chimney, a fence, a tower: the whole street sees what you add."
            : standing.join(", ")}
        </p>
        <Button block variant="soft" onClick={onBuild} disabled={ctx.busy !== null || houseNumber === null}>
          Build outside
        </Button>
      </section>
      <section className="card">
        <p className="fine">
          {houseNumber === null ? "Finding your plot…" : `Your den is number ${houseNumber + 1} on the ring.`} Everything
          you build is stored with your yeti on Sui.
        </p>
        <Button block variant="ghost" onClick={onWalkHome} disabled={houseNumber === null}>
          Walk home
        </Button>
      </section>
    </>
  );
}
