import {
  BASE_Z, HIP_X, HOME, MAX_LAG_MS, OK_MS, REACH, REACH_X, RING_CHARGE, RUN_SPEED, WIN_SCORE, apart, landing, onCourt, other, receiver, resolveSwing,
  type Flight, type GameEvent, type Player, type Shot, type Spot, type State,
} from '../shared/rules.ts';

const BETWEEN_POINTS_MS = 2600;
const SERVE_HOLD_MS = 1500; // pick the ball up, toss it, strike it
const SERVE_FLIGHT_MS = 2900;

/** One 1v1 match. Has no network or timers of its own, so tests can drive it with a fake clock. */
export class Match {
  state: State = {
    phase: 'waiting', score: [0, 0], rally: 0, charge: [0, 0], flight: null, event: { type: 'wait', by: 0 },
    winner: null, online: [false, false], rematch: [false, false],
  };
  pos: [Spot, Spot] = [HOME, HOME];
  #movedAt: [number, number] = [0, 0];
  #server: Player = 0;
  #resumeAt = 0;

  start(now: number) {
    this.#server = Math.random() < 0.5 ? 0 : 1;
    Object.assign(this.state, {
      phase: 'point', score: [0, 0], rally: 0, charge: [0, 0], flight: null, event: { type: 'start', by: this.#server },
      winner: null, rematch: [false, false],
    } satisfies Partial<State>);
    this.#resumeAt = now + BETWEEN_POINTS_MS;
  }

  /** Advances time. Returns true when the state changed. */
  tick(now: number): boolean {
    const s = this.state;
    if (s.phase === 'point' && now >= this.#resumeAt && s.online[0] && s.online[1]) {
      s.phase = 'rally';
      s.rally = 0;
      s.event = { type: 'serve', by: this.#server };
      const { x, z } = this.pos[this.#server];
      s.flight = this.#flight(this.#server, 'safe', { x: x + (this.#server === 0 ? -HIP_X : HIP_X), z }, now + SERVE_HOLD_MS, SERVE_FLIGHT_MS);
      return true;
    }
    if (s.phase === 'rally' && s.flight && now > s.flight.start + s.flight.dur + OK_MS + MAX_LAG_MS) {
      this.#lose(receiver(s.flight), { type: 'miss', by: receiver(s.flight) }, now);
      return true;
    }
    return false;
  }

  /** Players report where they stand; nobody gets there faster than they can run. */
  move(p: Player, to: Spot, now: number) {
    const from = this.pos[p], want = onCourt(to), distance = apart(from, want);
    const most = RUN_SPEED * 1.25 * ((now - this.#movedAt[p]) / 1000) + 0.15;
    const part = distance > most ? most / distance : 1;
    this.pos[p] = { x: from.x + (want.x - from.x) * part, z: from.z + (want.z - from.z) * part };
    this.#movedAt[p] = now;
  }

  /** `t` is when the player says they tapped, `aim` where the stick points (-1 to 1). Returns true when the state changed. */
  swing(p: Player, t: number, shot: Shot, now: number, aim?: Spot): boolean {
    const s = this.state;
    const f = s.flight;
    if (s.phase !== 'rally' || !f || receiver(f) !== p) return false;
    if (shot === 'ring' && s.charge[p] < RING_CHARGE) return false;
    // A tap from the future, or one held back too long, is not believable.
    if (!(t <= now + 100 && t >= now - MAX_LAG_MS)) return false;
    const err = t - (f.start + f.dur);
    if (err < -OK_MS) return false;
    const ball = landing(f), far = apart(this.pos[p], ball);
    if (far > REACH + 0.3) return false; // the phone checks REACH itself; the extra allows for lag

    const out = resolveSwing(shot, err, s.rally, far);
    // An early tap still meets the ball when it arrives, not in mid-air.
    const contact = Math.max(t, f.start + f.dur);
    if (out.type === 'miss') this.#lose(p, { type: 'miss', by: p }, now);
    else if (out.type === 'fault') this.#lose(p, { type: 'fault', by: p, grade: out.grade }, now);
    else {
      s.rally++;
      s.charge[p] = shot === 'ring' ? 0 : Math.min(RING_CHARGE, s.charge[p] + 1);
      if (out.type === 'ring') {
        s.flight = this.#flight(p, 'ring', ball, contact, out.dur);
        this.#finish(p, { type: 'ring', by: p, grade: out.grade });
      } else {
        s.flight = this.#flight(p, out.shot, ball, contact, out.dur, out.shot === 'clang' ? undefined : aim);
        s.event = { type: 'hit', by: p, grade: out.grade };
      }
    }
    return true;
  }

  forfeit(p: Player) {
    if (this.state.phase === 'point' || this.state.phase === 'rally') {
      this.state.flight = null;
      this.#finish(other(p), { type: 'forfeit', by: p });
    }
  }

  #flight(from: Player, shot: Flight['shot'], { x, z }: Spot, start: number, dur: number, aim?: Spot): Flight {
    const spread = () => Math.random() * 2 - 1, one = (v: number) => Math.max(-1, Math.min(1, v));
    const side = x >= 0 ? 1 : -1, rest = { from, shot, x0: x, z0: z, side, start, dur } as const;
    // The rim takes most of the speed, so a rebound drops shorter, on the side it came from.
    if (shot === 'clang') return { ...rest, x1: side * (0.8 + spread() * 0.8), z1: 7.2 + spread() * 0.8 };
    return {
      ...rest,
      x1: (aim ? one(aim.x * 0.85 + spread() * 0.15) : spread()) * REACH_X,
      z1: BASE_Z - 0.1 + (aim ? one(aim.z * 0.85 + spread() * 0.15) : spread()) * 1.1,
    };
  }

  #lose(p: Player, event: GameEvent, now: number) {
    const s = this.state;
    const scorer = other(p);
    s.score[scorer]++;
    s.flight = null;
    this.#server = scorer;
    if (s.score[scorer] >= WIN_SCORE) return this.#finish(scorer, event);
    s.phase = 'point';
    s.event = event;
    this.#resumeAt = now + BETWEEN_POINTS_MS;
  }

  #finish(winner: Player, event: GameEvent) {
    Object.assign(this.state, { phase: 'over', winner, event } satisfies Partial<State>);
  }
}
