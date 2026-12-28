// All sound is synthesised, so there is nothing to download.
let ctx: AudioContext | undefined;
let master: GainNode;
let on = true;
let nextBeat = 0;
let beat = 0;

/** Browsers only allow sound after a tap, so call this from an input handler. */
export function unlockAudio() {
  if (!ctx) {
    ctx = new AudioContext();
    master = ctx.createGain();
    master.gain.value = on ? 0.7 : 0;
    master.connect(ctx.destination);
  }
  if (ctx.state !== 'running') void ctx.resume();
}

export function setSound(value: boolean) {
  on = value;
  if (ctx) master.gain.value = on ? 0.7 : 0;
}

function tone(type: OscillatorType, from: number, to: number, length: number, volume: number, at = ctx!.currentTime) {
  const osc = ctx!.createOscillator();
  const gain = ctx!.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(from, at);
  osc.frequency.exponentialRampToValueAtTime(to, at + length * 0.6);
  gain.gain.setValueAtTime(volume, at);
  gain.gain.exponentialRampToValueAtTime(0.001, at + length);
  osc.connect(gain).connect(master);
  osc.start(at);
  osc.stop(at + length);
}

const ready = () => ctx?.state === 'running';

export function hitSound(strength: number) {
  if (!ready()) return;
  tone('sine', 190, 60, 0.22, 0.5 + strength * 0.5);
  tone('triangle', 420, 120, 0.07, 0.4 * strength);
}
export function stoneSound() {
  if (ready()) for (const f of [640, 1130, 1710]) tone('triangle', f, f * 0.96, 0.4, 0.2);
}
export function pointSound(mine: boolean) {
  if (ready()) (mine ? [262, 330, 392] : [262, 208]).forEach((f, i) => tone('triangle', f, f, 0.35, 0.25, ctx!.currentTime + i * 0.12));
}

/** Call every frame. Queues drum beats slightly ahead; `heat` from 0 to 1 speeds them up. */
export function drums(playing: boolean, heat: number) {
  if (!ready()) return;
  const now = ctx!.currentTime;
  if (!playing || nextBeat < now) nextBeat = now + 0.05;
  if (!playing) return;
  while (nextBeat < now + 0.15) {
    const hit = 'D.d.D.dd'[beat++ % 8];
    if (hit === 'D') tone('sine', 105, 48, 0.4, 0.35, nextBeat);
    if (hit === 'd') tone('sine', 210, 120, 0.16, 0.14, nextBeat);
    nextBeat += 0.25 - heat * 0.08;
  }
}
