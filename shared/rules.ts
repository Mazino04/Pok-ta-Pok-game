// Rules shared by the server (which decides) and the phone (which only predicts).
/** A side of the court. In 2v2 it is a team. */
export type Player = 0 | 1;
/** A person's place in the match: 0 and 2 play for side 0, 1 and 3 for side 1. */
export type Seat = number;
export const sideOf = (seat: Seat) => (seat % 2) as Player;
/** Two players, or two teams of two. */
export type Size = 2 | 4;
export type Shot = 'safe' | 'low' | 'ring';
export type Grade = 'perfect' | 'good' | 'ok';
export type Time = 'day' | 'evening' | 'night';
/** The places to play, with the names of their temples. */
export const PLACES = {
  castillo: { site: 'Xunantunich', temple: 'El Castillo' },
  caracol: { site: 'Caracol', temple: 'Caana' },
  altunha: { site: 'Altun Ha', temple: 'Masonry Altars' },
};
export type Place = keyof typeof PLACES;

/** What players can choose to wear. A look holds the position in each list. */
export const WARDROBE = {
  head: ['White stag', 'Quetzal feathers', 'Jaguar', 'Headband only'],
  cloth: ['Blue and gold', 'Jade and cream', 'Red and cream', 'Black and red', 'Turquoise and white', 'Purple and gold', 'Smart orange and blue'],
  paint: ['Spirals', 'Jaguar spots', 'No paint'],
  skin: ['Light brown', 'Brown', 'Dark brown', 'Deep brown'],
};
export type Look = Record<keyof typeof WARDROBE, number>;

/** Turns anything a phone sends or has saved into a look that exists. */
export function cleanLook(from: unknown): Look {
  const look = { head: 0, cloth: 6, paint: 0, skin: 1 };
  for (const part of Object.keys(look) as (keyof Look)[]) {
    const n = (from as Partial<Record<string, unknown>> | null | undefined)?.[part];
    if (typeof n === 'number' && Number.isInteger(n) && n >= 0 && n < WARDROBE[part].length) look[part] = n;
  }
  return look;
}
export const TRAINER: Look = { head: 2, cloth: 2, paint: 1, skin: 2 };
/** What the trainer in each seat wears. */
export const trainerLook = (seat: Seat): Look => [{ head: 3, cloth: 3, paint: 2, skin: 3 }, TRAINER, { head: 1, cloth: 1, paint: 0, skin: 1 }, { head: 0, cloth: 4, paint: 2, skin: 0 }][seat];

export const WIN_SCORE = 7;
/** Returns a player must make before the ring shot is ready. Trying it uses them up. */
export const RING_CHARGE = 3;

// Timing windows: how far from the ideal moment a tap may be, in ms.
// Wide enough for a thumb on glass.
/** The ring wins the whole match, so it needs a press this close to the moment, standing by the ball. */
export const RING_MS = 70;
export const PERFECT_MS = 110;
export const GOOD_MS = 240;
/** Earlier taps than this are ignored, so the player can press again. */
export const OK_MS = 300;
/** How late a tap message may reach the server and still count. */
export const MAX_LAG_MS = 400;

export interface Flight {
  from: Player;
  /** Who hit it, and who is nearest to where it lands. In 2v2 a partner may take it instead. */
  by: Seat;
  to: Seat;
  /** 'clang' is a ring attempt that hit the rim and bounced back to the player who tried it. */
  shot: Shot | 'clang';
  /** Where it leaves and arrives: across the court, and how far from the centre line. */
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  /** Which wall's ring a ring attempt goes for. */
  side: 1 | -1;
  /** Server time in ms. */
  start: number;
  dur: number;
}

export interface GameEvent {
  type: 'wait' | 'start' | 'serve' | 'hit' | 'miss' | 'fault' | 'ring' | 'forfeit';
  by: Player;
  grade?: Grade;
}

export interface State {
  phase: 'waiting' | 'point' | 'rally' | 'over';
  score: [number, number];
  rally: number;
  /** Returns each side has saved towards the ring shot. */
  charge: [number, number];
  flight: Flight | null;
  event: GameEvent;
  winner: Player | null;
  /** Who serves this point. */
  server: Seat;
  /** One for each seat. */
  online: boolean[];
  rematch: boolean[];
}

export const other = (p: Player): Player => (p === 0 ? 1 : 0);
/** Who must hit the ball next. */
export const receiver = (f: Flight): Player => (f.shot === 'clang' ? f.from : other(f.from));

export type Outcome =
  | { type: 'miss' }
  | { type: 'fault'; grade: Grade }
  | { type: 'ring'; dur: number; grade: Grade }
  | { type: 'return'; shot: 'safe' | 'low' | 'clang'; dur: number; grade: Grade };

/** What a swing does. `err` is ms from the ideal moment, negative when early; `far` is metres from the ball. */
export function resolveSwing(shot: Shot, err: number, rally: number, far = 0): Outcome {
  if (!(Math.abs(err) <= OK_MS)) return { type: 'miss' };
  // Stretching for the ball costs precision.
  const off = Math.min(OK_MS, Math.abs(err) + Math.max(0, far - CLOSE) * 150);
  const grade: Grade = off <= PERFECT_MS ? 'perfect' : off <= GOOD_MS ? 'good' : 'ok';
  // A rally gets quicker with every hit, up to a quarter after ten. The next point starts calmly again.
  const pace = Math.max(0.75, 1 - rally * 0.025);
  if (shot === 'safe') return { type: 'return', shot, dur: { perfect: 2600, good: 2750, ok: 2900 }[grade] * pace, grade };
  // The game says "Press now!" for GOOD_MS each way, so Return and Low shot never fail in that time, however far the stretch.
  const inTime = Math.abs(err) <= GOOD_MS;
  // The ring is the hard shot. Off target it hits the rim and comes back as a rebound.
  if (shot === 'ring') return off <= RING_MS ? { type: 'ring', dur: 1500, grade } : { type: 'return', shot: 'clang', dur: 3300, grade };
  // The low shot falls short when badly timed.
  if (!inTime) return { type: 'fault', grade };
  return { type: 'return', shot, dur: { perfect: 2150, good: 2300, ok: 2450 }[grade] * pace, grade };
}

// Court geometry in metres. Player 0 stands at +z, player 1 at -z.
export const BASE_Z = 8.5;
export const HIP_Y = 0.95;
export const RING_X = 3.75;
export const RING_Y = 3.1;
export const REACH_X = 2.3;

/** Where a player stands: x across the court, z metres from the centre line. */
export interface Spot { x: number; z: number }
export const HOME: Spot = { x: 0, z: BASE_Z };
/** Where a player waits for the ball. Partners share the width of the court. */
export const homeOf = (seat: Seat, size: Size): Spot => (size === 2 ? HOME : { x: (seat < 2) === (seat % 2 === 0) ? -1.6 : 1.6, z: BASE_Z });
export const RUN_SPEED = 5.2;
/** Within CLOSE of the ball a hit is clean; beyond REACH the player cannot hit it. */
export const CLOSE = 0.6;
export const REACH = 1.7;
export const apart = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.z - b.z);
export const landing = (f: Flight): Spot => ({ x: f.x1, z: f.z1 });
/** From the middle of a player to a ball at the hip. */
export const HIP_X = 0.34;
/** Where player p stands to meet the ball with the padded hip. */
export const hipSpot = (p: Player, f: Flight): Spot => ({ x: f.x1 + (p === 0 ? HIP_X : -HIP_X), z: f.z1 });
const within = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
export const onCourt = ({ x, z }: Spot): Spot => ({ x: within(x, -3.2, 3.2), z: within(z, 5.6, 10.4) });

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const G = 9.8;
/** The ball's size, and so the height of its middle when it touches the ground. */
export const RADIUS = 0.17;
const BOUNCE = 0.75; // heavy solid rubber keeps this much of its speed
/** The part of a ring shot's flight that is over when the ball passes the ring. */
export const RING_AT = 0.62;
/** The part of a missed ring shot's flight that is over when the ball strikes the rim. */
export const CLANG_AT = 0.3;
/** When the players can see where a ball is going: a missed ring shot only shows it at the rim. */
export const seenAt = (f: Flight) => f.start + (f.shot === 'clang' ? CLANG_AT * f.dur : 0);

/**
 * A thrown ball that bounces once and comes down to the hip, under real gravity. `T` is its flight in seconds: more time, higher ball.
 * Returns the height, and how much of the way across the court is done.
 */
function hop(y0: number, T: number, u: number): [y: number, along: number] {
  const up = (land: number) => Math.sqrt(Math.max(0, land * land - 2 * G * (y0 - RADIUS)));
  const off = (land: number) => Math.sqrt(Math.max(0, (land * BOUNCE) ** 2 - 2 * G * (HIP_Y - RADIUS)));
  const first = (land: number) => (up(land) + land) / G, second = (land: number) => (land * BOUNCE + off(land)) / G;
  // Find the landing speed that takes exactly T.
  let lo = Math.sqrt(2 * G * Math.max(y0 - RADIUS, (HIP_Y - RADIUS) / BOUNCE ** 2)), hi = 40;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (first(mid) + second(mid) < T) lo = mid; else hi = mid;
  }
  const t1 = first(lo), t2 = second(lo), t = u * (t1 + t2), slow = 0.8; // the ground takes some speed
  if (t < t1) return [y0 + up(lo) * t - (G / 2) * t * t, t / (t1 + slow * t2)];
  const v = t - t1;
  return [RADIUS + lo * BOUNCE * v - (G / 2) * v * v, (t1 + slow * v) / (t1 + slow * t2)];
}

/** Ball position at progress u (0 = leaving one player, 1 = reaching the other). */
export function ballAt(f: Flight, u: number): [x: number, y: number, z: number] {
  const dir = f.from === 0 ? 1 : -1;
  const ringX = f.side * RING_X, T = f.dur / 1000;
  switch (f.shot) {
    case 'safe':
    case 'low': {
      const [y, along] = hop(HIP_Y, T, u);
      return [lerp(f.x0, f.x1, along), y, dir * lerp(f.z0, -f.z1, along)];
    }
    case 'ring': {
      const v = u / RING_AT; // 1 at the ring
      const lift = 1.06; // gravity over a flight of 1.5 seconds
      return [lerp(f.x0, ringX, Math.sin((Math.min(1, v) * Math.PI) / 2)), lerp(HIP_Y, RING_Y, v) + lift * 4 * v * (1 - v), dir * f.z0 * (1 - v)];
    }
    case 'clang': {
      // The middle of the ball as it strikes the near face of the stone, above and inside the hole.
      const hit = CLANG_AT, rimX = ringX - f.side * 0.42, rimY = RING_Y + 0.42, rimZ = 0.34;
      if (u < hit) {
        const v = u / hit;
        return [lerp(f.x0, rimX, Math.sin((v * Math.PI) / 2)), lerp(HIP_Y, rimY, v) + (G / 2) * (T * hit) ** 2 * v * (1 - v), dir * lerp(f.z0, rimZ, v)];
      }
      const [y, along] = hop(rimY, T * (1 - hit), (u - hit) / (1 - hit));
      return [lerp(rimX, f.x1, along), y, dir * lerp(rimZ, f.z1, along)];
    }
  }
}
