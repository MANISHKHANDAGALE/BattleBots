import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

const loader = new GLTFLoader();
const glbCache = new Map<string, THREE.Group | null>();
const pending = new Set<string>();
const waitingCallbacks = new Map<string, Array<(root: THREE.Group) => void>>();

/**
 * Modular GLB part loader for Sculta / TRELLIS.2 assets under `public/assets/models/`.
 * Supports live material tinting (by material name) and real animated pivots (wheels, saw, flipper).
 */
export function loadGlbPart(
  partName: string,
  tintByMaterial: Record<string, string> | undefined,
  onReady: (instance: THREE.Group) => void
): void {
  const url = `./assets/models/${partName}.glb`;

  const cloneAndTint = (src: THREE.Group): THREE.Group => {
    const clone = src.clone(true);
    clone.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        if (tintByMaterial) {
          const mat = mesh.material;
          if (mat instanceof THREE.MeshStandardMaterial) {
            let tint = tintByMaterial[mat.name];
            // Fallback for Bloodshot OpenPBR GLBs (auto-named materials):
            // recolor the painted/accent material while leaving dark armor, steel, and matte rubber intact.
            if (!tint && tintByMaterial.__accent) {
              const hsl = { h: 0, s: 0, l: 0 };
              mat.color.getHSL(hsl);
              const isPaintedAccent = mat.roughness < 0.72 && (hsl.s > 0.22 || mat.metalness < 0.55);
              const isNeutralDark = hsl.l < 0.2;
              if (isPaintedAccent && !isNeutralDark) {
                tint = tintByMaterial.__accent;
              }
            }
            if (tint) {
              const clonedMat = mat.clone();
              clonedMat.color.set(tint);
              mesh.material = clonedMat;
            }
          }
        }
      }
    });
    return clone;
  };

  if (glbCache.has(url)) {
    const cached = glbCache.get(url);
    if (cached) onReady(cloneAndTint(cached));
    return;
  }

  let list = waitingCallbacks.get(url);
  if (!list) {
    list = [];
    waitingCallbacks.set(url, list);
  }
  list.push((root) => onReady(cloneAndTint(root)));

  if (pending.has(url)) return;
  pending.add(url);

  loader.load(
    url,
    (gltf) => {
      pending.delete(url);
      const root = gltf.scene;
      glbCache.set(url, root);
      const cbs = waitingCallbacks.get(url) ?? [];
      waitingCallbacks.delete(url);
      cbs.forEach((cb) => cb(root));
    },
    undefined,
    () => {
      pending.delete(url);
      glbCache.set(url, null);
      waitingCallbacks.delete(url);
    }
  );
}
