/**
 * The choices a player has when designing a yeti, and the colours that go with them.
 * The chain stores only the index of each choice (see `Look` in game.move), so the order of
 * these lists is part of the game's data: add to the end, never reorder.
 *
 * The first fur and the first skin together are Lofi's own colours: white fur, with blue
 * eyelids, nose, lips, ears, hands and feet around a pale face.
 */
import type { Look } from "../chain/types";

/** Fur colours. `shade` is the tint of the tuft of hair on top of the head. */
export const FURS = [
  { name: "Snow", fur: "#ffffff", shade: "#b4cbec" },
  { name: "Frost", fur: "#d4ebff", shade: "#93c4ee" },
  { name: "Slate", fur: "#bcc6d8", shade: "#8793ad" },
  { name: "Ember", fur: "#f5a152", shade: "#d57a2a" },
  { name: "Berry", fur: "#f4a3c6", shade: "#d674a2" },
  { name: "Moss", fur: "#a6dcae", shade: "#72b780" },
  { name: "Dusk", fur: "#a397e6", shade: "#7a6cc8" },
  { name: "Coal", fur: "#55617c", shade: "#39435c" },
] as const;

/**
 * Skin colours. `skin` is the eyelids, nose, lips, ears, hands and feet; `dark` is its shadow
 * tone; `pale` is the bare part of the face around the mouth.
 */
export const SKINS = [
  { name: "Glacier", skin: "#5b93d8", dark: "#3d6db5", pale: "#d9e0ec" },
  { name: "Lagoon", skin: "#45c0c4", dark: "#1f9197", pale: "#d8eeee" },
  { name: "Orchid", skin: "#9d83e2", dark: "#6d51c2", pale: "#e6dff6" },
  { name: "Rose", skin: "#ee8fb0", dark: "#c95f88", pale: "#f8e3ea" },
  { name: "Amber", skin: "#f0b45a", dark: "#cc8d2c", pale: "#f7ecd9" },
  { name: "Steel", skin: "#8fa3bf", dark: "#62799a", pale: "#e1e6ee" },
] as const;

/** Hair on top of the head. "Spiky" is Lofi's own small tuft. */
export const TUFTS = ["Spiky", "Mohawk", "Smooth", "Swept"] as const;

/** A colour for where a yeti was born: Summit, Ridge, Valley, Stormborn. Shown beside its name. */
export const ORIGIN_COLOUR = ["#5fd0ff", "#ffd166", "#63dcc0", "#a99bff"] as const;

/** Outlines, pupils and the mouth line. */
export const INK = "#0b1430";

export const DEFAULT_LOOK: Look = { fur: 0, skin: 0, tuft: 0 };

export const randomLook = (): Look => ({
  fur: Math.floor(Math.random() * FURS.length),
  skin: Math.floor(Math.random() * SKINS.length),
  tuft: Math.floor(Math.random() * TUFTS.length),
});

/** The colours for a look, falling back to the first choice for an index this client does not know. */
export function colours(look: Look) {
  const fur = FURS[look.fur] ?? FURS[0];
  const skin = SKINS[look.skin] ?? SKINS[0];
  return { fur: fur.fur, shade: fur.shade, skin: skin.skin, dark: skin.dark, pale: skin.pale };
}
