import { useEffect, useMemo, useState } from "react";
import { note } from "./chain/memory";
import { authorizeSessionTx, createYetiTx } from "./chain/tx";
import type { Look } from "./chain/types";
import { forgetWallet, loadPlayKey, loadWallet, type Wallet } from "./chain/wallet";
import { TOWNS, type TownInfo } from "./config";
import { DEFAULT_LOOK, colours } from "./game/palette";
import { yetiName } from "./game/tables";
import { useMoves, useNeighbours, useNow, useQuietMoves, useTown, useYeti, useYetisInTowns } from "./hooks";
import { Game } from "./ui/Game";
import { Button, Toasts } from "./ui/kit";
import { ApproveStep, DesignStep, RevealStep, WalletStep, randomName } from "./ui/Onboarding";
import type { House } from "./world/Neighbourhood";
import { World } from "./world/World";

const TOWN_KEY = "yeti-life:town:v1";
/** Ask for a fresh approval a little before the chain would start refusing this device's moves. */
const EXPIRY_MARGIN_MS = 60_000;

export default function App() {
  const [wallet, setWallet] = useState<Wallet | null>(loadWallet);
  // Signing out deletes the play key, so a new one is made for whoever signs in next.
  const playKey = useMemo(() => loadPlayKey(), [wallet?.address]);
  const [town, setTown] = useState<TownInfo>(
    () => TOWNS.find((option) => option.id === localStorage.getItem(TOWN_KEY)) ?? TOWNS[0],
  );
  // The yeti being designed. Kept here so it survives a change of town.
  const [name, setName] = useState(randomName);
  const [look, setLook] = useState<Look>(DEFAULT_LOOK);
  // "creating" while the transaction is in flight, "reveal" while the result is on screen.
  const [stage, setStage] = useState<"idle" | "creating" | "reveal">("idle");
  const [createdDigest, setCreatedDigest] = useState("");

  const now = useNow(15_000);
  const yeti = useYeti(town.id, wallet?.address);
  const townState = useTown(town.id);
  const { busy, run } = useMoves(playKey);
  const quiet = useQuietMoves(playKey);
  const mine = yeti.data;
  // Where this wallet already has a yeti. Each town has its own.
  const everywhere = useYetisInTowns(wallet?.address);
  const lives = TOWNS.flatMap((option, index) => {
    const found = everywhere[index].data;
    return found ? [{ town: option, name: yetiName(found.nameAdj, found.nameNoun) }] : [];
  });
  const elsewhere = lives.filter((home) => home.town.id !== town.id);
  const homeElsewhere = elsewhere[0]?.town;
  /** True once the player has picked a town themselves since the page loaded. */
  const [pickedTown, setPickedTown] = useState(false);
  const nothingHere = yeti.isSuccess && !mine && stage === "idle";

  // A wallet that already has a yeti is taken to it. Without this, a browser that remembers
  // a town the player has never lived in opens on the screen for making a new yeti, which
  // looks exactly like having lost the old one.
  useEffect(() => {
    if (pickedTown || !nothingHere || !homeElsewhere) return;
    localStorage.setItem(TOWN_KEY, homeElsewhere.id);
    setTown(homeElsewhere);
  }, [pickedTown, nothingHere, homeElsewhere]);
  // Behind the start-up cards stands the town as it really is, with every den that is there.
  const neighbours = useNeighbours(town.id, true);
  const houses = useMemo<House[]>(
    () =>
      (neighbours.data ?? []).map((resident) => ({
        id: resident.id,
        number: resident.house,
        name: yetiName(resident.nameAdj, resident.nameNoun),
        den: resident.den,
        mine: false,
        addons: resident.home.addonsShown,
        tint: colours(resident.look).skin,
      })),
    [neighbours.data],
  );
  // Rebuilt only when a colour or the hair changes, so the 3D scene is not redrawn for less.
  const { fur, skin, tuft } = mine?.look ?? DEFAULT_LOOK;
  const mineLook = useMemo(() => ({ fur, skin, tuft }), [fur, skin, tuft]);

  function chooseTown(next: TownInfo) {
    setPickedTown(true);
    localStorage.setItem(TOWN_KEY, next.id);
    setStage("idle");
    setTown(next);
  }

  function signOut() {
    forgetWallet();
    setStage("idle");
    setWallet(null);
  }

  async function create(owner: Wallet) {
    setStage("creating");
    const result = await run(
      "create",
      createYetiTx(town.id, name, look, playKey.toSuiAddress()),
      owner.signer,
    );
    if (result) setCreatedDigest(result.digest);
    setStage(result ? "reveal" : "idle");
  }

  const waiting = (text: string) => (
    <main className="stage">
      <div className="stage-card stack">
        <span className="spinner spinner-lg" aria-label="Loading" />
        <p className="fine">{text}</p>
      </div>
    </main>
  );

  // Everything before the game is a card over the 3D town.
  let backdrop = <World mode="backdrop" houses={houses} />;
  let card;
  if (!wallet) {
    card = <WalletStep onWallet={setWallet} />;
  } else if (mine && stage === "reveal") {
    backdrop = <World mode="preview" preview={mineLook} houses={houses} />;
    card = <RevealStep yeti={mine} town={town} digest={createdDigest} onEnter={() => setStage("idle")} />;
  } else if (mine && stage === "idle") {
    const approved =
      mine.sessionKey === playKey.toSuiAddress() && mine.sessionExpiresMs > now + EXPIRY_MARGIN_MS;
    if (approved) {
      return (
        <>
          <Game
            key={mine.id}
            town={town}
            townState={townState.data}
            yeti={mine}
            wallet={wallet}
            lives={lives}
            run={run}
            quiet={quiet}
            jot={(text) => void note(mine.id, text, playKey)}
            busy={busy}
            onSwitchTown={chooseTown}
            onSignOut={signOut}
          />
          <Toasts />
        </>
      );
    }
    card = (
      <ApproveStep
        yeti={mine}
        wallet={wallet}
        onApprove={() => run("approve", authorizeSessionTx(mine.id, playKey.toSuiAddress()), wallet.signer)}
        busy={busy}
        onSignOut={signOut}
      />
    );
  } else if (stage === "creating" || (yeti.isSuccess && !mine && stage === "idle")) {
    backdrop = <World mode="preview" preview={look} houses={houses} />;
    card = (
      <DesignStep
        wallet={wallet}
        town={town}
        onTownChange={chooseTown}
        elsewhere={elsewhere}
        name={name}
        onNameChange={setName}
        look={look}
        onLookChange={setLook}
        onCreate={() => create(wallet)}
        busy={busy}
        onSignOut={signOut}
      />
    );
  } else if (yeti.isError) {
    card = (
      <main className="stage">
        <div className="stage-card stack">
          <h1>The mountain is out of reach</h1>
          <p className="lede">Could not reach the Sui network. Check your connection and try again.</p>
          <Button onClick={() => yeti.refetch()}>Try again</Button>
        </div>
      </main>
    );
  } else {
    card = waiting("Finding your yeti…");
  }

  return (
    <>
      {backdrop}
      {card}
      <Toasts />
    </>
  );
}
