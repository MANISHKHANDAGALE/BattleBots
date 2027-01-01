import { computeCustomWeaponStats, type Vec2 } from "./byow.js";
import {
  BACK_PARTS,
  BODY_PARTS,
  BOT_ROSTER_MAP,
  FRONT_PARTS,
  GARAGE_LIVERIES,
  SIDE_PARTS,
  SKIN_FINISHES,
  SKIN_PRINTS,
  UPPER_PARTS,
} from "./catalog.js";
import type {
  BackId,
  BodyId,
  BotInput,
  BotLoadout,
  BotState,
  CraneHazardState,
  FrontId,
  GarageId,
  KoReason,
  MatchPhase,
  MysteryItemType,
  PowerPadType,
  SideId,
  SimulationState,
  SkinFinishId,
  SkinPrintId,
  UpperId,
} from "./types.js";

const VALID_SIDE_IDS = new Set<string>(SIDE_PARTS.map((s) => s.id));
const VALID_BACK_IDS = new Set<string>(BACK_PARTS.map((b) => b.id));
const VALID_PRINT_IDS = new Set<string>(SKIN_PRINTS.map((p) => p.id));
const VALID_FINISH_IDS = new Set<string>(SKIN_FINISHES.map((f) => f.id));

export const DEFAULT_SAFE_LOADOUT: BotLoadout = {
  body: "lohar",
  front: "phatak_wedge",
  upper: "aari_saw",
  side: "none",
  back: "none",
  garage: "agni",
  skinPrint: "none",
  skinFinish: "metallic",
};

/** Round finite numeric value to 0.01 precision for compact network snapshots. */
export function q2(n: number): number {
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
}

/** Strictly validate and normalize an untrusted client BotLoadout against catalog.ts. */
export function sanitizeLoadout(raw: unknown): BotLoadout {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_SAFE_LOADOUT };
  const obj = raw as Record<string, unknown>;

  const body: BodyId =
    typeof obj.body === "string" && obj.body in BODY_PARTS ? (obj.body as BodyId) : DEFAULT_SAFE_LOADOUT.body;
  const front: FrontId =
    typeof obj.front === "string" && obj.front in FRONT_PARTS ? (obj.front as FrontId) : DEFAULT_SAFE_LOADOUT.front;
  const upper: UpperId =
    typeof obj.upper === "string" && obj.upper in UPPER_PARTS ? (obj.upper as UpperId) : DEFAULT_SAFE_LOADOUT.upper;
  const side: SideId =
    typeof obj.side === "string" && VALID_SIDE_IDS.has(obj.side) ? (obj.side as SideId) : "none";
  const back: BackId =
    typeof obj.back === "string" && VALID_BACK_IDS.has(obj.back) ? (obj.back as BackId) : "none";
  const garage: GarageId =
    typeof obj.garage === "string" && obj.garage in GARAGE_LIVERIES
      ? (obj.garage as GarageId)
      : DEFAULT_SAFE_LOADOUT.garage;
  const skinPrint: SkinPrintId =
    typeof obj.skinPrint === "string" && VALID_PRINT_IDS.has(obj.skinPrint)
      ? (obj.skinPrint as SkinPrintId)
      : "none";
  const skinFinish: SkinFinishId =
    typeof obj.skinFinish === "string" && VALID_FINISH_IDS.has(obj.skinFinish)
      ? (obj.skinFinish as SkinFinishId)
      : "metallic";

  const out: BotLoadout = { body, front, upper, side, back, garage, skinPrint, skinFinish };

  if (typeof obj.presetId === "string" && obj.presetId in BOT_ROSTER_MAP) {
    out.presetId = obj.presetId;
  }

  // Recompute BYOW weapon stats server-side from geometry so hacked stats cannot bypass ink caps.
  if (upper === "byow_custom" && obj.customWeapon && typeof obj.customWeapon === "object") {
    const cw = obj.customWeapon as Record<string, unknown>;
    const rawPts = Array.isArray(cw.points) ? cw.points.slice(0, 64) : [];
    const pts: Vec2[] = rawPts
      .filter((p): p is { x: unknown; y: unknown } => !!p && typeof p === "object")
      .map((p) => ({
        x: Math.max(-1, Math.min(1, Number(p.x) || 0)),
        y: Math.max(-1, Math.min(1, Number(p.y) || 0)),
      }));
    const safeName = typeof cw.name === "string" ? cw.name.replace(/[^\w\s-]/g, "").slice(0, 18) : "JUGAAD BLADE";
    const safeColor = typeof cw.color === "string" && /^#[0-9a-fA-F]{6}$/.test(cw.color) ? cw.color : "#ffb830";
    out.customWeapon = computeCustomWeaponStats(pts, safeName, safeColor);
  }

  return out;
}

/** Clamp and normalize an untrusted player input packet. */
export function sanitizeBotInput(raw: unknown): BotInput {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const mx = Number(obj.moveX);
  const mz = Number(obj.moveZ);
  const aim = Number(obj.aimAngle);
  const hc = Number(obj.heavyCharge);
  return {
    moveX: Number.isFinite(mx) ? Math.max(-1, Math.min(1, mx)) : 0,
    moveZ: Number.isFinite(mz) ? Math.max(-1, Math.min(1, mz)) : 0,
    aimAngle: Number.isFinite(aim) ? aim : 0,
    attack: Boolean(obj.attack),
    heavyCharge: Number.isFinite(hc) ? Math.max(0, Math.min(1, hc)) : undefined,
    dash: Boolean(obj.dash),
    emp: Boolean(obj.emp),
    patch: Boolean(obj.patch),
    sideAction: Boolean(obj.sideAction),
    useItem: Boolean(obj.useItem),
    overdrive: Boolean(obj.overdrive),
  };
}

/**
 * Compact quantized bot delta (tuple layout removes ~60% repeated JSON field names).
 * Static fields (name, loadout, stats, radius, maxHp) are sent once in `match_start`.
 */
export type QuantizedBotTuple = [
  id: string,
  x: number,
  y: number,
  z: number,
  vx: number,
  vy: number,
  vz: number,
  angle: number,
  spinVel: number,
  hp: number,
  charge: number,
  flags: number, // bit0:alive, bit1:clutchActive
  koCode: 0 | 1 | 2 | 3, // 0:none, 1:drain, 2:ring_out, 3:burst
  eliminations: number,
  damageDealt: number,
  rank: number,
  heldItem: MysteryItemType | 0,
  streakCount: number,
  comboCount: number,
  comboTimer: number,
  deployTimer: number,
  overclockTimer: number,
  overdriveTimer: number,
  dashShieldTimer: number,
  invincibleTimer: number,
  spikeRingTimer: number,
  stunTimer: number,
  flashTimer: number,
  attackCd: number,
  dashCd: number,
  empCd: number,
  patchCd: number,
  sideCd: number,
  dashMineCd: number,
  cryoSlowTimer: number,
  attackAnimTimer: number,
  spinPhase: number,
  lastHitBy: string | 0,
  lastHitTimer: number,
  smokeTimer: number,
  burnTimer: number,
  magnetTimer: number,
  heat: number,
  ventTimer: number,
  netTimer: number,
  baffleTimer: number,
];

export type QuantizedProjectileTuple = [
  id: string,
  ownerId: string,
  x: number,
  y: number,
  z: number,
  vx: number,
  vz: number,
  life: number,
  damage: number,
  knockback: number,
  color: string,
];

export type QuantizedPadTuple = [
  id: string,
  type: PowerPadType,
  x: number,
  z: number,
  radius: number,
  life: number,
  cooldown: number,
];

export type QuantizedCrateTuple = [
  id: string,
  alive: 0 | 1,
  respawnTimer: number,
  reward: "charge" | "hp" | "mystery",
];

export type QuantizedMineTuple = [
  id: string,
  ownerId: string,
  x: number,
  z: number,
  radius: number,
  armTimer: number,
  life: number,
];

export type QuantizedCraneTuple = [
  active: 0 | 1,
  x: number,
  z: number,
  radius: number,
  timer: number,
  maxTimer: number,
  cooldown: number,
];

export interface QuantizedSnapshot {
  ph: MatchPhase;
  t: number;
  tr: number;
  w: string | null;
  rs: number;
  np: number;
  nd: number;
  nm: number;
  b: QuantizedBotTuple[];
  pr: QuantizedProjectileTuple[];
  pd: QuantizedPadTuple[];
  cr: QuantizedCrateTuple[];
  mn: QuantizedMineTuple[];
  hz?: Array<[string, string, "oil" | "fire" | "vortex", number, number, number, number]>;
  kt?: [number, number, number, number, Record<string, number>];
  cn: QuantizedCraneTuple;
}

function encodeKo(r?: KoReason): 0 | 1 | 2 | 3 {
  if (r === "drain") return 1;
  if (r === "ring_out") return 2;
  if (r === "burst") return 3;
  return 0;
}

function decodeKo(c: 0 | 1 | 2 | 3): KoReason | undefined {
  if (c === 1) return "drain";
  if (c === 2) return "ring_out";
  if (c === 3) return "burst";
  return undefined;
}

/** Encode dynamic SimulationState into a compact quantized snapshot (~65-75% smaller than full JSON). */
export function encodeSnapshot(state: SimulationState): QuantizedSnapshot {
  return {
    ph: state.phase,
    t: q2(state.time),
    tr: q2(state.timeRemaining),
    w: state.winnerId,
    rs: state.rngState ?? 0,
    np: state.nextProjId ?? 1,
    nd: state.nextPadId ?? 1,
    nm: state.nextMineId ?? 1,
    b: state.bots.map((bot): QuantizedBotTuple => [
      bot.id,
      q2(bot.x),
      q2(bot.y),
      q2(bot.z),
      q2(bot.vx),
      q2(bot.vy),
      q2(bot.vz),
      q2(bot.angle),
      q2(bot.spinVel ?? 0),
      q2(bot.hp),
      q2(bot.charge),
      (bot.alive ? 1 : 0) | (bot.clutchActive ? 2 : 0),
      encodeKo(bot.koReason),
      bot.eliminations,
      q2(bot.damageDealt),
      bot.rank,
      bot.heldItem ?? 0,
      bot.streakCount,
      bot.comboCount,
      q2(bot.comboTimer),
      q2(bot.deployTimer),
      q2(bot.overclockTimer),
      q2(bot.overdriveTimer),
      q2(bot.dashShieldTimer),
      q2(bot.invincibleTimer),
      q2(bot.spikeRingTimer),
      q2(bot.stunTimer),
      q2(bot.flashTimer),
      q2(bot.attackCd),
      q2(bot.dashCd),
      q2(bot.empCd),
      q2(bot.patchCd),
      q2(bot.sideCd),
      q2(bot.dashMineCd ?? 0),
      q2(bot.cryoSlowTimer ?? 0),
      q2(bot.attackAnimTimer),
      q2(bot.spinPhase),
      bot.lastHitBy ?? 0,
      q2(bot.lastHitTimer),
      q2(bot.smokeTimer ?? 0),
      q2(bot.burnTimer ?? 0),
      q2(bot.magnetTimer ?? 0),
      q2(bot.heat ?? 0),
      q2(bot.ventTimer ?? 0),
      q2(bot.netTimer ?? 0),
      q2(bot.baffleTimer ?? 0),
    ]),
    pr: state.projectiles.map((p): QuantizedProjectileTuple => [
      p.id,
      p.ownerId,
      q2(p.x),
      q2(p.y),
      q2(p.z),
      q2(p.vx),
      q2(p.vz),
      q2(p.life),
      q2(p.damage),
      q2(p.knockback),
      p.color,
    ]),
    pd: state.pads.map((p): QuantizedPadTuple => [
      p.id,
      p.type,
      q2(p.x),
      q2(p.z),
      q2(p.radius),
      q2(p.life),
      q2(p.cooldown),
    ]),
    cr: state.crates.map((c): QuantizedCrateTuple => [
      c.id,
      c.alive ? 1 : 0,
      q2(c.respawnTimer),
      c.reward,
    ]),
    mn: state.mines.map((m): QuantizedMineTuple => [
      m.id,
      m.ownerId,
      q2(m.x),
      q2(m.z),
      q2(m.radius),
      q2(m.armTimer),
      q2(m.life),
    ]),
    hz: (state.hazards ?? []).map((h) => [h.id, h.ownerId, h.kind, q2(h.x), q2(h.z), q2(h.radius), q2(h.life)]),
    kt: state.koth ? [q2(state.koth.x), q2(state.koth.z), q2(state.koth.radius), q2(state.koth.moveTimer), state.koth.scores] : undefined,
    cn: [
      state.crane.active ? 1 : 0,
      q2(state.crane.x),
      q2(state.crane.z),
      q2(state.crane.radius),
      q2(state.crane.timer),
      q2(state.crane.maxTimer),
      q2(state.crane.cooldown),
    ],
  };
}

/** Apply a compact QuantizedSnapshot in place onto an existing client SimulationState. */
export function applyQuantizedSnapshot(state: SimulationState, snap: QuantizedSnapshot): void {
  state.phase = snap.ph;
  state.time = snap.t;
  state.timeRemaining = snap.tr;
  state.winnerId = snap.w;
  state.rngState = snap.rs;
  state.nextProjId = snap.np;
  state.nextPadId = snap.nd;
  state.nextMineId = snap.nm;

  const byId = new Map<string, BotState>();
  for (const bot of state.bots) byId.set(bot.id, bot);

  for (const t of snap.b) {
    const bot = byId.get(t[0]);
    if (!bot) continue;
    bot.x = t[1];
    bot.y = t[2];
    bot.z = t[3];
    bot.vx = t[4];
    bot.vy = t[5];
    bot.vz = t[6];
    bot.angle = t[7];
    bot.spinVel = t[8];
    bot.hp = t[9];
    bot.charge = t[10];
    bot.alive = (t[11] & 1) !== 0;
    bot.clutchActive = (t[11] & 2) !== 0;
    bot.koReason = decodeKo(t[12]);
    bot.eliminations = t[13];
    bot.damageDealt = t[14];
    bot.rank = t[15];
    bot.heldItem = t[16] === 0 ? null : t[16];
    bot.streakCount = t[17];
    bot.comboCount = t[18];
    bot.comboTimer = t[19];
    bot.deployTimer = t[20];
    bot.overclockTimer = t[21];
    bot.overdriveTimer = t[22];
    bot.dashShieldTimer = t[23];
    bot.invincibleTimer = t[24];
    bot.spikeRingTimer = t[25];
    bot.stunTimer = t[26];
    bot.flashTimer = t[27];
    bot.attackCd = t[28];
    bot.dashCd = t[29];
    bot.empCd = t[30];
    bot.patchCd = t[31];
    bot.sideCd = t[32];
    bot.dashMineCd = t[33];
    bot.cryoSlowTimer = t[34];
    bot.attackAnimTimer = t[35];
    bot.spinPhase = t[36];
    bot.lastHitBy = t[37] === 0 ? null : t[37];
    bot.lastHitTimer = t[38];
    bot.smokeTimer = t[39] ?? 0;
    bot.burnTimer = t[40] ?? 0;
    bot.magnetTimer = t[41] ?? 0;
    bot.heat = t[42] ?? 0;
    bot.ventTimer = t[43] ?? 0;
    bot.netTimer = t[44] ?? 0;
    bot.baffleTimer = t[45] ?? 0;
  }

  state.projectiles = snap.pr.map((p) => ({
    id: p[0],
    ownerId: p[1],
    x: p[2],
    y: p[3],
    z: p[4],
    vx: p[5],
    vz: p[6],
    life: p[7],
    damage: p[8],
    knockback: p[9],
    color: p[10],
  }));

  state.pads = snap.pd.map((p) => ({
    id: p[0],
    type: p[1],
    x: p[2],
    z: p[3],
    radius: p[4],
    life: p[5],
    cooldown: p[6],
  }));

  const crateById = new Map(state.crates.map((c) => [c.id, c]));
  for (const c of snap.cr) {
    const target = crateById.get(c[0]);
    if (!target) continue;
    target.alive = c[1] === 1;
    target.respawnTimer = c[2];
    target.reward = c[3];
  }

  state.mines = snap.mn.map((m) => ({
    id: m[0],
    ownerId: m[1],
    x: m[2],
    z: m[3],
    radius: m[4],
    armTimer: m[5],
    life: m[6],
  }));

  if (snap.hz) {
    state.hazards = snap.hz.map((h) => ({ id: h[0], ownerId: h[1], kind: h[2], x: h[3], z: h[4], radius: h[5], life: h[6] }));
  }
  if (snap.kt) {
    state.koth = { x: snap.kt[0], z: snap.kt[1], radius: snap.kt[2], moveTimer: snap.kt[3], scores: { ...snap.kt[4] } };
  }

  const crane: CraneHazardState = state.crane;
  crane.active = snap.cn[0] === 1;
  crane.x = snap.cn[1];
  crane.z = snap.cn[2];
  crane.radius = snap.cn[3];
  crane.timer = snap.cn[4];
  crane.maxTimer = snap.cn[5];
  crane.cooldown = snap.cn[6];
}

/** Fast shallow clone of SimulationState suitable for client-side prediction replay. */
export function cloneSimForPrediction(state: SimulationState): SimulationState {
  return {
    ...state,
    bots: state.bots.map((b) => ({ ...b })),
    projectiles: state.projectiles.map((p) => ({ ...p })),
    pads: state.pads.map((p) => ({ ...p })),
    crates: state.crates.map((c) => ({ ...c })),
    mines: state.mines.map((m) => ({ ...m })),
    hazards: (state.hazards ?? []).map((h) => ({ ...h })),
    koth: state.koth ? { ...state.koth, scores: { ...state.koth.scores } } : undefined,
    crane: { ...state.crane },
  };
}
