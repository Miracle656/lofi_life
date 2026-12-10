/// Yeti Life: a small life sim where every action is a transaction.
///
/// You create one yeti per town and choose how it looks. A verifiable random
/// roll decides where on the mountain it was born, and that origin shapes its
/// start. You work shifts for SNOW, keep your den stocked with ice, and once a
/// week the Thaw comes: dens without enough ice melt down a tier. What you earn
/// can go into the den itself: furniture arranged inside it, and add-ons built
/// outside it where the whole town can see them.
///
/// Design notes
/// - A `Yeti` belongs to one address, its owner, and is built to be owned by a
///   passkey wallet. A passkey asks for a fingerprint or PIN on every signature,
///   which would mean a prompt for every move. So the owner can name one play
///   key that may make game moves for the yeti until a set time. The owner signs
///   to create the yeti and to approve a play key; the play key does the rest.
/// - A `Yeti` is a shared object, and every move checks that the sender is the
///   owner or the current play key. Each yeti is its own object, so players
///   still do not queue behind each other, and two quick taps can never lock a
///   yeti the way concurrent transactions on an address-owned object can.
/// - A `Yeti`'s ID is derived from `(town, owner address)`. That gives exactly
///   one yeti per address per town, and lets a client compute the ID offline.
/// - The shared `Town` is written only when you create a yeti or donate to the
///   Well. Everyday moves touch only your own yeti.
/// - SNOW is a counter inside the `Yeti`. It can only change through the
///   functions in this module: it cannot be minted by a client, bought, sold or
///   withdrawn. `Yeti` and `Gift` have no `store` ability, so neither can be
///   traded or wrapped by other packages.
/// - A `Gift` is sent to the recipient's yeti, not to their wallet, so whoever
///   may play that yeti can open it without a wallet prompt.
/// - Nothing a client reports affects the economy. Every outcome comes from the
///   rules below, the on-chain clock and on-chain randomness.
/// - Functions that use randomness are private `entry` functions, and every
///   random branch writes the same fixed-size fields, so outcomes cannot be
///   told apart (or selectively aborted) by gas cost.
/// - Building on a den came in with the first upgrade of this package. A published
///   struct cannot gain fields, so what a yeti has built is kept in a `Homestead`
///   stored as a dynamic field on the `Yeti`, made the first time it is needed.
///   Yetis created before the upgrade need no migration.
/// - A den's layout is written whole: one move sends the full arrangement and
///   pays for whatever in it is new. Furniture is owned once bought, so moving
///   it, putting it away and bringing it back out are free.
/// - Two more modules sit beside this one. `journal` records what a yeti does that moves no
///   SNOW: where it turns up, who it visits and greets, and its snowboard races. `market`
///   is an escrow for players to trade coins with each other, and never touches a yeti.
/// - `rooms` and `kombat` came after: races for several riders, and sparring in the ring.
///   `gear` is what a yeti wears and carries. A scarf, a jacket or a board is bought with
///   SNOW and is an object of its own, which can leave the yeti for its owner's wallet.
/// - The lookup tables are tiny constant vectors; copying one to index it is intended.
#[allow(implicit_const_copy)]
module yeti_life::game;

use std::string::String;
use sui::clock;
use sui::derived_object;
use sui::dynamic_field as df;
use sui::event;
use sui::package;
use sui::random::{Self, Random};
use sui::transfer::Receiving;

// === Errors ===

#[error]
const EWrongVersion: vector<u8> = b"This town was created by a different version of the game";
#[error]
const EBadTownConfig: vector<u8> = b"A town needs a week of at least one minute and a well goal above zero";
#[error]
const EBadName: vector<u8> = b"Name words must be picked from the 32-word lists";
#[error]
const EBadLook: vector<u8> = b"That fur, skin or hair choice does not exist";
#[error]
const EAlreadyCreated: vector<u8> = b"This address already has a yeti in this town";
#[error]
const ENotYourYeti: vector<u8> = b"Only this yeti's owner, or its current play key, can do that";
#[error]
const EBadSession: vector<u8> = b"A play key must last more than zero and at most 30 days";
#[error]
const EUnknownJob: vector<u8> = b"There is no such job";
#[error]
const ELevelTooLow: vector<u8> = b"Your yeti's level is too low for this job";
#[error]
const ETooWarm: vector<u8> = b"Not enough chill; let your yeti cool down first";
#[error]
const ENotEnoughSnow: vector<u8> = b"Not enough SNOW";
#[error]
const ESnackTooSoon: vector<u8> = b"Only one snow cone per day";
#[error]
const EBadAmount: vector<u8> = b"Amount is out of range";
#[error]
const ENoDen: vector<u8> = b"You need a den before you can stock ice";
#[error]
const EDenMaxed: vector<u8> = b"Your den is already a Glacier Lodge";
#[error]
const EUnknownHat: vector<u8> = b"There is no such hat";
#[error]
const ESelfGift: vector<u8> = b"You cannot send a gift to yourself";
#[error]
const EMustWorkFirst: vector<u8> = b"Work a few shifts before sending gifts";
#[error]
const EWrongTown: vector<u8> = b"This yeti lives in a different town";
#[error]
const EBadLayout: vector<u8> = b"A den's layout is four numbers for each piece of furniture";
#[error]
const ETooMuchFurniture: vector<u8> = b"A den holds at most 24 pieces of furniture";
#[error]
const EUnknownFurniture: vector<u8> = b"There is no such piece of furniture";
#[error]
const EBadPlacement: vector<u8> = b"Furniture must stand inside the den and face one of 16 directions";
#[error]
const EUnknownAddon: vector<u8> = b"There is no such add-on";
#[error]
const ENotUnlocked: vector<u8> = b"Your yeti's level is too low to buy that";

// === Constants ===

/// Goes up with every upgrade of this package. A town is moved onto the new rules with
/// `migrate`, after which older versions of this code can no longer create yetis in it
/// or take donations for it.
const VERSION: u64 = 2;

const MS_PER_WEEK: u64 = 604_800_000;
/// 1970-01-04T00:00:00Z was a Sunday, so weekly boundaries counted from here
/// fall on Sunday 00:00 UTC.
const SUNDAY_ANCHOR_MS: u64 = 259_200_000;
const MIN_WEEK_MS: u64 = 60_000;
const FIRST_WELL_GOAL: u64 = 5_000;
/// The longest a play key can be approved for: 30 days.
const MAX_SESSION_MS: u64 = 2_592_000_000;

/// Names are two indices into 32-word lists kept by the client, so there is no
/// free text to moderate and every yeti's name costs the same to store.
const NAME_WORDS: u8 = 32;
// Looks are indices into palettes kept by the client.
const FUR_COUNT: u8 = 8;
const SKIN_COUNT: u8 = 6;
const TUFT_COUNT: u8 = 4;

// Origins: where on the mountain a yeti was born.
const SUMMIT: u8 = 0;
const RIDGE: u8 = 1;
const VALLEY: u8 = 2;
const STORMBORN: u8 = 3;
// Odds out of 100: Summit 10, Ridge 45, Valley 35, Stormborn 10.
const SUMMIT_BELOW: u8 = 10;
const RIDGE_BELOW: u8 = 55;
const VALLEY_BELOW: u8 = 90;
// Starting kit, indexed by origin.
const START_SNOW: vector<u64> = vector[300, 120, 80, 40];
const START_DEN: vector<u8> = vector[2, 1, 1, 0];
const START_ICE: vector<u64> = vector[5, 3, 4, 0];

// Dens, indexed by tier: Snowbank, Snow Hut, Ice Cave, Glacier Lodge.
const MAX_DEN: u8 = 3;
const DEN_COST: vector<u64> = vector[0, 200, 900, 3_000];
const DEN_ICE_NEED: vector<u64> = vector[0, 3, 6, 10];
const DEN_MAX_CHILL: vector<u64> = vector[80, 100, 120, 150];
const ICE_PRICE: u64 = 60;
const MAX_ICE_PER_BUY: u64 = 100;

// Jobs, indexed by job: Walrus Wharf, Lofi Cafe, DeepBook Bazaar, Validator Lodge.
// Pay is `base + roll * spread / 99`, so steady jobs and risky jobs share one code path.
const JOB_COUNT: u8 = 4;
const JOB_LEVEL: vector<u64> = vector[1, 2, 3, 5];
const JOB_CHILL: vector<u64> = vector[20, 20, 25, 30];
const JOB_BASE_PAY: vector<u64> = vector[40, 20, 10, 140];
const JOB_PAY_SPREAD: vector<u64> = vector[0, 70, 160, 0];
const VALLEY_CHILL_DISCOUNT: u64 = 5;
const SHIFT_XP: u64 = 10;

const TRAIN_COST: u64 = 60;
const TRAIN_CHILL: u64 = 15;
const TRAIN_XP: u64 = 40;
const MAX_LEVEL: u64 = 20;

const SNACK_COST: u64 = 15;
const SNACK_CHILL: u64 = 30;

// Hats, indexed by hat: none, Beanie, Headphones, Goggles, Ice Crown.
const HAT_COST: vector<u64> = vector[0, 80, 250, 500, 2_500];

const MIN_SHIFTS_TO_GIFT: u64 = 3;
const EMOTE_COUNT: u8 = 8;

// Furniture, indexed by kind: Rug, Cushion, Armchair, Tea Table, Potted Pine, Lantern,
// Crate Stack, Bookshelf, Wood Stove, Snow Globe, Record Player, Fish Tank, Ice Sculpture,
// Arcade Cabinet, Telescope, Ice Throne. What each one looks like is up to the client.
const FURNITURE_COST: vector<u64> = vector[
    40, 30, 90, 80, 50, 60, 70, 120, 200, 150, 250, 300, 400, 500, 600, 1_500,
];
const FURNITURE_LEVEL: vector<u64> = vector[1, 1, 1, 1, 1, 1, 1, 2, 2, 2, 3, 3, 4, 5, 6, 8];
/// The most pieces of furniture that can be out in a den at once.
const MAX_PLACED: u64 = 24;
/// A piece stands at `(x, z)`, counted in tenths of a metre, where 128 is the middle of
/// the room. It can be no further from the middle than `ROOM_REACH`, which is just inside
/// the wall of the largest den. A smaller den simply does not show what is beyond its walls.
const ROOM_MIDDLE: u64 = 128;
const ROOM_REACH: u64 = 95;
/// A piece faces one of 16 directions.
const TURNS: u8 = 16;

// Add-ons built outside the den, one bit each, lowest bit first: Snowman, Mailbox, Woodpile,
// Door Lanterns, Flag, Chimney, Picket Fence, Pine Garden, String Lights, Frozen Fountain,
// Side Room, Lookout Tower.
const ADDON_COST: vector<u64> = vector[60, 90, 70, 80, 100, 120, 150, 180, 250, 400, 600, 1_200];
const ADDON_LEVEL: vector<u64> = vector[1, 1, 1, 1, 1, 1, 2, 2, 3, 4, 3, 5];

// Life events that can happen during a shift.
const EVENT_NONE: u8 = 0;
const EVENT_TIP: u8 = 1;
const EVENT_FISH: u8 = 2;
const EVENT_SLIP: u8 = 3;
const EVENT_SNOWBALL: u8 = 4;
const EVENT_AVALANCHE: u8 = 5;
const EVENT_AURORA: u8 = 6;
const TIP_SNOW: u64 = 25;
const FISH_CHILL: u64 = 15;
const SLIP_CHILL: u64 = 10;
const SNOWBALL_XP: u64 = 10;
const AVALANCHE_PERCENT: u64 = 15;
const AVALANCHE_MAX: u64 = 60;

// === Structs ===

/// One-time witness, used at publish to claim the `Publisher` that can set up
/// how yetis are displayed in wallets and explorers.
public struct GAME has drop {}

/// Lets the holder found new towns, for example a fast-paced one for demos.
public struct AdminCap has key, store { id: UID }

/// A shared town. Yetis are derived from its ID, and it holds the Well.
public struct Town has key {
    id: UID,
    version: u64,
    name: String,
    /// Length of one in-game week. The Thaw comes once per week.
    week_ms: u64,
    /// Weeks are counted from this timestamp.
    anchor_ms: u64,
    population: u64,
    well_goal: u64,
    well_raised: u64,
    wells_built: u64,
    snow_donated: u64,
}

/// How a yeti looks. Each value is an index into a palette kept by the client.
public struct Look has copy, drop, store {
    fur: u8,
    skin: u8,
    tuft: u8,
}

/// A key that may make game moves for a yeti until `expires_ms`.
public struct Session has copy, drop, store {
    key: address,
    expires_ms: u64,
}

/// One player's yeti. Soulbound: it has no `store`, and this module never moves it.
/// Sui allows at most 32 fields in a struct, which is why the look and the play key
/// are grouped into their own types.
public struct Yeti has key {
    id: UID,
    town: ID,
    owner: address,
    session: Session,
    name_adj: u8,
    name_noun: u8,
    look: Look,
    origin: u8,
    hat: u8,
    den: u8,
    last_event: u8,
    snow: u64,
    chill: u64,
    /// Chill has been regenerated up to this timestamp.
    chill_at_ms: u64,
    xp: u64,
    ice: u64,
    week_ms: u64,
    next_thaw_ms: u64,
    last_snack_ms: u64,
    born_ms: u64,
    streak: u64,
    best_streak: u64,
    thaws_survived: u64,
    evictions: u64,
    shifts: u64,
    earned: u64,
    gifted: u64,
    gifts_sent: u64,
    gifts_opened: u64,
    well_donated: u64,
}

/// SNOW in transit from one yeti to another. It is held by the recipient's yeti until opened.
public struct Gift has key {
    id: UID,
    from: address,
    from_adj: u8,
    from_noun: u8,
    amount: u64,
    emote: u8,
}

/// The name a yeti's `Homestead` is stored under, as a dynamic field on the `Yeti`.
public struct HomesteadKey has copy, drop, store {}

/// What a yeti has built: the furniture it owns and where each piece stands, and the
/// add-ons outside its den.
public struct Homestead has store {
    /// How many of each kind of furniture this yeti owns, whether out or put away.
    owned: vector<u8>,
    /// The furniture that is out in the den.
    placed: vector<Placed>,
    /// Add-ons this yeti has paid for, one bit each.
    addons_owned: u32,
    /// Add-ons that stand outside the den now.
    addons_shown: u32,
}

/// One piece of furniture in a den.
public struct Placed has copy, drop, store {
    kind: u8,
    x: u8,
    z: u8,
    turn: u8,
}

// === Events ===

public struct TownFounded has copy, drop {
    town: ID,
    name: String,
    week_ms: u64,
}

public struct YetiCreated has copy, drop {
    yeti: ID,
    town: ID,
    owner: address,
    origin: u8,
    name_adj: u8,
    name_noun: u8,
}

public struct SessionGranted has copy, drop {
    yeti: ID,
    key: address,
    expires_ms: u64,
}

public struct ShiftWorked has copy, drop {
    yeti: ID,
    job: u8,
    pay: u64,
    life_event: u8,
    snow: u64,
    chill: u64,
    level: u64,
}

public struct ThawSettled has copy, drop {
    yeti: ID,
    survived: u64,
    tiers_lost: u64,
    den: u8,
    streak: u64,
}

public struct DenUpgraded has copy, drop {
    yeti: ID,
    den: u8,
}

public struct GiftSent has copy, drop {
    gift: ID,
    from: address,
    to: address,
    amount: u64,
    emote: u8,
}

public struct WellDonation has copy, drop {
    town: ID,
    yeti: ID,
    amount: u64,
    well_raised: u64,
}

public struct WellBuilt has copy, drop {
    town: ID,
    wells_built: u64,
    next_goal: u64,
}

public struct DenFurnished has copy, drop {
    yeti: ID,
    pieces: u64,
    spent: u64,
}

public struct AddonsBuilt has copy, drop {
    yeti: ID,
    addons: u32,
    spent: u64,
}

// === Setup ===

fun init(otw: GAME, ctx: &mut TxContext) {
    package::claim_and_keep(otw, ctx);
    transfer::public_transfer(AdminCap { id: object::new(ctx) }, ctx.sender());
    transfer::share_object(new_town(
        b"Flurry Peak".to_string(),
        MS_PER_WEEK,
        SUNDAY_ANCHOR_MS,
        FIRST_WELL_GOAL,
        ctx,
    ));
}

/// Found another town. `week_ms` sets its pace: chill, snacks and the Thaw all scale with it.
public fun create_town(
    _: &AdminCap,
    name: String,
    week_ms: u64,
    anchor_ms: u64,
    well_goal: u64,
    ctx: &mut TxContext,
) {
    transfer::share_object(new_town(name, week_ms, anchor_ms, well_goal, ctx));
}

/// After a package upgrade, move a town onto the new version of the rules.
public fun migrate(_: &AdminCap, town: &mut Town) {
    town.version = VERSION;
}

fun new_town(
    name: String,
    week_ms: u64,
    anchor_ms: u64,
    well_goal: u64,
    ctx: &mut TxContext,
): Town {
    assert!(week_ms >= MIN_WEEK_MS && well_goal > 0, EBadTownConfig);
    let town = Town {
        id: object::new(ctx),
        version: VERSION,
        name,
        week_ms,
        anchor_ms,
        population: 0,
        well_goal,
        well_raised: 0,
        wells_built: 0,
        snow_donated: 0,
    };
    event::emit(TownFounded { town: town.id.to_inner(), name: town.name, week_ms });
    town
}

// === Creating a yeti and approving play keys ===

/// Create your yeti with the look you chose. On-chain randomness decides its origin;
/// there are no re-rolls. Pass a `session_ms` above zero to approve `session_key` as
/// the yeti's play key in the same transaction.
entry fun create(
    town: &mut Town,
    name_adj: u8,
    name_noun: u8,
    fur: u8,
    skin: u8,
    tuft: u8,
    session_key: address,
    session_ms: u64,
    r: &Random,
    ctx: &mut TxContext,
) {
    let mut generator = random::new_generator(r, ctx);
    let roll = generator.generate_u8_in_range(0, 99);
    let now = now_ms();
    let mut yeti = new_yeti(town, name_adj, name_noun, fur, skin, tuft, roll, now, ctx);
    if (session_ms > 0) grant_session(&mut yeti, session_key, session_ms, now);
    transfer::share_object(yeti);
}

/// Let `key` make game moves for this yeti for `duration_ms`. Only the owner can do this,
/// and it replaces any play key approved before.
entry fun authorize_session(yeti: &mut Yeti, key: address, duration_ms: u64, ctx: &TxContext) {
    assert!(ctx.sender() == yeti.owner, ENotYourYeti);
    grant_session(yeti, key, duration_ms, now_ms());
}

/// End the current play key's access at once. The owner or the play key itself can do this.
entry fun end_session(yeti: &mut Yeti, ctx: &TxContext) {
    let _ = authorize(yeti, ctx);
    yeti.session.expires_ms = 0;
}

// === Player moves ===
// Each move first checks that the sender is the yeti's owner or its current play key.

/// Work one shift. Risky jobs roll for pay, and any shift can trigger a life event.
entry fun work(yeti: &mut Yeti, job: u8, r: &Random, ctx: &mut TxContext) {
    let now = authorize(yeti, ctx);
    let mut generator = random::new_generator(r, ctx);
    let pay_roll = generator.generate_u8_in_range(0, 99);
    let event_roll = generator.generate_u8_in_range(0, 99);
    do_work(yeti, job, pay_roll, event_roll, now);
}

/// Study at the Move Academy: SNOW and chill in, experience out.
entry fun train(yeti: &mut Yeti, ctx: &TxContext) {
    let now = authorize(yeti, ctx);
    do_train(yeti, now);
}

/// Eat a snow cone to cool down. One per in-game day.
entry fun snack(yeti: &mut Yeti, ctx: &TxContext) {
    let now = authorize(yeti, ctx);
    do_snack(yeti, now);
}

/// Stock ice for the next Thaw.
entry fun buy_ice(yeti: &mut Yeti, blocks: u64, ctx: &TxContext) {
    let now = authorize(yeti, ctx);
    do_buy_ice(yeti, blocks, now);
}

/// Move up one den tier.
entry fun upgrade_den(yeti: &mut Yeti, ctx: &TxContext) {
    let now = authorize(yeti, ctx);
    do_upgrade_den(yeti, now);
}

/// Buy and wear a hat.
entry fun buy_hat(yeti: &mut Yeti, hat: u8, ctx: &TxContext) {
    let now = authorize(yeti, ctx);
    do_buy_hat(yeti, hat, now);
}

/// Settle any Thaws that have passed and refresh chill, without doing anything else.
entry fun check_in(yeti: &mut Yeti, ctx: &TxContext) {
    let now = authorize(yeti, ctx);
    settle(yeti, now);
}

/// Send SNOW to another player in the same town. It travels as a `Gift` held by
/// their yeti, so whoever may play that yeti can open it.
entry fun send_gift(
    yeti: &mut Yeti,
    recipient: address,
    amount: u64,
    emote: u8,
    ctx: &mut TxContext,
) {
    let now = authorize(yeti, ctx);
    let gift = do_send_gift(yeti, recipient, amount, emote, now, ctx);
    transfer::transfer(gift, derived_object::derive_address(yeti.town, recipient));
}

/// Open a gift that was sent to this yeti.
entry fun open_gift(yeti: &mut Yeti, gift: Receiving<Gift>, ctx: &TxContext) {
    let now = authorize(yeti, ctx);
    let gift = transfer::receive(&mut yeti.id, gift);
    do_open_gift(yeti, gift, now);
}

/// Give SNOW to the town Well. Donated SNOW is gone for good, which is what
/// makes it an honest measure of generosity.
entry fun donate(town: &mut Town, yeti: &mut Yeti, amount: u64, ctx: &TxContext) {
    let now = authorize(yeti, ctx);
    do_donate(town, yeti, amount, now);
}

/// Arrange the furniture in your den. `layout` is the whole arrangement, four bytes for
/// each piece: its kind, where it stands (`x`, then `z`) and which way it faces. Pieces
/// you do not own yet are bought as part of the move. Pieces left out are put away, and
/// cost nothing to bring back.
entry fun furnish(yeti: &mut Yeti, layout: vector<u8>, ctx: &TxContext) {
    let now = authorize(yeti, ctx);
    do_furnish(yeti, layout, now);
}

/// Choose which add-ons stand outside your den, as one bit each. Add-ons you do not own
/// yet are bought as part of the move. Taking one down and putting it back up are free.
entry fun build(yeti: &mut Yeti, addons: u32, ctx: &TxContext) {
    let now = authorize(yeti, ctx);
    do_build(yeti, addons, now);
}

// === Rules ===
// Each rule takes the current time (and any random rolls) as plain arguments,
// so the tests can drive every branch deterministically.

public(package) fun new_yeti(
    town: &mut Town,
    name_adj: u8,
    name_noun: u8,
    fur: u8,
    skin: u8,
    tuft: u8,
    roll: u8,
    now: u64,
    ctx: &mut TxContext,
): Yeti {
    assert!(town.version == VERSION, EWrongVersion);
    assert!(name_adj < NAME_WORDS && name_noun < NAME_WORDS, EBadName);
    assert!(fur < FUR_COUNT && skin < SKIN_COUNT && tuft < TUFT_COUNT, EBadLook);
    let owner = ctx.sender();
    assert!(!derived_object::exists(&town.id, owner), EAlreadyCreated);

    let origin = origin_from_roll(roll);
    let den = START_DEN[origin as u64];
    town.population = town.population + 1;

    let yeti = Yeti {
        id: derived_object::claim(&mut town.id, owner),
        town: town.id.to_inner(),
        owner,
        // No play key yet: the zero address never signs anything.
        session: Session { key: @0x0, expires_ms: 0 },
        name_adj,
        name_noun,
        look: Look { fur, skin, tuft },
        origin,
        hat: 0,
        den,
        last_event: EVENT_NONE,
        snow: START_SNOW[origin as u64],
        chill: DEN_MAX_CHILL[den as u64],
        chill_at_ms: now,
        xp: 0,
        ice: START_ICE[origin as u64],
        week_ms: town.week_ms,
        // Skip a Thaw that is less than half a week away, so nobody starts straight into one.
        next_thaw_ms: next_boundary_after(town.anchor_ms, town.week_ms, now + town.week_ms / 2),
        last_snack_ms: 0,
        born_ms: now,
        streak: 0,
        best_streak: 0,
        thaws_survived: 0,
        evictions: 0,
        shifts: 0,
        earned: 0,
        gifted: 0,
        gifts_sent: 0,
        gifts_opened: 0,
        well_donated: 0,
    };
    event::emit(YetiCreated {
        yeti: yeti.id.to_inner(),
        town: yeti.town,
        owner,
        origin,
        name_adj,
        name_noun,
    });
    yeti
}

public(package) fun grant_session(yeti: &mut Yeti, key: address, duration_ms: u64, now: u64) {
    assert!(duration_ms > 0 && duration_ms <= MAX_SESSION_MS, EBadSession);
    yeti.session = Session { key, expires_ms: now + duration_ms };
    event::emit(SessionGranted {
        yeti: yeti.id.to_inner(),
        key,
        expires_ms: yeti.session.expires_ms,
    });
}

public(package) fun do_work(yeti: &mut Yeti, job: u8, pay_roll: u8, event_roll: u8, now: u64) {
    assert!(job < JOB_COUNT, EUnknownJob);
    settle(yeti, now);

    let level = level_of(yeti.xp);
    assert!(level >= JOB_LEVEL[job as u64], ELevelTooLow);

    let mut cost = JOB_CHILL[job as u64];
    if (yeti.origin == VALLEY) cost = cost - VALLEY_CHILL_DISCOUNT;
    assert!(yeti.chill >= cost, ETooWarm);
    yeti.chill = yeti.chill - cost;

    let base = JOB_BASE_PAY[job as u64] + (pay_roll as u64) * JOB_PAY_SPREAD[job as u64] / 99;
    let pay = base * (10 + level) / 10;
    yeti.snow = yeti.snow + pay;
    yeti.earned = yeti.earned + pay;
    yeti.shifts = yeti.shifts + 1;
    yeti.xp = yeti.xp + SHIFT_XP;

    let life_event = apply_life_event(yeti, event_roll);
    event::emit(ShiftWorked {
        yeti: yeti.id.to_inner(),
        job,
        pay,
        life_event,
        snow: yeti.snow,
        chill: yeti.chill,
        level: level_of(yeti.xp),
    });
}

public(package) fun do_train(yeti: &mut Yeti, now: u64) {
    settle(yeti, now);
    assert!(yeti.chill >= TRAIN_CHILL, ETooWarm);
    spend(yeti, TRAIN_COST);
    yeti.chill = yeti.chill - TRAIN_CHILL;
    yeti.xp = yeti.xp + TRAIN_XP;
}

public(package) fun do_snack(yeti: &mut Yeti, now: u64) {
    settle(yeti, now);
    assert!(
        yeti.last_snack_ms == 0 || now >= yeti.last_snack_ms + yeti.week_ms / 7,
        ESnackTooSoon,
    );
    spend(yeti, SNACK_COST);
    yeti.last_snack_ms = now;
    yeti.chill = (yeti.chill + SNACK_CHILL).min(max_chill(yeti));
}

public(package) fun do_buy_ice(yeti: &mut Yeti, blocks: u64, now: u64) {
    settle(yeti, now);
    assert!(yeti.den > 0, ENoDen);
    assert!(blocks > 0 && blocks <= MAX_ICE_PER_BUY, EBadAmount);
    spend(yeti, blocks * ICE_PRICE);
    yeti.ice = yeti.ice + blocks;
}

public(package) fun do_upgrade_den(yeti: &mut Yeti, now: u64) {
    settle(yeti, now);
    assert!(yeti.den < MAX_DEN, EDenMaxed);
    let next = yeti.den + 1;
    spend(yeti, DEN_COST[next as u64]);
    yeti.den = next;
    event::emit(DenUpgraded { yeti: yeti.id.to_inner(), den: next });
}

public(package) fun do_buy_hat(yeti: &mut Yeti, hat: u8, now: u64) {
    settle(yeti, now);
    assert!(hat > 0 && (hat as u64) < HAT_COST.length(), EUnknownHat);
    spend(yeti, HAT_COST[hat as u64]);
    yeti.hat = hat;
}

public(package) fun do_send_gift(
    yeti: &mut Yeti,
    recipient: address,
    amount: u64,
    emote: u8,
    now: u64,
    ctx: &mut TxContext,
): Gift {
    settle(yeti, now);
    assert!(recipient != yeti.owner, ESelfGift);
    assert!(yeti.shifts >= MIN_SHIFTS_TO_GIFT, EMustWorkFirst);
    assert!(amount > 0 && emote < EMOTE_COUNT, EBadAmount);
    spend(yeti, amount);
    yeti.gifted = yeti.gifted + amount;
    yeti.gifts_sent = yeti.gifts_sent + 1;

    let gift = Gift {
        id: object::new(ctx),
        from: yeti.owner,
        from_adj: yeti.name_adj,
        from_noun: yeti.name_noun,
        amount,
        emote,
    };
    event::emit(GiftSent {
        gift: gift.id.to_inner(),
        from: yeti.owner,
        to: recipient,
        amount,
        emote,
    });
    gift
}

public(package) fun do_open_gift(yeti: &mut Yeti, gift: Gift, now: u64) {
    settle(yeti, now);
    let Gift { id, amount, .. } = gift;
    id.delete();
    yeti.snow = yeti.snow + amount;
    yeti.gifts_opened = yeti.gifts_opened + 1;
}

public(package) fun do_donate(town: &mut Town, yeti: &mut Yeti, amount: u64, now: u64) {
    assert!(town.version == VERSION, EWrongVersion);
    assert!(yeti.town == town.id.to_inner(), EWrongTown);
    assert!(amount > 0, EBadAmount);
    settle(yeti, now);
    spend(yeti, amount);
    yeti.well_donated = yeti.well_donated + amount;
    town.snow_donated = town.snow_donated + amount;
    town.well_raised = town.well_raised + amount;
    event::emit(WellDonation {
        town: town.id.to_inner(),
        yeti: yeti.id.to_inner(),
        amount,
        well_raised: town.well_raised,
    });

    // A large donation can finish more than one well.
    while (town.well_raised >= town.well_goal) {
        town.well_raised = town.well_raised - town.well_goal;
        town.wells_built = town.wells_built + 1;
        town.well_goal = town.well_goal * 3 / 2;
        event::emit(WellBuilt {
            town: town.id.to_inner(),
            wells_built: town.wells_built,
            next_goal: town.well_goal,
        });
    };
}

public(package) fun do_furnish(yeti: &mut Yeti, layout: vector<u8>, now: u64) {
    settle(yeti, now);
    assert!(layout.length() % 4 == 0, EBadLayout);
    let pieces = layout.length() / 4;
    assert!(pieces <= MAX_PLACED, ETooMuchFurniture);

    let kinds = FURNITURE_COST.length();
    let mut placed = vector[];
    let mut wanted = vector::tabulate!(kinds, |_| 0u8);
    pieces.do!(|piece| {
        let kind = layout[piece * 4];
        let x = layout[piece * 4 + 1];
        let z = layout[piece * 4 + 2];
        let turn = layout[piece * 4 + 3];
        assert!((kind as u64) < kinds, EUnknownFurniture);
        assert!(turn < TURNS && fits_in_room(x, z), EBadPlacement);
        let count = &mut wanted[kind as u64];
        *count = *count + 1;
        placed.push_back(Placed { kind, x, z, turn });
    });

    // Pay for whatever the layout uses beyond what the yeti already owns.
    let level = level_of(yeti.xp);
    let home = homestead_mut(&mut yeti.id);
    let mut cost = 0;
    kinds.do!(|kind| {
        let owned = &mut home.owned[kind];
        if (wanted[kind] > *owned) {
            assert!(level >= FURNITURE_LEVEL[kind], ENotUnlocked);
            cost = cost + ((wanted[kind] - *owned) as u64) * FURNITURE_COST[kind];
            *owned = wanted[kind];
        };
    });
    home.placed = placed;
    spend(yeti, cost);
    event::emit(DenFurnished { yeti: yeti.id.to_inner(), pieces, spent: cost });
}

public(package) fun do_build(yeti: &mut Yeti, addons: u32, now: u64) {
    settle(yeti, now);
    let kinds = ADDON_COST.length();
    assert!((addons as u64) >> (kinds as u8) == 0, EUnknownAddon);

    let level = level_of(yeti.xp);
    let home = homestead_mut(&mut yeti.id);
    let mut cost = 0;
    kinds.do!(|kind| {
        let bit = 1u32 << (kind as u8);
        if ((addons & bit) != 0 && (home.addons_owned & bit) == 0) {
            assert!(level >= ADDON_LEVEL[kind], ENotUnlocked);
            cost = cost + ADDON_COST[kind];
        };
    });
    home.addons_owned = home.addons_owned | addons;
    home.addons_shown = addons;
    spend(yeti, cost);
    event::emit(AddonsBuilt { yeti: yeti.id.to_inner(), addons, spent: cost });
}

/// Bring a yeti up to date: apply every Thaw that has passed, then regenerate chill.
public(package) fun settle(yeti: &mut Yeti, now: u64) {
    settle_thaws(yeti, now);
    refresh_chill(yeti, now);
}

// === Internals ===

fun now_ms(): u64 {
    clock::borrow().timestamp_ms()
}

/// Check that the sender may play this yeti, and return the current time.
fun authorize(yeti: &Yeti, ctx: &TxContext): u64 {
    let now = now_ms();
    assert!(may_play(yeti, ctx.sender(), now), ENotYourYeti);
    now
}

fun origin_from_roll(roll: u8): u8 {
    if (roll < SUMMIT_BELOW) SUMMIT
    else if (roll < RIDGE_BELOW) RIDGE
    else if (roll < VALLEY_BELOW) VALLEY
    else STORMBORN
}

/// The first weekly boundary strictly after `t`.
fun next_boundary_after(anchor_ms: u64, week_ms: u64, t: u64): u64 {
    if (t < anchor_ms) return anchor_ms;
    anchor_ms + ((t - anchor_ms) / week_ms + 1) * week_ms
}

fun spend(yeti: &mut Yeti, amount: u64) {
    assert!(yeti.snow >= amount, ENotEnoughSnow);
    yeti.snow = yeti.snow - amount;
}

/// A yeti's homestead, made empty the first time it is needed.
fun homestead_mut(id: &mut UID): &mut Homestead {
    if (!df::exists(id, HomesteadKey {})) {
        df::add(
            id,
            HomesteadKey {},
            Homestead { owned: vector[], placed: vector[], addons_owned: 0, addons_shown: 0 },
        );
    };
    let home: &mut Homestead = df::borrow_mut(id, HomesteadKey {});
    // One count for every kind in the catalogue, which can grow in a later upgrade.
    while (home.owned.length() < FURNITURE_COST.length()) home.owned.push_back(0);
    home
}

/// Whether a spot is inside the largest room a den can have.
fun fits_in_room(x: u8, z: u8): bool {
    let dx = (x as u64).diff(ROOM_MIDDLE);
    let dz = (z as u64).diff(ROOM_MIDDLE);
    dx * dx + dz * dz <= ROOM_REACH * ROOM_REACH
}

fun max_chill(yeti: &Yeti): u64 {
    DEN_MAX_CHILL[yeti.den as u64]
}

/// Ice a den burns through at each Thaw. It is colder at the summit and warmer in the valley.
fun ice_need(den: u8, origin: u8): u64 {
    if (den == 0) return 0;
    let base = DEN_ICE_NEED[den as u64];
    if (origin == SUMMIT) base - 1
    else if (origin == VALLEY) base + 1
    else base
}

/// Apply every Thaw between the yeti's last settlement and `now`, in constant time.
/// While there is enough ice, each Thaw burns it and extends the streak. The first
/// Thaw without enough ice melts the rest and drops the den a tier, and each Thaw
/// after that drops another, down to the Snowbank.
fun settle_thaws(yeti: &mut Yeti, now: u64) {
    if (now < yeti.next_thaw_ms) return;
    let mut missed = (now - yeti.next_thaw_ms) / yeti.week_ms + 1;
    yeti.next_thaw_ms = yeti.next_thaw_ms + missed * yeti.week_ms;
    if (yeti.den == 0) return;

    let need = ice_need(yeti.den, yeti.origin);
    let survived = missed.min(yeti.ice / need);
    yeti.ice = yeti.ice - survived * need;
    yeti.streak = yeti.streak + survived;
    yeti.best_streak = yeti.best_streak.max(yeti.streak);
    yeti.thaws_survived = yeti.thaws_survived + survived;
    missed = missed - survived;

    let tiers_lost = missed.min(yeti.den as u64);
    if (tiers_lost > 0) {
        yeti.den = yeti.den - (tiers_lost as u8);
        yeti.ice = 0;
        yeti.streak = 0;
        yeti.evictions = yeti.evictions + tiers_lost;
    };
    event::emit(ThawSettled {
        yeti: yeti.id.to_inner(),
        survived,
        tiers_lost,
        den: yeti.den,
        streak: yeti.streak,
    });
}

/// Chill comes back at 100 points per third of an in-game day (8 hours when a
/// week is 7 days), up to the den's cap. Leftover time carries over, so
/// checking in often never loses regeneration.
fun refresh_chill(yeti: &mut Yeti, now: u64) {
    let max = max_chill(yeti);
    if (yeti.chill >= max) {
        yeti.chill_at_ms = now;
        return
    };
    let per_hundred_ms = yeti.week_ms / 21;
    let gained = (now - yeti.chill_at_ms) * 100 / per_hundred_ms;
    if (gained == 0) return;
    if (yeti.chill + gained >= max) {
        yeti.chill = max;
        yeti.chill_at_ms = now;
    } else {
        yeti.chill = yeti.chill + gained;
        yeti.chill_at_ms = yeti.chill_at_ms + gained * per_hundred_ms / 100;
    }
}

/// Roll a life event after a shift. Stormborn yetis shrug off the bad ones.
fun apply_life_event(yeti: &mut Yeti, roll: u8): u8 {
    let mut kind = if (roll < 65) EVENT_NONE
    else if (roll < 77) EVENT_TIP
    else if (roll < 85) EVENT_FISH
    else if (roll < 91) EVENT_SLIP
    else if (roll < 96) EVENT_SNOWBALL
    else if (roll < 98) EVENT_AVALANCHE
    else EVENT_AURORA;
    if (yeti.origin == STORMBORN && (kind == EVENT_SLIP || kind == EVENT_AVALANCHE)) {
        kind = EVENT_NONE;
    };

    let max = max_chill(yeti);
    if (kind == EVENT_TIP) {
        yeti.snow = yeti.snow + TIP_SNOW;
        yeti.earned = yeti.earned + TIP_SNOW;
    } else if (kind == EVENT_FISH) {
        yeti.chill = (yeti.chill + FISH_CHILL).min(max.max(yeti.chill));
    } else if (kind == EVENT_SLIP) {
        yeti.chill = yeti.chill - SLIP_CHILL.min(yeti.chill);
    } else if (kind == EVENT_SNOWBALL) {
        yeti.xp = yeti.xp + SNOWBALL_XP;
    } else if (kind == EVENT_AVALANCHE) {
        let loss = (yeti.snow * AVALANCHE_PERCENT / 100).min(AVALANCHE_MAX);
        yeti.snow = yeti.snow - loss;
    } else if (kind == EVENT_AURORA) {
        yeti.chill = yeti.chill.max(max);
    };
    yeti.last_event = kind;
    kind
}

// === Views ===

/// Whether `who` may make game moves for this yeti at time `now`.
public fun may_play(yeti: &Yeti, who: address, now: u64): bool {
    who == yeti.owner || (who == yeti.session.key && now < yeti.session.expires_ms)
}

/// Level for a given amount of experience. Level `n` starts at `30 * n * (n - 1)` XP.
public fun level_of(xp: u64): u64 {
    let mut level = 1;
    while (level < MAX_LEVEL && xp >= 30 * (level + 1) * level) level = level + 1;
    level
}

public fun level(yeti: &Yeti): u64 { level_of(yeti.xp) }

public fun owner(yeti: &Yeti): address { yeti.owner }

public fun town(yeti: &Yeti): ID { yeti.town }

public fun session_key(yeti: &Yeti): address { yeti.session.key }

public fun session_expires_ms(yeti: &Yeti): u64 { yeti.session.expires_ms }

public fun fur(yeti: &Yeti): u8 { yeti.look.fur }

public fun skin(yeti: &Yeti): u8 { yeti.look.skin }

public fun tuft(yeti: &Yeti): u8 { yeti.look.tuft }

public fun origin(yeti: &Yeti): u8 { yeti.origin }

public fun hat(yeti: &Yeti): u8 { yeti.hat }

public fun den(yeti: &Yeti): u8 { yeti.den }

public fun last_event(yeti: &Yeti): u8 { yeti.last_event }

public fun snow(yeti: &Yeti): u64 { yeti.snow }

public fun chill(yeti: &Yeti): u64 { yeti.chill }

public fun xp(yeti: &Yeti): u64 { yeti.xp }

public fun ice(yeti: &Yeti): u64 { yeti.ice }

public fun next_thaw_ms(yeti: &Yeti): u64 { yeti.next_thaw_ms }

public fun streak(yeti: &Yeti): u64 { yeti.streak }

public fun best_streak(yeti: &Yeti): u64 { yeti.best_streak }

public fun evictions(yeti: &Yeti): u64 { yeti.evictions }

public fun shifts(yeti: &Yeti): u64 { yeti.shifts }

public fun earned(yeti: &Yeti): u64 { yeti.earned }

public fun gifted(yeti: &Yeti): u64 { yeti.gifted }

public fun well_donated(yeti: &Yeti): u64 { yeti.well_donated }

public fun gifts_sent(yeti: &Yeti): u64 { yeti.gifts_sent }

/// When the yeti last had a snow cone. Zero if it never has.
public fun last_snack_ms(yeti: &Yeti): u64 { yeti.last_snack_ms }

/// Ice this yeti's den will burn at the next Thaw.
public fun ice_needed(yeti: &Yeti): u64 { ice_need(yeti.den, yeti.origin) }

/// How many of a kind of furniture this yeti owns, out in the den or put away.
public fun furniture_owned(yeti: &Yeti, kind: u8): u8 {
    if (!df::exists(&yeti.id, HomesteadKey {})) return 0;
    let home: &Homestead = df::borrow(&yeti.id, HomesteadKey {});
    if ((kind as u64) < home.owned.length()) home.owned[kind as u64] else 0
}

/// How many pieces of furniture are out in this yeti's den.
public fun furniture_placed(yeti: &Yeti): u64 {
    if (!df::exists(&yeti.id, HomesteadKey {})) return 0;
    let home: &Homestead = df::borrow(&yeti.id, HomesteadKey {});
    home.placed.length()
}

/// One piece of furniture in this yeti's den: its kind, `x`, `z` and which way it faces.
public fun furniture_at(yeti: &Yeti, index: u64): (u8, u8, u8, u8) {
    let home: &Homestead = df::borrow(&yeti.id, HomesteadKey {});
    let piece = &home.placed[index];
    (piece.kind, piece.x, piece.z, piece.turn)
}

/// The add-ons standing outside this yeti's den, one bit each.
public fun addons(yeti: &Yeti): u32 {
    if (!df::exists(&yeti.id, HomesteadKey {})) return 0;
    let home: &Homestead = df::borrow(&yeti.id, HomesteadKey {});
    home.addons_shown
}

/// The add-ons this yeti has paid for, standing or not, one bit each.
public fun addons_owned(yeti: &Yeti): u32 {
    if (!df::exists(&yeti.id, HomesteadKey {})) return 0;
    let home: &Homestead = df::borrow(&yeti.id, HomesteadKey {});
    home.addons_owned
}

public fun gift_amount(gift: &Gift): u64 { gift.amount }

public fun population(town: &Town): u64 { town.population }

public fun week_ms(town: &Town): u64 { town.week_ms }

public fun well_goal(town: &Town): u64 { town.well_goal }

public fun well_raised(town: &Town): u64 { town.well_raised }

public fun wells_built(town: &Town): u64 { town.wells_built }

// === For the other modules of this package ===

/// Check that the sender may play this yeti, bring the yeti up to date, and return the
/// time. Every move another module makes on a yeti's behalf starts here.
public(package) fun play(yeti: &mut Yeti, ctx: &TxContext): u64 {
    let now = authorize(yeti, ctx);
    settle(yeti, now);
    now
}

/// Take chill from a yeti that has enough of it.
public(package) fun use_chill(yeti: &mut Yeti, amount: u64) {
    assert!(yeti.chill >= amount, ETooWarm);
    yeti.chill = yeti.chill - amount;
}

/// Take SNOW from a yeti that has enough of it, for something another module sells.
public(package) fun pay(yeti: &mut Yeti, amount: u64) {
    spend(yeti, amount);
}

/// Give a yeti experience and SNOW it has earned in another module, such as for a quest.
public(package) fun reward(yeti: &mut Yeti, xp: u64, snow: u64) {
    yeti.xp = yeti.xp + xp;
    yeti.snow = yeti.snow + snow;
    yeti.earned = yeti.earned + snow;
}

/// Other modules keep what they know about a yeti as dynamic fields on it.
public(package) fun uid(yeti: &Yeti): &UID { &yeti.id }

public(package) fun uid_mut(yeti: &mut Yeti): &mut UID { &mut yeti.id }

// === Test helpers ===

#[test_only]
public fun init_for_testing(ctx: &mut TxContext) {
    init(GAME {}, ctx);
}

#[test_only]
public fun new_town_for_testing(week_ms: u64, anchor_ms: u64, well_goal: u64, ctx: &mut TxContext): Town {
    new_town(b"Test Town".to_string(), week_ms, anchor_ms, well_goal, ctx)
}

#[test_only]
public fun set_snow_for_testing(yeti: &mut Yeti, snow: u64) {
    yeti.snow = snow;
}

#[test_only]
public fun set_xp_for_testing(yeti: &mut Yeti, xp: u64) {
    yeti.xp = xp;
}

#[test_only]
public fun refill_chill_for_testing(yeti: &mut Yeti) {
    yeti.chill = max_chill(yeti);
}

#[test_only]
public fun deliver_for_testing(gift: Gift, recipient: address) {
    transfer::transfer(gift, recipient);
}

#[test_only]
/// The same steps as `open_gift`, with the time passed in.
public fun receive_gift_for_testing(yeti: &mut Yeti, gift: Receiving<Gift>, now: u64) {
    let gift = transfer::receive(&mut yeti.id, gift);
    do_open_gift(yeti, gift, now);
}

#[test_only]
public fun share_yeti_for_testing(yeti: Yeti) {
    transfer::share_object(yeti);
}

#[test_only]
public fun destroy_yeti_for_testing(yeti: Yeti) {
    let Yeti { id, .. } = yeti;
    id.delete();
}

#[test_only]
public fun destroy_town_for_testing(town: Town) {
    let Town { id, .. } = town;
    id.delete();
}
