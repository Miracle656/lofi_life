#[test_only]
module yeti_life::game_tests;

use std::unit_test::assert_eq;
use sui::test_scenario::{Self as ts, Scenario};
use yeti_life::game::{Self, Town, Yeti, Gift, AdminCap};

const ADMIN: address = @0xAD;
const ALICE: address = @0xA11CE;
const BOB: address = @0xB0B;
const PLAY_KEY: address = @0x5E55;

const WEEK: u64 = 604_800_000;
const DAY: u64 = 86_400_000;
/// A Monday, 00:00 UTC. The next Sunday boundary is six days later.
const MONDAY: u64 = 1_800_230_400_000;

// Rolls that land in each origin band: Summit < 10, Ridge < 55, Valley < 90, Stormborn < 100.
const SUMMIT_ROLL: u8 = 0;
const RIDGE_ROLL: u8 = 30;
const VALLEY_ROLL: u8 = 70;
const STORMBORN_ROLL: u8 = 95;

// Rolls that land in each life-event band.
const QUIET: u8 = 0;
const TIP: u8 = 70;
const FISH: u8 = 80;
const SLIP: u8 = 88;
const SNOWBALL: u8 = 93;
const AVALANCHE: u8 = 97;
const AURORA: u8 = 99;

const WHARF: u8 = 0;
const CAFE: u8 = 1;
const BAZAAR: u8 = 2;
const LODGE: u8 = 3;

// Furniture kinds, and the middle of a den's floor.
const RUG: u8 = 0;
const CUSHION: u8 = 1;
const ARMCHAIR: u8 = 2;
const BOOKSHELF: u8 = 7;
const MIDDLE: u8 = 128;

// Add-ons, as the bit each one has.
const SNOWMAN: u32 = 1;
const MAILBOX: u32 = 2;
const WOODPILE: u32 = 4;
const FENCE: u32 = 64;

// === Helpers ===

fun start(): (Scenario, Town) {
    let mut scenario = ts::begin(ADMIN);
    game::init_for_testing(scenario.ctx());
    scenario.next_tx(ALICE);
    let town = scenario.take_shared<Town>();
    (scenario, town)
}

fun create(scenario: &mut Scenario, town: &mut Town, who: address, roll: u8): Yeti {
    scenario.next_tx(who);
    game::new_yeti(town, 3, 7, 1, 2, 3, roll, MONDAY, scenario.ctx())
}

fun finish(scenario: Scenario, town: Town) {
    ts::return_shared(town);
    scenario.end();
}

// === Setup ===

#[test]
fun init_creates_admin_cap_and_weekly_town() {
    let (scenario, town) = start();
    assert_eq!(town.week_ms(), WEEK);
    assert_eq!(town.population(), 0);
    assert_eq!(town.well_goal(), 5_000);
    assert!(ts::has_most_recent_for_address<AdminCap>(ADMIN));
    finish(scenario, town);
}

#[test, expected_failure(abort_code = game::EBadTownConfig)]
fun town_week_must_be_at_least_a_minute() {
    let mut scenario = ts::begin(ADMIN);
    let town = game::new_town_for_testing(59_999, 0, 100, scenario.ctx());
    town.destroy_town_for_testing();
    scenario.end();
}

// === Creating a yeti ===

#[test]
fun each_origin_gets_its_starting_kit() {
    let (mut scenario, mut town) = start();

    let summit = create(&mut scenario, &mut town, @0x1, SUMMIT_ROLL);
    assert_eq!(summit.origin(), 0);
    assert_eq!(summit.snow(), 300);
    assert_eq!(summit.den(), 2);
    assert_eq!(summit.ice(), 5);
    assert_eq!(summit.chill(), 120);
    assert_eq!(summit.ice_needed(), 5);

    let ridge = create(&mut scenario, &mut town, @0x2, RIDGE_ROLL);
    assert_eq!(ridge.origin(), 1);
    assert_eq!(ridge.snow(), 120);
    assert_eq!(ridge.den(), 1);
    assert_eq!(ridge.ice(), 3);
    assert_eq!(ridge.chill(), 100);
    assert_eq!(ridge.ice_needed(), 3);

    let valley = create(&mut scenario, &mut town, @0x3, VALLEY_ROLL);
    assert_eq!(valley.origin(), 2);
    assert_eq!(valley.snow(), 80);
    assert_eq!(valley.ice(), 4);
    assert_eq!(valley.ice_needed(), 4);

    let storm = create(&mut scenario, &mut town, @0x4, STORMBORN_ROLL);
    assert_eq!(storm.origin(), 3);
    assert_eq!(storm.snow(), 40);
    assert_eq!(storm.den(), 0);
    assert_eq!(storm.chill(), 80);
    assert_eq!(storm.ice_needed(), 0);

    assert_eq!(town.population(), 4);
    summit.destroy_yeti_for_testing();
    ridge.destroy_yeti_for_testing();
    valley.destroy_yeti_for_testing();
    storm.destroy_yeti_for_testing();
    finish(scenario, town);
}

#[test]
fun origin_bands_have_the_documented_edges() {
    let (mut scenario, mut town) = start();
    let rolls: vector<u8> = vector[0, 9, 10, 54, 55, 89, 90, 99];
    let origins: vector<u8> = vector[0, 0, 1, 1, 2, 2, 3, 3];
    rolls.length().do!(|i| {
        let who = sui::address::from_u256(100 + (i as u256));
        let yeti = create(&mut scenario, &mut town, who, rolls[i]);
        assert_eq!(yeti.origin(), origins[i]);
        yeti.destroy_yeti_for_testing();
    });
    finish(scenario, town);
}

#[test, expected_failure(abort_code = game::EAlreadyCreated)]
fun one_yeti_per_address() {
    let (mut scenario, mut town) = start();
    let first = create(&mut scenario, &mut town, ALICE, RIDGE_ROLL);
    let second = create(&mut scenario, &mut town, ALICE, SUMMIT_ROLL);
    first.destroy_yeti_for_testing();
    second.destroy_yeti_for_testing();
    finish(scenario, town);
}

#[test]
fun yeti_id_is_derived_from_town_and_owner() {
    let (mut scenario, mut town) = start();
    let yeti = create(&mut scenario, &mut town, ALICE, RIDGE_ROLL);
    let expected = sui::derived_object::derive_address(object::id(&town), ALICE);
    assert_eq!(object::id(&yeti).to_address(), expected);
    assert_eq!(yeti.owner(), ALICE);
    assert_eq!(yeti.town(), object::id(&town));
    yeti.destroy_yeti_for_testing();
    finish(scenario, town);
}

#[test, expected_failure(abort_code = game::EBadName)]
fun name_words_must_be_in_range() {
    let (mut scenario, mut town) = start();
    let yeti = game::new_yeti(&mut town, 32, 0, 0, 0, 0, RIDGE_ROLL, MONDAY, scenario.ctx());
    yeti.destroy_yeti_for_testing();
    finish(scenario, town);
}

#[test]
fun first_thaw_skips_a_boundary_less_than_half_a_week_away() {
    let (mut scenario, mut town) = start();
    // Monday: Sunday is six days off, more than half a week, so it is the first Thaw.
    let early = create(&mut scenario, &mut town, ALICE, RIDGE_ROLL);
    assert_eq!(early.next_thaw_ms(), MONDAY + 6 * DAY);

    // Friday: Sunday is two days off, so the first Thaw is the Sunday after.
    scenario.next_tx(BOB);
    let late = game::new_yeti(&mut town, 1, 1, 0, 0, 0, RIDGE_ROLL, MONDAY + 4 * DAY, scenario.ctx());
    assert_eq!(late.next_thaw_ms(), MONDAY + 13 * DAY);

    early.destroy_yeti_for_testing();
    late.destroy_yeti_for_testing();
    finish(scenario, town);
}

#[test]
fun the_chosen_look_is_stored() {
    let (mut scenario, mut town) = start();
    let yeti = create(&mut scenario, &mut town, ALICE, RIDGE_ROLL);
    assert_eq!(yeti.fur(), 1);
    assert_eq!(yeti.skin(), 2);
    assert_eq!(yeti.tuft(), 3);
    yeti.destroy_yeti_for_testing();
    finish(scenario, town);
}

#[test, expected_failure(abort_code = game::EBadLook)]
fun a_fur_colour_past_the_palette_is_rejected() {
    let (mut scenario, mut town) = start();
    let yeti = game::new_yeti(&mut town, 0, 0, 8, 0, 0, RIDGE_ROLL, MONDAY, scenario.ctx());
    yeti.destroy_yeti_for_testing();
    finish(scenario, town);
}

#[test, expected_failure(abort_code = game::EBadLook)]
fun a_hair_style_past_the_list_is_rejected() {
    let (mut scenario, mut town) = start();
    let yeti = game::new_yeti(&mut town, 0, 0, 0, 0, 4, RIDGE_ROLL, MONDAY, scenario.ctx());
    yeti.destroy_yeti_for_testing();
    finish(scenario, town);
}

// === Play keys ===

#[test]
fun only_the_owner_can_play_a_yeti_with_no_play_key() {
    let (mut scenario, mut town) = start();
    let yeti = create(&mut scenario, &mut town, ALICE, RIDGE_ROLL);
    assert!(yeti.may_play(ALICE, MONDAY));
    assert!(!yeti.may_play(BOB, MONDAY));
    // The empty play key slot is the zero address, and it has no access either.
    assert!(!yeti.may_play(@0x0, MONDAY));
    yeti.destroy_yeti_for_testing();
    finish(scenario, town);
}

#[test]
fun a_play_key_works_until_it_expires() {
    let (mut scenario, mut town) = start();
    let mut yeti = create(&mut scenario, &mut town, ALICE, RIDGE_ROLL);
    yeti.grant_session(PLAY_KEY, DAY, MONDAY);
    assert_eq!(yeti.session_key(), PLAY_KEY);
    assert_eq!(yeti.session_expires_ms(), MONDAY + DAY);

    assert!(yeti.may_play(PLAY_KEY, MONDAY));
    assert!(yeti.may_play(PLAY_KEY, MONDAY + DAY - 1));
    assert!(!yeti.may_play(PLAY_KEY, MONDAY + DAY));
    // The owner never expires, and a stranger never gets in.
    assert!(yeti.may_play(ALICE, MONDAY + 400 * DAY));
    assert!(!yeti.may_play(BOB, MONDAY));
    yeti.destroy_yeti_for_testing();
    finish(scenario, town);
}

#[test]
fun approving_a_new_play_key_replaces_the_old_one() {
    let (mut scenario, mut town) = start();
    let mut yeti = create(&mut scenario, &mut town, ALICE, RIDGE_ROLL);
    yeti.grant_session(PLAY_KEY, 7 * DAY, MONDAY);
    yeti.grant_session(BOB, DAY, MONDAY);
    assert!(!yeti.may_play(PLAY_KEY, MONDAY));
    assert!(yeti.may_play(BOB, MONDAY));
    yeti.destroy_yeti_for_testing();
    finish(scenario, town);
}

#[test, expected_failure(abort_code = game::EBadSession)]
fun a_play_key_cannot_last_longer_than_thirty_days() {
    let (mut scenario, mut town) = start();
    let mut yeti = create(&mut scenario, &mut town, ALICE, RIDGE_ROLL);
    yeti.grant_session(PLAY_KEY, 30 * DAY + 1, MONDAY);
    yeti.destroy_yeti_for_testing();
    finish(scenario, town);
}

#[test, expected_failure(abort_code = game::EBadSession)]
fun a_play_key_needs_a_duration() {
    let (mut scenario, mut town) = start();
    let mut yeti = create(&mut scenario, &mut town, ALICE, RIDGE_ROLL);
    yeti.grant_session(PLAY_KEY, 0, MONDAY);
    yeti.destroy_yeti_for_testing();
    finish(scenario, town);
}

// === Work ===

#[test]
fun a_wharf_shift_pays_and_costs_chill() {
    let (mut scenario, mut town) = start();
    let mut yeti = create(&mut scenario, &mut town, ALICE, RIDGE_ROLL);
    yeti.do_work(WHARF, 0, QUIET, MONDAY);
    // Level 1: 40 * 11 / 10.
    assert_eq!(yeti.snow(), 120 + 44);
    assert_eq!(yeti.chill(), 80);
    assert_eq!(yeti.shifts(), 1);
    assert_eq!(yeti.xp(), 10);
    assert_eq!(yeti.earned(), 44);
    yeti.destroy_yeti_for_testing();
    finish(scenario, town);
}

#[test]
fun steady_jobs_ignore_the_pay_roll_and_risky_jobs_use_it() {
    let (mut scenario, mut town) = start();
    let mut yeti = create(&mut scenario, &mut town, ALICE, SUMMIT_ROLL);
    yeti.set_xp_for_testing(600); // level 5: every job unlocked, pay x1.5
    assert_eq!(yeti.level(), 5);

    let before = yeti.snow();
    yeti.do_work(WHARF, 99, QUIET, MONDAY);
    assert_eq!(yeti.snow() - before, 60); // 40 * 1.5, roll ignored

    let before = yeti.snow();
    yeti.do_work(CAFE, 0, QUIET, MONDAY);
    assert_eq!(yeti.snow() - before, 30); // (20 + 0) * 1.5

    let before = yeti.snow();
    yeti.do_work(CAFE, 99, QUIET, MONDAY);
    assert_eq!(yeti.snow() - before, 135); // (20 + 70) * 1.5

    yeti.set_snow_for_testing(0);
    yeti.refill_chill_for_testing();
    yeti.do_work(BAZAAR, 99, QUIET, MONDAY);
    assert_eq!(yeti.snow(), 255); // (10 + 160) * 1.5

    yeti.destroy_yeti_for_testing();
    finish(scenario, town);
}

#[test]
fun valley_yetis_spend_less_chill_per_shift() {
    let (mut scenario, mut town) = start();
    let mut yeti = create(&mut scenario, &mut town, ALICE, VALLEY_ROLL);
    yeti.do_work(WHARF, 0, QUIET, MONDAY);
    assert_eq!(yeti.chill(), 85);
    yeti.destroy_yeti_for_testing();
    finish(scenario, town);
}

#[test, expected_failure(abort_code = game::ELevelTooLow)]
fun locked_jobs_need_a_higher_level() {
    let (mut scenario, mut town) = start();
    let mut yeti = create(&mut scenario, &mut town, ALICE, RIDGE_ROLL);
    yeti.do_work(LODGE, 0, QUIET, MONDAY);
    yeti.destroy_yeti_for_testing();
    finish(scenario, town);
}

#[test, expected_failure(abort_code = game::EUnknownJob)]
fun unknown_jobs_are_rejected() {
    let (mut scenario, mut town) = start();
    let mut yeti = create(&mut scenario, &mut town, ALICE, RIDGE_ROLL);
    yeti.do_work(4, 0, QUIET, MONDAY);
    yeti.destroy_yeti_for_testing();
    finish(scenario, town);
}

#[test, expected_failure(abort_code = game::ETooWarm)]
fun an_overheated_yeti_cannot_work() {
    let (mut scenario, mut town) = start();
    let mut yeti = create(&mut scenario, &mut town, ALICE, RIDGE_ROLL);
    // 100 chill covers five 20-chill shifts; the sixth has none left.
    6u8.do!(|_| yeti.do_work(WHARF, 0, QUIET, MONDAY));
    yeti.destroy_yeti_for_testing();
    finish(scenario, town);
}

#[test]
fun chill_regenerates_over_time_and_keeps_the_remainder() {
    let (mut scenario, mut town) = start();
    let mut yeti = create(&mut scenario, &mut town, ALICE, RIDGE_ROLL);
    5u8.do!(|_| yeti.do_work(WHARF, 0, QUIET, MONDAY));
    assert_eq!(yeti.chill(), 0);

    // 100 chill per 8 hours, so 1 chill per 288 seconds.
    let eight_hours = WEEK / 21;
    yeti.settle(MONDAY + 287_999);
    assert_eq!(yeti.chill(), 0);
    yeti.settle(MONDAY + 288_000);
    assert_eq!(yeti.chill(), 1);
    // Checking in mid-interval must not throw away the partial progress.
    yeti.settle(MONDAY + 288_000 + 200_000);
    assert_eq!(yeti.chill(), 1);
    yeti.settle(MONDAY + 576_000);
    assert_eq!(yeti.chill(), 2);

    yeti.settle(MONDAY + eight_hours / 2);
    assert_eq!(yeti.chill(), 50);
    yeti.settle(MONDAY + eight_hours * 3);
    assert_eq!(yeti.chill(), 100); // capped at the Snow Hut's limit
    yeti.destroy_yeti_for_testing();
    finish(scenario, town);
}

#[test]
fun levels_follow_the_xp_curve() {
    assert_eq!(game::level_of(0), 1);
    assert_eq!(game::level_of(59), 1);
    assert_eq!(game::level_of(60), 2);
    assert_eq!(game::level_of(179), 2);
    assert_eq!(game::level_of(180), 3);
    assert_eq!(game::level_of(600), 5);
    assert_eq!(game::level_of(11_399), 19);
    assert_eq!(game::level_of(11_400), 20);
    assert_eq!(game::level_of(1_000_000_000), 20);
}

// === Life events ===

#[test]
fun life_events_apply_their_effects() {
    let (mut scenario, mut town) = start();
    let mut yeti = create(&mut scenario, &mut town, ALICE, RIDGE_ROLL);

    yeti.do_work(WHARF, 0, TIP, MONDAY);
    assert_eq!(yeti.last_event(), 1);
    assert_eq!(yeti.snow(), 120 + 44 + 25);

    yeti.do_work(WHARF, 0, FISH, MONDAY);
    assert_eq!(yeti.last_event(), 2);
    assert_eq!(yeti.chill(), 100 - 40 + 15);

    yeti.do_work(WHARF, 0, SLIP, MONDAY);
    assert_eq!(yeti.last_event(), 3);
    assert_eq!(yeti.chill(), 75 - 20 - 10);

    let xp = yeti.xp();
    yeti.do_work(WHARF, 0, SNOWBALL, MONDAY);
    assert_eq!(yeti.last_event(), 4);
    assert_eq!(yeti.xp(), xp + 10 + 10);

    yeti.set_snow_for_testing(156);
    yeti.do_work(WHARF, 0, AVALANCHE, MONDAY);
    assert_eq!(yeti.last_event(), 5);
    // 156 + 44 = 200, and 15% of 200 is 30.
    assert_eq!(yeti.snow(), 170);

    yeti.refill_chill_for_testing();
    yeti.do_work(WHARF, 0, AURORA, MONDAY);
    assert_eq!(yeti.last_event(), 6);
    assert_eq!(yeti.chill(), 100);

    yeti.destroy_yeti_for_testing();
    finish(scenario, town);
}

#[test]
fun avalanche_loss_is_capped() {
    let (mut scenario, mut town) = start();
    let mut yeti = create(&mut scenario, &mut town, ALICE, RIDGE_ROLL);
    yeti.set_snow_for_testing(10_000);
    yeti.do_work(WHARF, 0, AVALANCHE, MONDAY);
    assert_eq!(yeti.snow(), 10_000 + 44 - 60);
    yeti.destroy_yeti_for_testing();
    finish(scenario, town);
}

#[test]
fun a_slip_never_takes_chill_below_zero() {
    let (mut scenario, mut town) = start();
    let mut yeti = create(&mut scenario, &mut town, ALICE, RIDGE_ROLL);
    4u8.do!(|_| yeti.do_work(WHARF, 0, QUIET, MONDAY));
    yeti.do_work(WHARF, 0, SLIP, MONDAY);
    assert_eq!(yeti.chill(), 0);
    yeti.destroy_yeti_for_testing();
    finish(scenario, town);
}

#[test]
fun stormborn_yetis_shrug_off_bad_events() {
    let (mut scenario, mut town) = start();
    let mut yeti = create(&mut scenario, &mut town, ALICE, STORMBORN_ROLL);
    yeti.do_work(WHARF, 0, AVALANCHE, MONDAY);
    assert_eq!(yeti.last_event(), 0);
    assert_eq!(yeti.snow(), 40 + 44);
    yeti.do_work(WHARF, 0, SLIP, MONDAY);
    assert_eq!(yeti.last_event(), 0);
    assert_eq!(yeti.chill(), 80 - 40);
    // Good events still land.
    yeti.do_work(WHARF, 0, TIP, MONDAY);
    assert_eq!(yeti.last_event(), 1);
    yeti.destroy_yeti_for_testing();
    finish(scenario, town);
}

// === Training, snacks, hats ===

#[test]
fun training_trades_snow_and_chill_for_xp() {
    let (mut scenario, mut town) = start();
    let mut yeti = create(&mut scenario, &mut town, ALICE, RIDGE_ROLL);
    yeti.do_train(MONDAY);
    assert_eq!(yeti.snow(), 60);
    assert_eq!(yeti.chill(), 85);
    assert_eq!(yeti.xp(), 40);
    yeti.do_train(MONDAY);
    assert_eq!(yeti.level(), 2);
    yeti.destroy_yeti_for_testing();
    finish(scenario, town);
}

#[test, expected_failure(abort_code = game::ENotEnoughSnow)]
fun training_needs_snow() {
    let (mut scenario, mut town) = start();
    let mut yeti = create(&mut scenario, &mut town, ALICE, STORMBORN_ROLL);
    yeti.do_train(MONDAY);
    yeti.destroy_yeti_for_testing();
    finish(scenario, town);
}

#[test]
fun one_snow_cone_per_day() {
    let (mut scenario, mut town) = start();
    let mut yeti = create(&mut scenario, &mut town, ALICE, RIDGE_ROLL);
    3u8.do!(|_| yeti.do_work(WHARF, 0, QUIET, MONDAY));
    assert_eq!(yeti.chill(), 40);
    let snow = yeti.snow();
    yeti.do_snack(MONDAY);
    assert_eq!(yeti.chill(), 70);
    assert_eq!(yeti.snow(), snow - 15);
    // A full day later it works again; chill has also regenerated to the cap by then.
    yeti.do_snack(MONDAY + DAY);
    assert_eq!(yeti.chill(), 100);
    yeti.destroy_yeti_for_testing();
    finish(scenario, town);
}

#[test, expected_failure(abort_code = game::ESnackTooSoon)]
fun a_second_snow_cone_the_same_day_is_refused() {
    let (mut scenario, mut town) = start();
    let mut yeti = create(&mut scenario, &mut town, ALICE, RIDGE_ROLL);
    yeti.do_snack(MONDAY);
    yeti.do_snack(MONDAY + DAY - 1);
    yeti.destroy_yeti_for_testing();
    finish(scenario, town);
}

#[test]
fun hats_cost_snow_and_are_worn() {
    let (mut scenario, mut town) = start();
    let mut yeti = create(&mut scenario, &mut town, ALICE, SUMMIT_ROLL);
    yeti.do_buy_hat(2, MONDAY);
    assert_eq!(yeti.hat(), 2);
    assert_eq!(yeti.snow(), 50);
    yeti.destroy_yeti_for_testing();
    finish(scenario, town);
}

#[test, expected_failure(abort_code = game::EUnknownHat)]
fun hat_zero_cannot_be_bought() {
    let (mut scenario, mut town) = start();
    let mut yeti = create(&mut scenario, &mut town, ALICE, SUMMIT_ROLL);
    yeti.do_buy_hat(0, MONDAY);
    yeti.destroy_yeti_for_testing();
    finish(scenario, town);
}

#[test, expected_failure(abort_code = game::EUnknownHat)]
fun hats_past_the_catalogue_are_rejected() {
    let (mut scenario, mut town) = start();
    let mut yeti = create(&mut scenario, &mut town, ALICE, SUMMIT_ROLL);
    yeti.do_buy_hat(5, MONDAY);
    yeti.destroy_yeti_for_testing();
    finish(scenario, town);
}

// === Dens and the Thaw ===

#[test]
fun buying_ice_and_upgrading_the_den() {
    let (mut scenario, mut town) = start();
    let mut yeti = create(&mut scenario, &mut town, ALICE, STORMBORN_ROLL);
    yeti.set_snow_for_testing(1_500);

    yeti.do_upgrade_den(MONDAY);
    assert_eq!(yeti.den(), 1);
    assert_eq!(yeti.snow(), 1_300);

    yeti.do_buy_ice(4, MONDAY);
    assert_eq!(yeti.ice(), 4);
    assert_eq!(yeti.snow(), 1_060);

    yeti.do_upgrade_den(MONDAY);
    assert_eq!(yeti.den(), 2);
    assert_eq!(yeti.snow(), 160);
    assert_eq!(yeti.ice_needed(), 6);
    yeti.destroy_yeti_for_testing();
    finish(scenario, town);
}

#[test, expected_failure(abort_code = game::ENoDen)]
fun a_snowbank_cannot_hold_ice() {
    let (mut scenario, mut town) = start();
    let mut yeti = create(&mut scenario, &mut town, ALICE, STORMBORN_ROLL);
    yeti.do_buy_ice(1, MONDAY);
    yeti.destroy_yeti_for_testing();
    finish(scenario, town);
}

#[test, expected_failure(abort_code = game::EDenMaxed)]
fun the_glacier_lodge_is_the_top_tier() {
    let (mut scenario, mut town) = start();
    let mut yeti = create(&mut scenario, &mut town, ALICE, SUMMIT_ROLL);
    yeti.set_snow_for_testing(100_000);
    yeti.do_upgrade_den(MONDAY);
    yeti.do_upgrade_den(MONDAY);
    yeti.destroy_yeti_for_testing();
    finish(scenario, town);
}

#[test]
fun a_stocked_den_survives_the_thaw_and_builds_a_streak() {
    let (mut scenario, mut town) = start();
    let mut yeti = create(&mut scenario, &mut town, ALICE, RIDGE_ROLL);
    let first_thaw = yeti.next_thaw_ms();

    yeti.settle(first_thaw - 1);
    assert_eq!(yeti.streak(), 0);
    assert_eq!(yeti.ice(), 3);

    yeti.settle(first_thaw);
    assert_eq!(yeti.streak(), 1);
    assert_eq!(yeti.ice(), 0);
    assert_eq!(yeti.den(), 1);
    assert_eq!(yeti.next_thaw_ms(), first_thaw + WEEK);
    yeti.destroy_yeti_for_testing();
    finish(scenario, town);
}

#[test]
fun an_empty_den_melts_down_a_tier() {
    let (mut scenario, mut town) = start();
    let mut yeti = create(&mut scenario, &mut town, ALICE, RIDGE_ROLL);
    let first_thaw = yeti.next_thaw_ms();
    yeti.settle(first_thaw); // survives on the starting ice
    yeti.settle(first_thaw + WEEK); // nothing left
    assert_eq!(yeti.den(), 0);
    assert_eq!(yeti.streak(), 0);
    assert_eq!(yeti.best_streak(), 1);
    assert_eq!(yeti.evictions(), 1);
    // Losing the hut lowers the chill cap, but chill already banked is kept.
    assert_eq!(yeti.chill(), 100);
    yeti.destroy_yeti_for_testing();
    finish(scenario, town);
}

#[test]
fun a_long_absence_settles_in_one_step() {
    let (mut scenario, mut town) = start();
    let mut yeti = create(&mut scenario, &mut town, ALICE, SUMMIT_ROLL);
    yeti.set_snow_for_testing(10_000);
    yeti.do_buy_ice(10, MONDAY); // 15 blocks at 5 per Thaw: three Thaws covered
    let first_thaw = yeti.next_thaw_ms();

    // Away for ten Thaws: three survived, then the Ice Cave and the Snow Hut melt in turn.
    yeti.settle(first_thaw + 9 * WEEK + 5);
    assert_eq!(yeti.den(), 0);
    assert_eq!(yeti.ice(), 0);
    assert_eq!(yeti.streak(), 0);
    assert_eq!(yeti.best_streak(), 3);
    assert_eq!(yeti.evictions(), 2);
    assert_eq!(yeti.next_thaw_ms(), first_thaw + 10 * WEEK);
    yeti.destroy_yeti_for_testing();
    finish(scenario, town);
}

#[test]
fun leftover_ice_melts_when_a_den_is_lost() {
    let (mut scenario, mut town) = start();
    let mut yeti = create(&mut scenario, &mut town, ALICE, RIDGE_ROLL);
    yeti.set_snow_for_testing(1_000);
    yeti.do_buy_ice(2, MONDAY); // 5 blocks: one Thaw (3) with 2 left over, not enough for a second
    let first_thaw = yeti.next_thaw_ms();
    yeti.settle(first_thaw + WEEK);
    assert_eq!(yeti.den(), 0);
    assert_eq!(yeti.ice(), 0);
    assert_eq!(yeti.best_streak(), 1);
    yeti.destroy_yeti_for_testing();
    finish(scenario, town);
}

#[test]
fun a_snowbank_yeti_just_moves_to_the_next_week() {
    let (mut scenario, mut town) = start();
    let mut yeti = create(&mut scenario, &mut town, ALICE, STORMBORN_ROLL);
    let first_thaw = yeti.next_thaw_ms();
    yeti.settle(first_thaw + 3 * WEEK);
    assert_eq!(yeti.den(), 0);
    assert_eq!(yeti.evictions(), 0);
    assert_eq!(yeti.next_thaw_ms(), first_thaw + 4 * WEEK);
    yeti.destroy_yeti_for_testing();
    finish(scenario, town);
}

#[test]
fun a_fast_town_scales_every_timer() {
    let mut scenario = ts::begin(ADMIN);
    // A ten-minute week: Thaw every 600 s, a full 100 chill in about 28.6 s.
    let mut town = game::new_town_for_testing(600_000, 1_000_000, 100, scenario.ctx());
    scenario.next_tx(ALICE);
    let mut yeti = game::new_yeti(&mut town, 0, 0, 0, 0, 0, RIDGE_ROLL, 1_000_000, scenario.ctx());
    assert_eq!(yeti.next_thaw_ms(), 1_600_000);
    5u8.do!(|_| yeti.do_work(WHARF, 0, QUIET, 1_000_000));
    yeti.settle(1_000_000 + 14_286);
    assert_eq!(yeti.chill(), 50);
    yeti.settle(1_000_000 + 28_571);
    assert_eq!(yeti.chill(), 100);
    yeti.destroy_yeti_for_testing();
    town.destroy_town_for_testing();
    scenario.end();
}

// === Gifts ===

#[test]
fun a_gift_moves_snow_between_yetis() {
    let (mut scenario, mut town) = start();
    let mut alice = create(&mut scenario, &mut town, ALICE, RIDGE_ROLL);
    let mut bob = create(&mut scenario, &mut town, BOB, RIDGE_ROLL);
    3u8.do!(|_| alice.do_work(WHARF, 0, QUIET, MONDAY));
    let before = alice.snow();

    scenario.next_tx(ALICE);
    let gift = alice.do_send_gift(BOB, 50, 2, MONDAY, scenario.ctx());
    assert_eq!(gift.gift_amount(), 50);
    assert_eq!(alice.snow(), before - 50);
    assert_eq!(alice.gifted(), 50);

    bob.do_open_gift(gift, MONDAY);
    assert_eq!(bob.snow(), 170);

    alice.destroy_yeti_for_testing();
    bob.destroy_yeti_for_testing();
    finish(scenario, town);
}

#[test]
fun a_gift_sent_to_a_yeti_can_be_received_by_it() {
    let (mut scenario, mut town) = start();
    let mut alice = create(&mut scenario, &mut town, ALICE, RIDGE_ROLL);
    let mut bob = create(&mut scenario, &mut town, BOB, RIDGE_ROLL);
    3u8.do!(|_| alice.do_work(WHARF, 0, QUIET, MONDAY));

    scenario.next_tx(ALICE);
    let gift = alice.do_send_gift(BOB, 10, 0, MONDAY, scenario.ctx());
    // `send_gift` delivers to the address derived from the town and the recipient,
    // which is the recipient's yeti.
    let bob_yeti = sui::derived_object::derive_address(object::id(&town), BOB);
    assert_eq!(bob_yeti, object::id(&bob).to_address());
    game::deliver_for_testing(gift, bob_yeti);

    scenario.next_tx(BOB);
    let ticket = ts::most_recent_receiving_ticket<Gift>(&object::id(&bob));
    bob.receive_gift_for_testing(ticket, MONDAY);
    assert_eq!(bob.snow(), 130);

    alice.destroy_yeti_for_testing();
    bob.destroy_yeti_for_testing();
    finish(scenario, town);
}

#[test, expected_failure(abort_code = game::EMustWorkFirst)]
fun a_new_yeti_cannot_gift_its_starting_snow() {
    let (mut scenario, mut town) = start();
    let mut alice = create(&mut scenario, &mut town, ALICE, SUMMIT_ROLL);
    let gift = alice.do_send_gift(BOB, 10, 0, MONDAY, scenario.ctx());
    game::deliver_for_testing(gift, BOB);
    alice.destroy_yeti_for_testing();
    finish(scenario, town);
}

#[test, expected_failure(abort_code = game::ESelfGift)]
fun a_yeti_cannot_gift_itself() {
    let (mut scenario, mut town) = start();
    let mut alice = create(&mut scenario, &mut town, ALICE, RIDGE_ROLL);
    3u8.do!(|_| alice.do_work(WHARF, 0, QUIET, MONDAY));
    let gift = alice.do_send_gift(ALICE, 10, 0, MONDAY, scenario.ctx());
    game::deliver_for_testing(gift, ALICE);
    alice.destroy_yeti_for_testing();
    finish(scenario, town);
}

#[test, expected_failure(abort_code = game::ENotEnoughSnow)]
fun a_gift_cannot_exceed_the_senders_snow() {
    let (mut scenario, mut town) = start();
    let mut alice = create(&mut scenario, &mut town, ALICE, RIDGE_ROLL);
    3u8.do!(|_| alice.do_work(WHARF, 0, QUIET, MONDAY));
    let gift = alice.do_send_gift(BOB, 1_000_000, 0, MONDAY, scenario.ctx());
    game::deliver_for_testing(gift, BOB);
    alice.destroy_yeti_for_testing();
    finish(scenario, town);
}

// === The Well ===

#[test]
fun donations_fill_the_well_and_raise_the_next_goal() {
    let (mut scenario, mut town) = start();
    let mut yeti = create(&mut scenario, &mut town, ALICE, RIDGE_ROLL);
    yeti.set_snow_for_testing(20_000);

    town.do_donate(&mut yeti, 2_000, MONDAY);
    assert_eq!(town.well_raised(), 2_000);
    assert_eq!(town.wells_built(), 0);
    assert_eq!(yeti.well_donated(), 2_000);

    town.do_donate(&mut yeti, 3_500, MONDAY);
    assert_eq!(town.wells_built(), 1);
    assert_eq!(town.well_raised(), 500);
    assert_eq!(town.well_goal(), 7_500);

    // One large donation can finish more than one well: 500 + 14,000 covers
    // the 7,500 goal with 7,000 over, which is short of the next goal of 11,250.
    town.do_donate(&mut yeti, 14_000, MONDAY);
    assert_eq!(town.wells_built(), 2);
    assert_eq!(town.well_raised(), 7_000);
    assert_eq!(town.well_goal(), 11_250);
    assert_eq!(yeti.snow(), 500);

    yeti.destroy_yeti_for_testing();
    finish(scenario, town);
}

#[test, expected_failure(abort_code = game::EWrongTown)]
fun a_yeti_can_only_donate_to_its_own_town() {
    let (mut scenario, mut town) = start();
    let mut yeti = create(&mut scenario, &mut town, ALICE, RIDGE_ROLL);
    let mut other = game::new_town_for_testing(WEEK, 0, 100, scenario.ctx());
    other.do_donate(&mut yeti, 10, MONDAY);
    other.destroy_town_for_testing();
    yeti.destroy_yeti_for_testing();
    finish(scenario, town);
}

#[test, expected_failure(abort_code = game::EBadAmount)]
fun a_donation_must_be_above_zero() {
    let (mut scenario, mut town) = start();
    let mut yeti = create(&mut scenario, &mut town, ALICE, RIDGE_ROLL);
    town.do_donate(&mut yeti, 0, MONDAY);
    yeti.destroy_yeti_for_testing();
    finish(scenario, town);
}

// === Building on a den ===

#[test]
fun a_new_yeti_has_built_nothing() {
    let (mut scenario, mut town) = start();
    let yeti = create(&mut scenario, &mut town, ALICE, RIDGE_ROLL);
    assert_eq!(yeti.furniture_placed(), 0);
    assert_eq!(yeti.furniture_owned(ARMCHAIR), 0);
    assert_eq!(yeti.addons(), 0);
    assert_eq!(yeti.addons_owned(), 0);
    yeti.destroy_yeti_for_testing();
    finish(scenario, town);
}

#[test]
fun furnishing_buys_what_is_new_and_stores_the_layout() {
    let (mut scenario, mut town) = start();
    let mut yeti = create(&mut scenario, &mut town, ALICE, RIDGE_ROLL);
    yeti.set_snow_for_testing(1_000);

    // A rug (40) in the middle of the room and an armchair (90) beside it.
    yeti.do_furnish(vector[RUG, MIDDLE, MIDDLE, 0, ARMCHAIR, 150, 110, 4], MONDAY);
    assert_eq!(yeti.snow(), 870);
    assert_eq!(yeti.furniture_placed(), 2);
    assert_eq!(yeti.furniture_owned(RUG), 1);
    assert_eq!(yeti.furniture_owned(ARMCHAIR), 1);
    assert_eq!(yeti.furniture_owned(CUSHION), 0);
    let (kind, x, z, turn) = yeti.furniture_at(1);
    assert_eq!(kind, ARMCHAIR);
    assert_eq!(x, 150);
    assert_eq!(z, 110);
    assert_eq!(turn, 4);

    yeti.destroy_yeti_for_testing();
    finish(scenario, town);
}

#[test]
fun moving_furniture_and_putting_it_away_are_free() {
    let (mut scenario, mut town) = start();
    let mut yeti = create(&mut scenario, &mut town, ALICE, RIDGE_ROLL);
    yeti.set_snow_for_testing(1_000);
    yeti.do_furnish(vector[RUG, MIDDLE, MIDDLE, 0, ARMCHAIR, 150, 110, 4], MONDAY);
    assert_eq!(yeti.snow(), 870);

    // The same two pieces somewhere else cost nothing.
    yeti.do_furnish(vector[ARMCHAIR, 100, 100, 9, RUG, 140, 140, 0], MONDAY);
    assert_eq!(yeti.snow(), 870);
    let (kind, x, _, turn) = yeti.furniture_at(0);
    assert_eq!(kind, ARMCHAIR);
    assert_eq!(x, 100);
    assert_eq!(turn, 9);

    // Put everything away: nothing is refunded, and it is all still owned.
    yeti.do_furnish(vector[], MONDAY);
    assert_eq!(yeti.snow(), 870);
    assert_eq!(yeti.furniture_placed(), 0);
    assert_eq!(yeti.furniture_owned(RUG), 1);
    assert_eq!(yeti.furniture_owned(ARMCHAIR), 1);

    // Bringing the armchair back out is free too.
    yeti.do_furnish(vector[ARMCHAIR, MIDDLE, MIDDLE, 0], MONDAY);
    assert_eq!(yeti.snow(), 870);
    assert_eq!(yeti.furniture_placed(), 1);

    yeti.destroy_yeti_for_testing();
    finish(scenario, town);
}

#[test]
fun more_of_a_kind_costs_only_the_extra_pieces() {
    let (mut scenario, mut town) = start();
    let mut yeti = create(&mut scenario, &mut town, ALICE, RIDGE_ROLL);
    yeti.set_snow_for_testing(1_000);
    yeti.do_furnish(vector[ARMCHAIR, MIDDLE, MIDDLE, 0], MONDAY);
    assert_eq!(yeti.snow(), 910);

    // Three armchairs: one is owned already, so two are bought.
    yeti.do_furnish(
        vector[ARMCHAIR, 100, 128, 0, ARMCHAIR, 128, 128, 0, ARMCHAIR, 156, 128, 0],
        MONDAY,
    );
    assert_eq!(yeti.snow(), 730);
    assert_eq!(yeti.furniture_owned(ARMCHAIR), 3);

    yeti.destroy_yeti_for_testing();
    finish(scenario, town);
}

#[test]
fun a_den_holds_twenty_four_pieces() {
    let (mut scenario, mut town) = start();
    let mut yeti = create(&mut scenario, &mut town, ALICE, RIDGE_ROLL);
    yeti.set_snow_for_testing(1_000);
    let mut layout = vector[];
    24u8.do!(|index| layout.append(vector[CUSHION, 100 + index, MIDDLE, 0]));
    yeti.do_furnish(layout, MONDAY);
    assert_eq!(yeti.furniture_placed(), 24);
    assert_eq!(yeti.snow(), 1_000 - 24 * 30);
    yeti.destroy_yeti_for_testing();
    finish(scenario, town);
}

#[test, expected_failure(abort_code = game::ETooMuchFurniture)]
fun a_twenty_fifth_piece_is_refused() {
    let (mut scenario, mut town) = start();
    let mut yeti = create(&mut scenario, &mut town, ALICE, RIDGE_ROLL);
    yeti.set_snow_for_testing(1_000);
    let mut layout = vector[];
    25u8.do!(|index| layout.append(vector[CUSHION, 100 + index, MIDDLE, 0]));
    yeti.do_furnish(layout, MONDAY);
    yeti.destroy_yeti_for_testing();
    finish(scenario, town);
}

#[test]
fun furniture_can_stand_right_up_to_the_wall() {
    let (mut scenario, mut town) = start();
    let mut yeti = create(&mut scenario, &mut town, ALICE, RIDGE_ROLL);
    yeti.set_snow_for_testing(1_000);
    // 9.5 m east of the middle, and 6.7 m east and south: both just inside the reach.
    yeti.do_furnish(vector[CUSHION, 223, MIDDLE, 0, CUSHION, 195, 195, 15, CUSHION, 33, MIDDLE, 0], MONDAY);
    assert_eq!(yeti.furniture_placed(), 3);
    yeti.destroy_yeti_for_testing();
    finish(scenario, town);
}

#[test, expected_failure(abort_code = game::EBadPlacement)]
fun furniture_cannot_stand_outside_the_room() {
    let (mut scenario, mut town) = start();
    let mut yeti = create(&mut scenario, &mut town, ALICE, RIDGE_ROLL);
    yeti.do_furnish(vector[CUSHION, 224, MIDDLE, 0], MONDAY);
    yeti.destroy_yeti_for_testing();
    finish(scenario, town);
}

#[test, expected_failure(abort_code = game::EBadPlacement)]
fun a_corner_past_the_round_wall_is_outside_too() {
    let (mut scenario, mut town) = start();
    let mut yeti = create(&mut scenario, &mut town, ALICE, RIDGE_ROLL);
    yeti.do_furnish(vector[CUSHION, 196, 196, 0], MONDAY);
    yeti.destroy_yeti_for_testing();
    finish(scenario, town);
}

#[test, expected_failure(abort_code = game::EBadPlacement)]
fun furniture_faces_one_of_sixteen_directions() {
    let (mut scenario, mut town) = start();
    let mut yeti = create(&mut scenario, &mut town, ALICE, RIDGE_ROLL);
    yeti.do_furnish(vector[CUSHION, MIDDLE, MIDDLE, 16], MONDAY);
    yeti.destroy_yeti_for_testing();
    finish(scenario, town);
}

#[test, expected_failure(abort_code = game::EUnknownFurniture)]
fun furniture_past_the_catalogue_is_rejected() {
    let (mut scenario, mut town) = start();
    let mut yeti = create(&mut scenario, &mut town, ALICE, RIDGE_ROLL);
    yeti.do_furnish(vector[16, MIDDLE, MIDDLE, 0], MONDAY);
    yeti.destroy_yeti_for_testing();
    finish(scenario, town);
}

#[test, expected_failure(abort_code = game::EBadLayout)]
fun a_layout_must_be_whole_pieces() {
    let (mut scenario, mut town) = start();
    let mut yeti = create(&mut scenario, &mut town, ALICE, RIDGE_ROLL);
    yeti.do_furnish(vector[CUSHION, MIDDLE, MIDDLE, 0, CUSHION], MONDAY);
    yeti.destroy_yeti_for_testing();
    finish(scenario, town);
}

#[test, expected_failure(abort_code = game::ENotEnoughSnow)]
fun furniture_needs_snow() {
    let (mut scenario, mut town) = start();
    // A Ridge-born yeti starts with 120 SNOW; a rug and an armchair come to 130.
    let mut yeti = create(&mut scenario, &mut town, ALICE, RIDGE_ROLL);
    yeti.do_furnish(vector[RUG, MIDDLE, MIDDLE, 0, ARMCHAIR, 150, 110, 4], MONDAY);
    yeti.destroy_yeti_for_testing();
    finish(scenario, town);
}

#[test, expected_failure(abort_code = game::ENotUnlocked)]
fun better_furniture_needs_a_higher_level() {
    let (mut scenario, mut town) = start();
    let mut yeti = create(&mut scenario, &mut town, ALICE, RIDGE_ROLL);
    yeti.set_snow_for_testing(1_000);
    yeti.do_furnish(vector[BOOKSHELF, MIDDLE, MIDDLE, 0], MONDAY);
    yeti.destroy_yeti_for_testing();
    finish(scenario, town);
}

#[test]
fun furniture_unlocks_with_level_and_stays_owned() {
    let (mut scenario, mut town) = start();
    let mut yeti = create(&mut scenario, &mut town, ALICE, RIDGE_ROLL);
    yeti.set_snow_for_testing(1_000);
    yeti.set_xp_for_testing(60);
    assert_eq!(yeti.level(), 2);
    yeti.do_furnish(vector[BOOKSHELF, MIDDLE, MIDDLE, 0], MONDAY);
    assert_eq!(yeti.snow(), 880);
    assert_eq!(yeti.furniture_owned(BOOKSHELF), 1);
    yeti.destroy_yeti_for_testing();
    finish(scenario, town);
}

#[test]
fun a_den_that_melts_keeps_its_furniture() {
    let (mut scenario, mut town) = start();
    let mut yeti = create(&mut scenario, &mut town, ALICE, RIDGE_ROLL);
    yeti.set_snow_for_testing(1_000);
    yeti.do_furnish(vector[ARMCHAIR, 150, 110, 4], MONDAY);

    // Three ice lasts one Thaw. Rearranging after the second finds the den melted to a
    // Snowbank, with the armchair still owned and still where it was put.
    yeti.do_furnish(vector[ARMCHAIR, 150, 110, 4, RUG, MIDDLE, MIDDLE, 0], MONDAY + 2 * WEEK);
    assert_eq!(yeti.den(), 0);
    assert_eq!(yeti.furniture_placed(), 2);
    assert_eq!(yeti.snow(), 870);

    yeti.destroy_yeti_for_testing();
    finish(scenario, town);
}

#[test]
fun addons_are_paid_for_once() {
    let (mut scenario, mut town) = start();
    let mut yeti = create(&mut scenario, &mut town, ALICE, RIDGE_ROLL);
    yeti.set_snow_for_testing(1_000);

    // A snowman (60) and a woodpile (70).
    yeti.do_build(SNOWMAN | WOODPILE, MONDAY);
    assert_eq!(yeti.snow(), 870);
    assert_eq!(yeti.addons(), SNOWMAN | WOODPILE);
    assert_eq!(yeti.addons_owned(), SNOWMAN | WOODPILE);

    // Taking the woodpile down is free, and it is still owned.
    yeti.do_build(SNOWMAN, MONDAY);
    assert_eq!(yeti.snow(), 870);
    assert_eq!(yeti.addons(), SNOWMAN);
    assert_eq!(yeti.addons_owned(), SNOWMAN | WOODPILE);

    // Putting it back up is free; the mailbox (90) is new and is paid for.
    yeti.do_build(SNOWMAN | WOODPILE | MAILBOX, MONDAY);
    assert_eq!(yeti.snow(), 780);
    assert_eq!(yeti.addons(), SNOWMAN | WOODPILE | MAILBOX);

    // Add-ons and furniture are kept side by side.
    yeti.do_furnish(vector[RUG, MIDDLE, MIDDLE, 0], MONDAY);
    assert_eq!(yeti.addons(), SNOWMAN | WOODPILE | MAILBOX);
    assert_eq!(yeti.furniture_placed(), 1);

    yeti.destroy_yeti_for_testing();
    finish(scenario, town);
}

#[test, expected_failure(abort_code = game::EUnknownAddon)]
fun addons_past_the_catalogue_are_rejected() {
    let (mut scenario, mut town) = start();
    let mut yeti = create(&mut scenario, &mut town, ALICE, RIDGE_ROLL);
    yeti.do_build(1 << 12, MONDAY);
    yeti.destroy_yeti_for_testing();
    finish(scenario, town);
}

#[test, expected_failure(abort_code = game::ENotUnlocked)]
fun better_addons_need_a_higher_level() {
    let (mut scenario, mut town) = start();
    let mut yeti = create(&mut scenario, &mut town, ALICE, RIDGE_ROLL);
    yeti.set_snow_for_testing(1_000);
    yeti.do_build(FENCE, MONDAY);
    yeti.destroy_yeti_for_testing();
    finish(scenario, town);
}

#[test, expected_failure(abort_code = game::ENotEnoughSnow)]
fun addons_need_snow() {
    let (mut scenario, mut town) = start();
    // A Stormborn yeti starts with 40 SNOW; a snowman is 60.
    let mut yeti = create(&mut scenario, &mut town, ALICE, STORMBORN_ROLL);
    yeti.do_build(SNOWMAN, MONDAY);
    yeti.destroy_yeti_for_testing();
    finish(scenario, town);
}
