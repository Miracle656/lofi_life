/**
 * A read-only mirror of the time rules in game.move (`settle_thaws`, `refresh_chill`, `level_of`).
 *
 * The chain only updates a yeti when a transaction touches it, so between transactions the
 * stored chill and den are stale. `project` computes what the chain will see at `now`, which
 * lets the UI show a live chill bar and Thaw countdown without sending anything.
 */
import type { Yeti } from "../chain/types";
import { DENS, JOBS, MAX_LEVEL, SUMMIT, VALLEY, VALLEY_CHILL_DISCOUNT } from "./tables";

export function levelOf(xp: number): number {
  let level = 1;
  while (level < MAX_LEVEL && xp >= 30 * (level + 1) * level) level += 1;
  return level;
}

/** XP at which `level` starts. */
export const levelFloor = (level: number) => 30 * level * (level - 1);

export function iceNeed(den: number, origin: number): number {
  if (den === 0) return 0;
  const base = DENS[den].iceNeed;
  if (origin === SUMMIT) return base - 1;
  if (origin === VALLEY) return base + 1;
  return base;
}

export const maxChill = (den: number) => DENS[den].maxChill;

export function jobChillCost(job: number, origin: number): number {
  const cost = JOBS[job].chill;
  return origin === VALLEY ? cost - VALLEY_CHILL_DISCOUNT : cost;
}

/** Lowest and highest pay for a job at a level, before any life event. */
export function jobPayRange(job: number, level: number): [number, number] {
  const { basePay, spread } = JOBS[job];
  const at = (base: number) => Math.floor((base * (10 + level)) / 10);
  return [at(basePay), at(basePay + spread)];
}

export type Projection = Yeti & {
  /** Thaws that will be settled by the next transaction. */
  pendingSurvived: number;
  pendingTiersLost: number;
};

export function project(yeti: Yeti, now: number): Projection {
  const y: Projection = { ...yeti, pendingSurvived: 0, pendingTiersLost: 0 };

  // settle_thaws
  if (now >= y.nextThawMs) {
    let missed = Math.floor((now - y.nextThawMs) / y.weekMs) + 1;
    y.nextThawMs += missed * y.weekMs;
    if (y.den > 0) {
      const need = iceNeed(y.den, y.origin);
      const survived = Math.min(missed, Math.floor(y.ice / need));
      y.ice -= survived * need;
      y.streak += survived;
      y.bestStreak = Math.max(y.bestStreak, y.streak);
      y.thawsSurvived += survived;
      missed -= survived;
      const tiersLost = Math.min(missed, y.den);
      if (tiersLost > 0) {
        y.den -= tiersLost;
        y.ice = 0;
        y.streak = 0;
        y.evictions += tiersLost;
      }
      y.pendingSurvived = survived;
      y.pendingTiersLost = tiersLost;
    }
  }

  // refresh_chill
  const max = maxChill(y.den);
  if (y.chill < max) {
    const perHundredMs = Math.floor(y.weekMs / 21);
    const gained = Math.floor(((now - y.chillAtMs) * 100) / perHundredMs);
    if (gained > 0) y.chill = Math.min(max, y.chill + gained);
  }
  return y;
}

/** Milliseconds until one more point of chill, or null when the bar is full. */
export function msToNextChill(yeti: Yeti, now: number): number | null {
  const p = project(yeti, now);
  if (p.chill >= maxChill(p.den)) return null;
  const perPoint = Math.floor(yeti.weekMs / 21) / 100;
  const elapsed = now - yeti.chillAtMs;
  return Math.max(0, Math.ceil(perPoint - (elapsed % perPoint)));
}

/** Milliseconds until `target` chill is reached, or 0 if it already is. */
export function msUntilChill(yeti: Yeti, now: number, target: number): number {
  const p = project(yeti, now);
  if (p.chill >= target) return 0;
  const perPoint = Math.floor(yeti.weekMs / 21) / 100;
  return Math.ceil((target - p.chill) * perPoint);
}

export function snackReadyAt(yeti: Yeti): number {
  return yeti.lastSnackMs === 0 ? 0 : yeti.lastSnackMs + Math.floor(yeti.weekMs / 7);
}

export function formatDuration(ms: number): string {
  if (ms <= 0) return "now";
  const s = Math.ceil(ms / 1000);
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${sec.toString().padStart(2, "0")}s`;
  return `${sec}s`;
}
