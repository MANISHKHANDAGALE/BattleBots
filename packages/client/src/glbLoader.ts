import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { SkinFinishId, SkinPrintId } from "@jugaad-wars/shared";

const loader = new GLTFLoader();
const glbCache = new Map<string, THREE.Group | null>();
const pending = new Set<string>();
const waitingCallbacks = new Map<string, Array<(root: THREE.Group) => void>>();
const printTexCache = new Map<string, THREE.CanvasTexture>();

export interface GlbPbrOptions {
  skinPrint?: SkinPrintId;
  skinFinish?: SkinFinishId;
  primaryColor?: string;
  trimColor?: string;
}

const FINISH_PARAMS: Record<SkinFinishId, { metalness: number; roughness: number }> = {
  metallic: { metalness: 0.72, roughness: 0.24 },
  matte: { metalness: 0.22, roughness: 0.82 },
  chrome: { metalness: 0.96, roughness: 0.09 },
  anodized: { metalness: 0.88, roughness: 0.34 },
};

/**
 * Generates and caches seamless procedural PBR combat-print textures
 * (Hazard Chevrons, Carbon Weave, Digital Camo, Indian Mandala Crest, Tiger Stripes).
 */
export function getSkinPrintTexture(
  printId: SkinPrintId,
  primary = "#ff5a36",
  trim = "#ffb830"
): THREE.CanvasTexture | null {
  if (printId === "none") return null;
  const key = `${printId}:${primary}:${trim}`;
  const cached = printTexCache.get(key);
  if (cached) return cached;

  const size = 256;
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = primary;
  ctx.fillRect(0, 0, size, size);

  if (printId === "hazard") {
    ctx.fillStyle = trim;
    for (let i = -size; i < size * 2; i += 44) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + 20, 0);
      ctx.lineTo(i + 20 + size, size);
      ctx.lineTo(i + size, size);
      ctx.closePath();
      ctx.fill();
    }
    // Subtle dark oil grime vignette
    ctx.fillStyle = "rgba(0,0,0,0.16)";
    for (let y = 0; y < size; y += 32) ctx.fillRect(0, y, size, 2);
  } else if (printId === "carbon") {
    ctx.fillStyle = "#12151c";
    ctx.fillRect(0, 0, size, size);
    for (let y = 0; y < size; y += 16) {
      for (let x = 0; x < size; x += 16) {
        const shift = ((y / 16) % 2) * 8;
        ctx.fillStyle = (x / 16) % 2 === 0 ? "#242a38" : "#171c26";
        ctx.fillRect((x + shift) % size, y, 8, 12);
        ctx.fillStyle = primary;
        ctx.globalAlpha = 0.24;
        ctx.fillRect((x + shift) % size, y, 8, 3);
        ctx.globalAlpha = 1;
      }
    }
  } else if (printId === "camo") {
    const tones = [primary, "#1f2937", trim, "#334155"];
    for (let i = 0; i < 48; i++) {
      ctx.fillStyle = tones[i % tones.length];
      ctx.globalAlpha = i % 2 === 0 ? 0.65 : 0.42;
      const bw = 24 + ((i * 19) % 56);
      const bh = 16 + ((i * 29) % 44);
      ctx.fillRect((i * 53) % size, (i * 37) % size, bw, bh);
    }
    ctx.globalAlpha = 1;
  } else if (printId === "mandala") {
    ctx.strokeStyle = trim;
    ctx.lineWidth = 3;
    const cx = size / 2;
    const cy = size / 2;
    for (let r = 24; r <= 110; r += 26) {
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * 18, cy + Math.sin(a) * 18);
      ctx.quadraticCurveTo(
        cx + Math.cos(a + 0.22) * 76,
        cy + Math.sin(a + 0.22) * 76,
        cx + Math.cos(a) * 116,
        cy + Math.sin(a) * 116
      );
      ctx.stroke();
    }
    ctx.fillStyle = trim;
    ctx.beginPath();
    ctx.arc(cx, cy, 14, 0, Math.PI * 2);
    ctx.fill();
  } else if (printId === "tiger") {
    ctx.fillStyle = "#141418";
    for (let y = 0; y < size; y += 34) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(size * 0.35, y - 16, size * 0.65, y + 22, size, y + 4);
      ctx.lineTo(size, y + 18);
      ctx.bezierCurveTo(size * 0.65, y + 36, size * 0.35, y - 2, 0, y + 14);
      ctx.closePath();
      ctx.fill();
    }
    ctx.strokeStyle = trim;
    ctx.lineWidth = 2;
    ctx.globalAlpha = 0.55;
    for (let y = 18; y < size; y += 34) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(size, y + 8);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  printTexCache.set(key, tex);
  return tex;
}

/**
 * Modular GLB part loader for Bloodshot OpenPBR assets under `public/assets/models/`.
 * Supports live material tinting, procedural PBR prints, and surface finishes.
 */
export function loadGlbPart(
  partName: string,
  tintByMaterial: Record<string, string> | undefined,
  onReady: (instance: THREE.Group) => void,
  pbr?: GlbPbrOptions
): void {
  const url = `./assets/models/${partName}.glb`;

  const cloneAndTint = (src: THREE.Group): THREE.Group => {
    const clone = src.clone(true);
    const printTex =
      pbr?.skinPrint && pbr.skinPrint !== "none"
        ? getSkinPrintTexture(pbr.skinPrint, pbr.primaryColor, pbr.trimColor)
        : null;
    const finishCfg = pbr?.skinFinish ? FINISH_PARAMS[pbr.skinFinish] : null;

    clone.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        const mat = mesh.material;
        if (!(mat instanceof THREE.MeshStandardMaterial)) return;
        let tint = tintByMaterial ? tintByMaterial[mat.name] : undefined;
        let isPainted = Boolean(tint);
        if (!tint && tintByMaterial?.__accent) {
          const hsl = { h: 0, s: 0, l: 0 };
          mat.color.getHSL(hsl);
          const isPaintedAccent = mat.roughness < 0.72 && (hsl.s > 0.22 || mat.metalness < 0.55);
          const isNeutralDark = hsl.l < 0.2;
          if (isPaintedAccent && !isNeutralDark) {
            tint = tintByMaterial.__accent;
            isPainted = true;
          }
        }
        // Upgrade hard-surface GLB materials:
        // - Painted livery panels -> MeshPhysicalMaterial automotive clearcoat metallic lacquer!
        // - Brushed steel/chrome -> crisp high-contrast studio reflection (envMapIntensity = 1.85)!
        const useClearcoat = isPainted && pbr?.skinFinish !== "matte";
        const upgraded: THREE.MeshStandardMaterial = useClearcoat
          ? new THREE.MeshPhysicalMaterial({
              name: mat.name,
              color: mat.color.clone(),
              map: mat.map,
              normalMap: mat.normalMap,
              roughnessMap: mat.roughnessMap,
              metalnessMap: mat.metalnessMap,
              emissive: mat.emissive.clone(),
              emissiveMap: mat.emissiveMap,
              emissiveIntensity: mat.emissiveIntensity,
              metalness: finishCfg ? finishCfg.metalness : 0.36,
              roughness: finishCfg ? finishCfg.roughness : 0.22,
              clearcoat: 1.0,
              clearcoatRoughness: 0.06,
              reflectivity: 0.9,
              envMapIntensity: 1.55,
            })
          : mat.clone();
        if (!useClearcoat) {
          upgraded.envMapIntensity = upgraded.metalness > 0.45 ? 1.85 : 1.15;
          if (isPainted && finishCfg) {
            upgraded.metalness = finishCfg.metalness;
            upgraded.roughness = finishCfg.roughness;
          }
        }
        if (upgraded.normalMap) upgraded.normalScale.set(1.3, 1.3);
        if (tint) upgraded.color.set(tint);
        if (isPainted && printTex) {
          upgraded.color.set("#ffffff");
          upgraded.map = printTex;
          upgraded.needsUpdate = true;
        }
        mesh.material = upgraded;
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
      // Protect shared cached GLB geometries/materials from disposeObject3D()!
      root.traverse((obj) => {
        const m = obj as THREE.Mesh;
        if (m.isMesh) {
          if (m.geometry) m.geometry.userData.shared = true;
          const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
          for (const mt of mats) if (mt) mt.userData.shared = true;
        }
      });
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
