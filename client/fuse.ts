import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** Joins the plain meshes directly under `parent` that share a material, so each material is one drawing order for the phone, not dozens. */
export function fuse(parent: THREE.Object3D) {
  const alike = new Map<THREE.Material, THREE.Mesh[]>();
  for (const m of parent.children) {
    if (m instanceof THREE.Mesh && m.constructor === THREE.Mesh && !m.children.length) alike.set(m.material, [...(alike.get(m.material) ?? []), m]);
  }
  for (const [material, meshes] of alike) {
    if (meshes.length < 2) continue;
    const joined = new THREE.Mesh(mergeGeometries(meshes.map((m) => { m.updateMatrix(); return m.geometry.clone().applyMatrix4(m.matrix); })), material);
    joined.castShadow = meshes[0].castShadow;
    joined.receiveShadow = meshes[0].receiveShadow;
    parent.remove(...meshes);
    parent.add(joined);
  }
}
