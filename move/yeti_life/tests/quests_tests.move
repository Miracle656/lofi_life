#[test_only]
module yeti_life::quests_tests;

use std::unit_test::assert_eq;
use sui::test_scenario::{Self as ts, Scenario};
use yeti_life::game::{Self, Town, Yeti};
use yeti_life::journal;
use yeti_life::quests;

const ADMIN: address = @0xAD;
const ALICE: address = @0xA11CE;
const BOB: address = @0xB0B;

const DAY: u64 = 86_400_000;
/// A Monday, 00:00 UTC. It is day 20836, and 20836 % 7 = 4: that day's quests are the snow
/// cone (4), a gift (6) and a greeting (1).
const MONDAY: u64 = 1_800_230_400_000;
const RIDGE_ROLL: u8 = 30;

const WORK: u8 = 0;
const GREET: u8 = 1;
const SNACK: u8 = 4;
const GIFT: u8 = 6;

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
fun the_day_sets_three_quests() {
    let day = MONDAY / DAY;
    assert_eq!(day % 7, 4);
    let mut set = 0u8;
    let mut quest = 0u8;
    while (quest < 7) {
        if (quests::is_todays(day, quest)) set = set + 1;
        quest = quest + 1;
    };
    assert_eq!(set, 3);
    assert!(quests::is_todays(day, SNACK) && quests::is_todays(day, GIFT) && quests::is_todays(day, GREET));
    assert!(!quests::is_todays(day, WORK));
}

#[test]
fun beginning_the_day_counts_the_streak_and_pays_for_it() {
    let (mut scenario, mut town) = start();
    let mut alice = create(&mut scenario, &mut town, ALICE);
    let bob = create(&mut scenario, &mut town, BOB);
    let snow = alice.snow();
    assert_eq!(quests::streak(&alice), 0);
    quests::dawn(&mut alice, MONDAY + 1000);
    assert_eq!(quests::streak(&alice), 1);
    assert_eq!(alice.snow(), snow + 5);
    // again the same day changes nothing
    quests::dawn(&mut alice, MONDAY + DAY - 1);
    assert_eq!(quests::streak(&alice), 1);
    assert_eq!(alice.snow(), snow + 5);
    // the next day adds to it, and pays more
    quests::dawn(&mut alice, MONDAY + DAY);
    assert_eq!(quests::streak(&alice), 2);
    assert_eq!(alice.snow(), snow + 15);
    // a day missed sets it back to one
    quests::dawn(&mut alice, MONDAY + 3 * DAY);
    assert_eq!(quests::streak(&alice), 1);
    assert_eq!(quests::best_streak(&alice), 2);
    assert_eq!(quests::days(&alice), 3);
    finish(scenario, town, alice, bob);
}

#[test]
fun a_quest_pays_once_it_is_done() {
    let (mut scenario, mut town) = start();
    let mut alice = create(&mut scenario, &mut town, ALICE);
    let bob = create(&mut scenario, &mut town, BOB);
    let now = MONDAY + 1000;
    quests::dawn(&mut alice, now);
    journal::do_greet(&mut alice, &bob);
    let xp = alice.xp();
    quests::do_claim_daily(&mut alice, GREET, now);
    assert_eq!(alice.xp(), xp + 15);
    assert!(quests::daily_done(&alice, GREET));
    finish(scenario, town, alice, bob);
}

#[test, expected_failure(abort_code = quests::ENotDoneYet)]
fun a_quest_not_done_does_not_pay() {
    let (mut scenario, mut town) = start();
    let mut alice = create(&mut scenario, &mut town, ALICE);
    let bob = create(&mut scenario, &mut town, BOB);
    quests::do_claim_daily(&mut alice, GREET, MONDAY + 1000);
    finish(scenario, town, alice, bob);
}

#[test, expected_failure(abort_code = quests::ENotDoneYet)]
fun what_was_done_before_the_day_began_does_not_count() {
    let (mut scenario, mut town) = start();
    let mut alice = create(&mut scenario, &mut town, ALICE);
    let bob = create(&mut scenario, &mut town, BOB);
    journal::do_greet(&mut alice, &bob);
    quests::do_claim_daily(&mut alice, GREET, MONDAY + 1000);
    finish(scenario, town, alice, bob);
}

#[test, expected_failure(abort_code = quests::EAlreadyDone)]
fun a_quest_pays_only_once_a_day() {
    let (mut scenario, mut town) = start();
    let mut alice = create(&mut scenario, &mut town, ALICE);
    let bob = create(&mut scenario, &mut town, BOB);
    let now = MONDAY + 1000;
    quests::dawn(&mut alice, now);
    journal::do_greet(&mut alice, &bob);
    quests::do_claim_daily(&mut alice, GREET, now);
    quests::do_claim_daily(&mut alice, GREET, now);
    finish(scenario, town, alice, bob);
}

#[test, expected_failure(abort_code = quests::ENotTodays)]
fun a_quest_from_another_day_does_not_pay() {
    let (mut scenario, mut town) = start();
    let mut alice = create(&mut scenario, &mut town, ALICE);
    let bob = create(&mut scenario, &mut town, BOB);
    quests::do_claim_daily(&mut alice, WORK, MONDAY + 1000);
    finish(scenario, town, alice, bob);
}

#[test]
fun all_three_pay_a_bonus_and_come_round_again_tomorrow() {
    let (mut scenario, mut town) = start();
    let mut alice = create(&mut scenario, &mut town, ALICE);
    let bob = create(&mut scenario, &mut town, BOB);
    alice.set_snow_for_testing(500);
    let now = MONDAY + 1000;
    // A yeti must have worked before it can send gifts.
    let mut shift = 0;
    while (shift < 5) {
        game::do_work(&mut alice, 0, 50, 99, now);
        shift = shift + 1;
    };
    alice.refill_chill_for_testing();
    quests::dawn(&mut alice, now);
    journal::do_greet(&mut alice, &bob);
    game::do_snack(&mut alice, now);
    scenario.next_tx(ALICE);
    let gift = game::do_send_gift(&mut alice, BOB, 10, 0, now, scenario.ctx());
    gift.deliver_for_testing(object::id_address(&bob));
    let xp = alice.xp();
    quests::do_claim_daily(&mut alice, GREET, now);
    quests::do_claim_daily(&mut alice, SNACK, now);
    quests::do_claim_daily(&mut alice, GIFT, now);
    assert_eq!(alice.xp(), xp + 15 + 15 + 15 + 25);
    // Tuesday is day 5 of the seven: its quests are the Well (5), work (0) and a call (2).
    let tuesday = now + DAY;
    quests::dawn(&mut alice, tuesday);
    assert!(!quests::daily_done(&alice, GREET));
    game::do_work(&mut alice, 0, 50, 99, tuesday);
    game::do_work(&mut alice, 0, 50, 99, tuesday);
    quests::do_claim_daily(&mut alice, WORK, tuesday);
    assert!(quests::daily_done(&alice, WORK));
    finish(scenario, town, alice, bob);
}

#[test]
fun a_mission_pays_once() {
    let (mut scenario, mut town) = start();
    let mut alice = create(&mut scenario, &mut town, ALICE);
    let bob = create(&mut scenario, &mut town, BOB);
    let now = MONDAY + 1000;
    game::do_work(&mut alice, 0, 50, 99, now);
    let xp = alice.xp();
    let snow = alice.snow();
    quests::do_claim_mission(&mut alice, 0, now);
    assert_eq!(alice.xp(), xp + 20);
    // 10 SNOW for the mission and 5 for beginning the day
    assert_eq!(alice.snow(), snow + 15);
    assert!(quests::mission_done(&alice, 0));
    assert!(!quests::mission_done(&alice, 1));
    finish(scenario, town, alice, bob);
}

#[test, expected_failure(abort_code = quests::EAlreadyDone)]
fun a_mission_does_not_pay_twice() {
    let (mut scenario, mut town) = start();
    let mut alice = create(&mut scenario, &mut town, ALICE);
    let bob = create(&mut scenario, &mut town, BOB);
    let now = MONDAY + 1000;
    game::do_work(&mut alice, 0, 50, 99, now);
    quests::do_claim_mission(&mut alice, 0, now);
    quests::do_claim_mission(&mut alice, 0, now);
    finish(scenario, town, alice, bob);
}

#[test, expected_failure(abort_code = quests::ENotDoneYet)]
fun a_mission_not_done_does_not_pay() {
    let (mut scenario, mut town) = start();
    let mut alice = create(&mut scenario, &mut town, ALICE);
    let bob = create(&mut scenario, &mut town, BOB);
    quests::do_claim_mission(&mut alice, 5, MONDAY + 1000);
    finish(scenario, town, alice, bob);
}
