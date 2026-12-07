/**
 * Real SUI: the network's own coin, held by the player's wallet.
 *
 * This is separate from SNOW. SNOW is a counter inside a yeti that only the game's rules can
 * change, and it cannot be bought or sold. SUI is the player's own money on this network, and
 * moving it is always signed by the wallet itself, never by the play key.
 *
 * Amounts are whole numbers of MIST, a billionth of a SUI, as the chain counts them.
 */
export const MIST_PER_SUI = 1_000_000_000n;

/** Kept back when sending, so the wallet can still pay the small network fee. */
export const FEE_RESERVE = 10_000_000n;

/** "1,234.5" from MIST. Shows up to `places` decimals and drops trailing zeros. */
export function formatSui(mist: bigint, places = 4): string {
  const whole = (mist / MIST_PER_SUI).toLocaleString("en-US");
  const fraction = (mist % MIST_PER_SUI).toString().padStart(9, "0").slice(0, places).replace(/0+$/, "");
  return fraction ? `${whole}.${fraction}` : whole;
}

/** MIST from what someone typed, such as "0.05". Null if it is not a plain positive amount. */
export function parseSui(text: string): bigint | null {
  const match = /^(\d*)(?:\.(\d{0,9}))?$/.exec(text.trim());
  if (!match || (match[1] === "" && !match[2])) return null;
  const mist = BigInt(match[1] || "0") * MIST_PER_SUI + BigInt((match[2] ?? "").padEnd(9, "0") || "0");
  return mist > 0n ? mist : null;
}
