/// A race that several yetis ride together.
///
/// One yeti opens a room and others join it. When the host sets them off they all ride the
/// same course, each on its own player's screen, and each reports its own time.
///
/// Design notes
/// - The room is a shared object, so who is in it, the course they rode and every time
///   reported are there for anyone to read. Where the riders are during the race is not: that
///   is passed between the players' devices and never reaches the chain.
/// - The course comes from on-chain randomness, drawn when the room is opened. Riders can see
///   it before the start, which is fair, because they all can.
/// - As with a race against one yeti, a time is whatever a player's device reports. The chain
///   checks that the room was started and that at least the claimed time has passed since.
///   Nothing is paid for a place, so there is nothing to gain by lying about one.
/// - A room takes yetis from any town: a race is the one thing two towns can do together.
/// - Rooms are never deleted. An old room is the record of that race.
module yeti_life::rooms;

use sui::event;
use sui::random::{Self, Random};
use yeti_life::game::{Self, Yeti};
use yeti_life::journal;

// === Errors ===

#[error]
const ERoomFull: vector<u8> = b"This race already has as many riders as a course can take";
#[error]
const EAlreadyIn: vector<u8> = b"This yeti is already in the race";
#[error]
const ENotInRoom: vector<u8> = b"This yeti is not in the race";
#[error]
const EAlreadyStarted: vector<u8> = b"The race has already been started";
#[error]
const ENotStarted: vector<u8> = b"The race has not been started yet";
#[error]
const ENotTheHost: vector<u8> = b"Only the yeti that opened the room can start the race";
#[error]
const EImpossibleTime: vector<u8> = b"Nobody gets down the hill that fast";
#[error]
const ETimeNotPassed: vector<u8> = b"That much time has not passed since the race began";
#[error]
const EAlreadyFinished: vector<u8> = b"This yeti has already finished the race";

// === Constants ===

/// As many riders as fit across the top of the course.
const MOST_RIDERS: u64 = 8;
/// What entering takes out of each rider, the same as a race against one yeti.
const ENTRY_CHILL: u64 = 10;
/// No run can be shorter than this.
const FASTEST_RUN_MS: u64 = 25_000;

// === Objects and events ===

public struct Room has key {
    id: UID,
    host: ID,
    /// What the course is built from. The same for every rider.
    seed: u32,
    opened_ms: u64,
    /// When the host set everyone off. Zero while the room is still filling.
    started_ms: u64,
    riders: vector<ID>,
    /// Each rider's time, in the order of `riders`. Zero until it has finished.
    times: vector<u64>,
}

public struct RoomOpened has copy, drop {
    room: ID,
    host: ID,
    seed: u32,
}

public struct RoomJoined has copy, drop {
    room: ID,
    yeti: ID,
    riders: u64,
}

public struct RoomStarted has copy, drop {
    room: ID,
    riders: u64,
}

public struct RoomFinished has copy, drop {
    room: ID,
    yeti: ID,
    time_ms: u64,
    /// Where this time stands among those reported so far: 1 is the fastest.
    place: u64,
}

// === Player moves ===

/// Open a room for a race. The chain draws the course, and the host is its first rider.
entry fun open(yeti: &mut Yeti, r: &Random, ctx: &mut TxContext) {
    let now = game::play(yeti, ctx);
    let mut generator = random::new_generator(r, ctx);
    let seed = generator.generate_u32();
    transfer::share_object(do_open(yeti, seed, now, ctx));
}

/// Join a room that has not started yet.
entry fun join(room: &mut Room, yeti: &mut Yeti, ctx: &TxContext) {
    game::play(yeti, ctx);
    do_join(room, yeti);
}

/// Set everyone off. Only the host can.
entry fun start(room: &mut Room, yeti: &mut Yeti, ctx: &TxContext) {
    let now = game::play(yeti, ctx);
    do_start(room, yeti, now);
}

/// Report a rider's time at the bottom.
entry fun finish(room: &mut Room, yeti: &mut Yeti, time_ms: u64, ctx: &TxContext) {
    let now = game::play(yeti, ctx);
    do_finish(room, yeti, time_ms, now);
}

// === Rules ===

public(package) fun do_open(yeti: &mut Yeti, seed: u32, now: u64, ctx: &mut TxContext): Room {
    yeti.use_chill(ENTRY_CHILL);
    let host = object::id(yeti);
    let room = Room {
        id: object::new(ctx),
        host,
        seed,
        opened_ms: now,
        started_ms: 0,
        riders: vector[host],
        times: vector[0],
    };
    event::emit(RoomOpened { room: object::id(&room), host, seed });
    room
}

public(package) fun do_join(room: &mut Room, yeti: &mut Yeti) {
    let id = object::id(yeti);
    assert!(room.started_ms == 0, EAlreadyStarted);
    assert!(!room.riders.contains(&id), EAlreadyIn);
    assert!(room.riders.length() < MOST_RIDERS, ERoomFull);
    yeti.use_chill(ENTRY_CHILL);
    room.riders.push_back(id);
    room.times.push_back(0);
    event::emit(RoomJoined { room: object::id(room), yeti: id, riders: room.riders.length() });
}

public(package) fun do_start(room: &mut Room, yeti: &Yeti, now: u64) {
    assert!(object::id(yeti) == room.host, ENotTheHost);
    assert!(room.started_ms == 0, EAlreadyStarted);
    room.started_ms = now;
    event::emit(RoomStarted { room: object::id(room), riders: room.riders.length() });
}

public(package) fun do_finish(room: &mut Room, yeti: &mut Yeti, time_ms: u64, now: u64) {
    let id = object::id(yeti);
    let (found, index) = room.riders.index_of(&id);
    assert!(found, ENotInRoom);
    assert!(room.started_ms != 0, ENotStarted);
    assert!(room.times[index] == 0, EAlreadyFinished);
    assert!(time_ms >= FASTEST_RUN_MS, EImpossibleTime);
    assert!(now >= room.started_ms + time_ms, ETimeNotPassed);
    // A time stands one place behind every faster time already in.
    let mut place = 1;
    room.times.do_ref!(|other| if (*other != 0 && *other < time_ms) place = place + 1);
    *&mut room.times[index] = time_ms;
    // It goes on the yeti's own record too. Fastest so far counts as a win.
    journal::note_run(yeti, time_ms, place == 1);
    event::emit(RoomFinished { room: object::id(room), yeti: id, time_ms, place });
}

// === Views ===

public fun host(room: &Room): ID { room.host }

public fun seed(room: &Room): u32 { room.seed }

public fun is_started(room: &Room): bool { room.started_ms != 0 }

public fun riders(room: &Room): &vector<ID> { &room.riders }

/// A rider's time, or zero if it has not finished or is not in the race.
public fun time_of(room: &Room, yeti: ID): u64 {
    let (found, index) = room.riders.index_of(&yeti);
    if (found) room.times[index] else 0
}

// === Test helpers ===

#[test_only]
public fun destroy_room_for_testing(room: Room) {
    let Room { id, .. } = room;
    id.delete();
}
