/**
 * Scarves, jackets and boards: the stalls at the Ice Market where they are bought, and "My
 * things" on the phone, where the yeti's own are put on and taken off, sent to the wallet and
 * brought back.
 *
 * Each one is an object of its own on Sui (see move/yeti_life/sources/gear.move). The yeti
 * holds it; the game only ever shows what the chain says it holds and has on.
 */
import type { Kit, Thing } from "../chain/types";
import { buyGearTx, giveGearTx, sendGearHomeTx, takeOffGearTx, wearGearTx } from "../chain/tx";
import type { Wallet } from "../chain/wallet";
import { objectUrl } from "../config";
import { BOARD, GEAR, NECK, SLOT_NAME, gearOf, wornIn, type GearInfo } from "../game/gear";
import { Button, toast } from "./kit";
import { fmt, type Ctx } from "./panels";

/** A small drawing of a thing, in its own colours. */
export function GearPicture({ info, size = 64 }: { info: GearInfo; size?: number }) {
  const [main, second, third] = info.tones;
  const ink = "#0b1730";
  return (
    <svg className="gear-picture" width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      {info.glows && <circle cx="32" cy="32" r="28" fill={info.slot === BOARD ? second : main} opacity="0.2" />}
      {info.slot === NECK ? (
        <g stroke={ink} strokeWidth="2.4" strokeLinejoin="round">
          {/* the loop, then the two ends that hang from it */}
          <path d="M14 22c0-7 8-11 18-11s18 4 18 11-8 11-18 11-18-4-18-11z" fill={main} />
          <path d="M22 22c0-3 4.5-5 10-5s10 2 10 5" fill="none" stroke={second} strokeWidth="3.2" />
          <path d="M22 30h10v22H22z" fill={main} />
          <path d="M22 37h10M22 44h10" stroke={second} strokeWidth="3.2" />
          <path d="M35 31h9v13h-9z" fill={main} />
          <path d="M23.5 52v5M27 52v5M30.5 52v5M36.5 44v4M39.5 44v4M42.5 44v4" stroke={third} strokeWidth="2" />
        </g>
      ) : info.slot === BOARD ? (
        <g stroke={ink} strokeWidth="2.4" strokeLinejoin="round" transform="rotate(28 32 32)">
          <rect x="24" y="5" width="16" height="54" rx="8" fill={main} />
          <path d="M32 12v40" stroke={second} strokeWidth="4" strokeLinecap="round" />
          <path d="M23 24h18M23 40h18" stroke={info.glows ? third : "#1d2b4a"} strokeWidth="5" />
        </g>
      ) : (
        <g stroke={ink} strokeWidth="2.4" strokeLinejoin="round">
          {/* the sleeves, the body, the collar, and the zip down the front */}
          <path d="M19 17 8 27l3 21 9-2z" fill={main} />
          <path d="M45 17l11 10-3 21-9-2z" fill={main} />
          <path d="M19 16c4-3 8-4 13-4s9 1 13 4l1 37H18z" fill={main} />
          <path d="M24 12c2 4 5 6 8 6s6-2 8-6" fill={third} />
          <path d="M32 18v35" stroke={info.kind === 5 ? second : third} />
          <path d="M18.5 44h27" stroke={second} strokeWidth="3" />
          {info.kind === 6 && <path d="M19 28h26" stroke={third} strokeWidth="4" />}
        </g>
      )}
    </svg>
  );
}

/** What having a thing on is called: clothes are worn, a board is carried. */
const onWord = (info: GearInfo) => (info.slot === BOARD ? "✓ Yours, and with you" : "✓ Wearing it");
const putOnWord = (info: GearInfo) => (info.slot === BOARD ? "Carry it" : "Put it on");
const takeOffWord = (info: GearInfo) => (info.slot === BOARD ? "Leave it behind" : "Take it off");

/** One thing on a stall: what it is, and a button to buy it, or to put it on if the yeti has it already. */
function StallItem({ info, ctx, kit }: { info: GearInfo; ctx: Ctx; kit: Kit }) {
  const { yeti, view, level, run, busy } = ctx;
  const held = kit.things.some((thing) => thing.kind === info.kind);
  const on = wornIn(kit, info.slot) === info.kind;
  const locked = level < info.level;
  const label = `gear-${info.kind}`;

  async function buy() {
    const result = await run(label, buyGearTx(yeti.id, info.kind));
    if (result) {
      toast(
        info.slot === BOARD
          ? `The ${info.name} is yours. Go outside and press B to ride it.`
          : `The ${info.name} is yours, and your yeti has it on.`,
        "good",
      );
    }
  }

  return (
    <div className={`hat gear${on ? " wearing" : ""}`}>
      <GearPicture info={info} />
      <strong>{info.name}</strong>
      <p className="fine">{info.blurb}</p>
      {on && info.slot === BOARD && <p className="fine">Press B outside to ride it.</p>}
      {held ? (
        <Button
          size="sm"
          variant={on ? "ghost" : "soft"}
          onClick={() => run(label, wearGearTx(yeti.id, info.kind))}
          busy={busy === label}
          disabled={busy !== null || on}
        >
          {on ? onWord(info) : putOnWord(info)}
        </Button>
      ) : (
        <Button
          size="sm"
          variant="soft"
          onClick={buy}
          busy={busy === label}
          disabled={busy !== null || locked || view.snow < info.cost}
          title={locked ? `Your yeti has to reach level ${info.level} first` : undefined}
        >
          {locked ? `Level ${info.level}` : `${fmt(info.cost)} SNOW`}
        </Button>
      )}
    </div>
  );
}

/** The two stalls at the Ice Market: clothes, and boards. */
export function GearStalls({ ctx, kit }: { ctx: Ctx; kit: Kit }) {
  const clothes = GEAR.filter((info) => info.slot !== BOARD);
  const boards = GEAR.filter((info) => info.slot === BOARD);
  return (
    <>
      <section className="card">
        <h2>Clothes stall</h2>
        <p className="fine">
          Scarves and jackets. Buying one puts it on. Each is a thing of its own on Sui, kept with your yeti: see them
          all under My things on your phone.
        </p>
        <div className="hats">
          {clothes.map((info) => (
            <StallItem key={info.kind} info={info} ctx={ctx} kit={kit} />
          ))}
        </div>
      </section>
      <section className="card">
        <h2>Board rack</h2>
        <p className="fine">
          A board goes on your yeti&apos;s back. Out in town press <kbd>B</kbd> to ride it: <kbd>W</kbd> to go,{" "}
          <kbd>A</kbd> and <kbd>D</kbd> to turn, <kbd>S</kbd> to brake, <kbd>Space</kbd> to jump. It is much faster
          than running.
        </p>
        <div className="hats">
          {boards.map((info) => (
            <StallItem key={info.kind} info={info} ctx={ctx} kit={kit} />
          ))}
        </div>
      </section>
    </>
  );
}

/** One thing the yeti has with it, on the phone. */
function HeldThing({ thing, info, ctx, kit }: { thing: Thing; info: GearInfo; ctx: Ctx; kit: Kit }) {
  const { yeti, run, busy } = ctx;
  const on = wornIn(kit, info.slot) === info.kind;
  return (
    <div className={`thing${on ? " on" : ""}`}>
      <GearPicture info={info} size={52} />
      <div className="thing-name">
        <strong>{info.name}</strong>
        <span>
          {SLOT_NAME[info.slot]} · {on ? onWord(info).toLowerCase() : "put away"} ·{" "}
          <a href={objectUrl(thing.id)} target="_blank" rel="noreferrer">
            see it on Sui
          </a>
        </span>
      </div>
      <div className="thing-do">
        <Button
          size="sm"
          variant={on ? "ghost" : "soft"}
          onClick={() =>
            run(`thing-wear-${info.kind}`, on ? takeOffGearTx(yeti.id, info.slot) : wearGearTx(yeti.id, info.kind))
          }
          busy={busy === `thing-wear-${info.kind}`}
          disabled={busy !== null}
        >
          {on ? takeOffWord(info) : putOnWord(info)}
        </Button>
        <Button
          size="sm"
          variant="ghost"
          onClick={async () => {
            const result = await run(`thing-home-${info.kind}`, sendGearHomeTx(yeti.id, info.kind));
            if (result) toast(`The ${info.name} is in your wallet now`, "good");
          }}
          busy={busy === `thing-home-${info.kind}`}
          disabled={busy !== null}
          title="It leaves your yeti and becomes an object in your own wallet, which you can keep or give back"
        >
          Send to my wallet
        </Button>
      </div>
    </div>
  );
}

/** My things: what the yeti has with it, and what of its is lying in the wallet. */
export function ThingsApp({
  ctx,
  kit,
  inWallet,
  wallet,
  onWalkToMarket,
}: {
  ctx: Ctx;
  kit: Kit;
  /** Scarves, jackets and boards that are in the wallet and not with any yeti. */
  inWallet: Thing[];
  wallet: Wallet;
  onWalkToMarket: () => void;
}) {
  const { yeti, run, busy } = ctx;
  const known = (thing: Thing) => gearOf(thing.kind) !== null;
  const held = kit.things.filter(known);
  const loose = inWallet.filter(known);
  return (
    <>
      <section className="card">
        <h2>With your yeti</h2>
        {held.length === 0 ? (
          <p className="fine">Nothing yet. Scarves, jackets and boards are sold at the Ice Market.</p>
        ) : (
          <div className="things">
            {held.map((thing) => (
              <HeldThing key={thing.id} thing={thing} info={gearOf(thing.kind)!} ctx={ctx} kit={kit} />
            ))}
          </div>
        )}
        <Button block variant="soft" onClick={onWalkToMarket}>
          {held.some((thing) => gearOf(thing.kind)?.slot === BOARD) ? "Go to the Ice Market" : "Walk to the Ice Market"}
        </Button>
      </section>
      {loose.length > 0 && (
        <section className="card">
          <h2>In your wallet</h2>
          <p className="fine">
            These are yours, but no yeti has them. Giving one to your yeti needs your wallet to sign.
          </p>
          <div className="things">
            {loose.map((thing) => {
              const info = gearOf(thing.kind)!;
              const already = kit.things.some((other) => other.kind === thing.kind);
              return (
                <div key={thing.id} className="thing">
                  <GearPicture info={info} size={52} />
                  <div className="thing-name">
                    <strong>{info.name}</strong>
                    <span>
                      {already ? "Your yeti already has one · " : ""}
                      <a href={objectUrl(thing.id)} target="_blank" rel="noreferrer">
                        see it on Sui
                      </a>
                    </span>
                  </div>
                  <div className="thing-do">
                    <Button
                      size="sm"
                      variant="soft"
                      onClick={async () => {
                        const result = await run(`thing-give-${thing.id}`, giveGearTx(yeti.id, thing.id), wallet.signer);
                        if (result) toast(`Your yeti has the ${info.name} again`, "good");
                      }}
                      busy={busy === `thing-give-${thing.id}`}
                      disabled={busy !== null || already}
                    >
                      Give to my yeti
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
      <section className="card">
        <p className="fine">
          Every scarf, jacket and board is an object of its own on Sui. Your yeti holds the ones it has with it; one
          sent to your wallet is yours like any other object there.
        </p>
      </section>
    </>
  );
}
