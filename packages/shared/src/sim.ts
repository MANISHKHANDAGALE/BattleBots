import { AI_PRESETS, BOT_ROSTER_MAP, UPPER_PARTS, computeStats } from "./catalog.js";
import {
  ARENA_LIST,
  ARENA_SIZE_MULT,
  DEFAULT_REMOTE_CONFIG,
  FLIP_PANEL_CYCLE_SEC,
  SUDDEN_DEATH_SEC,
  WEAPON_SPECS,
  computePowerBudget,
  getArenaShape,
  getFlipPanels,
  getSuddenDeathRingRadius,
  sampleArenaSDF,
} from "./config.js";
import type {
  AiDifficulty,
  AiTacticState,
  ArenaId,
  ArenaSize,
  BotInput,
  BotLoadout,
  BotState,
  FeedbackEvent,
  GameMode,
  KoReason,
  MysteryItemType,
  PowerPadType,
  RemoteConfig,
  SimulationState,
} from "./types.js";

function allocProjId(state: SimulationState): string {
  const n = state.nextProjId ?? 1;
  state.nextProjId = n + 1;
  return `proj_${n}`;
}
function allocPadId(state: SimulationState): string {
  const n = state.nextPadId ?? 1;
  state.nextPadId = n + 1;
  return `pad_${n}`;
}
function allocMineId(state: SimulationState): string {
  const n = state.nextMineId ?? 1;
  state.nextMineId = n + 1;
  return `mine_${n}`;
}

/** Deterministic Mulberry32 PRNG stored directly on SimulationState (Game Engine Architecture). */
export function nextRand(state: SimulationState): number {
  let t = ((state.rngState ?? 0x9e3779b9) + 0x6d2b79f5) | 0;
  state.rngState = t;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function createBot(id: string, name: string, isPlayer: boolean, loadout: BotLoadout, angle: number, spawnScale = 1.0): BotState {
  const stats = computeStats(loadout);
  const spawnR = 10.5 * spawnScale;
  return {
    id,
    name,
    isPlayer,
    loadout,
    stats,
    x: Math.cos(angle) * spawnR,
    y: 4.5, // drop-in height for Bakugan crate unfold
    z: Math.sin(angle) * spawnR,
    vx: 0,
    vy: 0,
    vz: 0,
    angle: Math.atan2(-Math.sin(angle), -Math.cos(angle)),
    radius: 0.92 + Math.max(0, stats.mass - 1) * 0.14,
    hp: stats.maxHp,
    maxHp: stats.maxHp,
    charge: 0,
    alive: true,
    eliminations: 0,
    damageDealt: 0,
    rank: 1,
    deployTimer: 0.72,
    overclockTimer: 0,
    overdriveTimer: 0,
    dashShieldTimer: 0,
    invincibleTimer: 0,
    spikeRingTimer: 0,
    heldItem: null,
    streakCount: 0,
    comboCount: 0,
    comboTimer: 0,
    clutchActive: false,
    stunTimer: 0,
    flashTimer: 0,
    attackCd: 0,
    dashCd: 0,
    empCd: 0,
    patchCd: 0,
    sideCd: 0,
    attackAnimTimer: 0,
    spinPhase: 0,
    lastHitBy: null,
    lastHitTimer: 0,
  };
}

function createArenaPillars(arenaId: ArenaId = "mumbai_dockyard") {
  if (arenaId === "jaipur_stepwell") {
    // 6-pillar tight courtyard stepwell layout
    return [0, 1, 2, 3, 4, 5].map((i) => {
      const a = (i / 6) * Math.PI * 2;
      return { id: `pillar_${i}`, x: Math.cos(a) * 8.4, z: Math.sin(a) * 8.4, radius: 1.05 };
    });
  }
  if (arenaId === "ladakh_glacier") {
    // 3 wide ice pillars leaving massive slippery drift lanes
    return [0, 1, 2].map((i) => {
      const a = (i / 3) * Math.PI * 2 - Math.PI / 2;
      return { id: `pillar_${i}`, x: Math.cos(a) * 10.6, z: Math.sin(a) * 10.6, radius: 1.35 };
    });
  }
  if (arenaId === "hyderabad_neon") {
    // Tight inner neon pinball ring
    return [0, 1, 2, 3].map((i) => {
      const a = (i / 4) * Math.PI * 2;
      return { id: `pillar_${i}`, x: Math.cos(a) * 6.2, z: Math.sin(a) * 6.2, radius: 0.92 };
    });
  }
  if (arenaId === "sundarbans_mud") {
    // 5 irregular jungle mangrove stump pillars
    return [0, 1, 2, 3, 4].map((i) => {
      const a = (i / 5) * Math.PI * 2 + 0.3;
      const dist = i % 2 === 0 ? 7.6 : 12.2;
      return { id: `pillar_${i}`, x: Math.cos(a) * dist, z: Math.sin(a) * dist, radius: 1.15 };
    });
  }
  if (arenaId === "thar_scraplands") {
    // 2 wide outer scrapyard pillars with open center brawl
    return [
      { id: "pillar_0", x: -11.4, z: 0, radius: 1.4 },
      { id: "pillar_1", x: 11.4, z: 0, radius: 1.4 },
    ];
  }
  if (arenaId === "varanasi_ghat") {
    // 4 wide outer ghat pillars leaving an expansive festival center
    return [0, 1, 2, 3].map((i) => {
      const a = (i * Math.PI) / 2;
      return { id: `pillar_${i}`, x: Math.cos(a) * 13.0, z: Math.sin(a) * 13.0, radius: 1.1 };
    });
  }
  // Mumbai Dockyard: classic 4 diagonal bumper pillars
  const dist = 9.2;
  return [0, 1, 2, 3].map((i) => {
    const a = (i * Math.PI) / 2 + Math.PI / 4;
    return { id: `pillar_${i}`, x: Math.cos(a) * dist, z: Math.sin(a) * dist, radius: 1.05 };
  });
}

function createScrapCrates(isTraining = false, arenaId: ArenaId = "mumbai_dockyard") {
  if (isTraining) {
    return [
      { id: "crate_0", x: -8.5, z: -6.5, radius: 0.85, alive: true, respawnTimer: 0, reward: "charge" as const },
      { id: "crate_1", x: -8.5, z: 6.5, radius: 0.85, alive: true, respawnTimer: 0, reward: "hp" as const },
      { id: "crate_2", x: -12.0, z: 0, radius: 0.85, alive: true, respawnTimer: 0, reward: "mystery" as const },
      { id: "crate_3", x: 11.5, z: 6.5, radius: 0.85, alive: true, respawnTimer: 0, reward: "mystery" as const },
    ];
  }
  if (arenaId === "mumbai_dockyard") {
    // Linear barge duel lanes
    return [
      { id: "crate_0", x: -14.0, z: -7.5, radius: 0.85, alive: true, respawnTimer: 0, reward: "charge" as const },
      { id: "crate_1", x: 14.0, z: 7.5, radius: 0.85, alive: true, respawnTimer: 0, reward: "hp" as const },
      { id: "crate_2", x: -14.0, z: 7.5, radius: 0.85, alive: true, respawnTimer: 0, reward: "mystery" as const },
      { id: "crate_3", x: 14.0, z: -7.5, radius: 0.85, alive: true, respawnTimer: 0, reward: "mystery" as const },
    ];
  }
  if (arenaId === "ladakh_glacier") {
    // Wide oval high-speed ends
    return [
      { id: "crate_0", x: -16.5, z: 0, radius: 0.85, alive: true, respawnTimer: 0, reward: "mystery" as const },
      { id: "crate_1", x: 16.5, z: 0, radius: 0.85, alive: true, respawnTimer: 0, reward: "mystery" as const },
      { id: "crate_2", x: 0, z: -9.5, radius: 0.85, alive: true, respawnTimer: 0, reward: "charge" as const },
      { id: "crate_3", x: 0, z: 9.5, radius: 0.85, alive: true, respawnTimer: 0, reward: "hp" as const },
    ];
  }
  if (arenaId === "thar_scraplands") {
    // Staggered scrap ambush pockets
    return [
      { id: "crate_0", x: -9.5, z: -9.0, radius: 0.85, alive: true, respawnTimer: 0, reward: "mystery" as const },
      { id: "crate_1", x: 9.5, z: -9.0, radius: 0.85, alive: true, respawnTimer: 0, reward: "charge" as const },
      { id: "crate_2", x: -9.5, z: 9.0, radius: 0.85, alive: true, respawnTimer: 0, reward: "hp" as const },
      { id: "crate_3", x: 9.5, z: 9.0, radius: 0.85, alive: true, respawnTimer: 0, reward: "mystery" as const },
    ];
  }
  return [
    { id: "crate_0", x: 0, z: -6.4, radius: 0.85, alive: true, respawnTimer: 0, reward: "charge" as const },
    { id: "crate_1", x: 0, z: 6.4, radius: 0.85, alive: true, respawnTimer: 0, reward: "hp" as const },
    { id: "crate_2", x: -7.2, z: 0, radius: 0.85, alive: true, respawnTimer: 0, reward: "mystery" as const },
    { id: "crate_3", x: 7.2, z: 0, radius: 0.85, alive: true, respawnTimer: 0, reward: "mystery" as const },
  ];
}

function createBoostStrips(arenaId: ArenaId = "mumbai_dockyard") {
  if (arenaId === "mumbai_dockyard") {
    // Parallel dockyard drag strips!
    return [
      { id: "boost_0", x: 0, z: -8.5, angle: 0, radius: 2.1 },
      { id: "boost_1", x: 0, z: 8.5, angle: Math.PI, radius: 2.1 },
      { id: "boost_2", x: -12.5, z: 0, angle: 0, radius: 2.1 },
      { id: "boost_3", x: 12.5, z: 0, angle: Math.PI, radius: 2.1 },
    ];
  }
  if (arenaId === "ladakh_glacier") {
    // Oval speedway sweeping lanes
    return [
      { id: "boost_0", x: -6.5, z: -10.2, angle: 0, radius: 2.1 },
      { id: "boost_1", x: 6.5, z: 10.2, angle: Math.PI, radius: 2.1 },
      { id: "boost_2", x: 15.5, z: 0, angle: Math.PI / 2, radius: 2.1 },
      { id: "boost_3", x: -15.5, z: 0, angle: -Math.PI / 2, radius: 2.1 },
    ];
  }
  if (arenaId === "hyderabad_neon") {
    // Diagonal slingshots aimed at center overcharge pad!
    return [0, 1, 2, 3].map((i) => {
      const a = (i * Math.PI) / 2 + Math.PI / 4;
      return {
        id: `boost_${i}`,
        x: Math.cos(a) * 11.4,
        z: Math.sin(a) * 11.4,
        angle: a + Math.PI,
        radius: 2.1,
      };
    });
  }
  if (arenaId === "varanasi_ghat") {
    // Diamond corner boost launches
    return [0, 1, 2, 3].map((i) => {
      const a = (i * Math.PI) / 2;
      return {
        id: `boost_${i}`,
        x: Math.cos(a) * 14.5,
        z: Math.sin(a) * 14.5,
        angle: a + Math.PI,
        radius: 2.1,
      };
    });
  }
  const r = 12.6;
  return [0, 1, 2, 3].map((i) => {
    const a = (i * Math.PI) / 2;
    return {
      id: `boost_${i}`,
      x: Math.cos(a) * r,
      z: Math.sin(a) * r,
      angle: a + Math.PI / 2,
      radius: 2.1,
    };
  });
}

export function createTrainingState(
  playerLoadout: BotLoadout,
  arenaId: ArenaId = "mumbai_dockyard",
  arenaSize: ArenaSize = "standard"
): SimulationState {
  const sc = ARENA_SIZE_MULT[arenaSize] ?? 1.12;
  const player = createBot("player", "YOU", true, { ...playerLoadout }, Math.PI * 0.5, sc);
  player.x = -3.8;
  player.z = 0;
  player.y = 0;
  player.angle = 0;
  player.deployTimer = 0.4;

  const dummy = createBot(
    "dummy",
    "DUMMY BOT",
    false,
    { body: "lohar", front: "kawach_shield", upper: "hathoda_hammer", garage: "dhatu" },
    0
  );
  dummy.x = 3.2;
  dummy.z = 0;
  dummy.y = 0;
  dummy.angle = Math.PI;
  dummy.deployTimer = 0.4;
  dummy.maxHp = 180;
  dummy.hp = 180;

  return {
    phase: "battle",
    mode: "training",
    arenaId,
    arenaSize,
    time: 0,
    timeRemaining: 999,
    bots: [player, dummy],
    projectiles: [],
    pads: [
      { id: "pad_1", type: "overcharge", x: 0, z: -4.2, radius: 1.5, life: 999, cooldown: 0 },
      { id: "pad_2", type: "repair", x: 0, z: 4.2, radius: 1.5, life: 999, cooldown: 0 },
    ],
    nextProjId: 1,
    nextPadId: 3,
    nextMineId: 1,
    pillars: createArenaPillars(arenaId).map((p) => ({ ...p, x: p.x * sc, z: p.z * sc })),
    crates: createScrapCrates(true, arenaId).map((c) => ({ ...c, x: c.x * sc, z: c.z * sc })),
    mines: [],
    boostStrips: createBoostStrips(arenaId).map((b) => ({ ...b, x: b.x * sc, z: b.z * sc })),
    crane: { active: false, x: 0, z: 0, radius: 2.3, timer: 0, maxTimer: 2.4, cooldown: 999 },
    launchTimer: 0,
    launchNeedle: 0.5,
    launchDir: 1,
    launchAttempted: true,
    launchQuality: "none",
    padSpawnTimer: 999,
    winnerId: null,
  };
}

export function createMatchState(
  playerLoadout: BotLoadout,
  playerName = "YOU",
  arenaId: ArenaId = "mumbai_dockyard",
  arenaSize: ArenaSize = "standard",
  seed = 0x51a7c3,
  aiDifficulty: AiDifficulty = "pro",
  gameMode: GameMode = "knockout"
): SimulationState {
  const sc = ARENA_SIZE_MULT[arenaSize] ?? 1.12;
  const bots: BotState[] = [];
  let s = seed | 0;
  const seedRand = () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const shuffled = [...AI_PRESETS].sort(() => seedRand() - 0.5).slice(0, 3);
  bots.push(createBot("player", playerName, true, { ...playerLoadout }, Math.PI * 0.5, sc));
  shuffled.forEach((p, idx) => {
    bots.push(createBot(`ai_${idx}`, p.name, false, { ...p.loadout }, Math.PI * 0.5 + ((idx + 1) * Math.PI) / 2, sc));
  });

  const kothScores: Record<string, number> = {};
  for (const b of bots) kothScores[b.id] = 0;

  return {
    phase: "battle", // Instant action! No 3-second click mini-game blocking entry.
    mode: gameMode,
    arenaId,
    arenaSize,
    aiDifficulty,
    time: 0,
    timeRemaining: gameMode === "koth" ? 120 : DEFAULT_REMOTE_CONFIG.matchDuration,
    bots: bots.map((b) => ({
      ...b,
      y: 0,
      deployTimer: 0.48,
      jumpCharges: b.loadout.body === "pankh" ? 2 : 0,
    })),
    projectiles: [],
    pads: [
      { id: "pad_1", type: "overcharge", x: 0, z: 0, radius: 1.55, life: 16, cooldown: 0 },
    ],
    hazards: [],
    koth:
      gameMode === "koth"
        ? { x: 0, z: 0, radius: 4.8 * Math.min(1.25, sc), moveTimer: 22, scores: kothScores }
        : undefined,
    nextProjId: 1,
    nextPadId: 2,
    nextMineId: 1,
    rngState: seed | 0,
    pillars: createArenaPillars(arenaId).map((p) => ({ ...p, x: p.x * sc, z: p.z * sc })),
    crates: createScrapCrates(false, arenaId).map((c) => ({ ...c, x: c.x * sc, z: c.z * sc })),
    mines: [],
    boostStrips: createBoostStrips(arenaId).map((b) => ({ ...b, x: b.x * sc, z: b.z * sc })),
    crane: {
      active: false,
      x: 0,
      z: 0,
      radius: 2.3,
      timer: 0,
      maxTimer: 2.4,
      cooldown: 6.5,
    },
    launchTimer: 0,
    launchNeedle: 0.5,
    launchDir: 1,
    launchAttempted: true,
    launchQuality: "none",
    padSpawnTimer: 5.5,
    winnerId: null,
  };
}

export function attemptLaunch(state: SimulationState, events: FeedbackEvent[]): void {
  if (state.phase !== "launch" || state.launchAttempted) return;
  state.launchAttempted = true;
  const dist = Math.abs(state.launchNeedle - 0.5);
  const player = state.bots.find((b) => b.isPlayer);
  if (dist <= 0.13) {
    state.launchQuality = "perfect";
    if (player) {
      player.overclockTimer = 3.2;
      player.charge = 30;
    }
    events.push({ type: "soundEvent", cue: "launch_perfect" });
    events.push({ type: "cameraZoom", amount: 1.6, ms: 260 });
  } else if (dist <= 0.28) {
    state.launchQuality = "good";
    if (player) {
      player.overclockTimer = 1.6;
      player.charge = 15;
    }
    events.push({ type: "soundEvent", cue: "launch_go" });
  } else {
    state.launchQuality = "none";
    events.push({ type: "soundEvent", cue: "countdown" });
  }
}

const AI_PROFILES: Record<
  AiDifficulty,
  {
    aimJitter: number;
    leadScale: number;
    atkProb: number;
    dashProb: number;
    abilityProb: number;
    speedFactor: number;
    patchHp: number;
  }
> = {
  rookie: {
    aimJitter: 0.36,
    leadScale: 0.35,
    atkProb: 0.52,
    dashProb: 0.35,
    abilityProb: 0.35,
    speedFactor: 0.86,
    patchHp: 0.28,
  },
  pro: {
    aimJitter: 0.16,
    leadScale: 0.88,
    atkProb: 1.0,
    dashProb: 1.0,
    abilityProb: 1.0,
    speedFactor: 1.0,
    patchHp: 0.36,
  },
  apex: {
    aimJitter: 0.05,
    leadScale: 1.12,
    atkProb: 1.42,
    dashProb: 1.5,
    abilityProb: 1.55,
    speedFactor: 1.08,
    patchHp: 0.44,
  },
};

export function computeAiInput(bot: BotState, state: SimulationState, cfg: RemoteConfig): BotInput {
  const input: BotInput = {
    moveX: 0,
    moveZ: 0,
    aimAngle: bot.angle,
    attack: false,
    dash: false,
    emp: false,
    patch: false,
    sideAction: false,
    useItem: false,
    overdrive: false,
  };
  if (!bot.alive || bot.stunTimer > 0) return input;

  const prof = AI_PROFILES[state.aiDifficulty ?? "pro"];
  const empRingR =
    state.mode !== "training" ? getSuddenDeathRingRadius(state.timeRemaining, state.arenaSize, cfg.arenaRadius) : null;

  // Find nearest alive non-smoked target (smoke_canisters breaks AI lock!)
  let target: BotState | null = null;
  let bestDist = Infinity;
  for (const other of state.bots) {
    if (!other.alive || other.id === bot.id || (other.smokeTimer ?? 0) > 0) continue;
    const d = Math.hypot(other.x - bot.x, other.z - bot.z);
    if (d < bestDist) {
      bestDist = d;
      target = other;
    }
  }

  // Classify loadout range role for FSM + tactical positioning
  const isLong =
    bot.loadout.upper === "railgun_lance" ||
    bot.loadout.upper === "vajra_mortar" ||
    bot.loadout.front === "twin_blasters" ||
    bot.loadout.front === "harpoon_spear";
  const isMid =
    bot.loadout.upper === "agni_rocket" ||
    bot.loadout.upper === "plasma_repeater" ||
    bot.loadout.upper === "acid_lobber" ||
    bot.loadout.upper === "shrapnel_shotgun" ||
    bot.loadout.front === "tesla_ram" ||
    bot.loadout.front === "flame_plow" ||
    bot.loadout.front === "shock_cannon";
  const isFlipper =
    bot.loadout.front === "tala_flipper" ||
    bot.loadout.front === "phatak_wedge" ||
    bot.loadout.front === "boulder_plow";
  const isMagnet = bot.loadout.front === "chumbak_maw";
  const desiredRange = isLong ? 11.4 : isMid ? 6.4 : 2.6;

  // Emergency hazard checks (override hysteresis immediately so AI never dies foolishly!)
  const distCenter = Math.hypot(bot.x, bot.z);
  const inCraneDanger =
    state.crane.active &&
    state.crane.timer < 1.45 &&
    Math.hypot(bot.x - state.crane.x, bot.z - state.crane.z) < state.crane.radius + 1.8;
  const outsideEmpRing = empRingR !== null && distCenter > empRingR - 1.6;
  let nearMine: { x: number; z: number; d: number } | null = null;
  for (const m of state.mines) {
    if (m.ownerId === bot.id) continue;
    const md = Math.hypot(bot.x - m.x, bot.z - m.z);
    if (md < m.radius + 3.4) {
      nearMine = { x: m.x, z: m.z, d: md };
      break;
    }
  }

  // Hysteresis FSM (Artificial Intelligence for Games): commit >= 0.65s unless emergency hazard!
  const repairPad = state.pads.find((p) => p.type === "repair" && p.cooldown <= 0) ?? null;
  let bestCrateDist = 9.5;
  let bestCrate: { x: number; z: number } | null = null;
  if (!bot.heldItem) {
    for (const cr of state.crates) {
      if (!cr.alive) continue;
      const cd = Math.hypot(cr.x - bot.x, cr.z - bot.z);
      if (cd < bestCrateDist && (empRingR === null || Math.hypot(cr.x, cr.z) < empRingR - 1.0)) {
        bestCrateDist = cd;
        bestCrate = cr;
      }
    }
  }

  let nextState: AiTacticState = bot.aiState ?? "ENGAGE";
  let stateTimer = Math.max(0, (bot.aiStateTimer ?? 0) - cfg.fixedDt);
  if (inCraneDanger || outsideEmpRing || nearMine) {
    nextState = "EVADE_HAZARD";
    stateTimer = 0.45;
  } else if (stateTimer <= 0) {
    if (bot.hp < bot.maxHp * 0.52 && repairPad) {
      nextState = "RETREAT_HEAL";
    } else if (bot.hp >= bot.maxHp * 0.55 && bestCrate) {
      nextState = "FETCH_CRATE";
    } else if (target && (isLong || isMid) && bestDist < desiredRange * 0.78) {
      nextState = "KITE";
    } else if (target && !isLong && bestDist < 7.2) {
      nextState = "FLANK";
    } else {
      nextState = "ENGAGE";
    }
    stateTimer = 0.65;
  }
  bot.aiState = nextState;
  bot.aiStateTimer = stateTimer;

  // 2D Potential-Flow Obstacle Avoidance around pillars
  for (const pillar of state.pillars) {
    const px = bot.x - pillar.x;
    const pz = bot.z - pillar.z;
    const pd = Math.hypot(px, pz);
    const influence = pillar.radius + bot.radius + 3.2;
    if (pd > 0.01 && pd < influence) {
      const strength = Math.pow(1 - pd / influence, 2) * 2.4;
      const nx = px / pd;
      const nz = pz / pd;
      input.moveX += (nx - nz * 0.55) * strength;
      input.moveZ += (nz + nx * 0.55) * strength;
    }
  }

  // Boids Separation Steering (prevent AI clumping)
  for (const other of state.bots) {
    if (!other.alive || other.id === bot.id || other.isPlayer) continue;
    const sx = bot.x - other.x;
    const sz = bot.z - other.z;
    const sd = Math.hypot(sx, sz);
    if (sd > 0.01 && sd < 5.5) {
      const sep = (1 - sd / 5.5) * 0.85;
      input.moveX += (sx / sd) * sep;
      input.moveZ += (sz / sd) * sep;
    }
  }

  // Exact SDF stadium wall avoidance
  const arenaShape = getArenaShape(state.arenaId, state.arenaSize);
  const wallSdf = sampleArenaSDF(bot.x, bot.z, arenaShape);
  if (wallSdf.dist > -3.8) {
    const push = Math.min(1.6, (wallSdf.dist + 3.8) * 0.55);
    input.moveX -= wallSdf.nx * push;
    input.moveZ -= wallSdf.nz * push;
  }

  // Execute FSM state steering
  if (nextState === "EVADE_HAZARD") {
    if (outsideEmpRing && distCenter > 0.05) {
      input.moveX -= (bot.x / distCenter) * 2.1;
      input.moveZ -= (bot.z / distCenter) * 2.1;
    }
    if (inCraneDanger) {
      const cx = bot.x - state.crane.x;
      const cz = bot.z - state.crane.z;
      const cd = Math.hypot(cx, cz);
      input.moveX += (cx / Math.max(0.01, cd)) * 1.9;
      input.moveZ += (cz / Math.max(0.01, cd)) * 1.9;
      if (bot.dashCd <= 0 && nextRand(state) < 0.75 * prof.dashProb) input.dash = true;
    }
    if (nearMine) {
      const mx = bot.x - nearMine.x;
      const mz = bot.z - nearMine.z;
      const push = (1 - nearMine.d / 4.2) * 1.85;
      input.moveX += (mx / Math.max(0.05, nearMine.d)) * push;
      input.moveZ += (mz / Math.max(0.05, nearMine.d)) * push;
    }
  } else if (nextState === "RETREAT_HEAL" && repairPad) {
    const rx = repairPad.x - bot.x;
    const rz = repairPad.z - bot.z;
    const rd = Math.hypot(rx, rz);
    if (rd > 0.4) {
      input.moveX += (rx / rd) * 1.3;
      input.moveZ += (rz / rd) * 1.3;
    }
  } else if (nextState === "FETCH_CRATE" && bestCrate) {
    const cd = Math.hypot(bestCrate.x - bot.x, bestCrate.z - bot.z);
    if (cd > 0.45) {
      input.moveX += ((bestCrate.x - bot.x) / cd) * 0.95;
      input.moveZ += ((bestCrate.z - bot.z) / cd) * 0.95;
    }
  }

  // Low HP patch (scaled by difficulty)
  if (bot.hp < bot.maxHp * prof.patchHp && bot.patchCd <= 0 && nextRand(state) < 0.045 * prof.abilityProb) {
    input.patch = true;
  }

  // Use held Mystery Item tactically
  if (bot.heldItem && target && nextRand(state) < 0.035 * prof.abilityProb) {
    if (
      bot.heldItem === "shield" ||
      (bot.heldItem === "spike" && bestDist < 5.5) ||
      (bot.heldItem === "mine" && bestDist < 6.0) ||
      (bot.heldItem === "rocket" && bestDist < 14.5)
    ) {
      input.useItem = true;
    }
  }

  if (target) {
    const rawD = Math.hypot(target.x - bot.x, target.z - bot.z);
    const baseLead = isLong ? Math.min(0.42, rawD * 0.024) : isMid ? Math.min(0.22, rawD * 0.015) : 0;
    const leadT = baseLead * prof.leadScale;
    const dx = target.x + target.vx * leadT - bot.x;
    const dz = target.z + target.vz * leadT - bot.z;
    const d = Math.hypot(dx, dz);
    const jitter = Math.sin(state.time * 2.7 + bot.x * 0.5) * prof.aimJitter * (isLong ? 0.8 : 1.0);
    input.aimAngle = Math.atan2(dz, dx) + jitter;

    const dirX = dx / Math.max(0.01, d);
    const dirZ = dz / Math.max(0.01, d);

    if (nextState === "KITE") {
      input.moveX -= dirX * 0.72;
      input.moveZ -= dirZ * 0.72;
      const strafeSign = bot.id.charCodeAt(bot.id.length - 1) % 2 === 0 ? 1 : -1;
      input.moveX += -dirZ * 0.42 * strafeSign;
      input.moveZ += dirX * 0.42 * strafeSign;
    } else if (nextState === "FLANK") {
      if (isFlipper) {
        // Flipper role tactic: angle behind the target relative to nearest arena wall to score WALL SLAM!
        const targetWall = sampleArenaSDF(target.x, target.z, arenaShape);
        const stageX = target.x - targetWall.nx * 3.1;
        const stageZ = target.z - targetWall.nz * 3.1;
        const sx = stageX - bot.x;
        const sz = stageZ - bot.z;
        const sd = Math.hypot(sx, sz);
        if (sd > 0.6) {
          input.moveX += (sx / sd) * 0.92;
          input.moveZ += (sz / sd) * 0.92;
        }
      } else {
        const flankSign = bot.id.charCodeAt(bot.id.length - 1) % 2 === 0 ? 1 : -1;
        input.moveX += -dirZ * 0.62 * flankSign + dirX * 0.28;
        input.moveZ += dirX * 0.62 * flankSign + dirZ * 0.28;
      }
    } else if (nextState === "ENGAGE") {
      input.moveX += dirX * 0.92;
      input.moveZ += dirZ * 0.92;
    }

    // Mine-layer role tactic: dash across pursuit chokepoints to drop a trap mine!
    if (bot.loadout.back === "mine_layer" && d < 7.2 && bot.dashCd <= 0 && (bot.dashMineCd ?? 0) <= 0 && nextRand(state) < 0.045 * prof.abilityProb) {
      input.moveX += -dirZ * 1.1;
      input.moveZ += dirX * 1.1;
      input.dash = true;
    }

    // Chumbak Maw magnet role tactic: aggressively pull retreating / repair-camping targets!
    const targetOnRepair = repairPad && Math.hypot(target.x - repairPad.x, target.z - repairPad.z) < 3.6;
    if (isMagnet && ((d > 4.0 && d < 9.4) || targetOnRepair) && bot.attackCd <= 0 && nextRand(state) < 0.14 * prof.atkProb) {
      input.attack = true;
    } else if (d < 3.5 && bot.attackCd <= 0 && nextRand(state) < 0.09 * prof.atkProb) {
      input.attack = true;
    } else if (isMid && d < 10.8 && bot.attackCd <= 0 && nextRand(state) < 0.06 * prof.atkProb) {
      input.attack = true;
    } else if (isLong && d < 17.8 && bot.attackCd <= 0 && nextRand(state) < 0.07 * prof.atkProb) {
      input.attack = true;
    }

    // Active side tactical weapons
    if (bot.sideCd <= 0 && bot.loadout.side && bot.loadout.side !== "none" && bot.loadout.side !== "side_skirts" && bot.loadout.side !== "spike_rails" && bot.loadout.side !== "blade_wings") {
      const sideRange = bot.loadout.side === "grappler_hook" ? 15.5 : 6.6;
      if (d < sideRange && d > 1.8 && nextRand(state) < 0.018 * prof.abilityProb) {
        input.sideAction = true;
      }
    }

    if (d > 4.5 && d < 8.4 && bot.dashCd <= 0 && nextRand(state) < 0.01 * prof.dashProb) {
      input.dash = true;
    }
    if (d < 3.8 && bot.empCd <= 0 && nextRand(state) < 0.008 * prof.abilityProb) {
      input.emp = true;
    }
    if (bot.charge >= 100 && d < 4.8 && nextRand(state) < 0.035 * prof.abilityProb) {
      input.overdrive = true;
    }
  }

  const len = Math.hypot(input.moveX, input.moveZ);
  if (len > 1) {
    input.moveX /= len;
    input.moveZ /= len;
  }
  input.moveX *= prof.speedFactor;
  input.moveZ *= prof.speedFactor;
  return input;
}

function applyDamage(
  target: BotState,
  attacker: BotState | null,
  amount: number,
  kbX: number,
  kbZ: number,
  isHeavyHit: boolean,
  events: FeedbackEvent[],
  cfg: RemoteConfig
): void {
  if (!target.alive) return;
  if (target.invincibleTimer > 0) {
    events.push({ type: "sparks", x: target.x, y: Math.max(0.7, target.y + 0.8), z: target.z, color: "#ffd166", count: 6, speed: 5 });
    return;
  }
  const isHeavy = isHeavyHit;
  // Brief dash deflect frames reward aggressive dodging (50% damage reduction)
  const shieldMult = target.dashShieldTimer > 0 ? 0.5 : 1.0;

  // Directional Armor & Flanking Crits (makes positioning & drifting matter!)
  const atkPower = attacker?.loadout.presetId ? BOT_ROSTER_MAP[attacker.loadout.presetId]?.power : undefined;
  const tgtPower = target.loadout.presetId ? BOT_ROSTER_MAP[target.loadout.presetId]?.power : undefined;

  let armorMult = tgtPower === "iron_guard" ? 0.82 : 1.0;
  let flankTag: string | null = null;
  if (attacker) {
    const toAtkX = attacker.x - target.x;
    const toAtkZ = attacker.z - target.z;
    const toAtkLen = Math.hypot(toAtkX, toAtkZ) || 1;
    const fwdX = Math.cos(target.angle);
    const fwdZ = Math.sin(target.angle);
    const facingDot = (toAtkX * fwdX + toAtkZ * fwdZ) / toAtkLen;
    if (facingDot < -0.32) {
      if (target.loadout.side === "side_skirts") {
        flankTag = "SKIRT!";
      } else {
        armorMult *= atkPower === "thermal_burn" ? 1.7 : 1.45;
        flankTag = "FLANK!";
      }
      if (target.loadout.back === "tail_spike") {
        attacker.hp = Math.max(1, attacker.hp - 6);
      }
    } else if (
      atkPower !== "armor_pierce" &&
      attacker.loadout.upper !== "hathoda_hammer" &&
      attacker.loadout.front !== "daant_crusher" &&
      attacker.loadout.front !== "spike_forks" &&
      facingDot > 0.55 &&
      (target.loadout.front === "kawach_shield" || target.loadout.front === "phatak_wedge")
    ) {
      armorMult *= 0.65;
      flankTag = "BLOCK";
      attacker.vx -= (toAtkX / toAtkLen) * 5.2;
      attacker.vz -= (toAtkZ / toAtkLen) * 5.2;
    }
    if (target.loadout.side === "spike_rails") {
      attacker.hp = Math.max(1, attacker.hp - Math.round(amount * 0.18));
    }
    // Unique signature passives!
    if (atkPower === "bleed_shred" && target.hp < target.maxHp * 0.6) armorMult *= 1.2;
    if (atkPower === "overheat_saw" && attacker.comboCount >= 2) armorMult *= 1 + attacker.comboCount * 0.08;
    if (atkPower === "arc_chain") target.charge = Math.max(0, target.charge - 10);
    if (atkPower === "scrap_leech") attacker.hp = Math.min(attacker.maxHp, attacker.hp + 3);
    if (atkPower === "tusk_slam" && isHeavy) target.stunTimer = Math.max(target.stunTimer, 0.35);
    if (atkPower === "shock_stun" && isHeavy) target.stunTimer = Math.max(target.stunTimer, 0.5);
    if (tgtPower === "thorns_reflect" && !attacker.clutchActive) {
      attacker.hp = Math.max(1, attacker.hp - Math.round(amount * 0.16));
    }
  }

  // Fair AI damage scaling + Anti-range-spam Rock-Paper-Scissors counterplay (+18% close-range damage vs dual-ranged bots!)
  const isTargetDualRanged =
    ["twin_blasters", "harpoon_spear", "shock_cannon"].includes(target.loadout.front) &&
    ["agni_rocket", "vajra_mortar", "railgun_lance", "plasma_repeater", "acid_lobber"].includes(target.loadout.upper);
  const closeCounterMult =
    isTargetDualRanged && attacker && Math.hypot(attacker.x - target.x, attacker.z - target.z) < 4.4 ? 1.18 : 1.0;
  const fairnessMult = attacker && !attacker.isPlayer && target.isPlayer ? 0.72 : 1.0;
  // Garam Thermal Tank: heat ramps melee damage up to +28% (auto-vents at 100%)
  const garamAtkMult =
    attacker?.loadout.body === "garam" && !WEAPON_SPECS[attacker.loadout.upper]?.isRanged
      ? 1 + Math.min(0.28, (attacker.heat ?? 0) * 0.0028)
      : 1.0;
  // Global TTK pacing scale (0.62): longer, juicier brawls with more flips, wall slams & comebacks!
  const TTK_SCALE = 0.62;
  const dmg = Math.max(1, Math.round(amount * shieldMult * armorMult * fairnessMult * closeCounterMult * garamAtkMult * TTK_SCALE));
  if (attacker?.loadout.body === "garam" && (attacker.ventTimer ?? 0) <= 0) {
    attacker.heat = Math.min(100, (attacker.heat ?? 0) + 11);
    if (attacker.heat >= 100) {
      attacker.ventTimer = 1.2;
      attacker.heat = 28;
      events.push({ type: "floatingText", x: attacker.x, y: 2.35, z: attacker.z, text: "STEAM VENT!", color: "#ff7a18", scale: 1.15 });
      events.push({ type: "ringWave", x: attacker.x, z: attacker.z, color: "#cbd5e1", maxRadius: 3.4 });
    }
  }
  if (target.loadout.body === "garam" && (target.ventTimer ?? 0) <= 0) {
    target.heat = Math.min(100, (target.heat ?? 0) + 8);
  }
  let comboMult = 1.0;
  let comboKbMult = 1.0;
  if (attacker) {
    const atkFront = attacker.loadout.front;
    const atkUpper = attacker.loadout.upper;
    // 1. SHATTER!: Cryo + heavy Hammer/Crusher
    if ((target.cryoSlowTimer ?? 0) > 0 && (atkUpper === "hathoda_hammer" || atkFront === "daant_crusher")) {
      target.cryoSlowTimer = 0;
      comboMult = 1.6;
      events.push({ type: "sparks", x: target.x, y: 0.9, z: target.z, color: "#7ce8ff", count: 16, speed: 9 });
      events.push({ type: "floatingText", x: target.x, y: 2.55, z: target.z, text: "SHATTER! ×1.6", color: "#7ce8ff", scale: 1.25 });
      events.push({ type: "soundEvent", cue: "hit_heavy" });
    // 2. GRIND LOCK!: Magnetized + spinning blade shred
    } else if ((target.magnetTimer ?? 0) > 0 && (atkUpper === "aari_saw" || atkUpper === "charkha_flail" || atkUpper === "chakri_bar")) {
      comboMult = 1.25;
      events.push({ type: "sparks", x: target.x, y: 0.85, z: target.z, color: "#ffd166", count: 10, speed: 7.5 });
      events.push({ type: "floatingText", x: target.x, y: 2.4, z: target.z, text: "GRIND LOCK!", color: "#ffd166", scale: 1.05 });
    // 3. SKEET SLAM!: Airborne target hit by ranged weapon
    } else if (target.y > 0.35 && (WEAPON_SPECS[atkFront]?.isRanged || WEAPON_SPECS[atkUpper]?.isRanged)) {
      comboMult = 1.35;
      comboKbMult = 1.35;
      events.push({ type: "floatingText", x: target.x, y: 2.65, z: target.z, text: "SKEET SLAM!", color: "#ff7a18", scale: 1.2 });
    }
  }
  const finalDmg = Math.max(1, Math.round(dmg * comboMult));
  target.hp = Math.max(0, target.hp - finalDmg);
  const bracedAnchor = target.loadout.back === "shock_anchors" && Math.hypot(target.vx, target.vz) < 4.8;
  const kbAnchorMult = bracedAnchor ? 0.48 : 1.0;
  target.vx += (kbX * comboKbMult * shieldMult * kbAnchorMult * (flankTag === "BLOCK" ? 0.55 : 1.0)) / Math.max(0.7, target.stats.mass);
  target.vz += (kbZ * comboKbMult * shieldMult * kbAnchorMult * (flankTag === "BLOCK" ? 0.55 : 1.0)) / Math.max(0.7, target.stats.mass);
  // Angular spin impulse on side-swipes & heavy hits (Physics for Game Developers)
  if (attacker) {
    const fwdX = Math.cos(target.angle);
    const fwdZ = Math.sin(target.angle);
    const rx = (attacker.x - target.x) * 0.45;
    const rz = (attacker.z - target.z) * 0.45;
    const torque = (rx * kbZ - rz * kbX) / Math.max(0.8, target.stats.mass * 1.4);
    const bias = Math.abs(fwdX * kbZ - fwdZ * kbX) * 0.08 * (torque >= 0 ? 1 : -1);
    target.spinVel = Math.max(-9.5, Math.min(9.5, (target.spinVel ?? 0) + (torque * 0.14 + bias) * shieldMult * (bracedAnchor ? 0.35 : 1.0)));
  }
  // Subtle physical spin-kick torque on side impacts
  if (isHeavy) {
    target.angle += Math.sin(target.x * 13.7 + target.z * 7.3 + target.hp) * 0.16;
  }

  // Airborne pop / flipper toss physics — grounded & weighty!
  // Only actual Flippers (tala_flipper / phatak_wedge) launch bots high; normal hits give a small crisp hop.
  if (isHeavy && target.y <= 0.15) {
    const isFlipper = attacker?.loadout.front === "tala_flipper" || attacker?.loadout.front === "phatak_wedge";
    const lift = isFlipper ? 8.4 : 2.6;
    target.vy = Math.max(target.vy, lift);
  }
  // Overhead Hammer impulse stun (real BattleBots axe/hammer pin!)
  if (attacker?.loadout.upper === "hathoda_hammer" && isHeavy) {
    target.stunTimer = Math.max(target.stunTimer, 0.62);
  }

  target.flashTimer = 0.085;
  target.charge = Math.min(100, target.charge + 6);

  if (attacker) {
    attacker.damageDealt += dmg;
    attacker.comboCount = attacker.comboTimer > 0 ? Math.min(9, attacker.comboCount + 1) : 1;
    attacker.comboTimer = 3.2;
    const comboBonus = 1 + (attacker.comboCount - 1) * 0.12;
    attacker.charge = Math.min(100, attacker.charge + dmg * 0.65 * attacker.stats.chargeGain * comboBonus);
    target.lastHitBy = attacker.id;
    target.lastHitTimer = 4.0;
    if (attacker.isPlayer && attacker.comboCount >= 2) {
      events.push({
        type: "floatingText",
        x: attacker.x,
        y: attacker.y + 2.35,
        z: attacker.z,
        text: `${attacker.comboCount}x COMBO!`,
        color: "#00e5ff",
        scale: 1.05,
      });
    }
  }

  events.push({ type: "impactFlash", botId: target.id, ms: 75 });
  events.push({
    type: "floatingText",
    x: target.x,
    y: target.y + 1.85,
    z: target.z,
    text: flankTag === "FLANK!" ? `CRIT -${dmg}!` : flankTag === "BLOCK" ? `-${dmg}` : `-${dmg}`,
    color: flankTag === "FLANK!" ? "#ff9f1c" : flankTag === "BLOCK" ? "#9aa5b1" : isHeavy ? "#ffcf33" : "#ffffff",
    scale: flankTag === "FLANK!" ? 1.32 : isHeavy ? 1.2 : 0.95,
  });
  events.push({
    type: "sparks",
    x: target.x,
    y: Math.max(0.7, target.y + 0.8),
    z: target.z,
    color: isHeavy ? "#ffae00" : "#ffd166",
    count: isHeavy ? 16 : 8,
    speed: isHeavy ? 8.5 : 5.5,
  });

  if (isHeavy) {
    events.push({ type: "freezeFrame", ms: 40 });
    events.push({ type: "cameraShake", intensity: 0.42, dirX: kbX, dirZ: kbZ });
    events.push({ type: "soundEvent", cue: "hit_heavy" });
  } else {
    events.push({ type: "cameraShake", intensity: 0.16, dirX: kbX, dirZ: kbZ });
    events.push({ type: "soundEvent", cue: "hit_light" });
  }

  // Clutch Core Overdrive trigger (<25% HP)
  if (!target.clutchActive && target.hp > 0 && target.hp <= target.maxHp * cfg.clutchHpThreshold) {
    target.clutchActive = true;
    events.push({
      type: "floatingText",
      x: target.x,
      y: target.y + 2.4,
      z: target.z,
      text: "CLUTCH!",
      color: "#ff4757",
      scale: 1.2,
    });
    events.push({ type: "ringWave", x: target.x, z: target.z, color: "#ff4757", maxRadius: 3.4 });
  }

  // Jugaad Burst KO check (heavy hit on weakened bot)
  const canBurst =
    isHeavy &&
    dmg >= cfg.burstHitDamage &&
    target.hp > 0 &&
    target.hp <= target.maxHp * cfg.burstHpThreshold;

  if (canBurst) {
    target.hp = 0;
    eliminateBot(target, attacker, "burst", events);
  } else if (target.hp <= 0) {
    eliminateBot(target, attacker, "drain", events);
  }
}

function eliminateBot(
  target: BotState,
  attacker: BotState | null,
  reason: KoReason,
  events: FeedbackEvent[]
): void {
  if (!target.alive) return;
  target.alive = false;
  target.koReason = reason;
  if (attacker && attacker.id !== target.id) {
    attacker.eliminations += 1;
    attacker.streakCount += 1;
    attacker.charge = Math.min(100, attacker.charge + 25);
    events.push({
      type: "killFeed",
      killer: attacker.name,
      victim: target.name,
      reason,
      streak: attacker.streakCount,
    });
  } else {
    events.push({
      type: "killFeed",
      killer: reason === "ring_out" ? "ARENA" : "HAZARD",
      victim: target.name,
      reason,
      streak: 0,
    });
  }

  const label = reason === "burst" ? "BURST KO!" : reason === "ring_out" ? "RING OUT!" : "KO!";
  const color = reason === "burst" ? "#ff9f1c" : reason === "ring_out" ? "#00e5ff" : "#ff4d6d";

  events.push({ type: "freezeFrame", ms: reason === "burst" ? 85 : 55 });
  events.push({ type: "cameraZoom", amount: 2.2, ms: 340 });
  events.push({ type: "cameraShake", intensity: 0.72, dirX: target.vx, dirZ: target.vz });
  events.push({ type: "burstDebris", botId: target.id, x: target.x, y: Math.max(0.6, target.y + 0.7), z: target.z, color });
  events.push({ type: "ringWave", x: target.x, z: target.z, color, maxRadius: 5.5 });
  events.push({ type: "floatingText", x: target.x, y: Math.max(1.5, target.y + 2.2), z: target.z, text: label, color, scale: 1.55 });
  events.push({
    type: "soundEvent",
    cue: reason === "burst" ? "burst_ko" : reason === "ring_out" ? "ring_out" : "drain_ko",
  });
}

function rankBots(state: SimulationState): void {
  if (state.mode === "koth" && state.koth) {
    const scores = state.koth.scores;
    const sorted = [...state.bots].sort(
      (a, b) => (scores[b.id] ?? 0) - (scores[a.id] ?? 0) || b.damageDealt - a.damageDealt
    );
    sorted.forEach((b, i) => (b.rank = i + 1));
    return;
  }
  const alive = state.bots.filter((b) => b.alive);
  const dead = state.bots.filter((b) => !b.alive);
  alive.sort((a, b) => b.hp - a.hp || b.eliminations - a.eliminations);
  alive.forEach((b, i) => (b.rank = i + 1));
  dead.sort((a, b) => b.eliminations - a.eliminations || b.damageDealt - a.damageDealt);
  dead.forEach((b, i) => (b.rank = alive.length + i + 1));
}

export function stepSimulation(
  state: SimulationState,
  dt: number,
  playerInputOrMap: BotInput | Record<string, BotInput>,
  events: FeedbackEvent[],
  cfg: RemoteConfig = DEFAULT_REMOTE_CONFIG
): void {
  const isInputMap = !("moveX" in playerInputOrMap);
  state.time += dt;

  // Launch timing gauge phase
  if (state.phase === "launch") {
    state.launchNeedle += state.launchDir * dt * 1.45;
    if (state.launchNeedle >= 1) {
      state.launchNeedle = 1;
      state.launchDir = -1;
    } else if (state.launchNeedle <= 0) {
      state.launchNeedle = 0;
      state.launchDir = 1;
    }

    const prevSec = Math.ceil(state.launchTimer);
    state.launchTimer = Math.max(0, state.launchTimer - dt);
    const nextSec = Math.ceil(state.launchTimer);
    if (nextSec !== prevSec && nextSec > 0) {
      events.push({ type: "soundEvent", cue: "countdown" });
    }

    // Bots descend slightly during countdown
    for (const bot of state.bots) {
      bot.y = Math.max(0.8, 0.8 + (state.launchTimer / 2.7) * 3.8);
    }

    if (state.launchTimer <= 0) {
      state.phase = "battle";
      events.push({ type: "soundEvent", cue: "deploy" });
      events.push({ type: "cameraShake", intensity: 0.32, dirX: 0, dirZ: 1 });
      for (const bot of state.bots) {
        bot.y = 0;
        bot.deployTimer = 0.72;
        events.push({ type: "sparks", x: bot.x, y: 0.5, z: bot.z, color: "#ffd166", count: 10, speed: 5 });
        events.push({ type: "ringWave", x: bot.x, z: bot.z, color: bot.isPlayer ? "#ffb830" : "#64dfdf", maxRadius: 2.6 });
      }
      if (state.launchQuality === "perfect") {
        const p = state.bots.find((b) => b.isPlayer);
        if (p) {
          events.push({
            type: "floatingText",
            x: p.x,
            y: 2.4,
            z: p.z,
            text: "OVERCLOCK!",
            color: "#ffb830",
            scale: 1.4,
          });
        }
      }
    }
    return;
  }

  if (state.phase !== "battle") return;

  state.timeRemaining = Math.max(0, state.timeRemaining - dt);

  // Update Power Pad spawning
  state.padSpawnTimer -= dt;
  if (state.padSpawnTimer <= 0 && state.pads.length < 3) {
    state.padSpawnTimer = cfg.padSpawnInterval;
    const types: PowerPadType[] = ["overcharge", "repair", "magnet"];
    const type = types[Math.floor(nextRand(state) * types.length)];
    const a = nextRand(state) * Math.PI * 2;
    const r = 2.0 + nextRand(state) * 5.8;
    state.pads.push({
      id: allocPadId(state),
      type,
      x: Math.cos(a) * r,
      z: Math.sin(a) * r,
      radius: 1.5,
      life: 14,
      cooldown: 0,
    });
  }

  for (let i = state.pads.length - 1; i >= 0; i--) {
    const p = state.pads[i];
    p.life -= dt;
    p.cooldown = Math.max(0, p.cooldown - dt);
    if (p.life <= 0) state.pads.splice(i, 1);
  }

  // Update Crane Drop Hazard (2x faster + shrinking EMP ring during < 30s Sudden Death in knockout!)
  const suddenDeath = (state.mode ?? "knockout") === "knockout" && state.timeRemaining < SUDDEN_DEATH_SEC;
  const empRingR = suddenDeath ? getSuddenDeathRingRadius(state.timeRemaining, state.arenaSize, cfg.arenaRadius) : null;
  const crane = state.crane;
  if (!crane.active) {
    crane.cooldown -= dt;
    if (crane.cooldown <= 0) {
      const aliveBots = state.bots.filter((b) => b.alive);
      const pick = aliveBots[Math.floor(nextRand(state) * aliveBots.length)];
      crane.active = true;
      crane.x = pick ? pick.x * 0.7 : (nextRand(state) - 0.5) * 8;
      crane.z = pick ? pick.z * 0.7 : (nextRand(state) - 0.5) * 8;
      crane.timer = crane.maxTimer;
      crane.cooldown = suddenDeath ? Math.max(2.2, cfg.craneCooldown * 0.45) : cfg.craneCooldown;
    }
  } else {
    crane.timer -= dt * (suddenDeath ? 1.15 : 1.0);
    if (crane.timer <= 0) {
      crane.active = false;
      events.push({ type: "soundEvent", cue: "crane_slam" });
      events.push({ type: "cameraShake", intensity: 0.6, dirX: 0, dirZ: 1 });
      events.push({ type: "ringWave", x: crane.x, z: crane.z, color: "#ff5a36", maxRadius: crane.radius * 2.1 });
      events.push({ type: "sparks", x: crane.x, y: 0.6, z: crane.z, color: "#ff7f50", count: 22, speed: 9.5 });

      for (const bot of state.bots) {
        if (!bot.alive) continue;
        const dx = bot.x - crane.x;
        const dz = bot.z - crane.z;
        const d = Math.hypot(dx, dz);
        if (d < crane.radius + bot.radius) {
          const nx = dx / Math.max(0.05, d);
          const nz = dz / Math.max(0.05, d);
          applyDamage(bot, null, 22, nx * 16, nz * 16, true, events, cfg);
        }
      }
    }
  }

  // Deterministic BattleBots-TV Floor Flip-Panel hazards (fires every 12s, 0 extra wire bytes!)
  const prevFlipIdx = Math.floor(Math.max(0, state.time - dt) / FLIP_PANEL_CYCLE_SEC);
  const currFlipIdx = Math.floor(state.time / FLIP_PANEL_CYCLE_SEC);
  if (currFlipIdx > prevFlipIdx && state.mode !== "training") {
    for (const fp of getFlipPanels(state.arenaSize)) {
      events.push({ type: "ringWave", x: fp.x, z: fp.z, color: "#ffb830", maxRadius: fp.radius * 1.9 });
      events.push({ type: "sparks", x: fp.x, y: 0.3, z: fp.z, color: "#ffb830", count: 14, speed: 8.5 });
      for (const bot of state.bots) {
        if (!bot.alive || bot.y > 0.45) continue;
        if (Math.hypot(bot.x - fp.x, bot.z - fp.z) <= fp.radius + bot.radius) {
          bot.vy = Math.max(bot.vy, 10.6);
          events.push({ type: "floatingText", x: bot.x, y: 2.1, z: bot.z, text: "FLIP PANEL!", color: "#ffb830", scale: 1.15 });
          events.push({ type: "soundEvent", cue: "hit_heavy" });
        }
      }
    }
  }

  // Step each bot (with real per-terrain traction physics!)
  const terrainFric =
    (state.arenaId ? ARENA_LIST.find((a) => a.id === state.arenaId)?.frictionMult : undefined) ?? 1.0;
  for (const bot of state.bots) {
    if (!bot.alive) continue;

    bot.deployTimer = Math.max(0, bot.deployTimer - dt);
    bot.overclockTimer = Math.max(0, bot.overclockTimer - dt);
    bot.overdriveTimer = Math.max(0, bot.overdriveTimer - dt);
    bot.dashShieldTimer = Math.max(0, bot.dashShieldTimer - dt);
    bot.invincibleTimer = Math.max(0, bot.invincibleTimer - dt);
    bot.spikeRingTimer = Math.max(0, bot.spikeRingTimer - dt);
    bot.comboTimer = Math.max(0, bot.comboTimer - dt);
    if (bot.comboTimer <= 0) bot.comboCount = 0;
    bot.stunTimer = Math.max(0, bot.stunTimer - dt);
    bot.flashTimer = Math.max(0, bot.flashTimer - dt);
    bot.attackCd = Math.max(0, bot.attackCd - dt);
    bot.dashCd = Math.max(0, bot.dashCd - dt);
    bot.empCd = Math.max(0, bot.empCd - dt);
    bot.patchCd = Math.max(0, bot.patchCd - dt);
    bot.sideCd = Math.max(0, bot.sideCd - dt);
    bot.attackAnimTimer = Math.max(0, bot.attackAnimTimer - dt);
    bot.lastHitTimer = Math.max(0, bot.lastHitTimer - dt);
    if (bot.lastHitTimer <= 0) bot.lastHitBy = null;

    bot.spinPhase += dt * (bot.overdriveTimer > 0 ? 22 : bot.overclockTimer > 0 ? 15 : 8);

    // === PHASE E: SIGNATURE PER-ARENA HAZARD PHYSICS ===
    const distFromCenter = Math.hypot(bot.x, bot.z);
    if (empRingR !== null) {
      bot.empRingTickCd = Math.max(0, (bot.empRingTickCd ?? 0) - dt);
      if (distFromCenter > empRingR && bot.empRingTickCd <= 0) {
        bot.empRingTickCd = 0.5;
        const inv = 1 / Math.max(0.05, distFromCenter);
        applyDamage(bot, null, 4.5, -bot.x * inv * 4.5, -bot.z * inv * 4.5, false, events, cfg);
        events.push({ type: "sparks", x: bot.x, y: bot.y + 0.85, z: bot.z, color: "#ff3b5c", count: 6, speed: 5.5 });
        events.push({ type: "floatingText", x: bot.x, y: 2.1, z: bot.z, text: "EMP RING!", color: "#ff3b5c", scale: 0.9 });
      }
    }
    if (state.arenaId === "thar_scraplands") {
      // Sweeping desert sand-gust crosswind pushing lightly across open bowl
      const gust = Math.sin(state.time * 0.55);
      if (Math.abs(gust) > 0.65) {
        bot.vx += gust * 2.2 * dt;
      }
    } else if (state.arenaId === "sundarbans_mud" && distFromCenter > 13.5 && bot.loadout.body !== "hawa") {
      // Heavy outer mud bog slows flankers drifting too wide
      const drag = Math.exp(-2.1 * dt);
      bot.vx *= drag;
      bot.vz *= drag;
    } else if (state.arenaId === "ladakh_glacier" && distFromCenter > 12.0) {
      // Black-ice low-friction drift ring preserves momentum
      bot.vx *= 1 + 0.35 * dt;
      bot.vz *= 1 + 0.35 * dt;
    } else if (state.arenaId === "hyderabad_neon" && distFromCenter > 18.5) {
      // Subtle EMP barrier pushback off outer neon wall
      const inv = 1 / Math.max(0.01, distFromCenter);
      bot.vx -= bot.x * inv * 6.5 * dt;
      bot.vz -= bot.z * inv * 6.5 * dt;
    } else if (state.arenaId === "varanasi_ghat" && distFromCenter < 5.2) {
      // Festival Lotus center pad gently boosts Core Charge/RPM
      bot.charge = Math.min(100, bot.charge + 5.5 * dt);
    }

    const input =
      state.mode === "training" && bot.id === "dummy"
        ? { moveX: 0, moveZ: 0, aimAngle: bot.angle, attack: false, dash: false, emp: false, patch: false, overdrive: false }
        : isInputMap
        ? (playerInputOrMap as Record<string, BotInput>)[bot.id] ?? computeAiInput(bot, state, cfg)
        : bot.isPlayer
        ? (playerInputOrMap as BotInput)
        : computeAiInput(bot, state, cfg);
    const powerBudget = computePowerBudget(bot.loadout);
    const speedMult =
      powerBudget.speedMult *
      (bot.overclockTimer > 0 ? 1.28 : 1) *
      (bot.overdriveTimer > 0 ? 1.25 : 1) *
      (bot.clutchActive ? 1.12 : 1) *
      ((bot.cryoSlowTimer ?? 0) > 0 ? 0.76 : 1) *
      ((bot.netTimer ?? 0) > 0 ? 0.5 : 1) *
      ((bot.ventTimer ?? 0) > 0 ? 0.72 : 1);
    if ((bot.cryoSlowTimer ?? 0) > 0) bot.cryoSlowTimer = Math.max(0, (bot.cryoSlowTimer ?? 0) - dt);
    if ((bot.dashMineCd ?? 0) > 0) bot.dashMineCd = Math.max(0, (bot.dashMineCd ?? 0) - dt);
    if ((bot.smokeTimer ?? 0) > 0) bot.smokeTimer = Math.max(0, (bot.smokeTimer ?? 0) - dt);
    if ((bot.magnetTimer ?? 0) > 0) bot.magnetTimer = Math.max(0, (bot.magnetTimer ?? 0) - dt);
    if ((bot.netTimer ?? 0) > 0) bot.netTimer = Math.max(0, (bot.netTimer ?? 0) - dt);
    if ((bot.ventTimer ?? 0) > 0) bot.ventTimer = Math.max(0, (bot.ventTimer ?? 0) - dt);
    if ((bot.baffleTimer ?? 0) > 0) {
      bot.baffleTimer = Math.max(0, (bot.baffleTimer ?? 0) - dt);
      // EMP Baffle dome: deletes enemy projectiles & disarms enemy mines within 4.8m!
      for (let pi = state.projectiles.length - 1; pi >= 0; pi--) {
        const pr = state.projectiles[pi];
        if (pr.ownerId !== bot.id && Math.hypot(pr.x - bot.x, pr.z - bot.z) < 4.8) {
          events.push({ type: "sparks", x: pr.x, y: pr.y, z: pr.z, color: "#00e5ff", count: 6, speed: 5 });
          state.projectiles.splice(pi, 1);
        }
      }
      for (let mi = state.mines.length - 1; mi >= 0; mi--) {
        const mn = state.mines[mi];
        if (mn.ownerId !== bot.id && Math.hypot(mn.x - bot.x, mn.z - bot.z) < 4.8) {
          events.push({ type: "sparks", x: mn.x, y: 0.4, z: mn.z, color: "#00e5ff", count: 8, speed: 5 });
          state.mines.splice(mi, 1);
        }
      }
    }
    if (bot.loadout.body === "garam" && (bot.heat ?? 0) > 0) {
      const coolRate = bot.loadout.back === "cryo_vent" ? 20 : 6;
      bot.heat = Math.max(0, (bot.heat ?? 0) - coolRate * dt);
    }
    if (bot.loadout.body === "pankh" && bot.y <= 0.05 && bot.vy <= 0.05) {
      bot.jumpCharges = 2;
    }
    if ((bot.burnTimer ?? 0) > 0) {
      bot.burnTimer = Math.max(0, (bot.burnTimer ?? 0) - dt);
      bot.burnTickCd = Math.max(0, (bot.burnTickCd ?? 0) - dt);
      if (bot.burnTickCd <= 0) {
        bot.burnTickCd = 0.5;
        bot.hp = Math.max(1, bot.hp - 3);
        events.push({ type: "sparks", x: bot.x, y: 0.85, z: bot.z, color: "#ff7a18", count: 5, speed: 4.2 });
      }
    }

    // Passive Cryo Vent frost trail slows pursuing enemies directly behind!
    if (bot.loadout.back === "cryo_vent") {
      const rx = -Math.cos(bot.angle);
      const rz = -Math.sin(bot.angle);
      for (const other of state.bots) {
        if (!other.alive || other.id === bot.id) continue;
        const dx = other.x - bot.x;
        const dz = other.z - bot.z;
        const d = Math.hypot(dx, dz);
        if (d > 0.6 && d < 5.0 && (dx * rx + dz * rz) / d > 0.45) {
          other.cryoSlowTimer = Math.max(other.cryoSlowTimer ?? 0, 0.45);
        }
      }
    }

    if (bot.stunTimer <= 0) {
      bot.vx += input.moveX * bot.stats.accel * speedMult * dt;
      bot.vz += input.moveZ * bot.stats.accel * speedMult * dt;

      // Smooth turn toward aimAngle
      let diff = input.aimAngle - bot.angle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      bot.angle += diff * Math.min(1, dt * 13);
      if (bot.spinVel && Math.abs(bot.spinVel) > 0.02) {
        bot.angle += bot.spinVel * dt;
        bot.spinVel *= Math.exp(-6.5 * dt);
      } else {
        bot.spinVel = 0;
      }

      // Dash / Pankh Double-Jump Thruster ([Space])
      if (input.dash && bot.loadout.body === "pankh" && (bot.jumpCharges ?? 0) > 0 && (bot.dashCd <= 0 || bot.y > 0.2)) {
        const isFirst = (bot.jumpCharges ?? 2) >= 2 && bot.y <= 0.1;
        bot.jumpCharges = Math.max(0, (bot.jumpCharges ?? 1) - 1);
        bot.dashCd = isFirst ? 0.45 : 1.9;
        bot.vy = 11.4;
        const jdx = input.moveX !== 0 || input.moveZ !== 0 ? input.moveX : Math.cos(bot.angle);
        const jdz = input.moveX !== 0 || input.moveZ !== 0 ? input.moveZ : Math.sin(bot.angle);
        const jlen = Math.hypot(jdx, jdz) || 1;
        bot.vx += (jdx / jlen) * 10.5;
        bot.vz += (jdz / jlen) * 10.5;
        events.push({ type: "ringWave", x: bot.x, z: bot.z, color: "#7ce8ff", maxRadius: 2.4 });
        events.push({ type: "sparks", x: bot.x, y: Math.max(0.2, bot.y), z: bot.z, color: "#7ce8ff", count: 10, speed: 6 });
        events.push({ type: "soundEvent", cue: "dash" });
      } else if (input.dash && bot.dashCd <= 0) {
        bot.dashCd = 2.3;
        bot.dashShieldTimer = 0.24;
        const dx = input.moveX !== 0 || input.moveZ !== 0 ? input.moveX : Math.cos(bot.angle);
        const dz = input.moveX !== 0 || input.moveZ !== 0 ? input.moveZ : Math.sin(bot.angle);
        const dlen = Math.hypot(dx, dz) || 1;
        const netDashMult = (bot.netTimer ?? 0) > 0 ? 0.5 : 1.0;
        bot.vx += (dx / dlen) * 18.2 * netDashMult;
        bot.vz += (dz / dlen) * 18.2 * netDashMult;
        events.push({ type: "sparks", x: bot.x, y: 0.4, z: bot.z, color: "#72efdd", count: 10, speed: 5.5 });
        events.push({ type: "ringWave", x: bot.x, z: bot.z, color: "#72efdd", maxRadius: 2.0 });
        events.push({ type: "soundEvent", cue: "dash" });
        // Mine Layer BACK module: drops a live mini-mine behind you on dash!
        if (bot.loadout.back === "mine_layer" && (bot.dashMineCd ?? 0) <= 0) {
          bot.dashMineCd = 5.0;
          state.mines.push({
            id: allocMineId(state),
            ownerId: bot.id,
            x: bot.x - (dx / dlen) * (bot.radius + 0.9),
            z: bot.z - (dz / dlen) * (bot.radius + 0.9),
            radius: 1.15,
            life: 11,
            armTimer: 0.65,
          });
          events.push({ type: "floatingText", x: bot.x, y: 2.0, z: bot.z, text: "MINE DROP!", color: "#ff5a36", scale: 1.0 });
        }
      }

      // EMP Pulse (Q)
      if (input.emp && bot.empCd <= 0) {
        bot.empCd = 7.5;
        events.push({ type: "ringWave", x: bot.x, z: bot.z, color: "#00c2ff", maxRadius: 4.5 });
        events.push({ type: "soundEvent", cue: "emp" });
        events.push({ type: "floatingText", x: bot.x, y: 2.1, z: bot.z, text: "EMP!", color: "#00e5ff", scale: 1.05 });
        for (const other of state.bots) {
          if (!other.alive || other.id === bot.id) continue;
          const dx = other.x - bot.x;
          const dz = other.z - bot.z;
          const d = Math.hypot(dx, dz);
          if (d < 4.5 + other.radius) {
            const nx = dx / Math.max(0.05, d);
            const nz = dz / Math.max(0.05, d);
            other.stunTimer = Math.max(other.stunTimer, 0.85);
            other.charge = Math.max(0, other.charge - 18);
            applyDamage(other, bot, 9, nx * 11, nz * 11, false, events, cfg);
          }
        }
      }

      // Duct-Tape Patch (E)
      if (input.patch && bot.patchCd <= 0) {
        bot.patchCd = 9.0;
        const heal = 28;
        bot.hp = Math.min(bot.maxHp, bot.hp + heal);
        if (bot.hp > bot.maxHp * cfg.clutchHpThreshold) bot.clutchActive = false;
        events.push({ type: "ringWave", x: bot.x, z: bot.z, color: "#2ecc71", maxRadius: 2.5 });
        events.push({ type: "floatingText", x: bot.x, y: 2.1, z: bot.z, text: `+${heal} HP`, color: "#2ecc71", scale: 1.1 });
        events.push({ type: "soundEvent", cue: "patch" });
      }

      // Active SIDE Weapon Trigger (F key / [F] SIDE button!)
      if (input.sideAction && bot.sideCd <= 0) {
        const sType = bot.loadout.side ?? "none";
        bot.sideCd = sType === "grappler_hook" ? 3.0 : sType === "taser_coils" ? 3.8 : 3.2;
        if (sType === "taser_coils") {
          events.push({ type: "ringWave", x: bot.x, z: bot.z, color: "#38d9f5", maxRadius: 7.2 });
          events.push({ type: "soundEvent", cue: "emp" });
          events.push({ type: "floatingText", x: bot.x, y: 2.2, z: bot.z, text: "TESLA NOVA!", color: "#38d9f5", scale: 1.2 });
          for (const other of state.bots) {
            if (!other.alive || other.id === bot.id) continue;
            const dx = other.x - bot.x;
            const dz = other.z - bot.z;
            const d = Math.hypot(dx, dz);
            if (d < 7.2 + other.radius) {
              other.stunTimer = Math.max(other.stunTimer, 1.25);
              // Visual electric arc sparks along the lightning line!
              for (const t of [0.25, 0.5, 0.75]) {
                events.push({
                  type: "sparks",
                  x: bot.x + dx * t,
                  y: 0.9,
                  z: bot.z + dz * t,
                  color: "#38d9f5",
                  count: 6,
                  speed: 5.5,
                });
              }
              events.push({ type: "floatingText", x: other.x, y: 2.35, z: other.z, text: "PARALYZED!", color: "#38d9f5", scale: 1.05 });
              // SUPERCONDUCT!: Cryo + Taser chains shock across nearby bots!
              if ((other.cryoSlowTimer ?? 0) > 0) {
                other.cryoSlowTimer = 0;
                events.push({ type: "floatingText", x: other.x, y: 2.65, z: other.z, text: "SUPERCONDUCT!", color: "#00f0ff", scale: 1.25 });
                events.push({ type: "ringWave", x: other.x, z: other.z, color: "#00f0ff", maxRadius: 6.5 });
                for (const chained of state.bots) {
                  if (!chained.alive || chained.id === bot.id || chained.id === other.id) continue;
                  if (Math.hypot(chained.x - other.x, chained.z - other.z) < 6.8) {
                    chained.stunTimer = Math.max(chained.stunTimer, 0.55);
                    applyDamage(chained, bot, 14, 0, 0, false, events, cfg);
                  }
                }
              }
              applyDamage(other, bot, 18, (dx / Math.max(0.1, d)) * 7, (dz / Math.max(0.1, d)) * 7, false, events, cfg);
            }
          }
        } else if (sType === "grappler_hook") {
          events.push({ type: "ringWave", x: bot.x, z: bot.z, color: "#ffd166", maxRadius: 3.4 });
          events.push({ type: "soundEvent", cue: "dash" });
          let target: BotState | null = null;
          let bestD = 17.5; // True LONG-DISTANCE harpoon grapple!
          for (const other of state.bots) {
            if (!other.alive || other.id === bot.id) continue;
            const d = Math.hypot(other.x - bot.x, other.z - bot.z);
            if (d < bestD) { bestD = d; target = other; }
          }
          if (target) {
            const dx = bot.x - target.x;
            const dz = bot.z - target.z;
            const d = Math.max(0.1, Math.hypot(dx, dz));
            // Paralyze + hard-yank straight toward your front weapon!
            target.stunTimer = Math.max(target.stunTimer, 1.15);
            target.vx = (dx / d) * 20.5;
            target.vz = (dz / d) * 20.5;
            // Visible harpoon chain spark trail from bot to target
            for (const t of [0.15, 0.3, 0.45, 0.6, 0.75, 0.9]) {
              events.push({
                type: "sparks",
                x: target.x + dx * t,
                y: 0.85,
                z: target.z + dz * t,
                color: "#ffd166",
                count: 4,
                speed: 3.5,
              });
            }
            events.push({ type: "floatingText", x: target.x, y: 2.3, z: target.z, text: "GRAPPLED + STUN!", color: "#ffd166", scale: 1.2 });
            applyDamage(target, bot, 8, (dx / d) * 4, (dz / d) * 4, false, events, cfg);
          } else {
            events.push({ type: "floatingText", x: bot.x, y: 2.1, z: bot.z, text: "NO TARGET", color: "#94a3b8", scale: 0.95 });
          }
        } else if (sType === "flame_jets") {
          events.push({ type: "ringWave", x: bot.x, z: bot.z, color: "#ff7a18", maxRadius: 6.8 });
          events.push({ type: "sparks", x: bot.x, y: 0.7, z: bot.z, color: "#ff7a18", count: 24, speed: 10 });
          events.push({ type: "soundEvent", cue: "rocket" });
          events.push({ type: "floatingText", x: bot.x, y: 2.2, z: bot.z, text: "INFERNO BLAST!", color: "#ff7a18", scale: 1.2 });
          for (const other of state.bots) {
            if (!other.alive || other.id === bot.id) continue;
            const dx = other.x - bot.x;
            const dz = other.z - bot.z;
            const d = Math.hypot(dx, dz);
            if (d < 6.8 + other.radius) {
              other.stunTimer = Math.max(other.stunTimer, 0.45);
              other.burnTimer = Math.max(other.burnTimer ?? 0, 3.5);
              // FLASH IGNITION!: Flame hits Smoke cloud -> concussion shockwave!
              if ((other.smokeTimer ?? 0) > 0) {
                other.smokeTimer = 0;
                events.push({ type: "ringWave", x: other.x, z: other.z, color: "#ffb830", maxRadius: 5.5 });
                events.push({ type: "floatingText", x: other.x, y: 2.6, z: other.z, text: "FLASH IGNITION!", color: "#ffb830", scale: 1.25 });
                applyDamage(other, bot, 18, (dx / Math.max(0.1, d)) * 10, (dz / Math.max(0.1, d)) * 10, true, events, cfg);
              } else {
                events.push({ type: "floatingText", x: other.x, y: 2.25, z: other.z, text: "IGNITE!", color: "#ff7a18", scale: 1.05 });
              }
              applyDamage(other, bot, 24, (dx / Math.max(0.1, d)) * 12, (dz / Math.max(0.1, d)) * 12, true, events, cfg);
            }
          }
          // IGNITE! oil puddles near flame jets
          for (const hz of state.hazards ?? []) {
            if (hz.kind === "oil" && Math.hypot(hz.x - bot.x, hz.z - bot.z) < hz.radius + 6.8) {
              hz.kind = "fire";
              hz.life = Math.max(hz.life, 4.0);
              events.push({ type: "ringWave", x: hz.x, z: hz.z, color: "#ff7a18", maxRadius: hz.radius * 1.4 });
              events.push({ type: "floatingText", x: hz.x, y: 2.1, z: hz.z, text: "OIL IGNITED!", color: "#ff7a18", scale: 1.2 });
            }
          }
        } else if (sType === "buzz_saws") {
          const dirX = Math.cos(bot.angle);
          const dirZ = Math.sin(bot.angle);
          bot.vx += dirX * 9.5;
          bot.vz += dirZ * 9.5;
          events.push({ type: "ringWave", x: bot.x, z: bot.z, color: "#e2e8f0", maxRadius: 5.4 });
          events.push({ type: "soundEvent", cue: "saw" });
          events.push({ type: "floatingText", x: bot.x, y: 2.2, z: bot.z, text: "SHRED SURGE!", color: "#f4f1ea", scale: 1.2 });
          for (const other of state.bots) {
            if (!other.alive || other.id === bot.id) continue;
            const dx = other.x - bot.x;
            const dz = other.z - bot.z;
            const d = Math.hypot(dx, dz);
            if (d < 5.4 + other.radius) {
              other.stunTimer = Math.max(other.stunTimer, 0.4);
              applyDamage(other, bot, 22, (dx / Math.max(0.1, d)) * 11, (dz / Math.max(0.1, d)) * 11, true, events, cfg);
            }
          }
        } else if (sType === "smoke_canisters") {
          bot.sideCd = 8.0;
          bot.smokeTimer = 3.2;
          bot.vx += -Math.cos(bot.angle) * 6.2;
          bot.vz += -Math.sin(bot.angle) * 6.2;
          events.push({ type: "ringWave", x: bot.x, z: bot.z, color: "#cbd5e1", maxRadius: 4.5 });
          events.push({ type: "sparks", x: bot.x, y: 0.7, z: bot.z, color: "#e2e8f0", count: 16, speed: 5.2 });
          events.push({ type: "soundEvent", cue: "dash" });
          events.push({ type: "floatingText", x: bot.x, y: 2.2, z: bot.z, text: "SMOKE OUT!", color: "#e2e8f0", scale: 1.1 });
        } else if (sType === "oil_slick") {
          bot.sideCd = 6.2;
          if (!state.hazards) state.hazards = [];
          const ox = bot.x - Math.cos(bot.angle) * (bot.radius + 1.8);
          const oz = bot.z - Math.sin(bot.angle) * (bot.radius + 1.8);
          state.hazards.push({ id: `hz_${Math.floor(state.time * 1000)}_${state.hazards.length}`, ownerId: bot.id, kind: "oil", x: ox, z: oz, radius: 3.4, life: 9.0 });
          events.push({ type: "ringWave", x: ox, z: oz, color: "#1e293b", maxRadius: 3.4 });
          events.push({ type: "soundEvent", cue: "pad_pickup" });
          events.push({ type: "floatingText", x: bot.x, y: 2.1, z: bot.z, text: "OIL SLICK!", color: "#cbd5e1", scale: 1.05 });
        } else if (sType === "emp_baffle") {
          bot.sideCd = 7.5;
          bot.baffleTimer = 1.2;
          events.push({ type: "ringWave", x: bot.x, z: bot.z, color: "#00e5ff", maxRadius: 4.8 });
          events.push({ type: "soundEvent", cue: "emp" });
          events.push({ type: "floatingText", x: bot.x, y: 2.2, z: bot.z, text: "EMP BAFFLE!", color: "#00e5ff", scale: 1.15 });
        } else {
          // Stock / skirts / spikes / wings: crisp deflect burst!
          bot.dashShieldTimer = 0.85;
          events.push({ type: "ringWave", x: bot.x, z: bot.z, color: "#ffb24d", maxRadius: 3.2 });
          events.push({ type: "soundEvent", cue: "dash" });
          events.push({ type: "floatingText", x: bot.x, y: 2.1, z: bot.z, text: "GUARD!", color: "#ffb24d", scale: 1.05 });
        }
      }

      // SmashKarts Mystery Item (G)
      if (input.useItem && bot.heldItem) {
        const item = bot.heldItem;
        bot.heldItem = null;
        const dirX = Math.cos(bot.angle);
        const dirZ = Math.sin(bot.angle);
        if (item === "rocket") {
          state.projectiles.push({
            id: allocProjId(state),
            ownerId: bot.id,
            x: bot.x + dirX * (bot.radius + 0.55),
            y: 0.9,
            z: bot.z + dirZ * (bot.radius + 0.55),
            vx: dirX * 24,
            vz: dirZ * 24,
            life: 1.6,
            damage: 28,
            knockback: 18,
            color: "#ff3b30",
          });
          events.push({ type: "soundEvent", cue: "rocket" });
          events.push({ type: "floatingText", x: bot.x, y: 2.2, z: bot.z, text: "ROCKET!", color: "#ff3b30", scale: 1.2 });
        } else if (item === "mine") {
          state.mines.push({
            id: allocMineId(state),
            ownerId: bot.id,
            x: bot.x - dirX * (bot.radius + 0.9),
            z: bot.z - dirZ * (bot.radius + 0.9),
            radius: 1.25,
            life: 14,
            armTimer: 0.65,
          });
          events.push({ type: "soundEvent", cue: "pad_pickup" });
          events.push({ type: "floatingText", x: bot.x, y: 2.2, z: bot.z, text: "MINE DROP!", color: "#ff5a36", scale: 1.1 });
        } else if (item === "shield") {
          bot.invincibleTimer = 3.2;
          events.push({ type: "ringWave", x: bot.x, z: bot.z, color: "#ffd166", maxRadius: 3.4 });
          events.push({ type: "soundEvent", cue: "overdrive" });
          events.push({ type: "floatingText", x: bot.x, y: 2.2, z: bot.z, text: "SHIELD!", color: "#ffd166", scale: 1.2 });
        } else if (item === "spike") {
          bot.spikeRingTimer = 4.2;
          events.push({ type: "ringWave", x: bot.x, z: bot.z, color: "#c77dff", maxRadius: 3.6 });
          events.push({ type: "soundEvent", cue: "saw" });
          events.push({ type: "floatingText", x: bot.x, y: 2.2, z: bot.z, text: "SPIKE RING!", color: "#c77dff", scale: 1.2 });
        }
      }

      // Yantra Overdrive (R) — requires 100% Charge
      if (input.overdrive && bot.charge >= 100) {
        bot.charge = 0;
        bot.overdriveTimer = 4.2;
        events.push({ type: "freezeFrame", ms: 45 });
        events.push({ type: "cameraZoom", amount: 1.9, ms: 300 });
        events.push({ type: "ringWave", x: bot.x, z: bot.z, color: "#ffb830", maxRadius: 5.2 });
        events.push({ type: "floatingText", x: bot.x, y: 2.5, z: bot.z, text: "OVERDRIVE!", color: "#ffb830", scale: 1.4 });
        events.push({ type: "soundEvent", cue: "overdrive" });
        for (const other of state.bots) {
          if (!other.alive || other.id === bot.id) continue;
          const dx = other.x - bot.x;
          const dz = other.z - bot.z;
          const d = Math.hypot(dx, dz);
          if (d < 5.2 + other.radius) {
            const nx = dx / Math.max(0.05, d);
            const nz = dz / Math.max(0.05, d);
            applyDamage(other, bot, 20, nx * 17, nz * 17, true, events, cfg);
          }
        }
      }

      // Primary Attack (Upper + Front weapon) — anti-range-spam power-bus balance!
      if (input.attack && bot.attackCd <= 0) {
        const upper = UPPER_PARTS[bot.loadout.upper];
        const cw = bot.loadout.upper === "byow_custom" ? bot.loadout.customWeapon : undefined;
        const RANGED_FRONT = new Set(["twin_blasters", "harpoon_spear", "shock_cannon", "flame_plow"]);
        const RANGED_UPPER = new Set(["agni_rocket", "vajra_mortar", "railgun_lance", "plasma_repeater", "acid_lobber"]);
        const isDualRanged = RANGED_FRONT.has(bot.loadout.front) && RANGED_UPPER.has(bot.loadout.upper);
        const anchorDmgBoost = bot.loadout.back === "shock_anchors" && RANGED_UPPER.has(bot.loadout.upper) ? 1.12 : 1.0;
        const rangedBusMult = (isDualRanged ? 0.78 : 1.0) * anchorDmgBoost;
        const rangedCdMult = isDualRanged ? 1.32 : 1.0;
        bot.attackCd = (cw ? cw.cooldown : upper.cooldown) * rangedCdMult * (bot.overdriveTimer > 0 ? 0.72 : 1);
        bot.attackAnimTimer = 0.28;

        const dirX = Math.cos(bot.angle);
        const dirZ = Math.sin(bot.angle);

        // Bonus ranged FRONT-SLOT firing (blocked solidly by pillars, crates & walls!)
        const fId = bot.loadout.front;
        if (fId === "twin_blasters") {
          for (const zOff of [-0.42, 0.42]) {
            const rx = -dirZ * zOff;
            const rz = dirX * zOff;
            state.projectiles.push({
              id: allocProjId(state),
              ownerId: bot.id,
              x: bot.x + dirX * (bot.radius + 0.5) + rx,
              y: 0.65,
              z: bot.z + dirZ * (bot.radius + 0.5) + rz,
              vx: dirX * 22,
              vz: dirZ * 22,
              life: 0.78,
              damage: 6.2 * bot.stats.damage * rangedBusMult,
              knockback: 3.8,
              color: "#38d9f5",
            });
          }
        } else if (fId === "chumbak_maw") {
          // Electro-magnet pull cone: yanks rivals up to 9.5m straight into your UPPER melee weapon!
          events.push({ type: "ringWave", x: bot.x + dirX * 2.2, z: bot.z + dirZ * 2.2, color: "#38d9f5", maxRadius: 3.4 });
          for (const other of state.bots) {
            if (!other.alive || other.id === bot.id) continue;
            const dx = other.x - bot.x;
            const dz = other.z - bot.z;
            const d = Math.hypot(dx, dz);
            if (d > 1.8 && d < 9.5 && (dx * dirX + dz * dirZ) / d > 0.55) {
              const pull = 12.5 / Math.max(0.85, other.stats.mass);
              other.vx -= (dx / d) * pull;
              other.vz -= (dz / d) * pull;
              other.magnetTimer = 2.4;
              events.push({ type: "sparks", x: other.x, y: 0.65, z: other.z, color: "#38d9f5", count: 8, speed: 5 });
              events.push({ type: "floatingText", x: other.x, y: 2.0, z: other.z, text: "MAGNET PULL!", color: "#38d9f5", scale: 1.05 });
            }
          }
        } else if (fId === "hawa_cannon") {
          // Compressed-air gust: zero base damage, huge knockback cone for Wall Slams & Ring-Outs!
          events.push({ type: "ringWave", x: bot.x + dirX * 2.8, z: bot.z + dirZ * 2.8, color: "#7ce8ff", maxRadius: 4.4 });
          events.push({ type: "sparks", x: bot.x + dirX * 1.4, y: 0.7, z: bot.z + dirZ * 1.4, color: "#e0f7ff", count: 16, speed: 12 });
          events.push({ type: "soundEvent", cue: "dash" });
          for (const other of state.bots) {
            if (!other.alive || other.id === bot.id) continue;
            const dx = other.x - bot.x;
            const dz = other.z - bot.z;
            const d = Math.hypot(dx, dz);
            if (d > 0.2 && d < 9.5 && (dx * dirX + dz * dirZ) / d > 0.48) {
              const push = (24 * (state.mode === "sumo" ? 1.28 : 1.0)) / Math.max(0.75, other.stats.mass);
              other.vx += (dx / d) * push;
              other.vz += (dz / d) * push;
              other.lastHitBy = bot.id;
              other.lastHitTimer = 4.0;
              events.push({ type: "floatingText", x: other.x, y: 2.1, z: other.z, text: "GUST PUSH!", color: "#7ce8ff", scale: 1.1 });
            }
          }
        } else if (fId === "kanta_net") {
          state.projectiles.push({
            id: allocProjId(state),
            ownerId: bot.id,
            x: bot.x + dirX * (bot.radius + 0.6),
            y: 0.72,
            z: bot.z + dirZ * (bot.radius + 0.6),
            vx: dirX * 19,
            vz: dirZ * 19,
            life: 1.15,
            damage: 9 * bot.stats.damage * rangedBusMult,
            knockback: 4 * bot.stats.knockback,
            color: "#facc15",
          });
        } else if (fId === "harpoon_spear") {
          state.projectiles.push({
            id: allocProjId(state),
            ownerId: bot.id,
            x: bot.x + dirX * (bot.radius + 0.65),
            y: 0.7,
            z: bot.z + dirZ * (bot.radius + 0.65),
            vx: dirX * 26,
            vz: dirZ * 26,
            life: 1.1,
            damage: 12.5 * bot.stats.damage * rangedBusMult,
            knockback: 11 * bot.stats.knockback,
            color: "#ffd166",
          });
        } else if (fId === "flame_plow") {
          state.projectiles.push({
            id: allocProjId(state),
            ownerId: bot.id,
            x: bot.x + dirX * (bot.radius + 0.55),
            y: 0.65,
            z: bot.z + dirZ * (bot.radius + 0.55),
            vx: dirX * 15,
            vz: dirZ * 15,
            life: 0.68,
            damage: 10 * bot.stats.damage,
            knockback: 7,
            color: "#ff7a18",
          });
        } else if (fId === "shock_cannon") {
          state.projectiles.push({
            id: allocProjId(state),
            ownerId: bot.id,
            x: bot.x + dirX * (bot.radius + 0.6),
            y: 0.72,
            z: bot.z + dirZ * (bot.radius + 0.6),
            vx: dirX * 19,
            vz: dirZ * 19,
            life: 1.0,
            damage: 12 * bot.stats.damage,
            knockback: 10.5 * bot.stats.knockback,
            color: "#c77dff",
          });
        }

        if (bot.loadout.upper === "bhanwar_vortex") {
          if (!state.hazards) state.hazards = [];
          const vx = bot.x + dirX * 7.2;
          const vz = bot.z + dirZ * 7.2;
          state.hazards.push({ id: `hz_${Math.floor(state.time * 1000)}_${state.hazards.length}`, ownerId: bot.id, kind: "vortex", x: vx, z: vz, radius: 6.2, life: 2.2 });
          events.push({ type: "ringWave", x: vx, z: vz, color: "#a855f7", maxRadius: 5.8 });
          events.push({ type: "soundEvent", cue: "emp" });
          events.push({ type: "floatingText", x: vx, y: 2.2, z: vz, text: "VORTEX!", color: "#c084fc", scale: 1.15 });
        } else if (bot.loadout.upper === "aghor_beam") {
          // Thermal cutting lance: consecutive ticks ramp damage 1x -> 2.4x!
          const mult = (bot.overdriveTimer > 0 ? 1.35 : 1) * (1 + Math.min(1.4, bot.beamRamp ?? 0));
          bot.beamRamp = Math.min(1.4, (bot.beamRamp ?? 0) + 0.22);
          state.projectiles.push({
            id: allocProjId(state),
            ownerId: bot.id,
            x: bot.x + dirX * (bot.radius + 0.55),
            y: 0.9,
            z: bot.z + dirZ * (bot.radius + 0.55),
            vx: dirX * 36,
            vz: dirZ * 36,
            life: 0.38,
            damage: 6.8 * bot.stats.damage * mult,
            knockback: 2.6 * bot.stats.knockback,
            color: "#ff4d29",
          });
          events.push({ type: "soundEvent", cue: "saw" });
        } else if (
          bot.loadout.upper === "agni_rocket" ||
          bot.loadout.upper === "vajra_mortar" ||
          bot.loadout.upper === "railgun_lance" ||
          bot.loadout.upper === "plasma_repeater" ||
          bot.loadout.upper === "acid_lobber" ||
          bot.loadout.upper === "shrapnel_shotgun"
        ) {
          const uId = bot.loadout.upper;
          const mult = bot.overdriveTimer > 0 ? 1.35 : 1;
          if (uId === "shrapnel_shotgun") {
            // 3-pellet spread cone blast!
            for (const spread of [-0.22, 0, 0.22]) {
              const a = bot.angle + spread;
              state.projectiles.push({
                id: allocProjId(state),
                ownerId: bot.id,
                x: bot.x + Math.cos(a) * (bot.radius + 0.55),
                y: 0.9,
                z: bot.z + Math.sin(a) * (bot.radius + 0.55),
                vx: Math.cos(a) * 20,
                vz: Math.sin(a) * 20,
                life: 0.85,
                damage: 10 * bot.stats.damage * mult,
                knockback: 7.5 * bot.stats.knockback,
                color: "#ffb24d",
              });
            }
          } else {
            const pSpeed =
              uId === "railgun_lance" ? 34 : uId === "plasma_repeater" ? 23 : uId === "acid_lobber" ? 14.5 : uId === "vajra_mortar" ? 16 : 19;
            const pLife =
              uId === "railgun_lance" ? 1.3 : uId === "plasma_repeater" ? 1.1 : uId === "acid_lobber" ? 1.65 : uId === "vajra_mortar" ? 1.7 : 1.4;
            const pDmg =
              uId === "railgun_lance" ? 24 : uId === "plasma_repeater" ? 9 : uId === "acid_lobber" ? 19 : uId === "vajra_mortar" ? 22 : 16;
            const pKb =
              uId === "railgun_lance" ? 14.5 : uId === "plasma_repeater" ? 5.2 : uId === "acid_lobber" ? 11 : uId === "vajra_mortar" ? 16.5 : 11.5;
            const pCol =
              uId === "railgun_lance" ? "#38d9f5" : uId === "plasma_repeater" ? "#c77dff" : uId === "acid_lobber" ? "#4ade80" : uId === "vajra_mortar" ? "#ffd166" : "#ff6b35";
            state.projectiles.push({
              id: allocProjId(state),
              ownerId: bot.id,
              x: bot.x + dirX * (bot.radius + 0.55),
              y: 0.9,
              z: bot.z + dirZ * (bot.radius + 0.55),
              vx: dirX * pSpeed,
              vz: dirZ * pSpeed,
              life: pLife,
              damage: pDmg * bot.stats.damage * mult,
              knockback: pKb * bot.stats.knockback,
              color: pCol,
            });
          }
          events.push({ type: "soundEvent", cue: "rocket" });
          bot.vx -= dirX * 2.2;
          bot.vz -= dirZ * 2.2;
        } else {
          const isHammer = bot.loadout.upper === "hathoda_hammer";
          const isFlail = bot.loadout.upper === "plasma_flail" || bot.loadout.upper === "charkha_flail";
          const isSpinner = bot.loadout.upper === "aari_saw" || bot.loadout.upper === "chakri_bar" || bot.loadout.upper === "charkha_flail";
          const isByow = bot.loadout.upper === "byow_custom";
          const heavy = Math.max(0, Math.min(1, input.heavyCharge ?? 0));
          const isPowerStrike = heavy >= 0.45;
          // Real BattleBots KE = 1/2 I w^2 scaling: faster speed/RPM = harder spinner hits!
          const curSpd = Math.hypot(bot.vx, bot.vz);
          const rpmBonus = isSpinner ? 1 + Math.min(0.35, curSpd * 0.028) : 1;
          const flailReach = bot.loadout.upper === "charkha_flail" ? 4.15 + Math.min(0.7, curSpd * 0.045) : 4.3;
          const reach = (cw ? cw.reach : isHammer ? 4.25 : isFlail ? flailReach : 3.85) + heavy * 0.65;
          const coneDot = isFlail ? -1.0 : -0.22; // Forgiving forward cleave so close visual hits ALWAYS connect!
          const baseDmg = (isByow ? 18 : isHammer ? 19 : isFlail ? 16 : 14) * rpmBonus * (1 + heavy * 0.42);
          const baseKb = (isByow ? 13.5 : isHammer ? 16.0 : isFlail ? 13.0 : 10.5) * rpmBonus * (1 + heavy * 0.52);

          bot.vx += dirX * (isHammer ? 4.2 : isByow ? 6.2 : 5.8) * (1 + heavy * 0.4);
          bot.vz += dirZ * (isHammer ? 4.2 : isByow ? 6.2 : 5.8) * (1 + heavy * 0.4);
          events.push({ type: "soundEvent", cue: isHammer || isPowerStrike ? "hammer" : "saw" });

          if (isPowerStrike && bot.isPlayer) {
            events.push({
              type: "floatingText",
              x: bot.x,
              y: bot.y + 2.1,
              z: bot.z,
              text: "POWER STRIKE!",
              color: "#ffb830",
              scale: 1.15,
            });
          }

          events.push({
            type: "ringWave",
            x: bot.x + dirX * (reach * 0.42),
            z: bot.z + dirZ * (reach * 0.42),
            color: isByow && cw ? cw.color : isPowerStrike ? "#ffb830" : isHammer ? "#ff6b35" : "#72efdd",
            maxRadius: reach * 0.72,
          });

          for (const other of state.bots) {
            if (!other.alive || other.id === bot.id) continue;
            const dx = other.x - bot.x;
            const dz = other.z - bot.z;
            const d = Math.hypot(dx, dz);
            if (d <= reach + other.radius) {
              const nx = dx / Math.max(0.05, d);
              const nz = dz / Math.max(0.05, d);
              if (nx * dirX + nz * dirZ >= coneDot) {
                const mult = (bot.overdriveTimer > 0 ? 1.35 : 1) * (bot.clutchActive ? 1.15 : 1);
                applyDamage(
                  other,
                  bot,
                  baseDmg * bot.stats.damage * mult,
                  nx * baseKb * bot.stats.knockback,
                  nz * baseKb * bot.stats.knockback,
                  isHammer || isByow || isPowerStrike || bot.overdriveTimer > 0,
                  events,
                  cfg
                );
              }
            }
          }
        }
      }
    }

    // Gentle Beyblade concave bowl pull toward center (SDF-aware across COMPACT/LARGE/COLOSSAL!)
    const r = Math.hypot(bot.x, bot.z);
    if (r > 0.35 && sampleArenaSDF(bot.x, bot.z, getArenaShape(state.arenaId, state.arenaSize)).dist < 0) {
      bot.vx -= (bot.x / r) * cfg.bowlGravity * dt;
      bot.vz -= (bot.z / r) * cfg.bowlGravity * dt;
    }

    // === REAL ARCADE RC BOT TRACTION (eliminates ice-skating!) ===
    // Decompose velocity into forward & lateral along bot facing angle,
    // applying strong lateral tire grip so drifting & turning feel snappy!
    let oilMult = 1.0;
    for (const hz of state.hazards ?? []) {
      if (hz.kind === "oil" && hz.ownerId !== bot.id && Math.hypot(bot.x - hz.x, bot.z - hz.z) < hz.radius) {
        oilMult = 0.45;
        break;
      }
    }
    const fwdX = Math.cos(bot.angle);
    const fwdZ = Math.sin(bot.angle);
    const rightX = -fwdZ;
    const rightZ = fwdX;
    const fwdSpeed = bot.vx * fwdX + bot.vz * fwdZ;
    const latSpeed = bot.vx * rightX + bot.vz * rightZ;
    const isWalker = bot.loadout.body === "kankal";
    const fwdDamp = Math.exp(-(bot.y > 0.25 ? 0.8 : (isWalker ? 4.8 : 2.35) * terrainFric * oilMult) * dt);
    const latGrip = Math.exp(-(bot.y > 0.25 ? 0.6 : (isWalker ? 4.8 : 8.8) * terrainFric * oilMult) * dt);
    bot.vx = fwdX * fwdSpeed * fwdDamp + rightX * latSpeed * latGrip;
    bot.vz = fwdZ * fwdSpeed * fwdDamp + rightZ * latSpeed * latGrip;

    const spd = Math.hypot(bot.vx, bot.vz);
    const maxSpd = bot.stats.speed * speedMult * 1.95;
    if (spd > 21) {
      // Hard velocity safety cap prevents wall/pillar/grappler stacking from flinging bots uncontrollably
      bot.vx = (bot.vx / spd) * 21;
      bot.vz = (bot.vz / spd) * 21;
    } else if (spd > maxSpd && bot.stunTimer <= 0 && bot.y <= 0.15) {
      bot.vx = (bot.vx / spd) * maxSpd;
      bot.vz = (bot.vz / spd) * maxSpd;
    }

    // Swept sub-step integration for high-speed dashes (prevents pillar/wall tunneling!)
    const prevBX = bot.x;
    const prevBZ = bot.z;
    const moveStep = Math.hypot(bot.vx * dt, bot.vz * dt);
    const subSteps = moveStep > 0.25 ? Math.min(4, Math.ceil(moveStep / 0.22)) : 1;
    const subDt = dt / subSteps;
    const arenaShape = getArenaShape(state.arenaId, state.arenaSize);
    for (let sIdx = 0; sIdx < subSteps; sIdx++) {
      bot.x += bot.vx * subDt;
      bot.z += bot.vz * subDt;
      for (const pillar of state.pillars) {
        const pdx = bot.x - pillar.x;
        const pdz = bot.z - pillar.z;
        const pd = Math.hypot(pdx, pdz);
        const minP = pillar.radius + bot.radius;
        if (pd < minP && pd > 1e-4) {
          const pnx = pdx / pd;
          const pnz = pdz / pd;
          bot.x = pillar.x + pnx * minP;
          bot.z = pillar.z + pnz * minP;
          const pvn = bot.vx * pnx + bot.vz * pnz;
          if (pvn < 0) {
            bot.vx -= pnx * pvn * 1.4;
            bot.vz -= pnz * pvn * 1.4;
          }
        }
      }
      void prevBX; void prevBZ;
    }

    // === SDF-BASED ENCLOSED STADIUM WALL BOUNCE — OR SUMO RING-OUT! ===
    const sdf = sampleArenaSDF(bot.x, bot.z, arenaShape);
    if (state.mode === "sumo" && sdf.dist > 0.65) {
      const attacker = bot.lastHitBy ? state.bots.find((b) => b.id === bot.lastHitBy) ?? null : null;
      eliminateBot(bot, attacker, "ring_out", events);
      continue;
    } else if (state.mode !== "sumo" && sdf.dist > -bot.radius) {
      const push = sdf.dist + bot.radius;
      const nx = sdf.nx;
      const nz = sdf.nz;
      bot.x -= nx * push;
      bot.z -= nz * push;
      const vn = bot.vx * nx + bot.vz * nz;
      if (vn > 0) {
        const wallSpeed = vn;
        bot.vx -= nx * vn * 1.72;
        bot.vz -= nz * vn * 1.72;
        events.push({ type: "sparks", x: bot.x + nx * bot.radius, y: 0.65, z: bot.z + nz * bot.radius, color: "#00e5ff", count: 8, speed: 5.5 });
        if (wallSpeed > 10.5) {
          const attacker = bot.lastHitBy ? state.bots.find((b) => b.id === bot.lastHitBy) ?? null : null;
          applyDamage(bot, attacker, 7, -nx * 4, -nz * 4, false, events, cfg);
          events.push({ type: "floatingText", x: bot.x, y: 2.1, z: bot.z, text: "WALL SLAM!", color: "#00e5ff", scale: 1.05 });
        } else {
          events.push({ type: "soundEvent", cue: "hit_light" });
        }
      }
    }

    // Vertical gravity & ground bounce physics for flips/launches!
    if (bot.y > 0 || bot.vy > 0) {
      bot.vy -= 26 * dt;
      bot.y += bot.vy * dt;
      if (bot.y <= 0) {
        const impactVy = Math.abs(bot.vy);
        bot.y = 0;
        if (impactVy > 9.8) {
          // Only true high flipper tosses trigger fall-slam damage
          const slamDmg = Math.min(12, Math.round((impactVy - 7.5) * 1.4));
          const attacker = bot.lastHitBy ? state.bots.find((b) => b.id === bot.lastHitBy) ?? null : null;
          applyDamage(bot, attacker, slamDmg, 0, 0, false, events, cfg);
          events.push({ type: "floatingText", x: bot.x, y: 1.9, z: bot.z, text: `SLAM! -${slamDmg}`, color: "#ff9f1c", scale: 1.1 });
        }
        if (impactVy > 4.2) {
          events.push({ type: "sparks", x: bot.x, y: 0.15, z: bot.z, color: "#ffd166", count: 7, speed: 4.5 });
          events.push({ type: "soundEvent", cue: "hit_light" });
          bot.vy = -bot.vy * 0.14;
        } else {
          bot.vy = 0;
        }
      }
    }

    // Respawn smashable scrap crates
    for (const c of state.crates) {
      if (!c.alive) {
        c.respawnTimer -= dt;
        if (c.respawnTimer <= 0) c.alive = true;
      }
    }

    // Bumper pillar pinball collisions (+WALL SLAM bonus damage!)
    for (const pillar of state.pillars) {
      const dx = bot.x - pillar.x;
      const dz = bot.z - pillar.z;
      const d = Math.hypot(dx, dz);
      const minD = bot.radius + pillar.radius;
      if (d < minD && d > 0.001) {
        const nx = dx / d;
        const nz = dz / d;
        bot.x = pillar.x + nx * minD;
        bot.z = pillar.z + nz * minD;
        const vn = bot.vx * nx + bot.vz * nz;
        if (vn < 0) {
          const slamSpeed = -vn;
          bot.vx -= nx * vn * 1.95;
          bot.vz -= nz * vn * 1.95;
          events.push({ type: "ringWave", x: pillar.x, z: pillar.z, color: "#ffb830", maxRadius: 2.2 });
          events.push({ type: "sparks", x: pillar.x + nx * pillar.radius, y: 0.7, z: pillar.z + nz * pillar.radius, color: "#ffb830", count: 9, speed: 6 });
          if (slamSpeed > 9.5) {
            const attacker = bot.lastHitBy ? state.bots.find((b) => b.id === bot.lastHitBy) ?? null : null;
            applyDamage(bot, attacker, 8, nx * 4, nz * 4, false, events, cfg);
            events.push({ type: "floatingText", x: bot.x, y: 2.0, z: bot.z, text: "WALL SLAM!", color: "#ffb830", scale: 1.05 });
          } else {
            events.push({ type: "soundEvent", cue: "hit_light" });
          }
        }
      }
    }

    // Smashable scrap crate & Mystery ? box pickups!
    for (const c of state.crates) {
      if (!c.alive) continue;
      if (Math.hypot(bot.x - c.x, bot.z - c.z) < bot.radius + c.radius) {
        c.alive = false;
        c.respawnTimer = 11;
        const fxCol = c.reward === "mystery" ? "#c77dff" : c.reward === "charge" ? "#ffb830" : "#2ecc71";
        events.push({ type: "burstDebris", botId: c.id, x: c.x, y: 0.5, z: c.z, color: fxCol });
        events.push({ type: "soundEvent", cue: "pad_pickup" });
        if (c.reward === "mystery") {
          const items: MysteryItemType[] = ["rocket", "mine", "shield", "spike"];
          const picked = items[Math.floor(nextRand(state) * items.length)];
          bot.heldItem = picked;
          events.push({ type: "floatingText", x: c.x, y: 1.8, z: c.z, text: `${picked.toUpperCase()}!`, color: "#c77dff", scale: 1.15 });
        } else if (c.reward === "charge") {
          bot.charge = Math.min(100, bot.charge + 22);
          events.push({ type: "floatingText", x: c.x, y: 1.6, z: c.z, text: "+22% RPM!", color: "#ffb830" });
        } else {
          bot.hp = Math.min(bot.maxHp, bot.hp + 18);
          events.push({ type: "floatingText", x: c.x, y: 1.6, z: c.z, text: "+18 HP!", color: "#2ecc71" });
        }
      }
    }

    // Stadium Boost Strips (+65% speed burst!)
    for (const strip of state.boostStrips) {
      if (Math.hypot(bot.x - strip.x, bot.z - strip.z) < strip.radius) {
        if (bot.overclockTimer < 0.85) {
          const sx = Math.cos(strip.angle);
          const sz = Math.sin(strip.angle);
          bot.vx += sx * 12.5;
          bot.vz += sz * 12.5;
          bot.overclockTimer = 1.2;
          events.push({ type: "sparks", x: bot.x, y: 0.3, z: bot.z, color: "#00e5ff", count: 8, speed: 6 });
          events.push({ type: "soundEvent", cue: "dash" });
          events.push({ type: "floatingText", x: bot.x, y: 1.8, z: bot.z, text: "BOOST!", color: "#00e5ff", scale: 0.95 });
        }
      }
    }

    // === NEW CREATIVE SIDE WEAPONS (Taser Coils, Grappler Hook, Flame Jets, Mini Buzzsaws!) ===
    if (bot.loadout.side === "taser_coils") {
      for (const other of state.bots) {
        if (!other.alive || other.id === bot.id || other.flashTimer > 0) continue;
        const dx = other.x - bot.x;
        const dz = other.z - bot.z;
        const d = Math.hypot(dx, dz);
        if (d < 3.55 && nextRand(state) < 0.08) {
          other.stunTimer = Math.max(other.stunTimer, 0.25);
          events.push({ type: "sparks", x: (bot.x + other.x) * 0.5, y: 0.9, z: (bot.z + other.z) * 0.5, color: "#38d9f5", count: 8, speed: 7 });
          events.push({ type: "floatingText", x: other.x, y: 2.0, z: other.z, text: "ZAP!", color: "#38d9f5", scale: 0.95 });
          applyDamage(other, bot, 4, (dx / Math.max(0.1, d)) * 4.5, (dz / Math.max(0.1, d)) * 4.5, false, events, cfg);
          other.flashTimer = 0.55;
        }
      }
    } else if (bot.loadout.side === "flame_jets") {
      for (const other of state.bots) {
        if (!other.alive || other.id === bot.id || other.flashTimer > 0) continue;
        const dx = other.x - bot.x;
        const dz = other.z - bot.z;
        const d = Math.hypot(dx, dz);
        if (d < 3.35) {
          events.push({ type: "sparks", x: other.x, y: 0.65, z: other.z, color: "#ff7a18", count: 6, speed: 5.5 });
          applyDamage(other, bot, 5, (dx / Math.max(0.1, d)) * 3.8, (dz / Math.max(0.1, d)) * 3.8, false, events, cfg);
          other.flashTimer = 0.42;
        }
      }
    } else if (bot.loadout.side === "buzz_saws") {
      for (const other of state.bots) {
        if (!other.alive || other.id === bot.id || other.flashTimer > 0) continue;
        const dx = other.x - bot.x;
        const dz = other.z - bot.z;
        const d = Math.hypot(dx, dz);
        if (d < bot.radius + other.radius + 0.95) {
          applyDamage(other, bot, 6, (dx / Math.max(0.1, d)) * 7.2, (dz / Math.max(0.1, d)) * 7.2, false, events, cfg);
          other.flashTimer = 0.32;
        }
      }
    } else if (bot.loadout.side === "grappler_hook" && input.attack && bot.attackCd > 0.2) {
      for (const other of state.bots) {
        if (!other.alive || other.id === bot.id) continue;
        const dx = bot.x - other.x;
        const dz = bot.z - other.z;
        const d = Math.hypot(dx, dz);
        if (d > 3.0 && d < 8.4) {
          other.vx += (dx / d) * 18.0 * dt * 6;
          other.vz += (dz / d) * 18.0 * dt * 6;
          if (nextRand(state) < 0.14) {
            events.push({ type: "sparks", x: (bot.x + other.x) * 0.5, y: 0.85, z: (bot.z + other.z) * 0.5, color: "#ffd166", count: 4, speed: 4 });
            events.push({ type: "floatingText", x: other.x, y: 2.0, z: other.z, text: "GRAPPLED!", color: "#ffd166", scale: 0.95 });
          }
        }
      }
    }

    // Active continuous spinning-weapon contact hitbox (so spinning blades/orbs ALWAYS hit on visual touch!)
    const isAutoSpinner =
      bot.loadout.upper === "plasma_flail" ||
      bot.loadout.upper === "aari_saw" ||
      bot.loadout.upper === "chakri_bar";
    if (isAutoSpinner) {
      const spinReach = bot.loadout.upper === "plasma_flail" ? 1.55 : bot.loadout.upper === "chakri_bar" ? 1.45 : 1.15;
      for (const other of state.bots) {
        if (!other.alive || other.id === bot.id || other.flashTimer > 0) continue;
        const dx = other.x - bot.x;
        const dz = other.z - bot.z;
        const d = Math.hypot(dx, dz);
        if (d < bot.radius + other.radius + spinReach) {
          const nx = dx / Math.max(0.05, d);
          const nz = dz / Math.max(0.05, d);
          const baseSpin = bot.loadout.upper === "plasma_flail" ? 7 : 6;
          applyDamage(other, bot, baseSpin * bot.stats.damage, nx * 8.5, nz * 8.5, false, events, cfg);
          other.flashTimer = 0.28; // crisp shred cadence (3.5 hits/sec)
        }
      }
    }

    // Active Spike Ring close-contact shred!
    if (bot.spikeRingTimer > 0) {
      for (const other of state.bots) {
        if (!other.alive || other.id === bot.id) continue;
        const dx = other.x - bot.x;
        const dz = other.z - bot.z;
        const d = Math.hypot(dx, dz);
        if (d < bot.radius + other.radius + 1.05 && other.flashTimer <= 0) {
          const nx = dx / Math.max(0.05, d);
          const nz = dz / Math.max(0.05, d);
          applyDamage(other, bot, 12, nx * 10, nz * 10, false, events, cfg);
        }
      }
    }

    // Power Pad pickup
    for (const pad of state.pads) {
      if (pad.cooldown > 0) continue;
      if (Math.hypot(bot.x - pad.x, bot.z - pad.z) < pad.radius + bot.radius * 0.6) {
        pad.cooldown = 6.5;
        events.push({ type: "soundEvent", cue: "pad_pickup" });
        if (pad.type === "overcharge") {
          bot.charge = Math.min(100, bot.charge + 35);
          events.push({ type: "floatingText", x: bot.x, y: 2.0, z: bot.z, text: "+35% CHARGE", color: "#ffb830" });
        } else if (pad.type === "repair") {
          bot.hp = Math.min(bot.maxHp, bot.hp + 26);
          if (bot.hp > bot.maxHp * cfg.clutchHpThreshold) bot.clutchActive = false;
          events.push({ type: "floatingText", x: bot.x, y: 2.0, z: bot.z, text: "+26 HP", color: "#2ecc71" });
        } else {
          // Magnet trap pulls nearby enemies inward
          events.push({ type: "ringWave", x: pad.x, z: pad.z, color: "#9b5de5", maxRadius: 5.5 });
          events.push({ type: "floatingText", x: bot.x, y: 2.0, z: bot.z, text: "MAGNET!", color: "#c77dff" });
          for (const other of state.bots) {
            if (!other.alive || other.id === bot.id) continue;
            const dx = pad.x - other.x;
            const dz = pad.z - other.z;
            const d = Math.hypot(dx, dz) || 1;
            other.vx += (dx / d) * 10;
            other.vz += (dz / d) * 10;
          }
        }
      }
    }

    // (Ring-out handled inside vertical gravity block above)
  }

  // Bot-to-bot elastic physics collisions
  for (let i = 0; i < state.bots.length; i++) {
    const a = state.bots[i];
    if (!a.alive) continue;
    for (let j = i + 1; j < state.bots.length; j++) {
      const b = state.bots[j];
      if (!b.alive) continue;
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const d = Math.hypot(dx, dz);
      const minD = a.radius + b.radius;
      if (d < minD && d > 0.0001) {
        const nx = dx / d;
        const nz = dz / d;
        const overlap = minD - d;
        const totalMass = a.stats.mass + b.stats.mass;
        a.x -= nx * overlap * (b.stats.mass / totalMass);
        a.z -= nz * overlap * (b.stats.mass / totalMass);
        b.x += nx * overlap * (a.stats.mass / totalMass);
        b.z += nz * overlap * (a.stats.mass / totalMass);

        const relVx = b.vx - a.vx;
        const relVz = b.vz - a.vz;
        const relAlongNormal = relVx * nx + relVz * nz;
        if (relAlongNormal < 0) {
          const restitution =
            a.loadout.front === "bouncer_bumper" || b.loadout.front === "bouncer_bumper" ? 1.18 : 0.84;
          const jImp = (-(1 + restitution) * relAlongNormal) / (1 / a.stats.mass + 1 / b.stats.mass);
          a.vx -= (jImp / a.stats.mass) * nx;
          a.vz -= (jImp / a.stats.mass) * nz;
          b.vx += (jImp / b.stats.mass) * nx;
          b.vz += (jImp / b.stats.mass) * nz;
          // Glancing bot-vs-bot angular spin torque (Physics for Game Developers: τ = r × J)
          const tx = -nz;
          const tz = nx;
          const relTan = relVx * tx + relVz * tz;
          const spinKick = Math.max(-3.8, Math.min(3.8, relTan * 0.22));
          a.spinVel = Math.max(-9.5, Math.min(9.5, (a.spinVel ?? 0) - spinKick / Math.max(0.8, a.stats.mass)));
          b.spinVel = Math.max(-9.5, Math.min(9.5, (b.spinVel ?? 0) + spinKick / Math.max(0.8, b.stats.mass)));

          // Ramming + active FRONT-WEAPON contact damage (works on bumps & weapon rams!)
          const impactSpeed = -relAlongNormal;
          if (impactSpeed > 2.2) {
            const aFwd = Math.cos(a.angle) * nx + Math.sin(a.angle) * nz;
            const bFwd = Math.cos(b.angle) * -nx + Math.sin(b.angle) * -nz;
            const frontDmgA = a.loadout.front === "chakki_drum" || a.loadout.front === "daant_crusher" || a.loadout.front === "spike_forks" || a.loadout.front === "tesla_ram" ? 7 : 4;
            const frontDmgB = b.loadout.front === "chakki_drum" || b.loadout.front === "daant_crusher" || b.loadout.front === "spike_forks" || b.loadout.front === "tesla_ram" ? 7 : 4;
            const speedBonus = Math.min(10, Math.max(0, (impactSpeed - 2.2) * 0.95));
            if (aFwd > 0.35 && b.flashTimer <= 0) {
              applyDamage(b, a, (frontDmgA + speedBonus) * a.stats.damage, nx * 6.5, nz * 6.5, impactSpeed > 10, events, cfg);
            } else if (bFwd > 0.35 && a.flashTimer <= 0) {
              applyDamage(a, b, (frontDmgB + speedBonus) * b.stats.damage, -nx * 6.5, -nz * 6.5, impactSpeed > 10, events, cfg);
            } else if (impactSpeed > 6.5) {
              const aSpeed = Math.hypot(a.vx, a.vz);
              const bSpeed = Math.hypot(b.vx, b.vz);
              if (aSpeed >= bSpeed) {
                applyDamage(b, a, speedBonus * a.stats.knockback, nx * 5.2, nz * 5.2, impactSpeed > 12, events, cfg);
              } else {
                applyDamage(a, b, speedBonus * b.stats.knockback, -nx * 5.2, -nz * 5.2, impactSpeed > 12, events, cfg);
              }
            }
          }
        }
      }
    }
  }

  // Update armed floor Mines
  for (let i = state.mines.length - 1; i >= 0; i--) {
    const m = state.mines[i];
    m.life -= dt;
    m.armTimer = Math.max(0, m.armTimer - dt);
    let exploded = false;
    if (m.armTimer <= 0) {
      for (const bot of state.bots) {
        if (!bot.alive || bot.id === m.ownerId) continue;
        if (Math.hypot(bot.x - m.x, bot.z - m.z) < bot.radius + m.radius) {
          const owner = state.bots.find((b) => b.id === m.ownerId) ?? null;
          const dx = bot.x - m.x;
          const dz = bot.z - m.z;
          const d = Math.hypot(dx, dz) || 1;
          events.push({ type: "ringWave", x: m.x, z: m.z, color: "#ff3b30", maxRadius: 4.0 });
          events.push({ type: "sparks", x: m.x, y: 0.6, z: m.z, color: "#ff5a36", count: 18, speed: 9 });
          events.push({ type: "soundEvent", cue: "crane_slam" });
          applyDamage(bot, owner, 26, (dx / d) * 16, (dz / d) * 16, true, events, cfg);
          exploded = true;
          break;
        }
      }
    }
    if (exploded || m.life <= 0) state.mines.splice(i, 1);
  }

  // Update projectiles with swept segment-vs-circle collision (zero tunneling on fast railgun/rockets!)
  const segDistSq = (ax: number, az: number, bx: number, bz: number, px: number, pz: number): number => {
    const abx = bx - ax;
    const abz = bz - az;
    const abLenSq = abx * abx + abz * abz;
    if (abLenSq < 1e-6) return (px - ax) * (px - ax) + (pz - az) * (pz - az);
    const t = Math.max(0, Math.min(1, ((px - ax) * abx + (pz - az) * abz) / abLenSq));
    const cx = ax + abx * t;
    const cz = az + abz * t;
    return (px - cx) * (px - cx) + (pz - cz) * (pz - cz);
  };

  for (let i = state.projectiles.length - 1; i >= 0; i--) {
    const p = state.projectiles[i];
    const prevX = p.x;
    const prevZ = p.z;
    p.life -= dt;
    p.x += p.vx * dt;
    p.z += p.vz * dt;
    let hit = false;

    // 1. Solid Bumper Pillar collision (swept)!
    for (const pl of state.pillars) {
      const rr = pl.radius + 0.35;
      if (segDistSq(prevX, prevZ, p.x, p.z, pl.x, pl.z) < rr * rr) {
        events.push({ type: "ringWave", x: p.x, z: p.z, color: p.color, maxRadius: 2.2 });
        events.push({ type: "sparks", x: p.x, y: 0.75, z: p.z, color: p.color, count: 10, speed: 6 });
        events.push({ type: "soundEvent", cue: "hit_light" });
        hit = true;
        break;
      }
    }

    // 2. Solid Scrap / Mystery Crate collision (swept — smashes crate open!)
    if (!hit) {
      for (const c of state.crates) {
        if (!c.alive) continue;
        const rr = c.radius + 0.4;
        if (segDistSq(prevX, prevZ, p.x, p.z, c.x, c.z) < rr * rr) {
          c.alive = false;
          c.respawnTimer = 11;
          events.push({ type: "burstDebris", botId: c.id, x: c.x, y: 0.5, z: c.z, color: p.color });
          events.push({ type: "soundEvent", cue: "hit_light" });
          hit = true;
          break;
        }
      }
    }

    // 3. Solid Enclosed Stadium Wall collision using exact Arena SDF!
    if (!hit && sampleArenaSDF(p.x, p.z, getArenaShape(state.arenaId, state.arenaSize)).dist >= -0.2) {
      events.push({ type: "sparks", x: p.x, y: 0.75, z: p.z, color: p.color, count: 8, speed: 5.5 });
      hit = true;
    }

    // 4. Bot collision (swept!) + explosive splash shockwave
    if (!hit) {
      for (const bot of state.bots) {
        if (!bot.alive || bot.id === p.ownerId) continue;
        const rr = bot.radius + 0.45;
        if (segDistSq(prevX, prevZ, p.x, p.z, bot.x, bot.z) < rr * rr) {
          const owner = state.bots.find((b) => b.id === p.ownerId) ?? null;
          const speed = Math.hypot(p.vx, p.vz) || 1;
          const incomingDot = (p.vx / speed) * Math.cos(bot.angle) + (p.vz / speed) * Math.sin(bot.angle);
          if (bot.loadout.front === "bouncer_bumper" && incomingDot < -0.22) {
            // Kinetic projectile reflector: bounce back at shooter ×1.18 speed!
            p.ownerId = bot.id;
            p.vx = -p.vx * 1.18;
            p.vz = -p.vz * 1.18;
            p.color = "#ffd166";
            p.life = Math.max(p.life, 1.35);
            events.push({ type: "ringWave", x: bot.x, z: bot.z, color: "#ffd166", maxRadius: 2.8 });
            events.push({ type: "sparks", x: p.x, y: p.y, z: p.z, color: "#ffd166", count: 10, speed: 6.5 });
            events.push({ type: "floatingText", x: bot.x, y: 2.2, z: bot.z, text: "REFLECT!", color: "#ffd166", scale: 1.05 });
            events.push({ type: "soundEvent", cue: "hit_light" });
            hit = false;
            break;
          }
          // Kanta Bola tether slow
          if (p.color === "#facc15") {
            bot.netTimer = Math.max(bot.netTimer ?? 0, 2.4);
            events.push({ type: "floatingText", x: bot.x, y: 2.25, z: bot.z, text: "SNARED!", color: "#facc15", scale: 1.05 });
          }
          // Flame Plow ignites oil puddles near impact!
          if (p.color === "#ff7a18") {
            for (const hz of state.hazards ?? []) {
              if (hz.kind === "oil" && Math.hypot(hz.x - p.x, hz.z - p.z) < hz.radius + 2.2) {
                hz.kind = "fire";
                hz.life = Math.max(hz.life, 4.0);
                events.push({ type: "floatingText", x: hz.x, y: 2.0, z: hz.z, text: "IGNITE!", color: "#ff7a18", scale: 1.15 });
              }
            }
          }
          applyDamage(
            bot,
            owner,
            p.damage,
            (p.vx / speed) * p.knockback * (state.mode === "sumo" ? 1.28 : 1.0),
            (p.vz / speed) * p.knockback * (state.mode === "sumo" ? 1.28 : 1.0),
            p.damage >= 15,
            events,
            cfg
          );
          const splashR = p.color === "#4ade80" ? 4.8 : 3.6;
          events.push({ type: "ringWave", x: p.x, z: p.z, color: p.color, maxRadius: splashR });
          events.push({ type: "sparks", x: p.x, y: 0.7, z: p.z, color: p.color, count: 14, speed: 9 });
          if (p.color !== "#c77dff") {
            for (const other of state.bots) {
              if (!other.alive || other.id === p.ownerId || other.id === bot.id) continue;
              const sdx = other.x - p.x;
              const sdz = other.z - p.z;
              const sd = Math.hypot(sdx, sdz);
              if (sd < splashR + other.radius) {
                applyDamage(other, owner, p.damage * 0.52, (sdx / Math.max(0.1, sd)) * p.knockback * 0.7, (sdz / Math.max(0.1, sd)) * p.knockback * 0.7, false, events, cfg);
              }
            }
          }
          hit = true;
          break;
        }
      }
    }

    if (hit || p.life <= 0) {
      state.projectiles.splice(i, 1);
    }
  }

  // Update persistent floor hazards (oil slicks, burning puddles, Bhanwar Vortex singularities!)
  if (state.hazards && state.hazards.length > 0) {
    for (let hi = state.hazards.length - 1; hi >= 0; hi--) {
      const hz = state.hazards[hi];
      hz.life -= dt;
      if (hz.kind === "vortex") {
        // Pull enemy bots & mines inward!
        for (const b of state.bots) {
          if (!b.alive || b.id === hz.ownerId) continue;
          const dx = hz.x - b.x;
          const dz = hz.z - b.z;
          const d = Math.hypot(dx, dz);
          if (d > 0.25 && d < hz.radius) {
            b.vx += (dx / d) * 18.5 * dt;
            b.vz += (dz / d) * 18.5 * dt;
          }
        }
        for (const mn of state.mines) {
          const dx = hz.x - mn.x;
          const dz = hz.z - mn.z;
          const d = Math.hypot(dx, dz);
          if (d > 0.2 && d < hz.radius) {
            mn.x += (dx / d) * 6.5 * dt;
            mn.z += (dz / d) * 6.5 * dt;
          }
        }
      } else if (hz.kind === "fire") {
        for (const b of state.bots) {
          if (!b.alive) continue;
          if (Math.hypot(b.x - hz.x, b.z - hz.z) < hz.radius) {
            b.burnTimer = Math.max(b.burnTimer ?? 0, 1.0);
          }
        }
      }
      if (hz.life <= 0) {
        if (hz.kind === "vortex") {
          const owner = state.bots.find((b) => b.id === hz.ownerId) ?? null;
          events.push({ type: "ringWave", x: hz.x, z: hz.z, color: "#c084fc", maxRadius: hz.radius });
          events.push({ type: "sparks", x: hz.x, y: 0.9, z: hz.z, color: "#a855f7", count: 16, speed: 9 });
          for (const b of state.bots) {
            if (!b.alive || b.id === hz.ownerId) continue;
            const d = Math.hypot(b.x - hz.x, b.z - hz.z);
            if (d < hz.radius) {
              applyDamage(b, owner, 16, 0, 0, true, events, cfg);
            }
          }
        }
        state.hazards.splice(hi, 1);
      }
    }
  }

  // Training mode: auto-respawn dummy & player so practice never ends!
  if (state.mode === "training") {
    for (const b of state.bots) {
      if (!b.alive) {
        b.alive = true;
        b.hp = b.maxHp;
        b.charge = b.isPlayer ? 100 : 0;
        b.x = b.isPlayer ? -3.8 : 3.2;
        b.z = 0;
        b.y = 0;
        b.vx = 0;
        b.vy = 0;
        b.vz = 0;
        b.clutchActive = false;
        b.deployTimer = 0.4;
      }
    }
    return;
  }

  // King of the Pit (KOTH) mode: relocate glowing lotus zone every 22s, tick solo holder toward 100 pts!
  if (state.mode === "koth" && state.koth) {
    const koth = state.koth;
    // Fast respawn in KOTH so battles stay nonstop chaos
    for (const b of state.bots) {
      if (!b.alive) {
        b.alive = true;
        b.hp = b.maxHp;
        const ang = nextRand(state) * Math.PI * 2;
        const rr = 11;
        b.x = Math.cos(ang) * rr;
        b.z = Math.sin(ang) * rr;
        b.y = 0;
        b.vx = 0;
        b.vy = 0;
        b.vz = 0;
        b.deployTimer = 0.4;
      }
    }
    koth.moveTimer -= dt;
    if (koth.moveTimer <= 0) {
      koth.moveTimer = 22;
      const a = nextRand(state) * Math.PI * 2;
      const rad = 5.5 + nextRand(state) * 6.5;
      koth.x = Math.cos(a) * rad;
      koth.z = Math.sin(a) * rad;
      events.push({ type: "ringWave", x: koth.x, z: koth.z, color: "#ffd166", maxRadius: koth.radius * 1.6 });
      events.push({ type: "floatingText", x: koth.x, y: 2.2, z: koth.z, text: "ZONE MOVED!", color: "#ffd166", scale: 1.2 });
    }
    const inside = state.bots.filter((b) => b.alive && Math.hypot(b.x - koth.x, b.z - koth.z) <= koth.radius);
    if (inside.length === 1) {
      const holder = inside[0];
      koth.scores[holder.id] = Math.min(100, (koth.scores[holder.id] ?? 0) + 9.5 * dt);
      if (koth.scores[holder.id] >= 100) {
        rankBots(state);
        state.winnerId = holder.id;
        state.phase = "gameover";
        events.push({ type: "slowMo", scale: 0.28, ms: 650 });
        events.push({ type: "soundEvent", cue: holder.isPlayer ? "victory" : "defeat" });
        return;
      }
    }
    if (state.timeRemaining <= 0) {
      rankBots(state);
      const winner = state.bots.find((b) => b.rank === 1) ?? null;
      state.winnerId = winner?.id ?? null;
      state.phase = "gameover";
      events.push({ type: "soundEvent", cue: winner?.isPlayer ? "victory" : "defeat" });
    }
    return;
  }

  // Win / timeout check
  const alive = state.bots.filter((b) => b.alive);
  if (alive.length <= 1 || state.timeRemaining <= 0) {
    rankBots(state);
    const winner = state.bots.find((b) => b.rank === 1) ?? null;
    state.winnerId = winner?.id ?? null;
    state.phase = "gameover";
    events.push({ type: "slowMo", scale: 0.28, ms: 650 });
    events.push({ type: "cameraZoom", amount: 3.1, ms: 650 });
    events.push({
      type: "soundEvent",
      cue: winner?.isPlayer ? "victory" : "defeat",
    });
  }
}

