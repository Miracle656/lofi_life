/// Things for a yeti to do: a day streak, three quests that change every day, and missions
/// that are done once. Finishing them pays experience and a little SNOW.
///
/// Design notes
/// - Nothing here trusts the player's device. Every quest is something the chain already
///   counts (shifts worked, yetis greeted, dens called at, races run, SNOW given), so a quest
///   is done when the count has gone up by enough, and the chain checks that itself.
/// - A day is 24 hours from midnight UTC, in every town, whatever the town's pace.
/// - The day begins the first time the yeti does anything here that day. The counts are noted
///   then, and a daily quest is measured from that note. The game begins the day as soon as
///   the player arrives, so nothing done afterwards is missed.
/// - The streak counts days in a row on which the yeti began its day. Missing a day sets it
///   back to one.
/// - The log is a dynamic field on the `Yeti`, made the first time it is needed, for the same
///   reason the journal is: a published struct cannot gain fields.
module yeti_life::quests;

use sui::dynamic_field as df;
use sui::event;
use yeti_life::game::{Self, Yeti};
use yeti_life::journal;

// === Errors ===

#[error]
const EUnknownQuest: vector<u8> = b"There is no such quest";
#[error]
const ENotTodays: vector<u8> = b"That quest is not one of today's";
#[error]
const EAlreadyDone: vector<u8> = b"That has been done and paid for already";
#[error]
const ENotDoneYet: vector<u8> = b"There is more to do before that is finished";

// === Constants ===

const DAY_MS: u64 = 86_400_000;

// The daily quests. Three of the seven are set each day.
const WORK: u8 = 0;
const GREET: u8 = 1;
const VISIT: u8 = 2;
const RACE: u8 = 3;
const SNACK: u8 = 4;
const WELL: u8 = 5;
const GIFT: u8 = 6;
const DAILY_COUNT: u8 = 7;

/// How much of each daily quest there is to do: shifts, greetings, calls, races, snow cones,
/// SNOW given to the Well, and gifts sent.
const DAILY_TARGET: vector<u64> = vector[2, 1, 1, 1, 1, 5, 1];
const DAILY_XP: u64 = 15;
const DAILY_SNOW: u64 = 10;
/// Paid on top, with the last of the day's three.
const ALL_THREE_XP: u64 = 25;
/// SNOW for turning up: this much for each day of the streak, up to a week's worth.
const STREAK_SNOW: u64 = 5;
const STREAK_CAP: u64 = 7;

// The missions, each done once.
const MISSION_COUNT: u8 = 12;
/// Experience for each mission, in order. Half as much SNOW is paid with it.
const MISSION_XP: vector<u64> = vector[20, 20, 30, 20, 30, 50, 60, 20, 40, 20, 60, 100];

// === Structs ===

/// The name a yeti's quest log is stored under, as a dynamic field on the `Yeti`.
public struct LogKey has copy, drop, store {}

/// What the chain counts of a yeti's doings, as it stood at one moment.
public struct Counts has copy, drop, store {
    shifts: u64,
    greetings: u64,
    visits: u64,
    races: u64,
    well: u64,
    gifts: u64,
}

public struct Log has store {
    /// The last day the yeti began, as days since 1970.
    day: u64,
    streak: u64,
    best_streak: u64,
    /// How many days it has begun in all.
    days: u64,
    /// The counts when that day began.
    at_dawn: Counts,
    /// Which of that day's quests have been paid for: one bit for each kind of quest.
    done: u8,
    /// Which missions have been paid for: one bit each.
    missions: u64,
}

// === Events ===

public struct DayBegun has copy, drop {
    yeti: ID,
    day: u64,
    streak: u64,
    snow: u64,
}

public struct QuestDone has copy, drop {
    yeti: ID,
    day: u64,
    quest: u8,
    xp: u64,
    snow: u64,
    /// True when this was the last of the day's three.
    all_three: bool,
}

public struct MissionDone has copy, drop {
    yeti: ID,
    mission: u8,
    xp: u64,
    snow: u64,
}

// === Player moves ===

/// Begin the day: count it toward the streak and note where the counts stand.
entry fun begin_day(yeti: &mut Yeti, ctx: &TxContext) {
    let now = game::play(yeti, ctx);
    dawn(yeti, now);
}

/// Be paid for one of today's quests, once it is done.
entry fun claim_daily(yeti: &mut Yeti, quest: u8, ctx: &TxContext) {
    let now = game::play(yeti, ctx);
    do_claim_daily(yeti, quest, now);
}

/// Be paid for a mission, once it is done.
entry fun claim_mission(yeti: &mut Yeti, mission: u8, ctx: &TxContext) {
    let now = game::play(yeti, ctx);
    do_claim_mission(yeti, mission, now);
}

// === Rules ===
// As in the game module, each rule takes the time as a plain argument, so the tests can drive it.

/// Begin the day if it has not begun. Doing so again the same day changes nothing.
public(package) fun dawn(yeti: &mut Yeti, now: u64) {
    let day = now / DAY_MS;
    let counts = counts(yeti);
    let id = object::id(yeti);
    let fresh = !has_log(yeti);
    let log = log_mut(yeti.uid_mut());
    if (!fresh && log.day == day) return;
    log.streak = if (!fresh && log.day + 1 == day) log.streak + 1 else 1;
    log.best_streak = log.best_streak.max(log.streak);
    log.days = log.days + 1;
    log.day = day;
    log.at_dawn = counts;
    log.done = 0;
    let streak = log.streak;
    let snow = STREAK_SNOW * streak.min(STREAK_CAP);
    yeti.reward(0, snow);
    event::emit(DayBegun { yeti: id, day, streak, snow });
}

public(package) fun do_claim_daily(yeti: &mut Yeti, quest: u8, now: u64) {
    assert!(quest < DAILY_COUNT, EUnknownQuest);
    dawn(yeti, now);
    let day = now / DAY_MS;
    assert!(is_todays(day, quest), ENotTodays);
    let made = progress(yeti, quest);
    let id = object::id(yeti);
    let log = log_mut(yeti.uid_mut());
    let bit = 1u8 << quest;
    assert!(log.done & bit == 0, EAlreadyDone);
    let targets = DAILY_TARGET;
    assert!(made >= targets[quest as u64], ENotDoneYet);
    log.done = log.done | bit;
    let all_three = log.done == todays_bits(day);
    let xp = DAILY_XP + if (all_three) ALL_THREE_XP else 0;
    yeti.reward(xp, DAILY_SNOW);
    event::emit(QuestDone { yeti: id, day, quest, xp, snow: DAILY_SNOW, all_three });
}

public(package) fun do_claim_mission(yeti: &mut Yeti, mission: u8, now: u64) {
    assert!(mission < MISSION_COUNT, EUnknownQuest);
    dawn(yeti, now);
    assert!(mission_met(yeti, mission), ENotDoneYet);
    let id = object::id(yeti);
    let log = log_mut(yeti.uid_mut());
    let bit = 1u64 << mission;
    assert!(log.missions & bit == 0, EAlreadyDone);
    log.missions = log.missions | bit;
    let prizes = MISSION_XP;
    let xp = prizes[mission as u64];
    let snow = xp / 2;
    yeti.reward(xp, snow);
    event::emit(MissionDone { yeti: id, mission, xp, snow });
}

// === Internals ===

/// The first of a day's three quests. The others are two and four further on, so over a
/// week every quest comes round three times.
fun first_of(day: u64): u8 { (day % (DAILY_COUNT as u64)) as u8 }

fun todays_bits(day: u64): u8 {
    let first = first_of(day);
    (1u8 << first) | (1u8 << ((first + 2) % DAILY_COUNT)) | (1u8 << ((first + 4) % DAILY_COUNT))
}

fun counts(yeti: &Yeti): Counts {
    Counts {
        shifts: yeti.shifts(),
        greetings: journal::greetings(yeti),
        visits: journal::visits(yeti),
        races: journal::races(yeti),
        well: yeti.well_donated(),
        gifts: yeti.gifts_sent(),
    }
}

/// How much of a daily quest has been done since the day began. The day must have begun.
fun progress(yeti: &Yeti, quest: u8): u64 {
    let now = counts(yeti);
    let log = log(yeti);
    let dawn = &log.at_dawn;
    if (quest == WORK) now.shifts - dawn.shifts
    else if (quest == GREET) now.greetings - dawn.greetings
    else if (quest == VISIT) now.visits - dawn.visits
    else if (quest == RACE) now.races - dawn.races
    else if (quest == SNACK) { if (yeti.last_snack_ms() >= log.day * DAY_MS) 1 else 0 }
    else if (quest == WELL) now.well - dawn.well
    else { assert!(quest == GIFT, EUnknownQuest); now.gifts - dawn.gifts }
}

/// Whether a mission's condition holds. The missions, in order: work a shift; hold enough ice
/// for the next Thaw; greet three yetis; call at a den; run a race; win a race; move up to
/// an Ice Cave; buy a hat; give 50 SNOW to the Well; send a gift; work 20 shifts; keep a
/// streak of seven days.
fun mission_met(yeti: &Yeti, mission: u8): bool {
    if (mission == 0) yeti.shifts() >= 1
    else if (mission == 1) yeti.ice() >= yeti.ice_needed()
    else if (mission == 2) journal::greetings(yeti) >= 3
    else if (mission == 3) journal::visits(yeti) >= 1
    else if (mission == 4) journal::races(yeti) >= 1
    else if (mission == 5) journal::wins(yeti) >= 1
    else if (mission == 6) yeti.den() >= 2
    else if (mission == 7) yeti.hat() != 0
    else if (mission == 8) yeti.well_donated() >= 50
    else if (mission == 9) yeti.gifts_sent() >= 1
    else if (mission == 10) yeti.shifts() >= 20
    else log(yeti).streak >= 7
}

/// A yeti's quest log, made empty the first time it is needed.
fun log_mut(id: &mut UID): &mut Log {
    if (!df::exists(id, LogKey {})) {
        df::add(
            id,
            LogKey {},
            Log {
                day: 0,
                streak: 0,
                best_streak: 0,
                days: 0,
                at_dawn: Counts { shifts: 0, greetings: 0, visits: 0, races: 0, well: 0, gifts: 0 },
                done: 0,
                missions: 0,
            },
        );
    };
    df::borrow_mut(id, LogKey {})
}

fun log(yeti: &Yeti): &Log {
    df::borrow(yeti.uid(), LogKey {})
}

fun has_log(yeti: &Yeti): bool {
    df::exists(yeti.uid(), LogKey {})
}

// === Views ===

/// Whether a quest is one of the three set for the day that `now` falls in.
public fun is_todays(day: u64, quest: u8): bool {
    quest < DAILY_COUNT && todays_bits(day) & (1u8 << quest) != 0
}

public fun streak(yeti: &Yeti): u64 {
    if (has_log(yeti)) log(yeti).streak else 0
}

public fun best_streak(yeti: &Yeti): u64 {
    if (has_log(yeti)) log(yeti).best_streak else 0
}

public fun days(yeti: &Yeti): u64 {
    if (has_log(yeti)) log(yeti).days else 0
}

public fun daily_done(yeti: &Yeti, quest: u8): bool {
    has_log(yeti) && log(yeti).done & (1u8 << quest) != 0
}

public fun mission_done(yeti: &Yeti, mission: u8): bool {
    has_log(yeti) && log(yeti).missions & (1u64 << mission) != 0
}
