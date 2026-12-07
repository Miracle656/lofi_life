/**
 * Small talk between the yetis in town.
 *
 * Where each one is standing and what it is saying is kept here, outside React, so that two
 * of them can strike up a conversation without the whole town being drawn again. It is only
 * for show: nothing is sent anywhere, and no two players see the same chat.
 */

export type Remark = {
  text: string;
  /** When it starts being said and when it stops, in seconds on the scene's clock. */
  from: number;
  until: number;
  /** Who it is said to, so the speaker can turn to face them. */
  toward: { x: number; z: number };
};

/** Where each yeti is, and whether it is standing still. */
const standing = new Map<string, { x: number; z: number; still: boolean }>();
const remarks = new Map<string, Remark>();

/** What one says, and what the other says back. */
const SMALL_TALK: [string, string][] = [
  ["Brr. Lovely evening.", "Coldest yet. Perfect."],
  ["Seen the Thaw clock?", "I've stocked up on ice."],
  ["Race you down the hill later?", "You're on."],
  ["Nice den you've got.", "Come round for tea."],
  ["gm", "gm gm"],
  ["How's the stall today?", "DEEP's moving."],
  ["Lofi on the record player again?", "Always."],
  ["The Well's nearly full.", "I gave what I could."],
  ["Is that a new hat?", "Got it at the Ice Market."],
  ["Long shift at the Wharf.", "Snow cone? My treat."],
];

/** Where a yeti was last seen standing or walking, if it is one of those drawn in town. */
export const whereIs = (id: string): { x: number; z: number } | null => standing.get(id) ?? null;

/** Say where a yeti is. Called every frame, so the entry is kept and changed in place. */
export function placeYeti(id: string, x: number, z: number, still: boolean) {
  const at = standing.get(id);
  if (at) Object.assign(at, { x, z, still });
  else standing.set(id, { x, z, still });
}

/** What a yeti is saying or about to say, if anything. */
export function remarkOf(id: string, now: number): Remark | null {
  const remark = remarks.get(id);
  if (!remark) return null;
  if (now > remark.until) {
    remarks.delete(id);
    return null;
  }
  return remark;
}

/**
 * Have a yeti say something to whoever is standing nearest, if anyone is near enough and not
 * already talking. Returns true if a conversation started.
 */
export function strikeUp(id: string, now: number): boolean {
  const here = standing.get(id);
  if (!here || remarkOf(id, now)) return false;
  let nearest: string | null = null;
  let best = 6;
  for (const [other, at] of standing) {
    if (other === id || !at.still || remarkOf(other, now)) continue;
    const far = Math.hypot(at.x - here.x, at.z - here.z);
    // Not so close that the two bubbles would sit on top of each other.
    if (far < best && far > 1.4) {
      best = far;
      nearest = other;
    }
  }
  if (!nearest) return false;
  const there = standing.get(nearest)!;
  const [opener, reply] = SMALL_TALK[Math.floor(Math.random() * SMALL_TALK.length)];
  remarks.set(id, { text: opener, from: now, until: now + 3.6, toward: { x: there.x, z: there.z } });
  remarks.set(nearest, { text: reply, from: now + 2.3, until: now + 6, toward: { x: here.x, z: here.z } });
  return true;
}

/** Forget a yeti that has left the scene. */
export function forgetYeti(id: string) {
  standing.delete(id);
  remarks.delete(id);
}
