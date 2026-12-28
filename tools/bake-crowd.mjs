// Makes the spectators from the same MakeHuman body as the players: dressed, posed and thinned out for the distance they stand at.
// Run: node tools/bake-crowd.mjs   Writes client/public/crowd.bin. Each figure has two poses, and the game moves between them.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { MeshoptSimplifier } from 'three/addons/libs/meshopt_simplifier.module.js';

const SKIN = 0, SHIRT = 1, LOWER = 2, HAIR = 3, SHOE = 4, WHITE = 5, IRIS = 6, STRAW = 7;
const V = (x, y, z) => new THREE.Vector3(x, y, z);
await MeshoptSimplifier.ready;

async function body(who) {
  const dir = mkdtempSync(`${tmpdir()}/crowd-`), file = `${dir}/${who}.bin`;
  execFileSync(process.execPath, [fileURLToPath(new URL('bake-body.mjs', import.meta.url)), who, file]);
  const bytes = readFileSync(file);
  rmSync(dir, { recursive: true });
  globalThis.fetch = async () => new Response(bytes);
  return import(`../client/body.ts?${who}`);
}

/** A piece of a figure: lists of points with everything that stays the same in every pose. */
const empty = () => ({ p: [], n: [], uv: [], bone: [], weight: [], dye: [], index: [] });

function figureMaker(b, woman) {
  const rest = b.makeBones(), at = rest.map((x) => x.getWorldPosition(V())), { position: P, normal: N, uv: UV, skinIndex: B, skinWeight: W } = b.skin.attributes;
  const corners = b.skin.index.array, main = Array.from({ length: P.count }, (_, i) => B.getX(i));
  const along = (i, bone) => V().fromBufferAttribute(P, i).sub(at[bone]).dot(at[bone + 1].clone().sub(at[bone])) / at[bone].distanceToSquared(at[bone + 1]);
  const hip = at[0].y, y = (i) => P.getY(i), isArm = (m) => m === 5 || m === 11, isLeg = (m) => m === 8 || m === 14, isShin = (m) => m === 9 || m === 15;
  const sleeve = woman ? 0.5 : 0.68;
  const hem = hip - (woman ? -0.035 : 0.075);
  const inShirt = (i) => (main[i] <= 2 || isLeg(main[i]) || (isArm(main[i]) && along(i, main[i]) < sleeve)) && y(i) > hem;
  const inLower = (i) => (main[i] === 0 || isLeg(main[i]) || isShin(main[i])) && y(i) < hip - 0.01 && y(i) > 0.09;
  const inShoe = (i) => main[i] === 10 || main[i] === 16 || (isShin(main[i]) && y(i) <= 0.1);
  const inHair = (i) => {
    const x = Math.abs(P.getX(i)), h = y(i) - at[4].y + 0.054, z = P.getZ(i) - at[4].z - 0.006;
    if (main[i] !== 4) return false;
    // Women wear it combed back into the braid.
    if (woman) return h > 0.128 || (z < -0.02 && h > 0.01 && x < 0.08) || (z < 0.075 && h > 0.06 + Math.max(0, z + 0.03) * 0.6 && (x < 0.07 || h > 0.09));
    return h > 0.145 || ((x < 0.074 || h > 0.12) && z < 0.06 && h > 0.055 + (z + 0.05) * 0.85);
  };

  /** Points that share a place, so seams in the picture do not tear the cloth. */
  const weld = (() => {
    const seen = new Map();
    return Array.from({ length: P.count }, (_, i) => {
      const key = [P.getX(i), P.getY(i), P.getZ(i)].join();
      return seen.get(key) ?? (seen.set(key, i), i);
    });
  })();

  /** What clothes hide, less a margin of three steps in from their edges, so that skin always reaches under a hem. */
  const hidden = (test) => {
    let on = Array.from({ length: P.count }, (_, i) => test(i));
    for (let k = 0; k < 3; k++) {
      const bare = new Set();
      for (let i = 0; i < corners.length; i += 3) { const t = [corners[i], corners[i + 1], corners[i + 2]]; if (t.some((j) => !on[weld[j]])) t.forEach((j) => bare.add(weld[j])); }
      on = on.map((v, i) => v && !bare.has(weld[i]));
    }
    return (i) => on[weld[i]];
  };

  /** Cloth spans hollows and falls straight from the widest place above it, so a shirt shows no body shape beneath. */
  function drape(pos) {
    const DIRS = 48, z0 = at[1].z, top = at[5].y - 0.03, way = Array.from({ length: DIRS }, (_, d) => [Math.sin((d / DIRS) * Math.PI * 2), Math.cos((d / DIRS) * Math.PI * 2)]);
    const reach = new Array(DIRS).fill(0), trunk = [...pos].filter(([i, p]) => (main[i] <= 2 || isLeg(main[i])) && p.y < top).sort((a, b) => b[1].y - a[1].y);
    for (const [, p] of trunk) {
      way.forEach(([x, z], d) => { reach[d] = Math.max(reach[d], p.x * x + (p.z - z0) * z); });
      const r = Math.hypot(p.x, p.z - z0), ux = p.x / r, uz = (p.z - z0) / r;
      const out = Math.min(...way.map(([x, z], d) => { const c = x * ux + z * uz; return c > 0.2 ? reach[d] / c : 9; }));
      const far = r + (out - r) * Math.min(1, (top - p.y) / 0.05);
      p.x = ux * far; p.z = z0 + uz * far;
    }
  }

  /** Cuts out the triangles that `keep` picks, moves them `thick` outwards, and smooths them so cloth does not show every muscle. */
  function cut(keep, dye, target, { thick = 0, smooth = 0, lock = false, level = -1, loose = false, least = thick * 0.6, morph } = {}) {
    const tri = [];
    for (let i = 0; i < corners.length; i += 3) if (keep(corners[i], corners[i + 1], corners[i + 2])) tri.push(corners[i], corners[i + 1], corners[i + 2]);
    const pos = new Map(), near = new Map(), sides = new Map();
    for (const i of tri) if (!pos.has(weld[i])) {
      const w = weld[i], p = V().fromBufferAttribute(P, w);
      if (morph) b.skin.morphAttributes.position.forEach((m, k) => p.addScaledVector(V().fromBufferAttribute(m, w), morph[k]));
      pos.set(w, p.addScaledVector(V().fromBufferAttribute(N, w), thick));
      near.set(w, new Set());
    }
    for (let i = 0; i < tri.length; i += 3) for (const [a, c] of [[0, 1], [1, 2], [2, 0]]) {
      const u = weld[tri[i + a]], v = weld[tri[i + c]], key = u < v ? `${u},${v}` : `${v},${u}`;
      near.get(u).add(v); near.get(v).add(u);
      sides.set(key, (sides.get(key) ?? 0) + 1);
    }
    const edge = new Set([...sides].filter(([, n]) => n === 1).flatMap(([k]) => k.split(',').map(Number)));
    for (let k = 0; k < smooth; k++) {
      const next = new Map();
      for (const [i, p] of pos) {
        if (edge.has(i) && k > 7) { next.set(i, p); continue; }
        // Hems are smoothed along themselves only, which also makes them straight.
        const list = [...near.get(i)].filter((j) => !edge.has(i) || edge.has(j)), mid = list.reduce((s, j) => s.add(pos.get(j)), V()).divideScalar(list.length || 1);
        // Every second step swells a little, so smoothing does not shrink the garment.
        next.set(i, list.length ? p.clone().lerp(mid, k % 2 ? -0.52 : 0.5) : p);
      }
      for (const [i, p] of next) pos.set(i, p);
    }
    // It never sinks into the body.
    if (thick) for (const [i, p] of pos) { const n = V().fromBufferAttribute(N, i), out = p.clone().sub(V().fromBufferAttribute(P, i)).dot(n); if (out < least) p.addScaledVector(n, least - out); }
    if (loose) drape(pos);
    // Cloth hangs to one straight line.
    for (const i of edge) {
      const p = pos.get(i), m = main[i];
      if (Math.abs(y(i) - level) < 0.05) p.y = level;
      else if (loose && isArm(m)) {
        const arm = at[m + 1].clone().sub(at[m]);
        p.addScaledVector(arm, sleeve - 0.04 - p.clone().sub(at[m]).dot(arm) / arm.lengthSq());
      }
    }
    const normal = new Map([...pos.keys()].map((i) => [i, V()]));
    for (let i = 0; i < tri.length; i += 3) {
      const [a, c, d] = [0, 1, 2].map((k) => weld[tri[i + k]]), n = pos.get(c).clone().sub(pos.get(a)).cross(pos.get(d).clone().sub(pos.get(a)));
      for (const k of [a, c, d]) normal.get(k).add(n);
    }
    const out = empty(), id = new Map();
    for (const i of tri) {
      const key = dye === SKIN ? i : weld[i];
      if (!id.has(key)) {
        id.set(key, id.size);
        out.p.push(...pos.get(weld[i]).toArray()); out.n.push(...normal.get(weld[i]).normalize().toArray()); out.uv.push(UV.getX(i), UV.getY(i));
        // A sleeve follows the upper arm alone; the bend of the elbow would tear its end.
        out.bone.push(...[B.getX(i), B.getY(i), B.getZ(i), B.getW(i)].map((m) => (loose && (m === 6 || m === 12) ? m - 1 : m))); out.weight.push(W.getX(i), W.getY(i), W.getZ(i), W.getW(i)); out.dye.push(dye);
      }
      out.index.push(id.get(key));
    }
    return thinOut(out, target, lock);
  }
  function thinOut(part, target, lock) {
    if (part.index.length / 3 <= target) return part;
    const n = part.p.length / 3, extra = new Float32Array(n * 5);
    for (let i = 0; i < n; i++) extra.set([...part.n.slice(i * 3, i * 3 + 3), ...part.uv.slice(i * 2, i * 2 + 2)], i * 5);
    const [index] = MeshoptSimplifier.simplifyWithAttributes(new Uint32Array(part.index), new Float32Array(part.p), 3, extra, 5, [0.4, 0.4, 0.4, 0.5, 0.5], null, target * 3, 1, lock ? ['LockBorder'] : []);
    return { ...part, index: [...index] };
  }
  /** A turned shape such as a skirt or hat: `ring(a, t)` gives the point at angle a and step t, `hold(t)` the bones that carry it. */
  function turned(dye, round, steps, ring, hold, flip = false) {
    const g = new THREE.BufferGeometry(), p = [], index = [], out = empty();
    for (let s = 0; s <= steps; s++) for (let a = 0; a < round; a++) p.push(...ring((a / round) * Math.PI * 2, s / steps));
    for (let s = 0; s < steps; s++) for (let a = 0; a < round; a++) {
      const [i, j] = [s * round + a, s * round + ((a + 1) % round)];
      index.push(...(flip ? [i, j, i + round, j, j + round, i + round] : [i, i + round, j, j, i + round, j + round]));
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(index); g.computeVertexNormals();
    for (let i = 0; i < p.length / 3; i++) {
      const [one, two, w] = hold(Math.floor(i / round) / steps);
      out.uv.push(0, 0); out.dye.push(dye); out.bone.push(one, two, 0, 0); out.weight.push(1 - w, w, 0, 0);
    }
    return { ...out, p, n: [...g.attributes.normal.array], index };
  }
  const eyeballs = (() => {
    const e = b.eyes.attributes, out = empty(), count = e.position.count, mid = [V(), V()], n = [0, 0], side = (i) => Number(e.position.getX(i) > 0);
    for (let i = 0; i < count; i++) { mid[side(i)].add(V().fromBufferAttribute(e.position, i)); n[side(i)]++; }
    mid.forEach((m, k) => m.divideScalar(n[k]));
    for (let i = 0; i < count; i++) {
      const p = V().fromBufferAttribute(e.position, i), way = p.clone().sub(mid[side(i)]).normalize();
      out.p.push(...p.toArray()); out.n.push(...way.toArray()); out.uv.push(0, 0); out.bone.push(4, 0, 0, 0); out.weight.push(1, 0, 0, 0); out.dye.push(way.z > 0.8 ? IRIS : WHITE);
    }
    // Only the front of an eye is ever seen.
    for (let i = 0; i < b.eyes.index.count; i += 3) { const t = [0, 1, 2].map((k) => b.eyes.index.getX(i + k)); if (t.some((k) => out.n[k * 3 + 2] > 0.2)) out.index.push(...t); }
    return out;
  })();

  return ({ l, r, l2 = l, r2 = r, fist = 0, mouth = 0, lean = 0, turn = 0.2, hat = false, weight = 1 }) => {
    const morph = [fist, mouth], covered = hidden((i) => inShirt(i) || inHair(i) || inShoe(i) || (woman ? main[i] <= 2 || (isLeg(main[i]) && y(i) > 0.52) : inLower(i)));
    const all = (test) => (...t) => t.every(test), bare = (head) => (...t) => !t.every(covered) && t.some((i) => main[i] === 3 || main[i] === 4) === head;
    const parts = [
      cut(bare(true), SKIN, 950, { morph, lock: true }), cut(bare(false), SKIN, woman ? 620 : 460, { morph, lock: true }), eyeballs,
      cut(all(inShirt), SHIRT, 430, { thick: woman ? 0.018 : 0.027, smooth: woman ? 40 : 60, level: hem, loose: true, least: 0.011 }),
      cut(all(inHair), HAIR, 210, { thick: 0.013, smooth: 2 }), cut(all(inShoe), SHOE, 130, { thick: 0.007, smooth: 1 }),
    ];
    if (woman) {
      const top = hip + 0.05, low = 0.36;
      let wide = 0, deep = 0;
      for (let i = 0; i < P.count; i++) if (main[i] <= 1 && Math.abs(y(i) - top) < 0.03) { wide = Math.max(wide, Math.abs(P.getX(i))); deep = Math.max(deep, Math.abs(P.getZ(i) - at[0].z)); }
      parts.push(turned(LOWER, 30, 7, (a, t) => {
        const out = 0.036 + Math.min(1, t * 2.6) * 0.045 + t * 0.055, fold = 1 + Math.cos(a * 9 + Math.sin(a * 2)) * 0.05 * t;
        return [Math.sin(a) * (wide + out) * fold, top + (low - top) * t, at[0].z + Math.cos(a) * (deep + out) * fold];
      }, () => [0, 0, 0]));
      // A long braid down the back.
      const line = new THREE.CatmullRomCurve3([V(0, at[4].y + 0.03, at[4].z - 0.085), V(0, at[4].y - 0.05, at[4].z - 0.105), V(0, at[4].y - 0.17, at[2].z - 0.135), V(0, at[4].y - 0.34, at[2].z - 0.15)]);
      parts.push(turned(HAIR, 7, 14, (a, t) => {
        const c = line.getPoint(t), thick = (0.031 - 0.013 * t) * (1 + 0.16 * Math.sin(t * 40)) * (t === 1 ? 0.2 : 1);
        return [c.x + Math.sin(a) * thick, c.y, c.z + Math.cos(a) * thick];
      }, (t) => [4, 2, Math.min(1, t * 1.6)]));
    } else parts.push(cut(all(inLower), LOWER, 420, { thick: 0.013, smooth: 20, least: 0.006 }));
    if (hat) {
      const c = V(0, at[4].y + 0.062, at[4].z + 0.012);
      const shape = [[0.2, -0.012], [0.19, -0.004], [0.112, 0.008], [0.106, 0.085], [0.078, 0.122], [0, 0.118]];
      parts.push(turned(STRAW, 22, shape.length - 1, (a, t) => {
        const [wide, up] = shape[Math.round(t * (shape.length - 1))];
        return [Math.sin(a) * wide * 0.92, c.y + up + (wide > 0.15 ? Math.abs(Math.sin(a)) * 0.028 : 0), c.z + Math.cos(a) * wide * 1.08];
      }, () => [4, 0, 0], true));
    }

    const inverse = rest.map((x) => x.matrixWorld.clone().invert());
    const stand = (arms, way) => {
      const bones = b.makeBones(), s = weight;
      for (const i of [5, 6, 7, 11, 12, 13, 8, 9, 14, 15]) bones[i].quaternion.identity();
      arms.forEach(([out, fore, elbow, inward], i) => {
        const side = i ? 1 : -1;
        bones[i ? 11 : 5].rotation.set(fore, -side * inward, side * out, 'XZY');
        bones[i ? 12 : 6].rotation.x = elbow;
        // The weight rests on one leg; the other knee is loose.
        const easy = side === s ? 0 : 1;
        bones[i ? 14 : 8].rotation.set(-0.16 * easy, 0, side * (0.05 + 0.07 * easy) + s * 0.05);
        bones[i ? 15 : 9].rotation.x = 0.26 * easy;
        bones[i ? 16 : 10].rotation.set(-0.1 * easy, side * (0.18 + 0.2 * easy), -s * 0.05);
      });
      bones[0].rotation.z = -s * 0.05;
      bones[1].rotation.set(lean + way * 0.025, way * 0.05, s * 0.08 + way * 0.03);
      bones[2].rotation.set(lean * 0.5, way * 0.05, -s * 0.02);
      bones[4].rotation.set(-lean, turn * way, -s * 0.02 - way * 0.04);
      bones[0].updateMatrixWorld(true);
      return bones.map((x, i) => x.matrixWorld.clone().multiply(inverse[i]));
    };
    const poses = [stand([l, r], -1), stand([l2, r2], 1)], fig = { p: [], n: [], uv: [], by: [], dye: [], index: [] };
    const bend = (part, i, m, list, w) => {
      const v = V(...list.slice(i * 3, i * 3 + 3)), sum = V();
      for (let k = 0; k < 4; k++) if (part.weight[i * 4 + k]) sum.addScaledVector(w ? v.clone().applyMatrix4(m[part.bone[i * 4 + k]]) : v.clone().transformDirection(m[part.bone[i * 4 + k]]), part.weight[i * 4 + k]);
      return sum;
    };
    for (const part of parts) {
      const id = new Map();
      for (const i of part.index) {
        if (!id.has(i)) {
          id.set(i, fig.p.length / 3);
          const a = bend(part, i, poses[0], part.p, true), c = bend(part, i, poses[1], part.p, true);
          fig.p.push(...a.toArray()); fig.by.push(...c.toArray()); fig.n.push(...bend(part, i, poses[0], part.n, false).normalize().toArray()); fig.uv.push(...part.uv.slice(i * 2, i * 2 + 2));
          fig.dye.push(part.dye[i], Math.round(part.p[i * 3 + 1] * 120), Number(woman), Math.max(0, Math.min(255, Math.round(part.p[i * 3] * 250 + 128))));
        }
        fig.index.push(id.get(i));
      }
    }
    for (const list of [fig.p, fig.by]) {
      const floor = list.reduce((m, v, i) => (i % 3 === 1 ? Math.min(m, v) : m), 9);
      for (let i = 1; i < list.length; i += 3) list[i] -= floor;
    }
    fig.by = fig.by.map((v, i) => v - fig.p[i]);
    // Where a flag stick would be held: the middle of the right hand.
    const palm = at[13].clone().lerp(at[12], -0.33).applyMatrix4(poses[0][13]);
    return { ...fig, palm: palm.toArray().map((v) => +v.toFixed(3)) };
  };
}

// One arm: out to the side, forward and up (negative), elbow bend (negative), turned in across the body. The same measure as in client/athlete.ts.
const HANG = [0.13, 0.02, -0.22, 0.1], HIP = [0.72, 0.42, -1.5, 0.95], FLAG = [0.5, -2.05, -0.8, 0.1];
const CLAP = [0.1, -0.72, -1.5, 0.62], OPEN = [0.32, -0.66, -1.4, 0.25], UP = [0.42, -2.65, -0.35, 0], UP2 = [0.6, -2.25, -1.05, 0], FRONT = [0.1, -0.22, -1.25, 0.78];
const CAST = {
  man: [
    { l: UP, r: UP, l2: UP2, r2: UP2, fist: 1, mouth: 1, lean: -0.06 },
    { l: HANG, r: FLAG, r2: [0.56, -2, -0.86, 0.1], fist: 0.9, mouth: 0.5, weight: -1, flag: true },
    { l: CLAP, r: CLAP, l2: OPEN, r2: OPEN, mouth: 0.25, hat: true },
    { l: HIP, r: HIP, fist: 0.3, turn: 0.35, weight: -1, hat: true },
    { l: HANG, r: HIP, r2: HIP, fist: 0.3, turn: 0.4 },
  ],
  woman: [
    { l: CLAP, r: CLAP, l2: OPEN, r2: OPEN, mouth: 0.5 },
    { l: UP, r: UP2, l2: UP2, r2: UP, mouth: 1, lean: -0.05, weight: -1 },
    { l: HANG, r: FLAG, r2: [0.56, -2, -0.86, 0.1], fist: 0.9, mouth: 0.4, flag: true },
    { l: FRONT, r: FRONT, turn: 0.35, weight: -1 },
  ],
};
const chunks = [], figures = [];
let offset = 0;
const put = (array) => {
  const b = Buffer.from(array.buffer), at = offset;
  chunks.push(b, Buffer.alloc((4 - (b.length % 4)) % 4));
  offset += b.length + ((4 - (b.length % 4)) % 4);
  return at;
};
for (const [who, cast] of Object.entries(CAST)) {
  const make = figureMaker(await body(who), who === 'woman');
  for (const { flag = false, ...pose } of cast) {
    const f = make(pose), points = f.p.length / 3;
    if (points > 65535) throw new Error('too many points');
    figures.push({
      flag: flag ? f.palm : null, points, corners: f.index.length,
      position: put(Int16Array.from(f.p, (n) => Math.round(n * 12000))), by: put(Int16Array.from(f.by, (n) => Math.round(n * 12000))), normal: put(Int8Array.from(f.n, (n) => Math.round(n * 127))),
      uv: put(Uint16Array.from(f.uv, (n) => Math.round(Math.min(1, Math.max(0, n)) * 65535))), dye: put(Uint8Array.from(f.dye)), index: put(Uint16Array.from(f.index)),
    });
    console.log(who, points, 'points', f.index.length / 3, 'triangles', flag ? `flag at ${f.palm}` : '');
  }
}
let text = JSON.stringify(figures);
text += ' '.repeat((4 - ((Buffer.byteLength(text) + 4) % 4)) % 4);
const size = Buffer.alloc(4);
size.writeUInt32LE(Buffer.byteLength(text));
const file = Buffer.concat([size, Buffer.from(text), ...chunks]);
writeFileSync(new URL('../client/public/crowd.bin', import.meta.url), file);
console.log(`${(file.length / 1024).toFixed(0)} KB`);
