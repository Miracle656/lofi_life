/// Sparring in the ice ring: one yeti against another, over the best of three rounds.
///
/// Design notes
/// - Like a race, a bout moves no SNOW. It costs chill to start, which is charged before
///   anything a player's device has reported, and it pays nothing, so a made-up result gains
///   nothing but a number on the yeti's own record.
/// - The bout is fought on the player's device against the other yeti, which the game plays
///   as well as that yeti's level allows. The level is read here, from the chain, and sent
///   back in the event, so it cannot be talked down. The other yeti is read and never
///   written.
/// - The seed comes from on-chain randomness and decides how the other yeti fights, so no
///   two bouts go the same way and none can be rehearsed.
/// - The chain checks what it can of a result: that a bout was started, that it lasted at
///   least as long as two rounds must, and that the score is one a best of three can end on.
/// - The record is a dynamic field on the `Yeti`, made the first time it is needed, for the
///   same reason the homestead and the journal are: a published struct cannot gain fields.
module yeti_life::kombat;

use sui::dynamic_field as df;
use sui::event;
use sui::random::{Self, Random};
use yeti_life::game::{Self, Yeti};

// === Errors ===

#[error]
const ENotANeighbour: vector<u8> = b"That yeti is your own, or lives in a different town";
#[error]
const ENoBout: vector<u8> = b"There is no bout under way to finish";
#[error]
const EBadScore: vector<u8> = b"A best of three ends when one side has won two rounds";
#[error]
const ETooQuick: vector<u8> = b"Two rounds cannot be over that soon";

// === Constants ===

/// What a bout takes out of a yeti.
const BOUT_CHILL: u64 = 15;
const ROUNDS_TO_WIN: u8 = 2;
/// Two rounds, each with its count-in, cannot be done sooner than this.
const SHORTEST_BOUT_MS: u64 = 8_000;

// === Objects and events ===

/// The name a yeti's fighting record is stored under.
public struct RecordKey has copy, drop, store {}

public struct Record has store {
    bouts: u64,
    wins: u64,
    rounds_won: u64,
    rounds_lost: u64,
    /// The bout it is in the middle of, if it has started one and not finished it.
    fighting: Option<Bout>,
}

public struct Bout has copy, drop, store {
    rival: ID,
    rival_level: u64,
    seed: u32,
    started_ms: u64,
}

public struct BoutStarted has copy, drop {
    yeti: ID,
    rival: ID,
    rival_level: u64,
    seed: u32,
}

public struct BoutFinished has copy, drop {
    yeti: ID,
    rival: ID,
    won: bool,
    rounds_won: u8,
    rounds_lost: u8,
}

// === Player moves ===

/// Challenge another yeti to a bout.
entry fun start_bout(yeti: &mut Yeti, rival: &Yeti, r: &Random, ctx: &mut TxContext) {
    let now = game::play(yeti, ctx);
    let mut generator = random::new_generator(r, ctx);
    let seed = generator.generate_u32();
    do_start_bout(yeti, rival, seed, now);
}

/// Record how the bout went: the rounds this yeti won and lost.
entry fun finish_bout(yeti: &mut Yeti, rounds_won: u8, rounds_lost: u8, ctx: &TxContext) {
    let now = game::play(yeti, ctx);
    do_finish_bout(yeti, rounds_won, rounds_lost, now);
}

// === Rules ===

public(package) fun do_start_bout(yeti: &mut Yeti, rival: &Yeti, seed: u32, now: u64) {
    assert!(object::id(yeti) != object::id(rival) && yeti.town() == rival.town(), ENotANeighbour);
    yeti.use_chill(BOUT_CHILL);
    let bout = Bout { rival: object::id(rival), rival_level: rival.level(), seed, started_ms: now };
    let id = object::id(yeti);
    // Starting again abandons a bout that was never finished.
    record_mut(yeti.uid_mut()).fighting = option::some(bout);
    event::emit(BoutStarted { yeti: id, rival: bout.rival, rival_level: bout.rival_level, seed });
}

public(package) fun do_finish_bout(yeti: &mut Yeti, rounds_won: u8, rounds_lost: u8, now: u64) {
    let id = object::id(yeti);
    let record = record_mut(yeti.uid_mut());
    assert!(record.fighting.is_some(), ENoBout);
    let won = rounds_won == ROUNDS_TO_WIN && rounds_lost < ROUNDS_TO_WIN;
    let lost = rounds_lost == ROUNDS_TO_WIN && rounds_won < ROUNDS_TO_WIN;
    assert!(won || lost, EBadScore);
    let bout = record.fighting.extract();
    assert!(now >= bout.started_ms + SHORTEST_BOUT_MS, ETooQuick);
    record.bouts = record.bouts + 1;
    if (won) record.wins = record.wins + 1;
    record.rounds_won = record.rounds_won + (rounds_won as u64);
    record.rounds_lost = record.rounds_lost + (rounds_lost as u64);
    event::emit(BoutFinished { yeti: id, rival: bout.rival, won, rounds_won, rounds_lost });
}

// === Internals ===

/// A yeti's fighting record, made empty the first time it is needed.
fun record_mut(id: &mut UID): &mut Record {
    if (!df::exists(id, RecordKey {})) {
        df::add(
            id,
            RecordKey {},
            Record { bouts: 0, wins: 0, rounds_won: 0, rounds_lost: 0, fighting: option::none() },
        );
    };
    df::borrow_mut(id, RecordKey {})
}

fun has_record(yeti: &Yeti): bool {
    df::exists(yeti.uid(), RecordKey {})
}

fun record(yeti: &Yeti): &Record {
    df::borrow(yeti.uid(), RecordKey {})
}

// === Views ===

public fun bouts(yeti: &Yeti): u64 {
    if (has_record(yeti)) record(yeti).bouts else 0
}

public fun wins(yeti: &Yeti): u64 {
    if (has_record(yeti)) record(yeti).wins else 0
}

public fun is_fighting(yeti: &Yeti): bool {
    has_record(yeti) && record(yeti).fighting.is_some()
}
