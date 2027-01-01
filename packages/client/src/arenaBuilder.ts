import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { Reflector } from "three/examples/jsm/objects/Reflector.js";
import { loadGlbPart } from "./glbLoader.js";
import {
  ARENA_SIZE_MULT,
  DEFAULT_REMOTE_CONFIG,
  FLIP_PANEL_CYCLE_SEC,
  FLIP_PANEL_WARN_SEC,
  getArenaOutlinePoints,
  getArenaShape,
  getFlipPanels,
  type ArenaId,
  type ArenaSize,
  type BoostStripState,
  type BumperPillar,
  type CraneHazardState,
  type FloorHazardState,
  type KothState,
  type MineState,
  type PowerPadState,
  type ScrapCrate,
} from "@jugaad-wars/shared";

const KENNEY_LOADER = new GLTFLoader();
const KENNEY_CACHE = new Map<string, Promise<THREE.Group | null>>();

function spawnKenneyGlb(
  relPath: string,
  parent: THREE.Group,
  x: number,
  y: number,
  z: number,
  scale: number,
  rotY = 0
): void {
  let p = KENNEY_CACHE.get(relPath);
  if (!p) {
    p = new Promise((resolve) => {
      KENNEY_LOADER.load(
        `./assets/kenney/${relPath}`,
        (gltf) => resolve(gltf.scene),
        undefined,
        () => resolve(null)
      );
    });
    KENNEY_CACHE.set(relPath, p);
  }
  p.then((scene) => {
    if (!scene) return;
    const clone = scene.clone(true);
    clone.position.set(x, y, z);
    clone.scale.setScalar(scale);
    clone.rotation.y = rotY;
    parent.add(clone);
  });
}

interface ArenaTheme {
  label: string;
  floorInner: string;
  floorMid: string;
  floorOuter: string;
  lineColor: string;
  ringColor: string;
  hazardColor: string;
  bannerBg: string;
  bannerStripe: string;
  skyTop: string;
  skyMid: string;
  skyHorizon: string;
  skyBottom: string;
}

const ARENA_THEMES: Record<ArenaId, ArenaTheme> = {
  mumbai_dockyard: {
    label: "MUMBAI STADIUM",
    floorInner: "#3b465b",
    floorMid: "#293244",
    floorOuter: "#1a2230",
    lineColor: "rgba(0, 209, 255, 0.45)",
    ringColor: "rgba(255, 184, 48, 0.52)",
    hazardColor: "#ffb830",
    bannerBg: "#101828",
    bannerStripe: "#00d1ff",
    skyTop: "#090f20",
    skyMid: "#1c2c4e",
    skyHorizon: "#7e3f45",
    skyBottom: "#0b1525",
  },
  thar_scraplands: {
    label: "THAR COLOSSEUM",
    floorInner: "#b87a46",
    floorMid: "#87522e",
    floorOuter: "#4a2c1c",
    lineColor: "rgba(255, 221, 87, 0.5)",
    ringColor: "rgba(255, 184, 48, 0.55)",
    hazardColor: "#ff7b3a",
    bannerBg: "#2d1810",
    bannerStripe: "#ff9f1c",
    skyTop: "#1d1024",
    skyMid: "#6f2e2e",
    skyHorizon: "#d9772f",
    skyBottom: "#3b2316",
  },
  jaipur_stepwell: {
    label: "JAIPUR STEPWELL",
    floorInner: "#c97a5a",
    floorMid: "#944d38",
    floorOuter: "#572820",
    lineColor: "rgba(255, 214, 102, 0.55)",
    ringColor: "rgba(255, 159, 28, 0.62)",
    hazardColor: "#f6c453",
    bannerBg: "#331618",
    bannerStripe: "#f6c453",
    skyTop: "#1b1026",
    skyMid: "#6c2c42",
    skyHorizon: "#e28852",
    skyBottom: "#3c1e1a",
  },
  hyderabad_neon: {
    label: "HYDERABAD NEON",
    floorInner: "#1f1d36",
    floorMid: "#131326",
    floorOuter: "#080912",
    lineColor: "rgba(199, 125, 255, 0.62)",
    ringColor: "rgba(0, 229, 255, 0.6)",
    hazardColor: "#c77dff",
    bannerBg: "#0d091f",
    bannerStripe: "#c77dff",
    skyTop: "#05040d",
    skyMid: "#1c1340",
    skyHorizon: "#6d28d9",
    skyBottom: "#080912",
  },
  ladakh_glacier: {
    label: "LADAKH GLACIER",
    floorInner: "#d4eef8",
    floorMid: "#8bbad6",
    floorOuter: "#3b6588",
    lineColor: "rgba(255, 255, 255, 0.72)",
    ringColor: "rgba(56, 217, 245, 0.72)",
    hazardColor: "#38d9f5",
    bannerBg: "#0e2236",
    bannerStripe: "#8ee6ff",
    skyTop: "#0b1a2e",
    skyMid: "#23527c",
    skyHorizon: "#b9e6fa",
    skyBottom: "#1e3a54",
  },
  sundarbans_mud: {
    label: "SUNDARBANS MUD",
    floorInner: "#5b6e44",
    floorMid: "#3e4e2e",
    floorOuter: "#212b19",
    lineColor: "rgba(163, 230, 53, 0.45)",
    ringColor: "rgba(250, 204, 21, 0.45)",
    hazardColor: "#a3e635",
    bannerBg: "#132114",
    bannerStripe: "#65a30d",
    skyTop: "#071412",
    skyMid: "#183b32",
    skyHorizon: "#5e8f64",
    skyBottom: "#132114",
  },
  varanasi_ghat: {
    label: "VARANASI GHAT",
    floorInner: "#b58454",
    floorMid: "#7a5333",
    floorOuter: "#3b2416",
    lineColor: "rgba(255, 209, 102, 0.62)",
    ringColor: "rgba(255, 138, 0, 0.62)",
    hazardColor: "#ffb24d",
    bannerBg: "#26140c",
    bannerStripe: "#ffb24d",
    skyTop: "#140c24",
    skyMid: "#5b2434",
    skyHorizon: "#ff9b42",
    skyBottom: "#2a160c",
  },
};

function makeCrateIconTexture(reward: "charge" | "hp" | "mystery"): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext("2d")!;
  const isMys = reward === "mystery";
  const isHp = reward === "hp";

  // Dark metallic frame backing
  ctx.fillStyle = isMys ? "#1b0d2e" : isHp ? "#0d261a" : "#2b1d08";
  ctx.fillRect(0, 0, 256, 256);

  // Diagonal warning bevel border
  ctx.strokeStyle = isMys ? "#d8a4ff" : isHp ? "#4ade80" : "#ffd166";
  ctx.lineWidth = 18;
  ctx.strokeRect(12, 12, 232, 232);

  // Subtle glowing inner radial highlight
  const g = ctx.createRadialGradient(128, 128, 10, 128, 128, 110);
  g.addColorStop(0, isMys ? "rgba(199,125,255,0.55)" : isHp ? "rgba(74,222,128,0.45)" : "rgba(255,184,48,0.48)");
  g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);

  // Bold high-readability icon glyph
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  if (isMys) {
    ctx.fillStyle = "#ffffff";
    ctx.font = "900 150px sans-serif";
    ctx.fillText("?", 128, 138);
  } else if (isHp) {
    ctx.fillStyle = "#4ade80";
    ctx.fillRect(102, 56, 52, 144);
    ctx.fillRect(56, 102, 144, 52);
  } else {
    // Bold lightning bolt for RPM charge
    ctx.fillStyle = "#ffd166";
    ctx.beginPath();
    ctx.moveTo(148, 44);
    ctx.lineTo(74, 138);
    ctx.lineTo(126, 138);
    ctx.lineTo(106, 212);
    ctx.lineTo(182, 114);
    ctx.lineTo(130, 114);
    ctx.closePath();
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const CRATE_TEX_CACHE: Record<string, THREE.CanvasTexture> = {};
function getCrateTexture(reward: "charge" | "hp" | "mystery"): THREE.CanvasTexture {
  if (!CRATE_TEX_CACHE[reward]) CRATE_TEX_CACHE[reward] = makeCrateIconTexture(reward);
  return CRATE_TEX_CACHE[reward];
}

function makeArenaDeckTexture(arenaId: ArenaId): THREE.CanvasTexture {
  const size = 1024;
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const ctx = c.getContext("2d")!;
  const half = size / 2;
  const isThar = arenaId === "thar_scraplands";
  const theme = ARENA_THEMES[arenaId] ?? ARENA_THEMES.mumbai_dockyard;

  // High-contrast Rocket League style crisp stadium pitch surface
  const grad = ctx.createRadialGradient(half, half, 40, half, half, half);
  grad.addColorStop(0, theme.floorInner);
  grad.addColorStop(0.56, theme.floorMid);
  grad.addColorStop(1, theme.floorOuter);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Subtle mowed/plated lane striping + steel grit speckles
  ctx.fillStyle = isThar ? "rgba(255,224,178,0.035)" : "rgba(255,255,255,0.03)";
  for (let i = 0; i < size; i += 64) {
    if ((i / 64) % 2 === 0) ctx.fillRect(i, 0, 32, size);
  }
  for (let i = 0; i < 420; i++) {
    const gx = (i * 313) % size;
    const gy = (i * 571) % size;
    ctx.fillStyle = i % 2 === 0 ? "rgba(255,255,255,0.03)" : "rgba(0,0,0,0.06)";
    ctx.fillRect(gx, gy, 3 + (i % 5), 2 + (i % 4));
  }

  // Grounded AO darkening near outer stadium wall
  const aoGrad = ctx.createRadialGradient(half, half, size * 0.34, half, half, size * 0.5);
  aoGrad.addColorStop(0, "rgba(0,0,0,0)");
  aoGrad.addColorStop(1, "rgba(0,0,0,0.44)");
  ctx.fillStyle = aoGrad;
  ctx.fillRect(0, 0, size, size);

  // Steel seam grid
  ctx.strokeStyle = isThar ? "rgba(255,224,178,0.10)" : "rgba(255,255,255,0.07)";
  ctx.lineWidth = 2;
  for (let i = 0; i <= size; i += 64) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
    ctx.stroke();
  }

  // Glowing center circle + Rocket League-inspired midfield line
  ctx.strokeStyle = isThar ? "rgba(255, 221, 87, 0.5)" : "rgba(0, 209, 255, 0.45)";
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.moveTo(0, half);
  ctx.lineTo(size, half);
  ctx.stroke();

  ctx.strokeStyle = isThar ? "rgba(255, 184, 48, 0.55)" : "rgba(255, 184, 48, 0.52)";
  ctx.lineWidth = 11;
  ctx.beginPath();
  ctx.arc(half, half, size * 0.19, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = isThar ? "rgba(255, 120, 50, 0.38)" : "rgba(0, 209, 255, 0.32)";
  ctx.lineWidth = 6;
  ctx.setLineDash([26, 16]);
  ctx.beginPath();
  ctx.arc(half, half, size * 0.35, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Outer hazard ring
  const rOuter = size * 0.458;
  for (let i = 0; i < 48; i++) {
    const a0 = (i / 48) * Math.PI * 2;
    const a1 = ((i + 0.56) / 48) * Math.PI * 2;
    ctx.strokeStyle = i % 2 === 0 ? (isThar ? "#ff7b3a" : "#ffb830") : "#161a22";
    ctx.lineWidth = 34;
    ctx.beginPath();
    ctx.arc(half, half, rOuter, a0, a1);
    ctx.stroke();
  }

  ctx.fillStyle = "rgba(255,220,160,0.28)";
  ctx.font = "bold 46px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("BATTLEBOTS", half, half - 22);
  ctx.fillStyle = "rgba(255,255,255,0.24)";
  ctx.font = "bold 22px sans-serif";
  ctx.fillText(theme.label, half, half + 24);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// Seeded 2D value-noise & fBM (procedural noise powering normal maps, roughness & sky detail!)
function hash2D(x: number, y: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}
function valueNoise2D(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2D(ix, iy);
  const b = hash2D(ix + 1, iy);
  const c = hash2D(ix, iy + 1);
  const d = hash2D(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}
function fbm2D(x: number, y: number): number {
  let v = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < 3; i++) {
    v += valueNoise2D(x * freq, y * freq) * amp;
    freq *= 2;
    amp *= 0.5;
  }
  return v;
}

// Compute real RGB tangent-space Normal Map from procedural fBM heightfield via Sobel filter!
function makeArenaNormalMap(arenaId: ArenaId): THREE.DataTexture {
  const size = 256;
  const heights = new Float32Array(size * size);
  const scale = arenaId === "thar_scraplands" ? 10 : arenaId === "ladakh_glacier" ? 6 : 14;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let h = fbm2D((x / size) * scale, (y / size) * scale);
      if (x % 32 === 0 || y % 32 === 0) h -= 0.25; // recessed panel seams
      heights[y * size + x] = h;
    }
  }
  const data = new Uint8Array(size * size * 4);
  const strength = arenaId === "ladakh_glacier" ? 1.8 : 3.2;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const hL = heights[y * size + ((x - 1 + size) % size)];
      const hR = heights[y * size + ((x + 1) % size)];
      const hD = heights[((y - 1 + size) % size) * size + x];
      const hU = heights[((y + 1) % size) * size + x];
      let nx = (hL - hR) * strength;
      let ny = (hD - hU) * strength;
      let nz = 1.0;
      const inv = 1 / Math.hypot(nx, ny, nz);
      const idx = (y * size + x) * 4;
      data[idx] = Math.round((nx * inv * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round((ny * inv * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round((nz * inv * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.needsUpdate = true;
  return tex;
}

function makeArenaRoughnessMap(arenaId: ArenaId): THREE.CanvasTexture {
  const size = 512;
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const ctx = c.getContext("2d")!;
  const half = size / 2;
  const isThar = arenaId === "thar_scraplands";

  // Center combat pit is scuffed & slightly glossier (dark = shiny, light = matte)
  const g = ctx.createRadialGradient(half, half, 20, half, half, half);
  g.addColorStop(0, isThar ? "#9a9a9a" : "#626262");
  g.addColorStop(0.55, isThar ? "#c2c2c2" : "#8e8e8e");
  g.addColorStop(1, isThar ? "#e0e0e0" : "#b8b8b8");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = "#d8d8d8";
  ctx.lineWidth = 2;
  for (let i = 0; i <= size; i += 32) {
    ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, size); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(size, i); ctx.stroke();
  }
  ctx.strokeStyle = "rgba(40,40,40,0.24)";
  ctx.lineWidth = 4;
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2;
    ctx.beginPath();
    ctx.arc(half, half, 55 + (i * 19) % 120, a, a + 0.5);
    ctx.stroke();
  }
  return new THREE.CanvasTexture(c);
}

function makeArenaBumpMap(arenaId: ArenaId): THREE.CanvasTexture {
  const size = 512;
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const ctx = c.getContext("2d")!;
  const isThar = arenaId === "thar_scraplands";

  ctx.fillStyle = "#808080";
  ctx.fillRect(0, 0, size, size);
  ctx.strokeStyle = "#383838";
  ctx.lineWidth = 2;
  for (let i = 0; i <= size; i += 32) {
    ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, size); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(size, i); ctx.stroke();
  }
  if (isThar) {
    ctx.strokeStyle = "rgba(255,255,255,0.22)";
    ctx.lineWidth = 2;
    for (let y = 0; y < size; y += 14) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(size * 0.3, y + 6, size * 0.7, y - 6, size, y);
      ctx.stroke();
    }
  } else {
    ctx.fillStyle = "#b8b8b8";
    for (let y = 8; y < size; y += 16) {
      for (let x = 8; x < size; x += 16) {
        ctx.fillRect(x - 2, y - 1, 4, 2);
      }
    }
  }
  return new THREE.CanvasTexture(c);
}

function makeBannerTexture(arenaId: ArenaId): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 1024;
  c.height = 128;
  const ctx = c.getContext("2d")!;
  const theme = ARENA_THEMES[arenaId] ?? ARENA_THEMES.mumbai_dockyard;
  ctx.fillStyle = theme.bannerBg;
  ctx.fillRect(0, 0, 1024, 128);
  ctx.fillStyle = theme.bannerStripe;
  ctx.fillRect(0, 0, 1024, 10);
  ctx.fillRect(0, 118, 1024, 10);
  ctx.font = "bold 48px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#ffb830";
  ctx.fillText(
    `★  BATTLEBOTS LEAGUE  •  ${theme.label}  •  ROBOWARS  ★`,
    512,
    66
  );
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.repeat.set(-3, 1); // Flip horizontally so LED text reads left-to-right from INSIDE the stadium!
  tex.offset.x = 1;
  return tex;
}

function makeSkyDome(arenaId: ArenaId): THREE.Mesh {
  const c = document.createElement("canvas");
  c.width = 4;
  c.height = 256;
  const ctx = c.getContext("2d")!;
  const theme = ARENA_THEMES[arenaId] ?? ARENA_THEMES.mumbai_dockyard;
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0.0, theme.skyTop);
  grad.addColorStop(0.42, theme.skyMid);
  grad.addColorStop(0.68, theme.skyHorizon);
  grad.addColorStop(0.84, theme.skyHorizon);
  grad.addColorStop(1.0, theme.skyBottom);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 4, 256);
  const tex = new THREE.CanvasTexture(c);
  return new THREE.Mesh(
    new THREE.SphereGeometry(95, 24, 16),
    new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, fog: false })
  );
}

export interface ArenaRig {
  group: THREE.Group;
  craneTelegraph: THREE.Mesh;
  craneInner: THREE.Mesh;
  craneArm: THREE.Group;
  padMeshes: Map<string, THREE.Group>;
  sync: (
    pads: PowerPadState[],
    crane: CraneHazardState,
    time: number,
    pillars?: BumperPillar[],
    crates?: ScrapCrate[],
    mines?: MineState[],
    boostStrips?: BoostStripState[],
    empRingRadius?: number | null,
    hazards?: FloorHazardState[],
    koth?: KothState,
    isSumo?: boolean
  ) => void;
  triggerCrowdHype: (intensity?: number) => void;
  addSkidMark: (x: number, z: number, angle: number) => void;
}

/**
 * Rocket-League-inspired 3D Indian Stadium Arena (`MUMBAI STADIUM` / `THAR COLOSSEUM`):
 *   - Multi-tier grandstand bleachers wrapping the whole colosseum
 *   - Animated glowing crowd instanced mesh (hundreds of spectators!)
 *   - Scrolling LED ribbon scoreboard around the stadium rim
 *   - 4 colossal floodlight masts with diagonal volumetric light cones
 *   - Translucent polycarbonate corner blast shields (open ring-out gaps!)
 *   - Distant Indian skyline / desert mesa silhouette + festival overhead light cables
 */
let SHARED_WALL_AO_TEX: THREE.CanvasTexture | null = null;
function getWallAoTexture(): THREE.CanvasTexture {
  if (SHARED_WALL_AO_TEX) return SHARED_WALL_AO_TEX;
  const aoCanvas = document.createElement("canvas");
  aoCanvas.width = 16;
  aoCanvas.height = 64;
  const aox = aoCanvas.getContext("2d")!;
  const aog = aox.createLinearGradient(0, 0, 0, 64);
  aog.addColorStop(0, "rgba(0,0,0,0)");
  aog.addColorStop(0.5, "rgba(0,0,0,0.46)");
  aog.addColorStop(1, "rgba(0,0,0,0)");
  aox.fillStyle = aog;
  aox.fillRect(0, 0, 16, 64);
  SHARED_WALL_AO_TEX = new THREE.CanvasTexture(aoCanvas);
  return SHARED_WALL_AO_TEX;
}

/** Recursively frees GPU geometries, materials & Reflector render targets on arena/bot swap. */
export function disposeObject3D(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const anyObj = obj as unknown as {
      geometry?: THREE.BufferGeometry;
      material?: THREE.Material | THREE.Material[];
      getRenderTarget?: () => THREE.WebGLRenderTarget;
    };
    if (anyObj.getRenderTarget) {
      try { anyObj.getRenderTarget().dispose(); } catch { /* ignore */ }
    }
    if (anyObj.geometry && !anyObj.geometry.userData?.shared) {
      anyObj.geometry.dispose();
    }
    const mats = Array.isArray(anyObj.material) ? anyObj.material : anyObj.material ? [anyObj.material] : [];
    for (const m of mats) {
      if (m && !m.userData?.shared) m.dispose();
    }
  });
}

export function buildArena(arenaId: ArenaId = "mumbai_dockyard", arenaSize: ArenaSize = "standard"): ArenaRig {
  const isThar = arenaId === "thar_scraplands";
  const group = new THREE.Group();
  const r = DEFAULT_REMOTE_CONFIG.arenaRadius * (ARENA_SIZE_MULT[arenaSize] ?? 1.12);
  const arenaShape = getArenaShape(arenaId, arenaSize);
  const outlinePts = getArenaOutlinePoints(arenaShape, 48);

  group.add(makeSkyDome(arenaId));

  // === MAIN PLAYABLE ARENA DECK — TRUE PER-STADIUM SHAPE EXTRUDED FROM SDF ===
  const deckShape = new THREE.Shape();
  outlinePts.forEach(([px, pz], idx) => {
    // Note: Shape is in (x, -z) because rotateX(-Math.PI/2) maps +Y_shape -> -Z_world!
    if (idx === 0) deckShape.moveTo(px, -pz);
    else deckShape.lineTo(px, -pz);
  });
  deckShape.closePath();

  const deckGeo = new THREE.ExtrudeGeometry(deckShape, {
    depth: 1.9,
    bevelEnabled: true,
    bevelThickness: 0.12,
    bevelSize: 0.35,
    bevelSegments: 2,
  });
  deckGeo.rotateX(-Math.PI / 2);
  // Normalize planar UVs across [-r*1.1, r*1.1] so procedural deck textures scale crisply on COMPACT/LARGE/COLOSSAL!
  const deckPosAttr = deckGeo.attributes.position as THREE.BufferAttribute;
  const uvArr = new Float32Array(deckPosAttr.count * 2);
  const uvSpan = Math.max(48, r * 2.2);
  for (let i = 0; i < deckPosAttr.count; i++) {
    uvArr[i * 2] = deckPosAttr.getX(i) / uvSpan + 0.5;
    uvArr[i * 2 + 1] = deckPosAttr.getZ(i) / uvSpan + 0.5;
  }
  deckGeo.setAttribute("uv", new THREE.BufferAttribute(uvArr, 2));

  const deck = new THREE.Mesh(
    deckGeo,
    new THREE.MeshStandardMaterial({
      map: makeArenaDeckTexture(arenaId),
      normalMap: makeArenaNormalMap(arenaId),
      normalScale: new THREE.Vector2(1.05, 1.05),
      roughnessMap: makeArenaRoughnessMap(arenaId),
      bumpMap: makeArenaBumpMap(arenaId),
      bumpScale: isThar ? 0.085 : 0.06,
      roughness: 1.0,
      metalness: isThar ? 0.16 : arenaId === "ladakh_glacier" ? 0.55 : 0.42,
      transparent: arenaId === "hyderabad_neon" || arenaId === "ladakh_glacier",
      opacity: arenaId === "hyderabad_neon" || arenaId === "ladakh_glacier" ? 0.88 : 1.0,
    })
  );
  deck.position.y = -2.02;
  deck.receiveShadow = true;
  group.add(deck);

  // Subtle Planar Floor Reflection on sleek cyber slate & ice arenas (shape-matched!)
  if (arenaId === "hyderabad_neon" || arenaId === "ladakh_glacier") {
    const mirror = new Reflector(new THREE.ShapeGeometry(deckShape), {
      clipBias: 0.005,
      textureWidth: 256,
      textureHeight: 256,
      color: arenaId === "ladakh_glacier" ? 0x6ea8cc : 0x3b3366,
    });
    mirror.rotation.x = -Math.PI / 2;
    mirror.position.y = -0.025;
    group.add(mirror);
  }

  // Ambient drifting Dust / Snow / Ember motes (THREE.Points — 1 draw call!)
  const dustCount = 260;
  const dustPos = new Float32Array(dustCount * 3);
  for (let i = 0; i < dustCount; i++) {
    const a = Math.random() * Math.PI * 2;
    const rad = Math.random() * (r + 4);
    dustPos[i * 3] = Math.cos(a) * rad;
    dustPos[i * 3 + 1] = 0.8 + Math.random() * 14;
    dustPos[i * 3 + 2] = Math.sin(a) * rad;
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute("position", new THREE.BufferAttribute(dustPos, 3));
  const dustCol =
    arenaId === "ladakh_glacier"
      ? 0xe0f7ff
      : arenaId === "varanasi_ghat"
      ? 0xffd166
      : arenaId === "hyderabad_neon"
      ? 0xc77dff
      : arenaId === "thar_scraplands"
      ? 0xf4b961
      : 0xffe8c2;
  // Soft circular radial sprite texture so ambient motes NEVER render as sharp WebGL squares!
  const moteCanvas = document.createElement("canvas");
  moteCanvas.width = 64;
  moteCanvas.height = 64;
  const mctx = moteCanvas.getContext("2d")!;
  const mg = mctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  mg.addColorStop(0, "rgba(255,255,255,1)");
  mg.addColorStop(0.42, "rgba(255,255,255,0.55)");
  mg.addColorStop(1, "rgba(255,255,255,0)");
  mctx.fillStyle = mg;
  mctx.fillRect(0, 0, 64, 64);
  const moteTex = new THREE.CanvasTexture(moteCanvas);

  const dustPoints = new THREE.Points(
    dustGeo,
    new THREE.PointsMaterial({
      color: dustCol,
      map: moteTex,
      size: arenaId === "ladakh_glacier" ? 0.36 : 0.26,
      transparent: true,
      opacity: 0.52,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      alphaTest: 0.01,
    })
  );
  group.add(dustPoints);

  // Subtle Rocket League-style sloped lower stadium moat floor below pit
  const pit = new THREE.Mesh(
    new THREE.CircleGeometry(90, 48),
    new THREE.MeshStandardMaterial({ color: isThar ? 0x3b2416 : 0x0b1525, roughness: 0.9 })
  );
  pit.rotation.x = -Math.PI / 2;
  pit.position.y = -4.2;
  group.add(pit);

  // Glowing rim hazard bollards (placed along the exact arena outline!)
  const bollardMat = new THREE.MeshStandardMaterial({ color: isThar ? 0xff7b3a : 0xffb830, roughness: 0.35, metalness: 0.45 });
  const beaconMat = new THREE.MeshBasicMaterial({ color: isThar ? 0xffdd57 : 0x00e5ff });
  const bStride = outlinePts.length <= 12 ? 1 : Math.max(1, Math.floor(outlinePts.length / 16));
  for (let i = 0; i < outlinePts.length; i += bStride) {
    const [bx, bz] = outlinePts[i];
    const bollard = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 0.58, 8), bollardMat);
    bollard.position.set(bx, 0.18, bz);
    group.add(bollard);
    if ((i / bStride) % 2 === 0) {
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 8), beaconMat);
      cap.position.set(bx, 0.54, bz);
      group.add(cap);
    }
  }

  // === ROCKET LEAGUE MULTI-TIER GRANDSTAND STADIUM (dynamic clearance for rect/oval/diamond!) ===
  let maxOutlineR = r;
  for (const [ox, oz] of outlinePts) {
    const d = Math.hypot(ox, oz);
    if (d > maxOutlineR) maxOutlineR = d;
  }
  const standR = Math.max(r, maxOutlineR + 1.5);
  const standMat = new THREE.MeshStandardMaterial({
    color: isThar ? 0x4b3124 : 0x1a2232,
    roughness: 0.85,
    metalness: 0.2,
  });
  for (let tier = 0; tier < 3; tier++) {
    const innerR = standR + 5.8 + tier * 3.8;
    const height = 2.6 + tier * 2.8;
    const tierWall = new THREE.Mesh(
      new THREE.CylinderGeometry(innerR + 2.8, innerR, height, 40, 1, true),
      standMat
    );
    tierWall.position.y = -3.6 + height / 2 + tier * 1.4;
    tierWall.material.side = THREE.DoubleSide;
    group.add(tierWall);
  }

  // Crisp emissive rail lip capping each grandstand tier edge for stadium depth
  const tierRailCol = (ARENA_THEMES[arenaId] ?? ARENA_THEMES.mumbai_dockyard).hazardColor;
  const tierRailMat = new THREE.MeshBasicMaterial({ color: tierRailCol, transparent: true, opacity: 0.72 });
  for (let tier = 0; tier < 3; tier++) {
    const innerR = standR + 5.8 + tier * 3.8;
    const height = 2.6 + tier * 2.8;
    const rail = new THREE.Mesh(
      new THREE.TorusGeometry(innerR, 0.09, 6, 48).rotateX(Math.PI / 2),
      tierRailMat
    );
    rail.position.y = -3.6 + height + tier * 1.4;
    group.add(rail);
  }

  // Scrolling LED Ribbon Scoreboard circling the stadium!
  const bannerTex = makeBannerTexture(arenaId);
  const bannerMat = new THREE.MeshBasicMaterial({ map: bannerTex, side: THREE.DoubleSide });
  const banner = new THREE.Mesh(new THREE.CylinderGeometry(standR + 5.9, standR + 5.9, 1.55, 48, 1, true), bannerMat);
  banner.position.y = 2.1;
  group.add(banner);

  // === AUDIENCE SYSTEM 2.0 (Grounded 3-Tier Moulded Seats + 5-Part Reactive Fans + Flags + Camera Flashes) ===
  const ARENA_CROWD_PALETTES: Record<ArenaId, { jerseys: number[]; sticks: number[]; hats: number[]; seat: number }> = {
    mumbai_dockyard: { jerseys: [0xff7a18, 0x0284c7, 0xf8fafc, 0xfbbf24, 0x1e40af], sticks: [0xffb830, 0x00e5ff, 0xf8fafc], hats: [0x111827, 0xff7a18, 0x0284c7, 0xf59e0b], seat: 0x142033 },
    thar_scraplands: { jerseys: [0xd97706, 0x9a3412, 0xfde68a, 0x7c2d12, 0xe5e7eb], sticks: [0xffb830, 0xff5a36, 0xfde68a], hats: [0x1c1917, 0xb45309, 0x991b1b, 0x44403c], seat: 0x2c1d14 },
    jaipur_stepwell: { jerseys: [0xdb2777, 0xf59e0b, 0x2563eb, 0xfdf2f8, 0xf97316], sticks: [0xff6b9d, 0xfbbf24, 0x60a5fa], hats: [0x1f2937, 0xdb2777, 0xf59e0b, 0x7c3aed], seat: 0x2a1826 },
    hyderabad_neon: { jerseys: [0x06b6d4, 0xc026d3, 0x6366f1, 0xf1f5f9, 0xec4899], sticks: [0x00f0ff, 0xe879f9, 0x818cf8], hats: [0x0f172a, 0x06b6d4, 0xd946ef, 0x312e81], seat: 0x14102b },
    ladakh_glacier: { jerseys: [0x0ea5e9, 0xe2e8f0, 0x14b8a6, 0x334155, 0x38bdf8], sticks: [0x7ce8ff, 0x5eead4, 0xf8fafc], hats: [0x0f172a, 0x0284c7, 0x14b8a6, 0x475569], seat: 0x16293d },
    sundarbans_mud: { jerseys: [0x10b981, 0xf59e0b, 0x84cc16, 0xf8fafc, 0x059669], sticks: [0x4ade80, 0xfbbf24, 0xa3e635], hats: [0x14261c, 0x047857, 0xd97706, 0x365314], seat: 0x12261e },
    varanasi_ghat: { jerseys: [0xf59e0b, 0xea580c, 0x4338ca, 0xdc2626, 0xfef3c7], sticks: [0xffd166, 0xff7a18, 0x818cf8], hats: [0x1e1b4b, 0xea580c, 0xf59e0b, 0x991b1b], seat: 0x201933 },
  };
  const crowdPal = ARENA_CROWD_PALETTES[arenaId] ?? ARENA_CROWD_PALETTES.mumbai_dockyard;
  const skinPalette = [0xf2c9a0, 0xd9a06f, 0xb87a4b, 0x8d5524, 0xf6d5b8, 0xc68642];
  const isMobileCrowd = typeof window !== "undefined" && (window.innerWidth <= 820 || (navigator?.maxTouchPoints ?? 0) > 1);
  const crowdCount = isMobileCrowd ? 360 : 576;
  const seatCount = crowdCount;
  const armCount = crowdCount; // raised cheering arms (left/right alternating + both during hype)
  const stickCount = Math.floor(crowdCount / 2);
  const flagCount = 24;
  const flashCount = 28;

  // Grounded moulded stadium seats matched to exact 3-tier bleacher heights!
  const seatGeo = new THREE.BoxGeometry(0.42, 0.34, 0.56);
  const seatMat = new THREE.MeshStandardMaterial({ color: crowdPal.seat, roughness: 0.72, metalness: 0.18 });
  const crowdSeats = new THREE.InstancedMesh(seatGeo, seatMat, seatCount);

  // Broad-shouldered tapered torso (reads as human shoulders, never bowling pins!)
  const torsoGeo = new THREE.CylinderGeometry(0.28, 0.20, 0.56, 7);
  torsoGeo.scale(0.68, 1.0, 1.24);
  const torsoMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.68, metalness: 0.1 });
  const crowd = new THREE.InstancedMesh(torsoGeo, torsoMat, crowdCount);

  // Natural head + distinct hair / cap / headgear dome
  const headGeo = new THREE.SphereGeometry(0.165, 8, 7);
  const headMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.62, metalness: 0.04 });
  const crowdHeads = new THREE.InstancedMesh(headGeo, headMat, crowdCount);

  const hatGeo = new THREE.SphereGeometry(0.182, 8, 5, 0, Math.PI * 2, 0, Math.PI * 0.56);
  const hatMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55, metalness: 0.12 });
  const crowdHats = new THREE.InstancedMesh(hatGeo, hatMat, crowdCount);

  // Raised cheering arms
  const armGeo = new THREE.CapsuleGeometry(0.064, 0.28, 3, 6);
  const armMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.68, metalness: 0.08 });
  const crowdArms = new THREE.InstancedMesh(armGeo, armMat, armCount);

  // Vivid emissive cheer batons (every 2nd fan)
  const stickGeo = new THREE.CylinderGeometry(0.036, 0.028, 0.54, 5);
  const stickMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  const crowdSticks = new THREE.InstancedMesh(stickGeo, stickMat, stickCount);

  // 24 tall waving stadium team flags circling upper rim
  const flagGeo = new THREE.PlaneGeometry(1.45, 0.88, 1, 1);
  flagGeo.translate(0.72, 0, 0);
  const flagMat = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide });
  const crowdFlags = new THREE.InstancedMesh(flagGeo, flagMat, flagCount);
  const poleGeo = new THREE.CylinderGeometry(0.04, 0.05, 2.8, 5);
  const flagPoles = new THREE.InstancedMesh(poleGeo, new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.7, roughness: 0.35 }), flagCount);

  // 28 paparazzi camera flash strobes scattered through the stands
  const flashGeo = new THREE.PlaneGeometry(1.25, 1.25);
  const flashMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.92, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
  const crowdFlashes = new THREE.InstancedMesh(flashGeo, flashMat, flashCount);

  const dummy = new THREE.Object3D();
  const cTmp = new THREE.Color();
  const crowdMeta: Array<{
    a: number; rad: number; baseY: number; phase: number; scale: number;
    hasStick: boolean; stickIdx: number; armSide: number; jerseyHex: number;
  }> = [];

  for (let i = 0; i < crowdCount; i++) {
    const tier = i % 3;
    const perTier = Math.ceil(crowdCount / 3);
    const tierSlot = Math.floor(i / 3);
    const a = (tierSlot / perTier) * Math.PI * 2 + tier * 0.09 + ((i * 7) % 11 - 5) * 0.004;
    const innerR = standR + 5.8 + tier * 3.8;
    const rad = innerR + 1.0 + ((i % 2) * 0.95);
    const tierTopY = -3.6 + (2.6 + tier * 2.8) + tier * 1.4;
    const baseY = tierTopY - 0.1 + (i % 2) * 0.52;
    const scale = 0.88 + ((i * 3) % 7) * 0.042;
    const hasStick = i % 2 === 0;
    const stickIdx = hasStick ? Math.floor(i / 2) : -1;
    const armSide = i % 2 === 0 ? 1 : -1;
    const jerseyHex = crowdPal.jerseys[i % crowdPal.jerseys.length];
    crowdMeta.push({ a, rad, baseY, phase: (i * 1.61803) % (Math.PI * 2), scale, hasStick, stickIdx, armSide, jerseyHex });

    const px = Math.cos(a) * rad;
    const pz = Math.sin(a) * rad;

    // Grounded bucket seat directly beneath fan
    dummy.position.set(px + Math.cos(a) * 0.12, baseY - 0.22, pz + Math.sin(a) * 0.12);
    dummy.rotation.set(0, -a, 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    crowdSeats.setMatrixAt(i, dummy.matrix);

    // Broad-shouldered fan torso
    dummy.position.set(px, baseY + 0.14 * scale, pz);
    dummy.scale.setScalar(scale);
    dummy.updateMatrix();
    crowd.setMatrixAt(i, dummy.matrix);
    crowd.setColorAt(i, cTmp.setHex(jerseyHex));

    // Head
    dummy.position.set(px, baseY + 0.56 * scale, pz);
    dummy.updateMatrix();
    crowdHeads.setMatrixAt(i, dummy.matrix);
    crowdHeads.setColorAt(i, cTmp.setHex(skinPalette[i % skinPalette.length]));

    // Hair / Cap / Turban headgear
    dummy.position.set(px, baseY + 0.59 * scale, pz);
    dummy.rotation.set(0.08, -a, 0);
    dummy.scale.setScalar(i % 7 === 0 ? 0.001 : scale); // ~14% bare/short hair variety
    dummy.updateMatrix();
    crowdHats.setMatrixAt(i, dummy.matrix);
    crowdHats.setColorAt(i, cTmp.setHex(crowdPal.hats[i % crowdPal.hats.length]));

    // Raised cheering arm (symmetric inward/forward pump)
    const sideX = -Math.sin(a) * 0.28 * armSide * scale;
    const sideZ = Math.cos(a) * 0.28 * armSide * scale;
    dummy.position.set(px + sideX, baseY + 0.44 * scale, pz + sideZ);
    dummy.rotation.set(armSide * -0.22, -a, 0.28);
    dummy.scale.setScalar(scale);
    dummy.updateMatrix();
    crowdArms.setMatrixAt(i, dummy.matrix);
    crowdArms.setColorAt(i, cTmp.setHex(jerseyHex));

    if (hasStick) {
      dummy.position.set(px + sideX * 1.15, baseY + 0.72 * scale, pz + sideZ * 1.15);
      dummy.rotation.set(0.2, -a, 0.35);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      crowdSticks.setMatrixAt(stickIdx, dummy.matrix);
      crowdSticks.setColorAt(stickIdx, cTmp.setHex(crowdPal.sticks[stickIdx % crowdPal.sticks.length]));
    }
  }

  const flagMeta: Array<{ a: number; rad: number; y: number; phase: number }> = [];
  for (let i = 0; i < flagCount; i++) {
    const a = (i / flagCount) * Math.PI * 2 + 0.1;
    const rad = standR + 14.8;
    const y = 9.05;
    flagMeta.push({ a, rad, y, phase: i * 0.9 });
    const px = Math.cos(a) * rad;
    const pz = Math.sin(a) * rad;
    dummy.position.set(px, y - 0.95, pz);
    dummy.rotation.set(0, -a, 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    flagPoles.setMatrixAt(i, dummy.matrix);
    dummy.position.set(px, y, pz);
    dummy.rotation.set(0, -a + Math.PI * 0.5, 0);
    dummy.updateMatrix();
    crowdFlags.setMatrixAt(i, dummy.matrix);
    crowdFlags.setColorAt(i, cTmp.setHex(crowdPal.jerseys[i % crowdPal.jerseys.length]));
  }

  const flashMeta: Array<{ a: number; rad: number; y: number; seed: number }> = [];
  for (let i = 0; i < flashCount; i++) {
    const tier = i % 3;
    const a = (i / flashCount) * Math.PI * 2 + tier * 0.42;
    const rad = standR + 7.0 + tier * 3.6;
    const y = -3.6 + (2.6 + tier * 2.8) + tier * 1.4 + 0.7;
    flashMeta.push({ a, rad, y, seed: i * 3.17 });
    dummy.position.set(Math.cos(a) * rad, y, Math.sin(a) * rad);
    dummy.scale.setScalar(0.001);
    dummy.updateMatrix();
    crowdFlashes.setMatrixAt(i, dummy.matrix);
  }

  for (const im of [crowdSeats, crowd, crowdHeads, crowdHats, crowdArms, crowdSticks, crowdFlags, flagPoles, crowdFlashes]) {
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
  }
  group.add(crowdSeats, crowd, crowdHeads, crowdHats, crowdArms, crowdSticks, crowdFlags, flagPoles, crowdFlashes);

  let crowdHype = 0.0;
  const triggerCrowdHype = (intensity = 1.0) => {
    crowdHype = Math.min(1.0, Math.max(crowdHype, intensity));
  };

  // === 4 COLOSSAL STADIUM FLOODLIGHT MASTS + VOLUMETRIC LIGHT CONES ===
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x222a38, roughness: 0.55, metalness: 0.55 });
  const lampMat = new THREE.MeshBasicMaterial({ color: isThar ? 0xffd08a : 0xfff0c8 });
  const beamMat = new THREE.MeshBasicMaterial({
    color: isThar ? 0xffb35c : 0xfff2cf,
    transparent: true,
    opacity: 0.065,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });

  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const px = Math.cos(a) * (r + 12.2);
    const pz = Math.sin(a) * (r + 12.2);

    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.55, 22, 8), poleMat);
    mast.position.set(px, 7.5, pz);
    group.add(mast);

    const bank = new THREE.Mesh(new THREE.BoxGeometry(5.2, 1.5, 0.9), lampMat);
    bank.position.set(px, 18.2, pz);
    bank.lookAt(0, 0, 0);
    group.add(bank);

    // Volumetric light beam cone aiming straight onto the center arena
    const beam = new THREE.Mesh(new THREE.ConeGeometry(7.2, 24, 16, 1, true), beamMat);
    beam.position.set(px * 0.55, 9.2, pz * 0.55);
    beam.lookAt(0, 0, 0);
    beam.rotateX(Math.PI / 2);
    group.add(beam);
  }

  // === INDIAN FESTIVAL / STADIUM ARCHWAY RIBBONS ===
  const archMat = new THREE.MeshStandardMaterial({
    color: isThar ? 0xd9772f : 0xffb830,
    metalness: 0.65,
    roughness: 0.28,
  });
  for (let i = 0; i < 2; i++) {
    const arch = new THREE.Mesh(new THREE.TorusGeometry(r + 13.5, 0.36, 8, 56, Math.PI), archMat);
    arch.rotation.y = (i * Math.PI) / 2;
    arch.position.y = 0;
    group.add(arch);
  }

  // === SHAPE-MATCHED 360° ENCLOSED BATTLEBOX PERIMETER WALL (1:1 with SDF!) ===
  const wallGlassCol =
    arenaId === "hyderabad_neon" ? 0x38d9f5
    : arenaId === "ladakh_glacier" ? 0xa5f3fc
    : arenaId === "varanasi_ghat" ? 0xffd166
    : arenaId === "sundarbans_mud" ? 0x86efac
    : arenaId === "jaipur_stepwell" ? 0xf5c396
    : isThar ? 0xffd6a5 : 0x72efdd;
  const wallBaseCol =
    arenaId === "jaipur_stepwell" ? 0x8c5636
    : arenaId === "varanasi_ghat" ? 0x7c4a2b
    : arenaId === "sundarbans_mud" ? 0x3f2e21
    : arenaId === "ladakh_glacier" ? 0x4b7796
    : isThar ? 0x4b2a19 : 0x161f2e;
  const wallNeonCol =
    arenaId === "hyderabad_neon" ? 0xc77dff
    : arenaId === "ladakh_glacier" ? 0x7ce8ff
    : arenaId === "varanasi_ghat" ? 0xffd166
    : arenaId === "sundarbans_mud" ? 0x4ade80
    : arenaId === "jaipur_stepwell" ? 0xffa94d
    : isThar ? 0xff8a3d : 0x22eeff;

  const wallGlassMat = new THREE.MeshBasicMaterial({
    color: wallGlassCol,
    transparent: true,
    opacity: arenaId === "jaipur_stepwell" || arenaId === "thar_scraplands" ? 0.14 : 0.2,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const wallBaseMat = new THREE.MeshStandardMaterial({
    color: wallBaseCol,
    metalness: arenaId === "jaipur_stepwell" || arenaId === "sundarbans_mud" || arenaId === "varanasi_ghat" ? 0.18 : 0.65,
    roughness: arenaId === "jaipur_stepwell" || arenaId === "sundarbans_mud" ? 0.82 : 0.35,
  });
  const wallNeonMat = new THREE.MeshBasicMaterial({ color: wallNeonCol, toneMapped: false });
  const frameMat = new THREE.MeshStandardMaterial({ color: wallBaseCol, metalness: 0.62, roughness: 0.38 });

  const baseH = arenaId === "jaipur_stepwell" ? 1.55 : arenaId === "thar_scraplands" ? 1.35 : 0.95;
  const glassH = arenaId === "hyderabad_neon" ? 2.6 : 2.1;
  const totalWallH = baseH + glassH;

  // === INSTANCED PERIMETER WALLS, GLASS, NEON RAILS, POSTS & AO STRIPS (5 draw calls instead of ~220!) ===
  const wallAoMat = new THREE.MeshBasicMaterial({
    map: getWallAoTexture(),
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    side: THREE.DoubleSide,
  });
  const segCount = outlinePts.length;
  const stride = segCount <= 12 ? 1 : Math.max(1, Math.floor(segCount / 16));
  const postIndices: number[] = [];
  for (let i = 0; i < segCount; i++) if (i % stride === 0) postIndices.push(i);

  const imBase = new THREE.InstancedMesh(new THREE.BoxGeometry(1, baseH, 0.36), wallBaseMat, segCount);
  const imAo = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1.55), wallAoMat, segCount);
  const imGlass = new THREE.InstancedMesh(new THREE.BoxGeometry(1, glassH, 0.08), wallGlassMat, segCount);
  const imNeon = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.2, 0.28), wallNeonMat, segCount);
  const imPost = new THREE.InstancedMesh(new THREE.BoxGeometry(0.42, totalWallH + 0.45, 0.42), frameMat, postIndices.length);
  imBase.receiveShadow = true;

  const wd = new THREE.Object3D();
  let pCursor = 0;
  for (let i = 0; i < segCount; i++) {
    const [x1, z1] = outlinePts[i];
    const [x2, z2] = outlinePts[(i + 1) % segCount];
    const dx = x2 - x1;
    const dz = z2 - z1;
    const segLen = Math.max(0.05, Math.hypot(dx, dz));
    const mx = (x1 + x2) * 0.5;
    const mz = (z1 + z2) * 0.5;
    const ang = Math.atan2(dz, dx);

    wd.rotation.order = "XYZ";
    wd.position.set(mx, baseH * 0.5, mz);
    wd.rotation.set(0, -ang, 0);
    wd.scale.set(segLen + 0.14, 1, 1);
    wd.updateMatrix();
    imBase.setMatrixAt(i, wd.matrix);

    wd.rotation.order = "YXZ";
    wd.position.set(mx, 0.02, mz);
    wd.rotation.set(-Math.PI / 2, -ang, 0);
    wd.scale.set(segLen + 0.25, 1, 1);
    wd.updateMatrix();
    imAo.setMatrixAt(i, wd.matrix);

    wd.rotation.order = "XYZ";
    wd.position.set(mx, baseH + glassH * 0.5, mz);
    wd.rotation.set(0, -ang, 0);
    wd.scale.set(segLen + 0.06, 1, 1);
    wd.updateMatrix();
    imGlass.setMatrixAt(i, wd.matrix);

    wd.position.set(mx, totalWallH, mz);
    wd.scale.set(segLen + 0.16, 1, 1);
    wd.updateMatrix();
    imNeon.setMatrixAt(i, wd.matrix);

    if (i % stride === 0) {
      wd.position.set(x1, (totalWallH + 0.45) * 0.5, z1);
      wd.scale.set(1, 1, 1);
      wd.updateMatrix();
      imPost.setMatrixAt(pCursor++, wd.matrix);
    }
  }
  imBase.instanceMatrix.needsUpdate = true;
  imAo.instanceMatrix.needsUpdate = true;
  imGlass.instanceMatrix.needsUpdate = true;
  imNeon.instanceMatrix.needsUpdate = true;
  imPost.instanceMatrix.needsUpdate = true;
  group.add(imBase, imAo, imGlass, imNeon, imPost);

  // === UNIQUE PER-ARENA OVERHEAD FRAMING RIG ===
  const jumboMat = new THREE.MeshBasicMaterial({ map: bannerTex, side: THREE.DoubleSide });
  if (arenaId === "mumbai_dockyard") {
    // Parallel steel gantry crane bridges spanning lengthwise above the container barge!
    const gantryMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, metalness: 0.72, roughness: 0.34 });
    for (const zOff of [-11.5, 11.5]) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(46, 1.4, 1.4), gantryMat);
      beam.position.set(0, 17.5, zOff);
      group.add(beam);
    }
  } else if (arenaId === "hyderabad_neon") {
    // Diagonal X-truss neon esports bridge overhead!
    const xMat = new THREE.MeshBasicMaterial({ color: 0xc77dff, toneMapped: false });
    for (const rot of [Math.PI / 4, -Math.PI / 4]) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(36, 0.48, 0.65), xMat);
      bar.position.set(0, 17.2, 0);
      bar.rotation.y = rot;
      group.add(bar);
    }
    const jumbo = new THREE.Mesh(new THREE.CylinderGeometry(6.8, 6.8, 2.0, 8, 1, true), jumboMat);
    jumbo.position.y = 18.8;
    group.add(jumbo);
  } else if (arenaId === "varanasi_ghat") {
    // Ceremonial sandstone arch + hanging brass bell canopy!
    const archMat = new THREE.MeshStandardMaterial({ color: 0xc98a52, roughness: 0.72 });
    const arch = new THREE.Mesh(new THREE.TorusGeometry(15.5, 0.75, 8, 24, Math.PI), archMat);
    arch.position.set(0, 2.0, 0);
    arch.rotation.y = Math.PI / 4;
    group.add(arch);
  } else if (arenaId === "jaipur_stepwell") {
    // Square sandstone baori jumbotron canopy!
    const jumbo = new THREE.Mesh(new THREE.CylinderGeometry(8.0, 8.0, 2.0, 4, 1, true), jumboMat);
    jumbo.position.y = 18.8;
    jumbo.rotation.y = Math.PI / 4;
    group.add(jumbo);
  } else if (arenaId === "ladakh_glacier") {
    // Sleek open-sky aurora feel — subtle high-span twin ice cable arches
    const cableMat = new THREE.MeshBasicMaterial({ color: 0x7ce8ff, transparent: true, opacity: 0.65 });
    for (const xOff of [-10, 10]) {
      const arc = new THREE.Mesh(new THREE.TorusGeometry(16, 0.16, 6, 28, Math.PI), cableMat);
      arc.position.set(xOff, 1.5, 0);
      arc.rotation.y = Math.PI / 2;
      group.add(arc);
    }
  } else if (arenaId !== "thar_scraplands") {
    const jumbo = new THREE.Mesh(new THREE.CylinderGeometry(8.2, 8.2, 2.2, 36, 1, true), jumboMat);
    jumbo.position.y = 18.8;
    group.add(jumbo);
    const jumboRim = new THREE.Mesh(
      new THREE.TorusGeometry(8.25, 0.22, 8, 36).rotateX(Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xffb830 })
    );
    jumboRim.position.y = 17.7;
    group.add(jumboRim);
  }

  // === DISTINCT IN-ARENA TERRAIN & FLOOR PROPS (immediately visible during battle!) ===
  if (arenaId === "mumbai_dockyard") {
    // Yellow/black industrial dockyard rail tracks straight across the deck
    const railMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, metalness: 0.7, roughness: 0.3 });
    for (const zOff of [-7.5, 7.5]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(r * 1.75, 0.08, 0.28), railMat);
      rail.position.set(0, 0.03, zOff);
      group.add(rail);
    }
  } else if (arenaId === "thar_scraplands") {
    // Low sandy drift berms + half-buried rusted gears around inner edge
    const sandMat = new THREE.MeshStandardMaterial({ color: 0xd9914e, roughness: 0.96 });
    const rustMat = new THREE.MeshStandardMaterial({ color: 0x7a3e24, roughness: 0.85, metalness: 0.4 });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const berm = new THREE.Mesh(new THREE.SphereGeometry(2.6, 12, 8), sandMat);
      berm.scale.set(1.5, 0.28, 0.9);
      berm.position.set(Math.cos(a) * (r - 2.2), 0.1, Math.sin(a) * (r - 2.2));
      berm.rotation.y = -a;
      group.add(berm);
      const gear = new THREE.Mesh(new THREE.TorusGeometry(1.4, 0.22, 6, 8), rustMat);
      gear.position.set(Math.cos(a + 0.5) * (r - 1.0), 0.3, Math.sin(a + 0.5) * (r - 1.0));
      gear.rotation.set(0.35, -a, 0.2);
      group.add(gear);
    }
  } else if (arenaId === "jaipur_stepwell") {
    // Geometric stepped terracotta royal floor ring + corner arch markers
    const stepMat = new THREE.MeshStandardMaterial({ color: 0xc96a4b, roughness: 0.8 });
    const trimGold = new THREE.MeshBasicMaterial({ color: 0xf6c453 });
    const octRing = new THREE.Mesh(new THREE.TorusGeometry(13.8, 0.24, 6, 8).rotateX(Math.PI / 2), stepMat);
    octRing.position.y = 0.08;
    const goldInlay = new THREE.Mesh(new THREE.TorusGeometry(7.2, 0.12, 6, 8).rotateX(Math.PI / 2), trimGold);
    goldInlay.position.y = 0.05;
    group.add(octRing, goldInlay);
  } else if (arenaId === "hyderabad_neon") {
    // Glowing neon cyber circuit lanes crisscrossing the deck!
    const neonC = new THREE.MeshBasicMaterial({ color: 0x38d9f5, toneMapped: false });
    const neonV = new THREE.MeshBasicMaterial({ color: 0xc77dff, toneMapped: false });
    for (let i = 0; i < 2; i++) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(r * 1.85, 0.06, 0.24), i === 0 ? neonC : neonV);
      strip.position.y = 0.04;
      strip.rotation.y = (i * Math.PI) / 2;
      group.add(strip);
    }
    const innerNeon = new THREE.Mesh(new THREE.TorusGeometry(9.2, 0.12, 8, 48).rotateX(Math.PI / 2), neonC);
    innerNeon.position.y = 0.05;
    group.add(innerNeon);
  } else if (arenaId === "ladakh_glacier") {
    // Translucent protruding ice crystal clusters lining the inner rim!
    const iceMat = new THREE.MeshStandardMaterial({ color: 0x99e2ff, roughness: 0.14, metalness: 0.25, transparent: true, opacity: 0.86 });
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const shard = new THREE.Mesh(new THREE.ConeGeometry(0.95, 3.2 + (i % 2) * 1.2, 5), iceMat);
      shard.position.set(Math.cos(a) * (r - 1.1), 1.0, Math.sin(a) * (r - 1.1));
      shard.rotation.z = (i % 2 === 0 ? 1 : -1) * 0.35;
      group.add(shard);
    }
  } else if (arenaId === "sundarbans_mud") {
    // Low mossy mud mounds + weathered wooden boardwalk strips
    const mossMat = new THREE.MeshStandardMaterial({ color: 0x3f6212, roughness: 0.92 });
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x6b4423, roughness: 0.9 });
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const plank = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.08, 1.4), woodMat);
      plank.position.set(Math.cos(a) * (r - 3.6), 0.04, Math.sin(a) * (r - 3.6));
      plank.rotation.y = -a + Math.PI / 2;
      group.add(plank);
      const mound = new THREE.Mesh(new THREE.SphereGeometry(1.8, 10, 8), mossMat);
      mound.scale.set(1.3, 0.25, 1.0);
      mound.position.set(Math.cos(a + 0.38) * (r - 1.5), 0.06, Math.sin(a + 0.38) * (r - 1.5));
      group.add(mound);
    }
  } else if (arenaId === "varanasi_ghat") {
    // Carved sandstone inner ghat step + glowing brass oil diyas around the battle ring
    const stepMat = new THREE.MeshStandardMaterial({ color: 0xc2814b, roughness: 0.78 });
    const diyaMat = new THREE.MeshBasicMaterial({ color: 0xffd166, toneMapped: false });
    const ghatRing = new THREE.Mesh(new THREE.TorusGeometry(r - 0.6, 0.32, 6, 32).rotateX(Math.PI / 2), stepMat);
    ghatRing.position.y = 0.14;
    group.add(ghatRing);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const flame = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 8), diyaMat);
      flame.position.set(Math.cos(a) * (r - 0.6), 0.62, Math.sin(a) * (r - 0.6));
      group.add(flame);
    }
  }

  // === DISTINCT 3D ARCHITECTURAL LANDMARKS PER STADIUM (not just recolored walls!) ===
  const lmDist = r + 15.5;
  if (arenaId === "mumbai_dockyard") {
    // Stacked industrial shipping containers around the dockyard
    const contCols = [0xd97706, 0x0284c7, 0xb91c1c, 0x0f766e];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.15;
      const mat = new THREE.MeshStandardMaterial({ color: contCols[i % contCols.length], roughness: 0.65, metalness: 0.35 });
      const c1 = new THREE.Mesh(new THREE.BoxGeometry(5.8, 2.8, 2.6), mat);
      c1.position.set(Math.cos(a) * lmDist, 1.4, Math.sin(a) * lmDist);
      c1.rotation.y = -a + Math.PI / 2;
      group.add(c1);
      if (i % 2 === 0) {
        const c2 = new THREE.Mesh(
          new THREE.BoxGeometry(5.4, 2.6, 2.5),
          new THREE.MeshStandardMaterial({ color: contCols[(i + 1) % contCols.length], roughness: 0.65, metalness: 0.35 })
        );
        c2.position.set(Math.cos(a) * lmDist, 4.1, Math.sin(a) * lmDist);
        c2.rotation.y = -a + Math.PI / 2 + 0.08;
        group.add(c2);
      }
    }
  } else if (arenaId === "thar_scraplands") {
    // Rolling desert sand dunes + rusted scrap towers
    const duneMat = new THREE.MeshStandardMaterial({ color: 0xc27d42, roughness: 0.95 });
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const dune = new THREE.Mesh(new THREE.SphereGeometry(9 + (i % 3) * 3, 16, 10), duneMat);
      dune.scale.set(1.4, 0.55, 1.1);
      dune.position.set(Math.cos(a) * (r + 22), -1.8, Math.sin(a) * (r + 22));
      group.add(dune);
    }
  } else if (arenaId === "jaipur_stepwell") {
    // Terracotta royal stepwell arches (jharokha pavilions) + golden domes
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0xb85c43, roughness: 0.78 });
    const domeMat = new THREE.MeshStandardMaterial({ color: 0xf6c453, metalness: 0.65, roughness: 0.3 });
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const pav = new THREE.Group();
      const base = new THREE.Mesh(new THREE.BoxGeometry(4.4, 5.2, 4.4), stoneMat);
      base.position.y = 2.6;
      const dome = new THREE.Mesh(new THREE.SphereGeometry(2.1, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), domeMat);
      dome.position.y = 5.2;
      const spire = new THREE.Mesh(new THREE.ConeGeometry(0.32, 1.8, 8), domeMat);
      spire.position.y = 7.9;
      pav.add(base, dome, spire);
      pav.position.set(Math.cos(a) * lmDist, 0, Math.sin(a) * lmDist);
      pav.rotation.y = -a;
      group.add(pav);
    }
  } else if (arenaId === "hyderabad_neon") {
    // Tall cyberpunk monolith towers + floating neon laser rings overhead!
    const monoMat = new THREE.MeshStandardMaterial({ color: 0x111326, metalness: 0.8, roughness: 0.25 });
    const neonC = new THREE.MeshBasicMaterial({ color: 0x38d9f5, toneMapped: false });
    const neonV = new THREE.MeshBasicMaterial({ color: 0xc77dff, toneMapped: false });
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const h = 11 + (i % 3) * 6;
      const mono = new THREE.Mesh(new THREE.BoxGeometry(2.6, h, 2.6), monoMat);
      mono.position.set(Math.cos(a) * (lmDist + 2), h / 2 - 1, Math.sin(a) * (lmDist + 2));
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.28, h * 0.9, 2.75), i % 2 === 0 ? neonC : neonV);
      mono.add(strip);
      group.add(mono);
    }
    const holoRing = new THREE.Mesh(new THREE.TorusGeometry(r + 2.4, 0.22, 8, 56).rotateX(Math.PI / 2), neonV);
    holoRing.position.y = 11.5;
    group.add(holoRing);
  } else if (arenaId === "ladakh_glacier") {
    // Jagged snow-capped Himalayan mountain peaks + translucent ice crystal spires!
    const iceMat = new THREE.MeshStandardMaterial({ color: 0xbae6fd, roughness: 0.18, metalness: 0.35 });
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.9 });
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      const h = 12 + (i % 4) * 5;
      const peak = new THREE.Mesh(new THREE.ConeGeometry(4.8 + (i % 2) * 2.2, h, 6), i % 2 === 0 ? iceMat : rockMat);
      peak.position.set(Math.cos(a) * (r + 18 + (i % 2) * 4), h / 2 - 3, Math.sin(a) * (r + 18 + (i % 2) * 4));
      group.add(peak);
    }
  } else if (arenaId === "sundarbans_mud") {
    // Lush multi-tiered jungle mangrove trees surrounding the wet mud arena!
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4a3525, roughness: 0.95 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x2d6a3e, roughness: 0.85 });
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const tree = new THREE.Group();
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.72, 6.2, 8), trunkMat);
      trunk.position.y = 3.1;
      const c1 = new THREE.Mesh(new THREE.DodecahedronGeometry(3.2, 0), leafMat);
      c1.position.y = 6.8;
      const c2 = new THREE.Mesh(new THREE.DodecahedronGeometry(2.4, 0), leafMat);
      c2.position.set(1.4, 8.2, 0.6);
      tree.add(trunk, c1, c2);
      tree.position.set(Math.cos(a) * (lmDist + (i % 2) * 2.5), 0, Math.sin(a) * (lmDist + (i % 2) * 2.5));
      group.add(tree);
    }
  } else if (arenaId === "varanasi_ghat") {
    // Carved sandstone temple shikhara spires + glowing floating golden diya lamps!
    const ghatMat = new THREE.MeshStandardMaterial({ color: 0xc98a52, roughness: 0.72 });
    const diyaMat = new THREE.MeshBasicMaterial({ color: 0xffd166, toneMapped: false });
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const shikhara = new THREE.Mesh(new THREE.ConeGeometry(2.8, 12, 4), ghatMat);
      shikhara.position.set(Math.cos(a) * lmDist, 5.2, Math.sin(a) * lmDist);
      shikhara.rotation.y = -a + Math.PI / 4;
      group.add(shikhara);
    }
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const diya = new THREE.Mesh(new THREE.SphereGeometry(0.36, 10, 10), diyaMat);
      diya.position.set(Math.cos(a) * (r + 3.2), 4.6 + Math.sin(i * 1.4) * 0.9, Math.sin(a) * (r + 3.2));
      group.add(diya);
    }
  }

  // === CC0 KENNEYNL 3D .GLB STADIUM DRESSING (Clouds, Trophy, Tents, Forest, Columns, Skyline!) ===
  for (let i = 0; i < 6; i++) {
    const ca = (i / 6) * Math.PI * 2 + 0.3;
    spawnKenneyGlb("platformer/cloud.glb", group, Math.cos(ca) * (r + 18), 19 + (i % 2) * 3, Math.sin(ca) * (r + 18), 4.2, -ca);
  }
  spawnKenneyGlb("arena/trophy.glb", group, 0, 20.6, 0, 3.6, 0);

  if (arenaId === "mumbai_dockyard" || arenaId === "hyderabad_neon") {
    const bldgs = ["city/building-small-a.glb", "city/building-small-b.glb", "city/building-small-c.glb"];
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      spawnKenneyGlb(bldgs[i % bldgs.length], group, Math.cos(a) * (r + 24), 0, Math.sin(a) * (r + 24), 5.2, -a + Math.PI / 2);
    }
  } else if (arenaId === "thar_scraplands" || arenaId === "varanasi_ghat") {
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.25;
      spawnKenneyGlb("racing/decoration-tents.glb", group, Math.cos(a) * (r + 16), 0, Math.sin(a) * (r + 16), 3.4, -a);
    }
    if (arenaId === "varanasi_ghat") {
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        spawnKenneyGlb("arena/banner.glb", group, Math.cos(a) * (r + 7.2), 2.0, Math.sin(a) * (r + 7.2), 2.4, -a + Math.PI / 2);
      }
    }
  } else if (arenaId === "jaipur_stepwell") {
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.2;
      spawnKenneyGlb("arena/column.glb", group, Math.cos(a) * (r + 7.4), 0, Math.sin(a) * (r + 7.4), 3.0, -a);
    }
  } else if (arenaId === "sundarbans_mud") {
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.15;
      spawnKenneyGlb(i % 2 === 0 ? "racing/decoration-forest.glb" : "arena/tree.glb", group, Math.cos(a) * (r + 16.5), 0, Math.sin(a) * (r + 16.5), 3.2, -a);
    }
  }

  // Distant Indian city skyline / desert mesa silhouette beyond the stands
  const skyMat = new THREE.MeshBasicMaterial({ color: isThar ? 0x5c3422 : 0x0e1726 });
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2;
    const dist = r + 26 + (i % 3) * 4;
    const bh = 8 + (i * 17) % 18;
    const bw = 4 + (i % 3) * 2.5;
    const bldg = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bw), skyMat);
    bldg.position.set(Math.cos(a) * dist, bh / 2 - 4, Math.sin(a) * dist);
    group.add(bldg);
  }

  // Overhead gantry crane arm
  const craneArm = new THREE.Group();
  const beam = new THREE.Mesh(
    new THREE.BoxGeometry(30, 0.78, 0.78),
    new THREE.MeshStandardMaterial({ color: isThar ? 0xd9772f : 0xf59e0b, roughness: 0.45, metalness: 0.4 })
  );
  beam.position.set(0, 14.5, -14.5);
  craneArm.add(beam);
  group.add(craneArm);

  // Crane Drop Telegraph ring + falling cargo crate
  const craneTelegraph = new THREE.Mesh(
    new THREE.RingGeometry(2.05, 2.38, 32),
    new THREE.MeshBasicMaterial({ color: 0xff3b30, side: THREE.DoubleSide, transparent: true, opacity: 0.92 })
  );
  craneTelegraph.rotation.x = -Math.PI / 2;
  craneTelegraph.position.y = 0.09;
  craneTelegraph.visible = false;
  group.add(craneTelegraph);

  const craneInner = new THREE.Mesh(
    new THREE.CircleGeometry(2.2, 32),
    new THREE.MeshBasicMaterial({ color: 0xff3b30, transparent: true, opacity: 0.28 })
  );
  craneInner.rotation.x = -Math.PI / 2;
  craneInner.position.y = 0.07;
  craneInner.visible = false;
  group.add(craneInner);

  const craneLoad = new THREE.Mesh(
    new THREE.BoxGeometry(2.1, 1.5, 2.1),
    new THREE.MeshStandardMaterial({ color: 0xff5a36, roughness: 0.4, metalness: 0.45 })
  );
  craneLoad.visible = false;
  group.add(craneLoad);
  const arenaTheme = ARENA_THEMES[arenaId] ?? ARENA_THEMES.mumbai_dockyard;
  // Upgrade crane drop-hammer with Bloodshot PBR GLB
  loadGlbPart("arena/arena_crane", { __accent: arenaTheme.hazardColor }, (glbCrane) => {
    (craneLoad.material as THREE.MeshStandardMaterial).visible = false;
    glbCrane.position.y = -0.75;
    glbCrane.scale.setScalar(1.05);
    craneLoad.add(glbCrane);
  });

  // 6 perimeter Bloodshot floodlight truss towers framing every stadium skyline (scaled outside standR!)
  const towerCount = 6;
  const towerDist = standR + 5.2;
  for (let i = 0; i < towerCount; i++) {
    const a = (i / towerCount) * Math.PI * 2 + Math.PI / 6;
    loadGlbPart("arena/arena_light_tower", { __accent: arenaTheme.hazardColor }, (tower) => {
      tower.position.set(Math.cos(a) * towerDist, -0.2, Math.sin(a) * towerDist);
      tower.rotation.y = -a - Math.PI / 2;
      tower.scale.setScalar(1.18);
      group.add(tower);
    });
  }

  // 4 unique multi-structure Bloodshot skyline landmarks tailored to each of the 7 stadiums (outside standR!)
  const landmarkDist = standR + 15.2;
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    loadGlbPart(`arena/landmarks/${arenaId}`, { __accent: arenaTheme.hazardColor }, (lm) => {
      lm.position.set(Math.cos(a) * landmarkDist, -0.4, Math.sin(a) * landmarkDist);
      lm.rotation.y = -a - Math.PI / 2;
      lm.scale.setScalar(1.25);
      group.add(lm);
    });
  }

  // === PHASE 1: BATTLEBOX KICKPLATE PERIMETER (strictly scaled to r so ZERO clipping on COLOSSAL!) ===
  if (arenaShape.kind === "circle") {
    const bayCount = 16;
    const bayR = r + 0.52;
    for (let i = 0; i < bayCount; i++) {
      const a = (i / bayCount) * Math.PI * 2;
      loadGlbPart("arena/arena_wall_bay", { __accent: arenaTheme.hazardColor }, (bay) => {
        bay.position.set(Math.cos(a) * bayR, 0, Math.sin(a) * bayR);
        bay.rotation.y = -a;
        bay.scale.set(1.0, 1.0, 1.52 * (ARENA_SIZE_MULT[arenaSize] ?? 1.12));
        group.add(bay);
      });
    }
    const cornerR = r - 0.15;
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      loadGlbPart("arena/arena_corner_bumper", { __accent: arenaTheme.hazardColor }, (bumper) => {
        bumper.position.set(Math.cos(a) * cornerR, 0, Math.sin(a) * cornerR);
        bumper.rotation.y = -a;
        group.add(bumper);
      });
    }
  } else if (arenaShape.kind === "polygon") {
    for (let i = 0; i < outlinePts.length; i++) {
      const [cx, cz] = outlinePts[i];
      const ang = Math.atan2(cz, cx);
      loadGlbPart("arena/arena_corner_bumper", { __accent: arenaTheme.hazardColor }, (bumper) => {
        bumper.position.set(cx * 0.96, 0, cz * 0.96);
        bumper.rotation.y = -ang;
        group.add(bumper);
      });
    }
  }

  // === PHASE 2A: 4 COLOR-CODED STARTING SQUARES (scaled with arenaSize!) ===
  const startColors = [0xef4444, 0x3b82f6, 0xf59e0b, 0x06b6d4];
  const spawnR = 10.5 * (ARENA_SIZE_MULT[arenaSize] ?? 1.12);
  for (let i = 0; i < 4; i++) {
    const a = Math.PI * 0.5 + (i * Math.PI) / 2;
    const padBorder = new THREE.Mesh(
      new THREE.RingGeometry(1.18, 1.48, 4),
      new THREE.MeshBasicMaterial({
        color: startColors[i],
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.62,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      })
    );
    padBorder.rotation.x = -Math.PI / 2;
    padBorder.rotation.z = Math.PI / 4;
    padBorder.position.set(Math.cos(a) * spawnR, 0.035, Math.sin(a) * spawnR);
    group.add(padBorder);
  }

  // === PHASE 2B: BIOME OUTER TERRAIN SKIRT (strictly outside standR so ZERO Z-fighting on COLOSSAL!) ===
  const skirtInnerR = standR + 1.2;
  const skirtOuterR = Math.max(108, skirtInnerR + 72);
  const skirtGeo = new THREE.RingGeometry(skirtInnerR, skirtOuterR, 48, 10);
  skirtGeo.rotateX(-Math.PI / 2);
  const posAttr = skirtGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < posAttr.count; i++) {
    const vx = posAttr.getX(i);
    const vz = posAttr.getZ(i);
    const dist = Math.hypot(vx, vz);
    const t = Math.max(0, Math.min(1, (dist - (skirtInnerR + 1.0)) / 42));
    const amp = arenaId === "thar_scraplands" ? 5.8 : arenaId === "ladakh_glacier" ? 7.2 : arenaId === "sundarbans_mud" ? 2.4 : 1.6;
    const h = -0.45 + t * (fbm2D(vx * 0.045, vz * 0.045) - 0.35) * amp;
    posAttr.setY(i, h);
  }
  skirtGeo.computeVertexNormals();
  const skirtMesh = new THREE.Mesh(
    skirtGeo,
    new THREE.MeshStandardMaterial({
      color: arenaTheme.floorOuter,
      roughness: arenaId === "ladakh_glacier" ? 0.55 : arenaId === "hyderabad_neon" ? 0.38 : 0.88,
      metalness: arenaId === "mumbai_dockyard" || arenaId === "hyderabad_neon" ? 0.25 : 0.05,
    })
  );
  skirtMesh.receiveShadow = true;
  group.add(skirtMesh);

  // === PHASE D: OVERHEAD STADIUM LIGHTING TRUSS RING + VOLUMETRIC CONES ===
  const trussRing = new THREE.Mesh(
    new THREE.TorusGeometry(r * 0.72, 0.34, 8, 40),
    new THREE.MeshStandardMaterial({ color: 0x1e2532, metalness: 0.82, roughness: 0.34 })
  );
  trussRing.rotation.x = Math.PI / 2;
  trussRing.position.y = 18.5;
  group.add(trussRing);
  const coneGeo = new THREE.ConeGeometry(7.2, 18.5, 16, 1, true);
  const coneMat = new THREE.MeshBasicMaterial({
    color: arenaTheme.hazardColor,
    transparent: true,
    opacity: 0.045,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const cone = new THREE.Mesh(coneGeo, coneMat);
    cone.position.set(Math.cos(a) * 9.5, 9.25, Math.sin(a) * 9.5);
    cone.rotation.z = Math.cos(a) * 0.22;
    cone.rotation.x = -Math.sin(a) * 0.22;
    group.add(cone);
  }

  const padMeshes = new Map<string, THREE.Group>();
  const pillarMeshes = new Map<string, THREE.Group>();
  const crateMeshes = new Map<string, THREE.Group>();
  const mineMeshes = new Map<string, THREE.Group>();
  const stripMeshes = new Map<string, THREE.Group>();
  const crateGeo = new THREE.BoxGeometry(1.15, 0.95, 1.15);
  let lastCrowdTime = -1;

  // Shared animated scrolling-chevron CanvasTexture for sleek industrial boost strips!
  const boostCanvas = document.createElement("canvas");
  boostCanvas.width = 256;
  boostCanvas.height = 128;
  const bctx = boostCanvas.getContext("2d")!;
  bctx.fillStyle = "#0e1726";
  bctx.fillRect(0, 0, 256, 128);
  bctx.fillStyle = "#162235";
  bctx.fillRect(0, 14, 256, 100);
  for (let i = 0; i < 3; i++) {
    const ox = i * 86 + 18;
    const grad = bctx.createLinearGradient(ox, 0, ox + 58, 0);
    grad.addColorStop(0, "rgba(0, 229, 255, 0.25)");
    grad.addColorStop(0.65, "rgba(0, 229, 255, 0.95)");
    grad.addColorStop(1, "rgba(255, 209, 102, 1)");
    bctx.fillStyle = grad;
    bctx.beginPath();
    bctx.moveTo(ox, 20);
    bctx.lineTo(ox + 26, 20);
    bctx.lineTo(ox + 60, 64);
    bctx.lineTo(ox + 26, 108);
    bctx.lineTo(ox, 108);
    bctx.lineTo(ox + 34, 64);
    bctx.closePath();
    bctx.fill();
  }
  const boostTex = new THREE.CanvasTexture(boostCanvas);
  boostTex.wrapS = THREE.RepeatWrapping;
  boostTex.wrapT = THREE.ClampToEdgeWrapping;
  boostTex.colorSpace = THREE.SRGBColorSpace;

  // Sudden Death shrinking EMP Ring wall + glowing floor boundary
  const empWallMat = new THREE.MeshBasicMaterial({
    color: 0xff2e63,
    transparent: true,
    opacity: 0.24,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const empWall = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 5.2, 64, 1, true), empWallMat);
  empWall.position.y = 2.6;
  empWall.visible = false;
  group.add(empWall);

  const empFloorMat = new THREE.MeshBasicMaterial({
    color: 0xff3b5c,
    transparent: true,
    opacity: 0.85,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const empFloorRing = new THREE.Mesh(new THREE.RingGeometry(0.955, 1.015, 64), empFloorMat);
  empFloorRing.rotation.x = -Math.PI / 2;
  empFloorRing.position.y = 0.085;
  empFloorRing.visible = false;
  group.add(empFloorRing);

  // King of the Pit (KOTH) glowing lotus control zone
  const kothGroup = new THREE.Group();
  const kothRing = new THREE.Mesh(
    new THREE.TorusGeometry(1, 0.055, 10, 48).rotateX(Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0.92, toneMapped: false })
  );
  const kothDisc = new THREE.Mesh(
    new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0xffb830, transparent: true, opacity: 0.16, depthWrite: false, blending: THREE.AdditiveBlending })
  );
  const kothBeam = new THREE.Mesh(
    new THREE.CylinderGeometry(1, 1, 6.5, 36, 1, true),
    new THREE.MeshBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0.09, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending })
  );
  kothBeam.position.y = 3.25;
  kothGroup.add(kothRing, kothDisc, kothBeam);
  kothGroup.position.y = 0.08;
  kothGroup.visible = false;
  group.add(kothGroup);

  // Persistent floor hazards pool (oil slicks, burning puddles, Bhanwar Vortex singularities!)
  const hazardMeshes = new Map<string, THREE.Group>();

  // Deterministic BattleBots-TV Floor Flip-Panels (hinged hazard plates matching sim.ts!)
  const flipPanelDefs = getFlipPanels(arenaSize);
  const flipPanelLids: THREE.Mesh[] = [];
  const flipPanelRims: THREE.Mesh[] = [];
  const flipPlateGeo = new THREE.BoxGeometry(3.2, 0.14, 3.2);
  flipPlateGeo.translate(1.6, 0, 0);
  const flipPlateMat = new THREE.MeshStandardMaterial({ color: 0x2a3342, metalness: 0.72, roughness: 0.34 });
  for (const fp of flipPanelDefs) {
    const fGroup = new THREE.Group();
    fGroup.position.set(fp.x, 0.04, fp.z);
    const rim = new THREE.Mesh(
      new THREE.RingGeometry(fp.radius * 0.92, fp.radius * 1.1, 4).rotateX(-Math.PI / 2).rotateY(Math.PI / 4),
      new THREE.MeshBasicMaterial({ color: 0xffb830, transparent: true, opacity: 0.38, side: THREE.DoubleSide })
    );
    rim.position.y = 0.03;
    const lid = new THREE.Mesh(flipPlateGeo, flipPlateMat);
    lid.position.set(-1.6, 0.02, 0);
    fGroup.add(rim, lid);
    group.add(fGroup);
    flipPanelLids.push(lid);
    flipPanelRims.push(rim);
  }

  const sync = (
    pads: PowerPadState[],
    crane: CraneHazardState,
    time: number,
    pillars: BumperPillar[] = [],
    crates: ScrapCrate[] = [],
    mines: MineState[] = [],
    boostStrips: BoostStripState[] = [],
    empRingRadius: number | null = null,
    hazards: FloorHazardState[] = [],
    koth?: KothState,
    isSumo = false
  ) => {
    // Sumo Ring-Out lowers glass walls and drops the glowing neon boundary flush with the deck!
    imBase.visible = !isSumo;
    imGlass.visible = !isSumo;
    imPost.visible = !isSumo;
    imNeon.position.y = isSumo ? 0.14 - totalWallH : 0;

    if (koth) {
      kothGroup.visible = true;
      kothGroup.position.set(koth.x, 0.08, koth.z);
      kothGroup.scale.set(koth.radius, 1, koth.radius);
      kothRing.rotation.z = time * 0.9;
      (kothDisc.material as THREE.MeshBasicMaterial).opacity = 0.14 + Math.sin(time * 5.0) * 0.06;
    } else {
      kothGroup.visible = false;
    }

    const activeHzIds = new Set(hazards.map((h) => h.id));
    for (const [id, hg] of hazardMeshes.entries()) {
      if (!activeHzIds.has(id)) {
        group.remove(hg);
        hazardMeshes.delete(id);
      }
    }
    for (const hz of hazards) {
      let hg = hazardMeshes.get(hz.id);
      if (!hg || hg.userData.kind !== hz.kind) {
        if (hg) group.remove(hg);
        hg = new THREE.Group();
        hg.userData.kind = hz.kind;
        if (hz.kind === "oil") {
          const puddle = new THREE.Mesh(
            new THREE.CircleGeometry(hz.radius, 24).rotateX(-Math.PI / 2),
            new THREE.MeshPhysicalMaterial({ color: 0x0b0f17, roughness: 0.08, metalness: 0.85, clearcoat: 1.0, clearcoatRoughness: 0.04, transparent: true, opacity: 0.88 })
          );
          puddle.position.y = 0.045;
          hg.add(puddle);
        } else if (hz.kind === "fire") {
          const flame = new THREE.Mesh(
            new THREE.CircleGeometry(hz.radius, 24).rotateX(-Math.PI / 2),
            new THREE.MeshBasicMaterial({ color: 0xff6b1a, transparent: true, opacity: 0.56, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })
          );
          flame.position.y = 0.06;
          const rim = new THREE.Mesh(
            new THREE.TorusGeometry(hz.radius * 0.92, 0.12, 6, 28).rotateX(Math.PI / 2),
            new THREE.MeshBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, toneMapped: false })
          );
          rim.position.y = 0.18;
          hg.add(flame, rim);
        } else {
          // Bhanwar Vortex singularity orb + swirling violet ring!
          const orb = new THREE.Mesh(
            new THREE.SphereGeometry(0.68, 16, 12),
            new THREE.MeshBasicMaterial({ color: 0x581c87, transparent: true, opacity: 0.9 })
          );
          orb.position.y = 1.05;
          const swirl = new THREE.Mesh(
            new THREE.TorusGeometry(hz.radius * 0.78, 0.14, 8, 36).rotateX(Math.PI / 2),
            new THREE.MeshBasicMaterial({ color: 0xc084fc, transparent: true, opacity: 0.78, blending: THREE.AdditiveBlending, toneMapped: false })
          );
          swirl.position.y = 0.16;
          hg.add(orb, swirl);
        }
        group.add(hg);
        hazardMeshes.set(hz.id, hg);
      }
      hg.position.set(hz.x, 0, hz.z);
      if (hz.kind === "vortex") {
        hg.rotation.y = time * 4.8;
        hg.children[1].scale.setScalar(0.88 + Math.sin(time * 9.0) * 0.12);
      } else if (hz.kind === "fire") {
        (hg.children[0] as THREE.Mesh).scale.setScalar(0.95 + Math.sin(time * 14.0) * 0.06);
      }
    }
    if (typeof empRingRadius === "number" && empRingRadius > 0) {
      empWall.visible = true;
      empFloorRing.visible = true;
      empWall.scale.set(empRingRadius, 1, empRingRadius);
      empFloorRing.scale.setScalar(empRingRadius);
      empWallMat.opacity = 0.16 + Math.sin(time * 7.0) * 0.08;
      empFloorMat.opacity = 0.65 + Math.sin(time * 9.0) * 0.25;
    } else {
      empWall.visible = false;
      empFloorRing.visible = false;
    }
    // Scroll LED scoreboard banner + boost strip chevrons + gently drift dust/snow/ember motes!
    const fpPhase = time % FLIP_PANEL_CYCLE_SEC;
    const fpWarn = fpPhase >= FLIP_PANEL_CYCLE_SEC - FLIP_PANEL_WARN_SEC;
    const fpLift = fpPhase < 0.38 ? Math.sin((fpPhase / 0.38) * Math.PI) * 0.62 : 0;
    for (let i = 0; i < flipPanelLids.length; i++) {
      flipPanelLids[i].rotation.z = fpLift;
      (flipPanelRims[i].material as THREE.MeshBasicMaterial).opacity = fpWarn
        ? 0.62 + Math.sin(time * 22) * 0.32
        : 0.25;
      (flipPanelRims[i].material as THREE.MeshBasicMaterial).color.setHex(fpWarn ? 0xff4d29 : 0xffb830);
    }
    bannerTex.offset.x = (time * 0.045) % 1;
    boostTex.offset.x = -(time * 1.45) % 1;
    craneArm.rotation.y = Math.sin(time * 0.25) * 0.22;
    dustPoints.rotation.y = time * 0.03;
    dustPoints.position.y = Math.sin(time * 0.6) * 0.45;

    // Animated Audience System 2.0 (~20 Hz): ALL fans alive, cascading Mexican Wave, reactive hype & camera strobes!
    if (time - lastCrowdTime >= 0.05) {
      const cDt = lastCrowdTime < 0 ? 0.05 : Math.min(0.2, time - lastCrowdTime);
      lastCrowdTime = time;
      // Sudden Death keeps the stadium permanently buzzing!
      const sdFloor = typeof empRingRadius === "number" && empRingRadius > 0 ? 0.62 : 0;
      crowdHype = Math.max(sdFloor, crowdHype - cDt * 0.26);
      const speedMult = 1.0 + crowdHype * 1.4;
      const waveCenter = (time * 0.72) % (Math.PI * 2);

      for (let i = 0; i < crowdCount; i++) {
        const m = crowdMeta[i];
        // Smooth cascading Mexican Wave wrapping 360° around the stadium ring
        const normA = ((m.a % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
        let angDiff = Math.abs(normA - waveCenter);
        if (angDiff > Math.PI) angDiff = Math.PI * 2 - angDiff;
        const mexWave = Math.max(0, 1 - angDiff / 0.72);
        const bounce =
          Math.abs(Math.sin(time * (3.6 * speedMult) + m.phase)) * (0.09 + crowdHype * 0.26) +
          mexWave * mexWave * 0.42;
        const lean = Math.sin(time * (3.2 * speedMult) + m.phase) * (0.05 + crowdHype * 0.09);
        const px = Math.cos(m.a) * m.rad;
        const pz = Math.sin(m.a) * m.rad;

        dummy.position.set(px, m.baseY + 0.14 * m.scale + bounce, pz);
        dummy.rotation.set(0, -m.a, lean);
        dummy.scale.setScalar(m.scale);
        dummy.updateMatrix();
        crowd.setMatrixAt(i, dummy.matrix);

        dummy.position.set(px, m.baseY + 0.56 * m.scale + bounce, pz);
        dummy.rotation.set(0, -m.a, lean * 0.4);
        dummy.updateMatrix();
        crowdHeads.setMatrixAt(i, dummy.matrix);

        dummy.position.set(px, m.baseY + 0.59 * m.scale + bounce, pz);
        dummy.rotation.set(0.08, -m.a, lean * 0.4);
        dummy.scale.setScalar(i % 7 === 0 ? 0.001 : m.scale);
        dummy.updateMatrix();
        crowdHats.setMatrixAt(i, dummy.matrix);

        // Cheering arms pump higher on wave + hype
        const armLift = (Math.sin(time * (5.2 * speedMult) + m.phase) * 0.12 + mexWave * 0.18 + crowdHype * 0.12) * m.scale;
        const sideX = -Math.sin(m.a) * 0.28 * m.armSide * m.scale;
        const sideZ = Math.cos(m.a) * 0.28 * m.armSide * m.scale;
        dummy.position.set(px + sideX, m.baseY + 0.44 * m.scale + bounce + armLift, pz + sideZ);
        dummy.rotation.set(m.armSide * -(0.22 + mexWave * 0.25 + crowdHype * 0.18), -m.a, 0.28 + mexWave * 0.2 + crowdHype * 0.18);
        dummy.scale.setScalar(m.scale);
        dummy.updateMatrix();
        crowdArms.setMatrixAt(i, dummy.matrix);

        if (m.hasStick) {
          const wave = Math.sin(time * (6.8 * speedMult) + m.phase) * (0.48 + crowdHype * 0.42);
          dummy.position.set(px + sideX * 1.15, m.baseY + 0.72 * m.scale + bounce + armLift * 1.1, pz + sideZ * 1.15);
          dummy.rotation.set(wave * 0.35, -m.a, wave);
          dummy.scale.setScalar(1 + crowdHype * 0.2);
          dummy.updateMatrix();
          crowdSticks.setMatrixAt(m.stickIdx, dummy.matrix);
        }
      }

      // Giant waving stadium team flags
      for (let i = 0; i < flagCount; i++) {
        const f = flagMeta[i];
        const px = Math.cos(f.a) * f.rad;
        const pz = Math.sin(f.a) * f.rad;
        const flutter = Math.sin(time * (4.4 * speedMult) + f.phase) * (0.28 + crowdHype * 0.35);
        dummy.position.set(px, f.y + Math.sin(time * 3 + f.phase) * 0.08, pz);
        dummy.rotation.set(flutter * 0.4, -f.a + Math.PI * 0.5 + flutter, 0);
        dummy.scale.setScalar(1 + crowdHype * 0.14);
        dummy.updateMatrix();
        crowdFlags.setMatrixAt(i, dummy.matrix);
      }

      // Stadium camera flash strobes (pop furiously during KOs & Sudden Death!)
      const flashGate = 0.96 - crowdHype * 0.2;
      for (let i = 0; i < flashCount; i++) {
        const fl = flashMeta[i];
        const s = Math.sin(time * 13.7 + fl.seed) * Math.sin(time * 7.3 + fl.seed * 1.7);
        const on = s > flashGate;
        dummy.position.set(Math.cos(fl.a) * fl.rad, fl.y, Math.sin(fl.a) * fl.rad);
        dummy.rotation.set(0, -fl.a + Math.PI * 0.5, 0);
        dummy.scale.setScalar(on ? 0.85 + crowdHype * 0.75 : 0.001);
        dummy.updateMatrix();
        crowdFlashes.setMatrixAt(i, dummy.matrix);
      }

      crowd.instanceMatrix.needsUpdate = true;
      crowdHeads.instanceMatrix.needsUpdate = true;
      crowdHats.instanceMatrix.needsUpdate = true;
      crowdArms.instanceMatrix.needsUpdate = true;
      crowdSticks.instanceMatrix.needsUpdate = true;
      crowdFlags.instanceMatrix.needsUpdate = true;
      crowdFlashes.instanceMatrix.needsUpdate = true;
    }

    for (const pl of pillars) {
      let pg = pillarMeshes.get(pl.id);
      if (!pg) {
        pg = new THREE.Group();
        const core = new THREE.Mesh(
          new THREE.CylinderGeometry(pl.radius * 0.88, pl.radius, 1.25, 14),
          new THREE.MeshStandardMaterial({ color: 0x242c3c, roughness: 0.4, metalness: 0.6 })
        );
        core.position.y = 0.62;
        const ring = new THREE.Mesh(
          new THREE.TorusGeometry(pl.radius * 0.92, 0.14, 8, 18).rotateX(Math.PI / 2),
          new THREE.MeshBasicMaterial({ color: 0xffb830 })
        );
        ring.position.y = 0.56;
        pg.add(core, ring);
        loadGlbPart("arena/arena_pillar", { __accent: arenaTheme.hazardColor }, (glbPillar) => {
          core.visible = false;
          ring.visible = false;
          glbPillar.scale.set(pl.radius / 1.0, 1.08, pl.radius / 1.0);
          pg!.add(glbPillar);
        });
        group.add(pg);
        pillarMeshes.set(pl.id, pg);
      }
      pg.position.set(pl.x, 0, pl.z);
    }

    for (const cr of crates) {
      let cg = crateMeshes.get(cr.id);
      if (!cg) {
        cg = new THREE.Group();
        const iconTex = getCrateTexture(cr.reward);
        const em = cr.reward === "mystery" ? 0x7c3aed : cr.reward === "charge" ? 0x92400e : 0x166534;
        const box = new THREE.Mesh(
          crateGeo,
          new THREE.MeshStandardMaterial({
            map: iconTex,
            metalness: 0.42,
            roughness: 0.3,
            emissive: em,
            emissiveMap: iconTex,
            emissiveIntensity: cr.reward === "mystery" ? 0.95 : 0.65,
          })
        );
        box.castShadow = true;
        cg.add(box);
        const accentHex = cr.reward === "mystery" ? "#9d5cff" : cr.reward === "charge" ? "#f59e0b" : "#22c55e";
        loadGlbPart("arena/arena_hatch_crate", { __accent: accentHex }, (glbCrate) => {
          glbCrate.scale.setScalar(1.08);
          glbCrate.position.y = -0.46;
          cg!.add(glbCrate);
          box.scale.setScalar(0.84);
        });
        group.add(cg);
        crateMeshes.set(cr.id, cg);
      }
      cg.visible = cr.alive;
      cg.position.set(cr.x, 0.56 + Math.sin(time * (cr.reward === "mystery" ? 4.8 : 3.2) + cr.x) * 0.14, cr.z);
      cg.rotation.y = time * (cr.reward === "mystery" ? 1.6 : 0.9);
    }

    // Stadium directional boost strips — recessed animated scrolling-chevron tracks!
    for (const st of boostStrips) {
      let sg = stripMeshes.get(st.id);
      if (!sg) {
        sg = new THREE.Group();
        const pad = new THREE.Mesh(
          new THREE.PlaneGeometry(3.5, 1.78),
          new THREE.MeshBasicMaterial({
            map: boostTex,
            transparent: true,
            opacity: 0.94,
            polygonOffset: true,
            polygonOffsetFactor: -2,
          })
        );
        pad.rotation.x = -Math.PI / 2;
        pad.position.y = 0.035;
        const railMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, metalness: 0.72, roughness: 0.28 });
        const railL = new THREE.Mesh(new THREE.BoxGeometry(3.62, 0.07, 0.12), railMat);
        railL.position.set(0, 0.035, -0.94);
        const railR = railL.clone();
        railR.position.z = 0.94;
        const endCap = new THREE.Mesh(
          new THREE.BoxGeometry(0.14, 0.08, 2.0),
          new THREE.MeshBasicMaterial({ color: 0x00e5ff })
        );
        endCap.position.set(1.78, 0.04, 0);
        sg.add(pad, railL, railR, endCap);
        sg.position.set(st.x, 0.01, st.z);
        sg.rotation.y = -st.angle;
        group.add(sg);
        stripMeshes.set(st.id, sg);
      }
    }

    // Armed floor mines
    const activeMines = new Set(mines.map((m) => m.id));
    for (const [id, mg] of mineMeshes.entries()) {
      if (!activeMines.has(id)) {
        group.remove(mg);
        mineMeshes.delete(id);
      }
    }
    for (const m of mines) {
      let mg = mineMeshes.get(m.id);
      if (!mg) {
        mg = new THREE.Group();
        const body = new THREE.Mesh(
          new THREE.CylinderGeometry(0.55, 0.68, 0.22, 12),
          new THREE.MeshStandardMaterial({ color: 0x1b2230, metalness: 0.65, roughness: 0.35 })
        );
        const light = new THREE.Mesh(
          new THREE.SphereGeometry(0.2, 10, 10),
          new THREE.MeshBasicMaterial({ color: 0xff3b30 })
        );
        light.position.y = 0.2;
        const ring = new THREE.Mesh(
          new THREE.RingGeometry(m.radius - 0.1, m.radius, 24),
          new THREE.MeshBasicMaterial({ color: 0xff3b30, side: THREE.DoubleSide, transparent: true, opacity: 0.45 })
        );
        ring.rotation.x = -Math.PI / 2;
        ring.position.y = 0.06;
        mg.add(body, light, ring);
        loadGlbPart("arena/arena_mine", undefined, (glbMine) => {
          body.visible = false;
          glbMine.scale.setScalar(1.0);
          mg!.add(glbMine);
        });
        group.add(mg);
        mineMeshes.set(m.id, mg);
      }
      mg.position.set(m.x, 0.1, m.z);
      const blink = Math.sin(time * (m.armTimer <= 0 ? 16 : 6)) > 0;
      (mg.children[1] as THREE.Mesh).visible = blink;
    }

    if (crane.active) {
      craneTelegraph.visible = true;
      craneInner.visible = true;
      craneLoad.visible = true;
      craneTelegraph.position.set(crane.x, 0.09, crane.z);
      craneInner.position.set(crane.x, 0.07, crane.z);
      const progress = Math.max(0, Math.min(1, 1 - crane.timer / crane.maxTimer));
      craneInner.scale.setScalar(Math.max(0.08, progress));
      craneTelegraph.scale.setScalar(0.95 + Math.sin(time * 24) * 0.06);
      const dropY = progress < 0.6 ? 12.5 : 12.5 * (1 - Math.pow((progress - 0.6) / 0.4, 2));
      craneLoad.position.set(crane.x, Math.max(0.75, dropY), crane.z);
    } else {
      craneTelegraph.visible = false;
      craneInner.visible = false;
      craneLoad.visible = false;
    }

    const activeIds = new Set(pads.map((p) => p.id));
    for (const [id, mesh] of padMeshes.entries()) {
      if (!activeIds.has(id)) {
        group.remove(mesh);
        padMeshes.delete(id);
      }
    }

    for (const p of pads) {
      let g = padMeshes.get(p.id);
      if (!g) {
        g = new THREE.Group();
        const col = p.type === "overcharge" ? 0xffb830 : p.type === "repair" ? 0x2ecc71 : 0xc77dff;
        const hex = new THREE.Mesh(
          new THREE.CylinderGeometry(p.radius * 0.85, p.radius * 0.9, 0.14, 6),
          new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.48 })
        );
        const rim = new THREE.Mesh(
          new THREE.RingGeometry(p.radius * 0.78, p.radius * 0.98, 6),
          new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide })
        );
        rim.rotation.x = -Math.PI / 2;
        rim.position.y = 0.09;
        g.add(hex, rim);
        const padAccent = p.type === "overcharge" ? "#ffb830" : p.type === "repair" ? "#2ecc71" : "#c77dff";
        loadGlbPart("arena/arena_pad", { __accent: padAccent }, (glbPad) => {
          hex.visible = false;
          glbPad.scale.setScalar(p.radius / 1.45);
          glbPad.position.y = -0.02;
          g!.add(glbPad);
        });
        group.add(g);
        padMeshes.set(p.id, g);
      }
      g.position.set(p.x, 0.04, p.z);
      g.rotation.y = time * 1.1;
      g.visible = p.cooldown <= 0;
    }
  };

  // Persistent Terrain-Colored Drift Skid Marks (InstancedMesh Ring Buffer — 1 draw call!)
  const MAX_SKIDS = 200;
  const skidColor =
    arenaId === "ladakh_glacier"
      ? 0xe0f7ff
      : arenaId === "thar_scraplands"
      ? 0x5c3419
      : arenaId === "sundarbans_mud"
      ? 0x261d12
      : 0x0b0e14;
  const skidMesh = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(0.95, 0.26).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: skidColor, transparent: true, opacity: 0.36, depthWrite: false }),
    MAX_SKIDS
  );
  skidMesh.count = MAX_SKIDS;
  const skidDummy = new THREE.Object3D();
  for (let i = 0; i < MAX_SKIDS; i++) {
    skidDummy.position.set(0, -10, 0);
    skidDummy.updateMatrix();
    skidMesh.setMatrixAt(i, skidDummy.matrix);
  }
  skidMesh.instanceMatrix.needsUpdate = true;
  group.add(skidMesh);
  let skidHead = 0;
  const addSkidMark = (x: number, z: number, angle: number) => {
    for (const side of [-0.62, 0.62]) {
      const rx = -Math.sin(angle) * side;
      const rz = Math.cos(angle) * side;
      skidDummy.position.set(x + rx, 0.032, z + rz);
      skidDummy.rotation.set(0, -angle, 0);
      skidDummy.updateMatrix();
      skidMesh.setMatrixAt(skidHead, skidDummy.matrix);
      skidHead = (skidHead + 1) % MAX_SKIDS;
    }
    skidMesh.instanceMatrix.needsUpdate = true;
  };

  return { group, craneTelegraph, craneInner, craneArm, padMeshes, sync, triggerCrowdHype, addSkidMark };
}

export function buildMumbaiDockyard(): ArenaRig {
  return buildArena("mumbai_dockyard");
}
