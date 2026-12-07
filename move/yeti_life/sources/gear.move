/// What a yeti wears and carries: scarves, jackets and boards.
///
/// Design notes
/// - Every scarf, jacket and board is an object of its own, a `Gear`, with an ID that anyone
///   can look up. Buying one makes a new object, and nothing else ever does.
/// - A yeti holds its gear as dynamic object fields, so each thing stays on view under its
///   own ID while the yeti has it. What a yeti holds and what it has on are also listed in
///   its `Kit`, a plain dynamic field, so that a game can read the lot in one request.
/// - A yeti holds at most one of each kind. That keeps the list short, and lets every move
///   name a thing by its kind alone.
/// - Gear is paid for in SNOW, like everything else in the game. It changes how a yeti looks
///   and what it rides, and nothing else: it earns nothing and wins nothing.
/// - Unlike a `Yeti`, a `Gear` has `store`: it is a thing that can change hands. It can be
///   sent from a yeti to its owner's wallet, from there to anyone, and handed to any yeti;
///   or one yeti can hand it straight to another. The play key may send gear to the wallet,
///   because the only place that move can send it is the owner's own address, and may hand
///   it to another yeti, as it may already send another yeti SNOW.
/// - Putting things on and taking them off costs nothing and moves nothing.
#[allow(implicit_const_copy)]
module yeti_life::gear;

use std::string::String;
use sui::dynamic_field as df;
use sui::dynamic_object_field as dof;
use sui::event;
use yeti_life::game::{Self, Yeti};

// === Errors ===

#[error]
const EUnknownGear: vector<u8> = b"There is no such scarf, jacket or board";
#[error]
const ENotUnlocked: vector<u8> = b"Your yeti's level is too low to buy that";
#[error]
const EAlreadyHave: vector<u8> = b"That yeti already has one of those";
#[error]
const ENotHeld: vector<u8> = b"Your yeti does not have one of those";
#[error]
const EUnknownSlot: vector<u8> = b"A yeti wears things at its neck and on its body, and carries a board";

// === Constants ===

// Where a thing goes: round the neck, on the body, or carried as the yeti's board.
const NECK: u8 = 0;
const BODY: u8 = 1;
const BOARD: u8 = 2;
const SLOTS: u64 = 3;

// The catalogue, by kind. Kind 0 is nothing at all. 1 to 3 are scarves (Winter, Striped,
// Aurora), 4 to 6 jackets (Puffer, Parka, Summit) and 7 to 9 boards (Pine, Powder, Aurora).
// What each one looks like, and how a board rides, is up to the client.
const SLOT: vector<u8> = vector[NECK, NECK, NECK, NECK, BODY, BODY, BODY, BOARD, BOARD, BOARD];
const COST: vector<u64> = vector[0, 50, 90, 240, 150, 320, 700, 150, 600, 1_600];
const LEVEL: vector<u64> = vector[0, 1, 1, 3, 1, 2, 4, 1, 3, 5];
const NAME: vector<vector<u8>> = vector[
    b"",
    b"Winter Scarf",
    b"Striped Scarf",
    b"Aurora Scarf",
    b"Puffer Jacket",
    b"Parka",
    b"Summit Jacket",
    b"Pine Board",
    b"Powder Board",
    b"Aurora Board",
];

// === Objects and events ===

/// A scarf, a jacket or a board. A yeti holds it, or it lies in a wallet.
public struct Gear has key, store {
    id: UID,
    kind: u8,
    name: String,
    /// The yeti it was bought for.
    made_for: ID,
    made_ms: u64,
}

/// The name a yeti's `Kit` is stored under, as a dynamic field on the `Yeti`.
public struct KitKey has copy, drop, store {}

/// The name a thing a yeti holds is stored under, as a dynamic object field on the `Yeti`.
public struct Held has copy, drop, store { kind: u8 }

/// What a yeti has with it, and which of it it has on.
public struct Kit has store {
    /// What the yeti holds, in the order it came by each thing.
    things: vector<Thing>,
    /// The kind it has on at its neck and on its body, and the board it carries. 0 is none.
    worn: vector<u8>,
}

public struct Thing has copy, drop, store {
    kind: u8,
    id: ID,
}

public struct GearBought has copy, drop {
    yeti: ID,
    gear: ID,
    kind: u8,
    price: u64,
}

/// A yeti put something on, or took off what it had on there: `kind` is then 0.
public struct GearWorn has copy, drop {
    yeti: ID,
    slot: u8,
    kind: u8,
}

/// A thing came into a yeti's keeping (`held` is true), or left it for its owner's wallet.
public struct GearMoved has copy, drop {
    yeti: ID,
    gear: ID,
    kind: u8,
    held: bool,
}

// === Player moves ===

/// Buy a scarf, a jacket or a board. The yeti puts it on, or slings it on its back, at once.
entry fun buy(yeti: &mut Yeti, kind: u8, ctx: &mut TxContext) {
    let now = game::play(yeti, ctx);
    do_buy(yeti, kind, now, ctx);
}

/// Put on something the yeti holds, in place of whatever it had on there.
entry fun wear(yeti: &mut Yeti, kind: u8, ctx: &TxContext) {
    game::play(yeti, ctx);
    do_wear(yeti, kind);
}

/// Take off whatever is worn in one place. The yeti keeps it.
entry fun take_off(yeti: &mut Yeti, slot: u8, ctx: &TxContext) {
    game::play(yeti, ctx);
    do_take_off(yeti, slot);
}

/// Send something the yeti holds to its owner's wallet. There it is the owner's to keep,
/// to send to anyone, or to hand back to a yeti with `give`.
entry fun send_home(yeti: &mut Yeti, kind: u8, ctx: &TxContext) {
    game::play(yeti, ctx);
    do_send_home(yeti, kind);
}

/// Give something this yeti holds straight to another yeti, as a present.
entry fun hand_over(yeti: &mut Yeti, to: &mut Yeti, kind: u8, ctx: &TxContext) {
    game::play(yeti, ctx);
    do_hand_over(yeti, to, kind);
}

/// Hand a thing to a yeti: your own, to bring it back from your wallet, or anyone else's,
/// as a present. It takes no permission from the yeti, which only ever gains by it.
public fun give(yeti: &mut Yeti, gear: Gear) {
    event::emit(GearMoved {
        yeti: object::id(yeti),
        gear: object::id(&gear),
        kind: gear.kind,
        held: true,
    });
    hold(yeti, gear);
}

// === Rules ===

public(package) fun do_buy(yeti: &mut Yeti, kind: u8, now: u64, ctx: &mut TxContext) {
    assert!(kind > 0 && (kind as u64) < COST.length(), EUnknownGear);
    assert!(yeti.level() >= LEVEL[kind as u64], ENotUnlocked);
    assert!(!holds(yeti, kind), EAlreadyHave);
    let price = COST[kind as u64];
    yeti.pay(price);
    let gear = Gear {
        id: object::new(ctx),
        kind,
        name: NAME[kind as u64].to_string(),
        made_for: object::id(yeti),
        made_ms: now,
    };
    event::emit(GearBought { yeti: object::id(yeti), gear: object::id(&gear), kind, price });
    hold(yeti, gear);
    do_wear(yeti, kind);
}

public(package) fun do_wear(yeti: &mut Yeti, kind: u8) {
    assert!(kind > 0 && (kind as u64) < COST.length(), EUnknownGear);
    assert!(holds(yeti, kind), ENotHeld);
    let slot = SLOT[kind as u64];
    let id = object::id(yeti);
    let on = &mut kit_mut(yeti.uid_mut()).worn[slot as u64];
    *on = kind;
    event::emit(GearWorn { yeti: id, slot, kind });
}

public(package) fun do_take_off(yeti: &mut Yeti, slot: u8) {
    assert!((slot as u64) < SLOTS, EUnknownSlot);
    let id = object::id(yeti);
    let on = &mut kit_mut(yeti.uid_mut()).worn[slot as u64];
    *on = 0;
    event::emit(GearWorn { yeti: id, slot, kind: 0 });
}

public(package) fun do_send_home(yeti: &mut Yeti, kind: u8) {
    let gear = let_go(yeti, kind);
    event::emit(GearMoved {
        yeti: object::id(yeti),
        gear: object::id(&gear),
        kind,
        held: false,
    });
    transfer::public_transfer(gear, yeti.owner());
}

public(package) fun do_hand_over(yeti: &mut Yeti, to: &mut Yeti, kind: u8) {
    let gear = let_go(yeti, kind);
    event::emit(GearMoved {
        yeti: object::id(yeti),
        gear: object::id(&gear),
        kind,
        held: false,
    });
    give(to, gear);
}

// === Internals ===

/// A yeti's kit, made empty the first time it is needed.
fun kit_mut(id: &mut UID): &mut Kit {
    if (!df::exists(id, KitKey {})) {
        df::add(id, KitKey {}, Kit { things: vector[], worn: vector[] });
    };
    let kit: &mut Kit = df::borrow_mut(id, KitKey {});
    // One entry for every place a thing can be worn, which can grow in a later upgrade.
    while (kit.worn.length() < SLOTS) kit.worn.push_back(0);
    kit
}

fun has_kit(yeti: &Yeti): bool {
    df::exists(yeti.uid(), KitKey {})
}

fun kit(yeti: &Yeti): &Kit {
    df::borrow(yeti.uid(), KitKey {})
}

/// Take a thing into a yeti's keeping.
fun hold(yeti: &mut Yeti, gear: Gear) {
    let kind = gear.kind;
    let things = &mut kit_mut(yeti.uid_mut()).things;
    assert!(!things.any!(|thing| thing.kind == kind), EAlreadyHave);
    things.push_back(Thing { kind, id: object::id(&gear) });
    dof::add(yeti.uid_mut(), Held { kind }, gear);
}

/// Take a thing out of a yeti's keeping. It cannot go on wearing what it no longer has.
fun let_go(yeti: &mut Yeti, kind: u8): Gear {
    let kit = kit_mut(yeti.uid_mut());
    let at = kit.things.find_index!(|thing| thing.kind == kind);
    assert!(at.is_some(), ENotHeld);
    kit.things.remove(at.destroy_some());
    let on = &mut kit.worn[SLOT[kind as u64] as u64];
    if (*on == kind) *on = 0;
    dof::remove(yeti.uid_mut(), Held { kind })
}

// === Views ===

/// Whether a yeti has one of a kind with it, on or not.
public fun holds(yeti: &Yeti, kind: u8): bool {
    has_kit(yeti) && kit(yeti).things.any!(|thing| thing.kind == kind)
}

/// How many things a yeti has with it.
public fun held(yeti: &Yeti): u64 {
    if (has_kit(yeti)) kit(yeti).things.length() else 0
}

/// The kind a yeti has on in one place (0 its neck, 1 its body, 2 its board), or 0 for none.
public fun wearing(yeti: &Yeti, slot: u8): u8 {
    if (!has_kit(yeti)) return 0;
    let worn = &kit(yeti).worn;
    if ((slot as u64) < worn.length()) worn[slot as u64] else 0
}

public fun kind(gear: &Gear): u8 { gear.kind }

public fun name(gear: &Gear): String { gear.name }

public fun made_for(gear: &Gear): ID { gear.made_for }

/// Where a kind is worn, and what it costs in SNOW.
public fun slot_of(kind: u8): u8 {
    assert!(kind > 0 && (kind as u64) < COST.length(), EUnknownGear);
    SLOT[kind as u64]
}

public fun cost_of(kind: u8): u64 {
    assert!(kind > 0 && (kind as u64) < COST.length(), EUnknownGear);
    COST[kind as u64]
}
