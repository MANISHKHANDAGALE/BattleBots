import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { OBJLoader } from "three/examples/jsm/loaders/OBJLoader.js";

const OBJ_LOADER = new OBJLoader();
let GIZMO_OBJ_PROMISE: Promise<THREE.Group | null> | null = null;
function loadGizmoObj(): Promise<THREE.Group | null> {
  if (!GIZMO_OBJ_PROMISE) {
    GIZMO_OBJ_PROMISE = new Promise((resolve) => {
      OBJ_LOADER.load(
        "./assets/models/gizmo_combat_robot.obj",
        (obj) => resolve(obj),
        undefined,
        () => resolve(null)
      );
    });
  }
  return GIZMO_OBJ_PROMISE;
}
import {
  GARAGE_LIVERIES,
  getPresetWeapon,
  type BotLoadout,
  type BotState,
  type CustomWeaponSpec,
} from "@jugaad-wars/shared";
import { loadGlbPart } from "./glbLoader.js";

const INK_COLOR = 0x11161f;

function makeToonGradient(): THREE.DataTexture {
  const data = new Uint8Array([
    70, 74, 88, 255,
    138, 142, 154, 255,
    208, 210, 218, 255,
    255, 255, 255, 255,
  ]);
  const tex = new THREE.DataTexture(data, 4, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.needsUpdate = true;
  return tex;
}

const SHARED_GRADIENT = makeToonGradient();

function makeArmorTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#e6e8ec";
  ctx.fillRect(0, 0, 128, 128);
  // Subtle brushed-steel streaks
  ctx.strokeStyle = "rgba(0,0,0,0.06)";
  ctx.lineWidth = 1;
  for (let y = 0; y < 128; y += 3) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(128, y + (y % 6 === 0 ? 1 : -1));
    ctx.stroke();
  }
  // Welded panel border & rivets
  ctx.strokeStyle = "rgba(0,0,0,0.16)";
  ctx.lineWidth = 3;
  ctx.strokeRect(4, 4, 120, 120);
  ctx.fillStyle = "rgba(0,0,0,0.28)";
  for (const [rx, ry] of [
    [12, 12],
    [116, 12],
    [12, 116],
    [116, 116],
    [64, 12],
    [64, 116],
  ]) {
    ctx.beginPath();
    ctx.arc(rx, ry, 2.8, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

const SHARED_ARMOR_TEX = makeArmorTexture();

function makeArmorBumpMap(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#808080";
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = "#303030";
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, 120, 120);
  // Raised bright rivets catch studio directional light
  ctx.fillStyle = "#ffffff";
  for (const [rx, ry] of [
    [12, 12],
    [116, 12],
    [12, 116],
    [116, 116],
    [64, 12],
    [64, 116],
  ]) {
    ctx.beginPath();
    ctx.arc(rx, ry, 3.2, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

const SHARED_ARMOR_BUMP = makeArmorBumpMap();

// Custom painted PBR albedo maps per Indian chassis archetype (tiger stripes, mandala brass, peacock, industrial!)
function makeBodyPaintTexture(bodyId: string): THREE.CanvasTexture | null {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext("2d")!;

  if (bodyId === "baagh") {
    ctx.fillStyle = "#f2851d";
    ctx.fillRect(0, 0, 256, 256);
    // Bold brushed tiger stripes
    ctx.fillStyle = "#181d26";
    for (let i = -2; i < 10; i++) {
      ctx.beginPath();
      const x = i * 32;
      ctx.moveTo(x, 0);
      ctx.lineTo(x + 16, 0);
      ctx.lineTo(x + 42, 128);
      ctx.lineTo(x + 8, 256);
      ctx.lineTo(x - 6, 256);
      ctx.lineTo(x + 22, 128);
      ctx.closePath();
      ctx.fill();
    }
  } else if (bodyId === "gajraj") {
    // Heavy antique bronze tank armor plating + diagonal cross-bracing + riveted steel seams (NO flower print!)
    ctx.fillStyle = "#a8793e";
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = "#2b241d";
    ctx.fillRect(0, 108, 256, 40);
    ctx.strokeStyle = "rgba(255, 200, 110, 0.35)";
    ctx.lineWidth = 4;
    ctx.strokeRect(10, 10, 236, 90);
    ctx.strokeRect(10, 156, 236, 90);
    ctx.fillStyle = "#f4b961";
    ctx.font = "900 28px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("GAJRAJ", 128, 128);
  } else if (bodyId === "mayura") {
    // Layered metallic chevron armor scales
    const g = ctx.createLinearGradient(0, 0, 256, 256);
    g.addColorStop(0, "#0b7a75");
    g.addColorStop(1, "#1e3a8a");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = "#f6c453";
    ctx.lineWidth = 5;
    for (let y = 24; y < 256; y += 36) {
      ctx.beginPath();
      ctx.moveTo(0, y + 18);
      ctx.lineTo(128, y - 6);
      ctx.lineTo(256, y + 18);
      ctx.stroke();
    }
  } else if (bodyId === "toofan") {
    ctx.fillStyle = "#1c2a3f";
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = "#38d9f5";
    ctx.fillRect(92, 0, 28, 256);
    ctx.fillRect(136, 0, 28, 256);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(124, 0, 8, 256);
  } else if (bodyId === "bijli") {
    ctx.fillStyle = "#0e1b2d";
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = "#38d9f5";
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(148, 20);
    ctx.lineTo(88, 124);
    ctx.lineTo(138, 124);
    ctx.lineTo(106, 236);
    ctx.stroke();
  } else if (bodyId === "kabadi") {
    ctx.fillStyle = "#5c5346";
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = "#3f382f";
    ctx.fillRect(12, 12, 112, 112);
    ctx.fillStyle = "#7a6f5d";
    ctx.fillRect(132, 132, 112, 112);
    ctx.fillStyle = "#f59e0b";
    for (let x = -40; x < 280; x += 40) {
      ctx.beginPath();
      ctx.moveTo(x, 120);
      ctx.lineTo(x + 20, 120);
      ctx.lineTo(x + 36, 144);
      ctx.lineTo(x + 16, 144);
      ctx.closePath();
      ctx.fill();
    }
  } else if (bodyId === "garuda") {
    ctx.fillStyle = "#1b2030";
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = "#ffb24d";
    ctx.lineWidth = 10;
    for (let y = 40; y < 220; y += 44) {
      ctx.beginPath();
      ctx.moveTo(20, y + 26);
      ctx.lineTo(128, y - 10);
      ctx.lineTo(236, y + 26);
      ctx.stroke();
    }
  } else if (bodyId === "rakshasa") {
    ctx.fillStyle = "#2b1014";
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = "#ff2a2a";
    ctx.lineWidth = 12;
    for (const dx of [-42, 0, 42]) {
      ctx.beginPath();
      ctx.moveTo(100 + dx, 24);
      ctx.lineTo(156 + dx, 232);
      ctx.stroke();
    }
  } else if (bodyId === "trishul") {
    ctx.fillStyle = "#263242";
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = "#ffb24d";
    ctx.fillRect(58, 28, 22, 200);
    ctx.fillRect(117, 16, 22, 224);
    ctx.fillRect(176, 28, 22, 200);
  } else {
    ctx.fillStyle = "#d9d9de";
    ctx.fillRect(0, 0, 256, 256);
    // Industrial hazard band
    ctx.fillStyle = "rgba(255, 140, 26, 0.42)";
    ctx.fillRect(0, 180, 256, 36);
  }

  // Shared welded steel panel border + edge rivets
  ctx.strokeStyle = "rgba(0,0,0,0.28)";
  ctx.lineWidth = 6;
  ctx.strokeRect(6, 6, 244, 244);
  ctx.fillStyle = "rgba(255,255,255,0.22)";
  for (const [rx, ry] of [
    [18, 18], [238, 18], [18, 238], [238, 238], [128, 18], [128, 238],
  ]) {
    ctx.beginPath();
    ctx.arc(rx, ry, 4.5, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

const BODY_TEX_CACHE = new Map<string, THREE.CanvasTexture | null>();
function getBodyPaintTexture(bodyId: string): THREE.CanvasTexture | null {
  if (!BODY_TEX_CACHE.has(bodyId)) BODY_TEX_CACHE.set(bodyId, makeBodyPaintTexture(bodyId));
  return BODY_TEX_CACHE.get(bodyId) ?? null;
}

// Matching textured paint + caution chevrons + riveted steel prints for FRONT, UPPER, SIDE & BACK parts!
const TRIM_TEX_CACHE = new Map<string, THREE.CanvasTexture>();
function getTrimPaintTexture(hexColor: string): THREE.CanvasTexture {
  if (!TRIM_TEX_CACHE.has(hexColor)) {
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = hexColor;
    ctx.fillRect(0, 0, 256, 256);
    // Brushed metallic grain
    ctx.fillStyle = "rgba(0,0,0,0.08)";
    for (let y = 0; y < 256; y += 4) ctx.fillRect(0, y, 256, 1);
    // Bold diagonal industrial caution band along lower edge
    ctx.fillStyle = "rgba(12, 16, 24, 0.55)";
    for (let x = -64; x < 320; x += 44) {
      ctx.beginPath();
      ctx.moveTo(x, 196);
      ctx.lineTo(x + 22, 196);
      ctx.lineTo(x + 42, 256);
      ctx.lineTo(x + 20, 256);
      ctx.closePath();
      ctx.fill();
    }
    // Welded border & rivets
    ctx.strokeStyle = "rgba(0,0,0,0.32)";
    ctx.lineWidth = 8;
    ctx.strokeRect(6, 6, 244, 244);
    ctx.fillStyle = "rgba(255,255,255,0.32)";
    for (const [rx, ry] of [[18, 18], [238, 18], [18, 180], [238, 180], [128, 18]]) {
      ctx.beginPath();
      ctx.arc(rx, ry, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    TRIM_TEX_CACHE.set(hexColor, tex);
  }
  return TRIM_TEX_CACHE.get(hexColor)!;
}

let SHARED_CARBON_TEX: THREE.CanvasTexture | null = null;
function getCarbonWeaveTexture(): THREE.CanvasTexture {
  if (!SHARED_CARBON_TEX) {
    const c = document.createElement("canvas");
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#222936";
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = "#2f394a";
    for (let y = 0; y < 128; y += 16) {
      for (let x = 0; x < 128; x += 16) {
        ctx.fillRect(x, y, 8, 8);
        ctx.fillRect(x + 8, y + 8, 8, 8);
      }
    }
    ctx.strokeStyle = "rgba(0,0,0,0.35)";
    ctx.lineWidth = 3;
    ctx.strokeRect(2, 2, 124, 124);
    SHARED_CARBON_TEX = new THREE.CanvasTexture(c);
    SHARED_CARBON_TEX.colorSpace = THREE.SRGBColorSpace;
    SHARED_CARBON_TEX.wrapS = THREE.RepeatWrapping;
    SHARED_CARBON_TEX.wrapT = THREE.RepeatWrapping;
    SHARED_CARBON_TEX.repeat.set(2, 2);
  }
  return SHARED_CARBON_TEX;
}

function addOutline(_mesh: THREE.Mesh, _thickness = 1.07): void {
  // Intentionally disabled: PBR brushed-steel bots read far cleaner & more metallic
  // without flat cartoon BackSide ink shells fighting specular highlights.
}

// === PARAMETRIC MODELLING + LOFTED GEOMETRY + VERTEX ATTRIBUTES ===
interface LoftSection {
  x: number;
  halfW: number;
  yBot: number;
  yTop: number;
  chamfer: number;
}

const PARAMETRIC_LOFTS: Partial<Record<string, LoftSection[]>> = {
  toofan: [
    { x: -1.02, halfW: 0.62, yBot: 0.24, yTop: 0.88, chamfer: 0.22 },
    { x: -0.42, halfW: 0.74, yBot: 0.22, yTop: 0.82, chamfer: 0.28 },
    { x: 0.22, halfW: 0.68, yBot: 0.2, yTop: 0.64, chamfer: 0.26 },
    { x: 0.82, halfW: 0.52, yBot: 0.18, yTop: 0.42, chamfer: 0.18 },
    { x: 1.14, halfW: 0.34, yBot: 0.16, yTop: 0.28, chamfer: 0.1 },
  ],
  bijli: [
    { x: -0.88, halfW: 0.72, yBot: 0.24, yTop: 0.84, chamfer: 0.34 },
    { x: -0.3, halfW: 0.86, yBot: 0.24, yTop: 0.92, chamfer: 0.38 },
    { x: 0.3, halfW: 0.86, yBot: 0.24, yTop: 0.88, chamfer: 0.38 },
    { x: 0.88, halfW: 0.62, yBot: 0.24, yTop: 0.56, chamfer: 0.24 },
  ],
  kabadi: [
    { x: -0.92, halfW: 0.8, yBot: 0.24, yTop: 0.9, chamfer: 0.16 },
    { x: -0.25, halfW: 0.78, yBot: 0.24, yTop: 0.84, chamfer: 0.14 },
    { x: 0.38, halfW: 0.84, yBot: 0.22, yTop: 0.78, chamfer: 0.16 },
    { x: 0.92, halfW: 0.72, yBot: 0.22, yTop: 0.52, chamfer: 0.14 },
  ],
  garuda: [
    { x: -0.94, halfW: 0.64, yBot: 0.26, yTop: 0.82, chamfer: 0.26 },
    { x: -0.3, halfW: 0.96, yBot: 0.24, yTop: 0.88, chamfer: 0.32 },
    { x: 0.35, halfW: 0.78, yBot: 0.22, yTop: 0.68, chamfer: 0.28 },
    { x: 1.06, halfW: 0.36, yBot: 0.2, yTop: 0.36, chamfer: 0.12 },
  ],
  rakshasa: [
    { x: -0.96, halfW: 0.86, yBot: 0.24, yTop: 0.96, chamfer: 0.28 },
    { x: -0.28, halfW: 0.98, yBot: 0.24, yTop: 1.04, chamfer: 0.32 },
    { x: 0.42, halfW: 0.92, yBot: 0.22, yTop: 0.94, chamfer: 0.28 },
    { x: 0.98, halfW: 0.76, yBot: 0.22, yTop: 0.68, chamfer: 0.22 },
  ],
  trishul: [
    { x: -0.92, halfW: 0.76, yBot: 0.24, yTop: 0.86, chamfer: 0.24 },
    { x: -0.2, halfW: 0.82, yBot: 0.24, yTop: 0.9, chamfer: 0.26 },
    { x: 0.48, halfW: 0.74, yBot: 0.22, yTop: 0.74, chamfer: 0.24 },
    { x: 0.96, halfW: 0.66, yBot: 0.2, yTop: 0.46, chamfer: 0.18 },
  ],
};

function createLoftedHull(sections: LoftSection[]): THREE.BufferGeometry {
  const ringVerts = 8;
  const positions: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const tmpColor = new THREE.Color();

  for (let s = 0; s < sections.length; s++) {
    const sec = sections[s];
    const u = s / Math.max(1, sections.length - 1);
    const ch = Math.min(sec.chamfer, sec.halfW * 0.45, (sec.yTop - sec.yBot) * 0.45);
    const pts: Array<[number, number]> = [
      [sec.yBot, -sec.halfW + ch],
      [sec.yBot, sec.halfW - ch],
      [sec.yBot + ch, sec.halfW],
      [sec.yTop - ch, sec.halfW],
      [sec.yTop, sec.halfW - ch],
      [sec.yTop, -sec.halfW + ch],
      [sec.yTop - ch, -sec.halfW],
      [sec.yBot + ch, -sec.halfW],
    ];
    for (let r = 0; r < ringVerts; r++) {
      const [y, z] = pts[r];
      positions.push(sec.x, y, z);
      uvs.push(u, r / ringVerts);
      // Vertex Attributes: procedural AO darkening underneath + crisp ridge highlights on top!
      const hNorm = Math.max(0, Math.min(1, (y - 0.18) / 0.85));
      const shade = 0.58 + hNorm * 0.48;
      tmpColor.setRGB(shade, shade, shade * (0.97 + hNorm * 0.04));
      colors.push(tmpColor.r, tmpColor.g, tmpColor.b);
    }
  }

  for (let s = 0; s < sections.length - 1; s++) {
    const baseA = s * ringVerts;
    const baseB = (s + 1) * ringVerts;
    for (let r = 0; r < ringVerts; r++) {
      const next = (r + 1) % ringVerts;
      indices.push(baseA + r, baseB + r, baseB + next);
      indices.push(baseA + r, baseB + next, baseA + next);
    }
  }

  // Cap rear & front loops cleanly
  const rearCenterIdx = positions.length / 3;
  const s0 = sections[0];
  positions.push(s0.x, (s0.yBot + s0.yTop) * 0.5, 0);
  uvs.push(0.5, 0.5);
  colors.push(0.75, 0.75, 0.78);
  for (let r = 0; r < ringVerts; r++) {
    indices.push(rearCenterIdx, (r + 1) % ringVerts, r);
  }

  const frontCenterIdx = positions.length / 3;
  const sl = sections[sections.length - 1];
  const lastBase = (sections.length - 1) * ringVerts;
  positions.push(sl.x, (sl.yBot + sl.yTop) * 0.5, 0);
  uvs.push(0.5, 0.5);
  colors.push(0.88, 0.88, 0.9);
  for (let r = 0; r < ringVerts; r++) {
    indices.push(frontCenterIdx, lastBase + r, lastBase + ((r + 1) % ringVerts));
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

const DECAL_CACHE = new Map<string, THREE.CanvasTexture>();
function getDecalTexture(label: string): THREE.CanvasTexture {
  const key = label.toUpperCase();
  if (!DECAL_CACHE.has(key)) {
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 96;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "rgba(8, 12, 20, 0.86)";
    ctx.fillRect(0, 0, 256, 96);
    ctx.strokeStyle = "#ffb24d";
    ctx.lineWidth = 6;
    ctx.strokeRect(4, 4, 248, 88);
    ctx.fillStyle = "#f4f1ea";
    ctx.font = "900 38px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(key.slice(0, 8), 128, 50);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    DECAL_CACHE.set(key, tex);
  }
  return DECAL_CACHE.get(key)!;
}

// Procedural automotive metallic flake normal map for Clearcoat Flake Shader!
let SHARED_FLAKE_NORMAL: THREE.DataTexture | null = null;
function getFlakeNormalMap(): THREE.DataTexture {
  if (!SHARED_FLAKE_NORMAL) {
    const size = 128;
    const data = new Uint8Array(size * size * 4);
    for (let i = 0; i < size * size; i++) {
      // Subtle random micro-facet tilts create sparkling candy-flake reflections under floodlights
      const isFlake = Math.random() > 0.55;
      const nx = isFlake ? (Math.random() - 0.5) * 0.55 : 0;
      const ny = isFlake ? (Math.random() - 0.5) * 0.55 : 0;
      const nz = 1.0;
      const inv = 1 / Math.hypot(nx, ny, nz);
      const idx = i * 4;
      data[idx] = Math.round((nx * inv * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round((ny * inv * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round((nz * inv * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
    SHARED_FLAKE_NORMAL = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    SHARED_FLAKE_NORMAL.wrapS = THREE.RepeatWrapping;
    SHARED_FLAKE_NORMAL.wrapT = THREE.RepeatWrapping;
    SHARED_FLAKE_NORMAL.repeat.set(3, 3);
    SHARED_FLAKE_NORMAL.needsUpdate = true;
  }
  return SHARED_FLAKE_NORMAL;
}

function pbrMetalMat(
  color: string | number,
  emissive = 0x000000,
  emissiveIntensity = 0,
  useArmorMap = false,
  metalness = 0.72,
  roughness = 0.28,
  envMapIntensity = 1.15
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    map: useArmorMap ? SHARED_ARMOR_TEX : null,
    bumpMap: useArmorMap ? SHARED_ARMOR_BUMP : null,
    bumpScale: useArmorMap ? 0.065 : 0,
    metalness,
    roughness,
    envMapIntensity,
    emissive,
    emissiveIntensity,
  });
}

function buildExtrudedByowMesh(spec: CustomWeaponSpec): THREE.Group {
  const g = new THREE.Group();
  const pts = spec.points.length >= 3 ? spec.points : getPresetWeapon("trishul").points;

  const shape = new THREE.Shape();
  shape.moveTo(pts[0].x * 1.45, pts[0].y * 1.45);
  for (let i = 1; i < pts.length; i++) {
    shape.lineTo(pts[i].x * 1.45, pts[i].y * 1.45);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.14,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.035,
    bevelSegments: 2,
    curveSegments: 6,
  });
  geo.rotateX(Math.PI / 2);
  geo.translate(0.18, 0.24, 0);

  const bladeMat = pbrMetalMat(spec.color, 0x221100, 0.22, true, 0.72, 0.26);
  const mesh = new THREE.Mesh(geo, bladeMat);
  mesh.castShadow = true;
  addOutline(mesh, 1.045);
  g.add(mesh);

  // Motorized glowing hub ring
  const hub = new THREE.Mesh(
    new THREE.CylinderGeometry(0.26, 0.3, 0.28, 12),
    pbrMetalMat("#232936", 0x000000, 0, false, 0.7, 0.38)
  );
  hub.position.set(0.0, 0.16, 0);
  addOutline(hub, 1.08);
  g.add(hub);

  const glowCap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.14, 0.14, 0.32, 12),
    new THREE.MeshBasicMaterial({ color: spec.color })
  );
  glowCap.position.set(0.0, 0.16, 0);
  g.add(glowCap);

  return g;
}

export interface BotRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  frontGroup: THREE.Group;
  upperGroup: THREE.Group;
  sideGroup?: THREE.Group;
  backGroup?: THREE.Group;
  wheels: THREE.Mesh[];
  spinnerMesh: THREE.Object3D | null;
  eyeMat: THREE.MeshBasicMaterial;
  coreMat: THREE.MeshBasicMaterial;
  primaryMat: THREE.MeshStandardMaterial;
  beaconMat: THREE.MeshBasicMaterial;
  crateMesh: THREE.Mesh;
  chargeRing: THREE.Mesh;
  shieldAura: THREE.Mesh;
  spikeRing: THREE.Group;
  shadow: THREE.Mesh;
  thrusterFlames: THREE.Mesh[];
  sideSpinners: THREE.Object3D[];
  hasGlb: boolean;
}

/**
 * Upgraded procedural Blender-free 3-slot modular bot builder (`BODY` + `FRONT` + `UPPER`)
 * with rich industrial detailing AND real 3D-extruded BYOW (Bring Your Own Weapon) support!
 */
let SHARED_CONTACT_SHADOW_TEX: THREE.CanvasTexture | null = null;
let SHARED_CONTACT_SHADOW_GEO: THREE.PlaneGeometry | null = null;
let SHARED_PLUME_TEX: THREE.CanvasTexture | null = null;
let SHARED_PLUME_GEO: THREE.PlaneGeometry | null = null;

function getContactShadowResources(): { geo: THREE.PlaneGeometry; tex: THREE.CanvasTexture } {
  if (!SHARED_CONTACT_SHADOW_TEX) {
    const c = document.createElement("canvas");
    c.width = 64; c.height = 64;
    const sctx = c.getContext("2d")!;
    const sg = sctx.createRadialGradient(32, 32, 4, 32, 32, 30);
    sg.addColorStop(0, "rgba(0,0,0,0.48)");
    sg.addColorStop(0.55, "rgba(0,0,0,0.22)");
    sg.addColorStop(1, "rgba(0,0,0,0)");
    sctx.fillStyle = sg;
    sctx.fillRect(0, 0, 64, 64);
    SHARED_CONTACT_SHADOW_TEX = new THREE.CanvasTexture(c);
  }
  if (!SHARED_CONTACT_SHADOW_GEO) {
    SHARED_CONTACT_SHADOW_GEO = new THREE.PlaneGeometry(2.55, 2.55);
    SHARED_CONTACT_SHADOW_GEO.userData.shared = true;
  }
  return { geo: SHARED_CONTACT_SHADOW_GEO, tex: SHARED_CONTACT_SHADOW_TEX };
}

function getPlumeResources(): { geo: THREE.PlaneGeometry; tex: THREE.CanvasTexture } {
  if (!SHARED_PLUME_TEX) {
    const pCanvas = document.createElement("canvas");
    pCanvas.width = 128; pCanvas.height = 64;
    const pctx = pCanvas.getContext("2d")!;
    const pg = pctx.createLinearGradient(0, 32, 128, 32);
    pg.addColorStop(0, "rgba(255,255,255,1.0)");
    pg.addColorStop(0.28, "rgba(56,217,245,0.85)");
    pg.addColorStop(0.72, "rgba(0,180,255,0.35)");
    pg.addColorStop(1, "rgba(0,180,255,0.0)");
    pctx.fillStyle = pg;
    pctx.fillRect(0, 0, 128, 64);
    const pMask = pctx.createRadialGradient(22, 32, 4, 52, 32, 62);
    pMask.addColorStop(0, "rgba(255,255,255,1)");
    pMask.addColorStop(1, "rgba(255,255,255,0)");
    pctx.globalCompositeOperation = "destination-in";
    pctx.fillStyle = pMask;
    pctx.fillRect(0, 0, 128, 64);
    SHARED_PLUME_TEX = new THREE.CanvasTexture(pCanvas);
  }
  if (!SHARED_PLUME_GEO) {
    SHARED_PLUME_GEO = new THREE.PlaneGeometry(1.15, 0.44);
    SHARED_PLUME_GEO.translate(-0.575, 0, 0);
    SHARED_PLUME_GEO.userData.shared = true;
  }
  return { geo: SHARED_PLUME_GEO, tex: SHARED_PLUME_TEX };
}

export function buildBotRig(loadout: BotLoadout): BotRig {
  const livery = GARAGE_LIVERIES[loadout.garage];
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  const sideGroup = new THREE.Group();
  const backGroup = new THREE.Group();
  bodyGroup.add(sideGroup, backGroup);
  root.add(bodyGroup);

  // Singleton radial contact-shadow disc (zero duplicate GPU textures per bot!)
  const cs = getContactShadowResources();
  const contactDisc = new THREE.Mesh(
    cs.geo,
    new THREE.MeshBasicMaterial({
      map: cs.tex,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    })
  );
  contactDisc.rotation.x = -Math.PI / 2;
  contactDisc.position.y = 0.025;
  root.add(contactDisc);

  // Upgrade body armor to real Clearcoat Metallic Flake Shader (MeshPhysicalMaterial)!
  const primaryMat = new THREE.MeshPhysicalMaterial({
    color: livery.primary,
    map: SHARED_ARMOR_TEX,
    bumpMap: SHARED_ARMOR_BUMP,
    bumpScale: 0.065,
    metalness: 0.68,
    roughness: 0.26,
    clearcoat: 1.0,
    clearcoatRoughness: 0.14,
    clearcoatNormalMap: getFlakeNormalMap(),
    clearcoatNormalScale: new THREE.Vector2(0.35, 0.35),
    envMapIntensity: 1.25,
  });
  const paintTex = getBodyPaintTexture(loadout.body);
  if (paintTex) {
    primaryMat.map = paintTex;
    primaryMat.color.setHex(loadout.body === "baagh" || loadout.body === "gajraj" || loadout.body === "mayura" ? 0xffffff : new THREE.Color(livery.primary).getHex());
  }
  const secondaryMat = pbrMetalMat(livery.secondary, 0x000000, 0, true, 0.68, 0.4, 0.9);
  secondaryMat.map = getCarbonWeaveTexture();
  secondaryMat.color.setHex(0xffffff);
  const trimMat = pbrMetalMat(0xffffff, 0x000000, 0, true, 0.72, 0.28, 1.2);
  trimMat.map = getTrimPaintTexture(livery.trim);
  const darkMetal = pbrMetalMat("#1d2430", 0x000000, 0, true, 0.55, 0.52, 0.48);
  // Machined Anisotropic + Heat-Blued Iridescent Chrome (saws, tusks, rails, exhaust tips!)
  const chromeMat = new THREE.MeshPhysicalMaterial({
    color: "#d8e1eb",
    metalness: 0.94,
    roughness: 0.14,
    clearcoat: 0.65,
    clearcoatRoughness: 0.12,
    anisotropy: 0.72,
    iridescence: 0.45,
    iridescenceIOR: 1.38,
    envMapIntensity: 1.55,
  });

  // Ground blob shadow
  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(1.28, 28),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.38, depthWrite: false })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.04;
  root.add(shadow);

  // Beyblade-style Charge / RPM glowing ring
  const chargeRing = new THREE.Mesh(
    new THREE.RingGeometry(1.12, 1.3, 36),
    new THREE.MeshBasicMaterial({
      color: livery.trim,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    })
  );
  chargeRing.rotation.x = -Math.PI / 2;
  chargeRing.position.y = 0.07;
  root.add(chargeRing);

  // Custom GLSL Fresnel Rippling Energy Shield Shader!
  const shieldMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(0xffd166) },
    },
    vertexShader: `
      varying vec3 vNormal;
      varying vec3 vViewPos;
      varying vec3 vLocalPos;
      void main() {
        vLocalPos = position;
        vNormal = normalize(normalMatrix * normal);
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mvPos.xyz;
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uColor;
      varying vec3 vNormal;
      varying vec3 vViewPos;
      varying vec3 vLocalPos;
      void main() {
        vec3 n = normalize(vNormal);
        vec3 v = normalize(vViewPos);
        float fresnel = pow(1.0 - abs(dot(n, v)), 2.2);
        float scan = 0.72 + 0.28 * sin(vLocalPos.y * 14.0 - uTime * 10.0);
        float alpha = clamp(fresnel * 1.15 * scan, 0.06, 0.85);
        gl_FragColor = vec4(uColor * (1.2 + fresnel * 0.8), alpha);
      }
    `,
  });
  const shieldAura = new THREE.Mesh(new THREE.SphereGeometry(1.48, 24, 18), shieldMat);
  shieldAura.position.y = 0.72;
  shieldAura.visible = false;
  root.add(shieldAura);

  // SmashKarts orbiting purple Spike Ring
  const spikeRing = new THREE.Group();
  spikeRing.position.y = 0.56;
  spikeRing.visible = false;
  const spikeMat = new THREE.MeshBasicMaterial({ color: 0xc77dff });
  const spikeGeo = new THREE.ConeGeometry(0.18, 0.58, 6).rotateZ(-Math.PI / 2);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const sp = new THREE.Mesh(spikeGeo, spikeMat);
    sp.position.set(Math.cos(a) * 1.65, 0, Math.sin(a) * 1.65);
    sp.rotation.y = -a;
    spikeRing.add(sp);
  }
  root.add(spikeRing);

  // === BODY SLOT (4 Sculpted Beveled Indian Robowars Chassis Silhouettes!) ===
  let bodyW = 1.56;
  let bodyH = 0.56;
  let bodyD = 1.36;
  if (loadout.body === "baagh") {
    bodyW = 1.76;
    bodyH = 0.44;
    bodyD = 1.24;
  } else if (loadout.body === "gajraj") {
    bodyW = 1.66;
    bodyH = 0.68;
    bodyD = 1.64;
  }

  let chassis: THREE.Mesh;
  if (loadout.body === "mayura") {
    // Sculpted domed peacock-ring full-body armored carapace (LatheGeometry!)
    const profile = [
      new THREE.Vector2(0.0, 0.24),
      new THREE.Vector2(1.18, 0.24),
      new THREE.Vector2(1.22, 0.42),
      new THREE.Vector2(1.06, 0.68),
      new THREE.Vector2(0.68, 0.86),
      new THREE.Vector2(0.0, 0.9),
    ];
    chassis = new THREE.Mesh(new THREE.LatheGeometry(profile, 28), primaryMat);
    chassis.castShadow = true;
    addOutline(chassis, 1.05);
    bodyGroup.add(chassis);
    // Decorative brass lotus-ring flange around equator
    const finRing = new THREE.Mesh(new THREE.TorusGeometry(1.14, 0.085, 10, 28).rotateX(Math.PI / 2), trimMat);
    finRing.position.y = 0.44;
    addOutline(finRing, 1.06);
    bodyGroup.add(finRing);
    // 6 peacock tail vents around rear arc
    for (let i = 0; i < 6; i++) {
      const a = Math.PI + ((i - 2.5) * Math.PI) / 8;
      const feather = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.09, 0.14), chromeMat);
      feather.position.set(Math.cos(a) * 0.98, 0.62, Math.sin(a) * 0.98);
      feather.rotation.y = -a;
      feather.rotation.z = 0.35;
      bodyGroup.add(feather);
    }
  } else if (loadout.body === "baagh") {
    // Sculpted stealth-sloped feline wedge hull (beveled ExtrudeGeometry!)
    const wedgeShape = new THREE.Shape();
    wedgeShape.moveTo(-0.92, 0.24);
    wedgeShape.lineTo(0.98, 0.18);
    wedgeShape.lineTo(0.45, 0.66);
    wedgeShape.lineTo(-0.68, 0.72);
    wedgeShape.lineTo(-0.92, 0.46);
    wedgeShape.closePath();
    const wedgeGeo = new THREE.ExtrudeGeometry(wedgeShape, {
      depth: bodyD,
      bevelEnabled: true,
      bevelThickness: 0.07,
      bevelSize: 0.06,
      bevelSegments: 2,
    });
    wedgeGeo.translate(0, 0, -bodyD / 2);
    chassis = new THREE.Mesh(wedgeGeo, primaryMat);
    chassis.castShadow = true;
    addOutline(chassis, 1.05);
    bodyGroup.add(chassis);
    // Tiger-stripe recessed armor ribs
    for (const xOff of [-0.42, -0.1, 0.22]) {
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.56, bodyD + 0.16), darkMetal);
      stripe.position.set(xOff, 0.46, 0);
      stripe.rotation.z = 0.26;
      bodyGroup.add(stripe);
    }
  } else if (loadout.body === "gajraj") {
    // Sculpted heavy chamfered fortress tank hull + curved TubeGeometry elephant tusks!
    const hullShape = new THREE.Shape();
    hullShape.moveTo(-0.85, 0.24);
    hullShape.lineTo(0.85, 0.24);
    hullShape.lineTo(0.92, 0.66);
    hullShape.lineTo(0.62, 0.92);
    hullShape.lineTo(-0.62, 0.92);
    hullShape.lineTo(-0.92, 0.62);
    hullShape.closePath();
    const hullGeo = new THREE.ExtrudeGeometry(hullShape, {
      depth: bodyD,
      bevelEnabled: true,
      bevelThickness: 0.08,
      bevelSize: 0.07,
      bevelSegments: 2,
    });
    hullGeo.translate(0, 0, -bodyD / 2);
    chassis = new THREE.Mesh(hullGeo, primaryMat);
    chassis.castShadow = true;
    addOutline(chassis, 1.05);
    bodyGroup.add(chassis);
    // Curved chrome elephant tusks (BOLDLY forward & outward like Gajraj concept!)
    for (const side of [-0.62, 0.62]) {
      const socket = new THREE.Mesh(
        new THREE.CylinderGeometry(0.16, 0.19, 0.3, 12).rotateZ(Math.PI / 2),
        darkMetal
      );
      socket.position.set(0.88, 0.44, side);
      addOutline(socket, 1.07);
      bodyGroup.add(socket);

      const curve = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(0.88, 0.42, side),
        new THREE.Vector3(1.42, 0.32, side * 1.18),
        new THREE.Vector3(1.88, 0.68, side * 0.94)
      );
      const tusk = new THREE.Mesh(new THREE.TubeGeometry(curve, 16, 0.125, 10, false), chromeMat);
      addOutline(tusk, 1.07);
      bodyGroup.add(tusk);
    }
  } else {
    // Real Parametric Lofted Hull with Per-Vertex AO/Bevel Attributes!
    const loftSpec = PARAMETRIC_LOFTS[loadout.body];
    if (loftSpec) {
      primaryMat.vertexColors = true;
      chassis = new THREE.Mesh(createLoftedHull(loftSpec), primaryMat);
    } else {
      const lShape = new THREE.Shape();
      lShape.moveTo(-0.78, 0.26);
      lShape.lineTo(0.78, 0.26);
      lShape.lineTo(0.84, 0.66);
      lShape.lineTo(0.56, 0.82);
      lShape.lineTo(-0.62, 0.82);
      lShape.lineTo(-0.84, 0.56);
      lShape.closePath();
      const lGeo = new THREE.ExtrudeGeometry(lShape, {
        depth: bodyD,
        bevelEnabled: true,
        bevelThickness: 0.07,
        bevelSize: 0.06,
        bevelSegments: 2,
      });
      lGeo.translate(0, 0, -bodyD / 2);
      chassis = new THREE.Mesh(lGeo, primaryMat);
    }
    chassis.castShadow = true;
    addOutline(chassis, 1.05);
    bodyGroup.add(chassis);

    // Projected Stencil Decal Plate (polygonOffset avoids Z-fighting!)
    const decalPlate = new THREE.Mesh(
      new THREE.PlaneGeometry(0.82, 0.3),
      new THREE.MeshBasicMaterial({
        map: getDecalTexture(loadout.body),
        transparent: true,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      })
    );
    decalPlate.rotation.x = -Math.PI / 2;
    decalPlate.position.set(-0.08, 1.03, 0);
    bodyGroup.add(decalPlate);

    // Distinct visual signatures for the 6 new Indian modular chassis!
    if (loadout.body === "toofan") {
      // Swept low aero twin tail fins
      for (const side of [-0.54, 0.54]) {
        const fin = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.34, 0.08), chromeMat);
        fin.position.set(-0.46, 0.92, side);
        fin.rotation.z = -0.28;
        bodyGroup.add(fin);
      }
    } else if (loadout.body === "bijli") {
      // Glowing cyan Tesla capacitor coils flanking chassis
      const coilMat = new THREE.MeshBasicMaterial({ color: 0x38d9f5, toneMapped: false });
      for (const side of [-0.58, 0.58]) {
        const coil = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.52, 12), coilMat);
        coil.position.set(-0.18, 0.96, side);
        bodyGroup.add(coil);
      }
    } else if (loadout.body === "kabadi") {
      // Rear welded scrap-yard roll cage framing the back cleanly (ZERO turret clipping!)
      const cage = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.055, 8, 16, Math.PI), chromeMat);
      cage.position.set(-0.72, 0.72, 0);
      cage.rotation.y = Math.PI / 2;
      bodyGroup.add(cage);
    } else if (loadout.body === "garuda") {
      // Swept delta interceptor wings
      for (const side of [-1, 1]) {
        const wing = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.08, 0.72), trimMat);
        wing.position.set(-0.22, 0.76, side * 0.88);
        wing.rotation.y = side * -0.42;
        wing.rotation.x = side * 0.18;
        bodyGroup.add(wing);
      }
    } else if (loadout.body === "rakshasa") {
      // Massive curved twin demon horns projecting forward!
      for (const side of [-0.58, 0.58]) {
        const hCurve = new THREE.QuadraticBezierCurve3(
          new THREE.Vector3(0.42, 0.84, side),
          new THREE.Vector3(0.92, 1.12, side * 1.15),
          new THREE.Vector3(1.26, 1.38, side * 0.72)
        );
        const horn = new THREE.Mesh(new THREE.TubeGeometry(hCurve, 12, 0.1, 8, false), trimMat);
        bodyGroup.add(horn);
      }
    } else if (loadout.body === "trishul") {
      // Iconic three-prong vanguard nose blade
      for (const zOff of [-0.46, 0, 0.46]) {
        const prong = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.82, 6).rotateZ(-Math.PI / 2), chromeMat);
        prong.position.set(1.12, 0.58, zOff);
        bodyGroup.add(prong);
      }
    }
  }

  // Side armored fenders / skirts (skip boxy skirts on round Mayura shell!)
  if (loadout.body !== "mayura") {
    for (const side of [-bodyD * 0.52, bodyD * 0.52]) {
      const skirt = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.82, 0.22, 0.14), secondaryMat);
      skirt.position.set(0, 0.4, side);
      addOutline(skirt, 1.08);
      bodyGroup.add(skirt);
    }
  }

  // Top beveled armor cowling (smooth RoundedBoxGeometry catches studio specular rim lights!)
  const deckPlate = new THREE.Mesh(new RoundedBoxGeometry(1.12, 0.18, 1.02, 2, 0.045), secondaryMat);
  deckPlate.position.set(-0.08, 0.88, 0);
  addOutline(deckPlate, 1.07);
  bodyGroup.add(deckPlate);

  // Chrome roll-bar trim
  const trimStrip = new THREE.Mesh(new RoundedBoxGeometry(0.9, 0.06, 0.84, 2, 0.02), trimMat);
  trimStrip.position.set(-0.08, 0.99, 0);
  bodyGroup.add(trimStrip);

  // Dual angled rear exhaust pipes
  for (const side of [-0.42, 0.42]) {
    const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.11, 0.54, 10), chromeMat);
    stack.position.set(-0.68, 0.92, side);
    stack.rotation.z = 0.34;
    addOutline(stack, 1.1);
    bodyGroup.add(stack);
  }

  // Rear stabilizer spoiler fin
  const spoiler = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.32, 1.14), trimMat);
  spoiler.position.set(-0.78, 0.88, 0);
  spoiler.rotation.z = 0.25;
  addOutline(spoiler, 1.07);
  bodyGroup.add(spoiler);

  // RC Antenna + glowing beacon tip
  const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.72, 6), darkMetal);
  antenna.position.set(-0.56, 1.24, -0.44);
  bodyGroup.add(antenna);
  const beaconMat = new THREE.MeshBasicMaterial({ color: livery.eye });
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 8), beaconMat);
  beacon.position.set(-0.56, 1.62, -0.44);
  bodyGroup.add(beacon);

  // Clutch glowing core seam
  const coreMat = new THREE.MeshBasicMaterial({ color: livery.trim });
  const core = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.28, 0.62), coreMat);
  core.position.set(-0.72, 0.55, 0);
  bodyGroup.add(core);

  // Fierce angry angled glowing LED visor eyes mounted cleanly on front brow!
  const browX =
    loadout.body === "gajraj"
      ? 0.96
      : loadout.body === "baagh"
      ? 0.68
      : loadout.body === "mayura"
      ? 1.08
      : 0.88;
  const browY = loadout.body === "baagh" ? 0.56 : 0.72;
  const visorBg = new THREE.Mesh(
    new THREE.BoxGeometry(0.18, 0.28, 0.96),
    new THREE.MeshBasicMaterial({ color: 0x090d14 })
  );
  visorBg.position.set(browX, browY, 0);
  bodyGroup.add(visorBg);

  const eyeMat = new THREE.MeshBasicMaterial({ color: livery.eye });
  for (const zOff of [-0.24, 0.24]) {
    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.11, 0.28), eyeMat);
    eye.position.set(browX + 0.03, browY + 0.01, zOff);
    // Slight aggressive inward scowl angle
    eye.rotation.x = zOff > 0 ? -0.22 : 0.22;
    bodyGroup.add(eye);
  }

  // Dual bright headlights
  for (const zOff of [-0.48, 0.48]) {
    const lamp = new THREE.Mesh(
      new THREE.CylinderGeometry(0.09, 0.09, 0.08, 10).rotateZ(Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xfff3b0 })
    );
    lamp.position.set(0.78, 0.44, zOff);
    bodyGroup.add(lamp);
  }

  // 4 chunky treaded wheels (recessed cleanly under round Mayura shell so zero clipping!)
  const wheels: THREE.Mesh[] = [];
  const isMayura = loadout.body === "mayura";
  const wheelR = isMayura ? 0.24 : 0.35;
  const wheelGeo = new THREE.CylinderGeometry(wheelR, wheelR, isMayura ? 0.22 : 0.3, 18);
  wheelGeo.rotateX(Math.PI / 2);
  const wxOff = isMayura ? 0.38 : bodyW * 0.32;
  const wzOff = isMayura ? 0.54 : bodyD * 0.58;
  const wheelCoords: Array<[number, number]> = [
    [wxOff, wzOff],
    [wxOff, -wzOff],
    [-wxOff, wzOff],
    [-wxOff, -wzOff],
  ];
  for (const [wx, wz] of wheelCoords) {
    const w = new THREE.Mesh(wheelGeo, darkMetal);
    w.position.set(wx, wheelR, wz);
    addOutline(w, 1.09);
    const rim = new THREE.Mesh(
      new THREE.CylinderGeometry(wheelR * 0.52, wheelR * 0.52, isMayura ? 0.24 : 0.32, 12).rotateX(Math.PI / 2),
      trimMat
    );
    w.add(rim);
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(wheelR * 1.0, 0.06, isMayura ? 0.25 : 0.33), secondaryMat);
    w.add(spoke);
    // Attach real modular Sculta treaded wheel GLB onto the spinning pivot (hide flat cylinder fallback)!
    if (!isMayura) {
      loadGlbPart("wheel_offroad", { rim_accent: livery.trim }, (glbWheel) => {
        (w.material as THREE.MeshStandardMaterial).visible = false;
        glbWheel.scale.setScalar(1.08);
        w.clear();
        w.add(glbWheel);
      });
    }
    bodyGroup.add(w);
    wheels.push(w);
  }

  // === FRONT SLOT ===
  const frontGroup = new THREE.Group();
  bodyGroup.add(frontGroup);
  let spinnerMesh: THREE.Object3D | null = null;

  if (loadout.front === "phatak_wedge" || loadout.front === "boulder_plow") {
    const isPlow = loadout.front === "boulder_plow";
    const wedge = new THREE.Mesh(new THREE.BoxGeometry(isPlow ? 0.86 : 0.74, isPlow ? 0.34 : 0.18, isPlow ? 1.92 : 1.62), trimMat);
    wedge.position.set(1.04, isPlow ? 0.34 : 0.27, 0);
    wedge.rotation.z = -0.36;
    addOutline(wedge, 1.06);
    frontGroup.add(wedge);
    const lip = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.08, isPlow ? 1.96 : 1.64), chromeMat);
    lip.position.set(1.32, 0.14, 0);
    frontGroup.add(lip);
    if (!isPlow) {
      loadGlbPart("front_wedge", { baagh_orange: livery.primary, __accent: livery.primary }, (glbWedge) => {
        glbWedge.position.set(0.84, 0.0, 0);
        glbWedge.scale.setScalar(1.05);
        frontGroup.clear();
        frontGroup.add(glbWedge);
      });
    }
  } else if (loadout.front === "tesla_ram") {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.26, 1.66), darkMetal);
    bar.position.set(1.08, 0.36, 0);
    const glow = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.08, 1.72, 10).rotateX(Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0x38d9f5, toneMapped: false })
    );
    glow.position.set(1.26, 0.36, 0);
    frontGroup.add(bar, glow);
    // Copper insulator coils wrapped vertically AROUND the electric ram bar!
    for (const zOff of [-0.58, 0.58]) {
      const coil = new THREE.Mesh(new THREE.TorusGeometry(0.125, 0.036, 8, 14).rotateY(Math.PI / 2), trimMat);
      coil.position.set(1.26, 0.36, zOff);
      frontGroup.add(coil);
    }
    loadGlbPart("attachments/tesla_ram", { __accent: livery.trim }, (glb) => {
      frontGroup.clear();
      glb.scale.setScalar(1.06);
      glb.position.set(0.22, 0, 0);
      frontGroup.add(glb);
    });
  } else if (loadout.front === "twin_blasters") {
    const mount = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.24, 1.48), darkMetal);
    mount.position.set(0.95, 0.42, 0);
    frontGroup.add(mount);
    const tipMat = new THREE.MeshBasicMaterial({ color: 0x38d9f5, toneMapped: false });
    for (const zOff of [-0.46, 0.46]) {
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 0.92, 10).rotateZ(Math.PI / 2), chromeMat);
      barrel.position.set(1.3, 0.42, zOff);
      const glow = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.024, 6, 12).rotateY(Math.PI / 2), tipMat);
      glow.position.set(1.74, 0.42, zOff);
      frontGroup.add(barrel, glow);
    }
  } else if (loadout.front === "harpoon_spear") {
    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.28, 0.68), darkMetal);
    housing.position.set(0.95, 0.44, 0);
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.5, 8).rotateZ(Math.PI / 2), chromeMat);
    shaft.position.set(1.52, 0.44, 0);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.48, 6).rotateZ(-Math.PI / 2), trimMat);
    tip.position.set(2.3, 0.44, 0);
    frontGroup.add(housing, shaft, tip);
  } else if (loadout.front === "flame_plow") {
    const plow = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.34, 1.72), trimMat);
    plow.position.set(1.06, 0.36, 0);
    plow.rotation.z = -0.32;
    const fMat = new THREE.MeshBasicMaterial({ color: 0xff7a18, toneMapped: false });
    frontGroup.add(plow);
    for (const zOff of [-0.52, 0.52]) {
      const noz = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.36, 10).rotateZ(Math.PI / 2), darkMetal);
      noz.position.set(1.26, 0.52, zOff);
      const fire = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.3, 7).rotateZ(-Math.PI / 2), fMat);
      fire.position.set(1.52, 0.52, zOff);
      frontGroup.add(noz, fire);
    }
  } else if (loadout.front === "shock_cannon") {
    const dish = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.24, 0.62, 14).rotateZ(Math.PI / 2), darkMetal);
    dish.position.set(1.12, 0.48, 0);
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.38, 0.05, 8, 18).rotateY(Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xc77dff, toneMapped: false })
    );
    ring.position.set(1.42, 0.48, 0);
    frontGroup.add(dish, ring);
  } else if (loadout.front === "chumbak_maw") {
    // Horseshoe electro-magnet jaws with glowing cyan flux coil!
    const yoke = new THREE.Mesh(new RoundedBoxGeometry(0.42, 0.3, 1.38, 2, 0.06), darkMetal);
    yoke.position.set(1.06, 0.34, 0);
    frontGroup.add(yoke);
    const fluxMat = new THREE.MeshBasicMaterial({ color: 0x38d9f5, toneMapped: false });
    for (const zOff of [-0.52, 0.52]) {
      const arm = new THREE.Mesh(new RoundedBoxGeometry(0.76, 0.28, 0.24, 2, 0.05), chromeMat);
      arm.position.set(1.38, 0.34, zOff);
      const tip = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.32, 0.28), fluxMat);
      tip.position.set(1.74, 0.34, zOff);
      frontGroup.add(arm, tip);
    }
    const arc = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.032, 6, 16, Math.PI).rotateY(Math.PI / 2), fluxMat);
    arc.position.set(1.56, 0.34, 0);
    frontGroup.add(arc);
  } else if (loadout.front === "spike_forks") {
    // Heavy bolted yoke beam tying both chrome lances into the chassis
    const yoke = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.24, 1.38), darkMetal);
    yoke.position.set(0.84, 0.32, 0);
    frontGroup.add(yoke);
    for (const zOff of [-0.52, 0.52]) {
      const lance = new THREE.Mesh(new THREE.ConeGeometry(0.14, 1.25, 8).rotateZ(-Math.PI / 2), chromeMat);
      lance.position.set(1.34, 0.32, zOff);
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.16, 8).rotateZ(Math.PI / 2), trimMat);
      collar.position.set(0.92, 0.32, zOff);
      frontGroup.add(lance, collar);
    }
  } else if (loadout.front === "tala_flipper") {
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.12, 1.28), trimMat);
    plate.position.set(0.92, 0.34, 0);
    plate.rotation.z = -0.2;
    addOutline(plate, 1.07);
    const piston = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.62, 8), chromeMat);
    piston.position.set(0.68, 0.22, 0);
    piston.rotation.z = 0.55;
    frontGroup.add(plate, piston);
    loadGlbPart("front_flipper", { accent: livery.trim, __accent: livery.trim }, (glb) => {
      glb.position.set(0.84, 0.0, 0);
      glb.scale.setScalar(1.06);
      frontGroup.clear();
      frontGroup.add(glb);
    });
  } else if (loadout.front === "daant_crusher") {
    for (const side of [-0.46, 0.46]) {
      const jaw = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.22, 0.18), trimMat);
      jaw.position.set(1.06, 0.42, side);
      jaw.rotation.y = side > 0 ? 0.28 : -0.28;
      addOutline(jaw, 1.07);
      frontGroup.add(jaw);
    }
    loadGlbPart("front_crusher", { accent: livery.trim, __accent: livery.trim }, (glb) => {
      glb.position.set(0.82, 0.0, 0);
      glb.scale.setScalar(1.06);
      frontGroup.clear();
      frontGroup.add(glb);
    });
  } else if (loadout.front === "chakki_drum") {
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.31, 1.38, 14).rotateX(Math.PI / 2), trimMat);
    drum.position.set(1.04, 0.44, 0);
    addOutline(drum, 1.07);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 1.34), chromeMat);
      tooth.position.set(Math.cos(a) * 0.32, Math.sin(a) * 0.32, 0);
      tooth.rotation.z = a;
      drum.add(tooth);
    }
    frontGroup.add(drum);
    spinnerMesh = drum;
    loadGlbPart("front_drum", { accent: livery.trim, __accent: livery.trim }, (glb) => {
      drum.clear();
      drum.add(glb);
      drum.position.set(1.02, 0.36, 0);
    });
  // === KAWACH CURVED ARC BLAST SHIELD (replaces flat boxy slab!) ===
  } else {
    const curvedGeo = new THREE.CylinderGeometry(1.18, 1.24, 0.72, 16, 1, true, -0.78, 1.56);
    curvedGeo.rotateY(Math.PI / 2);
    const shieldMat = trimMat.clone();
    shieldMat.side = THREE.DoubleSide;
    const shield = new THREE.Mesh(curvedGeo, shieldMat);
    shield.position.set(0.18, 0.5, 0);
    // Build chrome brow arc from exact shield polar coordinates so it ALWAYS sits flush on the top rim!
    const browPts: THREE.Vector3[] = [];
    for (let i = 0; i <= 12; i++) {
      const a = -0.78 + (i / 12) * 1.56;
      browPts.push(new THREE.Vector3(0.18 + Math.cos(a) * 1.19, 0.85, Math.sin(a) * 1.19));
    }
    const brow = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(browPts), 16, 0.055, 8, false),
      chromeMat
    );
    frontGroup.add(shield, brow);
    // Angled steel reinforcing ribs
    for (const a of [-0.52, 0, 0.52]) {
      const rib = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.7, 0.09), darkMetal);
      rib.position.set(0.18 + Math.cos(a) * 1.22, 0.5, Math.sin(a) * 1.22);
      rib.rotation.y = -a;
      frontGroup.add(rib);
    }
  }

  // === UPPER SLOT (lowered to 0.78 + heavy bolted turret collar + crevice AO ring!) ===
  const upperGroup = new THREE.Group();
  upperGroup.position.set(0, 0.78, 0);
  const turretCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.54, 0.14, 14), darkMetal);
  turretCollar.position.y = 0.04;
  const turretAo = new THREE.Mesh(
    new THREE.RingGeometry(0.48, 0.68, 20).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0x05070a, transparent: true, opacity: 0.48, depthWrite: false })
  );
  turretAo.position.y = 0.01;
  upperGroup.add(turretCollar, turretAo);
  // Twin angled hydraulic actuator pistons anchoring upper weapons firmly to chassis
  for (const zOff of [-0.34, 0.34]) {
    const pRod = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.052, 0.38, 8), chromeMat);
    pRod.position.set(-0.24, 0.18, zOff);
    pRod.rotation.z = -0.58;
    upperGroup.add(pRod);
  }
  bodyGroup.add(upperGroup);
  const thrusterFlames: THREE.Mesh[] = [];
  const sideSpinners: THREE.Object3D[] = [];
  // Parametric hull half-width socket anchor so side add-ons sit flush across ALL 10 chassis!
  const sideSocketZ =
    loadout.body === "rakshasa"
      ? 1.06
      : loadout.body === "gajraj"
      ? 0.96
      : loadout.body === "mayura"
      ? 1.18
      : loadout.body === "toofan"
      ? 0.84
      : 0.94;

  // === SIDE ADD-ON SLOT (flush-mounted using parametric sideSocketZ!) ===
  const sideStartIdx = bodyGroup.children.length;
  if (loadout.side === "side_skirts") {
    const skirtShape = new THREE.Shape();
    skirtShape.moveTo(-0.88, 0);
    skirtShape.lineTo(0.88, 0);
    skirtShape.lineTo(0.72, 0.34);
    skirtShape.lineTo(-0.76, 0.34);
    skirtShape.closePath();
    const skGeo = new THREE.ExtrudeGeometry(skirtShape, { depth: 0.09, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 2 });
    skGeo.translate(0, 0, -0.045);
    for (const side of [-1, 1]) {
      const sk = new THREE.Mesh(skGeo, trimMat);
      sk.position.set(0, 0.2, side * sideSocketZ);
      bodyGroup.add(sk);
    }
  } else if (loadout.side === "spike_rails") {
    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.5, 8).rotateZ(Math.PI / 2), darkMetal);
      rail.position.set(0, 0.44, side * sideSocketZ);
      bodyGroup.add(rail);
      for (const xOff of [-0.5, 0, 0.5]) {
        const sp = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.48, 6).rotateX(side * Math.PI / 2), chromeMat);
        sp.position.set(xOff, 0.44, side * (sideSocketZ + 0.14));
        bodyGroup.add(sp);
      }
    }
  } else if (loadout.side === "blade_wings") {
    for (const side of [-1, 1]) {
      const bl = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.07, 0.58), chromeMat);
      bl.position.set(-0.08, 0.54, side * 1.12);
      bl.rotation.y = side * -0.25;
      bodyGroup.add(bl);
    }
  } else if (loadout.side === "taser_coils") {
    // Glowing twin cyan Tesla zap coils mounted horizontally on wheel arches
    const zapMat = new THREE.MeshBasicMaterial({ color: 0x38d9f5, toneMapped: false });
    for (const side of [-1, 1]) {
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.52, 10).rotateX(Math.PI / 2), darkMetal);
      base.position.set(0.05, 0.54, side * 1.04);
      const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), zapMat);
      orb.position.set(0.05, 0.54, side * 1.3);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.03, 6, 12).rotateY(Math.PI / 2), chromeMat);
      ring.position.set(0.05, 0.54, side * 1.18);
      bodyGroup.add(base, orb, ring);
    }
  } else if (loadout.side === "grappler_hook") {
    // Winch harpoon housing + pointed chrome hook projecting outward on both sides
    for (const side of [-1, 1]) {
      const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.34, 12).rotateZ(Math.PI / 2), darkMetal);
      drum.position.set(0.15, 0.56, side * 0.98);
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.52, 6).rotateZ(-Math.PI / 2), chromeMat);
      tip.position.set(0.55, 0.56, side * 1.08);
      const collar = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.03, 6, 10).rotateY(Math.PI / 2), trimMat);
      collar.position.set(0.32, 0.56, side * 1.08);
      bodyGroup.add(drum, tip, collar);
    }
  } else if (loadout.side === "flame_jets") {
    // Twin side angled brass flamethrower exhaust nozzles with glowing ember cores
    const fireMat = new THREE.MeshBasicMaterial({ color: 0xff7a18, toneMapped: false });
    for (const side of [-1, 1]) {
      const noz = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 0.44, 10).rotateX(Math.PI / 2), trimMat);
      noz.position.set(0.0, 0.46, side * 1.02);
      const flame = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.42, 7).rotateX(side * Math.PI / 2), fireMat);
      flame.position.set(0.0, 0.46, side * 1.32);
      bodyGroup.add(noz, flame);
    }
  } else if (loadout.side === "buzz_saws") {
    // Twin LIVE-SPINNING mini circular buzzsaws mounted flush along both sides!
    for (const side of [-1, 1]) {
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.24, 10).rotateX(Math.PI / 2), darkMetal);
      hub.position.set(0.05, 0.42, side * sideSocketZ);
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.05, 16), chromeMat);
      disc.position.set(0.05, 0.42, side * (sideSocketZ + 0.16));
      for (let t = 0; t < 6; t++) {
        const a = (t / 6) * Math.PI * 2;
        const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.06, 0.08), trimMat);
        tooth.position.set(Math.cos(a) * 0.36, 0, Math.sin(a) * 0.36);
        tooth.rotation.y = -a;
        disc.add(tooth);
      }
      bodyGroup.add(hub, disc);
      sideSpinners.push(disc);
    }
  }

  // === BACK ADD-ON SLOT ===
  if (loadout.back === "nitro_thrusters") {
    const outerFlameMat = new THREE.MeshBasicMaterial({
      color: 0x00e5ff,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const shockMat = new THREE.MeshBasicMaterial({
      color: 0xc77dff,
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const innerFlameMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    for (const side of [-0.36, 0.36]) {
      const noz = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 0.46, 10).rotateZ(Math.PI / 2), darkMetal);
      noz.position.set(-1.02, 0.54, side);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.028, 6, 12).rotateY(Math.PI / 2), chromeMat);
      rim.position.set(-1.24, 0.54, side);
      // 3-layer glowing plasma afterburner jet (white core + cyan sheath + violet shock rings!)
      const glow = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.64, 10).rotateZ(Math.PI / 2), outerFlameMat);
      glow.position.set(-1.5, 0.54, side);
      const core = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.38, 8).rotateZ(Math.PI / 2), innerFlameMat);
      core.position.set(-0.08, 0, 0);
      const ring1 = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.022, 6, 12).rotateY(Math.PI / 2), shockMat);
      ring1.position.set(-0.08, 0, 0);
      const ring2 = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.018, 6, 12).rotateY(Math.PI / 2), innerFlameMat);
      ring2.position.set(-0.26, 0, 0);
      glow.add(core, ring1, ring2);
      bodyGroup.add(noz, rim, glow);
      thrusterFlames.push(glow);
    }
  } else if (loadout.back === "tail_spike") {
    const stinger = new THREE.Mesh(new THREE.ConeGeometry(0.18, 1.15, 6).rotateZ(Math.PI / 2), trimMat);
    stinger.position.set(-1.35, 0.58, 0);
    bodyGroup.add(stinger);
  } else if (loadout.back === "reactive_shield") {
    const rShield = new THREE.Mesh(new RoundedBoxGeometry(0.24, 0.68, 1.56, 2, 0.06), trimMat);
    rShield.position.set(-1.02, 0.52, 0);
    bodyGroup.add(rShield);
  } else if (loadout.back === "mine_layer") {
    // Armored rear drop-chute housing + blinking red armed pod
    const chute = new THREE.Mesh(new RoundedBoxGeometry(0.56, 0.44, 0.96, 2, 0.06), darkMetal);
    chute.position.set(-1.08, 0.42, 0);
    const latch = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, 0.82), trimMat);
    latch.position.set(-1.36, 0.28, 0);
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 10), new THREE.MeshBasicMaterial({ color: 0xff3b30, toneMapped: false }));
    beacon.position.set(-1.12, 0.68, 0);
    backGroup.add(chute, latch, beacon);
  } else if (loadout.back === "cryo_vent") {
    // Twin liquid-nitrogen frost canisters + glowing ice manifolds
    const iceMat = new THREE.MeshBasicMaterial({ color: 0x7ce8ff, toneMapped: false });
    for (const zOff of [-0.42, 0.42]) {
      const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.72, 12).rotateZ(Math.PI / 2), chromeMat);
      tank.position.set(-1.08, 0.46, zOff);
      const nozzle = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.3, 10).rotateZ(Math.PI / 2), iceMat);
      nozzle.position.set(-1.46, 0.46, zOff);
      backGroup.add(tank, nozzle);
    }
  }

  const backEndIdx = bodyGroup.children.length;
  if (loadout.upper === "byow_custom") {
    const spec = loadout.customWeapon ?? getPresetWeapon("trishul");
    const customMesh = buildExtrudedByowMesh(spec);
    upperGroup.add(customMesh);
  } else if (loadout.upper === "charkha_flail") {
    // Twin spinning wrecking balls mounted on extended steel chains!
    const pivot = new THREE.Group();
    pivot.position.set(0.06, 0.28, 0);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 0.24, 12), darkMetal);
    pivot.add(hub);
    for (const side of [-1, 1]) {
      const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 1.38, 8).rotateX(Math.PI / 2), chromeMat);
      chain.position.set(0, 0.04, side * 0.72);
      const ball = new THREE.Mesh(new THREE.DodecahedronGeometry(0.3, 0), trimMat);
      ball.position.set(0, 0.04, side * 1.44);
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.32, 6).rotateX(side * Math.PI / 2), chromeMat);
      spike.position.set(0, 0.04, side * 1.72);
      pivot.add(chain, ball, spike);
    }
    upperGroup.add(pivot);
    spinnerMesh = pivot;
  } else if (loadout.upper === "chakri_bar") {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.14, 0.34), chromeMat);
    bar.position.set(0.18, 0.22, 0);
    addOutline(bar, 1.06);
    for (const xOff of [-1.06, 1.06]) {
      const tip = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.18, 0.4), trimMat);
      tip.position.set(xOff, 0, 0);
      bar.add(tip);
    }
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 0.28, 12), darkMetal);
    hub.position.set(0.18, 0.16, 0);
    upperGroup.add(bar, hub);
    spinnerMesh = bar;
    loadGlbPart("upper_bar", { accent: livery.trim, __accent: livery.trim }, (glb) => {
      bar.clear();
      bar.add(glb);
      bar.position.set(0.08, 0.08, 0);
    });
  } else if (loadout.upper === "aari_saw") {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.16, 0.24), darkMetal);
    arm.position.set(0.34, 0.16, 0);
    addOutline(arm, 1.08);
    upperGroup.add(arm);

    const saw = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.68, 0.08, 18), chromeMat);
    saw.position.set(0.82, 0.16, 0);
    addOutline(saw, 1.06);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const t = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.09, 0.12), trimMat);
      t.position.set(Math.cos(a) * 0.68, 0, Math.sin(a) * 0.68);
      t.rotation.y = -a;
      saw.add(t);
    }
    upperGroup.add(saw);
    spinnerMesh = saw;
    // Upgrade saw blade with real 20-tooth Sculta circular saw GLB — ACTUALLY SPINS!
    loadGlbPart("upper_saw", { saw_ring: livery.trim, __accent: livery.trim }, (glbSaw) => {
      glbSaw.scale.setScalar(1.08);
      saw.clear();
      saw.add(glbSaw);
      saw.rotation.set(0, 0, 0);
      saw.position.set(0.18, 0.12, 0);
    });
  } else if (loadout.upper === "hathoda_hammer") {
    const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.98, 0.2), darkMetal);
    shaft.position.set(0.1, 0.5, 0);
    addOutline(shaft, 1.08);
    upperGroup.add(shaft);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.46, 1.06), trimMat);
    head.position.set(0.1, 1.02, 0);
    addOutline(head, 1.07);
    upperGroup.add(head);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.22, 1.12), chromeMat);
    cap.position.set(0.1, 1.02, 0);
    upperGroup.add(cap);
    loadGlbPart("upper_hammer", { accent: livery.trim, __accent: livery.trim }, (glb) => {
      upperGroup.clear();
      glb.position.set(0.06, 0.06, 0);
      upperGroup.add(glb);
    });
  } else if (loadout.upper === "vajra_mortar") {
    const turret = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.5, 0.36, 12), darkMetal);
    turret.position.set(0, 0.2, 0);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 1.32, 14).rotateZ(Math.PI / 2 - 0.28), trimMat);
    barrel.position.set(0.44, 0.52, 0);
    const bore = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.14, 0.16, 12).rotateZ(Math.PI / 2 - 0.28),
      new THREE.MeshBasicMaterial({ color: 0x11161f })
    );
    bore.position.set(1.04, 0.68, 0);
    const recoil = new THREE.Mesh(
      new THREE.TorusGeometry(0.26, 0.05, 8, 16).rotateY(Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xffb24d, toneMapped: false })
    );
    recoil.position.set(0.86, 0.64, 0);
    upperGroup.add(turret, barrel, bore, recoil);
  } else if (loadout.upper === "plasma_flail") {
    const pivot = new THREE.Group();
    pivot.position.set(0, 0.18, 0);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.32, 0.22, 12), darkMetal);
    pivot.add(hub);
    // Segmented heavy steel chain links leading straight to spiked combat mace head
    for (const cx of [0.36, 0.62, 0.88]) {
      const link = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.026, 6, 10), chromeMat);
      link.position.set(cx, 0.04, 0);
      link.rotation.x = cx === 0.62 ? Math.PI / 2 : 0;
      pivot.add(link);
    }
    // Brutal dark-steel spiked mace head (replaces cartoon Saturn planet!)
    const maceCore = new THREE.Group();
    maceCore.position.set(1.22, 0.04, 0);
    const body = new THREE.Mesh(new THREE.OctahedronGeometry(0.24, 0), darkMetal);
    const energyBelt = new THREE.Mesh(
      new THREE.CylinderGeometry(0.26, 0.26, 0.07, 8),
      new THREE.MeshBasicMaterial({ color: 0x38d9f5, toneMapped: false })
    );
    maceCore.add(body, energyBelt);
    const spGeo = new THREE.ConeGeometry(0.075, 0.28, 5);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const sp = new THREE.Mesh(spGeo, chromeMat);
      sp.position.set(Math.cos(a) * 0.24, 0, Math.sin(a) * 0.24);
      sp.rotation.z = -Math.PI / 2;
      sp.rotation.y = -a;
      maceCore.add(sp);
    }
    pivot.add(maceCore);
    upperGroup.add(pivot);
    spinnerMesh = pivot;
  } else if (loadout.upper === "railgun_lance") {
    // Long-range twin electromagnetic rails with glowing cyan core!
    const base = new THREE.Mesh(new RoundedBoxGeometry(0.68, 0.34, 0.62, 2, 0.06), darkMetal);
    base.position.set(0, 0.22, 0);
    const core = new THREE.Mesh(
      new THREE.BoxGeometry(1.75, 0.08, 0.12),
      new THREE.MeshBasicMaterial({ color: 0x38d9f5, toneMapped: false })
    );
    core.position.set(0.62, 0.3, 0);
    upperGroup.add(base, core);
    for (const zOff of [-0.16, 0.16]) {
      const rail = new THREE.Mesh(new RoundedBoxGeometry(1.9, 0.12, 0.08, 2, 0.025), chromeMat);
      rail.position.set(0.64, 0.3, zOff);
      upperGroup.add(rail);
    }
  } else if (loadout.upper === "plasma_repeater") {
    // Rapid-fire dual violet plasma barrels
    const house = new THREE.Mesh(new RoundedBoxGeometry(0.76, 0.38, 0.76, 2, 0.07), darkMetal);
    house.position.set(0, 0.24, 0);
    const capMat = new THREE.MeshBasicMaterial({ color: 0xc77dff, toneMapped: false });
    upperGroup.add(house);
    for (const zOff of [-0.22, 0.22]) {
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 1.25, 10).rotateZ(Math.PI / 2), chromeMat);
      b.position.set(0.55, 0.28, zOff);
      const tip = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.025, 6, 10).rotateY(Math.PI / 2), capMat);
      tip.position.set(1.16, 0.28, zOff);
      upperGroup.add(b, tip);
    }
  } else if (loadout.upper === "acid_lobber") {
    // Heavy green pressurized drum launcher
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 0.62, 12), darkMetal);
    drum.position.set(0, 0.26, 0);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 1.15, 12).rotateZ(Math.PI / 2 - 0.18), trimMat);
    barrel.position.set(0.46, 0.44, 0);
    const vat = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.16, 0.42, 10),
      new THREE.MeshBasicMaterial({ color: 0x4ade80, toneMapped: false })
    );
    vat.position.set(-0.22, 0.54, 0);
    upperGroup.add(drum, barrel, vat);
  } else if (loadout.upper === "shrapnel_shotgun") {
    // Wide triple-bore scatter cannon
    const body = new THREE.Mesh(new RoundedBoxGeometry(0.84, 0.38, 0.92, 2, 0.06), trimMat);
    body.position.set(0.08, 0.24, 0);
    upperGroup.add(body);
    for (const zOff of [-0.28, 0, 0.28]) {
      const bore = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.95, 10).rotateZ(Math.PI / 2), darkMetal);
      bore.position.set(0.54, 0.26, zOff);
      upperGroup.add(bore);
    }
  } else {
    const pod = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.44, 0.92), darkMetal);
    pod.position.set(0.05, 0.26, 0);
    addOutline(pod, 1.07);
    upperGroup.add(pod);
    for (const zOff of [-0.24, 0.24]) {
      const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 1.05, 12).rotateZ(Math.PI / 2), trimMat);
      tube.position.set(0.32, 0.28, zOff);
      addOutline(tube, 1.07);
      upperGroup.add(tube);
    }
  }

  // Bakugan drop crate (brief unfold on spawn)
  const crateMesh = new THREE.Mesh(new THREE.BoxGeometry(1.55, 1.25, 1.55), trimMat);
  crateMesh.position.y = 0.62;
  crateMesh.visible = false;
  addOutline(crateMesh, 1.05);
  root.add(crateMesh);

  const rig: BotRig = {
    root,
    bodyGroup,
    frontGroup,
    upperGroup,
    sideGroup,
    backGroup,
    wheels,
    spinnerMesh,
    eyeMat,
    coreMat,
    primaryMat,
    beaconMat,
    crateMesh,
    chargeRing,
    shieldAura,
    spikeRing,
    shadow,
    thrusterFlames,
    sideSpinners,
    hasGlb: false,
  };

  // Dedicated imported OBJ chassis: Gizmo Pro CAD (gizmo_combat_robot.obj)!
  if (loadout.body === "gizmo") {
    rig.hasGlb = true;
    bodyGroup.visible = false;
    const mount = new THREE.Group();
    root.add(mount);
    void loadGizmoObj().then((obj) => {
      if (!obj) {
        rig.hasGlb = false;
        bodyGroup.visible = true;
        return;
      }
      // UV-free PBR materials (gizmo_combat_robot.obj has vt=0, vn=0 so never attach map/bumpMap requiring UVs!)
      const gizmoPrimary = new THREE.MeshPhysicalMaterial({
        color: livery.primary,
        metalness: 0.72,
        roughness: 0.24,
        clearcoat: 0.9,
        clearcoatRoughness: 0.14,
        envMapIntensity: 1.35,
      });
      const gizmoTrim = new THREE.MeshStandardMaterial({
        color: livery.trim,
        metalness: 0.75,
        roughness: 0.26,
        envMapIntensity: 1.25,
      });
      const gizmoDark = new THREE.MeshStandardMaterial({
        color: 0x1d2430,
        metalness: 0.45,
        roughness: 0.58,
      });
      const gizmoChrome = new THREE.MeshStandardMaterial({
        color: 0xd8e1eb,
        metalness: 0.94,
        roughness: 0.16,
        envMapIntensity: 1.45,
      });
      const clone = obj.clone(true);
      clone.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          const m = child as THREE.Mesh;
          if (!m.geometry.attributes.normal) {
            m.geometry.computeVertexNormals();
          }
          const nm = (m.name || "").toLowerCase();
          if (nm.includes("rotor") || nm.includes("upright")) {
            m.material = gizmoChrome;
          } else if (nm.includes("top_armor")) {
            m.material = gizmoTrim;
          } else if (nm.includes("chassis")) {
            m.material = gizmoPrimary;
          } else {
            m.material = gizmoDark;
          }
          m.castShadow = true;
          m.receiveShadow = true;
        }
      });
      clone.scale.setScalar(0.66);
      clone.rotation.y = Math.PI / 2;
      mount.add(clone);
    });
    return rig;
  }

  // NOTE: All AI & custom bots now assemble from our C2 smooth-blended SDF modular chassis,
  // weapons & attachments below (removed legacy `bots/<presetId>.glb` override to save 8.3 MB!).
  // `loadout.presetId` is still preserved for signature passive powers in `sim.ts`.

  // Modular Bloodshot OpenPBR chassis architecture (ZERO overlapping old procedural hulls!).
  // Keeps FRONT, UPPER, SIDE, BACK, COLOR (__accent), and PBR textures 100% live & equippable!
  const CHASSIS_MAP: Record<string, string> = {
    baagh: "chassis_baagh",
    gajraj: "chassis_gajraj",
    lohar: "chassis_lohar",
    mayura: "chassis_mayura",
    toofan: "chassis_toofan",
    indra: "chassis_indra",
    hawa: "chassis_hawa",
    kankal: "chassis_kankal",
    garam: "chassis_garam",
    pankh: "chassis_pankh",
    bijli: "chassis_toofan",
    kabadi: "chassis_lohar",
    garuda: "chassis_baagh",
    rakshasa: "chassis_gajraj",
    trishul: "chassis_indra",
  };
  const modChassisName = CHASSIS_MAP[loadout.body];
  if (modChassisName) {
    // Immediately hide legacy procedural hull/wheels AND old boxy SIDE/BACK meshes
    // so the old boxy bot NEVER flashes for a split second while Bloodshot GLBs load!
    const frontIdx = bodyGroup.children.indexOf(frontGroup);
    const oldSideBack = bodyGroup.children.slice(sideStartIdx, backEndIdx);
    // Keep newly mounted backGroup/sideGroup attachments visible!
    for (let i = 0; i < frontIdx; i++) {
      const c = bodyGroup.children[i];
      if (c && c !== sideGroup && c !== backGroup) c.visible = false;
    }
    for (const m of oldSideBack) {
      if (m !== sideGroup && m !== backGroup) m.visible = false;
    }
    frontGroup.position.set(-0.22, 0.02, 0);
    upperGroup.position.set(-0.04, 0.50, 0);

    loadGlbPart(`chassis/${modChassisName}`, { __accent: livery.primary }, (glbChassis) => {
      // Do NOT set rig.hasGlb = true here! glbChassis lives INSIDE bodyGroup,
      // and syncBotRig() hides bodyGroup when rig.hasGlb is true (caused invisible bots in battle!).
      glbChassis.scale.setScalar(1.08);
      glbChassis.position.set(0, 0.0, 0);
      bodyGroup.add(glbChassis);
    }, {
      skinPrint: loadout.skinPrint,
      skinFinish: loadout.skinFinish,
      primaryColor: livery.primary,
      trimColor: livery.trim,
    });
    // Upgrade SIDE & BACK boxy attachments with Bloodshot OpenPBR GLBs mounted on dedicated animated groups!
    const hideOldSideBack = () => {
      for (const m of oldSideBack) m.visible = false;
    };
    const BLOODSHOT_SIDES = new Set(["side_skirts", "spike_rails", "blade_wings", "taser_coils"]);
    if (loadout.side && BLOODSHOT_SIDES.has(loadout.side)) {
      loadGlbPart(`attachments/${loadout.side}`, { __accent: livery.trim }, (glbSide) => {
        hideOldSideBack();
        glbSide.scale.setScalar(1.04);
        sideGroup.add(glbSide);
      });
    }
    const BLOODSHOT_EXTRA_SIDES = new Set(["grappler_hook", "flame_jets"]);
    if (loadout.side && BLOODSHOT_EXTRA_SIDES.has(loadout.side)) {
      loadGlbPart(`weapons/${loadout.side}`, { __accent: livery.trim }, (glbSide) => {
        hideOldSideBack();
        glbSide.scale.setScalar(1.04);
        sideGroup.add(glbSide);
      });
    }
    if (loadout.side === "smoke_canisters" || loadout.side === "oil_slick" || loadout.side === "emp_baffle") {
      loadGlbPart(`attachments/${loadout.side}`, { __accent: livery.trim }, (glbSide) => {
        hideOldSideBack();
        glbSide.scale.setScalar(1.04);
        sideGroup.add(glbSide);
      });
    }
    const BLOODSHOT_BACKS = new Set(["nitro_thrusters", "tail_spike", "reactive_shield", "mine_layer", "cryo_vent", "shock_anchors"]);
    if (loadout.back && BLOODSHOT_BACKS.has(loadout.back)) {
      loadGlbPart(`attachments/${loadout.back}`, { __accent: livery.trim }, (glbBack) => {
        hideOldSideBack();
        glbBack.scale.setScalar(1.06);
        backGroup.add(glbBack);
        // Singleton soft radial plasma afterburner plumes for Bloodshot nitro_thrusters!
        if (loadout.back === "nitro_thrusters") {
          const pr = getPlumeResources();
          const coreMat = new THREE.MeshBasicMaterial({
            map: pr.tex,
            transparent: true,
            opacity: 0.92,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            side: THREE.DoubleSide,
            toneMapped: false,
          });
          for (const zOff of [-0.42, 0.42]) {
            const pGroup = new THREE.Mesh(pr.geo, coreMat);
            pGroup.position.set(-1.12, 0.44, zOff);
            const cross = new THREE.Mesh(pr.geo, coreMat);
            cross.rotation.x = Math.PI / 2;
            pGroup.add(cross);
            backGroup.add(pGroup);
            thrusterFlames.push(pGroup);
          }
        }
      });
    }
    // Upgrade remaining FRONT & UPPER weapons with beveled Bloodshot OpenPBR GLBs (aligned flush forward!)
    const BLOODSHOT_EXTRA_FRONT = new Set(["kawach_shield", "spike_forks", "twin_blasters", "flame_plow", "chumbak_maw", "bouncer_bumper", "hawa_cannon", "kanta_net"]);
    if (BLOODSHOT_EXTRA_FRONT.has(loadout.front)) {
      loadGlbPart(`weapons/${loadout.front}`, { __accent: livery.trim }, (glbFront) => {
        frontGroup.clear();
        glbFront.scale.setScalar(1.04);
        glbFront.position.set(0.22, 0, 0);
        frontGroup.add(glbFront);
      });
    }
    const BLOODSHOT_EXTRA_UPPER = new Set(["vajra_mortar", "railgun_lance", "charkha_flail", "bhanwar_vortex", "aghor_beam"]);
    if (BLOODSHOT_EXTRA_UPPER.has(loadout.upper)) {
      loadGlbPart(`weapons/${loadout.upper}`, { __accent: livery.trim }, (glbUpper) => {
        upperGroup.clear();
        glbUpper.scale.setScalar(1.04);
        upperGroup.add(glbUpper);
        if (loadout.upper === "charkha_flail") {
          rig.spinnerMesh = glbUpper;
        }
      });
    }
    return rig;
  }
  return rig;
}

export function syncBotRig(rig: BotRig, bot: BotState, time: number): void {
  rig.root.visible = bot.alive;
  if (!bot.alive) return;

  const hoverBob = bot.loadout.body === "hawa" ? 0.26 + Math.sin(time * 5.2) * 0.055 : 0;
  rig.root.position.set(bot.x, bot.y + hoverBob, bot.z);
  rig.root.rotation.y = -bot.angle;
  // Pitch/roll body tilt when accelerating or airborne from a Flipper toss!
  const fwdSpeed = bot.vx * Math.cos(bot.angle) + bot.vz * Math.sin(bot.angle);
  const targetTiltZ = bot.y > 0.15 ? Math.sin(time * 24) * 0.25 : Math.max(-0.14, Math.min(0.14, fwdSpeed * 0.008));
  rig.bodyGroup.rotation.z += (targetTiltZ - rig.bodyGroup.rotation.z) * 0.25;
  rig.shadow.position.y = Math.max(0.04 - bot.y, -4);

  if (bot.deployTimer > 0.24) {
    rig.crateMesh.visible = true;
    rig.bodyGroup.visible = false;
    const s = 0.92 + Math.sin(time * 28) * 0.06;
    rig.crateMesh.scale.set(s, s, s);
  } else {
    rig.crateMesh.visible = false;
    rig.bodyGroup.visible = !rig.hasGlb;
    if (bot.deployTimer > 0) {
      const t = 1 - bot.deployTimer / 0.24;
      const bounce = 1 + Math.sin(t * Math.PI) * 0.3;
      rig.bodyGroup.scale.set(bounce, t * 0.65 + 0.35, bounce);
    } else {
      rig.bodyGroup.scale.set(1, 1, 1);
    }
  }

  const spd = Math.hypot(bot.vx, bot.vz);
  for (const w of rig.wheels) w.rotation.z -= spd * 0.05;

  // Live spinning mini side buzzsaws!
  for (const s of rig.sideSpinners) {
    s.rotation.y = bot.spinPhase * 2.6;
  }

  // Live nitro thruster flame stretch along -X axis scaled by real bot speed & overdrive!
  if (rig.thrusterFlames.length > 0) {
    const flameLen = (bot.overdriveTimer > 0 ? 1.85 : 0.62 + Math.min(1.05, spd * 0.085)) * (0.88 + Math.sin(time * 42) * 0.16);
    const flameW = (bot.overdriveTimer > 0 ? 1.32 : 0.92) * (0.94 + Math.cos(time * 31) * 0.08);
    for (const fl of rig.thrusterFlames) {
      fl.scale.set(flameLen, flameW, flameW);
      if ((fl.material as THREE.MeshBasicMaterial).color) {
        (fl.material as THREE.MeshBasicMaterial).color.setHex(bot.overdriveTimer > 0 ? 0xffd166 : 0xffffff);
      }
    }
  }

  if (rig.spinnerMesh) {
    if (
      bot.loadout.upper === "aari_saw" ||
      bot.loadout.upper === "chakri_bar" ||
      bot.loadout.upper === "plasma_flail" ||
      bot.loadout.upper === "charkha_flail"
    ) {
      rig.spinnerMesh.rotation.y = bot.spinPhase * (bot.loadout.upper === "chakri_bar" || bot.loadout.upper === "charkha_flail" ? 2.25 : 1.75);
      // Dynamic chain extension on charkha_flail as RPM/attack surges!
      if (bot.loadout.upper === "charkha_flail") {
        const ext = 0.88 + Math.min(0.42, spd * 0.025) + (bot.attackAnimTimer > 0 ? 0.24 : 0);
        rig.spinnerMesh.scale.set(1, 1, ext);
      }
    } else {
      rig.spinnerMesh.rotation.z = -bot.spinPhase * 1.3;
    }
  }

  // Flipper arm / Crusher / Blasters / Ram / Magnet unique 4-phase animations
  if (bot.loadout.front === "tala_flipper") {
    if (bot.attackAnimTimer > 0) {
      const u = 1 - bot.attackAnimTimer / 0.28; // 0..1 forward in time
      // Anticipation dip -> explosive pneumatic snap -> slower hydraulic bleed-down return
      const arc =
        u < 0.18
          ? -0.14 * (u / 0.18)
          : u < 0.52
          ? Math.sin(((u - 0.18) / 0.34) * (Math.PI * 0.5)) * 0.86
          : 0.86 * (1 - (u - 0.52) / 0.48);
      rig.frontGroup.rotation.z = arc;
    } else {
      rig.frontGroup.rotation.z = 0;
    }
  } else if (bot.loadout.front === "daant_crusher") {
    rig.frontGroup.position.x = -0.22 + (bot.attackAnimTimer > 0 ? Math.sin((bot.attackAnimTimer / 0.28) * Math.PI) * 0.22 : 0);
    rig.frontGroup.scale.z = 1 - (bot.attackAnimTimer > 0 ? Math.sin((bot.attackAnimTimer / 0.28) * Math.PI) * 0.08 : 0);
  } else if (bot.loadout.front === "twin_blasters") {
    // Alternating left/right barrel kickback & yaw recoil!
    if (bot.attackAnimTimer > 0) {
      const p = bot.attackAnimTimer / 0.28;
      const alt = Math.sin(time * 42) >= 0 ? 1 : -1;
      rig.frontGroup.position.x = -0.22 - Math.sin(p * Math.PI) * 0.16;
      rig.frontGroup.rotation.y = alt * 0.055 * p;
    } else {
      rig.frontGroup.position.x = -0.22;
      rig.frontGroup.rotation.y = 0;
    }
  } else if (bot.loadout.front === "tesla_ram") {
    const idleBuzz = Math.sin(time * 52) * 0.012;
    rig.frontGroup.position.x = -0.22 + idleBuzz - (bot.attackAnimTimer > 0 ? Math.sin((bot.attackAnimTimer / 0.28) * Math.PI) * 0.14 : 0);
  } else if (bot.loadout.front === "chumbak_maw") {
    const pulse = bot.attackAnimTimer > 0 ? Math.sin((bot.attackAnimTimer / 0.28) * Math.PI) * 0.12 : Math.sin(time * 9) * 0.02;
    rig.frontGroup.position.x = -0.22 + pulse;
  } else {
    rig.frontGroup.rotation.z = 0;
    rig.frontGroup.scale.z = 1;
  }

  if (bot.attackAnimTimer > 0) {
    const p = bot.attackAnimTimer / 0.28;
    const u = 1 - p; // 0..1
    if (bot.loadout.upper === "hathoda_hammer") {
      // 3-phase hammer: anticipation cock-back -> ExpoOut slam -> spring bounce
      rig.upperGroup.rotation.z = u < 0.25 ? 0.58 * (u / 0.25) : -Math.sin(((u - 0.25) / 0.75) * Math.PI) * 1.72;
    } else if (bot.loadout.upper === "vajra_mortar") {
      // Heavy mortar vertical squat + barrel elevation recoil
      rig.upperGroup.position.x = -0.04 - Math.sin(p * Math.PI) * 0.34;
      rig.upperGroup.rotation.z = Math.sin(p * Math.PI) * 0.28;
    } else if (bot.loadout.upper === "railgun_lance") {
      // High-energy linear kickback + slight charge jitter
      rig.upperGroup.position.x = -0.04 - Math.pow(p, 2) * 0.38;
      rig.upperGroup.rotation.y = Math.sin(time * 65) * 0.04 * p;
    } else if (bot.loadout.upper === "byow_custom") {
      rig.upperGroup.rotation.y = Math.sin(p * Math.PI * 1.2) * 1.45;
      rig.upperGroup.scale.setScalar(1 + Math.sin(p * Math.PI) * 0.16);
    } else if (bot.loadout.upper === "aari_saw") {
      rig.upperGroup.rotation.y = Math.sin(p * Math.PI) * 0.65;
    } else if (bot.loadout.upper === "chakri_bar") {
      rig.upperGroup.rotation.y = Math.sin(p * Math.PI) * 0.4;
      rig.bodyGroup.rotation.y = Math.sin(p * Math.PI) * 0.12;
    } else {
      rig.upperGroup.position.x = -0.04 - Math.sin(p * Math.PI) * 0.24;
    }
  } else {
    rig.upperGroup.rotation.set(0, 0, 0);
    rig.upperGroup.position.x = -0.04;
    rig.upperGroup.scale.setScalar(1);
    rig.bodyGroup.rotation.y = 0;
  }

  // === UNIQUE PER-PART SIDE & BACK WEAPON ANIMATIONS ===
  if (rig.sideGroup) {
    const spdNorm = Math.min(1, Math.hypot(bot.vx, bot.vz) / 14);
    if (bot.loadout.side === "side_skirts") {
      // Hydraulic ground-lock drop during dash / high speed
      rig.sideGroup.position.y = bot.dashShieldTimer > 0 ? -0.07 : -spdNorm * 0.035;
      rig.sideGroup.rotation.set(0, 0, 0);
    } else if (bot.loadout.side === "spike_rails") {
      // Subtle metallic rattle on hits & sprints
      const vib = (bot.attackAnimTimer > 0 || spdNorm > 0.55) ? Math.sin(time * 48) * 0.025 : 0;
      rig.sideGroup.position.set(vib, 0, 0);
      rig.sideGroup.scale.set(1, 1, 1 + (bot.attackAnimTimer > 0 ? 0.05 : 0));
    } else if (bot.loadout.side === "blade_wings") {
      // High-speed wing buzz + aero bank pitch
      rig.sideGroup.rotation.x = Math.sin(time * (18 + spdNorm * 26)) * 0.028 * spdNorm;
      rig.sideGroup.rotation.z = -spdNorm * 0.06;
    } else if (bot.loadout.side === "taser_coils") {
      // Electric hum jitter when off cooldown!
      const ready = bot.sideCd <= 0;
      rig.sideGroup.position.y = ready ? Math.sin(time * 36) * 0.018 : 0;
      rig.sideGroup.scale.setScalar(ready ? 1 + Math.sin(time * 12) * 0.025 : 1);
    } else if (bot.loadout.side === "grappler_hook") {
      // Winch kickback recoil snap when side action fires
      const kick = bot.sideCd > 4.6 ? Math.sin((bot.sideCd - 4.6) * 6) * 0.16 : 0;
      rig.sideGroup.position.x = kick;
    } else if (bot.loadout.side === "flame_jets") {
      // Pressure valve thermal shudder
      rig.sideGroup.position.y = Math.sin(time * 28) * 0.014;
      rig.sideGroup.scale.set(1, 1, 1 + Math.sin(time * 18) * 0.025);
    }
  }

  if (rig.backGroup) {
    const spdNorm = Math.min(1, Math.hypot(bot.vx, bot.vz) / 14);
    if (bot.loadout.back === "tail_spike") {
      // Scorpion-tail vertical wag & lunge!
      rig.backGroup.rotation.z = Math.sin(time * (4.2 + spdNorm * 5)) * 0.09 + (bot.attackAnimTimer > 0 ? -0.22 : 0);
    } else if (bot.loadout.back === "reactive_shield") {
      // Heavy hydraulic brace squat on impact or dash!
      const brace = bot.flashTimer > 0 || bot.dashShieldTimer > 0 ? -0.09 : 0;
      rig.backGroup.position.y = brace;
      rig.backGroup.position.x = bot.flashTimer > 0 ? -0.06 : 0;
    } else if (bot.loadout.back === "nitro_thrusters") {
      // Subtle thrust vibration under overdrive/dash
      rig.backGroup.position.x = (bot.dashShieldTimer > 0 || bot.overdriveTimer > 0) ? Math.sin(time * 55) * 0.022 : 0;
    }
  }

  if (bot.flashTimer > 0) {
    rig.primaryMat.emissive.setHex(0xffffff);
    rig.primaryMat.emissiveIntensity = 0.88;
  } else if (bot.overdriveTimer > 0) {
    rig.primaryMat.emissive.setHex(0xffb830);
    rig.primaryMat.emissiveIntensity = 0.38 + Math.sin(time * 22) * 0.16;
  } else if (bot.clutchActive) {
    rig.primaryMat.emissive.setHex(0xff2e43);
    rig.primaryMat.emissiveIntensity = 0.26 + Math.sin(time * 16) * 0.16;
  } else {
    rig.primaryMat.emissive.setHex(0x000000);
    rig.primaryMat.emissiveIntensity = 0;
  }

  const liv = GARAGE_LIVERIES[bot.loadout.garage];
  if (bot.stunTimer > 0) {
    rig.eyeMat.color.setHex(0x00e5ff);
    rig.beaconMat.color.setHex(0x00e5ff);
  } else if (bot.clutchActive) {
    rig.eyeMat.color.setHex(0xff3b30);
    rig.coreMat.color.setHex(0xff3b30);
    rig.beaconMat.color.setHex(0xff3b30);
  } else if (bot.overdriveTimer > 0) {
    rig.eyeMat.color.setHex(0xfff07c);
    rig.beaconMat.color.setHex(0xffb830);
  } else {
    rig.eyeMat.color.set(liv.eye);
    rig.coreMat.color.set(liv.trim);
    rig.beaconMat.color.set(liv.eye);
  }

  const chargeScale = 0.96 + (bot.charge / 100) * 0.3 + (bot.overdriveTimer > 0 ? Math.sin(time * 18) * 0.08 : 0);
  rig.chargeRing.scale.setScalar(chargeScale);
  const ringMat = rig.chargeRing.material as THREE.MeshBasicMaterial;
  ringMat.color.setHex(bot.charge >= 100 || bot.overdriveTimer > 0 ? 0xffb830 : bot.isPlayer ? 0x00e5ff : 0xffffff);
  ringMat.opacity = bot.isPlayer ? 0.68 + (bot.charge / 100) * 0.3 : 0.3 + (bot.charge / 100) * 0.45;

  // Spring-damper chassis suspension bounce on speed changes & landings!
  const suspSquat =
    bot.y > 0.15 ? 0.04 : -Math.min(0.1, Math.hypot(bot.vx, bot.vz) * 0.004) + Math.sin(time * 22) * (Math.hypot(bot.vx, bot.vz) > 9 ? 0.015 : 0);
  rig.bodyGroup.position.y += (suspSquat - rig.bodyGroup.position.y) * 0.28;

  rig.shieldAura.visible = bot.invincibleTimer > 0;
  if (rig.shieldAura.visible) {
    rig.shieldAura.rotation.y = time * 2.2;
    const sm = rig.shieldAura.material as THREE.ShaderMaterial;
    if (sm.uniforms?.uTime) sm.uniforms.uTime.value = time;
  }
  rig.spikeRing.visible = bot.spikeRingTimer > 0;
  if (rig.spikeRing.visible) {
    rig.spikeRing.rotation.y = time * 9.5;
  }
}
