#[test_only]
module yeti_life::market_tests;

use std::unit_test::assert_eq;
use sui::coin::{Self, Coin};
use sui::sui::SUI;
use sui::test_scenario as ts;
use yeti_life::market::{Self, Offer};

/// A stand-in for whatever token is being sold.
public struct DEEP has drop {}

const SELLER: address = @0x5E11;
const BUYER: address = @0xB0B;

/// The seller puts 20 DEEP up for 500 SUI.
fun offer_made(): ts::Scenario {
    let mut scenario = ts::begin(SELLER);
    market::make<DEEP, SUI>(coin::mint_for_testing<DEEP>(20, scenario.ctx()), 500, scenario.ctx());
    scenario
}

#[test]
fun an_offer_is_taken_for_its_price() {
    let mut scenario = offer_made();

    scenario.next_tx(BUYER);
    let offer = scenario.take_shared<Offer<DEEP, SUI>>();
    assert_eq!(offer.seller(), SELLER);
    assert_eq!(offer.amount(), 20);
    assert_eq!(offer.price(), 500);
    let goods = market::take(offer, coin::mint_for_testing<SUI>(500, scenario.ctx()), scenario.ctx());
    assert_eq!(goods.value(), 20);
    goods.burn_for_testing();

    // The payment went to the seller, and the offer is gone.
    scenario.next_tx(SELLER);
    let payment = scenario.take_from_address<Coin<SUI>>(SELLER);
    assert_eq!(payment.value(), 500);
    payment.burn_for_testing();
    assert!(!ts::has_most_recent_shared<Offer<DEEP, SUI>>());
    scenario.end();
}

#[test, expected_failure(abort_code = market::EWrongPayment)]
fun paying_less_than_the_price_is_refused() {
    let mut scenario = offer_made();
    scenario.next_tx(BUYER);
    let offer = scenario.take_shared<Offer<DEEP, SUI>>();
    let goods = market::take(offer, coin::mint_for_testing<SUI>(499, scenario.ctx()), scenario.ctx());
    goods.burn_for_testing();
    scenario.end();
}

#[test, expected_failure(abort_code = market::EWrongPayment)]
fun paying_more_than_the_price_is_refused_too() {
    let mut scenario = offer_made();
    scenario.next_tx(BUYER);
    let offer = scenario.take_shared<Offer<DEEP, SUI>>();
    let goods = market::take(offer, coin::mint_for_testing<SUI>(501, scenario.ctx()), scenario.ctx());
    goods.burn_for_testing();
    scenario.end();
}

#[test]
fun the_seller_can_withdraw_an_offer() {
    let mut scenario = offer_made();
    scenario.next_tx(SELLER);
    let offer = scenario.take_shared<Offer<DEEP, SUI>>();
    let goods = market::withdraw(offer, scenario.ctx());
    assert_eq!(goods.value(), 20);
    goods.burn_for_testing();
    scenario.next_tx(SELLER);
    assert!(!ts::has_most_recent_shared<Offer<DEEP, SUI>>());
    scenario.end();
}

#[test, expected_failure(abort_code = market::ENotYourOffer)]
fun nobody_else_can_withdraw_it() {
    let mut scenario = offer_made();
    scenario.next_tx(BUYER);
    let offer = scenario.take_shared<Offer<DEEP, SUI>>();
    let goods = market::withdraw(offer, scenario.ctx());
    goods.burn_for_testing();
    scenario.end();
}

#[test, expected_failure(abort_code = market::ENothingOffered)]
fun an_empty_offer_is_refused() {
    let mut scenario = ts::begin(SELLER);
    market::make<DEEP, SUI>(coin::zero<DEEP>(scenario.ctx()), 500, scenario.ctx());
    scenario.end();
}

#[test, expected_failure(abort_code = market::ENoPrice)]
fun an_offer_has_to_ask_a_price() {
    let mut scenario = ts::begin(SELLER);
    market::make<DEEP, SUI>(coin::mint_for_testing<DEEP>(20, scenario.ctx()), 0, scenario.ctx());
    scenario.end();
}
