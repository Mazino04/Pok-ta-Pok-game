// Turns the MakeHuman files in art/makehuman (all CC0) into client/public/body.bin.
// Run: node tools/bake-body.mjs   Change the numbers in SHAPE for another build or face.
import { readFileSync, writeFileSync } from 'node:fs';
import * as THREE from 'three';

// The spectators' bodies come from here too: tools/bake-crowd.mjs runs this with a name and a place to write.
const [WHO = 'player', TO = new URL('../client/public/body.bin', import.meta.url)] = process.argv.slice(2);
const [SHAPE, HEIGHT] = {
  player: [{ 'asian-male-young': 0.6, 'caucasian-male-young': 0.4, 'universal-male-young-maxmuscle-averageweight': 0.85 }, 1.76],
  man: [{ 'asian-male-young': 0.7, 'caucasian-male-young': 0.3, 'universal-male-young-maxmuscle-averageweight': 0.2 }, 1.72],
  woman: [{}, 1.62],
}[WHO];
/** Extra flesh in metres, by the bone it hangs on: hips, spine, chest, neck, head, then arm, elbow, hand, leg, knee, foot. */
const FLESH = [0.004, 0.004, 0.003, 0.002, 0, ...[0, 1].flatMap(() => [0.006, 0.005, 0.001, 0.006, 0.008, 0.001])];
const from = (f) => readFileSync(new URL(`../art/makehuman/${f}`, import.meta.url), 'utf8');

function readObj(file) {
  const v = [], vt = [], groups = {};
  let group = groups.all = [];
  for (const line of from(file).split('\n')) {
    const [kind, ...rest] = line.trim().split(/\s+/);
    if (kind === 'v') v.push(rest.slice(0, 3).map(Number));
    else if (kind === 'vt') vt.push(rest.slice(0, 2).map(Number));
    else if (kind === 'g') group = groups[rest[0]] ??= [];
    else if (kind === 'f') group.push(rest.map((c) => c.split('/').slice(0, 2).map((n) => Number(n) - 1)));
  }
  return { v, vt, groups };
}

const base = readObj('base.obj');
const eyeAt = (s) => new THREE.Box3().setFromPoints(base.groups[`helper-${s}-eye`].flat().map(([i]) => new THREE.Vector3(...base.v[i])));
const eyesBefore = { l: eyeAt('l'), r: eyeAt('r') };
for (const [name, amount] of Object.entries(SHAPE)) {
  for (const line of from(`${name}.target`).split('\n')) {
    if (!/^\d/.test(line)) continue;
    const [i, ...d] = line.trim().split(/\s+/).map(Number);
    d.forEach((n, a) => { base.v[i][a] += n * amount; });
  }
}
const used = [...new Set(base.groups.body.flat().map(([i]) => i))], ys = used.map((i) => base.v[i][1]);
const floor = Math.min(...ys), scale = HEIGHT / (Math.max(...ys) - floor);
const metres = ([x, y, z]) => new THREE.Vector3(x * scale, (y - floor) * scale, z * scale);

// The game moves 17 bones; MakeHuman's 163 are folded into them.
const rig = JSON.parse(from('default.mhskel')), weights = JSON.parse(from('default_weights.mhw')).weights;
const joint = (bone, end = 'head') => {
  const list = rig.joints[rig.bones[bone][end]];
  return list.reduce((sum, i) => sum.add(metres(base.v[i])), new THREE.Vector3()).divideScalar(list.length);
};
const legs = joint('upperleg01.L').add(joint('upperleg01.R')).multiplyScalar(0.5);
const bones = [
  ['hips', -1, legs.clone().add(new THREE.Vector3(0, 0.04, 0))], ['spine', 0, joint('spine04')], ['chest', 1, joint('spine02')], ['neck', 2, joint('neck01')], ['head', 3, joint('head')],
];
for (const [n, s] of [[-1, 'R'], [1, 'L']]) {
  const i = bones.length;
  bones.push([`arm${n}`, 2, joint(`upperarm01.${s}`), joint(`lowerarm01.${s}`)], [`elbow${n}`, i, joint(`lowerarm01.${s}`), joint(`wrist.${s}`)], [`hand${n}`, i + 1, joint(`wrist.${s}`), joint(`finger3-1.${s}`)],
    [`leg${n}`, 0, joint(`upperleg01.${s}`), joint(`lowerleg01.${s}`)], [`knee${n}`, i + 3, joint(`lowerleg01.${s}`), joint(`foot.${s}`)], [`foot${n}`, i + 4, joint(`foot.${s}`)]);
}
const DOWN = new THREE.Vector3(0, -1, 0), turns = [];
for (const [i, [name, parent, at, next]] of bones.entries()) {
  const q = new THREE.Quaternion();
  if (name.startsWith('foot')) {
    const toe = joint(`toe2-1.${name === 'foot1' ? 'L' : 'R'}`).sub(at);
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(toe.x, toe.z));
  } else if (next) {
    // Each limb hangs down its own -y and bends without twisting out of its parent's line.
    const above = turns[parent], way = next.clone().sub(at).normalize();
    q.setFromUnitVectors(DOWN, way.clone().applyQuaternion(above.clone().invert())).premultiply(above);
    if (name.startsWith('arm')) {
      // Turn the upper arm so the elbow is a true hinge that swings the forearm forwards.
      const fore = bones[i + 1][3].clone().sub(next).applyQuaternion(q.clone().invert());
      q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(fore.x, fore.z)));
    }
  }
  turns.push(q);
}
const rest = bones.map(([name, parent, at], i) => {
  const undo = parent < 0 ? new THREE.Quaternion() : turns[parent].clone().invert();
  const p = parent < 0 ? at.clone() : at.clone().sub(bones[parent][2]).applyQuaternion(undo);
  return [name, parent, p.toArray(), undo.multiply(turns[i]).toArray()].map((v) => (Array.isArray(v) ? v.map((n) => +n.toFixed(5)) : v));
});

const folded = (bone) => {
  const s = bone.endsWith('.R') ? 5 : 11;
  if (/^(root|pelvis|spine05)/.test(bone)) return 0;
  if (/^spine0[34]/.test(bone)) return 1;
  if (/^(spine0[12]|breast|clavicle|shoulder)/.test(bone)) return 2;
  if (/^neck0[12]/.test(bone)) return 3;
  if (/^upperarm/.test(bone)) return s;
  if (/^lowerarm/.test(bone)) return s + 1;
  if (/^(wrist|finger|metacarpal)/.test(bone)) return s + 2;
  if (/^upperleg/.test(bone)) return s + 3;
  if (/^lowerleg/.test(bone)) return s + 4;
  if (/^(foot|toe)/.test(bone)) return s + 5;
  return 4; // neck03, head, jaw and face
};
const pull = base.v.map(() => new Float32Array(bones.length));
for (const [bone, list] of Object.entries(weights)) for (const [i, w] of list) pull[i][folded(bone)] += w;

/** One vertex for every different pairing of point and texture position. */
function part(faces, points, uvs, pullOf) {
  const smooth = new Map(), seen = new Map(), out = { position: [], normal: [], uv: [], skinIndex: [], skinWeight: [], index: [] };
  for (const f of faces) {
    const [a, b, c, d] = f.map(([i]) => points[i]);
    const n = d ? c.clone().sub(a).cross(d.clone().sub(b)) : b.clone().sub(a).cross(c.clone().sub(a));
    for (const [i] of f) (smooth.get(i) ?? smooth.set(i, new THREE.Vector3()).get(i)).add(n);
  }
  const vertex = ([i, t]) => {
    const key = `${i}/${t}`;
    if (seen.has(key)) return seen.get(key);
    const best = [...pullOf(i)].map((w, b) => [w, b]).sort((p, q) => q[0] - p[0]).slice(0, 4), total = best.reduce((s, [w]) => s + w, 0);
    if (!total) throw new Error(`point ${i} follows no bone`);
    out.position.push(...points[i].toArray());
    out.normal.push(...smooth.get(i).clone().normalize().toArray());
    out.uv.push(...uvs[t]);
    const w = best.map(([x]) => Math.round((x / total) * 255));
    w[0] += 255 - w.reduce((s, x) => s + x, 0);
    out.skinIndex.push(...best.map(([, b]) => b));
    out.skinWeight.push(...w);
    seen.set(key, seen.size);
    return seen.size - 1;
  };
  for (const f of faces) {
    const [a, b, c, d] = f.map(vertex);
    out.index.push(a, b, c);
    if (d !== undefined) out.index.push(a, c, d);
  }
  if (seen.size > 65535) throw new Error('too many points');
  return out;
}
const thin = base.v.map(metres), outwards = thin.map(() => new THREE.Vector3());
for (const face of base.groups.body) {
  const [a, b, c, d] = face.map(([i]) => thin[i]), n = c.clone().sub(a).cross((d ?? a).clone().sub(b));
  for (const [i] of face) outwards[i].add(n);
}
const full = thin.map((p, i) => p.clone().addScaledVector(outwards[i].normalize(), pull[i].reduce((sum, w, b) => sum + w * FLESH[b], 0)));
const body = part(base.groups.body, full, base.vt, (i) => pull[i]);

/** The body with some of MakeHuman's own bones turned: [axis, angle] by bone name. Every bone below a turned one follows. */
const total = base.v.map(() => 0);
for (const list of Object.values(weights)) for (const [i, w] of list) total[i] += w;
function posed(turned) {
  const ways = {}, way = (bone) => ways[bone] ??= (() => {
    const m = rig.bones[bone].parent ? way(rig.bones[bone].parent).clone() : new THREE.Matrix4();
    if (!turned[bone]) return m;
    const at = joint(bone), move = (v) => new THREE.Matrix4().makeTranslation(v);
    return m.multiply(move(at)).multiply(new THREE.Matrix4().makeRotationAxis(...turned[bone])).multiply(move(at.clone().negate()));
  })();
  const out = full.map(() => new THREE.Vector3());
  for (const [bone, list] of Object.entries(weights)) for (const [i, w] of list) out[i].addScaledVector(full[i].clone().applyMatrix4(way(bone)), w / total[i]);
  return part(base.groups.body, out.map((p, i) => (total[i] ? p : full[i])), base.vt, (i) => pull[i]);
}
const rad = THREE.MathUtils.degToRad, fist = {};
for (const s of ['L', 'R']) {
  const knuckles = joint(`finger5-1.${s}`).sub(joint(`finger2-1.${s}`)).normalize(), along = joint(`finger3-2.${s}`).sub(joint(`finger3-1.${s}`));
  const palm = knuckles.clone().cross(along).normalize(), sign = Math.sign(palm.dot(joint(`finger1-3.${s}`).sub(joint(`finger2-1.${s}`))));
  for (const n of [2, 3, 4, 5]) [72, 95, 65].forEach((angle, i) => { fist[`finger${n}-${i + 1}.${s}`] = [knuckles, rad(angle) * sign]; });
  // The thumb folds across the fingers.
  const thumb = joint(`finger1-3.${s}`).sub(joint(`finger1-1.${s}`)), over = joint(`finger3-1.${s}`).addScaledVector(palm, 0.035 * sign).sub(joint(`finger1-1.${s}`));
  const axis = thumb.cross(over).normalize();
  [12, 38, 45].forEach((angle, i) => { fist[`finger1-${i + 1}.${s}`] = [axis, rad(angle)]; });
}
const morphs = [posed(fist), posed({ jaw: [new THREE.Vector3(1, 0, 0), rad(15)] })].map((to) => {
  const id = [], by = [], turn = [];
  for (let i = 0; i < body.position.length; i += 3) {
    const d = [0, 1, 2].map((a) => to.position[i + a] - body.position[i + a]);
    if (Math.hypot(...d) < 0.0002) continue;
    id.push(i / 3);
    by.push(...d);
    turn.push(...[0, 1, 2].map((a) => to.normal[i + a] - body.normal[i + a]));
  }
  return { id, by, turn };
});

// The eyeballs are a separate model: put each where the shaped face now has its eye.
const eye = readObj('low-poly.obj'), headOnly = bones.map((_, i) => Number(i === 4));
const eyePoints = eye.v.map((p) => {
  const s = p[0] > 0 ? 'l' : 'r', a = eyesBefore[s], b = eyeAt(s), at = new THREE.Vector3(...p);
  const grow = b.getSize(new THREE.Vector3()).x / a.getSize(new THREE.Vector3()).x;
  return metres(at.sub(a.getCenter(new THREE.Vector3())).multiplyScalar(grow).add(b.getCenter(new THREE.Vector3())).toArray());
});
const eyes = part(Object.values(eye.groups).flat(), eyePoints, eye.vt, () => headOnly);

const chunks = [], header = { bones: rest, parts: {} };
let offset = 0;
const put = (array) => {
  const b = Buffer.from(array.buffer, array.byteOffset, array.byteLength), pad = Buffer.alloc((4 - (b.length % 4)) % 4);
  chunks.push(b, pad);
  const at = offset;
  offset += b.length + pad.length;
  return at;
};
for (const [name, g] of Object.entries({ body, eyes })) {
  header.parts[name] = {
    points: g.position.length / 3, corners: g.index.length,
    position: put(Int16Array.from(g.position, (n) => Math.round(n * 16000))), normal: put(Int8Array.from(g.normal, (n) => Math.round(n * 127))),
    uv: put(Uint16Array.from(g.uv, (n) => Math.round(Math.min(1, Math.max(0, n)) * 65535))),
    skinIndex: put(Uint8Array.from(g.skinIndex)), skinWeight: put(Uint8Array.from(g.skinWeight)), index: put(Uint16Array.from(g.index)),
  };
}
header.parts.body.morphs = morphs.map(({ id, by, turn }) => ({ points: id.length, id: put(Uint16Array.from(id)), by: put(Int16Array.from(by, (n) => Math.round(n * 16000))), turn: put(Int8Array.from(turn, (n) => Math.round(n * 63))) }));
let text = JSON.stringify(header);
text += ' '.repeat((4 - ((Buffer.byteLength(text) + 4) % 4)) % 4);
const size = Buffer.alloc(4);
size.writeUInt32LE(Buffer.byteLength(text));
const file = Buffer.concat([size, Buffer.from(text), ...chunks]);
writeFileSync(TO, file);
console.log(`${(file.length / 1024).toFixed(0)} KB, ${body.position.length / 3} points, ${body.index.length / 3} triangles, eyes ${eyes.index.length / 3}`);
for (const [i, [name, , at]] of bones.entries()) console.log(name.padEnd(8), at.toArray().map((n) => n.toFixed(3)).join(' '), '| turn', turns[i].toArray().map((n) => n.toFixed(3)).join(' '));
