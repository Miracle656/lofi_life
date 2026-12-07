/**
 * The yeti's face, as a stack of vector shapes in a 100 by 100 box.
 *
 * It is drawn once here and used twice: as SVG in the flat portraits, and painted onto a
 * texture for the 3D yeti. That keeps the two from drifting apart.
 *
 * The face follows Lofi's: a pale mask with a thick outline, a blue brow that comes down as
 * heavy eyelids over big dark eyes, a small blue nose, and wide blue lips. It is our own
 * drawing in that likeness; none of Lofi's artwork is copied.
 */
import { INK } from "./palette";

export const FACE_SIZE = 100;

export type FaceColours = { skin: string; dark: string; pale: string };
/** "blink" is the calm face with its eyes shut. "hot" is an overheated yeti, mouth open. */
export type Expression = "calm" | "hot" | "blink";
/** One shape. `d` is an SVG path; `width` is the stroke width in the same 100-unit space. */
export type FaceLayer = { d: string; fill?: string; stroke?: string; width?: number };

const WHITE = "#ffffff";

const ellipse = (cx: number, cy: number, rx: number, ry = rx) =>
  `M${cx - rx} ${cy}a${rx} ${ry} 0 1 0 ${rx * 2} 0a${rx} ${ry} 0 1 0 ${-rx * 2} 0Z`;

/** The whole face: slightly wider at the brow, rounded at the chin. */
const MASK =
  "M50 3C70 1.5 90 6 94.5 23C97.5 38 97 62 94 77C90.5 92 72 97.5 50 97.5" +
  "C28 97.5 9.5 92 6 77C3 62 2.5 38 5.5 23C10 6 30 1.5 50 3Z";

/** The blue upper half: brow, eyelids, and the bridge and bulb of the nose. */
const BROW =
  "M50 3C70 1.5 90 6 94.5 23C96 31 96.8 38 96.8 44" +
  "C88 49.5 73 49 62 45.5C61.5 51.5 58 57.5 50 57.5C42 57.5 38.5 51.5 38 45.5" +
  "C27 49 12 49.5 3.2 44C3.2 38 4 31 5.5 23C10 6 30 1.5 50 3Z";

const UPPER_LIP =
  "M4 65C14 58.5 32 57 43 59.5C46.5 60.5 53.5 60.5 57 59.5C68 57 86 58.5 96 65" +
  "C86 69.5 64 70 50 69.5C36 70 14 69.5 4 65Z";
const LOWER_LIP =
  "M7 68C19 71 37 71.2 50 70.8C63 71.2 81 71 93 68C88 79 69 81.5 50 81.5C31 81.5 12 79 7 68Z";
const MOUTH_LINE = "M4 65.3C17 70.3 36 70.8 50 70.3C64 70.8 83 70.3 96 65.3";
/** An open mouth, and the lower lip dropped to make room for it. */
const MOUTH_OPEN =
  "M8 66.5C22 70.5 38 71 50 71C62 71 78 70.5 92 66.5C84 78.5 66 80.5 50 80.5C34 80.5 16 78.5 8 66.5Z";
const LOWER_LIP_OPEN =
  "M9 74.5C21 79.5 38 80.5 50 80.5C62 80.5 79 79.5 91 74.5C85.5 86.5 68 89.5 50 89.5C32 89.5 14.5 86.5 9 74.5Z";
/** A small crease under the lower lip. */
const CHIN = "M38 87C44 89 56 89 62 87";

function eye(cx: number, colours: FaceColours, shut: boolean): FaceLayer[] {
  const left = cx - 19.5;
  const right = cx + 19.5;
  // The opening of the eye: a lens, taller above than below.
  const lens = `M${left} 35C${cx - 14} 19.5 ${cx + 14} 19.5 ${right} 35C${cx + 13} 47.5 ${cx - 13} 47.5 ${left} 35Z`;
  const crease: FaceLayer = {
    d: `M${cx - 21} 29C${cx - 13} 15.5 ${cx + 13} 15.5 ${cx + 21} 29`,
    stroke: INK,
    width: 1.4,
  };
  if (shut) {
    return [crease, { d: `M${left} 35C${cx - 13} 42.5 ${cx + 13} 42.5 ${right} 35`, stroke: INK, width: 2.4 }];
  }
  // The heavy upper lid covers the top of the eye, and of the big dark pupil with it.
  const lidEdge = `M${left} 35C${cx - 11} 30 ${cx + 11} 30 ${right} 35`;
  const lid = `M${left} 35C${cx - 14} 19.5 ${cx + 14} 19.5 ${right} 35C${cx + 11} 30 ${cx - 11} 30 ${left} 35Z`;
  return [
    { d: lens, fill: WHITE },
    { d: ellipse(cx, 35.6, 9.4), fill: INK },
    { d: ellipse(cx + 3.8, 32.4, 2.4), fill: WHITE },
    { d: lid, fill: colours.skin },
    { d: lens, stroke: INK, width: 1.7 },
    { d: lidEdge, stroke: INK, width: 2.4 },
    crease,
  ];
}

export function faceLayers(colours: FaceColours, expression: Expression = "calm"): FaceLayer[] {
  const hot = expression === "hot";
  return [
    { d: MASK, fill: colours.pale },
    { d: BROW, fill: colours.skin, stroke: INK, width: 1.8 },
    // creases between the brows
    { d: "M50 7.5L50 15", stroke: INK, width: 1.3 },
    { d: "M44 9.5L46 15M56 9.5L54 15", stroke: colours.dark, width: 1.1 },
    ...eye(29, colours, expression === "blink"),
    ...eye(71, colours, expression === "blink"),
    // the sides of the nose, and the nostrils
    { d: "M45.5 40C44.8 44 43 46.5 40.5 48M54.5 40C55.2 44 57 46.5 59.5 48", stroke: colours.dark, width: 1.2 },
    { d: ellipse(46.4, 53.4, 1.5, 1.1) + ellipse(53.6, 53.4, 1.5, 1.1), fill: INK },
    { d: UPPER_LIP, fill: colours.skin, stroke: INK, width: 1.9 },
    ...(hot
      ? [
          { d: MOUTH_OPEN, fill: INK },
          { d: LOWER_LIP_OPEN, fill: colours.skin, stroke: INK, width: 1.9 },
        ]
      : [
          { d: LOWER_LIP, fill: colours.skin, stroke: INK, width: 1.9 },
          { d: MOUTH_LINE, stroke: INK, width: 2.3 },
          { d: CHIN, stroke: colours.dark, width: 1.1 },
        ]),
    { d: MASK, stroke: INK, width: 3.2 },
  ];
}
