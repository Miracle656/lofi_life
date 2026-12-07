/**
 * The phone's two exchange apps, DeepBook and Cetus, and the list of tokens in the wallet.
 *
 * These are the real protocols on Sui's test network, not a game inside the game: the swaps
 * are ordinary transactions that the player's own wallet signs and pays for. The tokens are
 * test tokens with no money value, which is what makes this a safe place to learn what an
 * order book and a liquidity pool do.
 */
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import {
  CETUS_BUY,
  CETUS_SELL,
  DEEP,
  DEEPBOOK_BUY,
  DEEPBOOK_SELL,
  DEEP_SMALLEST_ORDER,
  SUI,
  TOKENS,
  USDC,
  cetusFaucetTx,
  fetchBook,
  formatAmount,
  leastOut,
  parseAmount,
  quoteSwap,
  received,
  type Book,
  type Swap,
  type Token,
} from "../chain/defi";
import type { Resident } from "../chain/types";
import type { Wallet } from "../chain/wallet";
import { useTokenBalance, type RunMove } from "../hooks";
import { Button, toast } from "./kit";
import { YetiMarket } from "./market";

type AppProps = { wallet: Wallet; run: RunMove; busy: string | null };

/** A value that only changes once it has stopped changing for a moment, so typing does not flood the network. */
function useSettled<T>(value: T, ms: number): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return settled;
}

const faucetUrl = (address: string) => `https://faucet.sui.io/?address=${address}`;

/** One row of the wallet's tokens. */
function TokenRow({ owner, token }: { owner: string; token: Token }) {
  const balance = useTokenBalance(owner, token);
  return (
    <div className="token-row">
      <strong>{token.symbol}</strong>
      <span>{token.about}</span>
      <em>{balance.data === undefined ? "…" : formatAmount(balance.data, token)}</em>
    </div>
  );
}

/** Everything the wallet holds that the phone's apps deal in. */
export function TokenList({ owner }: { owner: string }) {
  return (
    <section className="card">
      <h2>Your tokens</h2>
      {TOKENS.map((token) => (
        <TokenRow key={token.type} owner={owner} token={token} />
      ))}
      <p className="fine">All of these are on Sui's test network. They are real tokens there, with no money value.</p>
    </section>
  );
}

/**
 * The form for one swap: how much to pay, what that would get right now, and the button that
 * signs it. The price shown is found by running the swap on the network without sending it.
 */
function SwapForm({
  swap,
  wallet,
  run,
  busy,
  quick,
  tooSmall,
}: AppProps & {
  swap: Swap;
  /** Amounts offered as one-click choices, as they would be typed. */
  quick: string[];
  /** What to say when the swap would go through but swap nothing. */
  tooSmall: string;
}) {
  const [typed, setTyped] = useState("");
  const amount = parseAmount(typed, swap.pay);
  const asked = amount?.toString() ?? "";
  const settled = useSettled(asked, 450);
  const holding = useTokenBalance(wallet.address, swap.pay);
  const sui = useTokenBalance(wallet.address, SUI);
  const paysInSui = swap.pay.type === SUI.type;
  // The most that can go in: all of a token, or the wallet's SUI less what the fee needs.
  const most =
    holding.data === undefined
      ? undefined
      : paysInSui
        ? holding.data > swap.reserve
          ? holding.data - swap.reserve
          : 0n
        : holding.data;
  const tooMuch = amount !== null && most !== undefined && amount > most;
  const noFee = !paysInSui && sui.data !== undefined && sui.data < swap.reserve;
  const priced = asked !== "" && asked === settled && !tooMuch && !noFee;
  const quote = useQuery({
    queryKey: ["quote", swap.id, wallet.address, settled],
    queryFn: () => quoteSwap(swap, wallet.address, BigInt(settled)),
    enabled: priced,
    staleTime: 8_000,
    refetchInterval: 12_000,
    retry: false,
  });
  const out = priced ? quote.data?.out : undefined;
  const label = `swap-${swap.id}`;
  const reserve = formatAmount(swap.reserve, SUI);

  async function swapNow() {
    if (amount === null || out === undefined || out === 0n) return;
    const result = await run(label, swap.build(wallet.address, amount, leastOut(swap, out)), wallet.signer, "wallet");
    if (!result) return;
    const paid = -received(result, wallet.address, swap.pay);
    const got = received(result, wallet.address, swap.get);
    // Paying in SUI always costs the fee, so there the test of a real swap is what came back.
    const filled = paysInSui ? got > 0n : paid > 0n;
    if (!filled) {
      toast("Nothing was swapped. Only the small network fee was spent.", "bad");
    } else if (paysInSui) {
      toast(`You got ${formatAmount(got, swap.get)} ${swap.get.symbol} on ${swap.venue}`, "good");
    } else {
      toast(`You sold ${formatAmount(paid, swap.pay)} ${swap.pay.symbol} for SUI on ${swap.venue}`, "good");
    }
    setTyped("");
  }

  let answer: { text: string; tone?: "warn" | "good" };
  if (asked === "") {
    answer = { text: `Type how much ${swap.pay.symbol} to swap.` };
  } else if (tooMuch) {
    answer = {
      tone: "warn",
      text: paysInSui
        ? `That is more than you can spend. ${reserve} SUI has to stay behind for the network fee.`
        : `You only have ${formatAmount(holding.data ?? 0n, swap.pay)} ${swap.pay.symbol}.`,
    };
  } else if (noFee) {
    answer = { tone: "warn", text: `Your wallet needs ${reserve} SUI for the network fee.` };
  } else if (!priced || quote.isPending) {
    answer = { text: "Checking the price…" };
  } else if (quote.isError || out === undefined) {
    answer = { tone: "warn", text: `${swap.venue} could not give a price just now. Try again in a moment.` };
  } else if (out === 0n) {
    answer = { tone: "warn", text: tooSmall };
  } else {
    answer = {
      tone: "good",
      text: `You would get about ${formatAmount(out, swap.get, 6)} ${swap.get.symbol}. The network fee is about ${formatAmount(quote.data?.fee ?? 0n, SUI, 4)} SUI.`,
    };
  }

  return (
    <section className="card swap">
      <label className="field">
        <span className="choice-label">
          You pay, in {swap.pay.symbol}
          <em>you have {holding.data === undefined ? "…" : formatAmount(holding.data, swap.pay)}</em>
        </span>
        <input
          className="input"
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
          inputMode="decimal"
          autoComplete="off"
          placeholder="0"
          aria-invalid={typed !== "" && (amount === null || tooMuch)}
        />
      </label>
      <div className="row">
        {quick.map((value) => (
          <button
            key={value}
            type="button"
            className={`pill${typed === value ? " active" : ""}`}
            onClick={() => setTyped(value)}
          >
            {value} {swap.pay.symbol}
          </button>
        ))}
        {!paysInSui && (holding.data ?? 0n) > 0n && (
          <button type="button" className="pill" onClick={() => setTyped(formatAmount(holding.data!, swap.pay, 6).replace(/,/g, ""))}>
            All
          </button>
        )}
      </div>
      <p className={`swap-answer${answer.tone ? ` ${answer.tone}` : ""}`}>{answer.text}</p>
      <Button
        block
        onClick={swapNow}
        busy={busy === label}
        disabled={busy !== null || out === undefined || out === 0n || quote.isFetching}
      >
        {wallet.kind === "passkey" ? "Sign with my passkey and swap" : "Swap"}
      </Button>
      <p className="fine">
        Your own wallet signs this and pays the network fee. It will go through only if you get at least{" "}
        {100 - Number(swap.slippage)}% of the amount shown.
      </p>
    </section>
  );
}

/** Buy or sell: the two directions of one market. */
function Sides({ side, onSide, token }: { side: "buy" | "sell"; onSide: (side: "buy" | "sell") => void; token: Token }) {
  return (
    <div className="segmented wide" role="tablist" aria-label="Buy or sell">
      {(["buy", "sell"] as const).map((option) => (
        <button
          key={option}
          type="button"
          role="tab"
          aria-selected={side === option}
          className={side === option ? "active" : ""}
          onClick={() => onSide(option)}
        >
          {option === "buy" ? `Buy ${token.symbol}` : `Sell ${token.symbol}`}
        </button>
      ))}
    </div>
  );
}

/** The order book: who is selling above, who is buying below, and the gap between them. */
function BookView({ book }: { book: Book }) {
  const most = Math.max(1, ...book.asks.map(([, size]) => size), ...book.bids.map(([, size]) => size));
  const row = (kind: "ask" | "bid") => ([price, size]: [number, number]) => (
    <div key={`${kind}${price}`} className={`book-row book-${kind}`}>
      <span className="book-bar" style={{ width: `${(size / most) * 100}%` }} />
      <strong>{price.toFixed(5)}</strong>
      <em>{size.toLocaleString("en-US")} DEEP</em>
    </div>
  );
  const ask = book.asks[0]?.[0];
  const bid = book.bids[0]?.[0];
  return (
    <div className="book">
      <p className="book-head">
        <span>Price in SUI</span>
        <span>On offer</span>
      </p>
      {/* the cheapest seller sits just above the gap */}
      {[...book.asks].reverse().map(row("ask"))}
      <p className="book-gap">
        {ask !== undefined && bid !== undefined
          ? `Sellers want ${ask.toFixed(5)}, buyers offer ${bid.toFixed(5)}`
          : "One side of the book is empty"}
      </p>
      {book.bids.map(row("bid"))}
    </div>
  );
}

/**
 * The trading app. It has two floors: the market between the yetis of this game, and the
 * DeepBook order book, where the other side of a trade is whoever on Sui has the best price.
 */
export function TradeApp({ wallet, run, busy, neighbours }: AppProps & { neighbours: Resident[] }) {
  const [floor, setFloor] = useState<"yetis" | "book">("yetis");
  return (
    <>
      <div className="segmented wide trade-floors" role="tablist" aria-label="Where to trade">
        <button type="button" role="tab" aria-selected={floor === "yetis"} className={floor === "yetis" ? "active" : ""} onClick={() => setFloor("yetis")}>
          Between yetis
        </button>
        <button type="button" role="tab" aria-selected={floor === "book"} className={floor === "book" ? "active" : ""} onClick={() => setFloor("book")}>
          DeepBook
        </button>
      </div>
      {floor === "yetis" ? (
        <YetiMarket wallet={wallet} neighbours={neighbours} run={run} busy={busy} />
      ) : (
        <DeepBookApp wallet={wallet} run={run} busy={busy} />
      )}
    </>
  );
}

/** DeepBook: Sui's own order book, where every offer to buy or sell is on chain. */
function DeepBookApp({ wallet, run, busy }: AppProps) {
  const [side, setSide] = useState<"buy" | "sell">("buy");
  const book = useQuery({ queryKey: ["deepbook", "DEEP_SUI"], queryFn: () => fetchBook(), refetchInterval: 10_000 });
  const ask = book.data?.asks[0]?.[0];
  const smallest = Number(DEEP_SMALLEST_ORDER) / 10 ** DEEP.decimals;
  const smallestInSui = ask === undefined ? null : (ask * smallest * 1.02).toFixed(2);
  return (
    <>
      <section className="card">
        <h2>DEEP / SUI</h2>
        <p className="fine">
          The live order book on DeepBook, the exchange built into Sui. Every line is someone's real offer on the
          test network.
        </p>
        {book.isPending && <p className="fine">Reading the book…</p>}
        {book.isError && <p className="fine warn">The order book could not be read just now.</p>}
        {book.data && <BookView book={book.data} />}
      </section>
      <Sides side={side} onSide={setSide} token={DEEP} />
      <SwapForm
        key={side}
        swap={side === "buy" ? DEEPBOOK_BUY : DEEPBOOK_SELL}
        wallet={wallet}
        run={run}
        busy={busy}
        quick={side === "buy" ? ["0.3", "0.5", "1"] : ["10", "20"]}
        tooSmall={`Too small for this book. It takes no order under ${smallest} DEEP${
          smallestInSui ? `, which is about ${smallestInSui} SUI just now` : ""
        }.`}
      />
      <section className="card">
        <h2>Good to know</h2>
        <p className="fine">
          The smallest order here is {smallest} DEEP{smallestInSui ? `, about ${smallestInSui} SUI` : ""}. The network
          also holds about 0.07 SUI while an order goes through and gives nearly all of it straight back, so keep
          a little spare. Test SUI is free from the{" "}
          <a href={faucetUrl(wallet.address)} target="_blank" rel="noreferrer">
            Sui faucet
          </a>
          .
        </p>
        <p className="fine">
          Buying and selling straight back costs the gap between the two prices. That gap is wide on the test
          network, where few people trade.
        </p>
      </section>
    </>
  );
}

/** Cetus: a liquidity pool, where the price comes from what the pool holds. */
export function CetusApp({ wallet, run, busy }: AppProps) {
  const [side, setSide] = useState<"buy" | "sell">("buy");
  return (
    <>
      <section className="card">
        <h2>USDC / SUI pool</h2>
        <p className="fine">
          A liquidity pool on Cetus. There is no list of offers here: the pool holds both tokens, and the price
          moves as people swap one for the other. You see what you would get before you sign.
        </p>
      </section>
      <Sides side={side} onSide={setSide} token={USDC} />
      <SwapForm
        key={side}
        swap={side === "buy" ? CETUS_BUY : CETUS_SELL}
        wallet={wallet}
        run={run}
        busy={busy}
        quick={side === "buy" ? ["0.01", "0.05", "0.1"] : ["0.1", "1", "10"]}
        tooSmall="That is too little for the pool to swap. Try a larger amount."
      />
      <section className="card">
        <h2>Test USDC</h2>
        <p className="fine">
          This USDC is Cetus's own test token, not real dollars. Cetus hands it out to anyone who asks, 100 at a
          time, which also means the pool's price can be pushed about by anyone.
        </p>
        <Button
          block
          variant="soft"
          onClick={async () => {
            const result = await run("usdc-faucet", cetusFaucetTx(), wallet.signer, "wallet");
            if (result) toast("100 test USDC arrived in your wallet", "good");
          }}
          busy={busy === "usdc-faucet"}
          disabled={busy !== null}
        >
          Get 100 test USDC
        </Button>
      </section>
    </>
  );
}
