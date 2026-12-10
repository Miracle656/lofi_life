/**
 * A town and the yetis who live in it, to watch what they get up to on their own.
 *
 * Development only: open /?streets. It reads the town from the chain and nothing else: no
 * wallet is touched and nothing is written. Options go in the address:
 *
 *   town=1       which town, by its place in the list (0 if not given)
 *   map=1        look down on the whole town from above
 *   at=40,-60    put the yeti that stands in for the player here
 *   shop         show the inside of the Ice Market, not the town
 *
 * `window.__streets` gives the stand-in (`player`), and `where()`, which lists where each
 * resident is and how far from the middle of town.
 */
import { useEffect, useMemo, useState } from "react";
import { NO_JOURNAL, NO_QUEST_LOG } from "../chain/types";
import { dayOf, todays, type Doings } from "../game/quests";
import { Quests } from "../ui/quests";
import { HAULS } from "../world/haul";
import type { Resident } from "../chain/types";
import { fetchNeighbours } from "../chain/queries";
import { TOWNS } from "../config";
import { yetiName } from "../game/tables";
import { colours } from "../game/palette";
import { whereIs } from "../world/chatter";
import { about } from "../world/errands";
import { outFromCentre } from "../world/layout";
import type { House } from "../world/Neighbourhood";
import { player } from "../world/state";
import { World } from "../world/World";

const params = new URLSearchParams(window.location.search);
const town = TOWNS[Number(params.get("town") ?? 0)] ?? TOWNS[0];
const mapView = params.has("map");
const [atX, atZ] = (params.get("at") ?? "").split(",").map(Number);
const ME = {
  name: "Onlooker",
  look: { fur: 0, skin: 0, tuft: 0 },
  origin: 0,
  hat: 0,
  den: 1,
  ice: 1,
  hot: false,
  wear: { neck: 0, body: 0, board: 0 },
};

/** With `shop` in the address, the inside of the Ice Market is shown, with one of its keepers speaking. */
const SHOP = { saying: { counter: "counter:ice", text: "The Thaw waits for nobody. How many blocks?" } };

/** With `quests` in the address, the quest tracker is shown as it would be part-way through a day. */
const QUEST_DAY = dayOf(Date.now());
const DOINGS: Doings = {
  yeti: { shifts: 4, wellDonated: 0, giftsSent: 0, lastSnackMs: Date.now(), ice: 3, den: 1, origin: 1, hat: 0 } as Doings["yeti"],
  journal: { ...NO_JOURNAL, greetings: 1, visits: 1 },
  log: { ...NO_QUEST_LOG, day: QUEST_DAY, streak: 3, bestStreak: 3, days: 3, atDawn: { shifts: 3, greetings: 0, visits: 0, races: 0, well: 0, gifts: 0 }, done: 1 << todays(QUEST_DAY)[0], missions: 1 },
  day: QUEST_DAY,
};

export default function Streets() {
  const [residents, setResidents] = useState<Resident[]>([]);
  useEffect(() => {
    void fetchNeighbours(town.id).then(setResidents);
  }, []);
  useEffect(() => {
    if (Number.isFinite(atX) && Number.isFinite(atZ)) Object.assign(player, { x: atX, z: atZ });
    Object.assign(window, {
      __streets: {
        player,
        where: () =>
          residents.flatMap((yeti) => {
            const at = whereIs(yeti.id);
            return at
              ? [
                  {
                    name: yetiName(yeti.nameAdj, yeti.nameNoun),
                    x: at.x,
                    z: at.z,
                    out: outFromCentre(at.x, at.z),
                    about: about.get(yeti.id),
                  },
                ]
              : [];
          }),
      },
    });
  }, [residents]);
  const houses = useMemo<House[]>(
    () =>
      residents.map((resident) => ({
        id: resident.id,
        number: resident.house,
        name: yetiName(resident.nameAdj, resident.nameNoun),
        den: resident.den,
        mine: false,
        addons: resident.home.addonsShown,
        tint: colours(resident.look).skin,
      })),
    [residents],
  );
  // With `haul=N` in the address, job N's shift is under way, to watch a load picked up and put down.
  const [haul, setHaul] = useState({ done: 1, carrying: false });
  const haulNow = useMemo(
    () =>
      params.has("haul")
        ? {
            run: HAULS[Number(params.get("haul")) || 0],
            ...haul,
            onReach: () => setHaul((now) => (now.carrying ? { done: now.done + 1, carrying: false } : { ...now, carrying: true })),
          }
        : undefined,
    [haul],
  );
  const shown = useMemo(() => residents.slice(0, Number(params.get("most")) || 18), [residents]);
  return (
    <div style={{ position: "fixed", inset: 0 }}>
      {params.has("quests") && (
        <section className="hud hud-me">
          <Quests doings={DOINGS} busy={null} onCollectDaily={() => {}} onCollectMission={() => {}} onGo={() => {}} />
        </section>
      )}
      {params.has("shop") ? (
        <World mode="play" scene="home" shop={SHOP} me={ME} houses={houses} residents={[]} />
      ) : (
        <World mode="play" scene="town" me={ME} houses={houses} residents={shown} mapView={mapView} haul={haulNow} />
      )}
    </div>
  );
}
