/** Network and deployed object IDs. Update these after upgrading the Move package. */
export const NETWORK = "testnet" as const;
export const GRPC_URL = "https://fullnode.testnet.sui.io:443";
export const GRAPHQL_URL = "https://graphql.testnet.sui.io/graphql";

/**
 * An upgrade publishes the game's code at a new address, so there is more than one ID.
 * Functions are called at the newest address. A type, though, is named for good by the
 * address of the version that first defined it, whatever is published afterwards.
 */

/** Where the game's functions are called: the newest version, which is version 6. */
export const PACKAGE_ID =
  "0xd311b3a048b34a32d45d001e2cafb22dc3ea1c9bb88aa4b1787639b003ef24be";
/**
 * The version before. A game tab left open across an upgrade still calls it until it is
 * reloaded, and those calls are still paid for.
 */
export const PREVIOUS_PACKAGE_ID =
  "0x1c1f4eb4b8090691b190953c664461ef1ea0c7f6783458c4dae2d6cd50e99f6a";
/**
 * Version 6, which added quests: the day streak, the daily quests and the missions. A yeti's
 * quest `Log` and its events are named by this.
 */
export const QUESTS_PACKAGE_ID =
  "0xd311b3a048b34a32d45d001e2cafb22dc3ea1c9bb88aa4b1787639b003ef24be";
/** Version 1. `Yeti`, `Town`, `Gift` and the events of everyday moves are named by this. */
export const ORIGINAL_PACKAGE_ID =
  "0x878d539745cc96d9611f8ceee46adc95f13b800c62d36702679355b2f6f5d4d2";
/** Version 2, which added building on a den. `Homestead` and its events are named by this. */
export const HOMESTEAD_PACKAGE_ID =
  "0xdeb255ffdb7919c2aa22a81c429fff57047042679ed18ec3ec75840ce1f24ca9";
/**
 * Version 3, which added the journal (races, visits, greetings, whereabouts) and the market
 * between players. Their types and events are named by this.
 */
export const JOURNAL_PACKAGE_ID =
  "0x2abe18c71e70dd9aa3955faa975a4622ce9d812a03ecfb98075ea9f7e0359c8b";
/**
 * Version 4, which added race rooms for several riders and the fighting record. Their
 * types and events are named by this.
 */
export const ARENA_PACKAGE_ID =
  "0x1b48ba24adf9f77dd14f44391bab777f7df6831a0d6d985190f8a22251d06a36";
/**
 * Version 5, which added what a yeti wears and carries: scarves, jackets and boards. `Gear`,
 * a yeti's `Kit` and their events are named by this.
 */
export const GEAR_PACKAGE_ID =
  "0x1c1f4eb4b8090691b190953c664461ef1ea0c7f6783458c4dae2d6cd50e99f6a";
export const MODULE = "game";

export type TownInfo = {
  id: string;
  name: string;
  pace: string;
  blurb: string;
};

export const TOWNS: TownInfo[] = [
  {
    id: "0x324d688c64d0789fef49767a128970c67a92f2222ea1e48930b084c8e487aa3a",
    name: "Flurry Peak",
    pace: "Real time",
    blurb: "The Thaw comes every Sunday at 00:00 UTC. Check in a few times a day.",
  },
  {
    id: "0xeb8fbf42207c328e2f8e62d10b2ee6df0ce03d522d4fbd58b2b4d4befe34a622",
    name: "Blizzard Bay",
    pace: "Speed town",
    blurb: "A whole week passes in 10 minutes. Best for a quick look at everything.",
  },
];

export const EXPLORER = "https://testnet.suivision.xyz";
export const objectUrl = (id: string) => `${EXPLORER}/object/${id}`;
export const txUrl = (digest: string) => `${EXPLORER}/txblock/${digest}`;
