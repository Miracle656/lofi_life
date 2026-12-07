#[test_only]
module yeti_life::kombat_tests;

use std::unit_test::assert_eq;
use sui::test_scenario::{Self as ts, Scenario};
use yeti_life::game::{Self, Town, Yeti};
use yeti_life::kombat;

const ADMIN: address = @0xAD;
const ALICE: address = @0xA11CE;
const BOB: address = @0xB0B;

const WEEK: u64 = 604_800_000;
/// A Monday, 00:00 UTC.
const MONDAY: u64 = 1_800_230_400_000;
/// A roll that makes a Ridge-born yeti: 100 chill to start with.
const RIDGE_ROLL: u8 = 30;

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

#[test]
fun a_bout_costs_chill_and_goes_on_the_record() {
    let (mut scenario, mut town) = start();
    let mut alice = create(&mut scenario, &mut town, ALICE);
    let bob = create(&mut scenario, &mut town, BOB);
    assert_eq!(kombat::bouts(&alice), 0);
    assert!(!kombat::is_fighting(&alice));

    kombat::do_start_bout(&mut alice, &bob, 7, MONDAY);
    assert_eq!(alice.chill(), 85);
    assert!(kombat::is_fighting(&alice));

    // Two rounds to one, half a minute later.
    kombat::do_finish_bout(&mut alice, 2, 1, MONDAY + 30_000);
    assert!(!kombat::is_fighting(&alice));
    assert_eq!(kombat::bouts(&alice), 1);
    assert_eq!(kombat::wins(&alice), 1);
    // Nothing is written to the yeti that was fought.
    assert_eq!(kombat::bouts(&bob), 0);
    finish(scenario, town, alice, bob);
}

#[test]
fun a_lost_bout_is_counted_but_not_as_a_win() {
    let (mut scenario, mut town) = start();
    let mut alice = create(&mut scenario, &mut town, ALICE);
    let bob = create(&mut scenario, &mut town, BOB);
    kombat::do_start_bout(&mut alice, &bob, 7, MONDAY);
    kombat::do_finish_bout(&mut alice, 0, 2, MONDAY + 30_000);
    assert_eq!(kombat::bouts(&alice), 1);
    assert_eq!(kombat::wins(&alice), 0);
    finish(scenario, town, alice, bob);
}

#[test, expected_failure(abort_code = kombat::ENotANeighbour)]
fun a_yeti_cannot_fight_itself_or_another_town() {
    let (mut scenario, mut town) = start();
    let mut alice = create(&mut scenario, &mut town, ALICE);
    let bob = create(&mut scenario, &mut town, BOB);
    let mut elsewhere = game::new_town_for_testing(WEEK, 0, 100, scenario.ctx());
    let stranger = create(&mut scenario, &mut elsewhere, @0xCAFE);
    kombat::do_start_bout(&mut alice, &stranger, 7, MONDAY);
    stranger.destroy_yeti_for_testing();
    elsewhere.destroy_town_for_testing();
    finish(scenario, town, alice, bob);
}

#[test, expected_failure(abort_code = kombat::ENoBout)]
fun a_bout_cannot_be_finished_twice() {
    let (mut scenario, mut town) = start();
    let mut alice = create(&mut scenario, &mut town, ALICE);
    let bob = create(&mut scenario, &mut town, BOB);
    kombat::do_start_bout(&mut alice, &bob, 7, MONDAY);
    kombat::do_finish_bout(&mut alice, 2, 0, MONDAY + 30_000);
    kombat::do_finish_bout(&mut alice, 2, 0, MONDAY + 60_000);
    finish(scenario, town, alice, bob);
}

#[test, expected_failure(abort_code = kombat::EBadScore)]
fun both_sides_cannot_have_won_two_rounds() {
    let (mut scenario, mut town) = start();
    let mut alice = create(&mut scenario, &mut town, ALICE);
    let bob = create(&mut scenario, &mut town, BOB);
    kombat::do_start_bout(&mut alice, &bob, 7, MONDAY);
    kombat::do_finish_bout(&mut alice, 2, 2, MONDAY + 30_000);
    finish(scenario, town, alice, bob);
}

#[test, expected_failure(abort_code = kombat::EBadScore)]
fun a_bout_is_not_over_until_someone_has_two_rounds() {
    let (mut scenario, mut town) = start();
    let mut alice = create(&mut scenario, &mut town, ALICE);
    let bob = create(&mut scenario, &mut town, BOB);
    kombat::do_start_bout(&mut alice, &bob, 7, MONDAY);
    kombat::do_finish_bout(&mut alice, 1, 1, MONDAY + 30_000);
    finish(scenario, town, alice, bob);
}

#[test, expected_failure(abort_code = kombat::ETooQuick)]
fun two_rounds_cannot_be_over_in_a_blink() {
    let (mut scenario, mut town) = start();
    let mut alice = create(&mut scenario, &mut town, ALICE);
    let bob = create(&mut scenario, &mut town, BOB);
    kombat::do_start_bout(&mut alice, &bob, 7, MONDAY);
    kombat::do_finish_bout(&mut alice, 2, 0, MONDAY + 3_000);
    finish(scenario, town, alice, bob);
}

#[test, expected_failure(abort_code = game::ETooWarm)]
fun an_overheated_yeti_cannot_fight() {
    let (mut scenario, mut town) = start();
    let mut alice = create(&mut scenario, &mut town, ALICE);
    let bob = create(&mut scenario, &mut town, BOB);
    alice.use_chill(90);
    kombat::do_start_bout(&mut alice, &bob, 7, MONDAY);
    finish(scenario, town, alice, bob);
}
