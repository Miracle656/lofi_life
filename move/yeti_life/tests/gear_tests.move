#[test_only]
module yeti_life::gear_tests;

use std::unit_test::assert_eq;
use sui::test_scenario::{Self as ts, Scenario};
use yeti_life::game::{Self, Town, Yeti};
use yeti_life::gear::{Self, Gear};

const ADMIN: address = @0xAD;
const ALICE: address = @0xA11CE;
const BOB: address = @0xB0B;

/// A Monday, 00:00 UTC.
const MONDAY: u64 = 1_800_230_400_000;
/// A roll that makes a Ridge-born yeti: 120 SNOW to start with.
const RIDGE_ROLL: u8 = 30;

// Kinds, as the catalogue numbers them.
const WINTER_SCARF: u8 = 1;
const STRIPED_SCARF: u8 = 2;
const AURORA_SCARF: u8 = 3;
const PUFFER_JACKET: u8 = 4;
const PINE_BOARD: u8 = 7;
// Where they go.
const NECK: u8 = 0;
const BODY: u8 = 1;
const BOARD: u8 = 2;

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
fun buying_makes_a_thing_takes_the_snow_and_puts_it_on() {
    let (mut scenario, mut town) = start();
    let mut alice = create(&mut scenario, &mut town, ALICE);
    let bob = create(&mut scenario, &mut town, BOB);
    assert_eq!(alice.snow(), 120);
    assert!(!gear::holds(&alice, WINTER_SCARF));
    assert_eq!(gear::wearing(&alice, NECK), 0);

    scenario.next_tx(ALICE);
    gear::do_buy(&mut alice, WINTER_SCARF, MONDAY, scenario.ctx());
    assert_eq!(alice.snow(), 70);
    assert!(gear::holds(&alice, WINTER_SCARF));
    assert_eq!(gear::held(&alice), 1);
    assert_eq!(gear::wearing(&alice, NECK), WINTER_SCARF);
    // Nothing else is touched, and nothing is given to anyone else.
    assert_eq!(gear::wearing(&alice, BODY), 0);
    assert_eq!(gear::held(&bob), 0);
    finish(scenario, town, alice, bob);
}

#[test]
fun a_scarf_a_jacket_and_a_board_are_worn_together() {
    let (mut scenario, mut town) = start();
    let mut alice = create(&mut scenario, &mut town, ALICE);
    let bob = create(&mut scenario, &mut town, BOB);
    alice.set_snow_for_testing(1_000);
    scenario.next_tx(ALICE);
    gear::do_buy(&mut alice, STRIPED_SCARF, MONDAY, scenario.ctx());
    gear::do_buy(&mut alice, PUFFER_JACKET, MONDAY, scenario.ctx());
    gear::do_buy(&mut alice, PINE_BOARD, MONDAY, scenario.ctx());
    assert_eq!(alice.snow(), 1_000 - 90 - 150 - 150);
    assert_eq!(gear::held(&alice), 3);
    assert_eq!(gear::wearing(&alice, NECK), STRIPED_SCARF);
    assert_eq!(gear::wearing(&alice, BODY), PUFFER_JACKET);
    assert_eq!(gear::wearing(&alice, BOARD), PINE_BOARD);
    finish(scenario, town, alice, bob);
}

#[test]
fun a_second_scarf_goes_on_in_place_of_the_first_and_both_are_kept() {
    let (mut scenario, mut town) = start();
    let mut alice = create(&mut scenario, &mut town, ALICE);
    let bob = create(&mut scenario, &mut town, BOB);
    alice.set_snow_for_testing(1_000);
    scenario.next_tx(ALICE);
    gear::do_buy(&mut alice, WINTER_SCARF, MONDAY, scenario.ctx());
    gear::do_buy(&mut alice, STRIPED_SCARF, MONDAY, scenario.ctx());
    assert_eq!(gear::wearing(&alice, NECK), STRIPED_SCARF);
    assert!(gear::holds(&alice, WINTER_SCARF) && gear::holds(&alice, STRIPED_SCARF));

    // Changing back costs nothing.
    let before = alice.snow();
    gear::do_wear(&mut alice, WINTER_SCARF);
    assert_eq!(gear::wearing(&alice, NECK), WINTER_SCARF);
    gear::do_take_off(&mut alice, NECK);
    assert_eq!(gear::wearing(&alice, NECK), 0);
    assert_eq!(gear::held(&alice), 2);
    assert_eq!(alice.snow(), before);
    finish(scenario, town, alice, bob);
}

#[test]
fun gear_sent_home_lands_in_the_owners_wallet_and_can_be_given_to_another_yeti() {
    let (mut scenario, mut town) = start();
    let mut alice = create(&mut scenario, &mut town, ALICE);
    let mut bob = create(&mut scenario, &mut town, BOB);
    alice.set_snow_for_testing(1_000);
    scenario.next_tx(ALICE);
    gear::do_buy(&mut alice, PINE_BOARD, MONDAY, scenario.ctx());
    gear::do_send_home(&mut alice, PINE_BOARD);
    // The yeti no longer has it, so it no longer carries it.
    assert!(!gear::holds(&alice, PINE_BOARD));
    assert_eq!(gear::wearing(&alice, BOARD), 0);

    // It is in Alice's wallet, as a thing of its own.
    scenario.next_tx(ALICE);
    let board = scenario.take_from_address<Gear>(ALICE);
    assert_eq!(board.kind(), PINE_BOARD);
    assert_eq!(board.name(), b"Pine Board".to_string());
    assert_eq!(board.made_for(), object::id(&alice));

    // She hands it to Bob's yeti, which now has it but has not put it on.
    gear::give(&mut bob, board);
    assert!(gear::holds(&bob, PINE_BOARD));
    assert_eq!(gear::wearing(&bob, BOARD), 0);
    gear::do_wear(&mut bob, PINE_BOARD);
    assert_eq!(gear::wearing(&bob, BOARD), PINE_BOARD);

    // And Alice, who has none now, can buy another.
    scenario.next_tx(ALICE);
    gear::do_buy(&mut alice, PINE_BOARD, MONDAY, scenario.ctx());
    assert!(gear::holds(&alice, PINE_BOARD));
    finish(scenario, town, alice, bob);
}

#[test]
fun a_yeti_can_hand_a_thing_straight_to_another_yeti() {
    let (mut scenario, mut town) = start();
    let mut alice = create(&mut scenario, &mut town, ALICE);
    let mut bob = create(&mut scenario, &mut town, BOB);
    alice.set_snow_for_testing(1_000);
    scenario.next_tx(ALICE);
    gear::do_buy(&mut alice, WINTER_SCARF, MONDAY, scenario.ctx());
    gear::do_buy(&mut alice, PUFFER_JACKET, MONDAY, scenario.ctx());
    gear::do_hand_over(&mut alice, &mut bob, WINTER_SCARF);
    // Alice has taken it off and no longer has it. Bob has it, and puts it on when he likes.
    assert!(!gear::holds(&alice, WINTER_SCARF));
    assert_eq!(gear::wearing(&alice, NECK), 0);
    assert_eq!(gear::wearing(&alice, BODY), PUFFER_JACKET);
    assert!(gear::holds(&bob, WINTER_SCARF));
    assert_eq!(gear::wearing(&bob, NECK), 0);
    assert_eq!(gear::held(&alice), 1);
    assert_eq!(gear::held(&bob), 1);
    finish(scenario, town, alice, bob);
}

#[test, expected_failure(abort_code = gear::ENotHeld)]
fun a_yeti_cannot_hand_over_what_it_does_not_have() {
    let (mut scenario, mut town) = start();
    let mut alice = create(&mut scenario, &mut town, ALICE);
    let mut bob = create(&mut scenario, &mut town, BOB);
    gear::do_hand_over(&mut alice, &mut bob, WINTER_SCARF);
    finish(scenario, town, alice, bob);
}

#[test]
fun sending_one_thing_home_leaves_the_rest_as_it_was() {
    let (mut scenario, mut town) = start();
    let mut alice = create(&mut scenario, &mut town, ALICE);
    let bob = create(&mut scenario, &mut town, BOB);
    alice.set_snow_for_testing(1_000);
    scenario.next_tx(ALICE);
    gear::do_buy(&mut alice, WINTER_SCARF, MONDAY, scenario.ctx());
    gear::do_buy(&mut alice, STRIPED_SCARF, MONDAY, scenario.ctx());
    gear::do_buy(&mut alice, PUFFER_JACKET, MONDAY, scenario.ctx());
    // The scarf that is not on goes: the one that is on stays on.
    gear::do_send_home(&mut alice, WINTER_SCARF);
    assert_eq!(gear::held(&alice), 2);
    assert_eq!(gear::wearing(&alice, NECK), STRIPED_SCARF);
    assert_eq!(gear::wearing(&alice, BODY), PUFFER_JACKET);
    finish(scenario, town, alice, bob);
}

#[test, expected_failure(abort_code = gear::EAlreadyHave)]
fun a_yeti_cannot_buy_what_it_already_has() {
    let (mut scenario, mut town) = start();
    let mut alice = create(&mut scenario, &mut town, ALICE);
    let bob = create(&mut scenario, &mut town, BOB);
    alice.set_snow_for_testing(1_000);
    scenario.next_tx(ALICE);
    gear::do_buy(&mut alice, WINTER_SCARF, MONDAY, scenario.ctx());
    gear::do_buy(&mut alice, WINTER_SCARF, MONDAY, scenario.ctx());
    finish(scenario, town, alice, bob);
}

#[test, expected_failure(abort_code = gear::EAlreadyHave)]
fun a_yeti_cannot_be_given_what_it_already_has() {
    let (mut scenario, mut town) = start();
    let mut alice = create(&mut scenario, &mut town, ALICE);
    let mut bob = create(&mut scenario, &mut town, BOB);
    alice.set_snow_for_testing(1_000);
    bob.set_snow_for_testing(1_000);
    scenario.next_tx(ALICE);
    gear::do_buy(&mut alice, WINTER_SCARF, MONDAY, scenario.ctx());
    gear::do_send_home(&mut alice, WINTER_SCARF);
    scenario.next_tx(BOB);
    gear::do_buy(&mut bob, WINTER_SCARF, MONDAY, scenario.ctx());
    scenario.next_tx(ALICE);
    let scarf = scenario.take_from_address<Gear>(ALICE);
    gear::give(&mut bob, scarf);
    finish(scenario, town, alice, bob);
}

#[test, expected_failure(abort_code = game::ENotEnoughSnow)]
fun gear_cannot_be_bought_without_the_snow() {
    let (mut scenario, mut town) = start();
    let mut alice = create(&mut scenario, &mut town, ALICE);
    let bob = create(&mut scenario, &mut town, BOB);
    scenario.next_tx(ALICE);
    // 120 SNOW to start with, and a jacket is 150.
    gear::do_buy(&mut alice, PUFFER_JACKET, MONDAY, scenario.ctx());
    finish(scenario, town, alice, bob);
}

#[test, expected_failure(abort_code = gear::ENotUnlocked)]
fun the_best_gear_waits_for_a_higher_level() {
    let (mut scenario, mut town) = start();
    let mut alice = create(&mut scenario, &mut town, ALICE);
    let bob = create(&mut scenario, &mut town, BOB);
    alice.set_snow_for_testing(1_000);
    scenario.next_tx(ALICE);
    gear::do_buy(&mut alice, AURORA_SCARF, MONDAY, scenario.ctx());
    finish(scenario, town, alice, bob);
}

#[test]
fun a_yeti_that_has_levelled_up_can_buy_the_best_gear() {
    let (mut scenario, mut town) = start();
    let mut alice = create(&mut scenario, &mut town, ALICE);
    let bob = create(&mut scenario, &mut town, BOB);
    alice.set_snow_for_testing(1_000);
    // Level 3 starts at 180 XP.
    alice.set_xp_for_testing(180);
    scenario.next_tx(ALICE);
    gear::do_buy(&mut alice, AURORA_SCARF, MONDAY, scenario.ctx());
    assert_eq!(gear::wearing(&alice, NECK), AURORA_SCARF);
    assert_eq!(alice.snow(), 760);
    finish(scenario, town, alice, bob);
}

#[test, expected_failure(abort_code = gear::ENotHeld)]
fun a_yeti_cannot_wear_what_it_does_not_have() {
    let (mut scenario, mut town) = start();
    let mut alice = create(&mut scenario, &mut town, ALICE);
    let bob = create(&mut scenario, &mut town, BOB);
    gear::do_wear(&mut alice, WINTER_SCARF);
    finish(scenario, town, alice, bob);
}

#[test, expected_failure(abort_code = gear::ENotHeld)]
fun a_yeti_cannot_send_home_what_it_does_not_have() {
    let (mut scenario, mut town) = start();
    let mut alice = create(&mut scenario, &mut town, ALICE);
    let bob = create(&mut scenario, &mut town, BOB);
    gear::do_send_home(&mut alice, PINE_BOARD);
    finish(scenario, town, alice, bob);
}

#[test, expected_failure(abort_code = gear::EUnknownGear)]
fun nothing_at_all_cannot_be_bought() {
    let (mut scenario, mut town) = start();
    let mut alice = create(&mut scenario, &mut town, ALICE);
    let bob = create(&mut scenario, &mut town, BOB);
    scenario.next_tx(ALICE);
    gear::do_buy(&mut alice, 0, MONDAY, scenario.ctx());
    finish(scenario, town, alice, bob);
}

#[test, expected_failure(abort_code = gear::EUnknownGear)]
fun a_kind_past_the_end_of_the_catalogue_cannot_be_bought() {
    let (mut scenario, mut town) = start();
    let mut alice = create(&mut scenario, &mut town, ALICE);
    let bob = create(&mut scenario, &mut town, BOB);
    alice.set_snow_for_testing(100_000);
    scenario.next_tx(ALICE);
    gear::do_buy(&mut alice, 10, MONDAY, scenario.ctx());
    finish(scenario, town, alice, bob);
}

#[test, expected_failure(abort_code = gear::EUnknownSlot)]
fun there_are_only_three_places_to_take_something_off() {
    let (mut scenario, mut town) = start();
    let mut alice = create(&mut scenario, &mut town, ALICE);
    let bob = create(&mut scenario, &mut town, BOB);
    gear::do_take_off(&mut alice, 3);
    finish(scenario, town, alice, bob);
}

#[test]
fun the_catalogue_says_where_each_kind_goes_and_what_it_costs() {
    assert_eq!(gear::slot_of(WINTER_SCARF), NECK);
    assert_eq!(gear::slot_of(PUFFER_JACKET), BODY);
    assert_eq!(gear::slot_of(PINE_BOARD), BOARD);
    assert_eq!(gear::cost_of(WINTER_SCARF), 50);
    assert_eq!(gear::cost_of(PINE_BOARD), 150);
    assert_eq!(gear::cost_of(9), 1_600);
}
