/// What a yeti gets up to that leaves a mark but moves no SNOW: where it has turned up,
/// whose den it has called at, who it has stopped to talk to, and its snowboard races.
///
/// Design notes
/// - None of this touches the economy. The one cost is the chill a race takes, and that is
///   charged when the race starts, before anything a player's device has reported.
/// - A race's course comes from on-chain randomness, drawn when the race starts, so it
///   cannot be chosen or practised beforehand.
/// - A finish time is reported by the player's device. The chain cannot watch a race, so
///   it checks only what it can: that the race was started, and that at least the claimed
///   time has really passed since. A time is a record, not a prize: nothing is paid for it.
/// - Calling at a den or greeting a yeti writes only to the caller's own journal. The other
///   yeti is read and never written; its player learns of the call from the event.
/// - The journal is a dynamic field on the `Yeti`, made the first time it is needed, for the
///   same reason the homestead is: a published struct cannot gain fields.
module yeti_life::journal;

use sui::dynamic_field as df;
use sui::event;
use sui::random::{Self, Random};
use yeti_life::game::{Self, Yeti};

// === Errors ===

#[error]
const EUnknownPlace: vector<u8> = b"There is no such place to arrive at";
#[error]
const ENotANeighbour: vector<u8> = b"That yeti is your own, or lives in a different town";
#[error]
const ENoRace: vector<u8> = b"There is no race under way to finish";
#[error]
const EImpossibleTime: vector<u8> = b"Nobody gets down the hill that fast";
#[error]
const ETimeNotPassed: vector<u8> = b"That much time has not passed since the race began";

// === Constants ===

// Where a yeti can be. 0 is the town square and 1 to 8 are the places round it, in the
// order the client lists them: Well, Post, Academy, Lodge, Cafe, Bazaar, Market, Wharf.
// 9 is at home, 10 is calling at another den, and 11 is out on the hill.
const VISITING: u8 = 10;
const ON_THE_HILL: u8 = 11;
const PLACE_COUNT: u8 = 12;

/// What it takes out of a yeti to race.
const RACE_CHILL: u64 = 10;
/// No run down the hill takes less than this.
const FASTEST_RUN_MS: u64 = 25_000;

// === Structs ===

/// The name a yeti's `Journal` is stored under, as a dynamic field on the `Yeti`.
public struct JournalKey has copy, drop, store {}

public struct Journal has store {
    /// Where the yeti was last seen.
    place: u8,
    /// Whose den it is in, while it is calling on one.
    host: Option<ID>,
    since_ms: u64,
    /// Dens called at, and yetis stopped for a chat.
    visits: u64,
    greetings: u64,
    /// The race it has set off on and not yet finished.
    racing: Option<Run>,
    races: u64,
    wins: u64,
    /// Its quickest run. Zero until it has finished one.
    best_ms: u64,
}

/// A race under way: who it is against, and the course the chain drew for it.
public struct Run has copy, drop, store {
    rival: ID,
    rival_level: u64,
    seed: u32,
    started_ms: u64,
}

// === Events ===

public struct Arrived has copy, drop {
    yeti: ID,
    place: u8,
}

public struct Visited has copy, drop {
    guest: ID,
    host: ID,
}

public struct Greeted has copy, drop {
    from: ID,
    to: ID,
}

public struct RaceStarted has copy, drop {
    yeti: ID,
    rival: ID,
    rival_level: u64,
    seed: u32,
}

public struct RaceFinished has copy, drop {
    yeti: ID,
    rival: ID,
    time_ms: u64,
    /// Zero if the rival had not reached the bottom.
    rival_time_ms: u64,
    won: bool,
    gates: u8,
    crashes: u8,
    seed: u32,
}

// === Player moves ===

/// Turn up somewhere in town, at home, or out on the hill.
entry fun arrive(yeti: &mut Yeti, place: u8, ctx: &TxContext) {
    let now = game::play(yeti, ctx);
    do_arrive(yeti, place, now);
}

/// Call at another yeti's den.
entry fun visit(yeti: &mut Yeti, host: &Yeti, ctx: &TxContext) {
    let now = game::play(yeti, ctx);
    do_visit(yeti, host, now);
}

/// Stop another yeti for a chat.
entry fun greet(yeti: &mut Yeti, other: &Yeti, ctx: &TxContext) {
    game::play(yeti, ctx);
    do_greet(yeti, other);
}

/// Challenge another yeti to a snowboard race. The chain draws the course.
entry fun start_race(yeti: &mut Yeti, rival: &Yeti, r: &Random, ctx: &mut TxContext) {
    let now = game::play(yeti, ctx);
    let mut generator = random::new_generator(r, ctx);
    let seed = generator.generate_u32();
    do_start_race(yeti, rival, seed, now);
}

/// Record how the race went. `rival_time_ms` is zero if the rival had not finished.
entry fun finish_race(
    yeti: &mut Yeti,
    time_ms: u64,
    rival_time_ms: u64,
    gates: u8,
    crashes: u8,
    ctx: &TxContext,
) {
    let now = game::play(yeti, ctx);
    do_finish_race(yeti, time_ms, rival_time_ms, gates, crashes, now);
}

// === Rules ===
// As in the game module, each rule takes the time and any random roll as plain arguments,
// so the tests can drive it.

public(package) fun do_arrive(yeti: &mut Yeti, place: u8, now: u64) {
    // A yeti is only ever visiting through `visit`, which says whose den it is in.
    assert!(place < PLACE_COUNT && place != VISITING, EUnknownPlace);
    let id = object::id(yeti);
    let journal = journal_mut(yeti.uid_mut());
    journal.place = place;
    journal.host = option::none();
    journal.since_ms = now;
    event::emit(Arrived { yeti: id, place });
}

public(package) fun do_visit(yeti: &mut Yeti, host: &Yeti, now: u64) {
    neighbours(yeti, host);
    let guest = object::id(yeti);
    let journal = journal_mut(yeti.uid_mut());
    journal.place = VISITING;
    journal.host = option::some(object::id(host));
    journal.since_ms = now;
    journal.visits = journal.visits + 1;
    event::emit(Visited { guest, host: object::id(host) });
}

public(package) fun do_greet(yeti: &mut Yeti, other: &Yeti) {
    neighbours(yeti, other);
    let from = object::id(yeti);
    let journal = journal_mut(yeti.uid_mut());
    journal.greetings = journal.greetings + 1;
    event::emit(Greeted { from, to: object::id(other) });
}

public(package) fun do_start_race(yeti: &mut Yeti, rival: &Yeti, seed: u32, now: u64) {
    neighbours(yeti, rival);
    yeti.use_chill(RACE_CHILL);
    let run = Run { rival: object::id(rival), rival_level: rival.level(), seed, started_ms: now };
    let id = object::id(yeti);
    let journal = journal_mut(yeti.uid_mut());
    // Setting off again abandons a race that was never finished.
    journal.racing = option::some(run);
    journal.place = ON_THE_HILL;
    journal.host = option::none();
    journal.since_ms = now;
    event::emit(RaceStarted { yeti: id, rival: run.rival, rival_level: run.rival_level, seed });
}

public(package) fun do_finish_race(
    yeti: &mut Yeti,
    time_ms: u64,
    rival_time_ms: u64,
    gates: u8,
    crashes: u8,
    now: u64,
) {
    let id = object::id(yeti);
    let journal = journal_mut(yeti.uid_mut());
    assert!(journal.racing.is_some(), ENoRace);
    let run = journal.racing.extract();
    assert!(time_ms >= FASTEST_RUN_MS, EImpossibleTime);
    assert!(now >= run.started_ms + time_ms, ETimeNotPassed);

    let won = rival_time_ms == 0 || time_ms <= rival_time_ms;
    journal.races = journal.races + 1;
    if (won) journal.wins = journal.wins + 1;
    if (journal.best_ms == 0 || time_ms < journal.best_ms) journal.best_ms = time_ms;
    event::emit(RaceFinished {
        yeti: id,
        rival: run.rival,
        time_ms,
        rival_time_ms,
        won,
        gates,
        crashes,
        seed: run.seed,
    });
}

/// A run made in a race room goes on the same record as a race against one yeti.
public(package) fun note_run(yeti: &mut Yeti, time_ms: u64, won: bool) {
    let journal = journal_mut(yeti.uid_mut());
    journal.races = journal.races + 1;
    if (won) journal.wins = journal.wins + 1;
    if (journal.best_ms == 0 || time_ms < journal.best_ms) journal.best_ms = time_ms;
}

// === Internals ===

/// Two different yetis of the same town.
fun neighbours(yeti: &Yeti, other: &Yeti) {
    assert!(object::id(yeti) != object::id(other) && yeti.town() == other.town(), ENotANeighbour);
}

/// A yeti's journal, made empty the first time it is needed.
fun journal_mut(id: &mut UID): &mut Journal {
    if (!df::exists(id, JournalKey {})) {
        df::add(
            id,
            JournalKey {},
            Journal {
                place: 0,
                host: option::none(),
                since_ms: 0,
                visits: 0,
                greetings: 0,
                racing: option::none(),
                races: 0,
                wins: 0,
                best_ms: 0,
            },
        );
    };
    df::borrow_mut(id, JournalKey {})
}

/// The journal of a yeti that has one.
fun journal(yeti: &Yeti): &Journal {
    df::borrow(yeti.uid(), JournalKey {})
}

fun has_journal(yeti: &Yeti): bool {
    df::exists(yeti.uid(), JournalKey {})
}

// === Views ===

/// Where the yeti was last seen. A yeti that has never said is in the square.
public fun place(yeti: &Yeti): u8 {
    if (has_journal(yeti)) journal(yeti).place else 0
}

public fun visits(yeti: &Yeti): u64 {
    if (has_journal(yeti)) journal(yeti).visits else 0
}

public fun greetings(yeti: &Yeti): u64 {
    if (has_journal(yeti)) journal(yeti).greetings else 0
}

/// Whether the yeti has set off on a race it has not finished.
public fun is_racing(yeti: &Yeti): bool {
    has_journal(yeti) && journal(yeti).racing.is_some()
}

public fun races(yeti: &Yeti): u64 {
    if (has_journal(yeti)) journal(yeti).races else 0
}

public fun wins(yeti: &Yeti): u64 {
    if (has_journal(yeti)) journal(yeti).wins else 0
}

/// The yeti's quickest run, in milliseconds. Zero if it has never finished one.
public fun best_ms(yeti: &Yeti): u64 {
    if (has_journal(yeti)) journal(yeti).best_ms else 0
}
