/** Name tags that float over places and yetis. They are ordinary HTML positioned in the 3D scene. */
import { Html } from "@react-three/drei";

/**
 * A place's name. When `onPick` is given the label is a button: click it to walk there.
 * The click is kept away from the 3D scene underneath, which would otherwise treat it as a
 * click on the snow behind the label.
 */
export function SpotLabel({ name, height, onPick }: { name: string; height: number; onPick?: () => void }) {
  return (
    <Html center position={[0, height, 0]} zIndexRange={[5, 0]} pointerEvents={onPick ? "auto" : "none"}>
      {onPick ? (
        <button
          type="button"
          className="world-label world-label-btn"
          // Kept out of the Tab order: a label can be far off screen, and focusing it there
          // would make the browser scroll the picture to reach it.
          tabIndex={-1}
          onClick={(event) => {
            event.stopPropagation();
            onPick();
          }}
        >
          {name}
        </button>
      ) : (
        <div className="world-label">{name}</div>
      )}
    </Html>
  );
}

/**
 * A yeti's name. `dot` is the colour of where it was born, shown as a spot before the name.
 * With `onPick` the name is a button, which is a much easier thing to click than a yeti that
 * is walking away.
 */
export function NameTag({
  name,
  height,
  mine = false,
  dot,
  playing = false,
  onPick,
}: {
  name: string;
  height: number;
  mine?: boolean;
  dot?: string;
  /** True for a yeti whose player is in the game right now. */
  playing?: boolean;
  onPick?: () => void;
}) {
  const tag = (
    <>
      {dot && <span className="world-tag-dot" style={{ background: dot }} />}
      {name}
      {playing && <span className="world-tag-on" title="Playing now" />}
    </>
  );
  return (
    <Html center position={[0, height, 0]} zIndexRange={[5, 0]} pointerEvents={onPick ? "auto" : "none"}>
      {onPick ? (
        <button
          type="button"
          className="world-tag world-tag-btn"
          tabIndex={-1}
          onClick={(event) => {
            event.stopPropagation();
            onPick();
          }}
        >
          {tag}
        </button>
      ) : (
        <div className={mine ? "world-tag world-tag-me" : "world-tag"}>{tag}</div>
      )}
    </Html>
  );
}

/** The spin a rider has just landed, over its head for a moment: 360 for once round. */
export function TrickPop({ turns, height }: { turns: number; height: number }) {
  return (
    <Html center position={[0, height, 0]} zIndexRange={[9, 6]} pointerEvents="none">
      <div className="world-pop">{turns * 360}</div>
    </Html>
  );
}

/**
 * What a yeti is saying, in a bubble over its head. `late` holds it back a moment, for a
 * reply to something that has just been said.
 */
export function SpeechBubble({ text, height, late = false }: { text: string; height: number; late?: boolean }) {
  return (
    <Html center position={[0, height, 0]} zIndexRange={[9, 6]} pointerEvents="none">
      {/* keyed by its words, so each new thing said pops up afresh */}
      <div key={text} className={late ? "world-bubble late" : "world-bubble"}>
        <span>{text}</span>
      </div>
    </Html>
  );
}
