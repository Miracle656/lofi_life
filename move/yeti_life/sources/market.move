/// A market between players. One puts tokens up for sale at a price, and any other can take
/// the offer by paying it. The tokens are held by the offer itself until then.
///
/// Design notes
/// - This is plain escrow. An `Offer` is a shared object holding what is for sale. Taking it
///   moves the payment to the seller and the goods to the buyer in one transaction, so
///   neither side has to trust the other, and there is nothing for this package to hold.
/// - An offer is all or nothing: it is taken whole for exactly the price asked, or not at
///   all. That keeps the arithmetic out of the contract and the price in plain sight.
/// - It works for any two kinds of coin. It has nothing to do with SNOW, which is a counter
///   inside a yeti and cannot be put in an offer, taken out of the game, bought or sold.
/// - Only the seller can withdraw an offer. Nobody, this package's publisher included, can
///   take the goods any other way than by paying the price.
module yeti_life::market;

use std::ascii::String;
use std::type_name;
use sui::balance::Balance;
use sui::coin::{Self, Coin};
use sui::event;

// === Errors ===

#[error]
const ENothingOffered: vector<u8> = b"An offer has to have something in it";
#[error]
const ENoPrice: vector<u8> = b"An offer has to ask a price above zero";
#[error]
const EWrongPayment: vector<u8> = b"An offer is taken for exactly the price asked";
#[error]
const ENotYourOffer: vector<u8> = b"Only whoever made an offer can withdraw it";

// === Structs ===

/// Tokens put up for sale. `Give` is what is on offer and `Want` is what it is priced in.
public struct Offer<phantom Give, phantom Want> has key {
    id: UID,
    seller: address,
    goods: Balance<Give>,
    /// What the seller wants for all of it, in the smallest units of `Want`.
    price: u64,
}

// === Events ===

public struct OfferMade has copy, drop {
    offer: ID,
    seller: address,
    give: String,
    want: String,
    amount: u64,
    price: u64,
}

public struct OfferTaken has copy, drop {
    offer: ID,
    seller: address,
    buyer: address,
    give: String,
    want: String,
    amount: u64,
    price: u64,
}

public struct OfferWithdrawn has copy, drop {
    offer: ID,
    seller: address,
}

// === Moves ===

/// Put `goods` up for sale, for `price` of `Want`.
public fun make<Give, Want>(goods: Coin<Give>, price: u64, ctx: &mut TxContext) {
    assert!(goods.value() > 0, ENothingOffered);
    assert!(price > 0, ENoPrice);
    let offer = Offer<Give, Want> {
        id: object::new(ctx),
        seller: ctx.sender(),
        goods: goods.into_balance(),
        price,
    };
    event::emit(OfferMade {
        offer: offer.id.to_inner(),
        seller: offer.seller,
        give: name<Give>(),
        want: name<Want>(),
        amount: offer.goods.value(),
        price,
    });
    transfer::share_object(offer);
}

/// Take an offer by paying exactly its price. The payment goes to the seller, and the
/// goods are returned to whoever called.
public fun take<Give, Want>(
    offer: Offer<Give, Want>,
    payment: Coin<Want>,
    ctx: &mut TxContext,
): Coin<Give> {
    let Offer { id, seller, goods, price } = offer;
    assert!(payment.value() == price, EWrongPayment);
    event::emit(OfferTaken {
        offer: id.to_inner(),
        seller,
        buyer: ctx.sender(),
        give: name<Give>(),
        want: name<Want>(),
        amount: goods.value(),
        price,
    });
    id.delete();
    transfer::public_transfer(payment, seller);
    coin::from_balance(goods, ctx)
}

/// Take an offer down. Only its seller can, and gets the goods back.
public fun withdraw<Give, Want>(offer: Offer<Give, Want>, ctx: &mut TxContext): Coin<Give> {
    let Offer { id, seller, goods, .. } = offer;
    assert!(ctx.sender() == seller, ENotYourOffer);
    event::emit(OfferWithdrawn { offer: id.to_inner(), seller });
    id.delete();
    coin::from_balance(goods, ctx)
}

// === Internals ===

/// A coin's full type name, so that a list of offers can say what each one is in.
fun name<T>(): String {
    type_name::with_defining_ids<T>().into_string()
}

// === Views ===

public fun seller<Give, Want>(offer: &Offer<Give, Want>): address { offer.seller }

public fun amount<Give, Want>(offer: &Offer<Give, Want>): u64 { offer.goods.value() }

public fun price<Give, Want>(offer: &Offer<Give, Want>): u64 { offer.price }
