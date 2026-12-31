import * as THREE from 'three';
import { SKINS, SKIN_LIGHT, skinMap } from './athlete.ts';

// Spectators with the same human body and skin as the players, dressed and posed by tools/bake-crowd.mjs.

interface Figure { flag: [number, number, number] | null; points: number; corners: number; position: number; by: number; normal: number; uv: number; dye: number; index: number }
const file = await (await fetch('/crowd.bin')).arrayBuffer();
const headerSize = new DataView(file).getUint32(0, true);
const figures: Figure[] = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 4, headerSize)));

function unpack(f: Figure) {
  const at = (offset: number) => 4 + headerSize + offset, g = new THREE.BufferGeometry();
  const metres = (offset: number) => new THREE.BufferAttribute(Float32Array.from(new Int16Array(file, at(offset), f.points * 3), (n) => n / 12000), 3);
  g.setAttribute('position', metres(f.position));
  g.setAttribute('by', metres(f.by)); // the way to the second pose
  g.setAttribute('normal', new THREE.BufferAttribute(Float32Array.from(new Int8Array(file, at(f.normal), f.points * 3), (n) => n / 127), 3));
  g.setAttribute('uv', new THREE.BufferAttribute(new Uint16Array(file, at(f.uv), f.points * 2), 2, true));
  g.setAttribute('dye', new THREE.BufferAttribute(new Uint8Array(file, at(f.dye), f.points * 4), 4)); // what it is made of, its height before posing, whether a woman wears it, and its place from left to right
  g.setIndex(new THREE.BufferAttribute(new Uint16Array(file, at(f.index), f.corners), 1));
  return g;
}

const SHIRTS = ['#ff8500', '#ff8500', '#004d9d', '#1d3f94', '#b3202c', '#e9e4d6', '#d49a2a', '#2b7a55', '#c2603a', '#4f8fbd', '#e9e4d6', '#3a3f4a'];
const TROUSERS = ['#2a3344', '#4a4034', '#23211f', '#5b6472', '#8a7a5c'];
const SKIRTS = ['#8e1f3c', '#1f4a86', '#1f6b4a', '#5a2a6e', '#22242c'];

/** Between them, the poses take turns. `shade` is the drifting cloud shade that everything outdoors gets. */
const MOVE = `
  float beat = sin(time * (1.5 + 1.6 * mood.x) + mood.y);
  transformed += by * smoothstep(-1., 1., beat * mood.z);
  vDye = dye; vSkin = skinTone; vTop = topTone; vLow = lowTone;`;
const TINT = `
  float part = floor(vDye.x + .5), high = vDye.y / 120.;
  vec3 cloth = vec3(0.);
  if (part < .5) diffuseColor.rgb *= vSkin;
  else {
    // A little unevenness, so that cloth and hair do not look like plastic.
    float weave = .84 + .3 * noise(vec2(wPos.x + wPos.z, wPos.y) * 9.) ;
    if (part < 1.5) {
      cloth = vTop;
      if (vDye.z > .5) {
        // A huipil: white cotton with bright embroidery across the chest and sleeves.
        float row = floor((high - 1.17) * 64.), across = fract(vDye.w / 250. * 20. + mod(row, 2.) * .5);
        if (high > 1.17 && high < 1.31) cloth = mix(vLow, mod(row, 3.) < 1. ? vec3(.75, .28, .03) : vec3(.62, .03, .07), step(.5, across));
      }
    } else if (part < 2.5) {
      cloth = vLow;
      if (vDye.z > .5) cloth = mix(cloth, vec3(.8, .6, .25), .75 * step(.82, fract(high * 9.)) * step(high, .75)); // woven stripes above the hem
    } else if (part < 3.5) cloth = vec3(.016, .012, .01);
    else if (part < 4.5) cloth = vec3(.07, .045, .03);
    else if (part < 5.5) { cloth = vec3(.42, .39, .36); weave = 1.; }
    else if (part < 6.5) { cloth = vec3(.02, .01, .007); weave = 1.; }
    else { cloth = vec3(.62, .45, .2); weave *= .9 + .2 * step(.5, fract(high * 110.)); }
    diffuseColor.rgb = cloth * weave;
  }`;

type Extend = <M extends THREE.Material>(material: M, code: { move?: string; tint?: string }) => M;

/** Places people and returns them, with the spot of every hand that holds a flag. */
export function crowd(people: THREE.Matrix4[], rnd: () => number, extend: Extend, shade: string) {
  const group = new THREE.Group(), hands: THREE.Vector3[] = [];
  const material = extend(new THREE.MeshStandardMaterial({ map: skinMap, roughness: 0.72 }), { move: MOVE, tint: TINT + shade });
  const inner = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    inner.call(material, shader, renderer);
    const both = 'varying vec4 vDye; varying vec3 vSkin, vTop, vLow;\n';
    shader.vertexShader = `attribute vec3 by, skinTone, topTone, lowTone, mood; attribute vec4 dye; ${both}` + shader.vertexShader;
    shader.fragmentShader = both + shader.fragmentShader;
  };
  const pick = (list: string[]) => new THREE.Color(list[Math.floor(rnd() * list.length)]);
  figures.forEach((f, k) => {
    const mine = people.filter((_, i) => i % figures.length === k), g = unpack(f), n = mine.length;
    const mesh = new THREE.InstancedMesh(g, material, n), own = { skinTone: [] as number[], topTone: [] as number[], lowTone: [] as number[], mood: [] as number[] };
    const woman = g.attributes.dye.getZ(0) > 0;
    mine.forEach((m, i) => {
      mesh.setMatrixAt(i, m);
      own.skinTone.push(...pick(SKINS).multiplyScalar(1 / SKIN_LIGHT).toArray());
      own.topTone.push(...(woman ? new THREE.Color('#ece7da') : pick(SHIRTS)).toArray());
      own.lowTone.push(...pick(woman ? SKIRTS : TROUSERS).toArray());
      // Quick for some, slow for others, and never in step.
      own.mood.push(f.flag ? 0.3 : rnd(), rnd() * 6.28, 0.7 + rnd() * 0.3);
      if (f.flag) hands.push(new THREE.Vector3(...f.flag).applyMatrix4(m));
    });
    for (const [name, list] of Object.entries(own)) g.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(list), 3));
    group.add(mesh);
  });

  // Soft shade under the feet, which costs far less than real shadows.
  const disc = new THREE.CircleGeometry(0.42, 20).rotateX(-Math.PI / 2).translate(0, 0.02, 0), dark = new Float32Array(disc.attributes.position.count * 4);
  dark[3] = 0.55; // black in the middle, clear at the rim
  disc.setAttribute('color', new THREE.BufferAttribute(dark, 4));
  const shadows = new THREE.InstancedMesh(disc, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false }), people.length);
  people.forEach((m, i) => shadows.setMatrixAt(i, m));
  group.add(shadows);
  return { group, hands };
}
