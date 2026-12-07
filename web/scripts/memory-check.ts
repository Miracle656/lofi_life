/**
 * Check what the game would remember of real transactions, without writing anything.
 *
 *   pnpm memory-check DIGEST [DIGEST ...]
 *
 * For each transaction it prints the memories that would be written, and whose they are. It
 * reads from testnet and from nothing else: Walrus Memory is not touched, so it costs nothing
 * and can be run as often as you like.
 */
import { memoriesOf } from "../server/memory";
import { fetchYetisById } from "../src/chain/queries";
import { yetiName } from "../src/game/tables";

const digests = process.argv.slice(2);
if (digests.length === 0) {
  console.error("Usage: pnpm memory-check DIGEST [DIGEST ...]");
  process.exit(1);
}

let empty = 0;
for (const digest of digests) {
  const entries = await memoriesOf(digest);
  console.log(`\n${digest}`);
  if (entries.length === 0) {
    empty++;
    console.log("  nothing worth remembering");
    continue;
  }
  const who = new Map((await fetchYetisById([...new Set(entries.map((entry) => entry.yeti))])).map((yeti) => [yeti.id, yeti]));
  for (const entry of entries) {
    const yeti = who.get(entry.yeti);
    console.log(`  ${(yeti ? yetiName(yeti.nameAdj, yeti.nameNoun) : entry.yeti.slice(0, 10)).padEnd(16)} ${entry.text}`);
  }
}
console.log(`\n${digests.length - empty} of ${digests.length} transactions gave memories`);
