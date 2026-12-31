// The scenery: the plaza below El Castillo at Xunantunich, in Cayo, Belize. The ring walls are imagined. The other places are in plaza.ts and altunha.ts.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { crowd } from './crowd.ts';
import { fuse } from './fuse.ts';
import { sponsor } from './brand.ts';
import { altunha } from './altunha.ts';
import { age, plaza, ruin } from './plaza.ts';
import { RING_X, RING_Y } from '../shared/rules.ts';

export const TAU = Math.PI * 2;

/** Each player's own choice; it never affects the ball. */
import type { Place, Time } from '../shared/rules.ts';

/** Shader inputs shared by the whole scene. Day is evening and night both at 0. */
const clock = { value: 0 }, evening = { value: 0 }, night = { value: 0 };

/** Random numbers in a small picture. One look-up gives smooth noise that costs phones a tenth of working it out. */
const grain = { value: (() => {
  const N = 256, part = (v: number) => v - Math.floor(v), cells = new Uint8Array(N * N);
  for (let i = 0; i < N * N; i++) {
    const a = part((((i % N) + 128) % N - 128) * 0.1031), b = part(((Math.floor(i / N) + 128) % N - 128) * 0.113), d = a * (b + 33.33) + b * (a + 33.33);
    cells[i] = part((a + d + b + d) * (a + d) * 7.13) * 255;
  }
  const t = new THREE.DataTexture(cells, N, N, THREE.RedFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
})() };

// A torch adds nothing beyond its reach, so skip its share of the work there.
{
  const all = THREE.ShaderChunk.lights_fragment_begin, at = all.indexOf('NUM_POINT_LIGHTS'), call = all.indexOf('RE_Direct( directLight', at);
  if (call > 0) THREE.ShaderChunk.lights_fragment_begin = `${all.slice(0, call)}if ( directLight.visible ) ${all.slice(call)}`;
}

const NOISE = `
  uniform sampler2D grain;
  float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return texture2D(grain, (i + f + .5) / 256.).r; }
  /** Wind, 0 to about 1.2: gusts that travel across the place from left to right, with calm between them. */
  float gust(vec2 p) { return .25 + smoothstep(.3, .8, noise(p * .045 - vec2(time * .16, time * .03))); }
  /** Bare earth, 0 to 1: scattered patches, and where feet wear the grass away: around the players and along the walls. */
  float worn(vec2 p) {
    vec2 q = vec2(p.x * .5, abs(p.y) - 8.5);
    float feet = exp(-dot(q, q) * .45), wall = (1. - smoothstep(0., 1.1, abs(abs(p.x) - 3.5))) * (1. - step(5.4, abs(p.y)));
    return smoothstep(.62, .92, noise(p * .5 + 3.) * .55 + noise(p * 2.3) * .3 + noise(p * 7.) * .15 + feet * .2 + wall * .16);
  }
`;

/** Adds GLSL to a standard material: `move` edits vertex `transformed`, `tint` edits `diffuseColor`. */
export function extend<M extends THREE.Material>(material: M, { move = '', tint = '' }: { move?: string; tint?: string }): M {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.time = clock;
    shader.uniforms.grain = grain;
    shader.vertexShader = 'uniform float time; varying vec3 wPos; varying vec3 wNormal;\n' + NOISE + shader.vertexShader
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        ${move}
        vec4 wp = vec4(transformed, 1.); vec3 wn = normal;
        #ifdef USE_INSTANCING
          wp = instanceMatrix * wp; wn = mat3(instanceMatrix) * wn;
        #endif
        wPos = (modelMatrix * wp).xyz; wNormal = mat3(modelMatrix) * wn;`);
    shader.fragmentShader = 'uniform float time; varying vec3 wPos; varying vec3 wNormal;\n' + NOISE + shader.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        {${tint}}`);
  };
  material.customProgramCacheKey = () => move + tint;
  return material;
}

export const CLOUD_SHADE = 'diffuseColor.rgb *= 1. - .34 * smoothstep(.45, .75, noise(wPos.xz * .045 + vec2(time * .03, time * .012)));';
const WEATHERED = `
  vec2 face = abs(normalize(wNormal).x) > .6 ? wPos.zy : wPos.xy;
  float big = noise(face * .24) * .6 + noise(face * .7 + 5.) * .4;
  float streak = noise(vec2(face.x * 1.6, wPos.y * .16)) * .7 + noise(vec2(face.x * 5., wPos.y * .5)) * .3;
  float up = smoothstep(.5, .9, normalize(wNormal).y);
  diffuseColor.rgb *= mix(.72, 1.25, big) * mix(1., .56, smoothstep(.48, .8, streak) * (1. - up));
  float moss = smoothstep(.42, .72, noise(wPos.xz * 1.1 + wPos.y * .9)) * (.1 + up * .6);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.15, .2, .06), moss);
  diffuseColor.rgb *= mix(.5, 1., smoothstep(-.1, 1., wPos.y));
` + CLOUD_SHADE;
/** Colour shared by the lawn and the blades on it, so the two blend: lush and dry areas, and shade under the trees. */
const TURF = `
  float a = noise(wPos.xz * .13), b = noise(wPos.xz * .6 + 9.), dry = smoothstep(.45, .85, noise(wPos.xz * .27 + 20.) * .7 + b * .3);
  diffuseColor.rgb *= mix(vec3(.7, .78, .66), vec3(1.2, 1.12, .95), a * .6 + b * .4);
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.5, 1.16, .8), dry * .4);
  diffuseColor.rgb *= 1. - .5 * smoothstep(15., 23., abs(wPos.x) + noise(wPos.xz * .4) * 4.);
` + CLOUD_SHADE;
const GROUND = `
  // The same picture again at another size hides that it repeats.
  diffuseColor.rgb *= mix(vec3(1.), texture2D(map, vMapUv * .173 + .3).rgb * 7.5, .4);
` + TURF + `
  vec3 earth = vec3(.27, .185, .1) * (.65 + .7 * noise(wPos.xz * 9.)) * (.8 + .4 * noise(wPos.xz * 38.));
  float litter = smoothstep(16., 24., abs(wPos.x)) * .6;
  diffuseColor.rgb = mix(diffuseColor.rgb, earth, max(worn(wPos.xz) * .85, litter * noise(wPos.xz * 1.7)));
`;

// Fixed seed, so the jungle looks the same on every phone.
let seed = 7;
export const rnd = () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 2 ** 32;
};
export const between = (a: number, b: number) => a + rnd() * (b - a);

/** `fine` draws the same picture with that many times the detail each way. */
export function canvasTexture(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void, color = true, fine = 1) {
  const canvas = document.createElement('canvas');
  canvas.width = w * fine;
  canvas.height = h * fine;
  const c = canvas.getContext('2d')!;
  c.scale(fine, fine);
  draw(c);
  const t = new THREE.CanvasTexture(canvas);
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

export function speckle(c: CanvasRenderingContext2D, size: number, n: number, dark: string, light: string) {
  for (let i = 0; i < n; i++) {
    c.fillStyle = rnd() < 0.5 ? dark : light;
    c.globalAlpha = between(0.03, 0.16);
    const r = between(1, 9);
    c.beginPath();
    c.ellipse(rnd() * size, rnd() * size, r, r * between(0.4, 1), rnd() * 3, 0, TAU);
    c.fill();
  }
  c.globalAlpha = 1;
}

/** Real stone from a photo of El Castillo, for the walls. */
const stonePhoto = await new THREE.ImageLoader().loadAsync('/stone.webp');

/** Weathered limestone laid in thin uneven courses: one canvas in colour, one as a height map, with the stones in the same places. */
export function masonry() {
  const S = 1024;
  type Block = { x: number; y: number; w: number; h: number; tone: number; corners: [number, number][]; from: [number, number] };
  const stones: Block[] = [];
  for (let y = 0; y < S;) {
    let h = Math.round(between(30, 62));
    if (S - y - h < 30) h = S - y;
    for (let x = 0; x < S;) {
      let w = Math.round(h * between(0.9, 2.9));
      if (S - x - w < 34) w = S - x;
      // Here and there two thin stones fill the course, as in the real walls.
      const cut = rnd() < 0.16 ? Math.round(h * between(0.45, 0.65)) : h;
      for (const [top, tall] of cut < h ? [[y, cut], [y + cut, h - cut]] : [[y, h]]) {
        const off = () => between(0.5, 4.5), tone = rnd();
        const corners: [number, number][] = [
          [off(), off()], [w * between(0.35, 0.65), between(0, 2.5)], [w - off(), off()], [w - between(0, 2.5), tall * between(0.35, 0.65)],
          [w - off(), tall - off()], [w * between(0.35, 0.65), tall - between(0, 2.5)], [off(), tall - off()], [between(0, 2.5), tall * between(0.35, 0.65)],
        ];
        stones.push({ x, y: top, w, h: tall, tone, corners, from: [rnd(), rnd()] });
      }
      x += w;
    }
    y += h;
  }
  const paint = (color: boolean) => canvasTexture(S, S, (c) => {
    c.fillStyle = color ? '#6f6a5e' : '#3a3a3a'; // old lime mortar and dirt
    c.fillRect(0, 0, S, S);
    speckle(c, S, 2600, color ? '#3b382f' : '#111', color ? '#a39c8a' : '#777');
    for (const { x, y, w, h, tone, corners, from } of stones) {
      const sw = w * 0.7, sh = h * 0.7;
      const face = () => c.drawImage(stonePhoto, from[0] * (stonePhoto.width - sw), from[1] * (stonePhoto.height - sh), sw, sh, 0, 0, w, h);
      c.save();
      c.translate(x, y);
      c.beginPath();
      corners.forEach(([a, b], i) => (i ? c.lineTo(a, b) : c.moveTo(a, b)));
      c.closePath();
      if (color) {
        // Each stone is its own piece of the photo, bleached or stained differently from its neighbours.
        c.clip();
        face();
        c.fillStyle = tone < 0.4 ? `rgb(48 45 38 / ${(0.4 - tone) * 0.9})` : `rgb(232 224 205 / ${(tone - 0.4) * 0.75})`;
        c.fillRect(0, 0, w, h);
        // Worn edges: light above, shade below.
        const g = c.createLinearGradient(0, 0, 0, h);
        g.addColorStop(0, 'rgb(255 250 235 / .2)'); g.addColorStop(0.3, 'transparent'); g.addColorStop(0.75, 'transparent'); g.addColorStop(1, 'rgb(20 18 12 / .38)');
        c.fillStyle = g;
        c.fillRect(0, 0, w, h);
      } else {
        // Every stone sits a little further in or out, and leans; its broken face comes from the photo.
        const g = c.createLinearGradient(0, 0, w * between(-0.4, 0.4), h), level = 45 + tone * 32;
        g.addColorStop(0, `hsl(0 0% ${level + between(0, 14)}%)`); g.addColorStop(1, `hsl(0 0% ${level - between(0, 14)}%)`);
        c.fillStyle = g;
        c.fill();
        c.clip();
        c.globalAlpha = 0.4;
        face();
      }
      c.restore();
    }
    speckle(c, S, color ? 1800 : 3000, color ? '#2f2d26' : '#000', color ? '#efe9d9' : '#fff');
  }, color);
  const map = paint(true);
  const bumpMap = paint(false);
  map.repeat.setScalar(0.25);
  bumpMap.repeat.setScalar(0.25);
  seed = 839964555; // the jungle and everything after it was arranged from this number
  return { map, bumpMap };
}

function sky() {
  return new THREE.Mesh(
    new THREE.SphereGeometry(300, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: { time: clock, evening, night, grain },
      vertexShader: 'varying vec3 dir; void main() { dir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `
        varying vec3 dir; uniform float time, evening, night;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        uniform sampler2D grain;
        float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return texture2D(grain, (i + f + .5) / 256.).r; }
        float fbm(vec2 p) { return noise(p) * .5 + noise(p * 2.1) * .26 + noise(p * 4.3) * .14 + noise(p * 9.) * .07 + noise(p * 19.) * .03; }
        void main() {
          vec3 d = normalize(dir);
          float h = max(d.y, 0.);
          vec3 c = mix(vec3(.62, .74, .86), vec3(.16, .36, .72), smoothstep(0., .6, h));
          // Sunset: orange at the horizon, through mauve to deep blue, with the sun low on the left.
          float s = max(dot(d, normalize(vec3(-.6, .13, -1.))), 0.);
          vec3 dusk = mix(vec3(1., .5, .2), vec3(.62, .27, .34), smoothstep(0., .4, h));
          dusk = mix(dusk, vec3(.11, .15, .36), smoothstep(.3, .85, h));
          dusk += vec3(1., .5, .18) * (pow(s, 10.) * .5 + pow(s, 700.) * 4.);
          c = mix(c, dusk, evening);
          c = mix(c, mix(vec3(.05, .08, .17), vec3(.008, .014, .05), smoothstep(0., .5, h)), night);
          // Stars, one per cell, each twinkling at its own pace.
          vec2 sp = vec2(atan(d.x, -d.z), d.y) * 55.;
          vec2 cell = floor(sp);
          float seed = hash(cell);
          float star = smoothstep(.14, 0., length(fract(sp) - .3 - .4 * vec2(seed, fract(seed * 17.))));
          c += star * step(.72, seed) * (.6 + .4 * sin(time * (1.5 + seed * 3.) + seed * 60.)) * smoothstep(.04, .25, h) * night;
          // Moon with a soft halo.
          vec3 moonDir = normalize(vec3(-.17, .53, -1.));
          float m = length(d - moonDir);
          float seas = noise((d.xy - moonDir.xy) * 55.) * .28;
          c += (vec3(1.5, 1.45, 1.25) * (1. - seas) * smoothstep(.047, .043, m) + vec3(.25, .3, .42) * exp(-m * 9.)) * night;
          vec2 p = d.xz / (h + .22) * 1.5 + vec2(3.1, 1.7) + vec2(.026, .009) * time;
          float n = fbm(p);
          float cloud = smoothstep(.4, .56, n);
          // Thick middles are grey underneath; edges catch the light.
          float shade = smoothstep(.48, .78, fbm(p + vec2(.05, .16)));
          vec3 puff = mix(vec3(.93, .94, .95), vec3(.47, .5, .56), shade);
          puff = mix(puff, mix(vec3(1.05, .43, .2), vec3(.33, .17, .27), shade) + vec3(.5, .22, .08) * pow(s, 6.), evening);
          puff = mix(puff, vec3(.07, .085, .13) + vec3(.2, .22, .28) * exp(-m * 3.5) * (1. - shade), night);
          c = mix(c, puff, cloud * mix(.95, .8, night));
          gl_FragColor = vec4(c, 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }),
  );
}

/** The carved serpent ring, from a photo of a real one: both faces, a black rim and the bore. */
export function serpentRing() {
  const HOLE = 0.36, RIM = 0.82, DEEP = 0.15;
  const map = new THREE.TextureLoader().load('/ring.jpg');
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.anisotropy = 8;
  map.offset.x = -0.25; // the two heads meet at the top
  const face = new THREE.MeshStandardMaterial({ map, bumpMap: map, bumpScale: 4, roughness: 0.42 });
  const black = new THREE.MeshStandardMaterial({ color: '#15110f', roughness: 0.35, side: THREE.DoubleSide });
  const flat = new THREE.RingGeometry(HOLE, RIM, 72, 1);
  const { position: p, uv } = flat.attributes;
  for (let i = 0; i < p.count; i++) uv.setXY(i, (i % 73) / 72, i < 73 ? 0 : 1);
  const ring = new THREE.Group();
  for (const turn of [0, Math.PI]) ring.add(new THREE.Mesh(flat.clone().translate(0, 0, DEEP).rotateY(turn), face));
  const round = (r: number) => new THREE.CylinderGeometry(r, r, DEEP * 2, 72, 1, true).rotateX(Math.PI / 2);
  const lip = (r: number, z: number) => new THREE.TorusGeometry(r, 0.024, 12, 96).translate(0, 0, z);
  ring.add(new THREE.Mesh(mergeGeometries([round(HOLE), round(RIM), ...[-DEEP, DEEP].flatMap((z) => [lip(HOLE, z), lip(RIM, z)])]), black));
  return ring;
}

function court(stone: THREE.Material, carved: THREE.Material) {
  const group = new THREE.Group();
  const parts: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    // Low bench, sloping playing face, then an upright wall holding the ring.
    const profile = new THREE.Shape([[3.7, 0], [3.7, 0.35], [4.2, 0.42], [4.45, 0.9], [4.75, 1.5], [4.75, 2], [4.75, 2.5], [4.75, 3], [4.75, 3.5], [4.75, 3.9], [4.75, 4.3], [6.6, 4.3], [6.6, 3.7], [6.6, 3], [6.6, 2], [6.6, 1], [6.6, 0]]
      .map(([x, y]) => new THREE.Vector2(x * side, y)));
    parts.push(age(new THREE.ExtrudeGeometry(profile, { depth: 9, steps: 20, bevelEnabled: false }).translate(0, 0, -4.5), 0.06));
    parts.push(ruin(side * 5.7, 0, 2.15, 0.26, 9.3, 0.5, 0.3, 0.07, 4.26));
    for (const z of [-2.7, 2.7]) parts.push(ruin(side * 4.72, z, 0.16, 0.9, 1.1, 0.1, 0.3, 0.04, 2.4));
    // Ruined steps down the outside of the wall.
    for (let i = 0; i < 4; i++) parts.push(ruin(side * (7.1 + i), 0, 1, 3.4 - i * 0.9, 8.6 - i * 0.7, 0.22, 0.4, 0.09));
  }
  const walls = new THREE.Mesh(mergeGeometries(parts), stone);
  walls.castShadow = walls.receiveShadow = true;
  group.add(walls);

  for (const side of [-1, 1]) {
    const ring = serpentRing();
    ring.add(new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.42, 0.24).translate(side * 1, 0, 0), carved));
    ring.position.set(side * RING_X, RING_Y, 0);
    ring.traverse((o) => { o.castShadow = o.receiveShadow = true; });
    group.add(ring);
  }
  return group;
}

function lawn() {
  const group = new THREE.Group();
  const flat = (geometry: THREE.BufferGeometry, material: THREE.Material, y: number, z = 0) => {
    const m = new THREE.Mesh(geometry, material);
    m.rotation.x = -Math.PI / 2;
    m.position.set(0, y, z);
    m.receiveShadow = true;
    group.add(m);
  };
  const grass = canvasTexture(1024, 1024, (c) => {
    c.fillStyle = '#48512a';
    c.fillRect(0, 0, 1024, 1024);
    speckle(c, 1024, 2500, '#36401c', '#667038');
    // Short blades in layers, dark ones deep down and light ones on top; drawn past the edges so the picture tiles.
    for (let i = 0; i < 46000; i++) {
      const x = rnd() * 1024, y = rnd() * 1024, high = i / 46000, straw = rnd() < 0.09, dx = between(-9, 9), dy = between(-14, 8);
      c.strokeStyle = straw ? `hsl(${between(42, 54)} 38% ${between(34, 56)}% / .6)` : `hsl(${between(76, 98)} ${between(34, 52)}% ${between(17, 25) + high * between(6, 20)}% / .75)`;
      c.lineWidth = between(1, 2.4);
      for (const [ox, oy] of [[0, 0], [x < 12 ? 1024 : x > 1012 ? -1024 : 0, y < 16 ? 1024 : y > 1008 ? -1024 : 0]]) {
        c.beginPath();
        c.moveTo(x + ox, y + oy);
        c.quadraticCurveTo(x + ox + dx * 0.2, y + oy + dy * 0.7, x + ox + dx, y + oy + dy);
        c.stroke();
      }
    }
  });
  grass.repeat.set(70, 70);
  const ground = extend(new THREE.MeshStandardMaterial({ map: grass, bumpMap: grass, bumpScale: 4, roughness: 1 }), { tint: GROUND });
  flat(new THREE.PlaneGeometry(320, 320), ground, 0);
  // Real blades around the players, all in one draw call. Each bends in two parts and comes to a point.
  const blades: number[] = [], bend: number[] = [];
  for (let i = 0; i < 7; i++) {
    const a = rnd() * TAU, x = between(-0.13, 0.13), z = between(-0.13, 0.13), w = between(0.005, 0.009), h = between(0.05, 0.13), lean = between(0.015, 0.08);
    const at = (side: number, up: number, out: number) => blades.push(x + Math.cos(a) * w * side - Math.sin(a) * lean * out, h * up, z + Math.sin(a) * w * side + Math.cos(a) * lean * out);
    const n = i * 5;
    at(-1, 0, 0); at(1, 0, 0); at(-0.75, 0.6, 0.3); at(0.75, 0.6, 0.3); at(0, 1, 1);
    bend.push(n, n + 1, n + 2, n + 1, n + 3, n + 2, n + 2, n + 3, n + 4);
  }
  const tuft = new THREE.BufferGeometry();
  tuft.setAttribute('position', new THREE.Float32BufferAttribute(blades, 3));
  // Upward normals light the blades exactly like the lawn beneath them.
  tuft.setAttribute('normal', new THREE.Float32BufferAttribute(blades.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  tuft.setIndex(bend);
  const COUNT = 16000;
  const blade = extend(new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.85 }), {
    move: `float px = instanceMatrix[3][0], pz = instanceMatrix[3][2];
      transformed.x += position.y * gust(vec2(px, pz)) * (.35 + .35 * sin(time * 1.5 + px * .5 + pz * .35) + .18 * sin(time * 4.3 + px * 3.));
      transformed.y *= (1. - worn(vec2(px, pz))) * (.55 + .9 * noise(vec2(px, pz) * .9));`,
    // Dark at the root, and sunlight glowing through the tips.
    tint: TURF + 'float up = clamp(wPos.y / .1, 0., 1.); diffuseColor.rgb *= mix(vec3(.6), vec3(1.25, 1.25, .95), up);',
  });
  const turf = new THREE.InstancedMesh(tuft, blade, COUNT);
  const o = new THREE.Object3D();
  const tint = new THREE.Color();
  const depths = Array.from({ length: COUNT * 2 }, () => rnd() ** 1.6).sort((a, b) => a - b + (rnd() - 0.5) * 0.1);
  for (let i = 0, tries = 0; i < COUNT;) {
    const x = between(-13, 13), z = 14 - 34 * depths[Math.floor(tries / 1.25)]; // thicker near the camera
    tries++;
    const inWall = Math.abs(x) > 3.6 && Math.abs(x) < 11 && Math.abs(z) < 4.7;
    const onMarker = [-5.5, 5.5].some((m) => Math.hypot(x, z - m) < 0.62) || (Math.abs(x) < 2.7 && Math.abs(z) < 1.9 && rnd() < 0.7); // thin grass over the logo
    if (inWall || onMarker) continue;
    o.position.set(x, 0, z);
    o.rotation.y = rnd() * TAU;
    o.scale.set(1, between(0.6, 1.3) * THREE.MathUtils.clamp((z + 20) / 16, 0.15, 1), 1); // sinks into the lawn with distance
    o.updateMatrix();
    turf.setMatrixAt(i, o.matrix);
    turf.setColorAt(i++, rnd() < 0.05 ? tint.setHSL(0.14, 0.35, between(0.28, 0.38)) : tint.setHSL(between(0.21, 0.27), between(0.36, 0.52), between(0.17, 0.27)));
  }
  turf.receiveShadow = true;
  turf.name = 'blades';
  group.add(turf);

  // Fallen leaves, thick below the trees and only a few on the court.
  const leaf = new THREE.PlaneGeometry(0.13, 0.06, 2, 1).rotateX(-Math.PI / 2);
  leaf.attributes.position.setY(1, 0.025).setY(4, 0.025);
  const fallen = new THREE.InstancedMesh(leaf, new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.8 }), 520);
  for (let i = 0; i < 520; i++) {
    const x = (rnd() < 0.5 ? -1 : 1) * (i < 60 ? between(0, 3.4) : between(11, 24));
    o.position.set(x, 0.03, between(-24, 13));
    o.rotation.set(between(-0.3, 0.3), rnd() * TAU, between(-0.3, 0.3));
    o.scale.setScalar(between(0.6, 1.3));
    o.updateMatrix();
    fallen.setMatrixAt(i, o.matrix);
    fallen.setColorAt(i, tint.setHSL(between(0.05, 0.12), between(0.4, 0.65), between(0.16, 0.36)));
  }
  fallen.receiveShadow = true;
  group.add(fallen);

  const marker = canvasTexture(256, 256, (c) => {
    c.translate(128, 128);
    c.fillStyle = '#a8a18f';
    c.arc(0, 0, 126, 0, TAU);
    c.fill();
    c.strokeStyle = '#514d43';
    c.lineWidth = 7;
    for (const r of [116, 84, 34]) { c.beginPath(); c.arc(0, 0, r, 0, TAU); c.stroke(); }
    for (let i = 0; i < 16; i++) { c.rotate(TAU / 16); c.strokeRect(92, -9, 16, 18); }
    c.fillStyle = '#8d4a35';
    for (let i = 0; i < 4; i++) { c.rotate(TAU / 4); c.beginPath(); c.moveTo(40, 0); c.lineTo(76, -20); c.lineTo(76, 20); c.fill(); }
  }, true, 2);
  const markerMaterial = new THREE.MeshStandardMaterial({ map: marker, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  for (const z of [-5.5, 5.5]) flat(new THREE.CircleGeometry(0.55, 64), markerMaterial, 0.02, z); // the middle has the sponsor's logo

  return {
    group,
    /** The lawn of the plaza is a lighter, yellower green. */
    lush(on: boolean) { for (const m of [ground, blade]) m.color.setRGB(on ? 1.62 : 1, on ? 1.42 : 1, 1); },
    /** More blades, for where the first place has its walls. */
    patch() {
      const extra = new THREE.InstancedMesh(tuft, blade, 2600);
      for (let i = 0; i < 2600; i++) {
        o.position.set((i % 2 ? 1 : -1) * between(3.6, 10.6), 0, between(-4.7, 4.7));
        o.rotation.set(0, rnd() * TAU, 0);
        o.scale.set(1, between(0.6, 1.3), 1);
        o.updateMatrix();
        extra.setMatrixAt(i, o.matrix);
        extra.setColorAt(i, tint.setHSL(between(0.21, 0.27), between(0.36, 0.52), between(0.17, 0.27)));
      }
      extra.receiveShadow = true;
      return extra;
    },
  };
}

/** A photo with its sky cut away, so the moving sky shows behind it. `W` and `H` are metres; `TREES` is a part of the photo that is only trees; with `onlyTrees` nothing else is shown. */
export function backdrop(file: string, W: number, H: number, TREES: [number, number], onlyTrees = false) {
  const map = new THREE.TextureLoader().load(file);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const piece = (x: number, z: number, from: number, to: number) => {
    const g = new THREE.PlaneGeometry(Math.abs(to - from) * W, H).translate(x, H / 2 - 0.2, z);
    const { uv } = g.attributes;
    for (let i = 0; i < uv.count; i++) uv.setX(i, from + (to - from) * uv.getX(i));
    return g;
  };
  // The trees carry on to both sides, overlapping behind the soft edge of the photo. Farthest first, so edges blend.
  const [a, b] = TREES, step = (b - a) * W - 2;
  const shape = mergeGeometries(onlyTrees ? [-5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5].map((i) => piece(i * (step + 2), 0, ...(i % 2 ? [b, a] : [a, b]) as [number, number])) : [
    ...[1, 0].flatMap((i) => [-1, 1].map((s) => piece(s * (W / 2 - 3 + step * (i + 0.5)), -i - 1, ...((s > 0) === (i > 0) ? [b, a] : [a, b]) as [number, number]))),
    piece(0.15, 0, 0, 1),
  ]);
  // Lean the light catch upwards, as the real slopes and steps do.
  shape.setAttribute('normal', new THREE.Float32BufferAttribute(Array.from({ length: shape.attributes.position.count }, () => [0, 0.45, 0.89]).flat(), 3));
  const photo = new THREE.Mesh(shape, extend(new THREE.MeshStandardMaterial({ map, color: '#d2d2d2', transparent: true, alphaTest: 0.02, roughness: 1 }), {
    // The trees in the photo stir in the same gusts; stone, which is not green, stays still.
    tint: 'float leafy = smoothstep(.0, .05, sampledDiffuseColor.g - sampledDiffuseColor.r * .93) * gust(wPos.xy); vec2 stir = vec2(sin(time * 1.7 + wPos.x * .9 + wPos.y * 1.3) + .5 * sin(time * 3.9 + wPos.x * 3.1), .5 * sin(time * 2.3 + wPos.x * 1.7 - wPos.y)) * leafy * .0016; diffuseColor = vec4(diffuse, opacity) * texture2D(map, vMapUv + stir); diffuseColor.rgb *= 1.08 - .3 * smoothstep(.45, .75, noise(wPos.xy * .05 + vec2(time * .03, time * .012)));',
  }));
  photo.position.z = -42;
  return photo;
}

/** El Castillo and the trees beside it. */
function temple(material: Stone) {
  const photo = backdrop('/castillo.webp', 61, 24.2, [0.04, 0.3]);
  // The low ruin at the edge of the plaza.
  const tiers: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 9; i++) tiers.push(ruin(between(-0.15, 0.15), 0, 13 - i * 1.3, 0.6, 15 - i * 1.4, 0.25, 0.6, 0.1, i * 0.55));
  const low = new THREE.Mesh(mergeGeometries(tiers), material('#a9a69b', 0.45));
  low.position.set(-23, 0, -19);
  const both = new THREE.Group();
  both.add(photo, low);
  return both;
}

function leafCards() {
  const leaves = canvasTexture(1024, 1024, (c) => {
    // A trace of green everywhere, so leaf edges never blend towards black.
    c.fillStyle = 'rgb(62 78 30 / .02)';
    c.fillRect(0, 0, 1024, 1024);
    // Twigs growing out from the middle, each lined with pointed leaves. Later twigs are nearer and lighter.
    for (let i = 0; i < 46; i++) {
      const way = rnd() * TAU, from = between(0, 190), long = between(170, 290), curl = between(-0.9, 0.9), near = i / 46;
      c.save();
      c.translate(512 + Math.cos(way) * from, 512 + Math.sin(way) * from);
      c.rotate(way + between(-0.5, 0.5));
      c.strokeStyle = '#4a3f26';
      c.lineWidth = 4;
      c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(long * 0.6, 0, long, curl * 60); c.stroke();
      for (let t = 0.12; t <= 1; t += 0.075) {
        for (const side of [-1, 1]) {
          const size = between(38, 58) * (1.1 - t * 0.35), light = between(13, 22) + near * between(6, 17);
          c.save();
          c.translate(long * t, curl * 60 * t * t);
          c.rotate(side * between(0.55, 1.05) + curl * t * 0.4);
          const g = c.createLinearGradient(0, -size * 0.2, 0, size * 0.2), hue = between(70, 100), full = between(30, 48);
          g.addColorStop(0, `hsl(${hue} ${full}% ${light + 7}%)`);
          g.addColorStop(0.5, `hsl(${hue} ${full}% ${light}%)`);
          g.addColorStop(1, `hsl(${hue + 6} ${full}% ${light - 4}%)`);
          c.fillStyle = g;
          c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(size * 0.45, -size * 0.34, size, 0); c.quadraticCurveTo(size * 0.45, size * 0.34, 0, 0); c.fill();
          c.strokeStyle = `hsl(${hue - 8} 32% ${light + 13}% / .7)`;
          c.lineWidth = 1.3;
          c.beginPath(); c.moveTo(2, 0); c.lineTo(size * 0.9, 0); c.stroke();
          c.restore();
        }
      }
      c.restore();
    }
  });
  const frond = canvasTexture(256, 128, (c) => {
    c.fillStyle = 'rgb(70 90 34 / .02)';
    c.fillRect(0, 0, 256, 128);
    c.lineCap = 'round';
    for (let i = 0; i < 44; i++) {
      const x = 8 + i * 5.4;
      const len = 58 * Math.sin(Math.min(1, (i + 6) / 26) * Math.PI * 0.5) * (1 - (i / 48) ** 3);
      c.strokeStyle = `hsl(${between(74, 98)} 38% ${between(19, 36)}%)`;
      c.lineWidth = 4;
      for (const s of [-1, 1]) { c.beginPath(); c.moveTo(x, 64); c.lineTo(x + 20, 64 + s * len); c.stroke(); }
    }
    c.strokeStyle = '#8b8a4a';
    c.lineWidth = 5;
    c.beginPath(); c.moveTo(0, 64); c.lineTo(250, 64); c.stroke();
  }, true, 4);
  return { leaves, frond };
}

export type Spot = () => [x: number, z: number];

/** Prepares the plants; the result plants them round a place. */
function jungle() {
  const { leaves, frond } = leafCards();
  const foliage = (map: THREE.Texture) => extend(
    new THREE.MeshStandardMaterial({ map, alphaTest: 0.36, alphaToCoverage: true, side: THREE.DoubleSide, roughness: 0.8, vertexColors: true }),
    { move: 'vec2 at = instanceMatrix[3].xz; float blow = gust(at), sway = blow * (1. + .35 * sin(time * 1.1 + at.x * .3)) + .3 * sin(time * 2.3 + at.y + position.y * 2.); transformed.xz += vec2(.13, .06) * sway * (1. + position.y * .4); transformed += .035 * blow * sin(time * vec3(5.1, 6.3, 4.4) + position.yzx * 5. + at.x);', // Leaves let some sun through, which warms the outer ones.
      tint: 'diffuseColor.rgb *= mix(vec3(.8, .9, .85), vec3(1.3, 1.22, .8), smoothstep(.55, 1.05, vColor.g));' + CLOUD_SHADE },
  );
  /** Darkens a leaf card's vertices, for the shade inside a crown. */
  const shade = (g: THREE.BufferGeometry, light: number) => g.setAttribute('color', new THREE.Float32BufferAttribute(new Array(g.attributes.position.count * 3).fill(light), 3));
  const rough = canvasTexture(256, 512, (c) => {
    c.fillStyle = '#8b8069';
    c.fillRect(0, 0, 256, 512);
    speckle(c, 512, 500, '#5b513e', '#b5ad97');
    for (let i = 0; i < 420; i++) { // cracks that run up the trunk
      const x = rnd() * 256, y = rnd() * 512, long = between(30, 130);
      c.strokeStyle = rnd() < 0.6 ? 'rgb(48 40 28 / .45)' : 'rgb(190 182 160 / .3)';
      c.lineWidth = between(1, 4);
      c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + between(-9, 9), y + long / 2, x + between(-6, 6), y + long); c.stroke();
    }
  });
  rough.repeat.set(2, 3);
  const bark = extend(new THREE.MeshStandardMaterial({ map: rough, bumpMap: rough, bumpScale: 6, roughness: 1 }), {
    tint: 'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.12, .15, .05), .6 * smoothstep(.5, .75, noise(vec2(wPos.x + wPos.z, wPos.y) * 1.3)) * smoothstep(5., 0., wPos.y)); diffuseColor.rgb *= mix(.55, 1., smoothstep(0., 1.6, wPos.y));',
  });

  type Lobe = [x: number, y: number, z: number, size: number];
  /** A crown made of several leafy masses with gaps between them, each held by its own branch. */
  const grow = (lobes: Lobe[], each: number) => {
    const cards: THREE.BufferGeometry[] = [], limbs: THREE.BufferGeometry[] = [], up = new THREE.Vector3(0, 1, 0), root = new THREE.Vector3(0, -1.7, 0);
    const bottom = Math.min(...lobes.map((l) => l[1] - l[3])), top = Math.max(...lobes.map((l) => l[1] + l[3]));
    for (const [x, y, z, size] of lobes) {
      const centre = new THREE.Vector3(x, y, z), tone = between(0.88, 1.12);
      for (let i = 0; i < each; i++) {
        const d = new THREE.Vector3(between(-1, 1), between(-0.6, 1), between(-1, 1)).normalize(), depth = between(0.3, 1);
        const p = d.clone().multiplyScalar(depth * size).multiply(new THREE.Vector3(1, 0.75, 1)).add(centre);
        const card = new THREE.PlaneGeometry(size * 1.35, size * 1.35).rotateZ(rnd() * TAU).rotateX(between(-1.2, 1.2)).rotateY(rnd() * TAU).translate(p.x, p.y, p.z);
        // Normals point out of the mass, so it is shaded as one soft round shape.
        const n = card.attributes.normal, out = d.add(p.clone().multiplyScalar(0.25)).normalize();
        for (let v = 0; v < n.count; v++) n.setXYZ(v, out.x, out.y, out.z);
        shade(card, (0.22 + depth * 0.4 + ((p.y - bottom) / (top - bottom)) * 0.5) * tone);
        cards.push(card);
      }
      const way = centre.clone().sub(root), long = way.length();
      limbs.push(new THREE.CylinderGeometry(0.02, 0.075, long, 6).translate(0, long / 2, 0).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, way.normalize())).translate(root.x, root.y, root.z));
    }
    return { crown: mergeGeometries(cards), limbs: mergeGeometries(limbs) };
  };
  const around = (n: number, r: number, low: number, high: number, size: number): Lobe[] =>
    Array.from({ length: n }, (_, i) => { const a = ((i + between(-0.3, 0.3)) / n) * TAU; return [Math.cos(a) * r * between(0.8, 1.15), between(low, high), Math.sin(a) * r * between(0.8, 1.15), size * between(0.85, 1.2)]; });
  const broad = [0, 1].map(() => grow([[between(-0.4, 0.4), 1.2, 0, 1.25], ...around(3, 0.9, 0.5, 1, 1.1), ...around(6, 1.8, -0.7, 0.3, 1.05)], 19));
  // The ceiba, the sacred tree of the Maya: a pale straight trunk under a wide, flat crown.
  const ceiba = grow([[0, 0.3, 0, 1], ...around(5, 1.5, 0.1, 0.45, 0.9), ...around(8, 2.9, -0.15, 0.3, 0.85)], 16);

  const fronds: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 13; i++) {
    const g = new THREE.PlaneGeometry(4.6, 1.7, 6, 1).rotateX(-Math.PI / 2).translate(2.3, 0, 0);
    const p = g.attributes.position;
    const lift = between(0.2, 1.1);
    for (let v = 0; v < p.count; v++) {
      const x = p.getX(v);
      p.setY(v, x * lift - x * x * 0.24 - Math.abs(p.getZ(v)) * 0.35);
    }
    g.computeVertexNormals();
    shade(g, 0.85);
    fronds.push(g.rotateY((i / 13) * TAU + between(-0.2, 0.2)));
  }
  const palmTop = mergeGeometries(fronds);

  /** Around the edge of the plaza, leaving the lawn and the view of the temple open. */
  const castillo: Spot = () => {
    for (;;) {
      const x = between(-60, 60), z = between(-39, 14);
      const plaza = Math.abs(x) < (z > -12 ? 17 : 13 - z * 0.45);
      const ruin = x < -14 && x > -32 && z > -28 && z < -8;
      if (!plaza && !ruin) return [x, z];
    }
  };
  return (spot: Spot = castillo) => {
  const group = new THREE.Group();
  const plant = (n: number, top: THREE.BufferGeometry, mat: THREE.Material, trunk: THREE.BufferGeometry, limbs: THREE.BufferGeometry | null, minH: number, maxH: number, minS: number, maxS: number) => {
    const tops = new THREE.InstancedMesh(top, mat, n);
    const trunks = new THREE.InstancedMesh(trunk, bark, n);
    const branches = limbs && new THREE.InstancedMesh(limbs, bark, n);
    const o = new THREE.Object3D();
    const tint = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const [x, z] = spot();
      const h = between(minH, maxH);
      o.position.set(x, 0, z);
      o.rotation.set(between(-0.05, 0.05), rnd() * TAU, between(-0.05, 0.05));
      o.scale.set(1, h, 1);
      o.updateMatrix();
      trunks.setMatrixAt(i, o.matrix);
      o.position.y = h;
      o.scale.setScalar(between(minS, maxS));
      o.updateMatrix();
      tops.setMatrixAt(i, o.matrix);
      branches?.setMatrixAt(i, o.matrix);
      tops.setColorAt(i, tint.setHSL(between(0.19, 0.29), between(0.25, 0.5), between(0.62, 0.95)));
    }
    group.add(tops, trunks);
    if (branches) group.add(branches);
  };
  /** Tapered, with roots that spread where it meets the ground. */
  const trunk = (top: number, bottom: number, roots = 1) => {
    const g = new THREE.CylinderGeometry(top, bottom, 1, 14, 12).translate(0, 0.5, 0), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const low = Math.max(0, 1 - p.getY(i) / 0.16) ** 2, wide = 1 + low * roots * (0.7 + 0.6 * Math.cos(Math.atan2(p.getZ(i), p.getX(i)) * 5));
      p.setX(i, p.getX(i) * wide).setZ(i, p.getZ(i) * wide);
    }
    g.computeVertexNormals();
    return g;
  };
  const green = foliage(leaves), fan = foliage(frond);
  for (const { crown, limbs } of broad) plant(36, crown, green, trunk(0.13, 0.3), limbs, 4, 11, 1.1, 2.2);
  plant(9, ceiba.crown, green, trunk(0.22, 0.5, 1.8), ceiba.limbs, 12, 16, 1.6, 2.3);
  plant(16, palmTop, fan, trunk(0.13, 0.19, 0.4), null, 4.5, 10, 0.75, 1.15);
  plant(46, broad[0].crown, green, trunk(0.05, 0.05), null, 0.3, 0.8, 0.35, 0.75); // undergrowth
  plant(22, palmTop, fan, trunk(0.05, 0.05), null, 0.2, 0.6, 0.22, 0.4);
  return group;
  };
}

function torches() {
  const group = new THREE.Group();
  const flameMap = canvasTexture(64, 128, (c) => { // soft edges, white-hot at the bottom
    const g = c.createRadialGradient(32, 92, 2, 32, 84, 40);
    g.addColorStop(0, '#fff6c8');
    g.addColorStop(0.35, '#ffb03a');
    g.addColorStop(0.75, 'rgb(230 70 10 / .45)');
    g.addColorStop(1, 'transparent');
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(32, 2);
    c.bezierCurveTo(44, 44, 64, 70, 58, 100);
    c.bezierCurveTo(52, 128, 12, 128, 6, 100);
    c.bezierCurveTo(0, 70, 20, 44, 32, 2);
    c.fill();
  }, true, 2);
  // Carved posts bound with rope, under bowls of fired clay painted with step frets.
  const timber = canvasTexture(128, 512, (c) => {
    c.fillStyle = '#6a4a30';
    c.fillRect(0, 0, 128, 512);
    for (let i = 0; i < 260; i++) { // the grain
      const x = (i * 47.3) % 128, y = (i * 131.7) % 512, long = 60 + (i * 37) % 160;
      c.strokeStyle = i % 3 ? 'rgb(40 25 14 / .45)' : 'rgb(160 118 76 / .4)';
      c.lineWidth = 1 + (i % 4) * 0.5;
      c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + (i % 7) - 3, y + long / 2, x + (i % 5) - 2, y + long); c.stroke();
    }
    for (const y of [40, 250, 460]) { c.fillStyle = 'rgb(30 18 10 / .7)'; c.fillRect(0, y, 128, 6); c.fillRect(0, y + 34, 128, 6); for (let x = 0; x < 128; x += 32) { c.beginPath(); c.moveTo(x, y + 34); c.lineTo(x + 16, y + 6); c.lineTo(x + 32, y + 34); c.fill(); } }
  });
  const wood = new THREE.MeshStandardMaterial({ map: timber, bumpMap: timber, bumpScale: 5, roughness: 0.9 });
  const glaze = canvasTexture(512, 128, (c) => {
    c.fillStyle = '#a4512c';
    c.fillRect(0, 0, 512, 128);
    speckle(c, 512, 500, '#8a3f20', '#c0693c');
    c.fillStyle = '#ead9b4';
    c.fillRect(0, 22, 512, 6); c.fillRect(0, 92, 512, 6);
    for (let i = 0; i < 16; i++) for (let k = 0; k < 4; k++) c.fillRect(i * 32 + k * 4, 84 - k * 14, 28 - k * 8, 12);
    c.fillStyle = '#2a1710';
    c.fillRect(0, 0, 512, 12); c.fillRect(0, 108, 512, 20);
  });
  const clay = new THREE.MeshStandardMaterial({ map: glaze, bumpMap: glaze, bumpScale: 2, roughness: 0.65, side: THREE.DoubleSide });
  const rope = new THREE.MeshStandardMaterial({ color: '#b08d57', roughness: 1 }), coal = new THREE.MeshStandardMaterial({ color: '#1c1512', roughness: 1 });
  const curve = [[0, -0.2], [0.09, -0.2], [0.13, -0.16], [0.1, -0.11], [0.17, -0.05], [0.245, 0.06], [0.265, 0.15], [0.29, 0.17], [0.27, 0.185], [0.235, 0.14], [0.19, 0.06], [0, 0.03]].map(([x, y]) => new THREE.Vector2(x, y));
  const walls = new THREE.Group(); // the torches that stand on the ring walls
  const flames: THREE.Sprite[] = [];
  const lights: THREE.PointLight[] = [];
  const glow = (x: number, y: number, z: number, strength: number, reach: number) => {
    const light = new THREE.PointLight('#ff9a4a', 0, reach, 1.7);
    light.userData.strength = strength;
    light.position.set(x, y, z);
    lights.push(light);
    group.add(light);
  };
  glow(0, 5, -31, 520, 62); // warms the temple front
  for (const x of [-1, 1]) for (const z of [-7.6, -3.9, 3.9, 7.6]) {
    const standing = Math.abs(z) > 5;
    const base = standing ? 0 : 4.5;
    const tall = standing ? 2.3 : 0.8;
    const px = x * (standing ? 4.7 : 5.1);
    if (standing) glow(px * 0.93, 2.9, z, 34, 16);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.072, tall, 16), wood);
    pole.position.set(px, base + tall / 2, z);
    const bowl = new THREE.Mesh(new THREE.LatheGeometry(curve, 28), clay);
    bowl.position.set(px, base + tall, z);
    pole.castShadow = bowl.castShadow = true;
    const extras = [];
    for (const down of [0.3, 0.34, 0.38, 0.42]) {
      const bind = new THREE.Mesh(new THREE.TorusGeometry(0.057, 0.019, 8, 20).rotateX(Math.PI / 2), rope);
      bind.position.set(px, base + tall - down, z);
      extras.push(bind);
    }
    for (let i = 0; i < 7; i++) {
      const lump = new THREE.Mesh(new THREE.IcosahedronGeometry(0.07, 0), coal);
      lump.position.set(px + Math.cos(i * 2.4) * 0.1 * Math.sqrt(i / 2), base + tall + 0.1, z + Math.sin(i * 2.4) * 0.1 * Math.sqrt(i / 2));
      lump.rotation.set(i, i * 2, 0);
      extras.push(lump);
    }
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: flameMap, blending: THREE.AdditiveBlending, depthWrite: false }));
    sprite.material.color.setScalar(1.5);
    sprite.position.set(px, base + tall + 0.42, z);
    (standing ? group : walls).add(pole, bowl, ...extras, sprite);
    flames.push(sprite);
  }
  fuse(group);
  fuse(walls);
  group.add(walls);
  const update = (t: number) => {
    // Off by day, so phones do not pay for them.
    lights.forEach((light, i) => {
      const lit = night.value + evening.value * 0.35;
      light.visible = lit > 0.02;
      light.intensity = light.userData.strength * lit * (1 + 0.1 * Math.sin(t * 13 + i * 5) + 0.06 * Math.sin(t * 23 + i));
    });
    // Lit at dusk, one after another; out by day.
    flames.forEach((sprite, i) => {
    const lit = THREE.MathUtils.smoothstep(Math.max(night.value, evening.value), 0.1 + i * 0.05, 0.45 + i * 0.05);
    sprite.visible = lit > 0.01;
    const f = Math.sin(t * 11 + i * 9) * 0.5 + Math.sin(t * 17.3 + i * 4) * 0.3 + Math.sin(t * 29 + i) * 0.2;
    sprite.scale.set((0.62 + f * 0.06) * lit, (1.15 + f * 0.18) * lit, 1);
    });
  };
  return { group, walls, front: lights[0], update };
}

/** Belize flags on poles, and spectators, some waving small flags. */
export function festival(masts: [x: number, base: number, z: number, height: number, size: number][], stand: (i: number) => [x: number, y: number, z: number], PEOPLE = 64) {
  const group = new THREE.Group();
  const map = new THREE.TextureLoader().load('/flag.png');
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 16;
  const cloth = extend(new THREE.MeshStandardMaterial({ map, side: THREE.DoubleSide, roughness: 0.75 }), {
    move: 'float wave = time * 6. + instanceMatrix[3][0] * 2. - position.x * 6.; transformed.z += sin(wave) * .11 * position.x; transformed.y -= .1 * position.x * position.x;',
    tint: 'diffuseColor.rgb *= .86 + .22 * sin(time * 6. + wPos.x * 3.);',
  });
  const flagAt: [x: number, y: number, z: number, size: number, turn: number][] = [];
  const poles: THREE.BufferGeometry[] = [];
  const pole = (x: number, base: number, z: number, height: number, size: number) => {
    poles.push(new THREE.CylinderGeometry(0.035, 0.05, height, 16).translate(x, base + height / 2, z), new THREE.SphereGeometry(0.08, 20, 14).translate(x, base + height, z));
    flagAt.push([x, base + height - size * 0.34, z, size, x > 0 ? Math.PI : 0]); // fly towards the court
  };
  for (const s of [-1, 1]) {
    for (const [x, ...rest] of masts) pole(s * x, ...rest);
  }
  const poleMesh = new THREE.Mesh(mergeGeometries(poles), new THREE.MeshStandardMaterial({ color: '#e8e4da', roughness: 0.4 }));
  poleMesh.castShadow = true;
  group.add(poleMesh);

  const people: THREE.Matrix4[] = [];
  const o = new THREE.Object3D();
  for (let i = 0; i < PEOPLE; i++) {
    const [x, y, z] = stand(i);
    o.position.set(x, y, z);
    o.rotation.y = Math.atan2(-x, -z + 2) + between(-0.3, 0.3);
    o.scale.setScalar(between(0.88, 1.06));
    o.updateMatrix();
    people.push(o.matrix.clone());
  }
  const audience = crowd(people, rnd, extend, CLOUD_SHADE);
  group.add(audience.group);
  // Small flags on sticks, held in the hand.
  const sticks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.008, 0.008, 0.62, 5).translate(0, 0.21, 0), poleMesh.material, audience.hands.length);
  audience.hands.forEach((hand, i) => {
    sticks.setMatrixAt(i, new THREE.Matrix4().setPosition(hand));
    flagAt.push([hand.x, hand.y + 0.4, hand.z, 0.5, hand.x > 0 ? Math.PI : 0]);
  });
  group.add(sticks);
  const flags = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 2 / 3, 14, 5).translate(0.5, 0, 0), cloth, flagAt.length);
  flagAt.forEach(([x, y, z, size, turn], i) => {
    o.position.set(x, y, z);
    o.rotation.y = turn;
    o.scale.setScalar(size);
    o.updateMatrix();
    flags.setMatrixAt(i, o.matrix);
  });
  flags.castShadow = true;
  group.add(flags);
  return group;
}

/** Spectators at El Castillo, standing clear of the court on both sides and behind the far end. */
const onLawn = (i: number): [number, number, number] => {
  const side = i % 2 ? 1 : -1;
  // Two thirds flank the far end; the rest line the lawn beyond the walls.
  const back = i % 3 !== 0;
  return [side * (back ? between(4.2, 13) : between(12, 15)), 0, back ? between(-19, -12.5) : between(-9, 6)];
};

type Stone = (color: string, scale: number) => THREE.MeshStandardMaterial;

export function buildWorld(scene: THREE.Scene, renderer: THREE.WebGLRenderer) {
  scene.fog = new THREE.Fog('#b9c6cf', 50, 330);
  const { map, bumpMap } = masonry();
  /** Weathered limestone; `scale` is how many times the block pattern repeats per metre. */
  const stone = (color: string, scale: number) => {
    const m = new THREE.MeshStandardMaterial({ color, map: map.clone(), bumpMap: bumpMap.clone(), bumpScale: 3, roughness: 0.95 });
    extend(m, { tint: WEATHERED });
    m.map!.repeat.setScalar(scale);
    m.bumpMap!.repeat.setScalar(scale);
    return m;
  };
  const carved = extend(new THREE.MeshStandardMaterial({ color: '#b3aa94', bumpMap, bumpScale: 3, roughness: 0.85 }), { tint: WEATHERED });

  const group = court(stone('#cfcabd', 0.3), carved);
  const fire = torches(), smart = sponsor();
  smart.fit('castillo');
  const heavens = sky();
  // Light everything from the actual sky, so shaded sides pick up its colour.
  const skyOnly = new THREE.Scene();
  skyOnly.add(heavens);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(skyOnly, 0, 1, 1000).texture;
  scene.environmentIntensity = 0.55;
  pmrem.dispose();
  const plant = jungle(), field = lawn();
  const places: Partial<Record<Place, THREE.Object3D>> = { castillo: new THREE.Group().add(group, temple(stone), plant(), festival([[6.3, 4.5, 0, 3, 1.7], [8.6, 0, -16, 6.5, 2.6], [12.5, 0, -31, 8.5, 3.4], [13.5, 0, -7, 6, 2.4]], onLawn)) };
  scene.add(heavens, field.group, places.castillo!, smart.group, fire.group, fire.walls);

  const hemisphere = new THREE.HemisphereLight('#dbe8f7', '#5f6e3a', 0.75);
  scene.add(hemisphere);
  // From behind the camera's left shoulder, so the temple front and both players are lit.
  const sun = new THREE.DirectionalLight('#fff0d2', 3.4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -15, right: 15, top: 15, bottom: -15, near: 1, far: 50 });
  sun.shadow.normalBias = 0.04;
  scene.add(sun);

  // Everything that changes with the time of day.
  const looks = {
    day: { light: new THREE.Color('#fff0d2'), sun: 3.4, from: new THREE.Vector3(-10, 18, 9), sky: 0.75, environment: 0.55, fog: new THREE.Color('#b9c6cf') },
    evening: { light: new THREE.Color('#ff9c58'), sun: 3, from: new THREE.Vector3(-14, 12.5, 10), sky: 0.6, environment: 0.36, fog: new THREE.Color('#b57f6c') },
    night: { light: new THREE.Color('#8fa9e0'), sun: 0.9, from: new THREE.Vector3(-10, 18, 9), sky: 0.21, environment: 0.08, fog: new THREE.Color('#0d1424') },
  };
  let look = looks.day, wanted: Place = 'castillo';
  const approach = (ease: number) => {
    evening.value += (Number(look === looks.evening) - evening.value) * ease;
    night.value += (Number(look === looks.night) - night.value) * ease;
    sun.color.lerp(look.light, ease);
    sun.position.lerp(look.from, ease);
    sun.intensity += (look.sun - sun.intensity) * ease;
    hemisphere.intensity += (look.sky - hemisphere.intensity) * ease;
    scene.environmentIntensity += (look.environment - scene.environmentIntensity) * ease;
    scene.fog!.color.lerp(look.fog, ease);
  };
  approach(1);
  return {
    /** Shows a place. The others are only built when somebody picks them, and appear once `prepare` is done with them. */
    async setPlace(place: Place, prepare: (o: THREE.Object3D) => Promise<unknown>) {
      wanted = place;
      if (!places[place]) {
        const made = places[place] = place === 'caracol' ? plaza(carved, { map, bumpMap }, plant, field.patch) : altunha(court(stone('#ddd0b2', 0.3), carved), { map, bumpMap }, plant);
        await prepare(made);
        made.visible = false;
        scene.add(made);
      }
      // Someone may have picked another in the meantime.
      for (const [name, made] of Object.entries(places)) made.visible = name === wanted;
      fire.walls.visible = wanted !== 'caracol';
      smart.fit(wanted);
      fire.front.position.z = wanted === 'altunha' ? -17 : -31; // that temple stands nearer
      field.group.getObjectByName('blades')!.visible = wanted !== 'altunha';
      field.lush(wanted === 'caracol');
    },
    setTime(time: Time, instantly: boolean) {
      look = looks[time];
      if (instantly) approach(1);
    },
    update(t: number, dt: number) {
      clock.value = t;
      approach(1 - Math.exp(-dt * 1.3));
      fire.update(t);
    },
    get night() { return night.value; },
  };
}
