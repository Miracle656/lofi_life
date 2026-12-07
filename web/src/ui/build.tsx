/**
 * The two building screens on the phone: the furniture catalogue, used while arranging the
 * inside of a den, and the list of add-ons, used while choosing what stands outside it.
 *
 * Neither sends anything until Save is pressed. The contract is then given the whole
 * arrangement in one move, and charges only for what is new.
 */
import {
  ADDONS,
  FURNITURE,
  MAX_PLACED,
  buildBill,
  countByKind,
  furnishBill,
  hasAddon,
  type Placed,
} from "../game/furnishings";
import { Button } from "./kit";
import { fmt } from "./panels";

export function FurnishScreen({
  owned,
  draft,
  held,
  level,
  snow,
  changed,
  busy,
  onHold,
  onTurn,
  onPutAway,
  onSave,
  onCancel,
}: {
  /** How many of each kind the yeti owns on chain. */
  owned: number[];
  /** The arrangement as it stands now, not yet saved. */
  draft: Placed[];
  /** The piece in hand, if any. */
  held: { kind: number; turn: number } | null;
  level: number;
  snow: number;
  /** Whether the arrangement differs from the one on chain. */
  changed: boolean;
  busy: string | null;
  onHold: (kind: number) => void;
  onTurn: (step: number) => void;
  onPutAway: () => void;
  onSave: () => void;
  onCancel: () => void;
}) {
  const out = countByKind(draft);
  if (held) out[held.kind] += 1;
  const pieces = draft.length + (held ? 1 : 0);
  const bill = furnishBill(owned, draft);
  const short = bill > snow;
  return (
    <div className="shop">
      <p className="fine shop-how">
        Pick a piece, then click the floor to put it down. Click a piece in the room to pick it up again.
      </p>
      <div className="shop-list">
        {FURNITURE.map((kind, index) => {
          const spare = (owned[index] ?? 0) - out[index];
          const locked = spare <= 0 && level < kind.level;
          return (
            <button
              key={kind.name}
              type="button"
              className={`shop-row${held?.kind === index ? " active" : ""}`}
              disabled={busy !== null || locked || pieces >= MAX_PLACED}
              onClick={() => onHold(index)}
            >
              <span className="shop-icon" aria-hidden="true">
                {kind.icon}
              </span>
              <span className="shop-name">
                <strong>{kind.name}</strong>
                {out[index] > 0 && <small>{out[index]} out</small>}
              </span>
              <span className={`shop-price${locked ? " locked" : spare > 0 ? " free" : ""}`}>
                {locked ? `Level ${kind.level}` : spare > 0 ? `${spare} put away` : `${fmt(kind.cost)} SNOW`}
              </span>
            </button>
          );
        })}
      </div>

      <div className="shop-foot">
        {held ? (
          <div className="shop-hand">
            <span>
              In hand: <strong>{FURNITURE[held.kind].name}</strong>
            </span>
            <div className="row">
              <Button size="sm" variant="soft" onClick={() => onTurn(-1)} title="Turn it left">
                <kbd>Q</kbd> Turn
              </Button>
              <Button size="sm" variant="soft" onClick={() => onTurn(1)} title="Turn it right">
                <kbd>E</kbd> Turn
              </Button>
              <Button size="sm" variant="ghost" onClick={onPutAway}>
                Put away
              </Button>
            </div>
          </div>
        ) : (
          <p className="shop-sum">
            <span>
              {pieces} of {MAX_PLACED} pieces out
            </span>
            <strong className={short ? "warn" : ""}>{bill > 0 ? `${fmt(bill)} SNOW to pay` : "Nothing to pay"}</strong>
          </p>
        )}
        <div className="row">
          <Button variant="ghost" onClick={onCancel} disabled={busy !== null}>
            Cancel
          </Button>
          <Button
            onClick={onSave}
            busy={busy === "furnish"}
            disabled={busy !== null || held !== null || !changed || short}
          >
            {held ? "Put it down first" : short ? "Not enough SNOW" : !changed ? "No changes" : "Save my den"}
          </Button>
        </div>
      </div>
    </div>
  );
}

export function PlotScreen({
  owned,
  standing,
  plan,
  level,
  snow,
  den,
  busy,
  onToggle,
  onSave,
  onCancel,
}: {
  /** Add-ons paid for, and add-ons standing on chain now, one bit each. */
  owned: number;
  standing: number;
  /** What the player has ticked, not yet saved. */
  plan: number;
  level: number;
  snow: number;
  /** The den's tier. A Snowbank cannot hold the add-ons that are fixed to a den. */
  den: number;
  busy: string | null;
  onToggle: (kind: number) => void;
  onSave: () => void;
  onCancel: () => void;
}) {
  const bill = buildBill(owned, plan);
  const short = bill > snow;
  return (
    <div className="shop">
      <p className="fine shop-how">
        Tick what you want standing outside your den. It appears as you tick it, and nothing is paid for until you
        save.
      </p>
      <div className="shop-list">
        {ADDONS.map((addon, kind) => {
          const on = hasAddon(plan, kind);
          const mine = hasAddon(owned, kind);
          const locked = !mine && level < addon.level;
          return (
            <button
              key={addon.name}
              type="button"
              role="switch"
              aria-checked={on}
              className={`shop-row${on ? " active" : ""}`}
              disabled={busy !== null || locked}
              onClick={() => onToggle(kind)}
            >
              <span className="shop-icon" aria-hidden="true">
                {addon.icon}
              </span>
              <span className="shop-name">
                <strong>{addon.name}</strong>
                <small>{addon.attached && den === 0 && on ? "Shows once you have a Snow Hut" : addon.blurb}</small>
              </span>
              <span className={`shop-price${locked ? " locked" : mine ? " free" : ""}`}>
                {locked ? `Level ${addon.level}` : mine ? (on ? "Standing" : "Yours") : `${fmt(addon.cost)} SNOW`}
              </span>
            </button>
          );
        })}
      </div>
      <div className="shop-foot">
        <p className="shop-sum">
          <span>Drag the picture to look round your plot</span>
          <strong className={short ? "warn" : ""}>{bill > 0 ? `${fmt(bill)} SNOW to pay` : "Nothing to pay"}</strong>
        </p>
        <div className="row">
          <Button variant="ghost" onClick={onCancel} disabled={busy !== null}>
            Cancel
          </Button>
          <Button onClick={onSave} busy={busy === "build"} disabled={busy !== null || plan === standing || short}>
            {short ? "Not enough SNOW" : plan === standing ? "No changes" : "Save my plot"}
          </Button>
        </div>
      </div>
    </div>
  );
}
