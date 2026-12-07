/**
 * The market between players, as it appears on the phone: what other yetis have put up for
 * sale, and a form for putting something up yourself.
 *
 * An offer is all or nothing: so much of one token for so much of another. Taking one pays
 * the seller and hands over the goods in a single transaction, and until then the goods sit
 * in the offer on chain, where only the seller can take them back.
 */
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { SUI, TOKENS, formatAmount, parseAmount, type Token } from "../chain/defi";
import { fetchOffers, makeOfferTx, takeOfferTx, withdrawOfferTx, type Offer } from "../chain/market";
import type { Resident } from "../chain/types";
import type { Wallet } from "../chain/wallet";
import { yetiName } from "../game/tables";
import { useTokenBalance, type RunMove } from "../hooks";
import { Button, toast } from "./kit";
import { shorten } from "./panels";

/**
 * SUI that has to stay in the wallet to pay the network fee for a trade. Putting up an offer
 * is the dearest of them, at about 0.0033 SUI (see `pnpm costs`), so this is three times over.
 */
const FEE = 10_000_000n;

type Props = { wallet: Wallet; neighbours: Resident[]; run: RunMove; busy: string | null };

/** "5 USDC for 0.004 SUI". */
const terms = (offer: Offer) =>
  `${formatAmount(offer.amount, offer.give, 6)} ${offer.give.symbol} for ${formatAmount(offer.price, offer.want, 6)} ${offer.want.symbol}`;

/** What one whole unit of the goods works out at, such as "0.0008 SUI each". */
function each(offer: Offer): string {
  const units = Number(offer.amount) / 10 ** offer.give.decimals;
  const price = Number(offer.price) / 10 ** offer.want.decimals;
  if (units <= 0) return "";
  return `${Number((price / units).toPrecision(3))} ${offer.want.symbol} each`;
}

/** A choice between the tokens the game deals in. */
function TokenPick({ value, onPick, label }: { value: Token; onPick: (token: Token) => void; label: string }) {
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {TOKENS.map((token) => (
        <button
          key={token.type}
          type="button"
          role="radio"
          aria-checked={token.type === value.type}
          className={token.type === value.type ? "active" : ""}
          onClick={() => onPick(token)}
        >
          {token.symbol}
        </button>
      ))}
    </div>
  );
}

export function YetiMarket({ wallet, neighbours, run, busy }: Props) {
  const offers = useQuery({ queryKey: ["offers"], queryFn: fetchOffers, refetchInterval: 20_000 });
  const [give, setGive] = useState<Token>(TOKENS[1]);
  const [want, setWant] = useState<Token>(SUI);
  const [amountTyped, setAmountTyped] = useState("");
  const [priceTyped, setPriceTyped] = useState("");
  // One balance for each token the game deals in, in the order they are listed.
  const held = [useTokenBalance(wallet.address, TOKENS[0]), useTokenBalance(wallet.address, TOKENS[1]), useTokenBalance(wallet.address, TOKENS[2])];
  const holding = (token: Token) => held[TOKENS.findIndex((candidate) => candidate.type === token.type)]?.data;
  const sui = holding(SUI);

  /** Whose offer it is: a yeti of this town by name, or else the start of the address. */
  const sellerName = (address: string) => {
    if (address === wallet.address) return "You";
    const yeti = neighbours.find((resident) => resident.owner === address);
    return yeti ? yetiName(yeti.nameAdj, yeti.nameNoun) : shorten(address);
  };

  /** What the wallet can spend of a token: all of it, or its SUI less the fee. */
  const spendable = (token: Token) => {
    const all = holding(token);
    if (all === undefined) return undefined;
    return token.type === SUI.type ? (all > FEE ? all - FEE : 0n) : all;
  };

  const amount = parseAmount(amountTyped, give);
  const price = parseAmount(priceTyped, want);
  const most = spendable(give);
  const tooMuch = amount !== null && most !== undefined && amount > most;
  const noFee = sui !== undefined && sui < FEE;

  async function putUp() {
    if (amount === null || price === null) return;
    const result = await run("offer-make", makeOfferTx(give, amount, want, price), wallet.signer, "wallet");
    if (!result) return;
    toast(`Up for sale: ${formatAmount(amount, give, 6)} ${give.symbol} for ${formatAmount(price, want, 6)} ${want.symbol}`, "good");
    setAmountTyped("");
    setPriceTyped("");
  }

  async function take(offer: Offer) {
    const result = await run(`offer-take-${offer.id}`, takeOfferTx(offer, wallet.address), wallet.signer, "wallet");
    if (result) toast(`You bought ${formatAmount(offer.amount, offer.give, 6)} ${offer.give.symbol} from ${sellerName(offer.seller)}`, "good");
  }

  async function takeDown(offer: Offer) {
    const result = await run(`offer-down-${offer.id}`, withdrawOfferTx(offer, wallet.address), wallet.signer, "wallet");
    if (result) toast("Your offer is down, and what was in it is back in your wallet", "good");
  }

  const listed = offers.data ?? [];
  const pickGive = (token: Token) => {
    setGive(token);
    // Nothing is sold for itself.
    if (token.type === want.type) setWant(TOKENS.find((other) => other.type !== token.type)!);
  };
  const pickWant = (token: Token) => {
    setWant(token);
    if (token.type === give.type) setGive(TOKENS.find((other) => other.type !== token.type)!);
  };

  return (
    <>
      <section className="card">
        <h2>For sale by other yetis</h2>
        <p className="fine">
          Each offer is held on chain until someone pays its price. It is taken whole, for exactly what is asked.
        </p>
        {offers.isPending && <p className="fine">Looking round the market…</p>}
        {offers.isError && <p className="fine warn">The market could not be read just now.</p>}
        {offers.isSuccess && listed.length === 0 && <p className="fine">Nothing is for sale yet. Be the first.</p>}
        {listed.map((offer) => {
          const mine = offer.seller === wallet.address;
          const can = spendable(offer.want);
          const short = !mine && can !== undefined && can < offer.price;
          return (
            <div key={offer.id} className={`offer${mine ? " mine" : ""}`}>
              <div className="offer-terms">
                <strong>{terms(offer)}</strong>
                <span>
                  {sellerName(offer.seller)} · {each(offer)}
                </span>
              </div>
              {mine ? (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => takeDown(offer)}
                  busy={busy === `offer-down-${offer.id}`}
                  disabled={busy !== null || noFee}
                >
                  Take down
                </Button>
              ) : (
                <Button
                  size="sm"
                  onClick={() => take(offer)}
                  busy={busy === `offer-take-${offer.id}`}
                  disabled={busy !== null || short || noFee}
                  title={short ? `You need ${formatAmount(offer.price, offer.want, 6)} ${offer.want.symbol}` : undefined}
                >
                  {short ? "Too dear" : "Buy"}
                </Button>
              )}
            </div>
          );
        })}
      </section>

      <section className="card swap">
        <h2>Put something up for sale</h2>
        <label className="field">
          <span className="choice-label">
            Sell
            <em>you have {holding(give) === undefined ? "…" : formatAmount(holding(give)!, give)} {give.symbol}</em>
          </span>
          <div className="offer-entry">
            <input
              className="input"
              value={amountTyped}
              onChange={(event) => setAmountTyped(event.target.value)}
              inputMode="decimal"
              autoComplete="off"
              placeholder="0"
              aria-invalid={amountTyped !== "" && (amount === null || tooMuch)}
            />
            <TokenPick value={give} onPick={pickGive} label="What to sell" />
          </div>
        </label>
        <label className="field">
          <span className="choice-label">For, in all</span>
          <div className="offer-entry">
            <input
              className="input"
              value={priceTyped}
              onChange={(event) => setPriceTyped(event.target.value)}
              inputMode="decimal"
              autoComplete="off"
              placeholder="0"
              aria-invalid={priceTyped !== "" && price === null}
            />
            <TokenPick value={want} onPick={pickWant} label="What to be paid in" />
          </div>
        </label>
        <p className={`swap-answer${tooMuch || noFee ? " warn" : ""}`}>
          {noFee
            ? `Your wallet needs ${formatAmount(FEE, SUI)} SUI for the network fee.`
            : tooMuch
              ? `You do not have that much ${give.symbol} to sell.`
              : amount !== null && price !== null
                ? `Whoever takes it pays you ${formatAmount(price, want, 6)} ${want.symbol} and gets ${formatAmount(amount, give, 6)} ${give.symbol}.`
                : "Say how much you are selling, and what you want for all of it."}
        </p>
        <Button
          block
          onClick={putUp}
          busy={busy === "offer-make"}
          disabled={busy !== null || amount === null || price === null || tooMuch || noFee}
        >
          {wallet.kind === "passkey" ? "Sign with my passkey and put it up" : "Put it up for sale"}
        </Button>
        <p className="fine">
          What you sell leaves your wallet and waits in the offer. You can take it down again whenever you like,
          and nobody else can touch it except by paying your price. These are test tokens, with no money value.
        </p>
      </section>
    </>
  );
}
