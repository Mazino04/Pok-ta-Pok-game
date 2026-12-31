// The funny scenes between points, played by a walking phone, a chicken, a tapir (Belize's "mountain cow") and a coconut.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { funnySound, type Funny } from './audio.ts';
import { BLUE, ORANGE, drawLogo, picture, shaded } from './brand.ts';
import { fuse } from './fuse.ts';
import type { Gag } from './jokes.ts';

const { clamp, lerp, smoothstep } = THREE.MathUtils;
const paint = (color: string, roughness = 0.6) => new THREE.MeshStandardMaterial({ color, roughness });
const orange = paint(ORANGE, 0.22), blue = paint(BLUE, 0.35), white = paint('#f4f1e8', 0.5), dark = paint('#2a211d', 0.75), black = paint('#0b0e14', 0.15), red = paint('#d3332b', 0.45), yellow = paint('#f3a81f', 0.45), grey = paint('#a3a9b0', 0.9), feather = paint('#f3efe4', 0.85);

function part(parent: THREE.Object3D, g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) {
  if (!g.index) g.setIndex([...Array(g.attributes.position.count).keys()]); // fuse() joins only shapes that all have one
  const mesh = new THREE.Mesh(g, m);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  parent.add(mesh);
  return mesh;
}
const ball = (x: number, y = x, z = x) => new THREE.SphereGeometry(1, 28, 20).scale(x, y, z);
const joint = (parent: THREE.Object3D, x: number, y: number, z: number) => {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  parent.add(g);
  return g;
};

type Face = 'happy' | 'scared' | 'hurt' | 'cool';
const FACES = Object.fromEntries((['happy', 'scared', 'hurt', 'cool'] as const).map((name) => [name, picture(512, 896, (c) => {
  const oval = (x: number, y: number, rx: number, ry: number, fill: string) => { c.fillStyle = fill; c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, 7); c.fill(); };
  const line = (width: number, draw: () => void, colour = '#fff') => { c.strokeStyle = colour; c.lineWidth = width; c.beginPath(); draw(); c.stroke(); };
  c.lineCap = c.lineJoin = 'round';
  c.fillStyle = shaded(c, 896, '#1767c4', '#0a3f87', '#04234f');
  c.fillRect(0, 0, 512, 896);
  // The top line of any phone: its signal and battery tell how it feels.
  const good = name === 'happy' || name === 'cool';
  for (let i = 0; i < 4; i++) { c.fillStyle = good || !i ? '#fff' : 'rgb(255 255 255 / .28)'; c.beginPath(); c.roundRect(52 + i * 20, 82 - i * 9, 13, 14 + i * 9, 4); c.fill(); }
  line(5, () => c.roundRect(378, 52, 76, 40, 10));
  c.fillStyle = good ? '#5fe08a' : '#ff5148';
  c.beginPath(); c.roundRect(386, 60, good ? 60 : 14, 24, 5); c.fill();
  c.fillStyle = '#fff';
  c.beginPath(); c.roundRect(457, 64, 8, 16, 3); c.fill();
  for (const s of [-1, 1]) {
    const x = 256 + s * 104, y = 300, wide = name === 'scared';
    if (name === 'hurt') line(26, () => { c.moveTo(x - 40, y - 40); c.lineTo(x + 40, y + 40); c.moveTo(x + 40, y - 40); c.lineTo(x - 40, y + 40); });
    else {
      oval(x, y, wide ? 74 : 62, wide ? 86 : 78, '#fff');
      oval(x + (wide ? 0 : 8), y + 10, wide ? 20 : 38, wide ? 22 : 46, '#0a1a33');
      oval(x + (wide ? 6 : 22), y - (wide ? 0 : 12), wide ? 6 : 13, wide ? 6 : 15, '#fff'); // a glint
    }
    if (name !== 'cool') line(17, () => { const up = wide ? 128 : 116; c.moveTo(x - 44, y - up + (wide && s < 0 ? 18 : name === 'hurt' && s > 0 ? -14 : 0)); c.quadraticCurveTo(x, y - up - 26, x + 44, y - up + (wide && s > 0 ? 18 : name === 'hurt' && s < 0 ? -14 : 0)); }, ORANGE);
    if (good) oval(256 + s * 176, 440, 42, 25, 'rgb(255 140 60 / .55)');
  }
  if (name === 'cool') {
    c.fillStyle = shaded(c, 420, '#ffb04d', ORANGE, '#c95f00');
    c.beginPath(); c.roundRect(52, 222, 190, 146, [30, 30, 62, 62]); c.roundRect(270, 222, 190, 146, [30, 30, 62, 62]); c.rect(230, 244, 54, 24); c.fill();
    c.fillStyle = 'rgb(255 255 255 / .5)';
    for (const x of [92, 310]) { c.beginPath(); c.moveTo(x, 344); c.lineTo(x + 52, 240); c.lineTo(x + 78, 240); c.lineTo(x + 26, 344); c.fill(); }
  }
  if (name === 'scared') { oval(256, 540, 62, 82, '#fff'); oval(256, 544, 48, 67, '#7c1524'); oval(256, 588, 33, 24, '#f0707a'); }
  else if (name === 'hurt') line(24, () => { c.moveTo(146, 540); for (let i = 1; i < 6; i++) c.lineTo(146 + i * 44, 540 + (i % 2 ? -34 : 0)); });
  else {
    const mouth = () => { c.beginPath(); c.moveTo(142, 462); c.quadraticCurveTo(256, 500, 370, 462); c.quadraticCurveTo(356, 604, 256, 606); c.quadraticCurveTo(156, 604, 142, 462); c.closePath(); };
    c.fillStyle = '#7c1524'; mouth(); c.fill();
    c.save(); mouth(); c.clip();
    oval(256, 604, 78, 48, '#f0707a');
    c.fillStyle = '#fff'; c.beginPath(); c.moveTo(130, 440); c.lineTo(382, 440); c.lineTo(362, 502); c.quadraticCurveTo(256, 534, 150, 502); c.fill();
    c.restore();
    c.strokeStyle = '#fff'; c.lineWidth = 12; mouth(); c.stroke();
  }
  drawLogo(c, 256, 756, 340, '#fff');
  // Light sliding over the glass.
  const g = c.createLinearGradient(0, 0, 512, 620);
  for (const [at, a] of [[0, 0.2], [0.34, 0.07], [0.345, 0], [0.5, 0], [0.505, 0.07], [0.58, 0.03], [0.585, 0]]) g.addColorStop(at, `rgb(255 255 255 / ${a})`);
  c.fillStyle = g;
  c.fillRect(0, 0, 512, 896);
})])) as unknown as Record<Face, THREE.Texture>;

/** A flat shape with round corners, with its picture stretched over it. */
function card(w: number, h: number, r: number) {
  const s = new THREE.Shape().moveTo(-w / 2 + r, -h / 2).lineTo(w / 2 - r, -h / 2).quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r).lineTo(w / 2, h / 2 - r).quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2).lineTo(-w / 2 + r, h / 2).quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r).lineTo(-w / 2, -h / 2 + r).quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2);
  const g = new THREE.ShapeGeometry(s, 8), { position: p, uv } = g.attributes;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / w + 0.5, p.getY(i) / h + 0.5);
  return g;
}

/** The mascot. Looks towards +z. */
class Phone {
  readonly group = new THREE.Group();
  #body = joint(this.group, 0, 0, 0);
  #legs = [-1, 1].map((s) => joint(this.#body, s * 0.17, 0.46, 0));
  #arms = [-1, 1].map((s) => joint(this.#body, s * 0.38, 1.2, 0));
  #screen: THREE.MeshBasicMaterial;
  constructor() {
    const body = this.#body;
    part(body, new RoundedBoxGeometry(0.82, 1.38, 0.18, 6, 0.085), orange, 0, 1.1, 0);
    part(body, card(0.735, 1.29, 0.085), black, 0, 1.1, 0.0915).castShadow = false;
    this.#screen = new THREE.MeshBasicMaterial({ map: FACES.happy });
    part(body, card(0.685, 1.2, 0.07), this.#screen, 0, 1.1, 0.0935).castShadow = false;
    // Speaker, side buttons, and the cameras and name on its back.
    part(body, new RoundedBoxGeometry(0.17, 0.02, 0.008, 2, 0.004), dark, 0, 1.722, 0.0925);
    for (const [y, h] of [[1.42, 0.16], [1.22, 0.1]]) part(body, new RoundedBoxGeometry(0.03, h, 0.06, 3, 0.012), blue, 0.412, y, 0);
    part(body, new RoundedBoxGeometry(0.27, 0.27, 0.05, 4, 0.024), blue, 0.2, 1.58, -0.095);
    for (const [x, y] of [[0.14, 1.64], [0.26, 1.64], [0.14, 1.52]]) {
      part(body, new THREE.TorusGeometry(0.043, 0.009, 10, 28), white, x, y, -0.121);
      part(body, ball(0.038, 0.038, 0.014), black, x, y, -0.12);
    }
    part(body, ball(0.02, 0.02, 0.01), yellow, 0.26, 1.52, -0.12);
    part(body, new THREE.PlaneGeometry(0.66, 0.29), new THREE.MeshStandardMaterial({ map: picture(1024, 448, (c) => drawLogo(c, 512, 224, 1000, '#fff')), transparent: true, color: '#d5d8de', roughness: 0.8 }), 0, 1.02, -0.0925).rotation.y = Math.PI;
    // A springy antenna.
    const coil = new THREE.CatmullRomCurve3(Array.from({ length: 40 }, (_, i) => new THREE.Vector3(Math.cos(i * 0.9) * 0.024, i * 0.0058, Math.sin(i * 0.9) * 0.024)));
    part(body, new THREE.TubeGeometry(coil, 110, 0.0085, 6), grey, 0.24, 1.78, 0);
    part(body, ball(0.062), blue, 0.24, 2.05, 0);
    const bent = (points: number[][], r: number) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map(([x, y, z]) => new THREE.Vector3(x, y, z))), 18, r, 12);
    for (const leg of this.#legs) {
      part(leg, bent([[0, 0.02, 0], [0, -0.16, 0.025], [0, -0.37, 0]], 0.05), blue);
      part(leg, new THREE.CylinderGeometry(0.068, 0.07, 0.07, 18), white, 0, -0.31, 0); // sock
      // A sneaker: thick sole, round toe, stripe and laces.
      part(leg, new THREE.CapsuleGeometry(0.105, 0.17, 8, 18).rotateX(Math.PI / 2).scale(1, 0.34, 1), white, 0, -0.425, 0.06);
      part(leg, ball(0.098, 0.085, 0.175), orange, 0, -0.37, 0.05);
      part(leg, ball(0.09, 0.055, 0.075), white, 0, -0.392, 0.165);
      for (const z of [0.075, 0.11, 0.145]) part(leg, new THREE.CapsuleGeometry(0.008, 0.075, 4, 8).rotateZ(Math.PI / 2), white, 0, -0.288 - (z - 0.075) * 0.55, z);
    }
    this.#arms.forEach((arm, i) => {
      const s = i ? 1 : -1;
      part(arm, bent([[0, 0, 0], [s * 0.035, -0.24, 0], [0, -0.48, 0.015]], 0.043), blue);
      part(arm, new THREE.TorusGeometry(0.055, 0.02, 10, 22).rotateX(Math.PI / 2), white, 0, -0.47, 0.012);
      part(arm, ball(0.085, 0.09, 0.055), white, 0, -0.555, 0.015); // a glove with three fingers and a thumb
      for (const x of [-0.05, 0, 0.05]) part(arm, new THREE.CapsuleGeometry(0.026, 0.055, 6, 12).rotateZ(x * 5), white, x * 1.15, -0.645 + Math.abs(x) * 0.3, 0.015);
      part(arm, new THREE.CapsuleGeometry(0.026, 0.045, 6, 12).rotateZ(-s * 0.95), white, -s * 0.095, -0.555, 0.03);
    });
    for (const o of [body, ...this.#legs, ...this.#arms]) fuse(o);
  }
  /** `arms` go out from the hanging side (0) to straight up (3); `step` is where the legs are in their stride and `wide` how far they reach. */
  pose({ face = 'happy', arms = [0.4, 0.4], step = 0, wide = 0, fall = 0, roll = 0, up = 0, squash = 0 }: { face?: Face; arms?: [number, number]; step?: number; wide?: number; fall?: number; roll?: number; up?: number; squash?: number }) {
    this.#screen.map = FACES[face];
    this.#body.position.y = up;
    this.#body.rotation.set(fall, 0, roll);
    this.#body.scale.set(1 + squash / 2, 1 - squash, 1 + squash / 2);
    this.#legs.forEach((leg, i) => { leg.rotation.x = Math.sin(step + i * Math.PI) * wide; });
    this.#arms.forEach((arm, i) => { arm.rotation.set(Math.sin(step + (i + 1) * Math.PI) * wide * 0.7, 0, (i ? 1 : -1) * arms[i]); });
  }
}

function chicken() {
  const group = new THREE.Group(), legs = [-1, 1].map((s) => joint(group, s * 0.09, 0.27, 0)), wings = [-1, 1].map((s) => joint(group, s * 0.19, 0.54, 0.02));
  const quill = (long: number) => ball(0.045, long / 2, 0.014).translate(0, long / 2, 0);
  part(group, ball(0.205, 0.2, 0.28), feather, 0, 0.45, 0);
  part(group, ball(0.16, 0.17, 0.17), feather, 0, 0.5, 0.15); // breast
  part(group, new THREE.CylinderGeometry(0.07, 0.14, 0.3, 20).rotateX(0.35), feather, 0, 0.66, 0.2);
  part(group, ball(0.105, 0.11, 0.11), feather, 0, 0.82, 0.25);
  for (let i = -3; i <= 3; i++) part(group, quill(0.34 - Math.abs(i) * 0.025), i % 2 ? grey : feather, 0, 0.5, -0.2).rotation.set(-0.75, 0, -i * 0.2, 'YXZ');
  for (const [z, h] of [[0.17, 0.045], [0.225, 0.062], [0.285, 0.055], [0.335, 0.035]]) part(group, ball(0.02, h, 0.034), red, 0, 0.92, z);
  for (const s of [-1, 1]) {
    part(group, ball(0.02, 0.045, 0.02), red, s * 0.022, 0.72, 0.345);
    part(group, ball(0.032), white, s * 0.082, 0.85, 0.315);
    part(group, ball(0.016), black, s * 0.095, 0.853, 0.337);
  }
  part(group, new THREE.ConeGeometry(0.038, 0.12, 14).rotateX(Math.PI / 2).scale(1, 0.7, 1), yellow, 0, 0.812, 0.4);
  part(group, new THREE.ConeGeometry(0.028, 0.08, 14).rotateX(Math.PI / 2 + 0.25).scale(1, 0.6, 1), yellow, 0, 0.783, 0.375);
  legs.forEach((leg) => {
    part(leg, new THREE.CylinderGeometry(0.014, 0.017, 0.25, 10), yellow, 0, -0.13, 0);
    part(leg, ball(0.06, 0.06, 0.07), feather, 0, -0.01, 0);
    for (const a of [-0.5, 0, 0.5]) part(leg, new THREE.CapsuleGeometry(0.011, 0.08, 4, 8).rotateX(Math.PI / 2).translate(0, 0, 0.045), yellow, 0, -0.255, 0).rotation.y = a;
  });
  wings.forEach((wing, i) => { for (let k = 0; k < 4; k++) part(wing, ball(0.024, 0.15 - k * 0.018, 0.065), k % 2 ? grey : feather, i ? 0.03 : -0.03, -0.1, 0.07 - k * 0.075).rotation.x = 0.25 + k * 0.16; });
  for (const o of [group, ...legs, ...wings]) fuse(o);
  return { group, run(t: number, y = 0) {
    legs.forEach((leg, i) => { leg.rotation.x = Math.sin(t * 34 + i * Math.PI) * 1.1; });
    wings.forEach((wing, i) => { wing.rotation.z = (i ? 1 : -1) * (0.9 + 0.8 * Math.sin(t * 40)); });
    group.position.y = y + Math.abs(Math.sin(t * 17)) * 0.1;
  } };
}

function tapir() {
  const group = new THREE.Group(), legs = [[-0.2, 0.48], [0.2, 0.48], [-0.2, -0.5], [0.2, -0.5]].map(([x, z]) => joint(group, x, 0.62, z));
  const hide = paint('#4a3a32', 0.8), pale = paint('#8d7d70', 0.85), snout = new THREE.CatmullRomCurve3([[0, 1.12, 1.02], [0, 1.1, 1.2], [0, 1.02, 1.33], [0, 0.9, 1.37]].map(([x, y, z]) => new THREE.Vector3(x, y, z)));
  part(group, ball(0.36, 0.39, 0.55), hide, 0, 0.94, 0.25);
  part(group, ball(0.39, 0.42, 0.6), hide, 0, 0.95, -0.3);
  part(group, ball(0.25, 0.31, 0.42).rotateX(-0.35), hide, 0, 1.08, 0.62); // neck
  part(group, ball(0.215, 0.23, 0.33), hide, 0, 1.17, 0.9);
  part(group, ball(0.17, 0.14, 0.24), pale, 0, 1.05, 1);
  part(group, new THREE.TubeGeometry(snout, 16, 0.082, 16), hide);
  part(group, ball(0.082, 0.05, 0.075), pale, 0, 0.9, 1.37);
  part(group, ball(0.045, 0.06, 0.05), hide, 0, 0.98, -0.9); // a stub of a tail
  for (let i = 0; i < 9; i++) part(group, ball(0.028, 0.06, 0.06), dark, 0, 1.41 - Math.abs(i - 5) * 0.007, 0.9 - i * 0.062); // short mane
  for (const s of [-1, 1]) {
    part(group, ball(0.07, 0.115, 0.035), hide, s * 0.155, 1.43, 0.76).rotation.z = -s * 0.25;
    part(group, ball(0.045, 0.034, 0.037), white, s * 0.182, 1.53, 0.76); // the white tips that every tapir has
    part(group, ball(0.05), white, s * 0.175, 1.26, 1.06);
    part(group, ball(0.027), black, s * 0.193, 1.265, 1.092);
    part(group, ball(0.015, 0.02, 0.01), black, s * 0.035, 0.9, 1.44);
  }
  // A blanket in the sponsor's colours under its rider.
  for (const [r, m, long] of [[1.045, white, 0.5], [1.06, blue, 0.44], [1.075, orange, 0.26]] as const) part(group, new THREE.SphereGeometry(1, 32, 16, 0, Math.PI * 2, 0, 1.25).scale(0.385 * r, 0.42 * r, long), m, 0, 0.95, -0.02);
  legs.forEach((leg) => {
    part(leg, ball(0.15, 0.22, 0.17), hide, 0, -0.02, 0);
    part(leg, new THREE.CylinderGeometry(0.11, 0.08, 0.5, 18), hide, 0, -0.28, 0);
    for (const x of [-0.045, 0, 0.045]) part(leg, ball(0.035, 0.045, 0.055), dark, x, -0.565, 0.05);
  });
  for (const o of [group, ...legs]) fuse(o);
  return { group, run(t: number) {
    legs.forEach((leg, i) => { leg.rotation.x = Math.sin(t * 15 + (i % 3 ? Math.PI : 0)) * 0.75; });
    group.position.y = Math.abs(Math.sin(t * 15)) * 0.16;
    group.rotation.x = Math.sin(t * 15) * 0.07;
  } };
}

/** Who and what a scene needs to know about the match. */
export interface Stage { camera: THREE.Camera; /** Over the head of whoever lost the point. */ victim(): THREE.Vector3; daze(): void; calm: boolean }

/** Where people run past: between the ring walls and the players, who never come this far forward. */
const LANE = 5.05;
/** Seconds each scene takes, and its sounds. The next ball flies about 3.5 seconds after a scene begins, so all are over by then. */
const SCENES: Record<Gag, { long: number; heard: [at: number, sound: Funny][] }> = {
  chase: { long: 3.1, heard: [[0.3, 'cluck'], [1.45, 'squawk'], [2, 'cluck']] },
  coconut: { long: 2.9, heard: [[0, 'whistle'], [0.5, 'bonk']] },
  selfie: { long: 2.3, heard: [[0.1, 'boing'], [1.2, 'click']] },
  rodeo: { long: 3.1, heard: [[0.2, 'boing'], [1, 'boing'], [1.8, 'boing']] },
  trip: { long: 3.3, heard: [[1, 'whistle'], [1.42, 'bonk'], [2.4, 'boing']] },
  moonwalk: { long: 3.3, heard: [[2.1, 'boing']] },
};

export class Gags {
  readonly group = new THREE.Group();
  /** The light of the camera in a selfie, 0 to 1. */
  flash = 0;
  #phone = new Phone();
  #chicken = chicken();
  #tapir = tapir();
  #coconut = new THREE.Group();
  #stars = new THREE.Group();
  #clouds: THREE.Group[] = [];
  #confetti: THREE.InstancedMesh;
  #now: Gag | null = null;
  #at = 0;
  #party = 0;
  #stage: Stage | null = null;

  constructor() {
    const husk = picture(256, 256, (c) => {
      c.fillStyle = '#6b4526';
      c.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 1500; i++) { // fibres
        const x = Math.random() * 256, y = Math.random() * 256;
        c.strokeStyle = ['#8a6038', '#4a2d16', '#a77b4b'][i % 3];
        c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.random() * 6 - 3, y + 8 + Math.random() * 22); c.stroke();
      }
    });
    part(this.#coconut, ball(0.17, 0.19, 0.17), new THREE.MeshStandardMaterial({ map: husk, bumpMap: husk, bumpScale: 4, roughness: 0.95 }));
    for (const a of [0, 2.1, 4.2]) part(this.#coconut, ball(0.022), dark, Math.cos(a) * 0.05, 0.05 + Math.sin(a) * 0.05, 0.155);
    const star = new THREE.Shape(Array.from({ length: 10 }, (_, i) => new THREE.Vector2(Math.sin(i * Math.PI / 5), Math.cos(i * Math.PI / 5)).multiplyScalar(i % 2 ? 0.04 : 0.095))), gold = new THREE.MeshBasicMaterial({ color: '#ffcf33', side: THREE.DoubleSide });
    for (let i = 0; i < 5; i++) part(this.#stars, new THREE.ShapeGeometry(star), gold).castShadow = false;
    const wet = new THREE.MeshBasicMaterial({ color: '#9fd0ff', transparent: true, opacity: 0.75 });
    const storm = paint('#8b95a5', 1);
    for (let k = 0; k < 2; k++) { // one for each loser of a team
      const cloud = new THREE.Group();
      for (const [x, y, z, r] of [[-0.34, -0.02, 0, 0.14], [-0.2, 0.06, 0.02, 0.2], [0.02, 0.13, 0, 0.25], [0.22, 0.05, 0.03, 0.19], [0.36, -0.03, 0, 0.13], [0.1, -0.03, 0.1, 0.17], [-0.1, -0.03, 0.1, 0.17], [0, 0, -0.1, 0.2]]) part(cloud, ball(r, r * 0.82, r), storm, x, y, z).castShadow = false;
      for (const s of [-1, 1]) { // in a bad mood
        part(cloud, ball(0.036, 0.045, 0.02), white, s * 0.085, 0.045, 0.262);
        part(cloud, ball(0.017), black, s * 0.078, 0.035, 0.28);
        part(cloud, new THREE.CapsuleGeometry(0.012, 0.075, 4, 8).rotateZ(Math.PI / 2 + s * 0.45), dark, s * 0.085, 0.1, 0.272);
      }
      part(cloud, new THREE.TorusGeometry(0.045, 0.01, 8, 18, Math.PI), dark, 0, -0.075, 0.266);
      fuse(cloud);
      cloud.add(new THREE.InstancedMesh(new THREE.CylinderGeometry(0.006, 0.006, 0.13, 5), wet, 26));
      this.#clouds.push(cloud);
    }
    this.#confetti = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.07, 0.045), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), 110);
    for (let i = 0; i < 110; i++) this.#confetti.setColorAt(i, new THREE.Color([ORANGE, BLUE, '#ffffff', '#ffcf33'][i % 4]));
    this.#confetti.frustumCulled = false;
    this.group.add(this.#phone.group, this.#chicken.group, this.#tapir.group, this.#coconut, this.#stars, ...this.#clouds, this.#confetti);
  }

  play(gag: Gag, stage: Stage) {
    this.#now = gag;
    this.#at = 0;
    this.#stage = stage;
  }
  stop() { this.#now = null; }

  /** `menuX` is where to wave from while the menu is open, `losers` are the heads to rain on, and `winner` the spot to dance beside, once the match is over. */
  update(dt: number, beat: number, menuX: number | null, winner: THREE.Vector3 | null, losers: THREE.Vector3[]) {
    const phone = this.#phone, p = phone.group, hop = Math.abs(Math.sin(beat * Math.PI / 2));
    for (const o of [this.#chicken.group, this.#tapir.group, this.#coconut, this.#stars]) o.visible = false;
    this.flash = 0;
    p.scale.setScalar(1);
    if (winner || losers.length) this.#now = null;
    if (this.#now) this.#scene(this.#now, dt);
    else { // cheers from behind the far end, waves beside the menu, or joins the winners
      p.visible = !losers.length;
      if (winner) p.position.copy(winner); else p.position.set(menuX ?? 2.9, 0, menuX ? 9.4 : -10.7);
      p.rotation.y = winner ? Math.sin(beat * Math.PI / 4) * 0.5 : menuX ? -0.3 : 0;
      const swing = Math.sin(beat * Math.PI);
      phone.pose({ face: winner ? 'cool' : 'happy', up: hop * (winner ? 0.16 : 0.08), squash: (1 - hop) * 0.07, roll: swing * 0.09, arms: menuX ? [0.3, 2.5 + swing * 0.35] : [2.3 + swing * 0.5, 2.3 - swing * 0.5] });
    }
    this.#party = winner ? this.#party + dt : 0;
    this.#confetti.visible = !!winner;
    if (winner) this.#throwConfetti(winner);
    this.#clouds.forEach((cloud, i) => {
      cloud.visible = !!losers[i];
      if (losers[i]) this.#rain(cloud, losers[i], dt);
    });
  }

  #throwConfetti(at: THREE.Vector3) {
    const o = new THREE.Object3D(), t = this.#party;
    for (let i = 0; i < 110; i++) {
      const a = (i * 0.618) % 1, b = (i * 0.379) % 1, c = (i * 0.823) % 1, fall = (t * (0.5 + b * 0.35) + c) % 1;
      o.position.set(at.x + (a - 0.5) * 6 + Math.sin(t * 2 + i) * 0.15, 3.8 * (1 - fall), at.z + (b - 0.4) * 3.4);
      o.rotation.set(t * (3 + a * 4) + i, t * 2 + i, 0);
      o.updateMatrix();
      this.#confetti.setMatrixAt(i, o.matrix);
    }
    this.#confetti.instanceMatrix.needsUpdate = true;
  }

  #wet = 0;
  #rain(cloud: THREE.Group, head: THREE.Vector3, dt: number) {
    this.#wet += dt / 2;
    // Follows wherever they go, a little late, as bad luck does.
    cloud.position.lerp(new THREE.Vector3(head.x, head.y + 0.62, head.z), cloud.position.distanceTo(head) > 4 ? 1 : 1 - Math.exp(-dt * 3));
    const drops = cloud.children.find((c) => c instanceof THREE.InstancedMesh) as THREE.InstancedMesh, m = new THREE.Matrix4();
    for (let i = 0; i < drops.count; i++) drops.setMatrixAt(i, m.makeTranslation((((i * 0.618) % 1) - 0.5) * 0.72, -0.15 - ((this.#wet * 1.6 + i * 0.379) % 1) * 1.15, (((i * 0.823) % 1) - 0.5) * 0.4));
    drops.instanceMatrix.needsUpdate = true;
  }

  #scene(gag: Gag, dt: number) {
    const { long, heard } = SCENES[gag], before = this.#at, t = this.#at += dt, stage = this.#stage!;
    for (const [at, sound] of heard) if (before <= at && t > at) funnySound(sound);
    if (t > long) return this.stop();
    const phone = this.#phone, p = phone.group, stride = { step: t * 17, wide: 1 };
    p.visible = true;
    p.position.set(0, 0, LANE);
    switch (gag) {
      case 'chase': { // after the chicken, until the chicken has had enough
        const bird = this.#chicken.group, back = t > 1.45, way = back ? -1 : 1, k = back ? (t - 1.45) / 1.65 : t / 1.45;
        bird.visible = true;
        bird.position.set(back ? lerp(2.6, -8.5, k * k) : lerp(-7, 2.6, k), 0, LANE);
        bird.rotation.y = way * 1.35;
        this.#chicken.run(t);
        p.position.x = back ? lerp(0.9, -11.5, k) : lerp(-9.5, 0.9, k);
        p.rotation.y = way * 0.8;
        phone.pose({ ...stride, face: back ? 'scared' : 'happy', arms: back ? [2.7, 2.7] : [1.3, 1.3], fall: back ? -0.1 : 0.22, up: Math.abs(Math.sin(t * 17)) * 0.08 });
        break;
      }
      case 'rodeo': {
        const cow = this.#tapir.group, x = lerp(9.5, -10, t / long);
        cow.visible = true;
        cow.position.set(x, 0, LANE);
        cow.rotation.y = -1.25;
        this.#tapir.run(t);
        p.position.set(x + 0.1, cow.position.y + 0.8, LANE);
        p.rotation.y = -0.6;
        phone.pose({ face: t % 1 < 0.6 ? 'happy' : 'scared', arms: [0.7, 2.5 + Math.sin(t * 14) * 0.4], up: Math.abs(Math.sin(t * 15 + 0.6)) * 0.22, roll: Math.sin(t * 7.5) * 0.22 });
        break;
      }
      case 'trip': { // falls flat towards the camera, with the name on its back
        const run = Math.min(1, t / 1.15), fall = smoothstep(t, 1.15, 1.42) * (1 - smoothstep(t, 2.4, 2.6)), off = Math.max(0, t - 2.85);
        p.position.set(lerp(9, 1.5, run) - off * 24, 0.09 * fall, lerp(LANE, 3.3, run));
        p.rotation.y = -0.8 * (1 - smoothstep(t, 1, 1.2)) - (off ? 0.8 : 0);
        phone.pose({ ...stride, wide: t < 1.2 || off ? 1 : fall * 0.25 * Number(t > 1.8), face: t < 1.1 ? 'happy' : t < 2.75 ? 'hurt' : 'scared', arms: fall > 0.3 ? [1.6, 1.6] : [2.6, 2.6], fall: fall * 1.5 - Math.sin(clamp((t - 1.42) / 0.25, 0, 1) * Math.PI) * 0.16, squash: 0.1 * Math.sin(clamp((t - 2.55) / 0.3, 0, 1) * Math.PI) });
        break;
      }
      case 'moonwalk': { // slides backwards, turns round once, and points at the sky
        const slide = Math.min(1, t / 2), spin = smoothstep(t, 2, 2.45), off = Math.max(0, t - 2.95);
        p.position.set(lerp(-9, 1.7, slide) + off * 26, 0, LANE);
        p.rotation.y = -1 * (1 - spin) + spin * Math.PI * 2;
        phone.pose({ face: 'cool', step: t * 7, wide: t < 2 ? 0.42 : 0, arms: spin > 0.6 ? [0.5, 2.75] : [0.35, 0.35], roll: spin > 0.6 ? 0.14 : Math.sin(t * 7) * 0.05, fall: 0.08 * (1 - spin) });
        break;
      }
      case 'selfie': { // pops up in front of everyone
        const { camera, calm } = stage, up = smoothstep(t, 0, 0.35) * (1 - smoothstep(t, 1.9, 2.3)), ahead = camera.getWorldDirection(new THREE.Vector3()), right = new THREE.Vector3().crossVectors(ahead, camera.up).normalize();
        p.scale.setScalar(0.6);
        p.position.copy(camera.position).addScaledVector(ahead, 2.7).addScaledVector(right, -0.12);
        p.position.y -= 0.66 + (1 - up) * 2.2;
        p.rotation.y = 0.12 + Math.sin(t * 5) * 0.08;
        phone.pose({ face: t < 1.2 ? 'happy' : t < 1.55 ? 'scared' : 'cool', arms: [2.2 + Math.sin(t * 9) * 0.25, 1.5], roll: -0.12 });
        if (!calm) this.flash = Math.max(0, 1 - Math.abs(t - 1.24) / 0.16);
        break;
      }
      case 'coconut': {
        const head = stage.victim(), nut = this.#coconut, HIT = 0.5;
        p.visible = false;
        nut.visible = true;
        if (before < HIT && t >= HIT) stage.daze();
        const s = t - HIT;
        if (s < 0) nut.position.set(head.x, head.y + 0.2 + 5.5 * (1 - (t / HIT) ** 2), head.z);
        else nut.position.set(head.x + s * 1.5, Math.max(0.17, head.y + 0.2 + 2.6 * s - 4.9 * s * s), head.z + s * 0.5);
        nut.rotation.set(t * 5, 0, -t * 7);
        this.#stars.visible = s > 0.05 && s < 2.2;
        this.#stars.position.set(head.x, head.y + 0.16, head.z);
        this.#stars.children.forEach((star, i) => {
          const a = s * 5 + (i / 5) * Math.PI * 2;
          star.position.set(Math.cos(a) * 0.36, Math.sin(a * 2) * 0.05, Math.sin(a) * 0.36);
          star.rotation.set(0, 0, s * 4 + i);
        });
      }
    }
  }
}
