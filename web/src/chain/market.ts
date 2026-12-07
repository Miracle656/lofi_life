/**
 * The market between players (see market.move): one puts tokens up for sale at a price, and
 * another takes the offer by paying it. The tokens sit in the offer, on chain, until then.
 *
 * Like the exchange apps, this moves the players' own coins, so their own wallets sign and
 * pay for it and the game's sponsor has no part in it.
 */
import { Transaction } from "@mysten/sui/transactions";
import { normalizeStructTag } from "@mysten/sui/utils";
import { JOURNAL_PACKAGE_ID, PACKAGE_ID } from "../config";
import { client, historyClient } from "./client";
import { TOKENS, type Token } from "./defi";

export type Offer = {
  id: string;
  seller: string;
  /** What is for sale, and how much of it. */
  give: Token;
  amount: bigint;
  /** What it is priced in, and the price for all of it. */
  want: Token;
  price: bigint;
};

const market = (fn: string) => `${PACKAGE_ID}::market::${fn}`;

/** Put `amount` of one token up for sale, for `price` of another. */
export function makeOfferTx(give: Token, amount: bigint, want: Token, price: bigint): Transaction {
  const tx = new Transaction();
  tx.moveCall({
    target: market("make"),
    typeArguments: [give.type, want.type],
    arguments: [tx.coin({ type: give.type, balance: amount }), tx.pure.u64(price)],
  });
  return tx;
}

/** Take an offer: pay its price, exactly, and receive what was for sale. */
export function takeOfferTx(offer: Offer, buyer: string): Transaction {
  const tx = new Transaction();
  const goods = tx.moveCall({
    target: market("take"),
    typeArguments: [offer.give.type, offer.want.type],
    arguments: [tx.object(offer.id), tx.coin({ type: offer.want.type, balance: offer.price })],
  });
  tx.transferObjects([goods], buyer);
  return tx;
}

/** Take down an offer of one's own, and get back what was in it. */
export function withdrawOfferTx(offer: Offer, seller: string): Transaction {
  const tx = new Transaction();
  const goods = tx.moveCall({
    target: market("withdraw"),
    typeArguments: [offer.give.type, offer.want.type],
    arguments: [tx.object(offer.id)],
  });
  tx.transferObjects([goods], seller);
  return tx;
}

/** A token this game deals in, from its type as the contract writes it (without the 0x). */
function tokenNamed(name: unknown): Token | undefined {
  if (typeof name !== "string") return undefined;
  const wanted = normalizeStructTag(name.startsWith("0x") ? name : `0x${name}`);
  return TOKENS.find((token) => normalizeStructTag(token.type) === wanted);
}

/** How many offers to read back at most. Beyond this the market would want an indexer. */
const MOST_OFFERS = 400;
const PAGE = 50;

/**
 * Every offer still standing, oldest first. Offers are found from the events made when they
 * were put up, and one that has since been taken or withdrawn no longer exists on chain, so
 * a look at which of them are still there is what sorts the open from the closed.
 */
export async function fetchOffers(): Promise<Offer[]> {
  const made: Offer[] = [];
  let after: string | null = null;
  for (let read = 0; read < MOST_OFFERS; read += PAGE) {
    const page = await historyClient.listEvents({
      filter: { eventType: `${JOURNAL_PACKAGE_ID}::market::OfferMade` },
      order: "ascending",
      limit: PAGE,
      after,
    });
    for (const event of page.events) {
      const json = (event.json ?? {}) as Record<string, unknown>;
      const give = tokenNamed(json.give);
      const want = tokenNamed(json.want);
      // An offer in a token this game does not know is somebody else's business.
      if (!give || !want || typeof json.offer !== "string" || typeof json.seller !== "string") continue;
      made.push({
        id: json.offer,
        seller: json.seller,
        give,
        want,
        amount: BigInt(String(json.amount ?? 0)),
        price: BigInt(String(json.price ?? 0)),
      });
    }
    if (!page.hasNextPage || !page.endCursor) break;
    after = page.endCursor;
  }

  const open: Offer[] = [];
  for (let from = 0; from < made.length; from += PAGE) {
    const batch = made.slice(from, from + PAGE);
    const { objects } = await client.getObjects({ objectIds: batch.map((offer) => offer.id) });
    batch.forEach((offer, index) => {
      if (!(objects[index] instanceof Error)) open.push(offer);
    });
  }
  return open;
}
