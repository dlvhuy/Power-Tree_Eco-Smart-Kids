import { useState } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const GLB_MAGIC = 0x46546c67;
const cache = new Map<string, Promise<THREE.Group | null>>();
const loaded = new Map<string, THREE.Group | null>();

export const MODEL_IDS = [
  'storm_drain', 'piezo_tile', 'median_strip', 'power_tree', 'fountain_basin', 'street_lamp', 'building_a',
  'building_b', 'building_c', 'roadside_tree', 'car_sedan', 'car_hatchback', 'car_suv', 'underground_tank',
];

function fetchGLB(id: string): Promise<THREE.Group | null> {
  let p = cache.get(id);
  if (!p) {
    p = (async () => {
      const res = await fetch(`${import.meta.env.BASE_URL}models/${id}.glb`);
      if (!res.ok) return null;
      const buf = await res.arrayBuffer();
      if (buf.byteLength < 12 || new DataView(buf).getUint32(0, true) !== GLB_MAGIC) return null;
      const gltf = await new GLTFLoader().parseAsync(buf, '');
      return gltf.scene;
    })();
    cache.set(id, p);
  }
  return p;
}

export function modelsReady(): boolean {
  return MODEL_IDS.every((id) => loaded.has(id));
}

export async function preloadModels(onProgress: (done: number, total: number) => void): Promise<void> {
  let done = 0;
  await Promise.all(
    MODEL_IDS.map(async (id) => {
      loaded.set(id, await fetchGLB(id));
      onProgress(++done, MODEL_IDS.length);
    }),
  );
}

export function useModel(id: string, createFallback: () => THREE.Object3D): THREE.Object3D {
  const [model] = useState(() => {
    const glb = loaded.get(id);
    return glb ? prepare(glb.clone(true)) : createFallback();
  });
  return model;
}

function prepare(root: THREE.Object3D): THREE.Object3D {
  root.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  return root;
}

export interface Part {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
}

function flipWinding(g: THREE.BufferGeometry) {
  if (g.index) {
    const idx = g.index.array;
    for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
    return;
  }
  for (const attr of Object.values(g.attributes)) {
    const a = attr.array;
    const n = attr.itemSize;
    for (let v = 0; v < attr.count; v += 3) {
      for (let k = 0; k < n; k++) [a[(v + 1) * n + k], a[(v + 2) * n + k]] = [a[(v + 2) * n + k], a[(v + 1) * n + k]];
    }
  }
}

function shownInside(root: THREE.Object3D, o: THREE.Object3D): boolean {
  for (let p: THREE.Object3D | null = o; p && p !== root; p = p.parent) if (!p.visible) return false;
  return true;
}

function bake(root: THREE.Object3D, meshes: THREE.Mesh[]): Part[] {
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert();
  const m4 = new THREE.Matrix4();
  const groups = new Map<string, { material: THREE.Material; geos: THREE.BufferGeometry[] }>();
  for (const mesh of meshes) {
    if (Array.isArray(mesh.material)) throw new Error(`Không gộp được "${mesh.name}": một mesh có nhiều vật liệu`);
    m4.multiplyMatrices(inv, mesh.matrixWorld);
    const g = mesh.geometry.clone().applyMatrix4(m4);
    if (m4.determinant() < 0) flipWinding(g);
    const key = `${mesh.material.uuid}|${Object.keys(g.attributes).sort().join(',')}|${g.index ? 'i' : 'n'}`;
    const group = groups.get(key) ?? { material: mesh.material, geos: [] };
    group.geos.push(g);
    groups.set(key, group);
  }
  return [...groups.values()].map(({ material, geos }) => {
    const geometry = geos.length === 1 ? geos[0] : mergeGeometries(geos);
    if (!geometry) throw new Error(`Không gộp được các mesh dùng vật liệu "${material.name}"`);
    return { geometry, material };
  });
}

export function bakeParts(root: THREE.Object3D): Part[] {
  const meshes: THREE.Mesh[] = [];
  root.traverse((o) => {
    if ((o as THREE.Mesh).isMesh && shownInside(root, o)) meshes.push(o as THREE.Mesh);
  });
  return bake(root, meshes);
}

export function instanceParts(parts: Part[], matrices: THREE.Matrix4[]): THREE.InstancedMesh[] {
  return parts.map(({ geometry, material }) => {
    const im = new THREE.InstancedMesh(geometry, material, matrices.length);
    matrices.forEach((m, i) => im.setMatrixAt(i, m));
    im.castShadow = true;
    im.receiveShadow = true;
    return im;
  });
}

export function mergeStatic(root: THREE.Object3D, animated: RegExp | null): void {
  const kept = new Set<THREE.Object3D>();
  if (animated) root.traverse((o) => animated.test(o.name) && o.traverse((d) => kept.add(d)));
  const meshes: THREE.Mesh[] = [];
  root.traverse((o) => {
    if (!(o as THREE.Mesh).isMesh || kept.has(o) || !shownInside(root, o)) return;
    let holdsKept = false;
    o.traverse((d) => {
      if (kept.has(d)) holdsKept = true;
    });
    if (!holdsKept) meshes.push(o as THREE.Mesh);
  });
  for (const part of bake(root, meshes)) {
    const merged = new THREE.Mesh(part.geometry, part.material);
    merged.name = `merged_${part.material.name}`;
    merged.castShadow = true;
    merged.receiveShadow = true;
    root.add(merged);
  }
  for (const m of meshes) m.visible = false;
}

export function localPoint(root: THREE.Object3D, node: THREE.Object3D): THREE.Vector3 {
  root.updateMatrixWorld(true);
  return node.getWorldPosition(new THREE.Vector3()).applyMatrix4(root.matrixWorld.clone().invert());
}

export function findByPrefix(root: THREE.Object3D, prefix: string): THREE.Object3D[] {
  const out: THREE.Object3D[] = [];
  root.traverse((o) => {
    if (o.name.startsWith(prefix)) out.push(o);
  });
  return out;
}

export function findMaterials<T extends THREE.Material = THREE.MeshStandardMaterial>(
  root: THREE.Object3D,
  name: string,
): T[] {
  const set = new Set<T>();
  root.traverse((o) => {
    const m = (o as THREE.Mesh).material;
    if (!m) return;
    for (const mat of Array.isArray(m) ? m : [m]) if (mat.name === name) set.add(mat as T);
  });
  return [...set];
}

export function materialsUnder(root: THREE.Object3D): THREE.MeshStandardMaterial[] {
  const set = new Set<THREE.MeshStandardMaterial>();
  root.traverse((o) => {
    const m = (o as THREE.Mesh).material;
    if (m) for (const mat of Array.isArray(m) ? m : [m]) if ((mat as THREE.MeshStandardMaterial).emissive) set.add(mat as THREE.MeshStandardMaterial);
  });
  return [...set];
}

export function waterNodeOf(node: THREE.Object3D): THREE.Object3D {
  return (
    node.getObjectByName(`${node.name}_water`) ??
    findMeshWithMaterial(node, /water/i) ??
    node
  );
}

function findMeshWithMaterial(root: THREE.Object3D, pattern: RegExp): THREE.Object3D | undefined {
  let found: THREE.Object3D | undefined;
  root.traverse((o) => {
    const m = (o as THREE.Mesh).material;
    if (!found && m && !Array.isArray(m) && pattern.test(m.name)) found = o;
  });
  return found;
}

export interface LevelBinding {
  set(level: number): void;
}

export function bindLevel(node: THREE.Object3D): LevelBinding {
  node.updateWorldMatrix(true, true);
  const y0 = node.position.y;
  const s0 = node.scale.y;
  const box = new THREE.Box3().setFromObject(node);
  const parentInv = node.parent ? node.parent.matrixWorld.clone().invert() : new THREE.Matrix4();
  const bottomPoint = node.getWorldPosition(new THREE.Vector3()).setY(box.min.y).applyMatrix4(parentInv);
  const below = bottomPoint.y - y0;
  return {
    set(level) {
      const s = Math.max(0.001, level);
      node.scale.y = s0 * s;
      node.position.y = y0 + below * (1 - s);
      node.visible = level > 0.005;
    },
  };
}
