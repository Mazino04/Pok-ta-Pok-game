import * as THREE from 'three';

// A real human body from the MakeHuman project (CC0), shaped and packed by tools/bake-body.mjs.

type Numbers = [number, number, number];
interface Part { points: number; corners: number; position: number; normal: number; uv: number; skinIndex: number; skinWeight: number; index: number; morphs?: { points: number; id: number; by: number; turn: number }[] }
interface Header { bones: [name: string, parent: number, at: Numbers, turn: [number, number, number, number]][]; parts: { body: Part; eyes: Part } }

const file = await (await fetch('/body.bin')).arrayBuffer();
const headerSize = new DataView(file).getUint32(0, true);
const { bones: BONES, parts }: Header = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 4, headerSize)));

// The model bends its shoulders in one place, which folds the skin when an arm goes up. These two joints lie between chest and arm and take half of the turn.
const ARMS = [5, 11];
export const SHOULDERS = ARMS.map((arm) => BONES.push([`shoulder ${BONES[arm][0]}`, BONES[arm][1], BONES[arm][2], BONES[arm][3]]) - 1);

function unpack(p: Part) {
  const at = (offset: number) => 4 + headerSize + offset;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(new Int16Array(file, at(p.position), p.points * 3), (n) => n / 16000), 3));
  // Copies, because the graphics card wants four-byte steps and normals come in threes.
  g.setAttribute('normal', new THREE.BufferAttribute(Float32Array.from(new Int8Array(file, at(p.normal), p.points * 3), (n) => n / 127), 3));
  g.setAttribute('uv', new THREE.BufferAttribute(new Uint16Array(file, at(p.uv), p.points * 2), 2, true));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint8Array(file, at(p.skinIndex), p.points * 4), 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(new Uint8Array(file, at(p.skinWeight), p.points * 4), 4, true));
  g.setIndex(new THREE.BufferAttribute(new Uint16Array(file, at(p.index), p.corners), 1));
  // Shapes the body can ease into: 0 closes the hands to fists, 1 opens the mouth.
  const spread = (values: ArrayLike<number>, id: Uint16Array, unit: number) => {
    const all = new Float32Array(p.points * 3);
    id.forEach((v, i) => { for (const a of [0, 1, 2]) all[v * 3 + a] = values[i * 3 + a] / unit; });
    return new THREE.BufferAttribute(all, 3);
  };
  for (const m of p.morphs ?? []) {
    const id = new Uint16Array(file, at(m.id), m.points);
    (g.morphAttributes.position ??= []).push(spread(new Int16Array(file, at(m.by), m.points * 3), id, 16000));
    (g.morphAttributes.normal ??= []).push(spread(new Int8Array(file, at(m.turn), m.points * 3), id, 63));
  }
  g.morphTargetsRelative = true;
  return g;
}

/** Bones in the pose the body was modelled in. With no turn of their own, all limbs hang straight down. */
export function makeBones(): THREE.Bone[] {
  const bones = BONES.map(([name, , at, turn]) => {
    const b = new THREE.Bone();
    b.name = name;
    b.position.set(...at);
    b.quaternion.set(...turn);
    return b;
  });
  BONES.forEach(([, parent], i) => { if (parent >= 0) bones[parent].add(bones[i]); });
  bones[0].updateMatrixWorld(true);
  return bones;
}

const long = (bone: number) => Math.hypot(...BONES[bone][2]);
export const THIGH = long(9), SHIN = long(10), HIP = BONES[0][2][1];
const still = makeBones().map((b) => b.getWorldPosition(new THREE.Vector3()));
export const ANKLE = still[10].y;

export const skin = unpack(parts.body);
{
  const { skinIndex, skinWeight } = skin.attributes;
  for (let v = 0; v < skinIndex.count; v++) {
    const share = new Map<number, number>();
    for (let i = 0; i < 4; i++) share.set(skinIndex.getComponent(v, i), (share.get(skinIndex.getComponent(v, i)) ?? 0) + skinWeight.getComponent(v, i));
    ARMS.forEach((arm, i) => {
      const a = share.get(arm) ?? 0, chest = share.get(BONES[arm][1]) ?? 0, both = a + chest;
      if (!a || !chest) return;
      const t = a / both;
      share.set(SHOULDERS[i], both * (1 - Math.abs(2 * t - 1)));
      share.set(arm, both * Math.max(0, 2 * t - 1));
      share.set(BONES[arm][1], both * Math.max(0, 1 - 2 * t));
    });
    const best = [...share].sort((x, y) => y[1] - x[1]).slice(0, 4), all = best.reduce((n, [, w]) => n + w, 0);
    for (let i = 0; i < 4; i++) {
      skinIndex.setComponent(v, i, best[i]?.[0] ?? 0);
      skinWeight.setComponent(v, i, (best[i]?.[1] ?? 0) / all);
    }
  }
}
export const eyes = unpack(parts.eyes);

const STANDING: [THREE.Vector3, THREE.Vector3] = [new THREE.Vector3(), new THREE.Vector3(0, 1, 0)];
/** Clothing cut from the body's own surface, so it bends with it. `level` limits, measured along a line, give clean edges. */
function wear(thick: number, level: [number, number], covers: (x: number, y: number, z: number) => boolean, [origin, way] = STANDING) {
  const g = skin.clone();
  g.morphAttributes = {};
  const p = g.attributes.position, n = g.attributes.normal, corners = skin.index!.array;
  const at = new THREE.Vector3(), out = new THREE.Vector3(), kept: number[] = [];
  const height = (i: number) => at.fromBufferAttribute(p, i).sub(origin).dot(way);
  const heights = Array.from({ length: p.count }, (_, i) => height(i));
  const on = heights.map((h, i) => h > level[0] && h < level[1] && covers(p.getX(i), p.getY(i), p.getZ(i)));
  for (let i = 0; i < corners.length; i += 3) if (on[corners[i]] || on[corners[i + 1]] || on[corners[i + 2]]) kept.push(corners[i], corners[i + 1], corners[i + 2]);
  for (const i of new Set(kept)) {
    out.fromBufferAttribute(n, i).multiplyScalar(thick);
    at.fromBufferAttribute(p, i).add(out).addScaledVector(way, Math.min(level[1], Math.max(level[0], heights[i])) - heights[i] - out.dot(way) * 0.7);
    p.setXYZ(i, at.x, at.y, at.z);
  }
  // For woven patterns: across goes round the body, with the join at the hip knot.
  g.setAttribute('uv', new THREE.Float32BufferAttribute(Array.from({ length: p.count }, (_, i) =>
    [Math.atan2(p.getZ(i) - 0.025, -p.getX(i)) / (Math.PI * 2) + 0.5, (heights[i] - level[0]) / (level[1] - level[0])]).flat(), 2));
  g.setIndex(kept);
  return g;
}

const trunk = (x: number) => Math.abs(x) < 0.24;
/** A band round a limb, from one bone towards the next. */
const round = (bone: number, thick: number, level: [number, number]) => {
  const way = still[bone + 1].clone().sub(still[bone]).normalize(), line = new THREE.Line3(still[bone], still[bone + 1]), near = new THREE.Vector3(), at = new THREE.Vector3();
  return wear(thick, level, (x, y, z) => line.closestPointToPoint(at.set(x, y, z), true, near).distanceTo(at) < 0.085, [still[bone], way]);
};

/** Where headdresses sit, from the head bone. The hair lines below use the same measure. */
export const CROWN: Numbers = [0, -0.054, 0.006];
const onHead = (test: (x: number, y: number, z: number) => boolean) => (x: number, y: number, z: number) =>
  test(Math.abs(x), y - still[4].y - CROWN[1], z - still[4].z - CROWN[2]);
const scalp: [number, number] = [still[4].y - 0.03, 2];
export const outfit = {
  cloth: wear(0.012, [0.765, 1], trunk),
  belt: wear(0.02, [0.985, 1.155], trunk),
  woven: wear(0.0245, [1.03, 1.108], trunk),
  sash: wear(0.027, [0.972, 1.005], trunk),
  knee: wear(0.013, [0.43, 0.57], (x) => x < 0 && x > -0.3),
  forearm: round(6, 0.008, [0.13, 0.18]),
  upperArm: round(11, 0.008, [0.13, 0.17]),
  hair: wear(0.01, scalp, onHead((x, y, z) => y > 0.145 || (x < 0.074 || y > 0.12) && z < 0.06 && y > 0.055 + (z + 0.05) * 0.85)),
  pelt: wear(0.02, scalp, onHead((x, y, z) => y > 0.145 || (x < 0.074 || y > 0.12) && z < 0.075 && y > 0.055 + (z + 0.05) * 0.8)),
  band: wear(0.014, [still[4].y + 0.079, still[4].y + 0.107], () => true),
};
