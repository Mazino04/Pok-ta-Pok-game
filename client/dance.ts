// The winners' dance, after the Deer Dance of the Maya in Belize: low stamping steps with a shaken rattle, hands raised as antlers, a slow turn, and thanks to the sky.
// Everything follows the beat of the music, so partners dance together.

type Arm = [out: number, fore: number, elbow: number, inward: number];
export interface Pose {
  drop: number; bend: number; nod: number; shout: number; l: Arm; r: Arm;
  /** Which foot is off the ground, and how far through its step it is, 0 to 1. It lands exactly on the beat. */
  foot: 1 | -1; step: number;
  /** Weight over the standing foot, tilt of the hips, and how far the dancer has turned, in radians. */
  shift: number; roll: number; turn: number;
}

/** Beats in the whole dance; each of its four parts takes eight. */
export const DANCE = 32;

/** The beat a dance begins on. The count jumps back when the music starts late: then the dance begins again, or the dancer would stand waiting for the old beat. */
export const danceStart = (from: number | null, beat: number) => (from === null || from - beat > 2 ? Math.ceil(beat / 2) * 2 : from);

/** The dancer at a beat, counted from the start of the dance. */
export function danceAt(beat: number): Pose {
  const on = beat - Math.floor(beat), foot = Math.floor(beat) % 2 ? 1 : -1, part = Math.floor((beat % DANCE) / 8), swing = Math.sin(beat * Math.PI), dip = 0.5 + 0.5 * Math.cos(beat * Math.PI * 2);
  const rattle = 0.28 * Math.sin(beat * Math.PI * 4), circle = Math.min(1, Math.max(0, ((beat % DANCE) - 16) / 8));
  const all = { foot, step: Math.max(0, (on - 0.2) / 0.8), shift: -foot * 0.06 * Math.sin(on * Math.PI), roll: 0.09 * swing, turn: (Math.floor(beat / DANCE) + circle) * Math.PI * 2 } as const;
  switch (part) {
    case 0: return { ...all, drop: 0.13 + dip * 0.06, bend: 0.46 + dip * 0.08, nod: -0.12, shout: 0, l: [0.3, -0.7 - swing * 0.4, -1.1, 0.2], r: [0.35, -0.9 + swing * 0.3, -1.25 + rattle, 0.15] };
    case 1: return { ...all, roll: all.roll * 1.6, drop: 0.09 + dip * 0.05, bend: 0.2, nod: 0.1 + dip * 0.12, shout: 0, l: [1.45, -0.35, -1.95, -0.55], r: [1.45, -0.35, -1.95, -0.55] };
    case 2: return { ...all, drop: 0.08 + dip * 0.05, bend: 0.1, nod: 0, shout: 0.2, l: [1.2, -0.25, -0.6, 0], r: [1.05, -0.5, -1.15 + rattle, 0] };
    default: return { ...all, drop: 0.07 + dip * 0.07, bend: -0.04, nod: -0.26, shout: 0.25 + dip * 0.45, l: [0.6, -2.2 - dip * 0.25, -0.6, 0], r: [0.6, -2.2 - dip * 0.25, -0.6 + rattle, 0] };
  }
}
