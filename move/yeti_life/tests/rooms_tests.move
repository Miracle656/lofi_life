#[test_only]
module yeti_life::rooms_tests;

use std::unit_test::assert_eq;
use sui::test_scenario::{Self as ts, Scenario};
use yeti_life::game::{Self, Town, Yeti};
use yeti_life::journal;
use yeti_life::rooms::{Self, Room};

const ADMIN: address = @0xAD;
const ALICE: address = @0xA11CE;
const BOB: address = @0xB0B;
const CAROL: address = @0xCA201;

const WEEK: u64 = 604_800_000;
/// A Monday, 00:00 UTC.
const MONDAY: u64 = 1_800_230_400_000;
/// A roll that makes a Ridge-born yeti: 100 chill to start with.
const RIDGE_ROLL: u8 = 30;

// === Helpers ===

fun start(): (Scenario, Town) {
    let mut scenario = ts::begin(ADMIN);
    game::init_for_testing(scenario.ctx());
    scenario.next_tx(ALICE);
    let town = scenario.take_shared<Town>();
    (scenario, town)
}

fun create(scenario: &mut Scenario, town: &mut Town, who: address): Yeti {
    scenario.next_tx(who);
    game::new_yeti(town, 3, 7, 1, 2, 3, RIDGE_ROLL, MONDAY, scenario.ctx())
}

/// Alice opens a room and Bob joins it.
fun room_of_two(scenario: &mut Scenario, alice: &mut Yeti, bob: &mut Yeti): Room {
    let mut room = rooms::do_open(alice, 7, MONDAY, scenario.ctx());
    rooms::do_join(&mut room, bob);
    room
}

fun finish(scenario: Scenario, town: Town, room: Room, yetis: vector<Yeti>) {
    room.destroy_room_for_testing();
    yetis.destroy!(|yeti| yeti.destroy_yeti_for_testing());
    ts::return_shared(town);
    scenario.end();
}

// === Opening and joining ===

#[test]
fun opening_a_room_costs_chill_and_seats_the_host() {
    let (mut scenario, mut town) = start();
    let mut alice = create(&mut scenario, &mut town, ALICE);
    let room = rooms::do_open(&mut alice, 7, MONDAY, scenario.ctx());
    assert_eq!(alice.chill(), 90);
    assert_eq!(room.host(), object::id(&alice));
    assert_eq!(room.seed(), 7);
    assert_eq!(room.riders().length(), 1);
    assert!(!room.is_started());
    finish(scenario, town, room, vector[alice]);
}

#[test]
fun joining_costs_chill_too() {
    let (mut scenario, mut town) = start();
    let mut alice = create(&mut scenario, &mut town, ALICE);
    let mut bob = create(&mut scenario, &mut town, BOB);
    let room = room_of_two(&mut scenario, &mut alice, &mut bob);
    assert_eq!(bob.chill(), 90);
    assert_eq!(room.riders().length(), 2);
    finish(scenario, town, room, vector[alice, bob]);
}

#[test]
fun a_yeti_from_another_town_can_join() {
    let (mut scenario, mut town) = start();
    let mut alice = create(&mut scenario, &mut town, ALICE);
    let mut elsewhere = game::new_town_for_testing(WEEK, 0, 100, scenario.ctx());
    let mut visitor = create(&mut scenario, &mut elsewhere, BOB);
    let room = room_of_two(&mut scenario, &mut alice, &mut visitor);
    assert_eq!(room.riders().length(), 2);
    elsewhere.destroy_town_for_testing();
    finish(scenario, town, room, vector[alice, visitor]);
}

#[test, expected_failure(abort_code = rooms::EAlreadyIn)]
fun nobody_joins_twice() {
    let (mut scenario, mut town) = start();
    let mut alice = create(&mut scenario, &mut town, ALICE);
    let mut bob = create(&mut scenario, &mut town, BOB);
    let mut room = room_of_two(&mut scenario, &mut alice, &mut bob);
    rooms::do_join(&mut room, &mut bob);
    finish(scenario, town, room, vector[alice, bob]);
}

#[test, expected_failure(abort_code = rooms::ERoomFull)]
fun a_ninth_rider_is_turned_away() {
    let (mut scenario, mut town) = start();
    let mut alice = create(&mut scenario, &mut town, ALICE);
    let mut room = rooms::do_open(&mut alice, 7, MONDAY, scenario.ctx());
    let mut yetis = vector[alice];
    // Seven more fill the room, and the eighth is one too many.
    8u256.do!(|index| {
        let mut rider = create(&mut scenario, &mut town, sui::address::from_u256(5000 + index));
        rooms::do_join(&mut room, &mut rider);
        yetis.push_back(rider);
    });
    finish(scenario, town, room, yetis);
}

#[test, expected_failure(abort_code = rooms::EAlreadyStarted)]
fun nobody_joins_a_race_that_has_set_off() {
    let (mut scenario, mut town) = start();
    let mut alice = create(&mut scenario, &mut town, ALICE);
    let mut bob = create(&mut scenario, &mut town, BOB);
    let mut carol = create(&mut scenario, &mut town, CAROL);
    let mut room = room_of_two(&mut scenario, &mut alice, &mut bob);
    rooms::do_start(&mut room, &alice, MONDAY + 5_000);
    rooms::do_join(&mut room, &mut carol);
    finish(scenario, town, room, vector[alice, bob, carol]);
}

// === Starting and finishing ===

#[test, expected_failure(abort_code = rooms::ENotTheHost)]
fun only_the_host_sets_the_race_off() {
    let (mut scenario, mut town) = start();
    let mut alice = create(&mut scenario, &mut town, ALICE);
    let mut bob = create(&mut scenario, &mut town, BOB);
    let mut room = room_of_two(&mut scenario, &mut alice, &mut bob);
    rooms::do_start(&mut room, &bob, MONDAY + 5_000);
    finish(scenario, town, room, vector[alice, bob]);
}

#[test]
fun times_are_kept_and_placed_as_they_come_in() {
    let (mut scenario, mut town) = start();
    let mut alice = create(&mut scenario, &mut town, ALICE);
    let mut bob = create(&mut scenario, &mut town, BOB);
    let mut room = room_of_two(&mut scenario, &mut alice, &mut bob);
    let set_off = MONDAY + 5_000;
    rooms::do_start(&mut room, &alice, set_off);
    assert!(room.is_started());

    // Bob is down first, and for now leads. Then Alice comes in faster.
    rooms::do_finish(&mut room, &mut bob, 52_000, set_off + 53_000);
    assert_eq!(room.time_of(object::id(&bob)), 52_000);
    assert_eq!(journal::wins(&bob), 1);
    rooms::do_finish(&mut room, &mut alice, 47_000, set_off + 55_000);
    assert_eq!(room.time_of(object::id(&alice)), 47_000);

    // Each run is on the rider's own record as well.
    assert_eq!(journal::races(&alice), 1);
    assert_eq!(journal::wins(&alice), 1);
    assert_eq!(journal::best_ms(&alice), 47_000);
    assert_eq!(journal::races(&bob), 1);
    finish(scenario, town, room, vector[alice, bob]);
}

#[test]
fun a_slower_time_is_not_a_win() {
    let (mut scenario, mut town) = start();
    let mut alice = create(&mut scenario, &mut town, ALICE);
    let mut bob = create(&mut scenario, &mut town, BOB);
    let mut room = room_of_two(&mut scenario, &mut alice, &mut bob);
    rooms::do_start(&mut room, &alice, MONDAY);
    rooms::do_finish(&mut room, &mut alice, 40_000, MONDAY + 41_000);
    rooms::do_finish(&mut room, &mut bob, 45_000, MONDAY + 46_000);
    assert_eq!(journal::wins(&bob), 0);
    assert_eq!(journal::races(&bob), 1);
    finish(scenario, town, room, vector[alice, bob]);
}

#[test, expected_failure(abort_code = rooms::ENotStarted)]
fun no_time_counts_before_the_start() {
    let (mut scenario, mut town) = start();
    let mut alice = create(&mut scenario, &mut town, ALICE);
    let mut bob = create(&mut scenario, &mut town, BOB);
    let mut room = room_of_two(&mut scenario, &mut alice, &mut bob);
    rooms::do_finish(&mut room, &mut bob, 52_000, MONDAY + 60_000);
    finish(scenario, town, room, vector[alice, bob]);
}

#[test, expected_failure(abort_code = rooms::ENotInRoom)]
fun a_yeti_that_never_joined_cannot_finish() {
    let (mut scenario, mut town) = start();
    let mut alice = create(&mut scenario, &mut town, ALICE);
    let mut bob = create(&mut scenario, &mut town, BOB);
    let mut carol = create(&mut scenario, &mut town, CAROL);
    let mut room = room_of_two(&mut scenario, &mut alice, &mut bob);
    rooms::do_start(&mut room, &alice, MONDAY);
    rooms::do_finish(&mut room, &mut carol, 52_000, MONDAY + 60_000);
    finish(scenario, town, room, vector[alice, bob, carol]);
}

#[test, expected_failure(abort_code = rooms::EAlreadyFinished)]
fun a_rider_finishes_once() {
    let (mut scenario, mut town) = start();
    let mut alice = create(&mut scenario, &mut town, ALICE);
    let mut bob = create(&mut scenario, &mut town, BOB);
    let mut room = room_of_two(&mut scenario, &mut alice, &mut bob);
    rooms::do_start(&mut room, &alice, MONDAY);
    rooms::do_finish(&mut room, &mut bob, 52_000, MONDAY + 60_000);
    rooms::do_finish(&mut room, &mut bob, 30_000, MONDAY + 90_000);
    finish(scenario, town, room, vector[alice, bob]);
}

#[test, expected_failure(abort_code = rooms::EImpossibleTime)]
fun a_time_nobody_could_ride_is_refused() {
    let (mut scenario, mut town) = start();
    let mut alice = create(&mut scenario, &mut town, ALICE);
    let mut bob = create(&mut scenario, &mut town, BOB);
    let mut room = room_of_two(&mut scenario, &mut alice, &mut bob);
    rooms::do_start(&mut room, &alice, MONDAY);
    rooms::do_finish(&mut room, &mut bob, 24_999, MONDAY + 60_000);
    finish(scenario, town, room, vector[alice, bob]);
}

#[test, expected_failure(abort_code = rooms::ETimeNotPassed)]
fun a_time_longer_than_has_really_passed_is_refused() {
    let (mut scenario, mut town) = start();
    let mut alice = create(&mut scenario, &mut town, ALICE);
    let mut bob = create(&mut scenario, &mut town, BOB);
    let mut room = room_of_two(&mut scenario, &mut alice, &mut bob);
    rooms::do_start(&mut room, &alice, MONDAY);
    rooms::do_finish(&mut room, &mut bob, 52_000, MONDAY + 30_000);
    finish(scenario, town, room, vector[alice, bob]);
}
