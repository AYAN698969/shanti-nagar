/**
 * AssetManager: loads GLB models from the Zone 1 pack manifest.
 * Ported from Stage 1 (~/workspace/tower-game/src/core/assets.js) and
 * adapted: Shanti Nagar packs are assets/packs/<id>/pack.json with a
 * `files` list, so model names come from file basenames. Meshopt decoder
 * is set up because the tower GLBs are meshopt-compressed.
 * Skinned characters must use loadFresh() — SkeletonUtils.clone breaks
 * these models (their mesh nodes carry a -90° X rotation + 100x scale).
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';

/**
 * Wrap a model in a group, scale it uniformly to fit inside `size` [w,h,d],
 * centre it on X/Z and put its bottom at y = 0. Returns the wrapper group.
 * @param {THREE.Object3D} obj
 * @param {number[]} size
 */
export function normalizeModel(obj, size) {
  const g = new THREE.Group();
  obj.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(obj);
  const s = new THREE.Vector3();
  box.getSize(s);
  if (s.x > 0 && s.y > 0 && s.z > 0) {
    const k = Math.min(size[0] / s.x, size[1] / s.y, size[2] / s.z);
    obj.scale.setScalar(k);
  }
  const b2 = new THREE.Box3().setFromObject(obj);
  const c = new THREE.Vector3();
  b2.getCenter(c);
  obj.position.set(-c.x, -b2.min.y, -c.z);
  g.add(obj);
  g.userData.baseY = 0;
  return g;
}

/** Find an animation clip by a substring of its name (case-insensitive). */
export function findClip(clips, ...names) {
  for (const n of names) {
    const c = clips.find((cl) => cl.name.toLowerCase().includes(n.toLowerCase()));
    if (c) return c;
  }
  return clips[0] || null;
}

export class AssetManager {
  constructor() {
    this.loader = new GLTFLoader();
    this.loader.setMeshoptDecoder(MeshoptDecoder);
    this.cache = new Map(); // name -> { scene, clips }
    this.manifest = null;
    this.loaded = 0;
    this.total = 0;
  }

  /**
   * Load a pack manifest. The manifest lists files; the model name is the
   * file basename without .glb (e.g. assets/packs/z1/models/sofa.glb -> "sofa").
   * @param {string} packPath e.g. './assets/packs/z1/pack.json'
   */
  async loadManifest(packPath) {
    const r = await fetch(packPath);
    if (!r.ok) throw new Error(`pack manifest missing: ${packPath} (HTTP ${r.status})`);
    const pack = await r.json();
    this.manifest = { models: {} };
    for (const f of pack.files || []) {
      if (!f.path.endsWith('.glb')) continue;
      // pack.json paths are repo-rooted (assets/packs/z1/models/x.glb);
      // the name field is the model name (fallback: file basename).
      const name = f.name || f.path.split('/').pop().replace(/\.glb$/i, '');
      this.manifest.models[name] = { file: `./${f.path}` };
    }
    this.total = Object.keys(this.manifest.models).length;
    return this.manifest;
  }

  /** Load every model in the manifest. Calls onProgress(done, total, name). */
  async loadAll(onProgress) {
    const entries = Object.entries(this.manifest.models);
    for (const [name, info] of entries) {
      try {
        const gltf = await this.loader.loadAsync(info.file);
        gltf.scene.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
        this.cache.set(name, { scene: gltf.scene, clips: gltf.animations || [] });
      } catch (e) {
        console.warn('[assets] failed to load', name, e);
        this.cache.set(name, null);
      }
      this.loaded++;
      onProgress?.(this.loaded, this.total, name);
    }
  }

  has(name) { return this.cache.has(name) && this.cache.get(name) !== null; }

  /** Fresh clone (NON-skinned models only — furniture/props). */
  clone(name) {
    const entry = this.cache.get(name);
    if (!entry) return null;
    return cloneSkinned(entry.scene);
  }

  /** Load a model FRESH from its file (independent scene + skeleton). Use for characters. */
  async loadFresh(name) {
    const info = this.manifest?.models?.[name];
    if (!info) return null;
    try {
      const gltf = await this.loader.loadAsync(info.file);
      gltf.scene.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
      return { scene: gltf.scene, clips: gltf.animations || [] };
    } catch (e) {
      console.warn('[assets] failed to load fresh', name, e);
      return null;
    }
  }

  clips(name) {
    const entry = this.cache.get(name);
    return entry ? entry.clips : [];
  }
}
