/**
 * What there is to do: the day streak, today's three quests, and the missions.
 *
 * The tracker sits on the yeti's card, where a new player looks first. Each quest says what
 * to do and, where it starts at a place in town, walks the yeti there when clicked.
 */
import { useState } from "react";
import { createPortal } from "react-dom";
import {
  ALL_THREE_XP,
  DAILY,
  DAILY_SNOW,
  DAILY_XP,
  MISSIONS,
  dailyPaid,
  dailyProgress,
  missionPaid,
  streakNow,
  todays,
  type Doings,
  type QuestInfo,
} from "../game/quests";
import type { PlaceId } from "../world/layout";
import { Button, Sheet } from "./kit";

const OPEN_KEY = "yeti-life:quests-open";

function Row({
  info,
  made,
  paid,
  prize,
  busy,
  onCollect,
  onGo,
}: {
  info: QuestInfo;
  made: number;
  paid: boolean;
  prize: string;
  busy: boolean;
  onCollect: () => void;
  onGo?: (place: PlaceId) => void;
}) {
  const done = made >= info.target;
  const go = info.go;
  return (
    <li className={`quest ${paid ? "quest-paid" : done ? "quest-done" : ""}`}>
      <span className="quest-tick" aria-hidden>
        {paid ? "✓" : ""}
      </span>
      <div className="quest-text">
        <strong>{info.name}</strong>
        {!paid && <span>{done ? "Done. Collect your reward." : info.how}</span>}
      </div>
      {paid ? null : done ? (
        <Button size="sm" busy={busy} onClick={onCollect}>
          Collect {prize}
        </Button>
      ) : (
        <div className="quest-side">
          {info.target > 1 && (
            <em>
              {Math.min(made, info.target)} / {info.target}
            </em>
          )}
          {go && onGo && (
            <button type="button" className="chip chip-btn quest-go" onClick={() => onGo(go)}>
              Walk there
            </button>
          )}
        </div>
      )}
    </li>
  );
}

export function Quests({
  doings,
  busy,
  onCollectDaily,
  onCollectMission,
  onGo,
}: {
  doings: Doings;
  /** The label of the move being sent, if one is. */
  busy: string | null;
  onCollectDaily: (quest: number) => void;
  onCollectMission: (mission: number) => void;
  onGo: (place: PlaceId) => void;
}) {
  const [open, setOpen] = useState(() => localStorage.getItem(OPEN_KEY) !== "0");
  const [showMissions, setShowMissions] = useState(false);
  const set = todays(doings.day);
  const paidToday = set.filter((quest) => dailyPaid(quest, doings)).length;
  const streak = streakNow(doings);
  const missions = MISSIONS.map((info, index) => ({
    info,
    index,
    made: info.made(doings),
    paid: missionPaid(index, doings),
  }));
  const missionsPaid = missions.filter((mission) => mission.paid).length;
  const toCollect = missions.filter((mission) => !mission.paid && mission.made >= mission.info.target).length;
  // What is ready to collect comes first, then what is still to do, then what is finished.
  const rank = (mission: (typeof missions)[number]) => (mission.paid ? 2 : mission.made >= mission.info.target ? 0 : 1);
  const ordered = [...missions].sort((a, b) => rank(a) - rank(b) || a.index - b.index);
  const toggle = () => {
    localStorage.setItem(OPEN_KEY, open ? "0" : "1");
    setOpen(!open);
  };
  return (
    <div className="quests">
      <button type="button" className="quests-head" onClick={toggle} aria-expanded={open}>
        <strong>Today's quests</strong>
        <span>
          {paidToday} of 3 done
          {streak > 0 && ` · day ${streak} in a row`}
        </span>
        <i aria-hidden>{open ? "▾" : "▸"}</i>
      </button>
      {open && (
        <>
          <ul className="quest-list">
            {set.map((quest) => {
              // The last of the three pays the bonus for doing them all.
              const last = paidToday === 2 && !dailyPaid(quest, doings);
              return (
                <Row
                  key={quest}
                  info={DAILY[quest]}
                  made={dailyProgress(quest, doings)}
                  paid={dailyPaid(quest, doings)}
                  prize={`${DAILY_XP + (last ? ALL_THREE_XP : 0)} XP`}
                  busy={busy === `quest-${quest}`}
                  onCollect={() => onCollectDaily(quest)}
                  onGo={onGo}
                />
              );
            })}
          </ul>
          <p className="quests-note">
            Each pays {DAILY_XP} XP and {DAILY_SNOW} SNOW. All three pay {ALL_THREE_XP} XP more. New ones every day.
          </p>
        </>
      )}
      <button type="button" className="chip chip-btn quests-more" onClick={() => setShowMissions(true)}>
        Missions · {missionsPaid} of {MISSIONS.length} done
        {toCollect > 0 && <b>{toCollect} to collect</b>}
      </button>

      {/* The card blurs what is behind it, which would trap the sheet inside the card. It is drawn on the page instead. */}
      {createPortal(
        <Sheet open={showMissions} title="Missions" onClose={() => setShowMissions(false)}>
          <p className="fine">
            Things to do once, in any order. Each pays experience, and half as much SNOW. Your best streak is{" "}
            {Math.max(doings.log.bestStreak, streak)} {Math.max(doings.log.bestStreak, streak) === 1 ? "day" : "days"}.
          </p>
          <ul className="quest-list quest-list-long">
            {ordered.map(({ info, index, made, paid }) => (
              <Row
                key={index}
                info={info}
                made={made}
                paid={paid}
                prize={`${info.xp} XP`}
                busy={busy === `mission-${index}`}
                onCollect={() => onCollectMission(index)}
                onGo={(place) => {
                  setShowMissions(false);
                  onGo(place);
                }}
              />
            ))}
          </ul>
        </Sheet>,
        document.body,
      )}
    </div>
  );
}
