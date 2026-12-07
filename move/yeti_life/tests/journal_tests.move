#[test_only]
module yeti_life::journal_tests;

use std::unit_test::assert_eq;
use sui::test_scenario::{Self as ts, Scenario};
use yeti_life::game::{Self, Town, Yeti};
use yeti_life::journal;

const ADMIN: address = @0xAD;
const ALICE: address = @0xA11CE;
const BOB: address = @0xB0B;

const WEEK: u64 = 604_800_000;
/// A Monday, 00:00 UTC.
const MONDAY: u64 = 1_800_230_400_000;
/// A roll that makes a Ridge-born yeti: 100 chill to start with.
const RIDGE_ROLL: u8 = 30;

const ACADEMY: u8 = 3;
const VISITING: u8 = 10;
const ON_THE_HILL: u8 = 11;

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

fun finish(scenario: Scenario, town: Town, alice: Yeti, bob: Yeti) {
    alice.destroy_yeti_for_testing();
    bob.destroy_yeti_for_testing();
    ts::return_shared(town);
    scenario.end();
}

// === Where a yeti is ===

#[test]
fun a_new_yeti_has_an_empty_journal() {
    let (mut scenario, mut town) = start();
    let alice = create(&mut scenario, &mut town, ALICE);
    let bob = create(&mut scenario, &mut town, BOB);
    assert_eq!(journal::place(&alice), 0);
    assert_eq!(journal::visits(&alice), 0);
    assert_eq!(journal::greetings(&alice), 0);
    assert_eq!(journal::races(&alice), 0);
    assert_eq!(journal::best_ms(&alice), 0);
    assert!(!journal::is_racing(&alice));
    finish(scenario, town, alice, bob);
}

#[test]
fun turning_up_somewhere_is_recorded() {
    let (mut scenario, mut town) = start();
    let mut alice = create(&mut scenario, &mut town, ALICE);
    let bob = create(&mut scenario, &mut town, BOB);
    journal::do_arrive(&mut alice, ACADEMY, MONDAY);
    assert_eq!(journal::place(&alice), ACADEMY);
    journal::do_arrive(&mut alice, ON_THE_HILL, MONDAY);
    assert_eq!(journal::place(&alice), ON_THE_HILL);
    // One yeti's whereabouts say nothing about another's.
    assert_eq!(journal::place(&bob), 0);
    finish(scenario, town, alice, bob);
}

#[test, expected_failure(abort_code = journal::EUnknownPlace)]
fun places_past_the_list_are_rejected() {
    let (mut scenario, mut town) = start();
    let mut alice = create(&mut scenario, &mut town, ALICE);
    let bob = create(&mut scenario, &mut town, BOB);
    journal::do_arrive(&mut alice, 12, MONDAY);
    finish(scenario, town, alice, bob);
}

#[test, expected_failure(abort_code = journal::EUnknownPlace)]
fun a_yeti_cannot_say_it_is_visiting_without_saying_whom() {
    let (mut scenario, mut town) = start();
    let mut alice = create(&mut scenario, &mut town, ALICE);
    let bob = create(&mut scenario, &mut town, BOB);
    journal::do_arrive(&mut alice, VISITING, MONDAY);
    finish(scenario, town, alice, bob);
}

// === Visits and greetings ===

#[test]
fun calling_at_a_den_and_stopping_for_a_chat_are_counted() {
    let (mut scenario, mut town) = start();
    let mut alice = create(&mut scenario, &mut town, ALICE);
    let bob = create(&mut scenario, &mut town, BOB);

    journal::do_visit(&mut alice, &bob, MONDAY);
    assert_eq!(journal::place(&alice), VISITING);
    assert_eq!(journal::visits(&alice), 1);
    journal::do_visit(&mut alice, &bob, MONDAY);
    assert_eq!(journal::visits(&alice), 2);

    journal::do_greet(&mut alice, &bob);
    assert_eq!(journal::greetings(&alice), 1);
    // Nothing is written to the yeti that was called on.
    assert_eq!(journal::visits(&bob), 0);
    assert_eq!(journal::greetings(&bob), 0);

    // Going somewhere else ends the visit.
    journal::do_arrive(&mut alice, ACADEMY, MONDAY);
    assert_eq!(journal::place(&alice), ACADEMY);
    finish(scenario, town, alice, bob);
}

#[test, expected_failure(abort_code = journal::ENotANeighbour)]
fun a_yeti_from_another_town_cannot_be_called_on() {
    let (mut scenario, mut town) = start();
    let mut alice = create(&mut scenario, &mut town, ALICE);
    let bob = create(&mut scenario, &mut town, BOB);
    let mut elsewhere = game::new_town_for_testing(WEEK, 0, 100, scenario.ctx());
    let stranger = create(&mut scenario, &mut elsewhere, @0xCAFE);
    journal::do_visit(&mut alice, &stranger, MONDAY);
    stranger.destroy_yeti_for_testing();
    elsewhere.destroy_town_for_testing();
    finish(scenario, town, alice, bob);
}

// === Races ===

#[test]
fun a_race_costs_chill_and_goes_on_the_record() {
    let (mut scenario, mut town) = start();
    let mut alice = create(&mut scenario, &mut town, ALICE);
    let bob = create(&mut scenario, &mut town, BOB);
    assert_eq!(alice.chill(), 100);

    journal::do_start_race(&mut alice, &bob, 7, MONDAY);
    assert_eq!(alice.chill(), 90);
    assert!(journal::is_racing(&alice));
    assert_eq!(journal::place(&alice), ON_THE_HILL);
    assert_eq!(journal::races(&alice), 0);

    // Down in 48 seconds, three ahead of the rival, reported a minute after setting off.
    journal::do_finish_race(&mut alice, 48_000, 51_000, 7, 1, MONDAY + 60_000);
    assert!(!journal::is_racing(&alice));
    assert_eq!(journal::races(&alice), 1);
    assert_eq!(journal::wins(&alice), 1);
    assert_eq!(journal::best_ms(&alice), 48_000);
    // The rival's record is its own to make.
    assert_eq!(journal::races(&bob), 0);
    finish(scenario, town, alice, bob);
}

#[test]
fun a_slower_run_is_a_loss_and_does_not_replace_the_best() {
    let (mut scenario, mut town) = start();
    let mut alice = create(&mut scenario, &mut town, ALICE);
    let bob = create(&mut scenario, &mut town, BOB);

    journal::do_start_race(&mut alice, &bob, 7, MONDAY);
    journal::do_finish_race(&mut alice, 45_000, 0, 9, 0, MONDAY + 50_000);
    // A rival that never reached the bottom lost.
    assert_eq!(journal::wins(&alice), 1);

    journal::do_start_race(&mut alice, &bob, 8, MONDAY + 60_000);
    journal::do_finish_race(&mut alice, 52_000, 47_000, 4, 3, MONDAY + 120_000);
    assert_eq!(journal::races(&alice), 2);
    assert_eq!(journal::wins(&alice), 1);
    assert_eq!(journal::best_ms(&alice), 45_000);
    finish(scenario, town, alice, bob);
}

#[test]
fun setting_off_again_abandons_a_race_that_was_never_finished() {
    let (mut scenario, mut town) = start();
    let mut alice = create(&mut scenario, &mut town, ALICE);
    let bob = create(&mut scenario, &mut town, BOB);
    journal::do_start_race(&mut alice, &bob, 7, MONDAY);
    journal::do_start_race(&mut alice, &bob, 8, MONDAY + 10_000);
    assert_eq!(alice.chill(), 80);
    journal::do_finish_race(&mut alice, 40_000, 0, 9, 0, MONDAY + 60_000);
    assert_eq!(journal::races(&alice), 1);
    finish(scenario, town, alice, bob);
}

#[test, expected_failure(abort_code = journal::ENoRace)]
fun a_race_cannot_be_finished_twice() {
    let (mut scenario, mut town) = start();
    let mut alice = create(&mut scenario, &mut town, ALICE);
    let bob = create(&mut scenario, &mut town, BOB);
    journal::do_start_race(&mut alice, &bob, 7, MONDAY);
    journal::do_finish_race(&mut alice, 48_000, 0, 7, 1, MONDAY + 60_000);
    journal::do_finish_race(&mut alice, 30_000, 0, 9, 0, MONDAY + 120_000);
    finish(scenario, town, alice, bob);
}

#[test, expected_failure(abort_code = journal::EImpossibleTime)]
fun a_time_nobody_could_ride_is_refused() {
    let (mut scenario, mut town) = start();
    let mut alice = create(&mut scenario, &mut town, ALICE);
    let bob = create(&mut scenario, &mut town, BOB);
    journal::do_start_race(&mut alice, &bob, 7, MONDAY);
    journal::do_finish_race(&mut alice, 24_999, 0, 9, 0, MONDAY + 60_000);
    finish(scenario, town, alice, bob);
}

#[test, expected_failure(abort_code = journal::ETimeNotPassed)]
fun a_time_longer_than_has_really_passed_is_refused() {
    let (mut scenario, mut town) = start();
    let mut alice = create(&mut scenario, &mut town, ALICE);
    let bob = create(&mut scenario, &mut town, BOB);
    journal::do_start_race(&mut alice, &bob, 7, MONDAY);
    // Half a minute after setting off, it claims a run of 48 seconds.
    journal::do_finish_race(&mut alice, 48_000, 0, 7, 1, MONDAY + 30_000);
    finish(scenario, town, alice, bob);
}

#[test, expected_failure(abort_code = game::ETooWarm)]
fun an_overheated_yeti_cannot_race() {
    let (mut scenario, mut town) = start();
    let mut alice = create(&mut scenario, &mut town, ALICE);
    let bob = create(&mut scenario, &mut town, BOB);
    alice.use_chill(95);
    journal::do_start_race(&mut alice, &bob, 7, MONDAY);
    finish(scenario, town, alice, bob);
}
