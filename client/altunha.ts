import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { age, ruin } from './plaza.ts';
import { CLOUD_SHADE, backdrop, between, canvasTexture, extend, festival, rnd, speckle, type Spot } from './world.ts';

// The third place to play: a paved plaza below the Temple of the Masonry Altars at Altun Ha, Belize.
// The temple is a model in its known shape: 16 m high, wide terraces with round corners, one great stairway with carved masks at its foot, and a round altar on top.

const BACK = -40, FRONT = -25, TIERS = 5, TALL = 2.75, INSET = 2.3;

/** Pale, sunlit limestone with soot down the faces and thin grass on the ledges. */
const LIMESTONE = `
  vec3 n = abs(normalize(wNormal));
  vec2 face = n.y > .6 ? wPos.xz : n.x > n.z ? wPos.zy : wPos.xy;
  float big = noise(face * .3) * .6 + noise(face * 1.2 + 5.) * .4, fine = noise(face * 5.) * .5 + noise(face * 15.) * .5;
  float soot = smoothstep(.46, .8, noise(vec2(face.x * 1.1, face.y * .3) + 3.) * .65 + noise(face * 2.4) * .35) * (1. - smoothstep(.5, .9, n.y));
  diffuseColor.rgb *= mix(.78, 1.24, big) * mix(.84, 1.12, fine) * (1. - .42 * soot);
  float ledge = smoothstep(.75, .95, n.y) * smoothstep(.52, .7, noise(wPos.xz * .7 + 31.) * .7 + fine * .3);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.21, .25, .08) * (.6 + .8 * fine), ledge * .7);
`;
/** From below only the fronts of steps and terraces show, so each is dark where it meets the one beneath it, as in life. `size` is its height in metres. */
const LAYERS = (size: number, dark: number, from: number, to: number) => `float layer = fract(wPos.y / ${size.toFixed(3)} + .02); if (n.y < .6) diffuseColor.rgb *= mix(${dark.toFixed(2)}, 1.1, smoothstep(${from.toFixed(2)}, ${to.toFixed(2)}, layer)); else diffuseColor.rgb *= 1.15;`;
const RISE = 0.34;

/** One terrace: walls that lean in, a ledge that stands out along the top, and round corners. */
function terrace(w: number, d: number, h: number, y: number, r: number) {
  const outline = (out: number) => {
    const line: [number, number][] = [], [a, b] = [w / 2 + out - r, d / 2 + out - r];
    for (const [cx, cz, turn] of [[a, b, 0], [-a, b, 1], [-a, -b, 2], [a, -b, 3]]) for (let i = 0; i <= 5; i++) { const t = ((turn + i / 5) * Math.PI) / 2; line.push([cx + Math.cos(t) * r, cz + Math.sin(t) * r]); }
    // Points along the straight sides too, so that the stones there can be uneven.
    return line.flatMap((p, i) => { const q = line[(i + 1) % line.length], n = Math.max(1, Math.round(Math.hypot(q[0] - p[0], q[1] - p[1]) / 0.8)); return Array.from({ length: n }, (_, k): [number, number] => [p[0] + ((q[0] - p[0]) * k) / n, p[1] + ((q[1] - p[1]) * k) / n]); });
  };
  const rows: [out: number, up: number][] = [[0.42, 0], [0.32, 0.25], [0.2, 0.5], [0.1, 0.74], [0.5, 0.77], [0.5, 1], [-INSET - 1, 1]];
  const count = outline(0).length, at: number[] = [], index: number[] = [];
  rows.forEach(([out, up]) => outline(0).forEach(([x, z]) => at.push(x * (1 + out / (w / 2)), y + h * up, z * (1 + out / (d / 2)))));
  for (let k = 0; k < rows.length - 1; k++) for (let i = 0; i < count; i++) { const j = (i + 1) % count, a = k * count; index.push(a + i, a + count + i, a + j, a + j, a + count + i, a + count + j); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array((at.length / 3) * 2).fill(0), 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return age(g, 0.1);
}

/** A stairway facing the court, from the ground at `z` up and away. */
function stairs(w: number, z: number, y: number, steps: number, tread: number, rise: number) {
  const line: [number, number][] = [[-z, y]];
  for (let i = 0; i < steps; i++) { const [a, b] = line.at(-1)!; line.push([a, b + rise], [a + tread, b + rise]); }
  const end = line.at(-1)![0];
  const shape = new THREE.Shape([...line, [end, y] as [number, number]].map(([a, b]) => new THREE.Vector2(a, b)));
  // Drawn from the side, then turned so that it climbs away from the court.
  return age(new THREE.ExtrudeGeometry(shape, { depth: w, steps: Math.round(w / 0.8), bevelEnabled: false }).rotateY(Math.PI / 2).translate(-w / 2, 0, 0), 0.05);
}

/** The face of the sun god, in blocks and rounds: brow, deep eyes, a broad nose, an open mouth and ear discs. */
function mask(x: number, z: number) {
  const parts: THREE.BufferGeometry[] = [], block = (w: number, h: number, d: number, px: number, py: number, pz: number) => parts.push(new THREE.BoxGeometry(w, h, d, 3, 3, 2).translate(x + px, py, z + pz));
  block(3.1, 2.5, 1.2, 0, 1.25, 0);
  block(2.3, 0.34, 0.5, 0, 2.08, 0.75);
  block(0.52, 0.8, 0.62, 0, 1.45, 0.85);
  block(1.5, 0.2, 0.42, 0, 0.92, 0.72);
  block(1.3, 0.24, 0.42, 0, 0.42, 0.72);
  for (const s of [-1, 1]) {
    parts.push(new THREE.SphereGeometry(0.27, 12, 8).translate(x + s * 0.66, 1.62, z + 0.6));
    parts.push(new THREE.TorusGeometry(0.33, 0.08, 6, 16).translate(x + s * 0.66, 1.62, z + 0.64));
    parts.push(new THREE.TorusGeometry(0.3, 0.12, 8, 16).translate(x + s * 1.32, 1.3, z + 0.66));
  }
  return parts.map((g) => age(g, 0.03));
}

/** Big worn slabs of limestone, laid in rows with narrow, mossy joints. Tiles every `SLABS` metres. */
const SLABS = 7;
function paving() {
  const draw = (height: boolean) => canvasTexture(1024, 1024, (c) => {
    c.fillStyle = height ? '#000' : '#4d4a38';
    c.fillRect(0, 0, 1024, 1024);
    for (const [x, y, w, h, light, warm] of layout) {
      c.fillStyle = height ? `hsl(0 0% ${58 + light}%)` : `hsl(${40 + warm} ${13 + warm * 0.4}% ${59 + light}%)`;
      for (const over of [0, -1024]) { c.beginPath(); c.roundRect(x + over + 4, y + 4, w - 8, h - 8, 12); c.fill(); }
    }
    if (!height) speckle(c, 1024, 2600, '#6b6452', '#e2dccb');
    for (let i = 0; i < 2600; i++) { c.fillStyle = rnd() < 0.7 ? 'rgb(70 64 50 / .3)' : 'rgb(255 250 236 / .28)'; c.fillRect(rnd() * 1024, rnd() * 1024, between(1, 4), between(1, 4)); } // pits
    for (let i = 0; i < 26; i++) { // hairline cracks
      let [x, y] = [rnd() * 1024, rnd() * 1024];
      const way = rnd() * Math.PI * 2;
      c.strokeStyle = height ? 'rgb(0 0 0 / .5)' : 'rgb(72 64 48 / .55)';
      c.lineWidth = between(1, 2.4);
      c.beginPath(); c.moveTo(x, y);
      for (let k = 0; k < 6; k++) c.lineTo(x += Math.cos(way) * 16 + between(-7, 7), y += Math.sin(way) * 16 + between(-7, 7));
      c.stroke();
    }
  }, !height);
  const layout: [number, number, number, number, number, number][] = [];
  for (let y = 0, row = 0; y < 1024; row++) {
    const h = row === 7 ? 1024 - y : Math.round(between(112, 144)), from = Math.round(between(0, 120));
    let x = from;
    while (x < from + 1024) { let w = Math.round(between(120, 240)); if (from + 1024 - x - w < 100) w = from + 1024 - x; layout.push([x, y, w, h, between(-6, 6), between(-6, 6)]); x += w; }
    y += h;
  }
  return { map: draw(false), bumpMap: draw(true) };
}

export function altunha(ringWalls: THREE.Object3D, { map, bumpMap }: Record<'map' | 'bumpMap', THREE.Texture>, plant: (spot: Spot) => THREE.Object3D) {
  const group = new THREE.Group().add(ringWalls);
  const limestone = (more = '', masonry: THREE.MeshStandardMaterialParameters = { map, bumpMap, bumpScale: 5, color: '#efe4cb' }) => extend(new THREE.MeshStandardMaterial({ roughness: 0.96, ...masonry }), { tint: LIMESTONE + more + CLOUD_SHADE });

  const parts: THREE.BufferGeometry[] = [], tiers: THREE.BufferGeometry[] = [], flights: THREE.BufferGeometry[] = [];
  for (let i = 0; i < TIERS; i++) tiers.push(terrace(35 - i * INSET * 2, 28 - i * INSET * 2, TALL, i * TALL, 2.6 - i * 0.2).translate(0, 0, FRONT - 14));
  // The great stairway stands out from the terraces, with a broad lower flight before it and a wall down each side.
  const tread = 0.29, steps = Math.round((TIERS * TALL) / RISE);
  flights.push(stairs(8.6, FRONT + 1.8, 0, steps, tread, RISE), stairs(15, FRONT + 3.9, 0, 5, 0.45, RISE));
  for (const s of [-1, 1]) {
    for (let i = 0; i < 9; i++) parts.push(ruin(s * 4.75, FRONT + 1.1 - i * 1.3, 0.95, 2 + i * 1.53, 1.36, 0.02, 0.7, 0.05));
    parts.push(...mask(s * 6.9, FRONT + 1.9));
    // Low blocks on the first terraces, beside the stairs.
    parts.push(ruin(s * 8.2, FRONT - 1.2, 3.6, 1.5, 1.6, 0.12, 0.6, 0.08, TALL), ruin(s * 7.4, FRONT - 3.4, 2.6, 1.3, 1.5, 0.15, 0.6, 0.08, TALL * 2));
  }
  // What is left of the room on top, and the round altar that gave the temple its name.
  const top = TIERS * TALL;
  for (const s of [-1, 1]) parts.push(ruin(s * 3.1, FRONT - 14.6, 2.3, 2.1, 2.4, 0.22, 0.5, 0.09, top));
  parts.push(ruin(0, FRONT - 16.4, 8.6, 2.5, 1, 0.25, 0.5, 0.09, top), age(new THREE.CylinderGeometry(1.15, 1.25, 0.75, 22, 2).translate(0, top + 0.36, FRONT - 12.4), 0.05));
  // The other buildings of the plaza: a long platform on one side, a small stepped temple on the other.
  for (let i = 0; i < 3; i++) parts.push(ruin(-20.5 - i * 1.5, -8, 6, 1.15, 25 - i * 3, 0.07, 0.7, 0.08, i * 1.1), ruin(20.5 + i * 1.3, -11, 7.5 - i, 1.5, 15 - i * 3, 0.07, 0.7, 0.08, i * 1.45));
  parts.push(ruin(-24, -11, 2, 2.4, 9, 0.4, 0.6, 0.1, 3.3), ruin(23.6, -11, 3.4, 2.6, 6, 0.3, 0.6, 0.1, 4.35));

  for (const [shapes, look] of [[parts, limestone()], [tiers, limestone(`float under = smoothstep(.5, .74, fract(wPos.y / ${TALL})) * step(fract(wPos.y / ${TALL}), .765); if (n.y < .6) diffuseColor.rgb *= 1. - .5 * under;`)], [flights, limestone(LAYERS(RISE, 0.3, 0, 0.55), { color: '#a79c84' })]] as const) {
    const built = new THREE.Mesh(mergeGeometries(shapes), look);
    built.castShadow = built.receiveShadow = true;
    group.add(built);
  }

  // The floor. A second look at the same picture, much larger, hides that it repeats.
  const slabs = paving(), floor = new THREE.PlaneGeometry(46, 52, 1, 1).rotateX(-Math.PI / 2).translate(0, 0.012, -4.5), { position, uv } = floor.attributes;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, position.getX(i) / SLABS, position.getZ(i) / SLABS);
  const paved = new THREE.Mesh(floor, extend(new THREE.MeshStandardMaterial({ ...slabs, bumpScale: 5, roughness: 0.9, color: '#e6dcc6' }), {
    tint: `float wide = noise(wPos.xz * .22) * .6 + noise(wPos.xz * .9 + 7.) * .4, grit = noise(wPos.xz * 13.);
      diffuseColor.rgb *= mix(.74, 1.2, wide) * mix(.9, 1.08, grit);
      float joint = 1. - smoothstep(.12, .24, texture2D(map, vMapUv).r);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.17, .21, .07), joint * .7 * smoothstep(.4, .6, noise(wPos.xz * .5 + 19.)));
      float edge = max(abs(wPos.x) - 20., max(wPos.z - 18., -26. - wPos.z)) + noise(wPos.xz * .8) * 3.;
      if (edge > 2.6) discard;` + CLOUD_SHADE,
  }));
  paved.receiveShadow = true;
  group.add(paved);

  const forest = backdrop('/caracol.webp', 80, 19.3, [0.05, 0.27], true);
  forest.position.set(0, -0.5, BACK - 20);
  group.add(forest);
  group.add(plant(() => {
    for (;;) {
      const x = between(-62, 62), z = between(-57, 14);
      if (Math.abs(x) > 29 || (z < -50 && Math.abs(x) > 12)) return [x, z];
    }
  }));

  // People on the platforms at the sides, on the plaza, and a few up on the great stairway.
  group.add(festival([[6.3, 4.5, 0, 3, 1.7], [9.6, 0, -18, 6.5, 2.6], [14.5, 0, -7, 6, 2.4]], (i) => {
    const s = i % 2 ? 1 : -1;
    if (i % 9 === 4) { const step = 3 + Math.floor(rnd() * 10); return [between(-3.4, 3.4), step * RISE, FRONT + 1.8 - (step - 0.5) * tread]; }
    if (i % 3 === 0) return [s * between(18.2, 18.9), s > 0 ? 1.45 : 1.08, between(s > 0 ? -16 : -18, s > 0 ? -5 : 2)];
    return [s * between(5, 14), 0, between(-19.5, -13)];
  }));
  return group;
}
