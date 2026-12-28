import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RING_X, RING_Y } from '../shared/rules.ts';
import { CLOUD_SHADE, TAU, backdrop, between, extend, festival, rnd, serpentRing, type Spot } from './world.ts';

// The second place to play: a plaza between two stairways, after a photo that looks like Caana at Caracol (art/photos/caracol.webp).

/** Pale, rough limestone: sooty in the damp, white where the sun and feet clean it, green only at the foot. */
const WORN = `
  vec3 n = abs(normalize(wNormal));
  vec2 face = n.y > .6 ? wPos.xz : n.x > n.z ? wPos.zy : wPos.xy;
  float big = noise(face * .35) * .6 + noise(face * 1.1 + 5.) * .4, fine = noise(face * 6.) * .5 + noise(face * 17.) * .5;
  float soot = smoothstep(.42, .75, noise(vec2(face.x * 1.3, face.y * .5) + 3.) * .6 + noise(face * 2.7) * .4);
  diffuseColor.rgb *= mix(.7, 1.3, big) * mix(.82, 1.14, fine) * mix(1., .5, soot * (n.y > .6 ? .55 : 1.));
  if (n.y > .6) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.44, .42, .37) * (.7 + .5 * fine), .5);
  if (n.y > .6) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.2, .26, .07) * (.6 + .8 * fine), smoothstep(.56, .74, noise(face * .8 + 31.) * .7 + fine * .3) * .75);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.17, .21, .07), smoothstep(.55, .8, noise(face * 1.6 + 11.)) * smoothstep(1.6, 0., wPos.y) * .6);
`;

/** The same shift for every corner at the same place, so that displaced walls do not tear. */
const jolt = (x: number, y: number, z: number, k: number) => {
  const s = Math.sin(Math.round(x * 50) * 12.9898 + Math.round(y * 50) * 78.233 + Math.round(z * 50) * 37.719 + k * 9.1) * 43758.5453;
  return s - Math.floor(s) - 0.5;
};
/** Knocks a clean shape about, then lays the stones over it in metres, whichever way each face looks. */
export function age(from: THREE.BufferGeometry, rough: number) {
  const g = from.index ? from.toNonIndexed() : from, p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    p.setXYZ(i, x + jolt(x, y, z, 1) * rough, y > 0.02 ? y + jolt(x, y, z, 2) * rough : y, z + jolt(x, y, z, 3) * rough);
  }
  g.computeVertexNormals();
  const n = g.attributes.normal, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const [a, b, c] = [Math.abs(n.getX(i)), Math.abs(n.getY(i)), Math.abs(n.getZ(i))];
    uv.set(b > 0.7 ? [p.getZ(i), p.getX(i)] : a > c ? [p.getZ(i), p.getY(i)] : [p.getX(i), p.getY(i)], i * 2);
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

/** A piece of standing wall whose top has crumbled unevenly. `ragged` is how much of the height may be gone. */
export function ruin(x: number, z: number, w: number, h: number, d: number, ragged = 0.3, cell = 0.55, rough = 0.09, base = 0) {
  const g = new THREE.BoxGeometry(w, h, d, Math.max(2, Math.round(w / cell)), Math.max(2, Math.round(h / cell)), Math.max(2, Math.round(d / cell))).translate(x, base + h / 2, z), p = g.attributes.position;
  const lost = (px: number, pz: number) => ragged * Math.max(0, Math.min(1, 0.45 + 0.6 * Math.sin(px * 1.3 + z) + 0.4 * Math.sin(px * 3.1 + pz * 2.3 + x) + jolt(px, 0, pz, 7) * 0.5));
  for (let i = 0; i < p.count; i++) {
    const up = (p.getY(i) - base) / h;
    p.setY(i, base + h * up * (1 - lost(p.getX(i), p.getZ(i)) * up));
    // The foot spreads a little.
    p.setX(i, x + (p.getX(i) - x) * (1 + 0.05 * (1 - up)));
  }
  return age(g, rough);
}

type Flight = [tread: number, rise: number, steps: number];
/** Height of each stairway at a distance from the middle, so that people can stand on it. */
const RIGHT: { from: number; parts: Flight[] } = { from: 10.6, parts: [[0.44, 0.31, 13], [1.3, 0.05, 1], [0.38, 0.4, 21]] };
const LEFT: { from: number; parts: Flight[] } = { from: 10.4, parts: [[0.85, 0.42, 5], [2, 0.06, 1], [0.42, 0.33, 11]] };
const outline = ({ from, parts }: typeof RIGHT) => {
  const line: [number, number][] = [[from, 0]];
  let x = from, y = 0;
  for (const [tread, rise, steps] of parts) for (let i = 0; i < steps; i++) { line.push([x, y += rise]); line.push([x += tread, y]); }
  return line;
};
const stairY = (stair: typeof RIGHT, x: number) => outline(stair).filter(([a]) => a <= x).at(-1)?.[1] ?? 0;

function stairway(stair: typeof RIGHT, side: 1 | -1, z0: number, z1: number) {
  const line = outline(stair), end = line.at(-1)![0];
  const shape = new THREE.Shape([...line, [end, 0] as [number, number]].map(([x, y]) => new THREE.Vector2(x * side, y)));
  return age(new THREE.ExtrudeGeometry(shape, { depth: z1 - z0, steps: Math.round((z1 - z0) / 0.9), bevelEnabled: false }).translate(0, 0, z0), 0.075);
}

export function plaza(carved: THREE.Material, { map, bumpMap }: Record<'map' | 'bumpMap', THREE.Texture>, plant: (spot: Spot) => THREE.Object3D, patch: () => THREE.Object3D) {
  const group = new THREE.Group();
  const stone = extend(new THREE.MeshStandardMaterial({ map, bumpMap, bumpScale: 6, roughness: 0.97, color: '#d9d5ca' }), { tint: WORN + CLOUD_SHADE });

  const near: THREE.BufferGeometry[] = [], far: THREE.BufferGeometry[] = [];
  // The great stairway on the right, broken terraces at its far end and masonry above it.
  near.push(stairway(RIGHT, 1, -13.5, 12));
  far.push(ruin(13, -16, 4.6, 3.1, 4.6, 0.16), ruin(16.2, -16.6, 4.4, 5.3, 5.6, 0.14), ruin(20.5, -15.5, 5.6, 8.4, 6.5, 0.15), ruin(26.8, -6, 4.4, 17, 19, 0.16), ruin(26, -17, 5, 12, 6, 0.2));
  // The lower one on the left: broad pale steps, a terrace, a second flight and what is left of the building.
  near.push(stairway(LEFT, -1, -12.5, 9.5));
  far.push(ruin(-16.4, -14.4, 5.4, 2.6, 3.2, 0.2), ruin(-20, -15, 6, 5.2, 5, 0.3), ruin(-23, -2.5, 4.6, 8, 24, 0.24), ruin(-13.4, 11, 5.6, 2.3, 2.4, 0.25));

  // The row of rooms across the far end, with the way through in the middle.
  for (const [x, w] of [[-8.9, 2.7], [-4.6, 2.7], [3.6, 2.6], [8.2, 2.6]]) near.push(ruin(x, -20.4, w, 1.75, 1.5, 0.2)); // the front piers
  far.push(ruin(-7.2, -24.6, 10.4, 2.9, 1.1, 0.32), ruin(6.6, -24.6, 9.2, 2.9, 1.1, 0.32));
  for (const [x, h] of [[-12.2, 3], [-7, 2.2], [-2.4, 2.5], [2.5, 2.4], [6, 2.2], [11, 2.9]]) far.push(ruin(x, -22.8, 0.95, h, 3.6, 0.3));
  far.push(ruin(-15, -24, 6, 3.4, 1.4, 0.3), ruin(14.5, -23.6, 6.4, 3.4, 1.4, 0.3), ruin(-8, -21.9, 9, 0.35, 3.6, 0.1), ruin(7, -21.9, 8, 0.35, 3.6, 0.1));

  // Two pylons carry the rings, built like the rest.
  for (const s of [-1, 1]) near.push(ruin(s * 5.65, 0, 2.3, 4.5, 1.7, 0.03, 0.24, 0.075), ruin(s * 5.65, 0, 2.9, 0.5, 2.4, 0.2, 0.24, 0.09));

  const closeBy = new THREE.Mesh(mergeGeometries(near), stone), beyond = new THREE.Mesh(mergeGeometries(far), stone);
  closeBy.castShadow = closeBy.receiveShadow = beyond.receiveShadow = true;
  group.add(closeBy, beyond);
  for (const s of [-1, 1]) {
    const ring = serpentRing();
    ring.add(new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.42, 0.24).translate(s * 0.95, 0, 0), carved));
    ring.position.set(s * RING_X, RING_Y, 0);
    ring.traverse((o) => { o.castShadow = o.receiveShadow = true; });
    group.add(ring);
  }

  // The worn white floor of the way through.
  const path = new THREE.Mesh(age(new THREE.PlaneGeometry(3.6, 7.5, 8, 16).rotateX(-Math.PI / 2).translate(0, 0.03, -22.6), 0.1), stone);
  path.receiveShadow = true;
  group.add(path);

  // Loose stones: the outline of the small green square, and rubble at the foot of the walls.
  const o = new THREE.Object3D(), spots: [x: number, z: number, size: number, y?: number][] = [];
  for (let i = 0; i < 44; i++) {
    const t = (i / 44) * 4, k = t % 1, [x, z] = [[k, 0], [1, k], [1 - k, 1], [0, 1 - k]][Math.floor(t)];
    spots.push([7.1 + x * 2.9, 2.6 + z * 3.4, 0.13]);
  }
  for (let i = 0; i < 90; i++) {
    const side = rnd() < 0.5 ? -1 : 1, back = i % 3;
    spots.push(back ? [side * between(2, 10), between(-19.4, -18.7), between(0.05, 0.2)] : [side * between(10, 10.5), between(-12, 9), between(0.05, 0.14)]);
  }
  // Blocks that came loose lie on top of the walls and on the steps, and break up their clean edges.
  for (const [mesh, share] of [[closeBy, 0.02], [beyond, 0.1]] as const) {
    const { position: p, normal: n } = mesh.geometry.attributes;
    for (let i = 0; i < p.count; i += 3) if (n.getY(i) > 0.75 && p.getY(i) > 0.4 && rnd() < share) spots.push([p.getX(i), p.getZ(i), between(0.09, 0.24), p.getY(i)]);
  }
  const loose = new THREE.InstancedMesh(age(new THREE.BoxGeometry(2, 2, 2, 2, 1, 1), 0.55), stone, spots.length);
  spots.forEach(([x, z, size, y = 0], i) => {
    o.position.set(x, y + size * 0.3, z);
    o.rotation.set(between(-0.3, 0.3), rnd() * TAU, between(-0.3, 0.3));
    o.scale.set(size * between(0.8, 1.3), size * 0.75, size);
    o.updateMatrix();
    loose.setMatrixAt(i, o.matrix);
  });
  loose.castShadow = loose.receiveShadow = true;
  group.add(loose);

  // The mound and the forest behind it, from the photo itself.
  const forest = backdrop('/caracol.webp', 80, 19.3, [0.05, 0.27]);
  forest.position.set(1.5, 0.5, -43);
  group.add(forest, patch());

  // Trees stand behind the buildings, and keep clear of the view to the mound.
  group.add(plant(() => {
    for (;;) {
      const x = between(-60, 60), z = between(-39, 14);
      if (Math.abs(x) > 32) return [x, z];
    }
  }));

  // Spectators on the steps, and some along the far walls.
  group.add(festival([[6.3, 4.5, 0, 3, 1.7], [12.3, 3, -16, 4.5, 2.2]], (i) => {
    const side = i % 2 ? 1 : -1, stair = side > 0 ? RIGHT : LEFT;
    if (i % 4 === 3) return [side * between(3, 9.5), 0, between(-18.4, -15)];
    const line = outline(stair), treads = line.filter(([x], k) => k % 2 === 1 && x < 18);
    const [x] = treads[Math.floor(rnd() * treads.length)], on = x + 0.2;
    return [side * on, stairY(stair, on), between(-12, side > 0 ? 3 : 1)];
  }));
  return group;
}
