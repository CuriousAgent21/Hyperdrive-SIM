// src/game/modelLoader.js
// Loads a GLB listed in config/models.js. Returns null (so the placeholder is used) if no file is set
// or loading fails. Collision shapes are never taken from the model: it is for looks only.

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MODELS } from '../../config/models.js';

export async function loadModel(key) {
  const cfg = MODELS[key];
  if (!cfg || !cfg.file) return { group: null, status: 'placeholder (no file set)' };
  try {
    const gltf = await new GLTFLoader().loadAsync(cfg.file);
    const inner = gltf.scene;
    inner.scale.setScalar(cfg.scale);
    inner.rotation.set(...cfg.rotation);
    inner.position.set(...cfg.offset);
    const acrylic = cfg.acrylic;
    inner.traverse((o) => {
      if (!o.isMesh) return;
      o.receiveShadow = true;
      if (acrylic && o.name.startsWith('acrylic_')) {
        // Clear plastic: see-through, no hard shadow, and it must not hide things behind it.
        o.material = new THREE.MeshPhysicalMaterial({
          color: acrylic.color, transparent: true, opacity: acrylic.opacity,
          roughness: 0.12, metalness: 0, side: THREE.DoubleSide, depthWrite: false,
        });
        o.castShadow = false;
        o.renderOrder = 1;
      } else {
        o.castShadow = true;
      }
    });
    const group = new THREE.Group();
    group.add(inner);
    return { group, status: 'your model' };
  } catch (err) {
    console.warn(`Model "${key}" (${cfg.file}) failed to load, using the placeholder:`, err);
    return { group: null, status: 'placeholder (file failed to load, see console)' };
  }
}
