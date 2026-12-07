# Yeti Life

A small life sim on Sui. You design a yeti, walk it around a 3D mountain town, work shifts for
SNOW, and keep your den stocked with ice, because once a week the Thaw comes and dens without
enough ice melt down a tier.

Your wallet is a passkey: no browser extension, no seed phrase and no coins needed. Every move
is a Sui transaction.

Built for CLAY Hackathon III ("Build a mini-game featuring Lofi"). It is a community
hackathon entry and is not affiliated with or endorsed by Lofi the Yeti.

**Status: early build.** The contract is live on Sui testnet and the web app plays end to
end, but it is not hosted yet. See [What is not built or tested yet](#what-is-not-built-or-tested-yet).

## Getting started in the game

1. **Create a wallet with a passkey.** The same fingerprint, face or PIN that unlocks your
   device becomes a Sui wallet. Nothing to install and nothing to write down.
2. **Design your yeti.** Pick its fur, skin and hair and give it a name. It stands in the town
   square and changes as you choose. Drag it to turn it round, and scroll to look closer. The
   first fur and skin together are Lofi's own colours.
3. **Sign to put it on chain.** Your passkey signs one transaction. That transaction creates
   the yeti, owned by your wallet, and rolls where on the mountain it was born: Summit (10%),
   Ridge (45%), Valley (35%) or Stormborn (10%). The roll uses on-chain randomness, decides
   the den and SNOW you start with, and cannot be re-rolled.

The same signature approves a **play key** kept in your browser. It can make game moves for
that one yeti for 7 days, so playing does not ask for your passkey on every move. It can do
nothing else, and you can end it at any time from the account menu. Coming back later, or on
another device, you sign in with the passkey and approve that device.

## How it plays

- **Walk the town.** The town fills the browser window. Drag to turn the camera and scroll to
  zoom. Walk with WASD or the arrow keys, and hold Shift to run, or click where you want to
  go: a click far away is run to. Click a building or its name to walk there and go in, or
  press E at its door. Press M for a map of the town.
- **The neighbourhood.** Round the shops runs a ring road, and along it stands the den of
  every yeti in town, yours among them. A ring fills as a row of neighbours from the main
  road outward, and when it is full another ring opens further out, so the town is as big
  as its population: there is room for about 1,250 dens. The next few plots are staked out,
  waiting for whoever arrives next. Your own den has a beacon over it, and the Home button
  (or H) runs your yeti to its door and in.
- **Your den.** Walk in through the front door. The room is looked into from outside: its
  wall is built of courses of blocks, and the courses nearest the camera come down as you
  turn it, so you always see in. Opposite the door a fire burns in a stone hearth. Round
  the wall are the bed, the desk where the den's plans are drawn (upgrade it there), the
  shelf that holds your story so far, and from a Snow Hut up the ice stack where you stock
  up for the Thaw, with windows and lanterns on the walls. The room grows with each tier,
  from a snowbank dug out of the drifts to a timber Glacier Lodge.
- **Sitting down.** Click the bed, the bench by the fire, or a chair of your own, or press
  E beside one. A yeti lies on its bed with its headphones on, sits by the fire with its
  hands on its knees, and sinks back in an armchair with its feet out and a mug in its
  hand. It can lie on a rug too, and sits in any den it is visiting. Walk off to get up.
- **Building.** A den is yours to build on. Inside, pick furniture from a catalogue of
  sixteen pieces, click the floor to put each one down, turn it, and move it again whenever
  you like. Outside, choose from twelve add-ons, from a snowman and a picket fence to a
  chimney, a side room and a lookout tower, and watch each appear on your plot as you tick
  it. Nothing is paid for until you save; one transaction then stores the whole arrangement
  with your yeti and charges only for what is new. The street sees what you built outside,
  and visitors see your furniture.
- **Work.** Four jobs, from the steady Walrus Wharf to the high-variance DeepBook Bazaar.
  Shifts cost chill, which comes back over time. Any shift can trigger a life event: a tip, a
  frozen fish, a slip on black ice, an avalanche.
- **The Thaw.** Each den tier burns ice at the weekly Thaw. Enough ice extends your streak.
  Too little melts the den down a tier. When the Thaw is close and the den is short, the
  game says so across the top of the screen: how long is left, how many blocks are missing,
  what the den will melt down to, and a button to get ice. In Blizzard Bay a week is ten
  minutes, so a den there needs ice every ten minutes or it shrinks.
- **The Well.** The whole town pools SNOW to dig wells. Donated SNOW is destroyed, so the
  "most generous" board cannot be inflated by passing SNOW back and forth.
- **Talking.** Other players' yetis wander the town. Click one, or its name, to stop it for
  a quick chat: ask the way somewhere and be walked there, ask what is going on in town,
  ask how it is getting on, give it something, or ask to see its den. What each of you
  says appears in a bubble over your head, and the yetis pass the time of day with each
  other in bubbles of their own.
- **Snowboard races.** Say "Race you down the hill!" to any yeti you are talking to. It
  costs 10 chill, the chain draws the course, and the two of you are at the top of a run.
  Steer with A and D, tuck with W for speed, brake with S, hop rocks with Space. Riding
  between a pair of flags gives a burst of speed, kickers throw you into the air, and
  trees, rocks and snowmen cost you a tumble. The other yeti rides as well as its level,
  read from the chain, allows. Your time goes on your yeti's record: races, wins, best.
- **Trading between yetis.** The phone's Trade app has a market between players. Put up
  so much of one test token for so much of another (SUI, DEEP or USDC) and it waits on
  chain until another player pays your price, exactly, or you take it down again. Each
  offer shows which yeti is selling.
- **Playing together.** Players who are in the game at the same time see each other: a
  yeti whose player is here walks where its player walks, and has a green mark by its
  name. Press T to say something out loud, and it appears in a bubble over your head on
  everyone's screen in town.
- **Race rooms.** Open a room from the phone, ask up to seven of the yetis playing right
  now to join (an invitation pops up on their screen), and start the race. Everyone rides
  the same course at the same time and sees the others on the hill. Each rider's own time
  goes on chain, and the board at the bottom fills in as they arrive. A room has an
  address, so a yeti from any town can join by pasting it.
- **The ice ring.** Say "Fight me in the ice ring!" to any yeti you are talking to. It
  costs 15 chill, and the two of you square up on a round slab of ice out on the water,
  for the best of three rounds, each called as it starts and scored as it ends. Blows
  chain: J three times is a jab, a cross and an uppercut that lifts the other yeti off the
  ice, where it can be hit again before it lands; K twice is a kick and a spinning kick
  that floors it. Space flips out of the way (a roll or a cartwheel, by direction), and K
  out of a flip is a flying kick. Hold L to block, which only works from the front.
  Landing and taking blows fills your chill: 40 of it throws a snowball (U), and a full
  bar is the Avalanche (I), a leap that comes down on the other's head. Anyone knocked
  off the ice has lost the round. A blow that lands stops everything for an instant, jolts
  the camera, bursts a word and a spray of ice out of the spot, and thumps; the crowd of
  snowmen jumps. The other yeti fights as well as its level, read from the chain, allows.
- **Clothes and boards.** The Ice Market has a clothes stall and a board rack: three
  scarves, three jackets and three boards, paid for in SNOW, the better ones kept for
  higher levels. Buying one puts it on, and a board goes on your yeti's back. Each is an
  object of its own on Sui, held by your yeti. "My things" on the phone lists them, with a
  link to each one on the explorer: put one on, take it off, send it to your wallet, or
  hand one that is in your wallet back to your yeti. Everyone sees what your yeti has on.
- **Riding a board.** With a board on its back, press B out in town and your yeti hops on.
  W goes, A and D turn, S brakes, Shift tucks for more speed, and Space jumps: hold A or D
  in the air to spin, and a spin brought all the way round is counted over your yeti's
  head when it lands (land one half done and it nearly comes off). The Pine Board does 15
  metres a second on the flat against a run's 7.6; the Aurora Board does 24 and leaves a
  trail of light. The camera rides behind you, snow sprays off the edge in a turn, the
  board leaves its track, and a scarf flies out behind. Click somewhere to ride there, and
  H rides you home. Run square into a building, a tree or a boulder and the board stops
  dead. Boards are for out of doors: your yeti gets off at a door, leaves the board stood
  in the snow beside it while it is in a den, and has it on its back again when it comes
  out.
- **The hills.** The town does not stop at its last dens. Past them the snow rises into
  open country that you can walk and ride all over, out to the rock at the foot of the
  mountains about two hundred metres further on, which is too steep to climb. A hill is
  slower going up and quicker coming down, on foot and far more so on a board: a board
  picks up speed down a slope, loses it up one, runs away on its own down anything steep,
  and leaves the snow over a sharp rise. One hill stands over the rest, 54 metres above
  the square, with a trail of lanterns up it from the north-west road and a fire at the
  top that can be seen from the town; three ramps of packed snow stand beside the trail
  for the way down. On the slowest board the climb takes about 22 seconds and the descent
  about 8. There are six things out there to find: the summit, a frozen tarn that a board
  slides a long way over, a hot spring, an old ring of stones, a hermit's cabin and a
  camp. Each shows its name once you have been to it, and the count is kept in your
  browser. A number at the top right says how high up you are.
- **Gifts.** Send SNOW to any yeti you are talking to. The gift is held by their yeti until
  they open it.
- **The phone.** Press P for your yeti's phone. It has your wallet, a watch on the Thaw
  with ice to order, your den and its building screens, the list of yetis in town, the map
  and the towns. It sits at the side of the screen, so you can keep walking with it out.
  While it is out your yeti has a phone of its own in its hand, with the same home screen
  lit up on it: held up beside its head when it is standing, walking or sitting, and up over
  its face when it is lying in bed. On a board it rides one-handed with the phone up in the
  other, looks up from it every few seconds to see where it is going, and cannot tuck.
- **Real Sui protocols, on the phone.** Two apps are not part of the game at all. DeepBook
  shows the live DEEP / SUI order book and lets you buy or sell at the best prices on it.
  Cetus swaps SUI and test USDC through a liquidity pool, and hands out test USDC. Each
  shows what you would get, found by running the swap on the network without sending it,
  before you sign. Your own wallet signs and pays the fee; the game's sponsor has no part
  in it. These are test tokens with no money value, which makes it a safe place to learn
  what an order book and a pool do.
- **Real SUI.** Your wallet's own SUI shows at the top right. Talk to another yeti, or open
  the Wallet on your phone, to send real SUI to a neighbour, an address or a `.sui` name.
  Your passkey signs it and your wallet pays the fee. This is separate from SNOW, which
  only the game's rules can change and which cannot be bought or sold.
- **Visiting.** Walk up to any den and go in, or ask a yeti you are talking to. You can
  walk round their home, see how they have furnished it, and send them something.
- **Memory, kept on Walrus.** Every yeti remembers. Whatever it does, and whatever another
  yeti does to it, is written down as a sentence in its own words ("I worked a shift at the
  Lofi Cafe and earned 52 SNOW. A tourist tipped me.", "Cosmic Flurry stopped to say hello
  to me.") and stored on Walrus through Walrus Memory (MemWal), each yeti in a memory space
  of its own. It remembers what happened while its player was away, because a memory is
  written for both sides of anything two yetis do. The Memories app on the phone shows the
  latest, lets you ask about a yeti or a place and get back what has most to do with it,
  and links each one to its blob on Walrus. In a chat you can ask another yeti "What do you
  remember about me?", and it answers from its own memory.
- **Instincts.** A yeti can get on with its life when you are not at the controls. On the
  Instincts app you switch on what it may do: earn its keep, mind the Thaw, look after
  itself, keep learning, be neighbourly, go exploring. You choose how long it waits before
  taking over (one to fifteen minutes without a key or a click) and the most SNOW it may
  spend while you are away. Then it walks itself to work, buys ice before the den runs
  short, has its snow cone when it is running warm, says hello to neighbours, calls at
  dens and rides out to see the hills, saying why each time in a bubble over its head and
  in a line at the top of the screen. Touch a key or click, and you have the controls back.
  What it does is decided by plain rules, and what it remembers changes what it does: a
  yeti that remembers its den melting keeps twice the ice in, one that remembers a kindness
  goes to say hello to whoever did it, and a visit paid is a visit returned. Every move it
  makes on its own is a move on chain like any of yours, and it remembers being told what
  it may do. It never gives SNOW away, builds, buys clothes, races, fights, trades or
  touches your wallet, whatever is switched on. It goes on doing this in a tab you are not
  looking at: a browser stops drawing a hidden tab, so there it skips the walking and is
  simply put where it was going.

There are two towns. **Flurry Peak** runs in real time, with the Thaw every Sunday at 00:00
UTC. **Blizzard Bay** runs a whole week in 10 minutes, for a quick look at everything.

## What is on chain

Every move is a transaction, and nothing a client reports affects the economy: outcomes come
from the rules in the contract, the on-chain clock and on-chain randomness.

| | Testnet ID |
|---|---|
| Package, version 5 (where the game is called; names the types of what a yeti wears and carries) | [`0x1c1f4eb4b8090691b190953c664461ef1ea0c7f6783458c4dae2d6cd50e99f6a`](https://testnet.suivision.xyz/package/0x1c1f4eb4b8090691b190953c664461ef1ea0c7f6783458c4dae2d6cd50e99f6a) |
| Package, version 4 (the address the race room and fight record types are named by) | [`0x1b48ba24adf9f77dd14f44391bab777f7df6831a0d6d985190f8a22251d06a36`](https://testnet.suivision.xyz/package/0x1b48ba24adf9f77dd14f44391bab777f7df6831a0d6d985190f8a22251d06a36) |
| Package, version 3 (the address the journal and market types are named by) | [`0x2abe18c71e70dd9aa3955faa975a4622ce9d812a03ecfb98075ea9f7e0359c8b`](https://testnet.suivision.xyz/package/0x2abe18c71e70dd9aa3955faa975a4622ce9d812a03ecfb98075ea9f7e0359c8b) |
| Package, version 2 (the address the building types are named by) | [`0xdeb255ffdb7919c2aa22a81c429fff57047042679ed18ec3ec75840ce1f24ca9`](https://testnet.suivision.xyz/package/0xdeb255ffdb7919c2aa22a81c429fff57047042679ed18ec3ec75840ce1f24ca9) |
| Package, version 1 (the address its first types are named by) | [`0x878d539745cc96d9611f8ceee46adc95f13b800c62d36702679355b2f6f5d4d2`](https://testnet.suivision.xyz/package/0x878d539745cc96d9611f8ceee46adc95f13b800c62d36702679355b2f6f5d4d2) |
| Town: Flurry Peak | [`0x324d688c64d0789fef49767a128970c67a92f2222ea1e48930b084c8e487aa3a`](https://testnet.suivision.xyz/object/0x324d688c64d0789fef49767a128970c67a92f2222ea1e48930b084c8e487aa3a) |
| Town: Blizzard Bay | [`0xeb8fbf42207c328e2f8e62d10b2ee6df0ce03d522d4fbd58b2b4d4befe34a622`](https://testnet.suivision.xyz/object/0xeb8fbf42207c328e2f8e62d10b2ee6df0ce03d522d4fbd58b2b4d4befe34a622) |

What a yeti does while it is out and about goes on chain too: turning up at a place, going
home, calling at another den, stopping another yeti for a chat, and starting and finishing a
race are each a transaction, sent in the background so nothing on screen waits for them.
Footsteps are not: one transaction a step would cost the sponsor about a thousandth of a SUI
every half second for every player, so the chain records where a yeti arrives, not how it
got there. Sitting down is not recorded either. See
[`journal.move`](move/yeti_life/sources/journal.move) and
[`market.move`](move/yeti_life/sources/market.move).

Design choices in [`move/yeti_life/sources/game.move`](move/yeti_life/sources/game.move):

- **The wallet owns the yeti; a play key only plays it.** A yeti is a shared object that
  records its owner and one play key with an expiry. Every move checks that the sender is the
  owner, or the play key before it expires. Only the owner can approve a play key, a new
  approval replaces the old one, and the contract caps an approval at 30 days.
- **A yeti's ID is derived from its town and its owner's address.** That gives exactly one
  yeti per wallet per town, and the client computes the ID without a lookup or an indexer.
- **Looks are stored on chain.** Fur, skin and hair are small numbers in the yeti object,
  checked against the choices the contract knows, so every player sees the same yeti.
- **The package has been upgraded in place, four times.** Version 2 added building on a den.
  Every yeti made under version 1 carried straight over, with nothing to migrate: a
  published struct cannot gain fields, so what a yeti builds is kept in a `Homestead`
  stored as a dynamic field on the yeti, made the first time it is needed. The towns were
  moved onto the new rules with the `migrate` function the first version shipped with.
  Version 3 added two modules beside the game: `journal`, which keeps a second dynamic
  field on each yeti for its whereabouts, visits, greetings and races, and `market`.
  Version 4 added `rooms`, for races of several players, and `kombat`, which keeps a
  yeti's fighting record in a third dynamic field. Version 5 added `gear`: scarves,
  jackets and boards.
- **A scarf, a jacket or a board is an object of its own.** Buying one makes a `Gear`
  object and puts it in the yeti's keeping as a dynamic object field, so it can be looked
  up under its own ID while the yeti has it. What a yeti holds and what it has on are also
  listed in its `Kit`, one more dynamic field, which the game reads in a single request
  for every yeti in town. A yeti holds at most one of each kind, so every move names a
  thing by its kind. Unlike a yeti, gear has `store`: it can be sent to its owner's wallet
  (the play key may do that, since the owner's address is the only place that move can
  send it), from there to anyone, handed to any yeti, or passed straight from one yeti to
  another. It is bought with SNOW and changes only how a yeti looks and what it rides;
  how fast a board goes is the game's business and not the chain's, because nothing is
  won by it. See [`gear.move`](move/yeti_life/sources/gear.move).
- **A race room is a shared object, and the live line carries nothing that matters.** Who
  is in a race, the course (drawn by the chain when the room is opened) and every time
  are in the room object for anyone to read. Where the riders are on the way down is
  passed between the players' devices by a small relay and never reaches the chain. The
  relay holds nothing of value and decides nothing: if it is switched off, a room still
  works, because the chain is what sets everyone off, and the riders simply do not see
  each other. See [`rooms.move`](move/yeti_life/sources/rooms.move) and
  [`web/server/live.ts`](web/server/live.ts).
- **A bout, like a race, is fought on the player's device and recorded on trust.** The
  chain takes the chill, draws the seed and reads the other yeti's level when the bout
  starts, and at the end checks only that the bout was started, that it lasted as long as
  two rounds must, and that the score is one a best of three can end on. It pays nothing.
  See [`kombat.move`](move/yeti_life/sources/kombat.move).
- **A race's course comes from the chain, and its time is taken on trust.** Starting a race
  takes the chill and draws a seed with on-chain randomness, and the client builds the
  course from the seed. A chain cannot watch a race, so the finishing time is whatever the
  client reports. The contract only refuses a time nobody could ride and a time longer
  than has really passed since the start. That is why a race pays out no SNOW: there is
  nothing to gain by lying about one.
- **An offer in the market holds its goods.** The tokens for sale sit inside a shared
  `Offer` object, so the seller cannot spend them elsewhere and the buyer cannot be left
  empty-handed: taking an offer pays the seller and hands over the goods in one
  transaction, and it must be paid exactly. Only the seller can take an offer down.
- **A den's layout is written whole.** One move sends the full arrangement, and the
  contract pays for whatever in it is not owned yet. Furniture is owned once bought, so
  moving it, putting it away and bringing it back out are free. A den that melts keeps
  everything: pieces that no longer fit are not shown until it is built up again.
- **A den's address needs no storage.** Its plot follows from the order the town's yetis
  were created in, read from the chain's own record of `YetiCreated` events. That order
  never changes, so every player sees every den in the same place.
- **Gifts are delivered to the other player's yeti.** Because a yeti's address can be worked
  out from its owner's wallet address, a gift is sent straight to it and waits there until the
  recipient receives it into their yeti.
- **Personal moves touch only your own yeti.** The shared town object is written only when a
  yeti is created or SNOW is donated, so players do not queue behind each other in everyday
  play.
- **SNOW is a counter inside the yeti.** It changes only through the contract's functions.
  It cannot be bought, sold, withdrawn or minted by a client. `Yeti` and `Gift` have no
  `store` ability, so other packages cannot trade or wrap them. Gear is the one thing SNOW
  buys that can leave the yeti, as an object that can be given away. On a test network
  that costs nothing; it would need thought before anything here had real value.
- **Randomness is used the safe way.** Functions that use it are private `entry` functions,
  and every random branch writes the same fixed-size fields, so outcomes cannot be told
  apart by gas cost.
- **Time comes from the chain.** Chill regeneration and the Thaw are settled lazily from the
  on-chain clock whenever a yeti is next touched, in constant time however long it was away.

## What is on Walrus

A yeti's memories are not in the game's contract. They are stored on
[Walrus](https://www.walrus.xyz) through [Walrus Memory](https://docs.wal.app/walrus-memory)
(MemWal), which encrypts each one with Seal, stores it as a blob of its own, and can find it
again by what it means.

- **One account, a space for every yeti.** The game has one Walrus Memory account on Sui,
  [`0x85632368480d470c6b1bf0fedf3f96a9ba0f237594fb6c8fd5c355d6c96372bd`](https://testnet.suivision.xyz/object/0x85632368480d470c6b1bf0fedf3f96a9ba0f237594fb6c8fd5c355d6c96372bd),
  made by `pnpm memory-setup`. Each yeti's memories go in a space named for the yeti. The
  game's server writes and reads with a delegate key: a key the account's owner has allowed
  to act for it, and can take away again.
- **Memories of what happened on chain are read from the chain.** When a move is made, the
  browser tells the server only which transaction it was. The server reads that transaction
  from Sui for itself and writes, in each yeti's own memory, what it did to that yeti
  ([`server/memory.ts`](web/server/memory.ts)). Nothing is taken on the browser's word, so
  nobody can plant a false memory in a yeti, anyone may report a transaction, and a yeti
  remembers what was done to it whether or not its player was there. `pnpm memory-check
  DIGEST` shows what any transaction would be remembered as, without writing anything.
- **Memories of anything else are signed.** Finding a place in the hills, or a yeti's reason
  for doing something on its own, is not on chain. Those are written as notes signed by the
  yeti's play key, and the server checks with Sui that the key really is that yeti's.
- **Reading is open.** Anyone may ask what a yeti remembers: it is what the yeti would tell
  you. Nothing private is put there. Everything in a memory is either already public on
  chain or was done in the open in town.
- **Nothing counts as stored until Walrus says so.** The relayer takes a memory in at once
  and stores it afterwards, which takes a minute or so and can fail when its test service
  is short of room. So the server keeps every memory in an outbox, on disk, until the
  relayer confirms it, shows it in the meantime marked as on its way, and sends it again
  later if it did not arrive. Memories go in batches of up to twenty, no more often than
  every ninety seconds, to stay inside what the relayer allows one account in an hour.
- **Why it goes through the game's server.** The hosted relayer does not answer browsers
  other than its own, and the delegate key must not leave a server. The relayer sees each
  memory in plain text while it encrypts it; that is how the hosted service works.

## Gas sponsorship

Players never need SUI. The browser builds and signs each move, with the passkey or the play
key, and names the sponsor as gas payer. The sponsor endpoint
([`web/server/sponsor.ts`](web/server/sponsor.ts)) co-signs only if the transaction is nothing
but calls to this game's entry functions, with a capped gas budget, and it rate limits each
client. It pays from its address balance, so there are no gas coins to manage.

What a move really costs the sponsor, read back from testnet by `pnpm costs` on
20 November 2026, and on the 21st for what a yeti wears:

| Move | Test SUI |
|---|---|
| Turn up at a place (the first one also makes the yeti's journal) | 0.0035 |
| Call at a den | 0.0012 |
| Stop a yeti for a chat | 0.0010 |
| Start a race | 0.0012 |
| Finish a race | 0.0006 |
| Open a race room | 0.0030 |
| Join a room, or start its race | 0.0010 to 0.0013 |
| Finish in a room | 0.0010 to 0.0035 |
| Start a bout (the first one also makes the yeti's record) | 0.0037 |
| Finish a bout | 0.0006 |
| Furnish a den | 0.0010 to 0.0033 |
| Buy a scarf, a jacket or a board (the first also makes the yeti's kit) | 0.0056 to 0.0077 |
| Put one on, or take it off | 0.0010 |
| Send one to the wallet, or hand one to a yeti | up to 0.0040 (sending one to the wallet gives a little back) |

The game does not repeat itself: arriving at the place you were already at, or greeting a
yeti you have already greeted this visit, sends nothing.

Sending real SUI and trading are the things the sponsor has no part in. Those transactions
are signed by the wallet alone, the wallet pays its own fee (about 0.003 test SUI to put up
an offer and 0.001 to take one), and the sponsor refuses to co-sign anything that is not a
game move, which the end-to-end check confirms.

## Run it locally

Requirements: Node 22+, pnpm, and the [Sui CLI](https://docs.sui.io/getting-started/onboarding/sui-install)
(1.84 or newer) if you want to run the Move tests.

```bash
cd web
pnpm install
cp .env.example .env.local   # then set SPONSOR_SECRET_KEY, see the file for details
pnpm memory-setup            # once: gives the game its account at Walrus Memory (see below)
pnpm dev
```

`pnpm memory-setup` makes a new address, gives it 0.05 test SUI from the sponsor, creates a
Walrus Memory account with it, adds a key for the server, saves the keys in `.env.local`, and
stores one memory and reads it back. Without it the game runs as before and the Memories app
says memory is not set up.

Open **http://localhost:5173**. Use `localhost`, not `127.0.0.1`: a passkey is tied to a site
name, and browsers refuse to create one for a bare IP address.

Checks:

```bash
cd move/yeti_life && sui move test   # 132 unit tests for the game and the modules beside it
cd web && pnpm typecheck             # TypeScript
cd web && pnpm smoke                 # plays a full session against testnet, a race and a trade included
cd web && pnpm defi-check 0xADDRESS  # simulates the DeepBook and Cetus swaps; sends nothing
cd web && pnpm race-check            # runs whole snowboard races without a screen
cd web && pnpm costs                 # what each kind of move last cost in gas; sends nothing
cd web && pnpm live-check            # runs the live relay on a spare port and connects players to it
cd web && pnpm kombat-check          # fights whole bouts in the ice ring without a screen
cd web && pnpm memory-check DIGEST   # what a transaction would be remembered as; writes nothing
```

`pnpm smoke` runs without a browser. It creates a yeti owned by a passkey wallet, plays it
with a play key, furnishes its den and builds outside it, sends and opens a gift, buys a
scarf and moves it between the yeti, the wallet and another yeti, replaces and ends the play
key, sends real test SUI from the passkey wallet, and checks that the chain refuses strangers
and that the sponsor refuses transactions it should not pay for. It plays
in a town of its own, so the towns people live in do not fill up with test yetis. The
passkey in that script is a software one: it produces the same signatures a device would, and
the chain verifies them as passkey signatures, but nobody has to answer a prompt.

To try sending SUI you need a little test SUI in your wallet. Get it from the
[Sui faucet](https://faucet.sui.io) with Testnet chosen, or, if you hold the sponsor key, run
`pnpm fund 0xYOUR_ADDRESS` to send 0.2 test SUI from the sponsor address.

## Layout

```
move/yeti_life/   Move package: the game in sources/game.move, a yeti's comings, goings and
                  races in journal.move, the market between players in market.move, race rooms
                  and the ring in rooms.move and kombat.move, what a yeti wears and carries in
                  gear.move, tests in tests/
web/src/chain/    Sui client, state decoding, transaction builders, passkey wallet and play key,
                  the DeepBook and Cetus calls, and the browser's side of memory (memory.ts)
web/src/game/     Display tables, looks, the furniture and add-on catalogues, the catalogue of
                  scarves, jackets and boards, what yetis say, the rules of the snowboard race
                  and the ring, a read-only mirror of the contract's time rules, and the rules
                  a yeti follows on its own (instincts.ts)
web/src/world/    The 3D world: town, dens and what is built round them, den interiors and
                  furniture, the snowboard run, the ring, the yeti model and how it walks and
                  rides, what it wears (wear.tsx), riding a board round the town, the camera.
                  The lie of the land is in land.ts: the hills, the big hill and its trail, the
                  rock that closes the country in, and where every tree, boulder and sight
                  stands, all worked out from the size of the town. wilds.tsx draws what is
                  out there
web/src/ui/       Onboarding, the game screen, the phone, the chat, panels and portrait art,
                  and a yeti's mind (mind.tsx): the Memories and Instincts apps, and what
                  carries a yeti's own decisions out
web/src/dev/      A viewer for the yeti model, in development builds only (open /?studio;
                  /?studio&wear=1,4,7&ride=1 dresses it and puts it on a board).
                  Also for development only: /?room=2 shows the inside of a den of that tier
                  (0 to 3) with a sample of furniture, without touching the chain
web/src/live/     This player's line to the live relay: who is here, invitations, riders' positions
web/server/       Gas sponsor (framework-free: Request in, Response out), what the yetis
                  remember (memory.ts: reads transactions, keeps the outbox, talks to Walrus
                  Memory), and the live relay with the small WebSocket server it runs on
web/api/          Serverless entry points for the sponsor and for memory
web/scripts/      End-to-end testnet check, a simulated check of the exchange apps, the race
                  check, a read-out of what each move costs in gas, and the setup and check
                  for memory
```

## Where it is going

The aim is a town where the things you can really do on Sui are a walk or a phone tap away.
Sending SUI, visiting dens, a town that grows with its population, and building on your den
are in. Planned next, roughly in this order:

- signing in with a Slush wallet as well as a passkey;
- lending, once there is somewhere to do it: Scallop's test deployment only accepts a few
  listed addresses, so there is no Scallop app;
- putting the live relay somewhere public, so that players anywhere see each other (today
  it runs with the dev server, or on its own with `pnpm live`);
- bouts and races against the player behind a yeti, not the game playing it;
- a yeti that acts on its instincts with the game closed. Today it acts only while the
  game is open in a browser. Acting with it closed needs something that is always running
  to hold a key for the yeti: either the play key is handed to a server for a time, or the
  contract gains a permit that names what a keeper's own key may do for a yeti and until
  when, which is the better answer and needs a package upgrade;
- talking out loud, through the microphone;
- giving a scarf or a board to another yeti from the chat (the contract already allows it),
  and more to wear.

All of it stays on the test network. SNOW stays separate from real tokens, and nothing in the
game stakes real tokens on chance.

## What is not built or tested yet

- **Passkeys on real devices.** The whole flow passes with a software authenticator, both in
  the testnet script and in Chrome. It has not yet been run against a real device prompt
  (Windows Hello, Touch ID, an Android phone), and Safari is untested. Safari may object
  because the transaction is built between the click and the passkey prompt.
- **Losing a passkey.** The passkey is the only owner. If it is deleted, or lives on one
  device that is lost, the yeti cannot be recovered. A passkey saved to a synced password
  manager or a phone avoids this, but the game does not offer a second owner or a backup.
- **Playing together needs the relay, and the relay is only local so far.** Players see
  each other, invite each other and race together through a relay that runs inside the
  dev server (`pnpm live` runs it alone, and `VITE_LIVE_URL` points the game at one
  elsewhere). Until it is hosted, only players who can reach that machine are live to
  each other; everyone else's yetis are still walked about by each browser on its own.
  The relay takes a connection's word for which yeti it is: pretending to be another
  would move that yeti's figure on other screens and speak for it, and nothing more, but
  it should check a signature before it faces the public. It keeps no history and has no
  moderation. It was checked with real WebSocket connections (`pnpm live-check`) and a
  race room was run from the game with a second, scripted rider (`pnpm bot 0xROOM`); it
  has not yet had two people at two keyboards.
- **Bouts are against the game.** The yeti you fight is played by the game at a skill set
  by its level. The rules are checked by fighting whole bouts without a screen
  (`pnpm kombat-check`), and a bout was started, fought and recorded from the game in a
  browser, but under automation the game runs in slow motion, so how the fighting feels
  at full speed, and whether it is too easy or too hard, has not been judged by anyone
  playing it. Its sounds are made in code from tones and hiss, not recorded, and there is
  no touch or gamepad control.
- **Clothes and boards.** Buying a scarf, a jacket and a board, wearing them, sending one to
  the wallet and handing it back were all done for real from the game with a test wallet,
  and the chain's side of every move is in the end-to-end script. Handing a thing straight
  to another yeti is in the contract and the script, but has no button yet. Riding was
  driven in a browser under automation, where the game runs slowly, so how it feels at
  full speed, and whether the boards are too fast or too slow for the town, is for a
  person to judge. How another player's rider looks on your screen has not been seen: it
  needs two players connected at once. The dearer scarves, jackets and boards were looked
  at in the model viewer and not bought in the game. Gear has no on-chain Display, so a
  wallet or explorer shows it as raw fields: a kind, a name, and the yeti it was made for.
- **Memory and instincts.** The game's account at Walrus Memory was made on testnet, and a
  memory was stored on Walrus and found again by searching. What transactions are
  remembered as was checked against real ones of every kind. In a browser a test yeti was
  handed the controls several times. Left to earn, it worked shifts at the best job its
  level allowed, changed job when it levelled up, and said hello to neighbours, yetis of
  other players among them, who now remember it. Left to explore, it got on its board and
  rode out to the two places it had not found. With a den to keep, it went and bought ice
  up to its spending limit and no further. With nothing left to do it walked home and lay
  down, and stayed there. It gave the controls back at a click, wrote down its reasons,
  and another yeti asked "What do you remember about me?" answered from its own memory.
  Studying, the snow cone, opening gifts and calling at a den were only checked as
  decisions, by a script; they were not watched happening.
- **Walrus Memory's test service is the weak point.** While this was being built the
  hosted relayer stopped storing anything for the rest of the session ("temporary capacity
  limit on Walrus Memory infrastructure"), after storing the first memory without trouble.
  That is why the server keeps an outbox: every memory made since is on disk, shows in the
  game marked as on its way, and is sent again until the relayer takes it. Until it does,
  asking about something searches what is waiting by its words and not by its meaning.
  The relayer also allows one account about five hundred points an hour, which is enough
  for a few players and not for a crowd; a game with many players would run its own. When
  the game is served as serverless functions there is no outbox, because nothing lives
  between requests: memories are sent at once and taken as stored.
- **What is kept only in the browser.** A yeti's instincts and its list of found places are
  not on chain and do not follow you to another device, and a yeti acts on its own only
  while the game is open in a browser somewhere. Acting in a hidden tab was tried by telling
  the page it was hidden, not by really hiding it, and browsers slow a hidden tab's clocks
  down, so there it will act less often.
- **The hills.** The land was checked by a script (the settled ground is flat, the rock
  stops a walker on every bearing, the trail is never too steep) and then walked and
  ridden in a browser under automation: every sight was visited, the big hill was climbed
  on foot and by board and ridden down over the ramps, and six minutes of random riding
  and walking found nothing that got stuck, climbed the rock or left the land. As with
  the boards, the game runs slowly under automation, so how the hills feel at full speed
  is for a person to judge: whether the boards are too fast downhill, whether the ramps
  throw too far, whether the hill is too long a climb. Nothing out there does anything
  yet beyond being found: the bench cannot be sat on, the spring cannot be got into, and
  nobody is at home in the cabin. What you have found is kept in your browser and not on
  chain, so it does not follow you to another device. Other players' yetis are drawn on
  the snow wherever their players take them, but without their jumps.
- **Rooms are never tidied away.** A race room stays on chain as the record of that
  race. A rider that joins and never finishes is listed as still riding for good, and the
  chill it paid to join is not given back.
- **The exchange apps depend on other people's test deployments.** Both directions of the
  Cetus swap were run for real from the game with a test wallet. The DeepBook swaps were
  only run as simulations against the live pool, because its smallest order is about 0.27
  SUI, more than the test wallet held. Test pools can be emptied or moved at any time, and
  anyone can mint the test USDC, so the Cetus price is whatever the last visitor left.
  `pnpm defi-check` says whether they still quote.
- **A race's rival is not a person, and its time is not checked.** The yeti you race is
  ridden by the game, at a skill set by its level, and eases off or pushes a little to
  keep the race close. Your time is recorded as your client reports it (see above), so
  the record is a keepsake and not a leaderboard to trust. The rules are checked by
  running whole races without a screen (`pnpm race-check`), and a race was started,
  ridden and recorded from the game in a browser. There is no touch or mouse steering
  yet.
- **The market is small and simple.** An offer is all or nothing, at a fixed price, in the
  three test tokens the game knows. Open offers are found by reading up to 400 offer
  events and checking which still exist, which would want an indexer on a busy market.
  Putting up, buying and taking down were all done for real from the game with a test
  wallet.
- **Small talk is for show.** The bubbles yetis exchange in passing are made up in each
  browser. They are not messages between players, and nobody else sees the same ones.
- **Stopping a yeti for a chat is scripted.** It answers from its own on-chain record and
  the town's. What players type out loud (T) is real, but it is a line over a head, heard
  by whoever is in town and connected, with no private messages and nothing kept.
- **Furniture rules.** The chain checks that each piece is in the catalogue, paid for, at a
  level the yeti has reached, and inside the largest room. Whether pieces overlap, or
  block a door, is decided by this client. A layout written by another client is still
  drawn, but anything that would trap a visitor is left possible to walk through.
- **Old versions stay callable.** Only creating a yeti and giving to the Well check which
  version of the rules a town is on. Everyday moves touch only the yeti, so version 1 can
  still make them. That is harmless while an upgrade only adds things, as this one did,
  and would matter if a later one changed a price or a wage.
- **Performance.** Drawing one frame of the town, with nine dens and as many yetis, took
  about 8 ms on a laptop with Intel Iris Xe graphics, inside the 16.7 ms that 60 frames a
  second allows. That was before the dens were redrawn, inside and out, and before anything could be built
  round them, and it has not been measured since, nor in normal play, nor with a full
  town. Phones and older machines are untested, and the script bundle is large (about
  455 KB compressed when last measured, before the den and camera work).
- **Big towns.** The layout has room for twelve rings of dens, about 1,250. Who lives where
  is worked out by reading up to 1,300 creation events from the chain each time, and each
  yeti's den and journal with them, which is fine for a village and would want an indexer
  for anything larger. Nothing past a dozen dens has been seen running.
- **Phones.** The layout adapts and you can tap to walk and drag to turn, but there is no
  pinch to zoom and no on-screen stick.
- **Hosting.** There is no public URL yet. The sponsor is written to run as a serverless
  function but has only been run behind the local dev server. The live relay needs a host
  that keeps connections open, which a serverless function does not.
- **Wallet display.** Yetis have no on-chain Display yet, so wallets and explorers show raw
  fields with no picture.
- **Abuse limits.** One yeti per wallet does not stop someone creating many wallets. The
  sponsor's rate limit is per client and held in memory.
- **Balance.** Prices, wages and odds are first guesses and have not been play-tested.

## Notes

- Testnet only. SNOW has no monetary value and there is nothing to buy with real money.
- The Sui testnet can be wiped, which would reset every town and yeti.
- The yetis are made in Lofi's likeness, as the "mini-game featuring Lofi" track invites: a
  tall, lanky body with a ragged fur outline, a pale face with heavy blue eyelids, a blue
  nose and wide blue lips, and blue ears, hands and feet. The 3D model, its painted face,
  its ink outline and the flat portrait are all generated in code
  ([`web/src/world/yetiParts.ts`](web/src/world/yetiParts.ts),
  [`web/src/game/face.ts`](web/src/game/face.ts)); no Lofi artwork files are used. Lofi's
  name and character belong to their owner, and use beyond this hackathon entry would need
  their permission.
