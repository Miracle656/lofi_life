/**
 * What each kind of move really cost in gas, read back from the most recent transaction of
 * each kind on testnet. Read-only: it sends nothing and needs no key.
 *
 *   pnpm costs
 *
 * The sponsor pays for the game's own moves, so this is what one of each takes out of it.
 * Trades are paid for by the players' own wallets.
 */
import { historyClient } from "../src/chain/client";
import {
  ARENA_PACKAGE_ID,
  GEAR_PACKAGE_ID,
  HOMESTEAD_PACKAGE_ID,
  JOURNAL_PACKAGE_ID,
  ORIGINAL_PACKAGE_ID,
} from "../src/config";

/** An event that marks each kind of move, and who pays for the move. */
const KINDS: { what: string; event: string; paidBy: "the sponsor" | "the player" }[] = [
  { what: "Turn up at a place", event: `${JOURNAL_PACKAGE_ID}::journal::Arrived`, paidBy: "the sponsor" },
  { what: "Call at a den", event: `${JOURNAL_PACKAGE_ID}::journal::Visited`, paidBy: "the sponsor" },
  { what: "Stop a yeti for a chat", event: `${JOURNAL_PACKAGE_ID}::journal::Greeted`, paidBy: "the sponsor" },
  { what: "Start a race", event: `${JOURNAL_PACKAGE_ID}::journal::RaceStarted`, paidBy: "the sponsor" },
  { what: "Finish a race", event: `${JOURNAL_PACKAGE_ID}::journal::RaceFinished`, paidBy: "the sponsor" },
  { what: "Open a race room", event: `${ARENA_PACKAGE_ID}::rooms::RoomOpened`, paidBy: "the sponsor" },
  { what: "Join a race room", event: `${ARENA_PACKAGE_ID}::rooms::RoomJoined`, paidBy: "the sponsor" },
  { what: "Start a room's race", event: `${ARENA_PACKAGE_ID}::rooms::RoomStarted`, paidBy: "the sponsor" },
  { what: "Finish in a room", event: `${ARENA_PACKAGE_ID}::rooms::RoomFinished`, paidBy: "the sponsor" },
  { what: "Start a bout", event: `${ARENA_PACKAGE_ID}::kombat::BoutStarted`, paidBy: "the sponsor" },
  { what: "Finish a bout", event: `${ARENA_PACKAGE_ID}::kombat::BoutFinished`, paidBy: "the sponsor" },
  { what: "Buy a scarf, jacket or board", event: `${GEAR_PACKAGE_ID}::gear::GearBought`, paidBy: "the sponsor" },
  { what: "Put on, take off (or buy)", event: `${GEAR_PACKAGE_ID}::gear::GearWorn`, paidBy: "the sponsor" },
  { what: "Move a thing to or from a yeti", event: `${GEAR_PACKAGE_ID}::gear::GearMoved`, paidBy: "the sponsor" },
  { what: "Work a shift", event: `${ORIGINAL_PACKAGE_ID}::game::ShiftWorked`, paidBy: "the sponsor" },
  { what: "Furnish a den", event: `${HOMESTEAD_PACKAGE_ID}::game::DenFurnished`, paidBy: "the sponsor" },
  { what: "Put up an offer", event: `${JOURNAL_PACKAGE_ID}::market::OfferMade`, paidBy: "the player" },
  { what: "Take an offer", event: `${JOURNAL_PACKAGE_ID}::market::OfferTaken`, paidBy: "the player" },
  { what: "Take an offer down", event: `${JOURNAL_PACKAGE_ID}::market::OfferWithdrawn`, paidBy: "the player" },
];

const sui = (mist: bigint) => (Number(mist) / 1e9).toFixed(6);

for (const kind of KINDS) {
  const { events } = await historyClient.listEvents({
    filter: { eventType: kind.event },
    order: "descending",
    limit: 3,
  });
  if (events.length === 0) {
    console.log(`${kind.what.padEnd(31)} none on chain yet`);
    continue;
  }
  const costs: bigint[] = [];
  for (const event of events) {
    // Read from the history service too: a full node drops transactions older than its window.
    const result = await historyClient.getTransaction({ digest: event.transactionDigest, include: { effects: true } });
    const gas = (result.Transaction ?? result.FailedTransaction)?.effects?.gasUsed;
    if (!gas) continue;
    costs.push(BigInt(gas.computationCost) + BigInt(gas.storageCost) - BigInt(gas.storageRebate));
  }
  const dearest = costs.reduce((most, cost) => (cost > most ? cost : most), 0n);
  const cheapest = costs.reduce((least, cost) => (cost < least ? cost : least), dearest);
  const range = cheapest === dearest ? sui(dearest) : `${sui(cheapest)} to ${sui(dearest)}`;
  console.log(`${kind.what.padEnd(31)} ${range} SUI, paid by ${kind.paidBy}`);
}
