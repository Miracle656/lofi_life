/**
 * Flat vector art, drawn in code: the yeti portrait used in menus, and two icons.
 *
 * The portrait is the 3D yeti seen from the front. Its face is the very same drawing that is
 * painted onto the 3D model (game/face.ts), and like the model it follows Lofi's look without
 * using any of Lofi's own artwork files.
 */
import type { Look } from "../chain/types";
import { faceLayers } from "../game/face";
import { INK, colours } from "../game/palette";

type YetiArtProps = {
  look: Look;
  hat?: number;
  /** 0 to 1. Below about a quarter the yeti looks overheated. */
  chill?: number;
  size?: number;
  className?: string;
};

/**
 * A closed outline with small teeth all the way round, the way Lofi's fur is drawn. The shape
 * underneath is a rounded box, and each tooth droops a little, as fur hangs.
 */
function furOutline(cx: number, cy: number, rx: number, ry: number, teeth: number, depth: number): string {
  const points: string[] = [];
  for (let step = 0; step < teeth * 2; step++) {
    const angle = (step / (teeth * 2)) * Math.PI * 2 - Math.PI / 2;
    const tip = step % 2 === 1;
    // Teeth vary in length so the edge does not look machined.
    const reach = tip ? 1 + depth * (0.7 + 0.6 * (((step * 7) % 5) / 4)) : 1;
    const across = Math.sign(Math.cos(angle)) * Math.abs(Math.cos(angle)) ** 0.78;
    const down = Math.sign(Math.sin(angle)) * Math.abs(Math.sin(angle)) ** 0.78;
    const x = cx + rx * reach * across;
    const y = cy + ry * reach * down + (tip ? ry * depth * 0.5 : 0);
    points.push(`${x.toFixed(1)} ${y.toFixed(1)}`);
  }
  return `M${points.join("L")}Z`;
}

const HEAD = furOutline(100, 104, 58, 60, 24, 0.085);
const SHOULDERS =
  "M22 222L28 206L21 201L34 192L30 185L46 178L62 168Q100 188 138 168L154 178L170 185L166 192L179 201L172 206L178 222Z";
/** Hair by style: Lofi's small tuft, a mohawk, nothing, and hair swept to one side. */
const HAIR = [
  "M86 50L91 31L97 45L103 26L109 45L117 33L115 51Z",
  "M83 51L88 22L96 41L101 11L108 41L116 19L118 51Z",
  "",
  "M68 54C82 30 118 24 152 38C134 40 126 46 138 57C114 46 90 46 68 54Z",
];

export function YetiArt({ look, hat = 0, chill = 1, size = 180, className }: YetiArtProps) {
  const tones = colours(look);
  const hot = chill < 0.25;
  const line = { stroke: INK, strokeWidth: 4, strokeLinejoin: "round" as const };
  // A beanie or a crown covers the top of the head, so the hair is not drawn under one.
  const hair = hat === 1 || hat === 4 ? "" : (HAIR[look.tuft] ?? "");

  return (
    <svg
      viewBox="0 0 200 220"
      width={size}
      height={(size * 220) / 200}
      className={className}
      role="img"
      aria-label="Yeti portrait"
    >
      <path d={SHOULDERS} fill={tones.fur} {...line} />

      {/* ears, tucked behind the fur of the head */}
      {[40, 160].map((x) => (
        <g key={x}>
          <circle cx={x} cy="100" r="14" fill={tones.skin} stroke={INK} strokeWidth="3.5" />
          <path
            d={x < 100 ? "M37 93q-6 7 0 14" : "M163 93q6 7 0 14"}
            fill="none"
            stroke={INK}
            strokeWidth="2.2"
            strokeLinecap="round"
          />
        </g>
      ))}

      <path d={HEAD} fill={tones.fur} {...line} />
      {hair && <path d={hair} fill={tones.shade} {...line} strokeWidth="3.5" />}

      <g transform="translate(52 60) scale(0.96 0.93)" strokeLinejoin="round" strokeLinecap="round">
        {faceLayers(tones, hot ? "hot" : "calm").map((layer, index) => (
          <path
            key={index}
            d={layer.d}
            fill={layer.fill ?? "none"}
            stroke={layer.stroke ?? "none"}
            strokeWidth={layer.width}
          />
        ))}
      </g>
      {hot && <path d="M166 62q8 13 0 19q-8 -6 0 -19Z" fill="#8fd6ff" stroke={INK} strokeWidth="2" />}

      <Hat hat={hat} />
    </svg>
  );
}

function Hat({ hat }: { hat: number }) {
  if (hat === 1) {
    // Beanie
    return (
      <g stroke={INK} strokeWidth="3.5" strokeLinejoin="round">
        <path d="M44 72C44 22 156 22 156 72Z" fill="#ff8a5b" />
        <rect x="38" y="60" width="124" height="17" rx="8.5" fill="#ffb38f" />
        <circle cx="100" cy="27" r="11" fill="#ffd9c7" />
      </g>
    );
  }
  if (hat === 2) {
    // Headphones
    return (
      <g>
        <path d="M34 108C24 22 176 22 166 108" stroke="#1d2b4a" strokeWidth="9" fill="none" strokeLinecap="round" />
        <rect x="20" y="84" width="24" height="40" rx="11" fill="#ff5d8f" stroke={INK} strokeWidth="3" />
        <rect x="156" y="84" width="24" height="40" rx="11" fill="#ff5d8f" stroke={INK} strokeWidth="3" />
      </g>
    );
  }
  if (hat === 3) {
    // Goggles pushed up on the forehead
    return (
      <g>
        <path d="M44 60Q100 40 156 60" stroke="#1d2b4a" strokeWidth="7" fill="none" />
        <rect x="64" y="38" width="32" height="21" rx="10" fill="#ffd166" stroke={INK} strokeWidth="3.5" />
        <rect x="104" y="38" width="32" height="21" rx="10" fill="#ffd166" stroke={INK} strokeWidth="3.5" />
      </g>
    );
  }
  if (hat === 4) {
    // Ice crown
    return (
      <g transform="translate(0 -9)">
        <path
          d="M60 66L68 24L84 50L100 14L116 50L132 24L140 66Z"
          fill="#bfeaff"
          stroke={INK}
          strokeWidth="3.5"
          strokeLinejoin="round"
        />
        <path d="M100 14L100 52M68 24L78 60M132 24L122 60" stroke="#ffffff" strokeWidth="2" opacity="0.85" />
      </g>
    );
  }
  return null;
}

export function SnowIcon({ size = 16 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
      <g stroke="currentColor" strokeWidth="2" strokeLinecap="round" fill="none">
        <path d="M12 2v20M3.3 7l17.4 10M20.7 7L3.3 17" />
        <path d="M9 4l3 3 3-3M9 20l3-3 3 3M4 11l-.7-4 3.8-1.4M20 13l.7 4-3.8 1.4M4 13l-.7 4 3.8 1.4M20 11l.7-4-3.8-1.4" />
      </g>
    </svg>
  );
}

/** A drop, for real SUI. */
export function DropIcon({ size = 16 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
      <path d="M12 3C8 8.5 5.5 12 5.5 15a6.5 6.5 0 0 0 13 0C18.5 12 16 8.5 12 3Z" fill="currentColor" />
    </svg>
  );
}

export function IceIcon({ size = 16 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
      <path d="M4 8l8-5 8 5v8l-8 5-8-5z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
      <path d="M4 8l8 5 8-5M12 13v8" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
    </svg>
  );
}
