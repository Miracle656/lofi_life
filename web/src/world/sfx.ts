/**
 * The noises of the ice ring, and of a board on the snow, made on the spot from tones and
 * hiss. There are no sound files:
 * a thump is a low note falling fast with a burst of noise on top, a whoosh is noise swept
 * through a filter, a bell is a few high notes left to ring.
 *
 * A browser only lets a page make noise once the player has pressed or clicked something, so
 * `wake` is called from a key press, and until then everything here is silent.
 */

let context: AudioContext | null = null;
let master: GainNode | null = null;
let static_: AudioBuffer | null = null;

const KEY = "yeti-life:sound";
const VOLUME = 0.5;

function remembered(): boolean {
  try {
    return localStorage.getItem(KEY) !== "off";
  } catch {
    return true;
  }
}

let on = remembered();

export const soundIsOn = () => on;

export function setSound(wanted: boolean) {
  on = wanted;
  try {
    localStorage.setItem(KEY, wanted ? "on" : "off");
  } catch {
    // Nowhere to remember it; it still holds until the page is closed.
  }
  if (master) master.gain.value = wanted ? VOLUME : 0;
}

/** Get ready to make noise. Call it from a key press or a click. */
export function wake() {
  if (!context) {
    const Maker = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Maker) return;
    context = new Maker();
    master = context.createGain();
    master.gain.value = on ? VOLUME : 0;
    master.connect(context.destination);
    // A second of hiss, to cut every burst of noise from.
    static_ = context.createBuffer(1, context.sampleRate, context.sampleRate);
    const samples = static_.getChannelData(0);
    for (let index = 0; index < samples.length; index++) samples[index] = Math.random() * 2 - 1;
  }
  if (context.state === "suspended") void context.resume();
}

/** Loudness that comes up in `attack` seconds and dies away by `seconds`. */
function swell(volume: number, seconds: number, attack: number, after: number): GainNode | null {
  if (!context || !master) return null;
  const start = context.currentTime + after;
  const gain = context.createGain();
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.linearRampToValueAtTime(Math.max(volume, 0.0002), start + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
  gain.connect(master);
  return gain;
}

/** A note that slides from one pitch to another as it dies away. */
function note(shape: OscillatorType, from: number, to: number, seconds: number, volume: number, after = 0) {
  const gain = swell(volume, seconds, 0.004, after);
  if (!context || !gain) return;
  const start = context.currentTime + after;
  const voice = context.createOscillator();
  voice.type = shape;
  voice.frequency.setValueAtTime(from, start);
  voice.frequency.exponentialRampToValueAtTime(Math.max(to, 20), start + seconds);
  voice.connect(gain);
  voice.start(start);
  voice.stop(start + seconds + 0.02);
}

/** A burst of hiss through a filter that sweeps from one pitch to another. */
function hiss(
  seconds: number,
  volume: number,
  filter: BiquadFilterType,
  from: number,
  to: number,
  sharp = 0.8,
  attack = 0.004,
  after = 0,
) {
  const gain = swell(volume, seconds, attack, after);
  if (!context || !gain || !static_) return;
  const start = context.currentTime + after;
  const source = context.createBufferSource();
  source.buffer = static_;
  source.loop = true;
  const sieve = context.createBiquadFilter();
  sieve.type = filter;
  sieve.Q.value = sharp;
  sieve.frequency.setValueAtTime(from, start);
  sieve.frequency.exponentialRampToValueAtTime(Math.max(to, 20), start + seconds);
  source.connect(sieve);
  sieve.connect(gain);
  source.start(start, Math.random() * 0.5);
  source.stop(start + seconds + 0.02);
}

/** The hiss of a board over snow, which runs for as long as a yeti is riding one. */
let glide: { gain: GainNode; sieve: BiquadFilterNode; source: AudioBufferSourceNode } | null = null;

/**
 * Set the sound of the board under the player's yeti. `speed` runs from 0 at a standstill to
 * 1 flat out, and `carve` from 0 going straight to 1 turning hard: faster is louder and
 * higher, and a turn adds a scrape. Call it every frame while riding, and `stopGlide` after.
 */
export function setGlide(speed: number, carve: number) {
  if (!context || !master || !static_) return;
  if (!glide) {
    const source = context.createBufferSource();
    source.buffer = static_;
    source.loop = true;
    const sieve = context.createBiquadFilter();
    sieve.type = "bandpass";
    sieve.Q.value = 0.7;
    const gain = context.createGain();
    gain.gain.value = 0;
    source.connect(sieve);
    sieve.connect(gain);
    gain.connect(master);
    source.start();
    glide = { gain, sieve, source };
  }
  const now = context.currentTime;
  const loud = Math.min(1, speed) * 0.2 + Math.min(1, carve) * Math.min(1, speed * 2) * 0.16;
  glide.gain.gain.setTargetAtTime(loud, now, 0.08);
  glide.sieve.frequency.setTargetAtTime(500 + speed * 1500 + carve * 900, now, 0.08);
}

export function stopGlide() {
  if (!glide || !context) return;
  const { gain, source } = glide;
  glide = null;
  gain.gain.setTargetAtTime(0, context.currentTime, 0.05);
  source.stop(context.currentTime + 0.4);
}

export const sfx = {
  /** Hopping on to a board: a rising swish, and the board slapping down on the snow. */
  mount() {
    hiss(0.22, 0.2, "bandpass", 500, 2400, 1.4);
    note("sine", 170, 70, 0.14, 0.3, 0.16);
    hiss(0.12, 0.2, "lowpass", 1400, 300, 0.8, 0.004, 0.16);
  },
  /** Stepping off it again. */
  dismount() {
    hiss(0.2, 0.16, "bandpass", 2000, 500, 1.2);
    note("sine", 130, 60, 0.12, 0.2, 0.1);
  },
  /** Leaving the snow. */
  hop() {
    note("sine", 190, 520, 0.2, 0.2);
    hiss(0.18, 0.18, "bandpass", 700, 2600, 1.4);
  },
  /** A spin landed clean: a quick run of notes, one more for each time round. */
  trick(turns: number) {
    const run = [660, 880, 1100, 1320, 1760];
    for (let index = 0; index <= Math.min(turns, run.length - 2); index++) {
      note("triangle", run[index], run[index + 1], 0.16, 0.2, index * 0.07);
    }
  },
  /** Coming on something out in the hills for the first time: three notes, left to ring. */
  find() {
    for (const [pitch, after] of [
      [660, 0],
      [880, 0.13],
      [1320, 0.26],
    ]) {
      note("sine", pitch, pitch * 0.997, 1.1, 0.2, after);
    }
  },
  /** A board running into something it should have gone round. */
  bump() {
    note("sine", 150, 40, 0.2, 0.55);
    note("square", 210, 70, 0.08, 0.14);
    hiss(0.18, 0.3, "lowpass", 2200, 300);
  },
  /** An arm or a leg going through the air. */
  swing(power: number) {
    hiss(0.13, 0.1 + 0.12 * power, "bandpass", 800, 2800, 1.3);
  },
  /** A blow landing: the harder it is, the lower and longer the thump. */
  hit(power: number) {
    note("sine", 200 - 70 * power, 44, 0.15 + 0.13 * power, 0.5 + 0.45 * power);
    hiss(0.06 + 0.05 * power, 0.35 + 0.35 * power, "lowpass", 2600, 400);
    if (power > 0.7) note("square", 120, 38, 0.22, 0.22);
  },
  block() {
    note("square", 540, 300, 0.06, 0.14);
    note("triangle", 800, 420, 0.09, 0.14);
    hiss(0.05, 0.2, "highpass", 3200, 3000);
  },
  /** A guard giving way. */
  crush() {
    hiss(0.32, 0.4, "bandpass", 2600, 280, 2);
    note("sawtooth", 320, 55, 0.32, 0.2);
  },
  /** A yeti coming down on the ice. */
  land(power: number) {
    note("sine", 115, 36, 0.24, 0.25 + 0.5 * power);
    hiss(0.2, 0.22, "lowpass", 900, 180);
  },
  throwing() {
    hiss(0.2, 0.16, "bandpass", 600, 1900, 2);
  },
  splat() {
    hiss(0.15, 0.42, "lowpass", 1900, 280);
    note("sine", 230, 85, 0.1, 0.24);
  },
  /** Taking off for an Avalanche. */
  leap() {
    note("sine", 150, 640, 0.4, 0.22);
    hiss(0.42, 0.14, "bandpass", 500, 2600, 1.5);
  },
  slam() {
    note("sine", 92, 25, 0.75, 0.95);
    note("square", 62, 30, 0.42, 0.28);
    hiss(0.55, 0.6, "lowpass", 1700, 110);
  },
  splash() {
    hiss(0.65, 0.5, "bandpass", 1500, 480);
    note("sine", 300, 75, 0.32, 0.2);
  },
  /** The bell that starts a round. */
  bell() {
    for (const [pitch, volume] of [
      [880, 0.3],
      [1320, 0.17],
      [1760, 0.09],
    ]) {
      note("sine", pitch, pitch * 0.995, 1.3, volume);
    }
  },
  /** The beat that announces a round. */
  drum() {
    note("sine", 140, 50, 0.3, 0.6);
    note("sine", 140, 50, 0.3, 0.6, 0.22);
    hiss(0.12, 0.2, "lowpass", 800, 200, 0.8, 0.004, 0.22);
  },
  knockout() {
    for (const [pitch, volume] of [
      [98, 0.5],
      [147, 0.34],
      [196, 0.24],
      [294, 0.12],
    ]) {
      note("sine", pitch, pitch * 0.985, 2.3, volume);
    }
    sfx.cheer(1);
  },
  /** The crowd: a roar that swells and falls away. */
  cheer(power: number) {
    hiss(1.7, 0.22 * power, "bandpass", 850, 1500, 0.6, 0.28);
    hiss(1.4, 0.1 * power, "bandpass", 2200, 2800, 1.2, 0.35, 0.1);
  },
};
