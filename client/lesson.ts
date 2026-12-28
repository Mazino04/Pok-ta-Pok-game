import { BASE_Z, HIP_X, HOME, OK_MS, REACH, RING_MS, resolveSwing, type Flight, type GameEvent, type Shot, type State } from '../shared/rules.ts';
import type { View } from './scene.ts';

const FLIGHT_MS = 3000;
const HOLD_MS = 2600; // the ball rolls to the trainer, who picks it up and serves
const NAMES: Record<Shot, string> = { safe: 'Return', low: 'Low shot', ring: 'Ring' };

const STEPS: { shot: Shot; x: number; z: number; hold?: boolean; text: string; praise: string }[] = [
  { shot: 'safe', x: -2, z: 7.6, hold: true, text: 'Drag the stick to the circle, then press Return', praise: 'Well done!' },
  { shot: 'safe', x: 1, z: 8.8, text: 'The ball may bounce, then hit it. Press Return at "Press now!"', praise: 'Good! Hold the stick as you hit to aim' },
  { shot: 'low', x: -0.6, z: 8, text: 'Low shot: fast, but press on time. Try it', praise: 'Fast and low!' },
  { shot: 'ring', x: 0.9, z: 9, text: 'Ring wins the match but is hard: stand in the circle, press as the gold touches', praise: 'Through the ring! That wins a match' },
];

const base: State = { phase: 'rally', score: [0, 0], rally: 0, charge: [0, 0], flight: null, event: { type: 'wait', by: 0 }, winner: null, server: 1, online: [true, true], rematch: [false, false] };
export const IDLE: State = { ...base, phase: 'waiting' };

type Say = (step: string, text: string, shot: Shot | null) => void;

/** A guided practice that runs entirely on the phone, with its own clock so the ball can wait. */
export class Lesson {
  #view: View;
  #say: Say;
  #step = 0;
  #flight: Flight | null = null;
  #behind = 0;
  #timer = 0;

  constructor(view: View, say: Say) {
    this.#view = view;
    this.#say = say;
    view.place([HOME, HOME]);
    this.#serve();
  }

  stop() { clearTimeout(this.#timer); }

  /** The lesson's clock. Call once a frame. */
  tick(): number {
    const now = performance.now() - this.#behind;
    const f = this.#flight;
    if (!f) return now;
    const due = f.start + f.dur;
    if (STEPS[this.#step].hold && now > due) {
      this.#behind += now - due;
      return due;
    }
    if (now > due + OK_MS) this.#retry('It got past you. Press at "Press now!"');
    return now;
  }

  /** How long until the ball arrives, or null when there is nothing to hit. */
  due(now: number): number | null { return this.#flight && this.#flight.start + this.#flight.dur - now; }

  /** False when the press came too soon or too far away, so it may still be used. */
  swing(shot: Shot, at: number): boolean {
    const f = this.#flight;
    if (!f) return true;
    const step = STEPS[this.#step];
    const t = at - this.#behind;
    const err = t - (f.start + f.dur);
    if (shot !== step.shot) return this.#tell(`This time press ${NAMES[step.shot]}`), true;
    if (this.#view.far > REACH) return this.#tell('Too far. Run into the circle first'), false;
    if (err < -OK_MS) return this.#tell('Not yet. Wait for the gold circle'), false;
    const out = resolveSwing(shot, err, 0, this.#view.far);
    this.#view.swing(shot, err);
    const contact = Math.max(t, f.start + f.dur);
    if (shot === 'ring' && out.type === 'return') {
      // Off the rim the ball comes back, which is the next try.
      const why = Math.abs(err) <= RING_MS ? 'stand closer' : err < 0 ? 'a little later' : 'a little sooner';
      this.#flight = null;
      this.#later(contact - t, () => {
        this.#flight = { from: 0, by: 0, to: 0, shot: 'clang', x0: f.x1, z0: f.z1, x1: step.x, z1: step.z, side: f.x1 > 0 ? 1 : -1, start: contact, dur: out.dur };
        this.#show(this.#flight, { type: 'hit', by: 0, grade: out.grade });
        this.#tell(`Off the rim, and back to you. Try ${why}`);
      });
      return true;
    }
    if (out.type === 'miss' || out.type === 'fault') {
      this.#retry(err < 0 ? 'Too early. Wait for the gold circle' : 'Too late. Press when the circle touches');
      return true;
    }
    this.#flight = null;
    const back: Flight = { from: 0, by: 0, to: 1, shot, x0: f.x1, z0: f.z1, x1: 0, z1: BASE_Z, side: f.x1 > 0 ? 1 : -1, start: contact, dur: shot === 'ring' ? 1500 : out.dur };
    this.#later(contact - t, () => {
      this.#show(back, { type: shot === 'ring' ? 'ring' : 'hit', by: 0, grade: out.grade }, shot === 'ring');
      this.#tell(step.praise, false);
      this.#later(shot === 'ring' ? 4200 : 2600, () => {
        this.#step++;
        if (this.#step < STEPS.length) this.#serve();
        else this.#say('', 'You are ready. First to 7 wins', null);
      });
    });
    return true;
  }

  #tell(text: string, ask = true) {
    this.#say(`${this.#step + 1}/${STEPS.length}`, text, ask ? STEPS[this.#step].shot : null);
  }

  #serve(text = STEPS[this.#step].text) {
    const now = performance.now() - this.#behind;
    this.#flight = { from: 1, by: 1, to: 0, shot: 'safe', x0: HIP_X, z0: BASE_Z, x1: STEPS[this.#step].x, z1: STEPS[this.#step].z, side: 1, start: now + HOLD_MS, dur: FLIGHT_MS };
    this.#show(this.#flight, { type: 'serve', by: 1 });
    this.#tell(text);
  }

  #retry(text: string) {
    this.#flight = null;
    this.#show(null, { type: 'miss', by: 0 });
    this.#tell(text);
    this.#later(1800, () => this.#serve(text));
  }

  #show(flight: Flight | null, event: GameEvent, won = false) {
    this.#view.apply({ ...base, flight, event, phase: won ? 'over' : 'rally', winner: won ? 0 : null });
  }

  #later(ms: number, then: () => void) {
    clearTimeout(this.#timer);
    this.#timer = window.setTimeout(then, ms);
  }
}
