import * as THREE from 'three';
import { RADIUS, RUN_SPEED, onCourt, type Look, type Shot, type Spot } from '../shared/rules.ts';
import { ANKLE, CROWN, HIP, SHIN, SHOULDERS, THIGH, eyes, makeBones, outfit, skin } from './body.ts';
import { danceAt, danceStart, type Pose } from './dance.ts';
import { fuse } from './fuse.ts';

const CLOTHES = [ // in the order of WARDROBE.cloth
  { band: '#2f8f5b', belt: '#2c5f9e', cloth: '#e3bf4e', sash: '#d98a1f' },
  { band: '#d9a441', belt: '#1f7d5c', cloth: '#e9dfc6', sash: '#c9302c' },
  { band: '#b3352a', belt: '#8f2d28', cloth: '#e8dcc0', sash: '#d9a441' },
  { band: '#c9302c', belt: '#23242c', cloth: '#a62b26', sash: '#e8c33f' },
  { band: '#f1ede2', belt: '#1d93a3', cloth: '#f1ede2', sash: '#d98a1f' },
  { band: '#e3bf4e', belt: '#5b3480', cloth: '#e3bf4e', sash: '#c9302c' },
  { band: '#ffffff', belt: '#004d9d', cloth: '#ff8500', sash: '#ffffff' },
];
export const SKINS = ['#b07a52', '#96603f', '#7a4a30', '#54331f'];

const picture = (name: string) => {
  const t = new THREE.TextureLoader().load(name);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
};
export const skinMap = picture('/skin.jpg'), eyeMap = picture('/eye.jpg');
export const SKIN_LIGHT = 0.61; // how bright plain skin is in the picture, so the chosen tone comes out as chosen

/** Black body markings and blue face paint, drawn on the skin in the pose it was made in. */
const PAINT = `
  float side = abs(vBind.x), jag = abs(fract(atan(vBind.z, side - .1) * 1.6) - .5) * 2.;
  float ink = 0.;
  if (paint < .5) {
  ink = step(vBind.y, .335) * step(.305 - .055 * jag, vBind.y) * step(side, .28);
  vec2 q = vec2(side - .129, vBind.y - .73);
  float r = length(q), coil = fract(r / .021 - atan(q.y, q.x) / 6.2832);
  ink = max(ink, step(r, .056) * step(.52, coil) * step(vBind.x, 0.));
  ink = max(ink, step(.795 - .035 * jag, vBind.y) * step(vBind.y, .85) * step(vBind.x, 0.) * step(side, .28));
  float along = (side - .19) * .659 + (1.397 - vBind.y) * .752, tooth = abs(fract(vBind.z * 24.) - .5) * 2.;
  ink = max(ink, step(.2, side) * step(.055, along) * step(along, .068 + .03 * tooth));
  } else if (paint < 1.5) {
    // Rosettes over the shoulders, upper back, arms and thighs.
    vec2 g = vec2(vBind.x + vBind.z * .6, vBind.y) / .044;
    g.x += .5 * mod(floor(g.y), 2.);
    vec2 cell = floor(g), jit = fract(sin(vec2(dot(cell, vec2(12.9, 78.2)), dot(cell, vec2(39.3, 11.1)))) * 4375.5) - .5;
    vec2 d = fract(g) - .5 - jit * .22;
    float ring = length(d * vec2(1., 1.25)), gap = step(-.75, sin(atan(d.y, d.x) * 3. + jit.x * 9.));
    ink = step(.17, ring) * step(ring, .33) * gap * step(vBind.y, 1.46) * max(step(1.24, vBind.y), step(.26, side) + step(vBind.y, .84) * step(.6, vBind.y));
  }
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.012, .014, .022), ink * .92);
  float face = step(.06, vBind.z) * step(1.5, vBind.y);
  float cheek = face * step(abs(vBind.y - 1.612 - .5 * (side - .05) - .006 * sin(side * 260.)), .0075) * step(.034, side) * step(side, .07) * step(paint, 1.5);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.03, .46, .68), cheek);
  float brow = face * smoothstep(.0055, .002, abs(vBind.y - 1.667 + 5. * (side - .034) * (side - .034))) * smoothstep(.012, .02, side) * smoothstep(.06, .046, side);
  diffuseColor.rgb *= 1. - .82 * brow;
`;

/** Threads and folds in plain cloth, and a paler edge of wear, fading out where they would be finer than the picture. */
const THREADS = `
  vec2 yarn = vec2(atan(vBind.x, vBind.z) * 34. + vBind.x * 90., vBind.y * 420.);
  float near = 1. - smoothstep(.25, .9, max(fwidth(yarn.x), fwidth(yarn.y)) / 3.14);
  float over = sin(yarn.x * 3.) * sin(yarn.y);
  diffuseColor.rgb *= 1. + .16 * over * near;
  float stripe = fract(vBind.y * 21.);
  diffuseColor.rgb *= 1. - .13 * smoothstep(.04, .0, abs(stripe - .5)) * near;
  diffuseColor.rgb *= .93 + .1 * sin(vBind.x * 23. + 1.7 * sin(vBind.y * 9.)) * sin(vBind.y * 13. + vBind.z * 17.);
`;
function threads(m: THREE.MeshStandardMaterial) {
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = 'varying vec3 vBind;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvBind = position;');
    shader.fragmentShader = 'varying vec3 vBind;\n' + shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>\n{${THREADS}}`);
  };
  return m;
}

/** The woven red, yellow and green band of the belt. */
function weave() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 384;
  const g = c.getContext('2d')!;
  g.scale(4, 4);
  g.fillStyle = '#1d2436';
  g.fillRect(0, 0, 128, 96);
  const shape = (colour: string, points: [number, number][]) => {
    g.fillStyle = colour;
    g.beginPath();
    for (const [x, y] of points) g.lineTo(x, y);
    g.fill();
  };
  for (let row = 0; row < 3; row++) {
    const y = 16 + row * 32;
    shape('#c9302c', [[4, y], [16, y - 13], [50, y - 13], [62, y], [50, y + 13], [16, y + 13]]);
    for (let i = 0; i < 6; i++) {
      const x = 76 + (i % 3) * 20, d = y - 8 + Math.floor(i / 3) * 16;
      shape((i + row) % 2 ? '#e8c33f' : '#3d9a5f', [[x - 8, d], [x, d - 7], [x + 8, d], [x, d + 7]]);
    }
  }
  for (let i = 0; i < 128; i += 1.5) { g.fillStyle = 'rgb(0 0 0 / .13)'; g.fillRect(i, 0, 0.6, 96); g.fillStyle = 'rgb(255 255 255 / .07)'; g.fillRect(0, i, 128, 0.6); } // threads
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.repeat.x = 5;
  t.anisotropy = 8;
  return t;
}

function rosettes() {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 256;
  const g = c.getContext('2d')!;
  g.scale(2, 2);
  g.fillStyle = '#cf9544';
  g.fillRect(0, 0, 512, 128);
  g.strokeStyle = '#21140d';
  g.lineWidth = 6;
  for (let i = 0; i < 48; i++) {
    const x = (i % 12) * 43 + (Math.floor(i / 12) % 2) * 21, y = 16 + Math.floor(i / 12) * 32;
    for (const a of [0.3, 2.5, 4.5]) { g.beginPath(); g.arc(x, y, 10, a + i, a + i + 1.4); g.stroke(); }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

/** Skin that has been running shines in patches, most on the shoulders and chest. */
const SWEAT = `
  vec3 pore = floor(vBind * 420.);
  float grain = fract(sin(dot(pore, vec3(12.9, 78.2, 37.7))) * 43758.5), damp = .5 + .5 * sin(vBind.x * 31. + 2. * sin(vBind.y * 23.)) * sin(vBind.y * 27. + vBind.z * 19.);
  roughnessFactor = mix(.62, .36, damp * smoothstep(.9, 1.35, vBind.y)) + (grain - .5) * .08;
`;
/** Light goes a little way into skin, so shadows on it begin with a warm red edge. */
const GLOW = `
#if NUM_DIR_LIGHTS > 0
  float facingSun = dot(normal, directionalLights[0].direction);
  reflectedLight.directDiffuse += directionalLights[0].color * diffuseColor.rgb * vec3(.11, .026, .01) * smoothstep(-.5, .05, facingSun) * (1. - smoothstep(.05, .55, facingSun));
#endif
`;

// Painted once and shared by all players.
let woven: THREE.Texture | undefined, spots: THREE.Texture | undefined;

/** How long a strike takes to bring the hip to the ball. */
export const SWING_MS = 135;
/** Half the width of the hips, belt included. */
export const BODY = 0.17;

/** Seconds of joy before the winners start to dance. */
const JOY = 1.5;

export type Mood = 'rest' | 'play' | 'up' | 'down' | 'win' | 'lose';

/** One arm: out to the side, forward (+ is back), elbow (more bent is more negative), and turned in across the body. */
type Arm = [out: number, fore: number, elbow: number, inward: number];
interface Act { drop: number; bend: number; nod: number; look: number; shake: number; pump: number; kneel: number; fist: number; shout: number; l: Arm; r: Arm }
const HANG: Arm = [0.16, 0.03, -0.3, 0.1], ON_HEAD: Arm = [1.75, -0.35, -2.25, -1.2], ON_HIP: Arm = [0.72, 0.42, -1.5, 0.95], TUCK: Arm = [0.32, -0.25, -2, 0.25], ON_HEART: Arm = [0.42, -0.42, -2.2, 1.25], ON_KNEE: Arm = [0.14, -0.78, -0.3, 0.05];
const CALM: Act = { drop: 0.03, bend: 0.04, nod: 0, look: 0, shake: 0, pump: 0, kneel: 0, fist: 0.3, shout: 0, l: HANG, r: HANG };
/** What people do after a point or a match: each line lasts until its time in seconds, and the last one stays. Several of each, so no two look alike. */
const ACTS: Record<'up' | 'down' | 'win' | 'lose', [until: number, act: Partial<Act>][][]> = {
  up: [
    [[0.22, { drop: 0.08, bend: 0.1, fist: 1, r: [0.5, -1.7, -1.5, 0], l: [0.4, -0.5, -1.4, 0.2] }], [1.15, { drop: 0.14, bend: 0.34, nod: -0.25, fist: 1, shout: 1, pump: 1, r: TUCK, l: TUCK }], [9, { bend: -0.04, nod: -0.05, fist: 0.6, r: [0.2, 0, -0.6, 0.2] }]],
    [[1.2, { bend: -0.1, nod: -0.32, fist: 1, shout: 0.5, r: [0.28, -2.75, -0.2, 0] }], [9, { nod: 0.08, fist: 0.8, r: [0.25, -0.3, -1.5, 0.3] }]],
    [[0.75, { bend: 0.02, nod: -0.12, fist: 1, shout: 0.6, pump: 0.7, r: ON_HEART }], [1.6, { bend: -0.06, nod: -0.15, look: 0.35, fist: 0.1, r: [0.9, -1.1, -0.35, 0] }], [9, {}]],
  ],
  down: [
    [[0.5, { bend: 0.22, nod: 0.3, fist: 0.8, r: [0.3, -0.5, -1.2, 0.3] }], [9, { bend: 0.12, nod: 0.32, shake: 0.3, l: ON_HIP, r: ON_HIP }]],
    [[1.3, { bend: -0.08, nod: -0.28, shout: 0.35, fist: 0, l: ON_HEAD, r: ON_HEAD }], [9, { bend: 0.3, nod: 0.35 }]],
    [[0.3, { bend: 0.1, nod: 0.1, fist: 0, r: [0.5, -1.2, -1, 0.3] }], [1.1, { drop: 0.07, bend: 0.5, nod: 0.3, shake: 0.2, fist: 0, r: [0.1, -0.55, -0.35, 0.2] }], [9, { bend: 0.1, nod: 0.15, l: ON_HIP }]],
  ],
  // The first moment of joy; then they dance.
  win: [
    [[99, { bend: -0.05, nod: -0.1, shout: 0.7, fist: 0, l: ON_HEAD, r: ON_HEAD }]],
    [[99, { drop: 0.14, bend: 0.32, nod: -0.25, fist: 1, shout: 1, pump: 1, l: TUCK, r: TUCK }]],
  ],
  lose: [
    // Hands to the head, folds over to breathe, then stands with hands on hips, shaking the head.
    [[1.7, { bend: -0.06, nod: -0.22, shout: 0.35, fist: 0, l: ON_HEAD, r: ON_HEAD }], [4.6, { drop: 0.13, bend: 0.92, nod: 0.12, fist: 0.2, l: ON_KNEE, r: ON_KNEE }], [99, { bend: 0.14, nod: 0.34, shake: 0.22, l: ON_HIP, r: ON_HIP }]],
    // Sinks to the knees with the head down.
    [[0.9, { bend: 0.2, nod: 0.35, fist: 0.2 }], [4.4, { kneel: 1, bend: 0.42, nod: 0.42, fist: 0.2, l: [0.14, -0.55, -0.55, 0.2], r: [0.14, -0.55, -0.55, 0.2] }], [99, { kneel: 1, bend: 0.3, nod: 0.3, shake: 0.18, fist: 0.2, r: [0.4, -1.15, -2.2, 0.5], l: [0.14, -0.55, -0.55, 0.2] }]],
  ],
};

// Serving: stoop for the ball, stand up with it in both hands, toss it.
/** Milliseconds before the strike when the hands close on the ball, and when they let it go. */
export const GRAB_MS = 1000, TOSS_MS = 620;
const both = (arm: Arm) => ({ l: arm, r: arm });
const STOOP: Act = { ...CALM, drop: 0.36, bend: 1.12, fist: 0, ...both([0.06, -1.15, -0.12, 0.12]) };
const HOLD: Act = { ...CALM, drop: 0.12, bend: 0.12, fist: 0.15, ...both([0.12, -0.35, -1.15, 0.3]) };
const TOSS: Act = { ...CALM, drop: 0.04, bend: -0.02, fist: 0, ...both([0.14, -1.05, -0.95, 0.22]) };

const UP = new THREE.Vector3(0, 1, 0);
const { clamp, lerp, smoothstep } = THREE.MathUtils;

/** A value that chases its target with weight, so every joint starts, overshoots and settles at its own pace. */
class Spring {
  x = 0;
  #v = 0;
  #speed: number;
  #damping: number;
  constructor(speed: number, damping = 0.8) { this.#speed = speed; this.#damping = damping; }
  to(target: number, dt: number) {
    for (let i = 0; i < 4; i++) {
      this.#v += ((target - this.x) * this.#speed ** 2 - this.#v * 2 * this.#damping * this.#speed) * (dt / 4);
      this.x += this.#v * (dt / 4);
    }
    return this.x;
  }
}

/** Where a foot stands. `x` and `z` are on the court, so a planted foot stays put while the body moves over it. */
interface Foot { side: 1 | -1; x: number; z: number; fromX: number; fromZ: number; fromLift: number; fromPoint: number; step: number; time: number; lift: number; point: number }

/** A player dressed as in old paintings: cloth belt with a woven band, loincloth, one knee pad, stag headdress. Local +x is the hip that strikes, +z the way they face. */
export class Athlete {
  readonly group = new THREE.Group();
  /** What the eyes follow, in court coordinates. */
  readonly look = new THREE.Vector3();
  mood: Mood = 'rest';
  /** Turns round to share the end of the match with the camera. */
  toCamera = false;
  /** Where the music is, in beats. */
  beat = 0;
  /** The beat this player's dance began on; null when not dancing. */
  #danceFrom: number | null = null;
  /** Milliseconds until this player strikes their serve, or null. */
  serve: number | null = null;
  /** Milliseconds until the ball reaches this player, or null. */
  due: number | null = null;

  #bones = makeBones();
  #flaps: THREE.Group[] = [];
  #tails: THREE.Group[] = [];
  #paint = { value: 0 };
  #dye: Record<'band' | 'belt' | 'cloth' | 'sash' | 'flesh', THREE.MeshStandardMaterial>;
  /** What shows for each headdress, in the order of WARDROBE.head. */
  #heads: THREE.Object3D[][] = [[], [], [], []];
  #knot: THREE.Object3D[] = [];
  #facing: 1 | -1;
  #feet: [Foot, Foot];
  /** How hard the player runs each way, -1 to 1; null to go to the target instead. */
  drive: Spot | null = null;
  #target: Spot;
  #vx = 0;
  #vz = 0;
  /** Where in the running cycle the left foot is, 0 to 1; the right foot is half a cycle later. Null while standing. */
  #cycle: number | null = null;
  #seed: number;
  #since = 9; // seconds since the last strike
  #lost = 9; // seconds since a ball got away
  #dazed = 9; // seconds since something fell on this player's head
  #gone: Spot = { x: 0, z: 0 }; // where it went past, from the player: x to their striking side, z ahead
  #shot: Shot = 'safe';
  #air = 0;
  #rise = 0;
  #was: Mood = 'rest';
  #acting = 0; // seconds since the mood changed
  #turns = Math.floor(Math.random() * 6); // which of the acts comes next
  #body!: THREE.SkinnedMesh;
  /** Where each arm hangs from the chest, and how it is turned, in the pose of the model. */
  #rests = [5, 11].map((i) => ({ at: this.#bones[i].position.clone(), turn: this.#bones[i].quaternion.clone() }));
  #twins!: Map<THREE.Material, THREE.Material>;
  #meet = new THREE.Vector3();
  #s = {
    drop: new Spring(13), shiftX: new Spring(25), shiftZ: new Spring(25), yaw: new Spring(15), roll: new Spring(19), pitch: new Spring(11),
    bend: new Spring(10), twist: new Spring(13), tilt: new Spring(15), leanX: new Spring(9, 1), about: new Spring(3.6, 1), kneel: new Spring(4.5, 1), fist: new Spring(12, 1), shout: new Spring(9, 1), inward: [new Spring(9, 0.8), new Spring(9, 0.8)], leanZ: new Spring(9, 1), stride: new Spring(10, 1), headYaw: new Spring(12), headPitch: new Spring(12), flap: new Spring(9, 0.25),
    out: [new Spring(10, 0.65), new Spring(10, 0.65)], fore: [new Spring(11, 0.65), new Spring(11, 0.65)], elbow: [new Spring(12, 0.6), new Spring(12, 0.6)],
  };

  /** `seed` keeps players out of step with each other. */
  constructor(z: number, seed = z) {
    this.#facing = z > 0 ? -1 : 1;
    this.group.position.z = z;
    this.#seed = seed;
    this.#target = { x: 0, z };
    this.group.rotation.y = z > 0 ? Math.PI : 0;
    const foot = (side: 1 | -1): Foot => ({ side, x: side * 0.15 * this.#facing, z, fromX: 0, fromZ: 0, fromLift: 0, fromPoint: 0, step: 1, time: 1, lift: 0, point: 0 });
    this.#feet = [foot(-1), foot(1)];

    const [hips, , chest, , head] = this.#bones;
    this.group.add(hips);
    const crown = new THREE.Group();
    crown.position.set(...CROWN);
    head.add(crown);
    const skeleton = new THREE.Skeleton(this.#bones, makeBones().map((b, _, all) => { all[0].updateMatrixWorld(true); return b.matrixWorld.clone().invert(); }));
    const mat = (color: string, roughness: number, solid = false) => new THREE.MeshStandardMaterial({ color, roughness, side: solid ? THREE.FrontSide : THREE.DoubleSide });
    const cloth = threads(mat('#fff', 0.85)), belt = threads(mat('#fff', 0.85)), band = threads(mat('#fff', 0.85)), sash = threads(mat('#fff', 0.8)), hair = mat('#120d0b', 0.42), white = mat('#f3efe4', 0.7);
    const weft = mat('#ffffff', 0.85);
    weft.map = woven ??= weave();
    const painted = mat('#fff', 0.5, true);
    painted.map = painted.bumpMap = skinMap;
    painted.bumpScale = 1.5;
    const eye = mat('#fff', 0.18, true);
    eye.map = eyeMap;
    this.#dye = { band, belt, cloth, sash, flesh: painted };
    painted.onBeforeCompile = (shader) => {
      shader.uniforms.paint = this.#paint;
      shader.vertexShader = 'varying vec3 vBind;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvBind = position;');
      shader.fragmentShader = 'uniform float paint; varying vec3 vBind;\n' + shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>\n{${PAINT}}`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${SWEAT}`).replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n${GLOW}`);
    };
    // A material shared by bending and stiff meshes is set up again for each of them in every picture, so stiff ones get a twin.
    const twins = new Map<THREE.Material, THREE.Material>();
    const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    const skinned = (g: THREE.BufferGeometry, m: THREE.Material) => {
      const mesh = new THREE.SkinnedMesh(g, m);
      mesh.customDepthMaterial = depth;
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      mesh.bind(skeleton, new THREE.Matrix4());
      this.group.add(mesh);
      return mesh;
    };
    this.#body = skinned(skin, painted);
    skinned(eyes, eye).castShadow = false;
    for (const [part, m] of [['cloth', cloth], ['belt', belt], ['woven', weft], ['sash', sash], ['knee', cloth], ['forearm', cloth], ['upperArm', cloth], ['hair', hair], ['band', band]] as const) skinned(outfit[part], m).castShadow = part === 'cloth' || part === 'hair'; // the rest lies on the body, inside its shadow
    for (const m of [cloth, belt, hair, band]) twins.set(m, m === hair ? m.clone() : threads(m.clone()));
    this.#twins = twins;

    const add = (parent: THREE.Object3D, g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z2 = 0) => {
      const mesh = new THREE.Mesh(g, twins.get(m) ?? m);
      mesh.position.set(x, y, z2);
      mesh.castShadow = mesh.receiveShadow = true;
      parent.add(mesh);
      return mesh;
    };
    /** A hanging strip of cloth with folds that open towards the hem. */
    const strip = (w: number, h: number, bow = 0) => {
      const g = new THREE.PlaneGeometry(w, h, 12, 8).translate(0, -h / 2, 0), p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const down = -p.getY(i) / h, x = p.getX(i);
        p.setXYZ(i, x * (1 + down * 0.15), p.getY(i) - Math.abs(x) * down * 0.25, Math.sin((x / w) * 12) * w * 0.055 * down - (x / w) ** 2 * bow);
      }
      g.computeVertexNormals();
      return g;
    };
    const tail = (parent: THREE.Object3D, x: number, y: number, z2: number, turn: number, m: THREE.Material, pieces: [number, number, number][]) => {
      const g = new THREE.Group(), hang = new THREE.Group();
      g.position.set(x, y, z2);
      g.rotation.y = turn;
      g.add(hang);
      for (const [w, h, lean] of pieces) add(hang, strip(w, h), m).rotation.z = lean;
      parent.add(g);
      this.#tails.push(hang);
    };
    // The belt is knotted at the striking hip.
    add(hips, new THREE.SphereGeometry(0.046, 14, 10).scale(0.8, 1.25, 1.1), belt, 0.17, 0.085, 0.05);
    add(hips, new THREE.TorusGeometry(0.036, 0.017, 8, 18).rotateY(1.1), belt, 0.178, 0.135, 0.055);
    tail(hips, 0.188, 0.07, 0.055, 1.25, belt, [[0.075, 0.24, 0.16], [0.07, 0.19, -0.22]]);
    for (const s of [-1, 1]) {
      const flap = new THREE.Group();
      flap.position.set(0, 0, s > 0 ? 0.162 : -0.1);
      add(flap, strip(0.19, 0.27, 0.07 * s), cloth).rotation.x = 0;
      hips.add(flap);
      this.#flaps.push(flap);
    }
    // Hair tied up in a topknot; the headband hangs down behind.
    const knot = add(crown, new THREE.SphereGeometry(0.043, 16, 12).scale(1, 1.25, 1), hair, 0, 0.235, -0.05);
    this.#knot = [knot, add(crown, new THREE.TorusGeometry(0.031, 0.011, 8, 18).rotateX(Math.PI / 2 - 0.3), band, 0, 0.207, -0.045)];
    tail(crown, 0.03, 0.135, -0.108, Math.PI, band, [[0.055, 0.2, 0.2], [0.05, 0.16, -0.25]]);
    const [stag, quetzal, jaguar] = [0, 1, 2].map((i) => {
      const g = new THREE.Group();
      crown.add(g);
      this.#heads[i].push(g);
      return g;
    });
    add(stag, new THREE.SphereGeometry(0.024, 12, 10).scale(0.85, 0.9, 1.5), white, 0, 0.3, -0.03);
    add(stag, new THREE.ConeGeometry(0.013, 0.05, 10).rotateX(Math.PI / 2 + 0.25), white, 0, 0.292, 0.018);
    const horn = (points: number[][], r: number) => add(stag, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map(([x, y, z2]) => new THREE.Vector3(x, y, z2))), 12, r, 6), white);
    for (const s of [-1, 1]) {
      horn([[s * 0.01, 0.31, -0.04], [s * 0.055, 0.35, -0.065], [s * 0.095, 0.41, -0.05], [s * 0.085, 0.47, -0.02]], 0.0068);
      horn([[s * 0.052, 0.348, -0.062], [s * 0.05, 0.39, -0.035], [s * 0.035, 0.42, -0.02]], 0.005);
      horn([[s * 0.09, 0.4, -0.053], [s * 0.125, 0.425, -0.06], [s * 0.135, 0.46, -0.05]], 0.005);
      for (const a of [0.45, 0.95]) add(stag, new THREE.SphereGeometry(1, 10, 8).scale(0.016, 0.085, 0.004).translate(0, 0.08, 0), white, 0, 0.245, -0.075).rotation.set(-0.75, 0, -s * a);
    }
    // Long green quetzal plumes over a shorter red and gold row.
    const plume = (length: number, width: number) => new THREE.SphereGeometry(1, 10, 10).scale(width, length / 2, 0.004).translate(0, length / 2, 0);
    const greens = ['#0f7a4c', '#18a05f', '#0d8f7a'].map((c) => mat(c, 0.38));
    const short = [mat('#c9302c', 0.6), mat('#e8c33f', 0.6)];
    for (let i = -7; i <= 7; i++) {
      const a = i * 0.185;
      add(quetzal, plume(0.36 - Math.abs(i) * 0.014, 0.021), greens[(i + 9) % 3], 0, 0.15, -0.085).rotation.set(-0.32, 0, -a, 'XZY');
      add(quetzal, plume(0.17, 0.019), short[(i + 8) % 2], 0, 0.15, -0.07).rotation.set(-0.26, 0, -a, 'XZY');
    }
    add(quetzal, new THREE.SphereGeometry(0.02, 12, 10).scale(1.2, 1, 0.5), mat('#2aa58a', 0.25), 0, 0.142, 0.099);

    // A jaguar pelt worn as a hood, its face above the brow.
    const pelt = mat('#ffffff', 0.8);
    pelt.map = spots ??= rosettes();
    this.#heads[2].push(skinned(outfit.pelt, pelt));
    const fur = mat('#cf9544', 0.8), nose = mat('#2a1a14', 0.4);
    add(jaguar, new THREE.SphereGeometry(0.052, 16, 12).scale(1, 0.62, 1.1), fur, 0, 0.198, 0.062);
    add(jaguar, new THREE.SphereGeometry(0.03, 14, 10).scale(1.1, 0.7, 1), mat('#efe3c8', 0.8), 0, 0.184, 0.105);
    add(jaguar, new THREE.SphereGeometry(0.011, 10, 8).scale(1.3, 0.8, 1), nose, 0, 0.196, 0.133);
    for (const s of [-1, 1]) {
      add(jaguar, new THREE.SphereGeometry(0.026, 12, 10).scale(1, 1.1, 0.45), fur, s * 0.062, 0.232, 0);
      add(jaguar, new THREE.SphereGeometry(0.015, 10, 8).scale(1, 1.1, 0.4), nose, s * 0.062, 0.232, 0.009);
      add(jaguar, new THREE.SphereGeometry(0.008, 8, 6), mat('#e8d23f', 0.2), s * 0.026, 0.216, 0.105);
      add(jaguar, new THREE.ConeGeometry(0.005, 0.022, 8).rotateX(Math.PI), white, s * 0.016, 0.163, 0.112);
    }
    const bead = mat('#5c1f1d', 0.4);
    for (let i = 0; i < 22; i++) { // heavy dark beads close round the neck
      const a = (i / 22) * Math.PI * 2;
      add(chest, new THREE.SphereGeometry(0.0145, 10, 8), bead, Math.sin(a) * 0.098, 0.348 - Math.cos(a) * 0.032, Math.cos(a) * 0.069 + 0.056);
    }
    for (const part of [stag, quetzal, jaguar, chest, hips, ...this.#tails, ...this.#flaps]) fuse(part);
  }

  dress(look: Look) {
    const { band, belt, cloth, sash } = CLOTHES[look.cloth];
    const { flesh, ...dyes } = this.#dye;
    for (const [part, colour] of Object.entries({ band, belt, cloth, sash })) {
      const m = dyes[part as keyof typeof dyes];
      m.color.set(colour);
      (this.#twins.get(m) as THREE.MeshStandardMaterial | undefined)?.color.set(colour);
    }
    flesh.color.set(SKINS[look.skin]).multiplyScalar(1 / SKIN_LIGHT);
    this.#paint.value = look.paint;
    this.#heads.forEach((all, i) => all.forEach((o) => { o.visible = i === look.head; }));
    this.#knot.forEach((o) => { o.visible = look.head !== 2; });
  }

  /** Turns to face the camera, for choosing clothes. */
  pose(on: boolean) { this.group.rotation.y = (this.#facing < 0) !== on ? Math.PI : 0; }

  moveTo(x: number, z: number) { this.#target = { x, z }; }

  /** Puts the player there at once. */
  place(x: number, z: number) {
    for (const f of this.#feet) { f.x += x - this.group.position.x; f.z += z - this.group.position.z; f.step = 1; }
    this.group.position.set(x, 0, z);
    this.moveTo(x, z);
    this.#vx = this.#vz = 0;
  }

  /** A ball gets away: stretch for it, stumble, then turn to see where it went. */
  miss(ball: THREE.Vector3) {
    this.#lost = 0;
    const { x, z } = this.group.position;
    this.#gone = { x: clamp(((ball.x - x) * this.#facing) / 1.3, -1, 1), z: clamp(((ball.z - z) * this.#facing) / 1.3, -1, 1) };
  }

  /** Starts a strike that meets the ball at `ball`, on the court, SWING_MS from now. */
  swing(shot: Shot, ball: THREE.Vector3) {
    this.#since = 0;
    this.#lost = 9;
    this.#meet.copy(ball);
    this.strikeAs(shot);
  }
  /** The kind of shot a strike under way turns out to be. */
  strikeAs(shot: Shot) {
    this.#shot = shot;
    if (shot === 'ring') this.#rise = 2.1;
  }

  /** The middle of the hips on the court. */
  get middle(): { x: number; z: number } {
    const { x, z } = this.group.position;
    return { x: x + this.#s.shiftX.x * this.#facing, z: z + this.#s.shiftZ.x * this.#facing };
  }

  /** The middle between the palms, in court coordinates: where a held ball is. */
  get hands() {
    const [l, r] = [7, 13].map((i) => this.#bones[i].localToWorld(new THREE.Vector3(0, -0.09, 0.03)));
    return l.add(r).multiplyScalar(0.5);
  }

  /** Something has fallen on their head: they buckle and sway. */
  daze() { this.#dazed = 0; }

  /** The top of the head, in court coordinates. */
  get top() { return this.#bones[4].localToWorld(new THREE.Vector3(CROWN[0], CROWN[1] + 0.2, CROWN[2])); }

  /** The small hop players land from just as the rival strikes. */
  hop() { if (!this.#air) this.#rise = 0.85; }

  update(dt: number, t: number) {
    const p = this.group.position, s = this.#s, seed = this.#seed; // seed keeps the two players out of step
    if (this.mood !== this.#was) {
      this.#acting = 0;
      if (this.mood in ACTS) this.#turns++;
      this.#was = this.mood;
    }
    this.#acting += dt;
    const dancing = this.mood === 'win' && this.#acting > JOY;
    const began = this.#danceFrom;
    this.#danceFrom = dancing ? danceStart(began, this.beat) : null;
    if (began !== null && began !== this.#danceFrom) s.about.x %= Math.PI * 2; // or they would spin back every turn they made
    // The body needs a moment to follow, so it starts a little before the beat. The feet do not.
    const from = this.#danceFrom, dance = from === null || this.beat < from ? null : danceAt(this.beat - from + 0.2);
    const acts = ACTS[this.mood as 'up'], plan = acts?.[this.#turns % acts.length];
    const serving = this.serve === null || this.serve < TOSS_MS - 260 ? null : this.serve > GRAB_MS ? STOOP : this.serve > TOSS_MS + 60 ? HOLD : TOSS;
    const act: Act | null = serving ?? (dance ? { ...CALM, ...dance } : plan ? { ...CALM, ...(plan.find(([until]) => this.#acting < until) ?? plan[plan.length - 1])[1] } : null);
    const playing = this.mood === 'play';

    // Push off, run and brake rather than slide.
    let wx = this.drive ? this.drive.x * RUN_SPEED : (this.#target.x - p.x) * 7;
    let wz = this.drive ? this.drive.z * RUN_SPEED : (this.#target.z - p.z) * 7;
    const top = Math.max(1, Math.hypot(wx, wz) / (RUN_SPEED * (this.drive ? 1 : 1.1)));
    wx /= top; wz /= top;
    // A body has weight: it takes a step to reach full speed, and less to stop.
    const gain = Math.hypot(wx, wz) > Math.hypot(this.#vx, this.#vz) ? 20 : 36;
    const ax = wx - this.#vx, az = wz - this.#vz, change = Math.min(1, (gain * dt) / (Math.hypot(ax, az) || 1));
    this.#vx += ax * change;
    this.#vz += az * change;
    const next = onCourt({ x: p.x + this.#vx * dt, z: Math.abs(p.z + this.#vz * dt) });
    p.x = next.x;
    p.z = -this.#facing * next.z;
    const across = this.#vx * this.#facing, ahead = this.#vz * this.#facing;
    const pace = Math.hypot(across, ahead), running = Math.min(1, pace / 3.2);
    // Slow moves are side-steps facing the rival. To go fast, people turn their hips and run.
    const sprint = smoothstep(pace, 1.3, 3), stride = s.stride.to(sprint, dt);
    const leanX = s.leanX.to(clamp((ax * change * this.#facing) / Math.max(dt, 0.001) / 14, -1, 1), dt);
    const leanZ = s.leanZ.to(clamp((az * change * this.#facing) / Math.max(dt, 0.001) / 14, -1, 1), dt);

    this.#air = Math.max(0, this.#air + this.#rise * dt);
    this.#rise = this.#air ? this.#rise - 9.8 * dt : 0;

    // Coil before the ball arrives, snap the hip through it, then recover.
    this.#since += dt;
    const after = this.#since;
    const hit = after < 0.2 ? smoothstep(after, 0, 0.07) : 1 - smoothstep(after, 0.2, 0.62);
    const coil = this.due !== null && after > 0.6 ? smoothstep(-this.due, -520, -110) * (1 - smoothstep(-this.due, 60, 330)) : 0;
    // The hip goes to where the ball is, touches it, and only then follows through.
    const through = hit * smoothstep(after, SWING_MS / 1000, SWING_MS / 1000 + 0.1);
    const meetX = hit * clamp((this.#meet.x - p.x) * this.#facing - BODY - RADIUS, -0.2, 0.5) + through * 0.12, meetZ = hit * clamp((this.#meet.z - p.z) * this.#facing, -0.3, 0.45) + through * 0.16;
    const low = this.#shot === 'low' ? hit : 0, high = this.#shot === 'ring' ? hit : 0;
    const settle = running * (1 - coil) * (1 - hit);
    // The body goes after a lost ball and is late; then the head and shoulders turn to follow it.
    this.#lost += dt;
    const lunge = smoothstep(this.#lost, 0, 0.16) * (1 - smoothstep(this.#lost, 0.42, 0.95)), back = smoothstep(this.#lost, 0.4, 0.8) * (1 - smoothstep(this.#lost, 1.7, 2.3));
    this.#dazed += dt;
    const dizzy = smoothstep(this.#dazed, 0, 0.08) * (1 - smoothstep(this.#dazed, 1.5, 2.3)), reel = dizzy * Math.sin(this.#dazed * 6);
    const { x: gx, z: gz } = this.#gone, turn = (gx < 0 ? -1 : 1) * back;

    const kneel = s.kneel.to(act?.kneel ?? 0, dt), beatOut = act ? act.pump * Math.sin(this.#acting * 15) * Math.exp(-this.#acting * 0.9) : 0;
    s.about.to((this.toCamera ? 2.7 : 0) + (dance?.turn ?? 0), dt);
    const mood = act ? act.drop + beatOut * 0.025 : playing ? 0.15 : 0.03;
    const drop = s.drop.to(mood + dizzy * (0.07 + 0.2 * (1 - smoothstep(this.#dazed, 0.08, 0.4))) + coil * 0.09 + hit * 0.03 + low * 0.3 - high * 0.1 + settle * 0.03 + lunge * 0.24 - sprint * 0.05 + (playing ? Math.sin(t * 6.3 + seed) * 0.012 * (1 - running) : 0), dt) + kneel * 0.4;
    const sway = Math.sin(t * (playing ? 2.1 : 1.1) + seed) * (1 - running) * 0.028;
    s.shiftX.to(sway + leanX * 0.13 - coil * 0.1 + meetX + lunge * gx * 0.4, dt);
    s.shiftZ.to(leanZ * 0.13 - coil * 0.05 + meetZ + lunge * gz * 0.3, dt);
    if (dance) { // the weight goes over the standing foot, whichever way they face
      s.shiftX.to(dance.shift * Math.cos(s.about.x), dt);
      s.shiftZ.to(-dance.shift * Math.sin(s.about.x), dt);
    }
    s.yaw.to(Math.atan2(across, Math.abs(ahead) * (ahead < 0 ? 0.4 : 1) + 0.3) * 0.95 * sprint * (1 - coil) * (1 - hit) + coil * 0.5 - hit * 0.75 + turn * 0.9, dt);
    const heading = s.yaw.x + s.about.x, sin = Math.sin(heading), cos = Math.cos(heading), forward = across * sin + ahead * cos;
    s.roll.to(-(leanX * cos - leanZ * sin) * 0.2 * (1 - hit) - coil * 0.1 + hit * 0.36 + low * 0.25 + sway * 1.2 - lunge * gx * 0.34 + (dance?.roll ?? 0) + reel * 0.16, dt);
    s.pitch.to((playing ? 0.12 : 0.02) + clamp(forward * 0.022 + (leanX * sin + leanZ * cos) * 0.16, -0.16, 0.3) * (1 - hit), dt);
    const breath = Math.sin(t * (act ? 4.4 : playing ? 3.4 : 1.9) + seed) * (act ? 0.028 : 0.016); // out of breath after a rally
    s.bend.to((act ? act.bend + beatOut * 0.06 : playing ? 0.32 : 0.04) - settle * sprint * (playing ? 0.18 : 0) + coil * 0.1 - hit * 0.12 - high * 0.2 + breath + lunge * 0.3, dt);
    s.twist.to(-s.yaw.x * 0.5 * (1 - back) - coil * 0.25 + hit * 0.3 + turn * 0.45, dt);
    s.tilt.to(-s.roll.x * 0.75 * (1 - lunge) - hit * 0.3 - low * 0.35 - lunge * gx * 0.3, dt);

    this.#walk(dt, across, ahead, coil, hit, low, lunge, dance && danceAt(this.beat - from!));
    // 1 when the right foot is in front, -1 when the left is. The body sinks on each landing and rises between them.
    const beat = this.#cycle === null ? 0 : -Math.cos(this.#cycle * Math.PI * 2) * stride * (1 - hit);
    const bob = this.#cycle === null ? 0 : Math.cos((this.#cycle - 0.18) * Math.PI * 4) * 0.032 * stride;
    const [hips, spine, chest, neck, head] = this.#bones;
    hips.position.set(s.shiftX.x, HIP - drop - bob + this.#air, s.shiftZ.x);
    hips.rotation.set(s.pitch.x, heading - beat * 0.13, s.roll.x, 'YXZ');
    spine.rotation.set(s.bend.x * 0.45, s.twist.x * 0.4 + beat * 0.13, s.tilt.x * 0.45);
    chest.rotation.set(s.bend.x * 0.55 + breath, s.twist.x * 0.6 + beat * 0.2, s.tilt.x * 0.55);

    // Eyes on the ball; the head arrives a moment after it.
    const dx = (this.look.x - p.x) * this.#facing, dz = Math.max(0.6, (this.look.z - p.z) * this.#facing);
    const turned = s.yaw.x + s.twist.x, bowed = s.pitch.x + s.bend.x;
    s.headYaw.to(back > 0.05 ? turn * 1.05 : !act || serving ? clamp(Math.atan2(dx, dz) - turned, -1.15, 1.15) : act.look + act.shake * Math.sin(this.#acting * 5.2), dt);
    s.headPitch.to(!act || serving ? clamp(-Math.atan2(this.look.y - 1.55, Math.hypot(dx, dz)) - bowed, -0.85, 0.5) : act.nod, dt);
    neck.rotation.set(s.headPitch.x * 0.4, s.headYaw.x * 0.4 - beat * 0.2, -(s.tilt.x + s.roll.x) * 0.35);
    head.rotation.set(s.headPitch.x * 0.6, s.headYaw.x * 0.6, -(s.tilt.x + s.roll.x) * 0.35 + reel * 0.3);

    this.#tails.forEach((g, i) => g.rotation.set(0.1 + Math.min(0.9, running * 0.7 + hit * 0.8) + Math.sin(t * 2.7 + i + seed) * 0.05, 0, Math.sin(t * 1.9 + i * 2 + seed) * 0.05 - clamp(across * 0.07, -0.4, 0.4)));
    this.#feet.forEach((foot, i) => this.#placeLeg(foot, i));

    // Each arm swings against the leg on its own side, elbow bent while running, and both fly out for balance on a strike.
    for (const i of [0, 1]) {
      const side = i ? 1 : -1, [arm, elbow, hand] = this.#bones.slice(5 + i * 6, 8 + i * 6);
      const pump = side * beat, run = stride * (1 - hit) * (1 - coil);
      const late = lunge * (side * gx > -0.2 ? 1 : 0.35); // the near arm goes for the ball, the far one keeps the balance
      const pose: Arm = act ? act[i ? 'r' : 'l'] : playing ? [0.46 + sway * side, -0.5, -1.15, 0] : [0.2, 0.03, -0.24, 0];
      // On a low shot the far hand reaches down to the grass, as real players do.
      const out = lerp(pose[0], 0.16, run) + coil * (i ? 0.6 : 0.35) + hit * (i ? 0.95 : 0.6) + low * (i ? 0.3 : -0.5) + late * 0.75;
      const fore = lerp(pose[1], 0.05, run) + coil * (i ? 0.45 : -0.3) - hit * (i ? 0.35 : -0.25) + high * -0.6 - late * 0.35;
      const bend = lerp(pose[2], -1.55, run) + hit * (i ? 0.55 : 0.75) + beatOut * 0.35 + late * 0.8;
      arm.rotation.set(s.fore[i].to(fore, dt) + pump * 0.8, -side * s.inward[i].to(pose[3] * (1 - run), dt), side * s.out[i].to(out, dt), 'XZY');
      // As an arm goes up, the shoulder blade lifts and draws in; as it reaches forward, the shoulder follows.
      const { at, turn } = this.#rests[i], reach = new THREE.Vector3(0, -1, 0).applyQuaternion(arm.quaternion), up = smoothstep(reach.y, -0.75, 0.9), shoulder = this.#bones[SHOULDERS[i]];
      arm.position.set(at.x - side * up * 0.035, at.y + up * 0.075, at.z + clamp(reach.z, -0.5, 1) * 0.025);
      shoulder.position.copy(arm.position);
      shoulder.quaternion.slerpQuaternions(turn, arm.quaternion, 0.5);
      elbow.rotation.set(Math.min(-0.05, s.elbow[i].to(bend, dt) + pump * 0.3), 0, 0);
      hand.rotation.set(-0.12, 0, side * -0.1 - this.#vx * 0.01);
    }

    const shapes = this.#body.morphTargetInfluences!;
    shapes[0] = s.fist.to(act ? act.fist : playing ? 0.3 + stride * 0.35 : 0.25, dt);
    shapes[1] = clamp(s.shout.to(act ? act.shout : hit * 0.35, dt), 0, 1);

    // The loincloth trails behind the body and swings back.
    const trail = s.flap.to(clamp(-hit * 0.5 + this.#rise * 0.12 - running * 0.25 + Math.abs(beat) * 0.1, -0.8, 0.8), dt);
    this.#flaps.forEach((flap, i) => {
      const s2 = i ? 1 : -1;
      flap.rotation.set(-s.pitch.x - s2 * (0.1 + Math.min(drop, 0.25) * (i ? 1.5 : 0.7) + Math.abs(trail) * 0.6) + Math.sin(t * 2.3 + i * 2 + seed) * 0.03, 0, -s.roll.x * 0.8 - clamp(across * 0.09, -0.5, 0.5));
    });
  }

  /** Steps to keep balance while standing; a full running cycle (push off, heel up, reach, land) while moving. */
  #walk(dt: number, across: number, ahead: number, coil: number, hit: number, low: number, lunge: number, dance: Pose | null) {
    const { x: px, z: pz } = this.group.position, face = this.#facing, yaw = this.#s.yaw.x + this.#s.about.x, kneel = this.#s.kneel.x, sin = Math.sin(yaw), cos = Math.cos(yaw);
    const pace = Math.hypot(across, ahead), sprint = this.#s.stride.x, along = pace ? (across * sin + ahead * cos) / pace : 0;
    const stand = this.mood === 'play' ? 0.25 : 0.17;
    /** Where a foot belongs when the body has moved on for `later` seconds. */
    const home = (f: Foot, later: number) => {
      const w = f.side * (lerp(stand, 0.08, sprint) + (f.side > 0 ? coil * 0.05 + hit * 0.13 + low * 0.12 : low * 0.1));
      const stagger = (f.side > 0 ? 0.05 + hit * 0.14 : -0.05) * (1 - sprint) - kneel * 0.4;
      const reach = f.side * this.#gone.x > 0 ? lunge * 0.42 : 0; // a long step to the side of a lost ball
      return { x: px + face * (w * cos + stagger * sin + across * later + reach * this.#gone.x), z: pz + face * (-w * sin + stagger * cos + ahead * later + reach * this.#gone.z) };
    };
    const lift = (f: Foot, time: number) => Object.assign(f, { step: 0, time, fromX: f.x, fromZ: f.z, fromLift: f.lift, fromPoint: f.point });

    if (pace > 0.45) {
      // Side-steps are quick and short so the feet never cross; running steps are longer, with both feet off the ground between them.
      const steps = 1.9 + pace * 0.33 + (1 - Math.abs(along)) * 1.1, duty = lerp(0.6, 0.36, smoothstep(pace, 1, 4)), swingTime = ((1 - duty) * 2) / steps;
      if (this.#cycle === null) {
        // The foot already in the air goes on; otherwise the one nearer to where the body is going moves first.
        const reach = this.#feet.map((f) => (f.x - px) * face * across + (f.z - pz) * face * ahead + (f.step < 1 ? 99 : 0));
        const first = reach[0] > reach[1] ? 0 : 1, at = duty + Math.min(0.99, this.#feet[first].step % 1) * (1 - duty);
        this.#cycle = (at + first * 0.5) % 1;
      } else this.#cycle = (this.#cycle + (dt * steps) / 2) % 1;
      this.#feet.forEach((f, i) => {
        const at = (this.#cycle! + i * 0.5) % 1;
        if (at < duty) {
          // On the ground: planted. As the body passes over it, the heel comes up and the toes push off.
          f.step = 1;
          const behind = ((px - f.x) * face * across + (pz - f.z) * face * ahead) / pace;
          f.point = smoothstep(behind, 0.12, 0.6) * 0.85 * Math.max(0, along);
          f.lift = Math.sin(f.point) * 0.13;
          return;
        }
        if (f.step >= 1) lift(f, swingTime);
        f.step = Math.min(0.999, (at - duty) / (1 - duty));
        const h = home(f, (1 - f.step) * swingTime + (duty / steps) * 0.9), ease = smoothstep(f.step, 0, 1);
        f.x = lerp(f.fromX, h.x, ease);
        f.z = lerp(f.fromZ, h.z, ease);
        f.lift = f.fromLift * (1 - ease) + Math.sin(f.step ** 0.75 * Math.PI) * (0.05 + pace * 0.065 * Math.max(0.15, along));
        f.point = lerp(lerp(f.fromPoint, 1.05 * Math.max(0, along) * sprint, smoothstep(f.step, 0, 0.35)), -0.18 * sprint, smoothstep(f.step, 0.35, 0.95));
      });
      return;
    }

    this.#cycle = null;
    if (dance) {
      for (const f of this.#feet) {
        if (f.side !== dance.foot || !dance.step) { f.step = 1; f.lift = f.point = 0; continue; }
        if (f.step >= 1) lift(f, 1);
        f.step = Math.min(0.999, dance.step);
        const h = home(f, 0), ease = smoothstep(f.step, 0, 1);
        f.x = lerp(f.fromX, h.x, ease);
        f.z = lerp(f.fromZ, h.z, ease);
        f.lift = Math.sin(f.step ** 1.3 * Math.PI) * 0.2; // up slowly, down hard
        f.point = Math.sin(f.step * Math.PI) * 0.4;
      }
      return;
    }
    const off = this.#feet.map((f) => { const h = home(f, 0.1); return Math.hypot(h.x - f.x, h.z - f.z); });
    const next = off[0] > off[1] ? 0 : 1;
    if (this.#feet[next].step >= 1 && off[next] > 0.08 && this.#feet[1 - next].step > 0.95) lift(this.#feet[next], 0.28 * (hit > 0.05 || lunge > 0.05 ? 0.55 : 1));
    for (const f of this.#feet) {
      if (f.step >= 1) {
        // On the knees the feet lie behind, toes back.
        f.point = smoothstep(((px - f.x) * sin + (pz - f.z) * cos) * face, 0.15, 0.4) * kneel * 1.4;
        f.lift = 0.02 * kneel;
        continue;
      }
      f.step = Math.min(1, f.step + dt / f.time);
      const h = home(f, 0.1), ease = smoothstep(f.step, 0, 1);
      f.x = lerp(f.fromX, h.x, ease);
      f.z = lerp(f.fromZ, h.z, ease);
      f.lift = f.fromLift * (1 - ease) + Math.sin(f.step * Math.PI) * 0.06;
      f.point = f.fromPoint * (1 - ease) + Math.sin(f.step * Math.PI * 2) * 0.25;
    }
  }

  /** Bends hip and knee so the foot stands exactly where it should. */
  #placeLeg(foot: Foot, i: number) {
    const [leg, knee, sole] = this.#bones.slice(8 + i * 6, 11 + i * 6), hips = this.#bones[0];
    const turn = this.#s.yaw.x + this.#s.about.x + foot.side * lerp(0.3, 0.06, this.#s.stride.x);
    const top = leg.position.clone().applyQuaternion(hips.quaternion).add(hips.position);
    const down = new THREE.Vector3((foot.x - this.group.position.x) * this.#facing, ANKLE + foot.lift + this.#air * 0.85, (foot.z - this.group.position.z) * this.#facing).sub(top);
    const length = clamp(down.length(), 0.3, THIGH + SHIN - 0.004);
    down.normalize();
    const front = new THREE.Vector3(Math.sin(turn), 0, Math.cos(turn));
    const bendAt = Math.acos(clamp((THIGH ** 2 + length ** 2 - SHIN ** 2) / (2 * THIGH * length), -1, 1));
    const side = new THREE.Vector3().crossVectors(front, down).normalize();
    const thigh = down.clone().applyAxisAngle(side, -bendAt);
    const shin = down.clone().multiplyScalar(length).addScaledVector(thigh, -THIGH).normalize();
    const aim = (direction: THREE.Vector3) => {
      const y = direction.clone().negate(), z = new THREE.Vector3().crossVectors(side, y).normalize();
      return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(y, z), y, z));
    };
    const legQ = aim(thigh), kneeQ = aim(shin);
    leg.quaternion.copy(hips.quaternion).invert().multiply(legQ);
    knee.quaternion.copy(legQ).invert().multiply(kneeQ);
    const point = foot.point + this.#air * 2.5;
    const flat = new THREE.Quaternion().setFromAxisAngle(UP, turn).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), point));
    sole.quaternion.copy(kneeQ).invert().multiply(flat);
  }
}
