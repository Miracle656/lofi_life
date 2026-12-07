/**
 * Checks the phone's DeepBook and Cetus swaps against the live test network, without
 * spending anything.
 *
 *   pnpm defi-check 0xADDRESS
 *
 * Every swap is run on the network as a simulation, with the given address as the sender.
 * Nothing is signed and nothing is sent, so any address that holds a little test SUI will
 * do, and no key is needed. Test deployments move and their pools can run dry: run this
 * before a demo to see that the swaps still quote.
 */
import { Transaction } from "@mysten/sui/transactions";
import { client } from "../src/chain/client";
import {
  CETUS_BUY,
  DEEP,
  DEEPBOOK_BUY,
  DEEP_SMALLEST_ORDER,
  SUI,
  USDC,
  cetusFaucetTx,
  deepbookBuy,
  deepbookSell,
  fetchBook,
  fetchTokenBalance,
  formatAmount,
  leastOut,
  quoteSwap,
} from "../src/chain/defi";

const sender = process.argv[2];
if (!/^0x[0-9a-f]{64}$/.test(sender ?? "")) {
  console.error("usage: pnpm defi-check 0xADDRESS   (an address holding about half a test SUI)");
  process.exit(1);
}

function check(condition: boolean, message: string) {
  if (!condition) throw new Error(`CHECK FAILED: ${message}`);
  console.log(`  ok  ${message}`);
}

const held = await fetchTokenBalance(sender, SUI);
console.log(`sender holds ${formatAmount(held, SUI)} SUI; nothing will be signed or sent`);

console.log("DeepBook: the DEEP / SUI order book");
const book = await fetchBook();
check(book.asks.length > 0 && book.bids.length > 0, `the book has offers on both sides (${book.asks.length} asks, ${book.bids.length} bids)`);
const [ask] = book.asks[0];
const [bid] = book.bids[0];
check(ask > bid && bid > 0, `best ask ${ask} is above best bid ${bid} SUI for one DEEP`);

// Enough SUI to buy a little more than the smallest order the book takes.
const spend = BigInt(Math.ceil(ask * (Number(DEEP_SMALLEST_ORDER) / 1e6) * 1.15 * 1e9));
const buy = await quoteSwap(DEEPBOOK_BUY, sender, spend);
check(buy.out >= DEEP_SMALLEST_ORDER, `${formatAmount(spend, SUI)} SUI would buy ${formatAmount(buy.out, DEEP)} DEEP`);
check(leastOut(DEEPBOOK_BUY, buy.out) % 1_000_000n === 0n, "the floor given to DeepBook is a whole number of DEEP");

const tooLittle = await quoteSwap(DEEPBOOK_BUY, sender, spend / 4n);
check(tooLittle.out === 0n, "an order under the book's smallest buys nothing, and says so, instead of failing");

// The player never sells in the same transaction as buying, but doing so here proves the
// selling call against the live pool without the sender having to own any DEEP.
const round = new Transaction();
round.setSender(sender);
const bought = deepbookBuy(round, round.coin({ balance: spend }), 0n);
const sold = deepbookSell(round, bought.deep, 0n);
round.transferObjects([bought.change, sold.sui, sold.change], sender);
const trip = await client.simulateTransaction({ transaction: round, include: { balanceChanges: true } });
const tripOutcome = trip.Transaction ?? trip.FailedTransaction;
check(tripOutcome?.status.success === true, "buying DEEP and selling it straight back goes through");
const cost = -(tripOutcome?.balanceChanges ?? [])
  .filter((change) => change.address === sender && change.coinType.endsWith("::sui::SUI"))
  .reduce((total, change) => total + BigInt(change.amount), 0n);
check(cost > 0n && cost < spend / 4n, `the round trip costs ${formatAmount(cost, SUI)} SUI in spread and fees`);

console.log("Cetus: the USDC / SUI pool");
const small = 10_000_000n;
const usdc = await quoteSwap(CETUS_BUY, sender, small);
check(usdc.out > 0n, `${formatAmount(small, SUI)} SUI would buy ${formatAmount(usdc.out, USDC, 6)} test USDC`);
const price = (Number(usdc.out) / 1e6 / (Number(small) / 1e9)).toFixed(3);
console.log(`  one SUI is about ${price} test USDC in this pool`);

const faucet = cetusFaucetTx();
faucet.setSender(sender);
const minted = await client.simulateTransaction({ transaction: faucet, include: { balanceChanges: true } });
const mintOutcome = minted.Transaction ?? minted.FailedTransaction;
const gotUsdc = (mintOutcome?.balanceChanges ?? []).find(
  (change) => change.address === sender && change.coinType.endsWith("::usdc::USDC"),
);
check(mintOutcome?.status.success === true && BigInt(gotUsdc?.amount ?? "0") > 0n, `the test USDC faucet would hand out ${formatAmount(BigInt(gotUsdc?.amount ?? "0"), USDC)} USDC`);

console.log("\nALL CHECKS PASSED (by simulation: no swap was executed)");
