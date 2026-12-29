// All sound is synthesised, so there is nothing to download. The music is mixed once into short loops, which cost a phone almost nothing to play.
let ctx: AudioContext | undefined;
let master: GainNode;
let hiss: AudioBuffer;
let on = localStorage.getItem('pok-sound') !== 'off';
export const soundOn = () => on;

type Loop = 'menu' | 'match' | 'hype';
const LOUD: Record<Loop, number> = { menu: 0.5, match: 0.42, hype: 0.5 };
const volume: Partial<Record<Loop, GainNode>> = {};

let mixed: Promise<AudioBuffer[]> | undefined;
/** Mixes the music. Called while the menu loads, because the first tap must not wait for it. */
export const mixMusic = () => (mixed ??= (async () => [await record(menuTune), await record(matchTune), await record(hypeTune)])());

/** Browsers only allow sound after a tap, so call this from an input handler. */
export function unlockAudio() {
  if (!ctx) {
    ctx = new AudioContext();
    master = ctx.createGain();
    master.gain.value = on ? 0.8 : 0;
    // Evens out loud moments, so that music, crowd and hits together never crackle on a small speaker.
    master.connect(ctx.createDynamicsCompressor()).connect(ctx.destination);
    hiss = noise(ctx);
    void mixMusic().then((loops) => {
      const start = ctx!.currentTime + 0.1; // together, so that the hype fits the drums under it
      (['menu', 'match', 'hype'] as const).forEach((name, i) => {
        const play = ctx!.createBufferSource(), gain = volume[name] = ctx!.createGain();
        play.buffer = loops[i];
        play.loop = true;
        gain.gain.value = 0;
        play.connect(gain).connect(master);
        play.start(start);
      });
    }).catch(() => {}); // without music the game still plays
  }
  if (ctx.state !== 'running') void ctx.resume().catch(() => {});
}
addEventListener('visibilitychange', () => { void (document.hidden ? ctx?.suspend() : ctx?.resume())?.catch(() => {}); });

export function setSound(value: boolean) {
  on = value;
  localStorage.setItem('pok-sound', on ? 'on' : 'off');
  if (ctx) master.gain.value = on ? 0.8 : 0;
}

/** Call every frame. `heat` from 0 to 1 brings in the claps, shouts and flute as a rally grows. */
export function music(where: 'menu' | 'match', heat: number) {
  if (!volume.menu) return;
  const want: Record<Loop, number> = { menu: Number(where === 'menu'), match: Number(where === 'match'), hype: where === 'match' ? heat : 0 };
  for (const name of ['menu', 'match', 'hype'] as const) {
    const level = Math.round(want[name] * 20) / 20 * LOUD[name], { gain } = volume[name]!;
    if (heard[name] === level) continue;
    heard[name] = level;
    gain.setTargetAtTime(level, ctx!.currentTime, 0.35);
  }
}
const heard: Partial<Record<Loop, number>> = {};

// --- Instruments, for the live sounds and the music alike ---

/** Only notes from `from` up to `to` seconds are added, when given. */
interface Desk { ctx: BaseAudioContext; out: AudioNode; hiss: AudioBuffer; from?: number; to?: number }
const skips = ({ from = 0, to = Infinity }: Desk, at: number) => at < from || at >= to;

function noise(c: BaseAudioContext) {
  const b = c.createBuffer(1, c.sampleRate, c.sampleRate), data = b.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return b;
}

function tone(d: Desk, type: OscillatorType, from: number, to: number, length: number, loud: number, at: number, attack = 0.002) {
  if (skips(d, at)) return;
  const osc = d.ctx.createOscillator(), gain = d.ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(from, at);
  osc.frequency.exponentialRampToValueAtTime(to, at + length * 0.6);
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(loud, at + attack);
  gain.gain.exponentialRampToValueAtTime(0.0008, at + length);
  osc.connect(gain).connect(d.out);
  osc.start(at);
  osc.stop(at + length);
  return osc;
}

/** Air through a filter: rattles, claps, breath and crowds. */
function air(d: Desk, type: BiquadFilterType, pitch: number, narrow: number, length: number, loud: number, at: number, attack = 0.002) {
  if (skips(d, at)) return;
  const play = d.ctx.createBufferSource(), filter = d.ctx.createBiquadFilter(), gain = d.ctx.createGain();
  play.buffer = d.hiss;
  play.loop = true;
  filter.type = type;
  filter.frequency.value = pitch;
  filter.Q.value = narrow;
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(loud, at + attack);
  gain.gain.exponentialRampToValueAtTime(0.0008, at + length);
  play.connect(filter).connect(gain).connect(d.out);
  play.start(at, Math.random());
  play.stop(at + length);
}

const drum = (d: Desk, at: number, loud = 1) => { tone(d, 'sine', 150, 58, 0.42, 0.75 * loud, at); tone(d, 'triangle', 320, 110, 0.07, 0.3 * loud, at); };
const tom = (d: Desk, at: number, pitch: number, loud = 1) => tone(d, 'sine', pitch, pitch * 0.6, 0.24, 0.42 * loud, at);
/** The hollow log drum with two tongues. */
const log = (d: Desk, at: number, high: boolean, loud = 1) => { tone(d, 'triangle', high ? 392 : 294, high ? 380 : 285, 0.13, 0.26 * loud, at); tone(d, 'sine', high ? 1050 : 790, high ? 1000 : 760, 0.04, 0.12 * loud, at); };
const rattle = (d: Desk, at: number, loud = 1) => air(d, 'highpass', 6500, 0.6, 0.06, 0.1 * loud, at, 0.012);
const clap = (d: Desk, at: number, loud = 1) => { for (const late of [0, 0.012, 0.026]) air(d, 'bandpass', 1500, 0.9, 0.13, 0.3 * loud, at + late); };
const marimba = (d: Desk, at: number, f: number, loud = 1) => { tone(d, 'sine', f, f, 0.5, 0.2 * loud, at); tone(d, 'sine', f * 4, f * 4, 0.09, 0.06 * loud, at); };
const bass = (d: Desk, at: number, f: number, length: number) => { tone(d, 'triangle', f, f, length, 0.34, at, 0.01); tone(d, 'sine', f * 2, f * 2, length * 0.7, 0.1, at, 0.01); };
function flute(d: Desk, at: number, f: number, length: number, loud = 1) {
  if (skips(d, at)) return;
  const osc = tone(d, 'sine', f, f, length + 0.12, 0.17 * loud, at, 0.045)!, sway = d.ctx.createOscillator(), depth = d.ctx.createGain();
  tone(d, 'triangle', f * 2, f * 2, length, 0.03 * loud, at, 0.05);
  air(d, 'bandpass', f * 2, 6, length, 0.05 * loud, at, 0.03);
  sway.frequency.value = 5.4;
  depth.gain.value = f * 0.011;
  sway.connect(depth).connect(osc.frequency);
  sway.start(at + 0.12);
  sway.stop(at + length + 0.12);
}
/** A crowd shouting together. */
const shout = (d: Desk, at: number, loud = 1) => { for (const [f, l] of [[620, 0.42], [1150, 0.26], [2500, 0.09]]) air(d, 'bandpass', f, 3.5, 0.28, l * loud, at, 0.03); };

// --- The music: eight bars each, in A minor pentatonic ---

const BPM = 118, STEP = 60 / BPM / 4, STEPS = 128, LENGTH = STEP * STEPS, TAIL = 1.2, RATE = 32000;
const note = (n: number) => 220 * 2 ** ((Math.floor(n / 5) * 12 + [0, 3, 5, 7, 10][((n % 5) + 5) % 5]) / 12); // steps up the scale from A
type Tune = (d: Desk, at: (step: number) => number) => void;

/** Plays a tune into a loop faster than life, with the last notes ringing on into the start. */
async function record(tune: Tune) {
  const off = new OfflineAudioContext(1, Math.ceil((LENGTH + TAIL + 0.01) * RATE), RATE);
  const hiss = noise(off), bar = STEP * 16;
  for (let from = 0; from < LENGTH; from += bar) { // a bar at a time, so that the picture keeps moving
    tune({ ctx: off, out: off.destination, hiss, from, to: from + bar }, (step) => step * STEP + 0.005);
    await new Promise((next) => setTimeout(next, 20));
  }
  const all = (await off.startRendering()).getChannelData(0), size = Math.round(LENGTH * RATE), loop = new AudioBuffer({ length: size, sampleRate: RATE }), data = loop.getChannelData(0);
  data.set(all.subarray(0, size));
  for (let i = size; i < all.length; i++) data[i - size] += all[i];
  return loop;
}

const ROOTS = [110, 110, 87.31, 98, 110, 110, 130.81, 98]; // A A F G A A C G
/** Marks where a pattern sounds: one letter for each sixteenth. */
const beats = (pattern: string, play: (step: number, mark: string) => void) => { for (let i = 0; i < STEPS; i++) { const mark = pattern[i % pattern.length]; if (mark !== '.') play(i, mark); } };

const menuTune: Tune = (d, at) => {
  beats('D.....d.D.d.....', (i, m) => drum(d, at(i), m === 'D' ? 0.8 : 0.45));
  beats('....c.......c...', (i) => clap(d, at(i), 0.55));
  beats('x.xXx.xXx.xXx.xX', (i, m) => rattle(d, at(i), m === 'X' ? 1 : 0.5));
  beats('..h..l..h..l.h..', (i, m) => log(d, at(i), m === 'h', 0.6));
  ROOTS.forEach((f, bar) => { for (const [s, l] of [[0, 0.32], [6, 0.18], [10, 0.3]]) bass(d, at(bar * 16 + s), f, l); });
  const riff = [0, 2, 4, 5, 4, 2, 3, 1];
  beats('0.12.34.5.6.7...', (i, m) => marimba(d, at(i), note(riff[Number(m)] + (i >> 4) % 2)));
  // The melody answers itself, higher the second time.
  for (const [bar, line] of [[0, [[0, 5, 3], [4, 7, 2], [6, 6, 2], [8, 5, 6]]], [1, [[0, 4, 3], [4, 5, 2], [6, 4, 2], [8, 2, 6]]], [2, [[0, 3, 4], [4, 4, 4], [8, 5, 6]]], [3, [[0, 6, 3], [4, 5, 3], [8, 4, 7]]],
    [4, [[0, 7, 3], [4, 9, 2], [6, 8, 2], [8, 7, 6]]], [5, [[0, 8, 3], [4, 7, 2], [6, 6, 2], [8, 5, 6]]], [6, [[0, 6, 4], [4, 7, 4], [8, 8, 4], [12, 9, 4]]], [7, [[0, 7, 3], [4, 6, 3], [8, 5, 7]]]] as [number, [number, number, number][]][]) {
    for (const [s, n, l] of line) flute(d, at(bar * 16 + s), note(n), l * STEP * 0.92, 0.9);
  }
  beats('................................................................................................................t.t.tttt', (i) => tom(d, at(i), 130 + (i % 8) * 12, 0.7));
};

const matchTune: Tune = (d, at) => {
  beats('D..dD...D..dD.d.', (i, m) => drum(d, at(i), m === 'D' ? 1 : 0.6));
  beats('..t...tt..t..tht', (i, m) => tom(d, at(i), m === 'h' ? 235 : 180, 0.65));
  beats('xxXxxxXxxxXxxxXx', (i, m) => rattle(d, at(i), m === 'X' ? 1.1 : 0.5));
  beats('h.lh.l.hh.lh.ll.', (i, m) => log(d, at(i), m === 'h', 0.65));
  ROOTS.forEach((f, bar) => { for (const s of [0, 3, 6, 8, 11, 14]) bass(d, at(bar * 16 + s), f, 0.17); });
  beats('0..0..1.2..2..1.', (i, m) => marimba(d, at(i), note(Number(m) * 2 + ((i >> 4) % 4 === 2 ? 1 : 0)) * 1, 0.7));
};

const hypeTune: Tune = (d, at) => {
  beats('....c.......c.c.', (i) => clap(d, at(i), 1));
  beats('d.d.D.d.d.d.D.dd', (i, m) => tom(d, at(i), m === 'D' ? 120 : 260, m === 'D' ? 0.9 : 0.5));
  beats('s.......................s.......', (i) => shout(d, at(i), 0.8));
  const riff = [5, 7, 8, 7, 9, 8, 7, 5];
  beats('0.1.2.3.4..5..6.7...............', (i, m) => flute(d, at(i), note(riff[Number(m)] + (i >= 64 ? 1 : 0)), STEP * 2.2, 1));
  beats('0.2.4.2.0.2.4.2.', (i, m) => marimba(d, at(i), note(Number(m) + 5), 0.55));
};

// --- Sounds of the game ---

const live = (): Desk | null => (ctx?.state === 'running' && on ? { ctx, out: master, hiss } : null);

export function hitSound(strength: number) {
  const d = live(), at = ctx?.currentTime ?? 0;
  if (!d) return;
  tone(d, 'sine', 190, 60, 0.22, 0.5 + strength * 0.5, at);
  if (strength > 0) tone(d, 'triangle', 420, 120, 0.07, 0.4 * strength, at);
}
export function stoneSound() {
  const d = live();
  if (d) for (const f of [640, 1130, 1710]) tone(d, 'triangle', f, f * 0.96, 0.4, 0.2, d.ctx.currentTime);
}
/** The crowd cheers a point and roars for a win; a lost point gets a short sigh. */
export function pointSound(mine: boolean, over = false) {
  const d = live();
  if (!d) return;
  const at = d.ctx.currentTime, long = over ? 4 : 1.7;
  if (mine) {
    for (const [f, l] of [[700, 0.3], [1300, 0.24], [2600, 0.1]]) air(d, 'bandpass', f, 1.4, long, l, at, 0.18);
    for (let i = 0; i < (over ? 5 : 1); i++) shout(d, at + 0.25 + i * 0.5, 0.9);
    (over ? [5, 7, 9, 10, 9, 10] : [5, 7, 9]).forEach((n, i) => marimba(d, at + i * 0.12, note(n), 1.6));
    if (over) for (let i = 0; i < 12; i++) tom(d, at + i * 0.09, 130 + i * 9, 0.9);
  } else {
    air(d, 'bandpass', 480, 2.2, over ? 1.8 : 0.9, 0.24, at, 0.12);
    [4, 2].forEach((n, i) => marimba(d, at + i * 0.16, note(n), 1.3));
  }
}
