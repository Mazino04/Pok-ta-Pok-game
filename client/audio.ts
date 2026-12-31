import { meltLoop } from './loop.ts';
import { hissOf, makeVoice, type Sound } from './voices.ts';

// The music is one long piece that repeats without a cut. Voices and hits are made here, so there is nothing else to download.
let ctx: AudioContext | undefined;
let master: GainNode;
let hiss: AudioBuffer;
let on = localStorage.getItem('pok-sound') !== 'off';
export const soundOn = () => on;

type Bed = 'music' | 'talk' | 'claps';
const beds: Partial<Record<Bed, GainNode>> = {};
const voices: Partial<Record<Sound, AudioBuffer>> = {};

// Where music.mp3 goes round, in seconds: found by comparing every pair of moments a whole number of beats apart.
const RATE = 32000, START = 0.388, END = START + 123.984, FADE = 2;

async function loadMusic() {
  const file = await fetch('/music.mp3');
  if (!file.ok) throw new Error('no music');
  const song = await new OfflineAudioContext(2, 1, RATE).decodeAudioData(await file.arrayBuffer());
  for (let c = 0; c < song.numberOfChannels; c++) meltLoop(song.getChannelData(c), Math.round(START * RATE), Math.round(END * RATE), FADE * RATE);
  return song;
}

let made: Promise<AudioBuffer | null> | undefined;
/** Prepares the music and the voices. Called while the menu loads, because the first tap must not wait for it. */
export const prepareSound = () => (made ??= (async () => {
  const song = await loadMusic().catch(() => null); // without music the game still plays
  for (const name of ['grunt', 'hey', 'talk', 'claps', 'cheer', 'ooh', 'aww'] as const) voices[name] = await makeVoice(name);
  return song;
})());

function bed(name: Bed, buffer: AudioBuffer) {
  const play = ctx!.createBufferSource(), gain = beds[name] = ctx!.createGain();
  play.buffer = buffer;
  play.loop = true;
  if (name === 'music') { play.loopStart = START; play.loopEnd = END; }
  gain.gain.value = 0;
  play.connect(gain).connect(master);
  play.start(ctx!.currentTime + 0.1, play.loopStart);
  if (name === 'music') began = ctx!.currentTime + 0.1;
}

let began: number | null = null;
// The song keeps 120 beats a minute, and its first beat falls this far into the file, in seconds. Both measured.
const BEAT = 0.5, FIRST = 0.1;
/** Where the music is, in beats, as heard right now. Goes on by itself when there is no music. */
export function beatNow() {
  if (!ctx || began === null || ctx.state !== 'running') return performance.now() / 1000 / BEAT;
  const t = Math.max(0, ctx.currentTime - (ctx.outputLatency || 0) - began), round = Math.floor(t / (END - START));
  return round * Math.round((END - START) / BEAT) + (t - round * (END - START) + START - FIRST) / BEAT;
}

/** Browsers only allow sound after a tap, so call this from an input handler. */
export function unlockAudio() {
  if (!ctx) {
    ctx = new AudioContext();
    master = ctx.createGain();
    master.gain.value = on ? 0.8 : 0;
    // Only holds back the loudest moments, so that nothing crackles on a small speaker and the music does not dip at every hit.
    const limit = new DynamicsCompressorNode(ctx, { threshold: -10, knee: 12, ratio: 4, attack: 0.01, release: 0.3 });
    master.connect(limit).connect(ctx.destination);
    hiss = hissOf(ctx);
    void prepareSound().then((song) => {
      if (song) bed('music', song);
      bed('talk', voices.talk!);
      bed('claps', voices.claps!);
    }).catch(() => {});
  }
  if (ctx.state !== 'running') void ctx.resume().catch(() => {});
}
addEventListener('visibilitychange', () => { void (document.hidden ? ctx?.suspend() : ctx?.resume())?.catch(() => {}); });

export function setSound(value: boolean) {
  on = value;
  localStorage.setItem('pok-sound', on ? 'on' : 'off');
  if (ctx) master.gain.value = on ? 0.8 : 0;
}

const heard: Partial<Record<Bed, number>> = {};
/** Call every frame. As a rally grows, `heat` goes from 0 to 1: the music swells, the crowd gets louder and claps along. */
export function music(where: 'menu' | 'match', heat: number) {
  const match = where === 'match', want: Record<Bed, number> = { music: match ? 0.8 + heat * 0.15 : 1, talk: match ? 0.1 + heat * 0.1 : 0.05, claps: match ? Math.max(0, heat - 0.4) * 0.35 : 0 };
  for (const name of ['music', 'talk', 'claps'] as const) {
    const level = Math.round(want[name] * 20) / 20, gain = beds[name]?.gain;
    if (!gain || heard[name] === level) continue;
    heard[name] = level;
    gain.setTargetAtTime(level, ctx!.currentTime, 0.5);
  }
}

// --- Sounds of the game ---

const live = () => (ctx?.state === 'running' && on ? ctx : null);

function tone(type: OscillatorType, from: number, to: number, length: number, loud: number, at: number) {
  const osc = ctx!.createOscillator(), gain = ctx!.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(from, at);
  osc.frequency.exponentialRampToValueAtTime(to, at + length * 0.6);
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(loud, at + 0.002);
  gain.gain.exponentialRampToValueAtTime(0.0008, at + length);
  osc.connect(gain).connect(master);
  osc.start(at);
  osc.stop(at + length);
}

/** Air through a filter: skin, grass and the ball rushing by. */
function air(pitch: number, narrow: number, length: number, loud: number, at: number, attack = 0.002) {
  const play = ctx!.createBufferSource(), filter = ctx!.createBiquadFilter(), gain = ctx!.createGain();
  play.buffer = hiss;
  filter.type = 'bandpass';
  filter.frequency.value = pitch;
  filter.Q.value = narrow;
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(loud, at + attack);
  gain.gain.exponentialRampToValueAtTime(0.0008, at + length);
  play.connect(filter).connect(gain).connect(master);
  play.start(at, Math.random() * 0.4);
  play.stop(at + length);
}

/** One of the voices, a little different every time. */
function say(name: Sound, loud: number, wait = 0, speed = 1) {
  const buffer = voices[name];
  if (!live() || !buffer) return;
  const play = ctx!.createBufferSource(), gain = ctx!.createGain();
  play.buffer = buffer;
  play.playbackRate.value = speed * (0.95 + Math.random() * 0.1);
  const at = ctx!.currentTime + wait;
  gain.gain.setValueAtTime(0, at);
  gain.gain.linearRampToValueAtTime(loud, at + (name === 'grunt' ? 0.02 : 0.2)); // a crowd swells, it does not burst out
  play.connect(gain).connect(master);
  play.start(at);
}

/** The ball meets the ground, or a hip: a heavy thud, and a slap of skin when it is a hit. */
export function hitSound(strength: number) {
  if (!live()) return;
  const at = ctx!.currentTime;
  tone('sine', 170, 62, 0.2, 0.2 + strength * 0.2, at);
  if (strength < 0.25) return;
  tone('triangle', 420, 120, 0.07, 0.12 * strength, at);
  air(1100, 0.9, 0.07, 0.14 * strength, at, 0.005);
}
/** The effort of a player who hits, or stretches for the ball. `seat` gives everyone their own voice. */
export const gruntSound = (seat: number, near: boolean, effort: number) => say('grunt', (near ? 0.16 : 0.07) * effort, 0, [1, 0.9, 1.12, 0.84][seat]);
export function stepSound() {
  if (live()) air(520 + Math.random() * 260, 0.8, 0.09, 0.04, ctx!.currentTime, 0.02);
}
export function stoneSound() {
  if (!live()) return;
  for (const f of [640, 1130, 1710]) tone('triangle', f, f * 0.96, 0.35, 0.07, ctx!.currentTime);
  say('aww', 0.2, 0.1);
}
/** The crowd follows the ball: it holds its breath for a shot at the ring, and shouts now and then as a rally goes on. */
export function crowdSound(shot: string, rally: number) {
  if (shot === 'ring' || shot === 'clang') say('ooh', 0.22);
  else if (rally > 0 && rally % 4 === 0) say('hey', Math.min(0.18, 0.1 + rally * 0.008), 0.05);
}
export type Funny = 'boing' | 'bonk' | 'cluck' | 'squawk' | 'whistle' | 'click';
/** The sounds of a cartoon, kept as soft as the rest. */
export function funnySound(name: Funny) {
  if (!live()) return;
  const at = ctx!.currentTime;
  if (name === 'boing') { tone('triangle', 150, 460, 0.32, 0.12, at); tone('sine', 230, 620, 0.26, 0.06, at + 0.06); }
  else if (name === 'bonk') { tone('triangle', 760, 330, 0.2, 0.18, at); tone('sine', 320, 140, 0.24, 0.16, at); }
  else if (name === 'whistle') tone('sine', 1500, 420, 0.6, 0.05, at);
  else if (name === 'click') { air(3200, 2, 0.05, 0.16, at); air(2300, 2, 0.06, 0.13, at + 0.09); }
  else for (const [i, wait] of (name === 'cluck' ? [0, 0.14, 0.27, 0.42] : [0, 0.2]).entries()) tone('sawtooth', 560 + i * 40, name === 'cluck' ? 820 : 1250, name === 'cluck' ? 0.09 : 0.3, 0.035, at + wait);
}
/** A conch shell, blown to open a match. */
export function conchSound() {
  if (!live()) return;
  const at = ctx!.currentTime, osc = ctx!.createOscillator(), filter = ctx!.createBiquadFilter(), gain = ctx!.createGain();
  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(196, at);
  osc.frequency.linearRampToValueAtTime(233, at + 0.25);
  osc.frequency.linearRampToValueAtTime(228, at + 1.7);
  filter.type = 'lowpass';
  filter.Q.value = 2;
  filter.frequency.setValueAtTime(260, at);
  filter.frequency.linearRampToValueAtTime(900, at + 0.5);
  filter.frequency.linearRampToValueAtTime(320, at + 1.8);
  gain.gain.setValueAtTime(0, at);
  gain.gain.linearRampToValueAtTime(0.12, at + 0.35);
  gain.gain.setValueAtTime(0.12, at + 1.2);
  gain.gain.linearRampToValueAtTime(0, at + 1.85);
  osc.connect(filter).connect(gain).connect(master);
  osc.start(at);
  osc.stop(at + 1.9);
  say('cheer', 0.15, 0.9);
}
/** The crowd cheers a point and roars for a win. When the point is lost most of them groan, and the rival's friends cheer. `wait` in seconds. */
export function pointSound(mine: boolean, over = false, wait = 0) {
  if (mine) {
    say('cheer', over ? 0.38 : 0.26, wait);
    if (over) { say('cheer', 0.32, wait + 1.6, 0.92); say('cheer', 0.22, wait + 3.6); }
  } else {
    say('aww', 0.22, wait);
    say('cheer', 0.09, wait + 0.3, 0.96);
  }
}
