/**
 * Display data and numbers that mirror the constants in move/yeti_life/sources/game.move.
 * The chain is the source of truth: these are only used to show prices, previews and
 * countdowns. If a rule changes in Move, change it here too.
 */

export const ORIGINS = [
  {
    name: "Summit-born",
    blurb: "Born at the peak. A rich start, and it is so cold up there that your den barely melts.",
    odds: 10,
  },
  {
    name: "Ridge-born",
    blurb: "Born on the ridge. A fair start with a Snow Hut and enough ice for your first Thaw.",
    odds: 45,
  },
  {
    name: "Valley-born",
    blurb: "Born in the warm valley. Dens melt faster down here, but shifts take less out of you.",
    odds: 35,
  },
  {
    name: "Stormborn",
    blurb: "Born in a blizzard with almost nothing. Bad luck slides right off you.",
    odds: 10,
  },
] as const;

export const SUMMIT = 0;
export const VALLEY = 2;
export const STORMBORN = 3;

export const DENS = [
  { name: "Snowbank", cost: 0, iceNeed: 0, maxChill: 80 },
  { name: "Snow Hut", cost: 200, iceNeed: 3, maxChill: 100 },
  { name: "Ice Cave", cost: 900, iceNeed: 6, maxChill: 120 },
  { name: "Glacier Lodge", cost: 3000, iceNeed: 10, maxChill: 150 },
] as const;
export const MAX_DEN = 3;
export const ICE_PRICE = 60;

export const JOBS = [
  {
    name: "Walrus Wharf",
    role: "Haul storage crates",
    note: "Steady pay, every time.",
    level: 1,
    chill: 20,
    basePay: 40,
    spread: 0,
  },
  {
    name: "Lofi Cafe",
    role: "Pour snow cones",
    note: "Small wage, and the tips are a roll of the dice.",
    level: 2,
    chill: 20,
    basePay: 20,
    spread: 70,
  },
  {
    name: "DeepBook Bazaar",
    role: "Run a market stall",
    note: "Some days you clean up. Some days you sell one mitten.",
    level: 3,
    chill: 25,
    basePay: 10,
    spread: 160,
  },
  {
    name: "Validator Lodge",
    role: "Keep the night watch",
    note: "The best steady pay in town.",
    level: 5,
    chill: 30,
    basePay: 140,
    spread: 0,
  },
] as const;
export const VALLEY_CHILL_DISCOUNT = 5;

export const TRAIN = { cost: 60, chill: 15, xp: 40 } as const;
export const SNACK = { cost: 15, chill: 30 } as const;
export const MAX_LEVEL = 20;
export const MIN_SHIFTS_TO_GIFT = 3;

export const HATS = [
  { name: "No hat", cost: 0 },
  { name: "Beanie", cost: 80 },
  { name: "Headphones", cost: 250 },
  { name: "Goggles", cost: 500 },
  { name: "Ice Crown", cost: 2500 },
] as const;

export const LIFE_EVENTS = [
  null,
  { title: "A tourist tipped you", effect: "+25 SNOW", good: true },
  { title: "You found a frozen fish", effect: "+15 chill", good: true },
  { title: "You slipped on black ice", effect: "-10 chill", good: false },
  { title: "You won a snowball fight", effect: "+10 XP", good: true },
  { title: "An avalanche buried part of your stash", effect: "-15% SNOW (60 at most)", good: false },
  { title: "The aurora came out", effect: "Chill fully restored", good: true },
] as const;

export const EMOTES = ["❄️", "☕", "🎧", "🐟", "🧊", "💙", "🌌", "🙏"] as const;

export const ADJECTIVES = [
  "Frosty", "Chill", "Snowy", "Mellow", "Cosmic", "Sleepy", "Fuzzy", "Icy",
  "Breezy", "Cozy", "Gentle", "Lucky", "Mighty", "Humble", "Jolly", "Quiet",
  "Brave", "Dreamy", "Groovy", "Swift", "Wobbly", "Sparkly", "Minty", "Noble",
  "Peppy", "Rowdy", "Silky", "Tidy", "Witty", "Zesty", "Arctic", "Velvet",
] as const;

export const NOUNS = [
  "Muffin", "Snowball", "Pebble", "Noodle", "Biscuit", "Glacier", "Mitten", "Comet",
  "Pickle", "Waffle", "Icicle", "Dumpling", "Sprout", "Tundra", "Bean", "Flurry",
  "Marble", "Pudding", "Blizzard", "Acorn", "Button", "Cricket", "Doodle", "Fjord",
  "Gumdrop", "Igloo", "Jellybean", "Kettle", "Lantern", "Nugget", "Otter", "Pinecone",
] as const;

export const yetiName = (adj: number, noun: number) =>
  `${ADJECTIVES[adj] ?? "Mystery"} ${NOUNS[noun] ?? "Yeti"}`;
