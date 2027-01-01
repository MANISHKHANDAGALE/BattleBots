import type { ArenaId, BotLoadout, RemoteConfig } from "./types.js";

export type ArenaShape =
  | { kind: "circle"; radius: number }
  | { kind: "chamfer_rect"; hx: number; hz: number; chamfer: number }
  | { kind: "polygon"; sides: number; radius: number; rot: number }
  | { kind: "stadium"; straightHalf: number; radius: number };

export interface ArenaMeta {
  id: ArenaId;
  name: string;
  short: string;
  terrain: string;
  frictionMult: number;
  shape: ArenaShape;
}

export const ARENA_LIST: ArenaMeta[] = [
  {
    id: "mumbai_dockyard",
    name: "MUMBAI DOCKYARD",
    short: "MUMBAI",
    terrain: "Steel Barge Rect",
    frictionMult: 1.0,
    shape: { kind: "chamfer_rect", hx: 24.0, hz: 16.0, chamfer: 3.5 },
  },
  {
    id: "thar_scraplands",
    name: "THAR SCRAPLANDS",
    short: "THAR",
    terrain: "Scrap Hex Pit",
    frictionMult: 0.92,
    shape: { kind: "polygon", sides: 6, radius: 22.8, rot: 0 },
  },
  {
    id: "jaipur_stepwell",
    name: "JAIPUR STEPWELL",
    short: "JAIPUR",
    terrain: "Baori Square",
    frictionMult: 1.04,
    shape: { kind: "chamfer_rect", hx: 19.5, hz: 19.5, chamfer: 1.6 },
  },
  {
    id: "hyderabad_neon",
    name: "HYDERABAD NEON",
    short: "HYD NEON",
    terrain: "Cyber Octagon",
    frictionMult: 1.08,
    shape: { kind: "polygon", sides: 8, radius: 21.8, rot: Math.PI / 8 },
  },
  {
    id: "ladakh_glacier",
    name: "LADAKH GLACIER",
    short: "LADAKH",
    terrain: "Glacial Oval",
    frictionMult: 0.72,
    shape: { kind: "stadium", straightHalf: 8.5, radius: 15.5 },
  },
  {
    id: "sundarbans_mud",
    name: "SUNDARBANS MUD",
    short: "SUNDAR",
    terrain: "Island Circle",
    frictionMult: 1.18,
    shape: { kind: "circle", radius: 23.0 },
  },
  {
    id: "varanasi_ghat",
    name: "VARANASI GHAT",
    short: "VARANASI",
    terrain: "Ghat Diamond",
    frictionMult: 1.0,
    shape: { kind: "polygon", sides: 4, radius: 24.5, rot: 0 },
  },
];

export const ARENA_SIZE_MULT: Record<"compact" | "standard" | "colossal", number> = {
  compact: 0.86,
  standard: 1.12, // Larger default stadium feel!
  colossal: 1.45, // Massive pro-scale BattleBots arena!
};

export function getArenaShape(arenaId?: ArenaId, size: "compact" | "standard" | "colossal" = "standard"): ArenaShape {
  const base = ARENA_LIST.find((a) => a.id === arenaId)?.shape ?? { kind: "circle" as const, radius: 23.0 };
  const s = ARENA_SIZE_MULT[size] ?? 1.12;
  if (s === 1) return base;
  if (base.kind === "circle") return { kind: "circle", radius: base.radius * s };
  if (base.kind === "stadium") return { kind: "stadium", straightHalf: base.straightHalf * s, radius: base.radius * s };
  if (base.kind === "polygon") return { kind: "polygon", sides: base.sides, radius: base.radius * s, rot: base.rot };
  return { kind: "chamfer_rect", hx: base.hx * s, hz: base.hz * s, chamfer: base.chamfer * s };
}

/**
 * Exact 2D Signed Distance Function (GameDevBooks: Physics for Game Developers).
 * dist < 0 inside arena, dist == 0 on wall, dist > 0 outside.
 * (nx, nz) points OUTWARD perpendicular to the nearest wall edge.
 */
export function sampleArenaSDF(x: number, z: number, shape: ArenaShape): { dist: number; nx: number; nz: number } {
  if (shape.kind === "circle") {
    const r = Math.hypot(x, z);
    if (r < 1e-5) return { dist: -shape.radius, nx: 1, nz: 0 };
    return { dist: r - shape.radius, nx: x / r, nz: z / r };
  }
  if (shape.kind === "stadium") {
    const cx = Math.max(-shape.straightHalf, Math.min(shape.straightHalf, x));
    const dx = x - cx;
    const dz = z;
    const d = Math.hypot(dx, dz);
    if (d < 1e-5) return { dist: -shape.radius, nx: 0, nz: 1 };
    return { dist: d - shape.radius, nx: dx / d, nz: dz / d };
  }
  if (shape.kind === "chamfer_rect") {
    const ix = Math.max(0.5, shape.hx - shape.chamfer);
    const iz = Math.max(0.5, shape.hz - shape.chamfer);
    const qx = Math.abs(x) - ix;
    const qz = Math.abs(z) - iz;
    const ox = Math.max(qx, 0);
    const oz = Math.max(qz, 0);
    const outD = Math.hypot(ox, oz);
    if (outD > 1e-5) {
      return {
        dist: outD - shape.chamfer,
        nx: (ox / outD) * (x < 0 ? -1 : 1),
        nz: (oz / outD) * (z < 0 ? -1 : 1),
      };
    }
    const maxQ = Math.max(qx, qz);
    if (qx >= qz) {
      return { dist: maxQ - shape.chamfer, nx: x < 0 ? -1 : 1, nz: 0 };
    }
    return { dist: maxQ - shape.chamfer, nx: 0, nz: z < 0 ? -1 : 1 };
  }
  // Regular convex polygon (circumradius = shape.radius, apothem = radius * cos(PI/sides))
  const n = shape.sides;
  const apothem = shape.radius * Math.cos(Math.PI / n);
  let maxDist = -Infinity;
  let bestNx = 1;
  let bestNz = 0;
  for (let i = 0; i < n; i++) {
    const ang = shape.rot + ((i + 0.5) / n) * Math.PI * 2;
    const enx = Math.cos(ang);
    const enz = Math.sin(ang);
    const d = x * enx + z * enz - apothem;
    if (d > maxDist) {
      maxDist = d;
      bestNx = enx;
      bestNz = enz;
    }
  }
  return { dist: maxDist, nx: bestNx, nz: bestNz };
}

/**
 * Generates ordered [x, z] perimeter vertices matching sampleArenaSDF() exactly.
 */
export function getArenaOutlinePoints(shape: ArenaShape, segs = 48): Array<[number, number]> {
  const pts: Array<[number, number]> = [];
  if (shape.kind === "circle") {
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      pts.push([Math.cos(a) * shape.radius, Math.sin(a) * shape.radius]);
    }
    return pts;
  }
  if (shape.kind === "polygon") {
    for (let i = 0; i < shape.sides; i++) {
      const a = shape.rot + (i / shape.sides) * Math.PI * 2;
      pts.push([Math.cos(a) * shape.radius, Math.sin(a) * shape.radius]);
    }
    return pts;
  }
  if (shape.kind === "stadium") {
    const half = Math.max(12, Math.floor(segs / 2));
    for (let i = 0; i <= half; i++) {
      const a = -Math.PI / 2 + (i / half) * Math.PI;
      pts.push([shape.straightHalf + Math.cos(a) * shape.radius, Math.sin(a) * shape.radius]);
    }
    for (let i = 0; i <= half; i++) {
      const a = Math.PI / 2 + (i / half) * Math.PI;
      pts.push([-shape.straightHalf + Math.cos(a) * shape.radius, Math.sin(a) * shape.radius]);
    }
    return pts;
  }
  // chamfer_rect: rounded corners around (hx-c, hz-c)
  const ix = Math.max(0.5, shape.hx - shape.chamfer);
  const iz = Math.max(0.5, shape.hz - shape.chamfer);
  const arcSegs = 6;
  const corners: Array<[number, number, number]> = [
    [ix, iz, 0],
    [-ix, iz, Math.PI / 2],
    [-ix, -iz, Math.PI],
    [ix, -iz, Math.PI * 1.5],
  ];
  for (const [cx, cz, startA] of corners) {
    for (let i = 0; i <= arcSegs; i++) {
      const a = startA + (i / arcSegs) * (Math.PI / 2);
      pts.push([cx + Math.cos(a) * shape.chamfer, cz + Math.sin(a) * shape.chamfer]);
    }
  }
  return pts;
}

/**
 * Live-tunable balance config (clean-room counterpart to PBRemoteConfigManager).
 * In multiplayer mode, the Colyseus server sends this on room join.
 */
export const DEFAULT_REMOTE_CONFIG: RemoteConfig = {
  arenaRadius: 23.0, // BIGGER enclosed multi-terrain stadium!
  pitRadius: 23.0, // Enclosed wall boundary — NO ring-out, play till destroyed!
  bowlGravity: 1.05, // subtle center flow
  friction: 3.1,
  matchDuration: 150,
  burstHpThreshold: 0.18, // below 18% HP, a heavy hit can trigger Jugaad Burst KO (prevents early instagibs!)
  burstHitDamage: 20,
  clutchHpThreshold: 0.25,
  padSpawnInterval: 7.5,
  craneCooldown: 10.0,
  fixedDt: 1 / 60,
};

export type WeaponRangeClass = "MELEE" | "MID" | "LONG" | "COUNTER" | "CUSTOM";

export interface WeaponSpec {
  range: WeaponRangeClass;
  isRanged: boolean;
  isFlail?: boolean;
  fxColor: string;
}

/**
 * Single data-driven WEAPON_SPECS registry (Game Programming Patterns: Type Object).
 * Eliminates drift between Garage tags, simulation range classification, and VFX color accents.
 */
export const WEAPON_SPECS: Record<string, WeaponSpec> = {
  // Front weapons
  phatak_wedge: { range: "MELEE", isRanged: false, fxColor: "#ffb830" },
  chakki_drum: { range: "MELEE", isRanged: false, fxColor: "#ff7a18" },
  kawach_shield: { range: "COUNTER", isRanged: false, fxColor: "#94a3b8" },
  tala_flipper: { range: "MELEE", isRanged: false, fxColor: "#38d9f5" },
  daant_crusher: { range: "MELEE", isRanged: false, fxColor: "#ef4444" },
  boulder_plow: { range: "MELEE", isRanged: false, fxColor: "#d97706" },
  tesla_ram: { range: "MID", isRanged: false, fxColor: "#38d9f5" },
  spike_forks: { range: "MELEE", isRanged: false, fxColor: "#e2e8f0" },
  twin_blasters: { range: "LONG", isRanged: true, fxColor: "#38d9f5" },
  harpoon_spear: { range: "LONG", isRanged: true, fxColor: "#ffd166" },
  flame_plow: { range: "MID", isRanged: false, fxColor: "#ff7a18" },
  shock_cannon: { range: "MID", isRanged: true, fxColor: "#c77dff" },
  chumbak_maw: { range: "MID", isRanged: false, fxColor: "#38d9f5" },
  bouncer_bumper: { range: "COUNTER", isRanged: false, fxColor: "#ffd166" },
  hawa_cannon: { range: "MID", isRanged: false, fxColor: "#7ce8ff" },
  kanta_net: { range: "MID", isRanged: true, fxColor: "#facc15" },
  // Upper weapons
  aari_saw: { range: "MELEE", isRanged: false, fxColor: "#ffb830" },
  hathoda_hammer: { range: "MELEE", isRanged: false, fxColor: "#ff7a18" },
  agni_rocket: { range: "LONG", isRanged: true, fxColor: "#ff5a36" },
  chakri_bar: { range: "MELEE", isRanged: false, fxColor: "#ffb830" },
  plasma_flail: { range: "MELEE", isRanged: false, isFlail: true, fxColor: "#c77dff" },
  charkha_flail: { range: "MELEE", isRanged: false, isFlail: true, fxColor: "#ff9f1c" },
  vajra_mortar: { range: "LONG", isRanged: true, fxColor: "#ffd166" },
  railgun_lance: { range: "LONG", isRanged: true, fxColor: "#38d9f5" },
  plasma_repeater: { range: "MID", isRanged: true, fxColor: "#00c2ff" },
  acid_lobber: { range: "MID", isRanged: true, fxColor: "#4ade80" },
  shrapnel_shotgun: { range: "MID", isRanged: true, fxColor: "#f59e0b" },
  bhanwar_vortex: { range: "MID", isRanged: true, fxColor: "#a855f7" },
  aghor_beam: { range: "MID", isRanged: true, fxColor: "#ff4d29" },
  byow_custom: { range: "CUSTOM", isRanged: false, fxColor: "#ffb830" },
};

export type PowerTier = "AGILE" | "OPTIMAL" | "OVERLOAD";

export interface PowerBudgetResult {
  used: number;
  capacity: number;
  ratio: number;
  tier: PowerTier;
  speedMult: number;
}

const CHASSIS_MW_CAP: Record<string, number> = {
  rakshasa: 122,
  gajraj: 120,
  indra: 118,
  garam: 114,
  kabadi: 104,
  gizmo: 104,
  trishul: 102,
  kankal: 102,
  lohar: 100,
  mayura: 98,
  bijli: 92,
  pankh: 92,
  baagh: 90,
  garuda: 88,
  hawa: 88,
  toofan: 84,
};

const PART_MW_COST: Record<string, number> = {
  // Front
  phatak_wedge: 18, chakki_drum: 26, kawach_shield: 32, tala_flipper: 24,
  daant_crusher: 30, boulder_plow: 34, tesla_ram: 28, spike_forks: 22,
  twin_blasters: 30, harpoon_spear: 28, flame_plow: 28, shock_cannon: 28,
  chumbak_maw: 26, bouncer_bumper: 30, hawa_cannon: 26, kanta_net: 24,
  // Upper
  aari_saw: 22, hathoda_hammer: 34, agni_rocket: 32, chakri_bar: 28,
  byow_custom: 26, vajra_mortar: 38, plasma_flail: 30, railgun_lance: 36,
  plasma_repeater: 28, acid_lobber: 30, shrapnel_shotgun: 26, charkha_flail: 32,
  bhanwar_vortex: 34, aghor_beam: 32,
  // Side
  none: 0, side_skirts: 14, spike_rails: 12, blade_wings: 10,
  taser_coils: 18, grappler_hook: 16, flame_jets: 16, buzz_saws: 14, smoke_canisters: 10,
  oil_slick: 14, emp_baffle: 18,
  // Back
  nitro_thrusters: 14, tail_spike: 10, reactive_shield: 18,
  mine_layer: 16, cryo_vent: 14, shock_anchors: 20,
};

/**
 * Reactor Power / Weight Budget (Armored Core VI EN Load — Introduction to Game Design).
 * Rewards lightweight AGILE builds (+8% speed) and curbs stacking all heaviest S-tier parts (-10%).
 */
export function computePowerBudget(loadout: BotLoadout): PowerBudgetResult {
  const capacity = CHASSIS_MW_CAP[loadout.body] ?? 100;
  const used =
    (PART_MW_COST[loadout.front] ?? 24) +
    (PART_MW_COST[loadout.upper] ?? 26) +
    (PART_MW_COST[loadout.side ?? "none"] ?? 0) +
    (PART_MW_COST[loadout.back ?? "none"] ?? 0);
  const ratio = used / capacity;
  if (ratio < 0.78) return { used, capacity, ratio, tier: "AGILE", speedMult: 1.08 };
  if (ratio <= 1.0) return { used, capacity, ratio, tier: "OPTIMAL", speedMult: 1.0 };
  return { used, capacity, ratio, tier: "OVERLOAD", speedMult: 0.9 };
}

export const SUDDEN_DEATH_SEC = 30;
export const FLIP_PANEL_CYCLE_SEC = 12;
export const FLIP_PANEL_WARN_SEC = 1.6;

export interface FlipPanelDef {
  id: string;
  x: number;
  z: number;
  radius: number;
}

/**
 * Deterministic BattleBots-TV floor flip-panel hazards (0 extra snapshot bytes!).
 */
export function getFlipPanels(
  arenaSize: "compact" | "standard" | "colossal" = "standard",
  baseOffset = 9.0
): FlipPanelDef[] {
  const s = ARENA_SIZE_MULT[arenaSize] ?? 1.12;
  const off = baseOffset * Math.min(1.25, s);
  return [
    { id: "fp_0", x: -off, z: off * 0.45, radius: 1.85 },
    { id: "fp_1", x: off, z: -off * 0.45, radius: 1.85 },
  ];
}

/**
 * Deterministic shrinking EMP ring radius during the final 30 seconds of a knockout match.
 * Returns null outside Sudden Death (or in training mode) — zero extra snapshot bytes needed!
 */
export function getSuddenDeathRingRadius(
  timeRemaining: number,
  arenaSize: "compact" | "standard" | "colossal" = "standard",
  baseRadius = DEFAULT_REMOTE_CONFIG.arenaRadius
): number | null {
  if (timeRemaining >= SUDDEN_DEATH_SEC) return null;
  const maxR = baseRadius * (ARENA_SIZE_MULT[arenaSize] ?? 1.12);
  const minR = Math.max(5.5, maxR * 0.24);
  const p = Math.max(0, Math.min(1, 1 - timeRemaining / SUDDEN_DEATH_SEC));
  return maxR - (maxR - minR) * p;
}

