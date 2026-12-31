// The funny scenes between points, played by a walking phone, a chicken, a tapir (Belize's "mountain cow") and a coconut.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { funnySound, type Funny } from './audio.ts';
import { BLUE, ORANGE, drawLogo, picture } from './brand.ts';
import { fuse } from './fuse.ts';
import type { Gag } from './jokes.ts';

const { clamp, lerp, smoothstep } = THREE.MathUtils;
const paint = (color: string, roughness = 0.6) => new THREE.MeshStandardMaterial({ color, roughness });
const orange = paint(ORANGE, 0.35), blue = paint(BLUE, 0.5), white = paint('#f6f3ea'), dark = paint('#2a211d', 0.8), red = paint('#d3332b'), yellow = paint('#f3b02a'), grey = paint('#9aa3ad', 1);

function part(parent: THREE.Object3D, g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) {
  const mesh = new THREE.Mesh(g, m);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  parent.add(mesh);
  return mesh;
}
const ball = (x: number, y = x, z = x) => new THREE.SphereGeometry(1, 18, 14).scale(x, y, z);
const joint = (parent: THREE.Object3D, x: number, y: number, z: number) => {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  parent.add(g);
  return g;
};

type Face = 'happy' | 'scared' | 'hurt' | 'cool';
const FACES = Object.fromEntries((['happy', 'scared', 'hurt', 'cool'] as const).map((name) => [name, picture(256, 448, (c) => {
  c.fillStyle = '#0d1f3d';
  c.fillRect(0, 0, 256, 448);
  c.strokeStyle = c.fillStyle = '#fff';
  c.lineWidth = 13;
  c.lineCap = 'round';
  for (const s of [-1, 1]) {
    const x = 128 + s * 52, y = 150;
    c.beginPath();
    if (name === 'hurt') { c.moveTo(x - 20, y - 20); c.lineTo(x + 20, y + 20); c.moveTo(x + 20, y - 20); c.lineTo(x - 20, y + 20); c.stroke(); continue; }
    c.ellipse(x, y, name === 'scared' ? 36 : 26, name === 'scared' ? 42 : 36, 0, 0, 7);
    c.fill();
    c.fillStyle = '#0d1f3d';
    c.beginPath(); c.arc(x + (name === 'scared' ? 0 : 6), y + 4, name === 'scared' ? 9 : 15, 0, 7); c.fill();
    c.fillStyle = '#fff';
  }
  if (name === 'cool') {
    c.fillStyle = ORANGE;
    c.beginPath(); c.roundRect(28, 112, 92, 66, 18); c.roundRect(136, 112, 92, 66, 18); c.rect(110, 124, 40, 14); c.fill();
  }
  c.beginPath();
  if (name === 'scared') { c.fillStyle = '#fff'; c.ellipse(128, 258, 28, 38, 0, 0, 7); c.fill(); }
  else if (name === 'hurt') { c.moveTo(74, 258); for (let i = 1; i < 5; i++) c.lineTo(74 + i * 27, 258 + (i % 2 ? -18 : 0)); c.stroke(); }
  else { c.arc(128, 212, 58, 0.35, Math.PI - 0.35); c.stroke(); }
  drawLogo(c, 128, 380, 170, '#fff');
})])) as unknown as Record<Face, THREE.Texture>;

/** The mascot. Looks towards +z. */
class Phone {
  readonly group = new THREE.Group();
  #body = joint(this.group, 0, 0, 0);
  #legs = [-1, 1].map((s) => joint(this.#body, s * 0.17, 0.46, 0));
  #arms = [-1, 1].map((s) => joint(this.#body, s * 0.38, 1.2, 0));
  #screen: THREE.MeshBasicMaterial;
  constructor() {
    const body = this.#body;
    part(body, new RoundedBoxGeometry(0.8, 1.34, 0.17, 4, 0.08), orange, 0, 1.1, 0);
    this.#screen = new THREE.MeshBasicMaterial({ map: FACES.happy });
    part(body, new THREE.PlaneGeometry(0.68, 1.19), this.#screen, 0, 1.1, 0.087).castShadow = false;
    const back = part(body, new THREE.PlaneGeometry(0.68, 0.34), new THREE.MeshStandardMaterial({ map: picture(512, 256, (c) => { c.fillStyle = BLUE; c.beginPath(); c.roundRect(0, 0, 512, 256, 50); c.fill(); drawLogo(c, 256, 130, 430, '#c9ced8'); }), transparent: true, roughness: 0.9 }), 0, 1.15, -0.087);
    back.rotation.y = Math.PI;
    part(body, new THREE.CylinderGeometry(0.018, 0.018, 0.24, 8), blue, 0.24, 1.86, 0);
    part(body, ball(0.055), blue, 0.24, 2, 0);
    for (const leg of this.#legs) {
      part(leg, new THREE.CylinderGeometry(0.05, 0.05, 0.38, 10), blue, 0, -0.19, 0);
      part(leg, ball(0.11, 0.08, 0.18), white, 0, -0.39, 0.06);
    }
    for (const arm of this.#arms) {
      part(arm, new THREE.CylinderGeometry(0.043, 0.043, 0.5, 10), blue, 0, -0.25, 0);
      part(arm, ball(0.1), white, 0, -0.54, 0);
    }
    fuse(body);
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
  const group = new THREE.Group(), legs = [-1, 1].map((s) => joint(group, s * 0.09, 0.27, 0)), wings = [-1, 1].map((s) => joint(group, s * 0.2, 0.52, 0));
  part(group, ball(0.2, 0.2, 0.29), white, 0, 0.45, 0);
  part(group, ball(0.09, 0.19, 0.1), white, 0, 0.66, 0.2);
  part(group, ball(0.11), white, 0, 0.82, 0.24);
  part(group, new THREE.ConeGeometry(0.14, 0.34, 8).rotateX(-0.9), white, 0, 0.62, -0.3);
  for (const z of [0.17, 0.25, 0.33]) part(group, ball(0.022, 0.055, 0.045), red, 0, 0.93, z);
  part(group, ball(0.03, 0.055, 0.03), red, 0, 0.71, 0.34);
  part(group, new THREE.ConeGeometry(0.04, 0.12, 8).rotateX(Math.PI / 2), yellow, 0, 0.81, 0.39);
  for (const s of [-1, 1]) part(group, ball(0.02), dark, s * 0.09, 0.85, 0.3);
  legs.forEach((leg) => { part(leg, new THREE.CylinderGeometry(0.016, 0.016, 0.26, 6), yellow, 0, -0.13, 0); part(leg, ball(0.05, 0.015, 0.09), yellow, 0, -0.255, 0.04); });
  wings.forEach((wing, i) => part(wing, ball(0.05, 0.14, 0.2), white, i ? 0.03 : -0.03, -0.08, -0.02));
  fuse(group);
  return { group, run(t: number, y = 0) {
    legs.forEach((leg, i) => { leg.rotation.x = Math.sin(t * 34 + i * Math.PI) * 1.1; });
    wings.forEach((wing, i) => { wing.rotation.z = (i ? 1 : -1) * (0.9 + 0.8 * Math.sin(t * 40)); });
    group.position.y = y + Math.abs(Math.sin(t * 17)) * 0.1;
  } };
}

function tapir() {
  const group = new THREE.Group(), legs = [[-0.2, 0.5], [0.2, 0.5], [-0.2, -0.5], [0.2, -0.5]].map(([x, z]) => joint(group, x, 0.62, z));
  part(group, ball(0.38, 0.4, 0.82), dark, 0, 0.92, 0);
  part(group, ball(0.24, 0.27, 0.36), dark, 0, 1.14, 0.86);
  part(group, ball(0.18, 0.17, 0.2), grey, 0, 1.02, 1);
  part(group, ball(0.085, 0.09, 0.2).rotateX(0.55), dark, 0, 1, 1.24); // the short trunk
  for (const s of [-1, 1]) {
    part(group, ball(0.075, 0.12, 0.04), dark, s * 0.17, 1.42, 0.74);
    part(group, ball(0.045, 0.035, 0.042), white, s * 0.17, 1.52, 0.74);
    part(group, ball(0.04), white, s * 0.19, 1.24, 1.06);
    part(group, ball(0.022), dark, s * 0.21, 1.245, 1.09);
  }
  legs.forEach((leg) => part(leg, new THREE.CylinderGeometry(0.11, 0.09, 0.62, 10), dark, 0, -0.31, 0));
  fuse(group);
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
    part(this.#coconut, ball(0.17, 0.19, 0.17), paint('#5b3a20', 0.95));
    for (const a of [0, 2.1, 4.2]) part(this.#coconut, ball(0.022), dark, Math.cos(a) * 0.05, 0.05 + Math.sin(a) * 0.05, 0.155);
    const star = new THREE.Shape(Array.from({ length: 10 }, (_, i) => new THREE.Vector2(Math.sin(i * Math.PI / 5), Math.cos(i * Math.PI / 5)).multiplyScalar(i % 2 ? 0.04 : 0.095))), gold = new THREE.MeshBasicMaterial({ color: '#ffcf33', side: THREE.DoubleSide });
    for (let i = 0; i < 5; i++) part(this.#stars, new THREE.ShapeGeometry(star), gold).castShadow = false;
    const wet = new THREE.MeshBasicMaterial({ color: '#9fd0ff', transparent: true, opacity: 0.75 });
    for (let k = 0; k < 2; k++) { // one for each loser of a team
      const cloud = new THREE.Group();
      for (const [x, y, r] of [[-0.27, 0, 0.17], [0, 0.07, 0.25], [0.27, 0.01, 0.18], [0.1, -0.05, 0.18], [-0.12, -0.05, 0.18]]) part(cloud, ball(r, r * 0.8, r), grey, x, y, 0);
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
