// The people around the court, made from what makes a voice: a buzzing throat shaped by the mouth into a vowel.
// Many voices, each with its own pitch, timing and place, sound like a crowd. Every sound is made once, while the menu loads.

const RATE = 32000;
type Vowel = [number, number, number];
const AH: Vowel = [760, 1180, 2550], OH: Vowel = [520, 860, 2450], EH: Vowel = [570, 1800, 2500], OO: Vowel = [340, 820, 2300], UH: Vowel = [640, 1190, 2400];
const any = (from: number, to: number) => from + Math.random() * (to - from);
const pick = <T>(list: T[]) => list[Math.floor(Math.random() * list.length)];

export type Sound = 'talk' | 'claps' | 'cheer' | 'ooh' | 'aww' | 'hey' | 'grunt';
/** The end of these rings on into their start, so they can go round for ever. */
const ROUND: Partial<Record<Sound, number>> = { talk: 9, claps: 4 };

interface Room { ctx: OfflineAudioContext; hiss: AudioBuffer }
interface Voice {
  at: number; length: number; loud: number; pitch: number;
  /** The tune of the voice, as times its pitch, spread over its length. */
  bend: number[];
  vowel: Vowel; into?: Vowel; attack?: number; breath?: number; pan?: number; syllables?: boolean;
}

/** Air through a filter with a quick start and a slower end. */
function puff({ ctx, hiss }: Room, at: number, length: number, pitch: number, narrow: number, loud: number, out: AudioNode, attack = 0.003) {
  const play = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), gain = ctx.createGain();
  play.buffer = hiss;
  play.loop = true;
  filter.type = 'bandpass';
  filter.frequency.value = pitch;
  filter.Q.value = narrow;
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(loud, at + attack);
  gain.gain.exponentialRampToValueAtTime(0.0005, at + length);
  play.connect(filter).connect(gain).connect(out);
  play.start(at, Math.random());
  play.stop(at + length);
}

const placed = ({ ctx }: Room, pan: number) => {
  const p = ctx.createStereoPanner();
  p.pan.value = pan;
  p.connect(ctx.destination);
  return p;
};

function voice(room: Room, v: Voice) {
  const { ctx } = room, { at, length, attack = 0.06 } = v, end = at + length;
  const throat = ctx.createOscillator(), gain = ctx.createGain(), out = placed(room, v.pan ?? any(-0.9, 0.9)), woman = v.pitch > 200 ? 1.16 : 1;
  throat.type = 'sawtooth';
  // Nobody holds a note like a machine: the pitch follows its tune with small slips.
  const curve = new Float32Array(Math.max(8, Math.ceil(length * 24)));
  for (let i = 0; i < curve.length; i++) {
    const along = (i / (curve.length - 1)) * (v.bend.length - 1), n = Math.min(Math.floor(along), v.bend.length - 2);
    curve[i] = v.pitch * (v.bend[n] + (v.bend[n + 1] - v.bend[n]) * (along - n)) * any(0.978, 1.022);
  }
  throat.frequency.setValueCurveAtTime(curve, at, length);
  v.vowel.forEach((f, i) => {
    const mouth = ctx.createBiquadFilter(), part = ctx.createGain();
    mouth.type = 'bandpass';
    mouth.frequency.setValueAtTime(f * woman, at);
    if (v.into) mouth.frequency.linearRampToValueAtTime(v.into[i] * woman, at + length * 0.7);
    mouth.Q.value = [6, 8, 9][i];
    part.gain.value = [1, 0.62, 0.3][i];
    throat.connect(mouth).connect(part).connect(gain);
  });
  gain.gain.setValueAtTime(0, at);
  if (v.syllables) {
    for (let t = at; t < end - 0.3;) {
      const long = any(0.09, 0.24);
      gain.gain.setTargetAtTime(v.loud * any(0.4, 1), t, 0.02);
      gain.gain.setTargetAtTime(0, t + long * 0.7, 0.03);
      t += long + (Math.random() < 0.16 ? any(0.3, 0.9) : any(0.01, 0.06));
    }
    gain.gain.setTargetAtTime(0, end - 0.2, 0.03);
  } else {
    gain.gain.linearRampToValueAtTime(v.loud, at + attack);
    gain.gain.setValueAtTime(v.loud, at + Math.max(attack, length * 0.5));
    gain.gain.linearRampToValueAtTime(0, end);
  }
  gain.connect(out);
  if (v.breath) puff(room, at, length, v.vowel[1] * woman, 1.2, v.breath, out, attack);
  throat.start(at);
  throat.stop(end);
}

/** A man, a woman or a child. */
const pitch = () => pick([() => any(105, 165), () => any(105, 165), () => any(200, 270), () => any(200, 270), () => any(290, 380)])();
const clap = (room: Room, at: number, loud: number) => puff(room, at, any(0.05, 0.09), any(900, 2100), 1.4, loud, placed(room, any(-0.9, 0.9)), 0.002);

const MAKE: Record<Sound, [seconds: number, people: number, make: (room: Room, i: number) => void]> = {
  talk: [9.6, 26, (r) => { for (let t = any(0, 1.5); t < 8;) { const length = any(1.2, 3); voice(r, { at: t, length: Math.min(length, 9.5 - t), loud: any(0.03, 0.09), pitch: pitch(), bend: [1, any(1, 1.25), any(0.9, 1.1), any(0.8, 0.95)], vowel: pick([AH, OH, EH, UH]), into: pick([AH, EH, OO, UH]), syllables: true }); t += length + any(0.2, 1.6); } }],
  // shortcut: clapping keeps 120 beats a minute like the music, but is not tied to it; tie it to the loop if they ever sound apart.
  claps: [4.4, 34, (r) => { const late = any(-0.03, 0.035); for (let beat = 0; beat < 8; beat++) if (Math.random() < 0.9) clap(r, 0.05 + beat * 0.5 + late + any(-0.012, 0.012), any(0.1, 0.3)); }],
  cheer: [4.6, 44, (r, i) => {
    const high = pitch() * 1.55, at = any(0, 0.45), length = any(1.3, 3.6);
    voice(r, { at, length, loud: any(0.05, 0.13), pitch: high, bend: [0.8, any(1.05, 1.3), any(1, 1.2), any(0.8, 1)], vowel: pick([EH, AH, AH]), into: pick([AH, EH, UH]), breath: 0.03, attack: any(0.05, 0.2) });
    if (i % 4 === 0) for (let t = any(0.2, 0.6); t < 4.2; t += any(0.16, 0.24)) clap(r, t, any(0.08, 0.24) * (1 - t / 5));
    if (i % 11 === 0) { // someone whistles through their fingers
      const w = r.ctx.createOscillator(), g = r.ctx.createGain(), t = any(0.3, 1.8), top = any(2300, 3000);
      w.frequency.setValueAtTime(top * 0.62, t);
      w.frequency.exponentialRampToValueAtTime(top, t + 0.16);
      w.frequency.exponentialRampToValueAtTime(top * 0.7, t + 0.5);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.05, t + 0.05);
      g.gain.linearRampToValueAtTime(0, t + 0.52);
      w.connect(g).connect(placed(r, any(-0.8, 0.8)));
      w.start(t);
      w.stop(t + 0.55);
    }
  }],
  ooh: [1.9, 30, (r) => voice(r, { at: any(0, 0.16), length: any(1.2, 1.65), loud: any(0.06, 0.13), pitch: pitch() * 1.1, bend: [0.88, 0.95, 1.12, 1.24], vowel: OO, into: OH, breath: 0.02, attack: 0.3 })],
  aww: [1.7, 30, (r) => voice(r, { at: any(0, 0.18), length: any(0.9, 1.45), loud: any(0.06, 0.13), pitch: pitch() * 1.15, bend: [1.12, 1.05, 0.86, 0.72], vowel: AH, into: OH, breath: 0.02, attack: 0.1 })],
  hey: [0.8, 34, (r) => voice(r, { at: any(0, 0.05), length: any(0.28, 0.45), loud: any(0.08, 0.16), pitch: pitch() * 1.35, bend: [1, 1.12, 0.9], vowel: EH, breath: 0.05, attack: 0.03 })],
  grunt: [0.5, 1, (r) => voice(r, { at: 0.005, length: 0.3, loud: 0.8, pitch: 138, bend: [1.15, 1.05, 0.7], vowel: UH, into: OH, breath: 0.5, attack: 0.02, pan: 0 })],
};

export const hissOf = (c: BaseAudioContext) => {
  const b = c.createBuffer(1, c.sampleRate, c.sampleRate), data = b.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return b;
};

export async function makeVoice(name: Sound) {
  const [seconds, people, make] = MAKE[name], ctx = new OfflineAudioContext(2, Math.ceil(seconds * RATE), RATE), room = { ctx, hiss: hissOf(ctx) };
  for (let i = 0; i < people; i++) {
    make(room, i);
    if (i % 6 === 5) await new Promise((next) => setTimeout(next, 8)); // the picture keeps moving
  }
  const all = await ctx.startRendering(), round = ROUND[name];
  let peak = 0;
  for (const c of [0, 1]) for (const v of all.getChannelData(c)) peak = Math.max(peak, Math.abs(v));
  const size = round ? round * RATE : all.length, sound = new AudioBuffer({ numberOfChannels: 2, length: size, sampleRate: RATE });
  for (const c of [0, 1]) {
    const from = all.getChannelData(c), to = sound.getChannelData(c);
    for (let i = 0; i < all.length; i++) to[i % size] += (from[i] / peak) * 0.8;
  }
  return sound;
}
