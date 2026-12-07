/**
 * Two real Sui protocols on the test network, called straight from the game: the DeepBook
 * order book and a Cetus liquidity pool.
 *
 * Nothing here touches the game's contract or its sponsor. A swap is an ordinary transaction
 * that the player's own wallet signs and pays for, the same one the protocol's own site
 * would build. The tokens are test tokens with no money value.
 *
 * The IDs and call shapes below were checked against the live test network on 2026-11-20.
 * Test deployments move: if a swap stops quoting, check these first.
 */
import { Transaction, type TransactionObjectArgument } from "@mysten/sui/transactions";
import { normalizeStructTag } from "@mysten/sui/utils";
import { client } from "./client";
import type { MoveResult } from "./session";

export type Token = {
  symbol: string;
  /** What it is, for someone who has not met it. */
  about: string;
  type: string;
  decimals: number;
};

export const SUI: Token = { symbol: "SUI", about: "The network's own coin", type: "0x2::sui::SUI", decimals: 9 };
export const DEEP: Token = {
  symbol: "DEEP",
  about: "DeepBook's token",
  type: "0x36dbef866a1d62bf7328989a10fb2f07d769f4ee587c0de4a0a256e57e0a58a8::deep::DEEP",
  decimals: 6,
};
export const USDC: Token = {
  symbol: "USDC",
  about: "Test dollars from Cetus",
  type: "0x26b3bc67befc214058ca78ea9a2690298d731a2d4309485ec3d40198063c4abc::usdc::USDC",
  decimals: 6,
};
/** The tokens a player can end up holding through the phone's apps. */
export const TOKENS: readonly Token[] = [SUI, DEEP, USDC];

// ---------- amounts ----------

/** "1,234.5" from a whole number of a token's smallest units. Drops trailing zeros. */
export function formatAmount(units: bigint, token: Token, places = 4): string {
  const one = 10n ** BigInt(token.decimals);
  const whole = (units / one).toLocaleString("en-US");
  const fraction = (units % one).toString().padStart(token.decimals, "0").slice(0, places).replace(/0+$/, "");
  return fraction ? `${whole}.${fraction}` : whole;
}

/** Smallest units from what someone typed, such as "0.05". Null if it is not a plain positive amount. */
export function parseAmount(text: string, token: Token): bigint | null {
  const match = new RegExp(`^(\\d*)(?:\\.(\\d{0,${token.decimals}}))?$`).exec(text.trim());
  if (!match || (match[1] === "" && !match[2])) return null;
  const units =
    BigInt(match[1] || "0") * 10n ** BigInt(token.decimals) +
    BigInt((match[2] ?? "").padEnd(token.decimals, "0") || "0");
  return units > 0n ? units : null;
}

/** A wallet's holding of one token, in its smallest units. */
export async function fetchTokenBalance(owner: string, token: Token): Promise<bigint> {
  const { balance } = await client.getBalance({ owner, coinType: token.type });
  return BigInt(balance.balance);
}

// ---------- DeepBook ----------

const DEEPBOOK = "0x4b1c2a827983d8fa73f6dc366cfab23636ae52e81e499d8724b71408fe6a00a4";
const DEEP_SUI_POOL = "0x48c95963e9eac37a316b7ae04a0deb761bcdcc2b67912374d6036e7f0e9bae9f";
const DEEPBOOK_INDEXER = "https://deepbook-indexer.testnet.mystenlabs.com";
/** The book deals in whole DEEP, and takes no order under ten of them. */
export const DEEP_LOT = 1_000_000n;
export const DEEP_SMALLEST_ORDER = 10_000_000n;

type Coin = TransactionObjectArgument;

/** A coin of nothing. DeepBook's swaps take a DEEP coin to pay fees from; this pool charges none. */
const nothing = (tx: Transaction, token: Token) =>
  tx.moveCall({ target: "0x2::coin::zero", typeArguments: [token.type] })[0];

/**
 * Spend SUI on DEEP at the best prices on the book. Returns the DEEP bought and the SUI that
 * was not needed, which happens because the book only sells whole DEEP.
 */
export function deepbookBuy(tx: Transaction, sui: Coin, leastDeep: bigint): { deep: Coin; change: Coin } {
  const [deep, change, fee] = tx.moveCall({
    target: `${DEEPBOOK}::pool::swap_exact_quote_for_base`,
    typeArguments: [DEEP.type, SUI.type],
    arguments: [tx.object(DEEP_SUI_POOL), sui, nothing(tx, DEEP), tx.pure.u64(leastDeep), tx.object.clock()],
  });
  // The fee coin comes back untouched. It is DEEP, so it joins the DEEP bought.
  tx.mergeCoins(deep, [fee]);
  return { deep, change };
}

/** Sell DEEP for SUI at the best prices on the book. Returns the SUI and any DEEP left unsold. */
export function deepbookSell(tx: Transaction, deep: Coin, leastSui: bigint): { sui: Coin; change: Coin } {
  const [change, sui, fee] = tx.moveCall({
    target: `${DEEPBOOK}::pool::swap_exact_base_for_quote`,
    typeArguments: [DEEP.type, SUI.type],
    arguments: [tx.object(DEEP_SUI_POOL), deep, nothing(tx, DEEP), tx.pure.u64(leastSui), tx.object.clock()],
  });
  tx.mergeCoins(change, [fee]);
  return { sui, change };
}

export type Book = {
  /** Offers to buy, best first: [price in SUI for one DEEP, how many DEEP]. */
  bids: [number, number][];
  /** Offers to sell, best first. */
  asks: [number, number][];
};

/** The DEEP / SUI order book as it stands, from DeepBook's public indexer. */
export async function fetchBook(depth = 6): Promise<Book> {
  const response = await fetch(`${DEEPBOOK_INDEXER}/orderbook/DEEP_SUI?level=2&depth=${depth * 2}`);
  if (!response.ok) throw new Error("DeepBook's order book could not be read");
  const body = (await response.json()) as { bids?: [string, string][]; asks?: [string, string][] };
  const side = (rows: [string, string][] | undefined) =>
    (rows ?? []).slice(0, depth).map(([price, size]): [number, number] => [Number(price), Number(size)]);
  return { bids: side(body.bids), asks: side(body.asks) };
}

// ---------- Cetus ----------

const CETUS = "0x4f920e1ef6318cfba77e20a0538a419a5a504c14230169438b99aba485db40a6";
const CETUS_CONFIG = "0x9774e359588ead122af1c7e7f64e14ade261cfeecdb5d0eb4a5b3b4c8ab8bd3e";
const CETUS_USDC_SUI_POOL = "0xb01b068bd0360bb3308b81eb42386707e460b7818816709b7f51e1635d542d40";
const CETUS_USDC_SUPPLY = "0xdf6cb5a605e6f91120ac2fe925b897ca44a393b53ad33d52634263774adc9db3";
/** The furthest the pool's price may be pushed, each way. These are the limits Cetus itself uses. */
const LOWEST_PRICE = 4295048016n;
const HIGHEST_PRICE = 79226673515401279992447579055n;

/**
 * Swap one side of the USDC / SUI pool for the other. Cetus sends what comes out, and any
 * change, straight to the sender, and refuses the swap if less than `least` would come out.
 */
function cetusSwap(tx: Transaction, usdc: Coin, sui: Coin, sellingUsdc: boolean, amount: bigint, least: bigint) {
  tx.moveCall({
    target: `${CETUS}::pool_script_v2::${sellingUsdc ? "swap_a2b" : "swap_b2a"}`,
    typeArguments: [USDC.type, SUI.type],
    arguments: [
      tx.object(CETUS_CONFIG),
      tx.object(CETUS_USDC_SUI_POOL),
      usdc,
      sui,
      tx.pure.bool(true),
      tx.pure.u64(amount),
      tx.pure.u64(least),
      tx.pure.u128(sellingUsdc ? LOWEST_PRICE : HIGHEST_PRICE),
      tx.object.clock(),
    ],
  });
}

/** Cetus hands out its test USDC to anyone who asks, a hundred at a time. */
export function cetusFaucetTx(): Transaction {
  const tx = new Transaction();
  tx.moveCall({
    target: `${USDC.type.split("::")[0]}::usdc::faucet`,
    arguments: [tx.object(CETUS_USDC_SUPPLY)],
  });
  return tx;
}

// ---------- swaps, as the phone offers them ----------

export type Swap = {
  id: string;
  /** Where it happens, for messages. */
  venue: "DeepBook" | "Cetus";
  pay: Token;
  get: Token;
  /** SUI the wallet must have left over for the network fee and deposit. */
  reserve: bigint;
  /** How far the price may move against the player before the swap is refused, in hundredths. */
  slippage: bigint;
  /** What comes out is rounded down to a multiple of this before it is used as the floor. */
  lot: bigint;
  /** The whole transaction: `amount` of `pay` in, and no less than `least` of `get` out. */
  build: (sender: string, amount: bigint, least: bigint) => Transaction;
};

/**
 * DeepBook holds a deposit of about 0.07 SUI while an order goes through, and gives nearly
 * all of it back in the same transaction. The wallet still has to have it.
 */
const DEEPBOOK_RESERVE = 100_000_000n;
const CETUS_RESERVE = 20_000_000n;

export const DEEPBOOK_BUY: Swap = {
  id: "deepbook-buy",
  venue: "DeepBook",
  pay: SUI,
  get: DEEP,
  reserve: DEEPBOOK_RESERVE,
  slippage: 3n,
  lot: DEEP_LOT,
  build(sender, amount, least) {
    const tx = new Transaction();
    const { deep, change } = deepbookBuy(tx, tx.coin({ balance: amount }), least);
    tx.transferObjects([deep, change], sender);
    return tx;
  },
};

export const DEEPBOOK_SELL: Swap = {
  id: "deepbook-sell",
  venue: "DeepBook",
  pay: DEEP,
  get: SUI,
  reserve: DEEPBOOK_RESERVE,
  slippage: 3n,
  lot: 1n,
  build(sender, amount, least) {
    const tx = new Transaction();
    const { sui, change } = deepbookSell(tx, tx.coin({ type: DEEP.type, balance: amount }), least);
    tx.transferObjects([sui, change], sender);
    return tx;
  },
};

export const CETUS_BUY: Swap = {
  id: "cetus-buy",
  venue: "Cetus",
  pay: SUI,
  get: USDC,
  reserve: CETUS_RESERVE,
  slippage: 2n,
  lot: 1n,
  build(_sender, amount, least) {
    const tx = new Transaction();
    cetusSwap(tx, nothing(tx, USDC), tx.coin({ balance: amount }), false, amount, least);
    return tx;
  },
};

export const CETUS_SELL: Swap = {
  id: "cetus-sell",
  venue: "Cetus",
  pay: USDC,
  get: SUI,
  reserve: CETUS_RESERVE,
  slippage: 2n,
  lot: 1n,
  build(_sender, amount, least) {
    const tx = new Transaction();
    cetusSwap(tx, tx.coin({ type: USDC.type, balance: amount }), nothing(tx, SUI), true, amount, least);
    return tx;
  },
};

/** How much of a token a wallet gained in a transaction (negative if it went down). */
function gained(changes: { coinType: string; address: string; amount: string }[], owner: string, token: Token): bigint {
  const wanted = normalizeStructTag(token.type);
  return changes
    .filter((change) => change.address === owner && normalizeStructTag(change.coinType) === wanted)
    .reduce((total, change) => total + BigInt(change.amount), 0n);
}

export type Quote = {
  /** What the swap would pay out. Zero means nothing would be swapped. */
  out: bigint;
  /** What the swap would take. */
  spent: bigint;
  /** The network fee on top, in SUI's smallest units. It is not part of the swap. */
  fee: bigint;
};

/**
 * What a swap would do right now, found by running it on the network without signing or
 * sending it. This is the same answer the real swap will get, give or take whatever changes
 * in the seconds between.
 */
export async function quoteSwap(swap: Swap, sender: string, amount: bigint): Promise<Quote> {
  const tx = swap.build(sender, amount, 0n);
  tx.setSender(sender);
  const result = await client.simulateTransaction({
    transaction: tx,
    include: { balanceChanges: true, effects: true },
  });
  const outcome = result.Transaction ?? result.FailedTransaction;
  if (!outcome?.status.success) throw new Error(`${swap.venue} would refuse this swap right now`);
  // The wallet's SUI moves by the swap and by the fee together. Taking the fee back out
  // leaves what the swap itself does, which is what the floor has to be measured against.
  const gas = outcome.effects.gasUsed;
  const fee = BigInt(gas.computationCost) + BigInt(gas.storageCost) - BigInt(gas.storageRebate);
  const feeIn = (token: Token) => (token.type === SUI.type ? fee : 0n);
  return {
    out: gained(outcome.balanceChanges, sender, swap.get) + feeIn(swap.get),
    spent: -gained(outcome.balanceChanges, sender, swap.pay) - feeIn(swap.pay),
    fee,
  };
}

/** The least to accept from a swap, given what it was quoted. */
export function leastOut(swap: Swap, quoted: bigint): bigint {
  const floor = (quoted * (100n - swap.slippage)) / 100n;
  return floor - (floor % swap.lot);
}

/** What a finished swap actually paid out to the wallet. */
export const received = (result: MoveResult, owner: string, token: Token) => gained(result.balances, owner, token);
