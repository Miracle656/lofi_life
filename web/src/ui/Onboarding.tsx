/**
 * Everything before you can walk around: making a wallet, designing your yeti, signing it
 * onto the chain, and approving a device to play. Each step is a card over the 3D town.
 */
import { useState } from "react";
import type { Look, Yeti } from "../chain/types";
import {
  createDevWallet,
  createPasskeyWallet,
  describeWalletError,
  passkeyProblem,
  recoverPasskeyWallet,
  type Wallet,
} from "../chain/wallet";
import { TOWNS, txUrl, type TownInfo } from "../config";
import { FURS, SKINS, TUFTS, randomLook } from "../game/palette";
import { ADJECTIVES, DENS, NOUNS, ORIGINS, yetiName } from "../game/tables";
import { YetiArt } from "./art";
import { Button, toast } from "./kit";

const pick = (length: number) => Math.floor(Math.random() * length);

export type YetiNameChoice = { adj: number; noun: number };
export const randomName = (): YetiNameChoice => ({
  adj: pick(ADJECTIVES.length),
  noun: pick(NOUNS.length),
});

const short = (address: string) => `${address.slice(0, 6)}…${address.slice(-4)}`;

/** Step 1: a passkey becomes the player's wallet. */
export function WalletStep({ onWallet }: { onWallet: (wallet: Wallet) => void }) {
  const [working, setWorking] = useState<"create" | "recover" | null>(null);
  const problem = passkeyProblem();

  async function use(kind: "create" | "recover") {
    setWorking(kind);
    try {
      onWallet(kind === "create" ? await createPasskeyWallet() : await recoverPasskeyWallet());
    } catch (error) {
      console.error(error);
      toast(describeWalletError(error), "bad");
    } finally {
      setWorking(null);
    }
  }

  return (
    <main className="stage">
      <div className="stage-card stack">
        <p className="eyebrow">A life sim on Sui</p>
        <h1 className="title">Yeti Life</h1>
        <p className="lede">
          Design a yeti, walk the mountain town, work for SNOW, and keep your den frozen through
          the weekly Thaw.
        </p>
        <h2>First, your wallet</h2>
        <p className="fine left">
          Your wallet is a passkey: the same fingerprint, face or PIN you use to unlock this
          device. There is no seed phrase to write down and no browser extension to install. The
          wallet owns your yeti, and the game pays the network fees.
        </p>
        {problem && <p className="banner banner-bad">{problem}</p>}
        <Button block onClick={() => use("create")} busy={working === "create"} disabled={working !== null || problem !== null}>
          Create my wallet with a passkey
        </Button>
        <Button
          block
          variant="soft"
          onClick={() => use("recover")}
          busy={working === "recover"}
          disabled={working !== null || problem !== null}
        >
          I already have one
        </Button>
        <p className="fine">
          Signing back in asks for your passkey twice. That is how a passkey wallet is found again
          without storing anything about you.
        </p>
        {import.meta.env.DEV && (
          <button type="button" className="link fine" onClick={() => onWallet(createDevWallet())}>
            Development only: use a throwaway test wallet with no passkey
          </button>
        )}
      </div>
    </main>
  );
}

function Swatches({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly { name: string; colour: string }[];
  value: number;
  onChange: (index: number) => void;
}) {
  return (
    <div className="choice">
      <span className="choice-label">
        {label} <em>{options[value]?.name}</em>
      </span>
      <div className="swatches" role="radiogroup" aria-label={label}>
        {options.map((option, index) => (
          <button
            key={option.name}
            type="button"
            role="radio"
            aria-checked={value === index}
            aria-label={option.name}
            title={option.name}
            className={value === index ? "swatch active" : "swatch"}
            style={{ background: option.colour }}
            onClick={() => onChange(index)}
          />
        ))}
      </div>
    </div>
  );
}

type DesignProps = {
  wallet: Wallet;
  town: TownInfo;
  onTownChange: (town: TownInfo) => void;
  /** Yetis this wallet already has in other towns. */
  elsewhere: { town: TownInfo; name: string }[];
  name: YetiNameChoice;
  onNameChange: (name: YetiNameChoice) => void;
  look: Look;
  onLookChange: (look: Look) => void;
  onCreate: () => void;
  busy: string | null;
  onSignOut: () => void;
};

/** Step 2: design the yeti, then sign the transaction that creates it. */
export function DesignStep({
  wallet,
  town,
  onTownChange,
  elsewhere,
  name,
  onNameChange,
  look,
  onLookChange,
  onCreate,
  busy,
  onSignOut,
}: DesignProps) {
  const { adj, noun } = name;
  return (
    <main className="stage stage-right">
      <p className="hint stage-hint">Drag your yeti to turn it round · scroll to zoom</p>
      <div className="stage-card stack design">
        {/* Someone who already has a yeti must not take this screen for having lost it. */}
        {elsewhere.map((home) => (
          <div key={home.town.id} className="banner banner-good already">
            <p>
              You already have a yeti: <strong>{home.name}</strong> lives in {home.town.name}, and is safe. This
              screen is for making a second, separate yeti in {town.name}.
            </p>
            <Button size="sm" onClick={() => onTownChange(home.town)} disabled={busy !== null}>
              Go back to {home.name}
            </Button>
          </div>
        ))}
        <p className="eyebrow">{elsewhere.length > 0 ? `Design a yeti for ${town.name}` : "Design your yeti"}</p>
        <div className="name-row">
          {/* Each word of the name is a button that steps to the next word in its list. */}
          <h1 className="name-words" aria-label={`Name: ${yetiName(adj, noun)}`}>
            <button
              type="button"
              title="Change the first word"
              onClick={() => onNameChange({ adj: (adj + 1) % ADJECTIVES.length, noun })}
            >
              {ADJECTIVES[adj]}
            </button>{" "}
            <button
              type="button"
              title="Change the second word"
              onClick={() => onNameChange({ adj, noun: (noun + 1) % NOUNS.length })}
            >
              {NOUNS[noun]}
            </button>
          </h1>
          <Button
            variant="soft"
            size="sm"
            onClick={() => {
              onNameChange(randomName());
              onLookChange(randomLook());
            }}
          >
            Surprise me
          </Button>
        </div>
        <p className="fine left">Click either word of the name to change it.</p>

        <Swatches
          label="Fur"
          options={FURS.map((fur) => ({ name: fur.name, colour: fur.fur }))}
          value={look.fur}
          onChange={(fur) => onLookChange({ ...look, fur })}
        />
        <Swatches
          label="Skin"
          options={SKINS.map((skin) => ({ name: skin.name, colour: skin.skin }))}
          value={look.skin}
          onChange={(skin) => onLookChange({ ...look, skin })}
        />
        <div className="choice">
          <span className="choice-label">
            Hair <em>{TUFTS[look.tuft]}</em>
          </span>
          <div className="segmented wide" role="radiogroup" aria-label="Hair">
            {TUFTS.map((style, index) => (
              <button
                key={style}
                type="button"
                role="radio"
                aria-checked={look.tuft === index}
                className={look.tuft === index ? "active" : ""}
                onClick={() => onLookChange({ ...look, tuft: index })}
              >
                {style}
              </button>
            ))}
          </div>
        </div>
        <div className="choice">
          <span className="choice-label">
            Town <em>{town.pace}</em>
          </span>
          <div className="segmented wide" role="radiogroup" aria-label="Town">
            {TOWNS.map((option) => (
              <button
                key={option.id}
                type="button"
                role="radio"
                aria-checked={option.id === town.id}
                className={option.id === town.id ? "active" : ""}
                onClick={() => onTownChange(option)}
              >
                {option.name}
              </button>
            ))}
          </div>
          <span className="fine">{town.blurb}</span>
        </div>

        <Button block onClick={onCreate} busy={busy === "create"} disabled={busy !== null}>
          {wallet.kind === "passkey" ? "Sign with my passkey and create my yeti" : "Sign and create my yeti"}
        </Button>
        <p className="fine left">
          Signing puts this yeti on Sui, owned by your wallet, and lets this device play it for 7
          days without asking again. Where on the mountain it is born is rolled on chain, and
          decides the den and SNOW it starts with.
        </p>
        <p className="fine left">
          Wallet {short(wallet.address)} ·{" "}
          <button type="button" className="link" onClick={onSignOut}>
            Use a different wallet
          </button>
        </p>
      </div>
    </main>
  );
}

/** Step 3: what the chain rolled. */
export function RevealStep({
  yeti,
  town,
  digest,
  onEnter,
}: {
  yeti: Yeti;
  town: TownInfo;
  digest: string;
  onEnter: () => void;
}) {
  const origin = ORIGINS[yeti.origin];
  const den = DENS[yeti.den];
  return (
    <main className="stage stage-right">
      <p className="hint stage-hint">Drag your yeti to turn it round · scroll to zoom</p>
      <div className="stage-card stack">
        <p className="eyebrow">Your yeti is on chain</p>
        <div className="reveal-art">
          <YetiArt look={yeti.look} size={150} />
        </div>
        <h1>{yetiName(yeti.nameAdj, yeti.nameNoun)}</h1>
        <p className="origin-name">{origin.name}</p>
        <p className="lede">{origin.blurb}</p>
        <div className="kit">
          <div>
            <strong>{yeti.snow}</strong>
            <span>SNOW</span>
          </div>
          <div>
            <strong>{den.name}</strong>
            <span>your den</span>
          </div>
          <div>
            <strong>{yeti.ice}</strong>
            <span>ice blocks</span>
          </div>
        </div>
        <p className="fine">
          {origin.odds}% of yetis are {origin.name}. The roll came from Sui's on-chain randomness,
          so nobody could pick it and nobody can re-roll it.{" "}
          <a href={txUrl(digest)} target="_blank" rel="noreferrer">
            See the transaction
          </a>
        </p>
        <Button block onClick={onEnter}>
          Walk into {town.name}
        </Button>
      </div>
    </main>
  );
}

/** Shown when the yeti exists but this browser's play key is not approved, or its approval ran out. */
export function ApproveStep({
  yeti,
  wallet,
  onApprove,
  busy,
  onSignOut,
}: {
  yeti: Yeti;
  wallet: Wallet;
  onApprove: () => void;
  busy: string | null;
  onSignOut: () => void;
}) {
  return (
    <main className="stage">
      <div className="stage-card stack">
        <p className="eyebrow">Welcome back</p>
        <div className="reveal-art">
          <YetiArt look={yeti.look} hat={yeti.hat} size={130} />
        </div>
        <h1>{yetiName(yeti.nameAdj, yeti.nameNoun)}</h1>
        <p className="lede">
          This device is not approved to play your yeti right now. Approve it with your wallet and
          you can play for 7 days without being asked again.
        </p>
        <Button block onClick={onApprove} busy={busy === "approve"} disabled={busy !== null}>
          {wallet.kind === "passkey" ? "Approve this device with my passkey" : "Approve this device"}
        </Button>
        <p className="fine">
          The approval only covers game moves for this one yeti. It cannot move anything out of
          your wallet.{" "}
          <button type="button" className="link" onClick={onSignOut}>
            Use a different wallet
          </button>
        </p>
      </div>
    </main>
  );
}
