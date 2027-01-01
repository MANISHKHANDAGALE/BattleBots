import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import {
  ARENA_LIST,
  BACK_PARTS,
  BODY_LIST,
  DEFAULT_REMOTE_CONFIG,
  FRONT_LIST,
  LIVERY_LIST,
  SIDE_PARTS,
  SKIN_FINISHES,
  SKIN_PRINTS,
  STRINGS,
  UPPER_LIST,
  WEAPON_SPECS,
  applyQuantizedSnapshot,
  cloneSimForPrediction,
  computeCustomWeaponStats,
  computePowerBudget,
  computeStats,
  getArenaShape,
  getSuddenDeathRingRadius,
  SUDDEN_DEATH_SEC,
  sampleArenaSDF,
  createMatchState,
  createTrainingState,
  getDailyChallenge,
  getPresetWeapon,
  stepSimulation,
  type AiDifficulty,
  type ArenaId,
  type ArenaSize,
  type BodyId,
  type BotInput,
  type BotLoadout,
  type CustomWeaponSpec,
  type FeedbackEvent,
  type GameMode,
  type GarageId,
  type Language,
  type MatchPhase,
  type SimulationState,
  type Vec2,
} from "@jugaad-wars/shared";
import { buildArena, disposeObject3D } from "./arenaBuilder.js";
import { SoundEngine } from "./audio.js";
import { buildBotRig, syncBotRig, type BotRig } from "./botBuilder.js";
import { crazyGames } from "./crazygames.js";
import { FeedbackBus } from "./feedback.js";
import { KillCamRecorder, encodeReplayCode } from "./replay.js";
import { TouchLayoutManager } from "./touchLayout.js";
import { network } from "./network.js";

interface Keybinds {
  dash: string;
  emp: string;
  patch: string;
  overdrive: string;
  lock: string;
}

const DEFAULT_KEYBINDS: Keybinds = {
  dash: " ",
  emp: "q",
  patch: "e",
  overdrive: "r",
  lock: "t",
};

type CameraPov = "wide" | "tpp" | "fpp";

interface SaveData {
  playerName: string;
  scrap: number;
  wins: number;
  loadout: BotLoadout;
  unlockedBodies: BodyId[];
  unlockedLiveries: GarageId[];
  arena: ArenaId;
  lang: Language;
  muted: boolean;
  shakeScale: number; // 0..1 accessibility multiplier
  cameraPov: CameraPov;
  keybinds: Keybinds;
}

const CALLSIGN_WORDS = ["BAAGH", "TITAN", "VIPER", "KOBRA", "VORTEX", "NITRO", "SHAKTI", "STRIKER"];
function makeDefaultCallsign(): string {
  const w = CALLSIGN_WORDS[Math.floor(Math.random() * CALLSIGN_WORDS.length)];
  const n = Math.floor(10 + Math.random() * 89);
  return `${w}-${n}`;
}

const SAVE_KEY = "jugaad_wars_save_v3";

function loadSave(): SaveData {
  const HERO_UNLOCKS: BodyId[] = ["lohar", "baagh", "gajraj", "mayura", "toofan", "indra", "hawa", "kankal", "garam", "pankh"] as BodyId[];
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<SaveData>;
      if (parsed.loadout) {
        const mergedBodies = Array.from(
          new Set<BodyId>([...(parsed.unlockedBodies ?? []), ...HERO_UNLOCKS])
        );
        return {
          playerName: parsed.playerName?.trim() || makeDefaultCallsign(),
          scrap: parsed.scrap ?? 120,
          wins: parsed.wins ?? 0,
          loadout: parsed.loadout,
          unlockedBodies: mergedBodies,
          unlockedLiveries: parsed.unlockedLiveries ?? ["agni", "bijli"],
          arena: ARENA_LIST.some((a) => a.id === parsed.arena) ? (parsed.arena as ArenaId) : "mumbai_dockyard",
          lang: parsed.lang === "hi" ? "hi" : "en",
          muted: Boolean(parsed.muted),
          shakeScale: typeof parsed.shakeScale === "number" ? parsed.shakeScale : 1.0,
          cameraPov: parsed.cameraPov === "tpp" || parsed.cameraPov === "fpp" ? parsed.cameraPov : "wide",
          keybinds: { ...DEFAULT_KEYBINDS, ...(parsed.keybinds ?? {}) },
        };
      }
    }
  } catch {
    // ignore storage errors
  }
  return {
    playerName: makeDefaultCallsign(),
    scrap: 120,
    wins: 0,
    loadout: { body: "baagh", front: "phatak_wedge", upper: "aari_saw", garage: "agni" },
    unlockedBodies: HERO_UNLOCKS,
    unlockedLiveries: ["agni", "bijli"],
    arena: "mumbai_dockyard",
    lang: "en",
    muted: false,
    shakeScale: 1.0,
    cameraPov: "wide",
    keybinds: { ...DEFAULT_KEYBINDS },
  };
}

function persistSave(save: SaveData): void {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(save));
  } catch {
    // ignore
  }
}

function formatKeyLabel(k: string): string {
  if (k === " ") return "SPC";
  if (k === "shift") return "SHF";
  return k.toUpperCase().slice(0, 4);
}

// === DOM ===
const canvas = document.getElementById("game-canvas") as HTMLCanvasElement;
const floatingLayer = document.getElementById("floating-layer") as HTMLElement;
const worldHpLayer = document.getElementById("world-hp-layer") as HTMLElement;

const menuUI = document.getElementById("menu-ui") as HTMLElement;
const garageUI = document.getElementById("garage-ui") as HTMLElement;
const hudUI = document.getElementById("hud-ui") as HTMLElement;
const gameoverUI = document.getElementById("gameover-ui") as HTMLElement;

const mpModal = document.getElementById("mp-modal") as HTMLElement;
const tutorialModal = document.getElementById("tutorial-modal") as HTMLElement;
const controlsModal = document.getElementById("controls-modal") as HTMLElement;
const byowModal = document.getElementById("byow-modal") as HTMLElement;
const byowCanvas = document.getElementById("byow-canvas") as HTMLCanvasElement;
const byowCtx = byowCanvas.getContext("2d")!;

const arenaPillEl = document.getElementById("arena-pill")!;
const scrapCountEl = document.getElementById("scrap-count")!;
const winsCountEl = document.getElementById("wins-count")!;
const camBtn = document.getElementById("cam-btn")!;
const langBtn = document.getElementById("lang-btn")!;
const muteBtn = document.getElementById("mute-btn")!;
const taglineText = document.getElementById("tagline-text")!;
const netStatusEl = document.getElementById("net-status")!;

const menuArenaGridEl = document.getElementById("menu-arena-grid")!;
const bodyOptionsEl = document.getElementById("body-options")!;
const frontOptionsEl = document.getElementById("front-options")!;
const upperOptionsEl = document.getElementById("upper-options")!;
const sideOptionsEl = document.getElementById("side-options")!;
const backOptionsEl = document.getElementById("back-options")!;
const liveryOptionsEl = document.getElementById("livery-options")!;

const buildArchetypeEl = document.getElementById("build-archetype")!;
const buildGarageEl = document.getElementById("build-garage")!;
const statHpEl = document.getElementById("stat-hp") as HTMLElement;
const statSpeedEl = document.getElementById("stat-speed") as HTMLElement;
const statPowerEl = document.getElementById("stat-power") as HTMLElement;
const statWeightEl = document.getElementById("stat-weight") as HTMLElement;
const statMwEl = document.getElementById("stat-mw") as HTMLElement;
const mwTierLblEl = document.getElementById("mw-tier-lbl")!;

const matchTimerEl = document.getElementById("match-timer")!;
const aliveCountEl = document.getElementById("alive-count")!;
const pingPillEl = document.getElementById("ping-pill")!;
const hitArcEl = document.getElementById("hit-arc") as HTMLElement;
const goMvpGridEl = document.getElementById("go-mvp-grid") as HTMLElement;
const rematchBtnEl = document.getElementById("rematch-btn") as HTMLButtonElement;
const killCamBtnEl = document.getElementById("killcam-btn") as HTMLButtonElement;
const copyReplayBtnEl = document.getElementById("copy-replay-btn") as HTMLButtonElement;
const rematchStatusEl = document.getElementById("rematch-status")!;
const botCardsEl = document.getElementById("bot-cards")!;
const playerHpBar = document.getElementById("player-hp-bar") as HTMLElement;
const playerHpNum = document.getElementById("player-hp-num")!;
const playerChargeBar = document.getElementById("player-charge-bar") as HTMLElement;
const playerChargeNum = document.getElementById("player-charge-num")!;

const cdAtkEl = document.getElementById("cd-atk")!;
const cdDashEl = document.getElementById("cd-dash")!;
const cdEmpEl = document.getElementById("cd-emp")!;
const cdPatchEl = document.getElementById("cd-patch")!;
const cdSideEl = document.getElementById("cd-side")!;
const abSideBtn = document.getElementById("ab-side")!;
const cdItemEl = document.getElementById("cd-item")!;
const abItemBtn = document.getElementById("ab-item")!;
const killFeedEl = document.getElementById("kill-feed")!;
const streakBannerEl = document.getElementById("streak-banner")!;
const cdUltEl = document.getElementById("cd-ult")!;
const abUltBtn = document.getElementById("ab-ult")!;

const goTitleEl = document.getElementById("go-title")!;
const goReasonEl = document.getElementById("go-reason")!;
const goScoreboardEl = document.getElementById("go-scoreboard")!;
const goRewardEl = document.getElementById("go-reward")!;
const arenaBtn = document.getElementById("arena-btn")!;
const lbListEl = document.getElementById("lb-list")!;
const keybindListEl = document.getElementById("keybind-list")!;
const shakeSlider = document.getElementById("shake-slider") as HTMLInputElement;
const shakeValEl = document.getElementById("shake-val")!;

// === STATE ===
const save = loadSave();
const sound = new SoundEngine();
sound.muted = save.muted;
sound.lang = save.lang;
const killCam = new KillCamRecorder();
let crowdRoarLevel = 0;

// === THREE.JS SETUP ===
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
const IS_MOBILE = window.matchMedia?.("(pointer: coarse)").matches || window.innerWidth <= 820 || navigator.maxTouchPoints > 1;
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, IS_MOBILE ? 1.0 : 1.5));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.AgXToneMapping;
renderer.toneMappingExposure = 1.15;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0b1220);
scene.fog = new THREE.Fog(0x0b1220, 68, 195);

// High-contrast studio PMREM so metallic armor, chrome & clearcoat curves gleam cleanly across all arenas!
const pmrem = new THREE.PMREMGenerator(renderer);
const STUDIO_ENV_TEX = pmrem.fromScene(new RoomEnvironment(), 0.03).texture;
scene.environment = STUDIO_ENV_TEX;

function refreshDynamicEnvMap(): void {
  // Keep crisp studio reflections on metallic bots instead of muddy foggy stadium haze washout.
  scene.environment = STUDIO_ENV_TEX;
}

const camera = new THREE.PerspectiveCamera(46, window.innerWidth / window.innerHeight, 0.1, 260);
camera.position.set(0, 14, 18);

// BloodStudio 3-point stadium rig: per-arena mood presets updated dynamically in switchArena()
const hemiLight = new THREE.HemisphereLight(0xffe9c7, 0x101c2e, 0.42);
scene.add(hemiLight);
const sun = new THREE.DirectionalLight(0xfff1d6, 2.4);
sun.position.set(14, 26, 12);
sun.castShadow = true;
sun.shadow.mapSize.set(IS_MOBILE ? 1024 : 2048, IS_MOBILE ? 1024 : 2048);
sun.shadow.camera.near = 2;
sun.shadow.camera.far = 72;
sun.shadow.camera.left = -18;
sun.shadow.camera.right = 18;
sun.shadow.camera.top = 18;
sun.shadow.camera.bottom = -18;
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.035;
scene.add(sun);
scene.add(sun.target);
const rim = new THREE.DirectionalLight(0x38e2ff, 1.45);
rim.position.set(-16, 11, -16);
scene.add(rim);

const ARENA_LIGHT_MOODS: Record<
  ArenaId,
  { key: number; keyInt: number; rim: number; rimInt: number; hemiSky: number; hemiGround: number; fog: number; fogNear: number; fogFar: number }
> = {
  mumbai_dockyard: { key: 0xffd699, keyInt: 2.0, rim: 0x1ad1ff, rimInt: 1.0, hemiSky: 0xffe9c7, hemiGround: 0x101c2e, fog: 0x0b1524, fogNear: 68, fogFar: 185 },
  thar_scraplands: { key: 0xffcf8a, keyInt: 2.35, rim: 0xf59e0b, rimInt: 0.72, hemiSky: 0xffdfad, hemiGround: 0x3b2214, fog: 0x3a2114, fogNear: 52, fogFar: 155 },
  jaipur_stepwell: { key: 0xffb870, keyInt: 2.15, rim: 0x60a5fa, rimInt: 0.88, hemiSky: 0xffe4c4, hemiGround: 0x2b1d24, fog: 0x241820, fogNear: 58, fogFar: 170 },
  hyderabad_neon: { key: 0xe0b0ff, keyInt: 1.55, rim: 0x00f0ff, rimInt: 1.48, hemiSky: 0xd8b4fe, hemiGround: 0x0c0a24, fog: 0x0d091f, fogNear: 58, fogFar: 175 },
  ladakh_glacier: { key: 0xe6f7ff, keyInt: 2.2, rim: 0x5eead4, rimInt: 1.12, hemiSky: 0xdcf4ff, hemiGround: 0x163147, fog: 0x122638, fogNear: 58, fogFar: 178 },
  sundarbans_mud: { key: 0xd9f0c7, keyInt: 1.78, rim: 0x34d399, rimInt: 0.78, hemiSky: 0xcff5d8, hemiGround: 0x12241b, fog: 0x0f1f19, fogNear: 46, fogFar: 138 },
  varanasi_ghat: { key: 0xffcb6b, keyInt: 2.08, rim: 0x818cf8, rimInt: 0.92, hemiSky: 0xffe1a8, hemiGround: 0x1d162c, fog: 0x1a1326, fogNear: 54, fogFar: 162 },
};

function applyArenaLightingMood(arenaId: ArenaId): void {
  const m = ARENA_LIGHT_MOODS[arenaId] ?? ARENA_LIGHT_MOODS.mumbai_dockyard;
  sun.color.setHex(m.key);
  sun.intensity = m.keyInt;
  rim.color.setHex(m.rim);
  rim.intensity = m.rimInt;
  hemiLight.color.setHex(m.hemiSky);
  hemiLight.groundColor.setHex(m.hemiGround);
  if (scene.fog instanceof THREE.Fog) {
    scene.fog.color.setHex(m.fog);
    // Keep foreground/midground crisp and haze-free for strong metallic/specular contrast!
    scene.fog.near = Math.max(72, m.fogNear + 24);
    scene.fog.far = Math.max(190, m.fogFar + 48);
  }
}

// Selective Half-Res Bloom + BloodStudio Grade Pass (subtle vignette + dither grain + capped impact flash)
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloomPass = new UnrealBloomPass(
  new THREE.Vector2(Math.floor(window.innerWidth / 2), Math.floor(window.innerHeight / 2)),
  0.18,
  0.32,
  1.12
);
composer.addPass(bloomPass);
composer.addPass(new OutputPass());
const gradePass = new ShaderPass({
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uFlash: { value: 0 },
    uVignette: { value: 0.24 },
    uGrain: { value: 0.012 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uFlash;
    uniform float uVignette;
    uniform float uGrain;
    varying vec2 vUv;
    float hash12(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }
    void main() {
      vec4 col = texture2D(tDiffuse, vUv);
      vec2 d = vUv - 0.5;
      float vig = 1.0 - smoothstep(0.32, 0.88, length(d)) * uVignette;
      float n = (hash12(vUv * 1024.0 + fract(uTime) * 113.0) - 0.5) * uGrain;
      vec3 rgb = col.rgb * vig + n;
      rgb += vec3(1.0, 0.94, 0.84) * (uFlash * 0.16);
      gl_FragColor = vec4(clamp(rgb, 0.0, 1.0), col.a);
    }
  `,
});
composer.addPass(gradePass);

let activeArenaSize: ArenaSize = (localStorage.getItem("bb_arena_size") as ArenaSize) || "standard";
if (activeArenaSize !== "compact" && activeArenaSize !== "standard" && activeArenaSize !== "colossal") {
  activeArenaSize = "standard";
}
let activeAiDifficulty: AiDifficulty = (localStorage.getItem("bb_ai_diff") as AiDifficulty) || "pro";
if (activeAiDifficulty !== "rookie" && activeAiDifficulty !== "pro" && activeAiDifficulty !== "apex") {
  activeAiDifficulty = "pro";
}
let activeGameMode: GameMode = (localStorage.getItem("bb_game_mode") as GameMode) || "knockout";
if (activeGameMode !== "knockout" && activeGameMode !== "koth" && activeGameMode !== "sumo") {
  activeGameMode = "knockout";
}
let suddenDeathAnnounced = false;
let arena = buildArena(save.arena, activeArenaSize);
applyArenaLightingMood(save.arena);
scene.add(arena.group);

const aimReticle = new THREE.Mesh(
  new THREE.RingGeometry(0.45, 0.58, 24),
  new THREE.MeshBasicMaterial({ color: 0xffb830, side: THREE.DoubleSide, transparent: true, opacity: 0.72 })
);
aimReticle.rotation.x = -Math.PI / 2;
aimReticle.position.y = 0.08;
aimReticle.visible = false;
scene.add(aimReticle);

const lockRing = new THREE.Mesh(
  new THREE.RingGeometry(1.38, 1.62, 6),
  new THREE.MeshBasicMaterial({ color: 0xff3b30, side: THREE.DoubleSide, transparent: true, opacity: 0.85 })
);
lockRing.rotation.x = -Math.PI / 2;
lockRing.position.y = 0.1;
lockRing.visible = false;
scene.add(lockRing);

const feedback = new FeedbackBus(scene, floatingLayer, sound);

// === RUNTIME ===
let phase: MatchPhase = "garage";
let sim: SimulationState | null = null;
let myBotId: string | null = null;
let predSim: SimulationState | null = null;
let predErrX = 0;
let predErrZ = 0;
const ZERO_BOT_INPUT: BotInput = {
  moveX: 0,
  moveZ: 0,
  aimAngle: 0,
  attack: false,
  dash: false,
  emp: false,
  patch: false,
  sideAction: false,
  useItem: false,
  overdrive: false,
};

function updatePingBadge(rttMs: number | null): void {
  if (rttMs === null || !network.connected) {
    pingPillEl.classList.add("hidden");
    return;
  }
  pingPillEl.classList.remove("hidden", "ping-warn", "ping-bad");
  pingPillEl.textContent = `${rttMs} ms`;
  if (rttMs >= 150) pingPillEl.classList.add("ping-bad");
  else if (rttMs >= 80) pingPillEl.classList.add("ping-warn");
}

function buildPredictionInputMap(state: SimulationState, localId: string, localInput: BotInput): Record<string, BotInput> {
  const map: Record<string, BotInput> = {};
  for (const b of state.bots) {
    map[b.id] = b.id === localId ? localInput : ZERO_BOT_INPUT;
  }
  return map;
}

function reconcilePrediction(authState: SimulationState): void {
  if (!myBotId || authState.phase !== "battle") {
    predSim = null;
    predErrX = 0;
    predErrZ = 0;
    return;
  }
  const authPlayer = authState.bots.find((b) => b.id === myBotId);
  if (!authPlayer || !authPlayer.alive) {
    predSim = null;
    predErrX = 0;
    predErrZ = 0;
    return;
  }
  const rig = botRigs.get(myBotId);
  const prevVisX = rig ? rig.root.position.x : authPlayer.x;
  const prevVisZ = rig ? rig.root.position.z : authPlayer.z;

  const next = cloneSimForPrediction(authState);
  const pending = network.getPendingInputs();
  const slice = pending.length > 12 ? pending.slice(-12) : pending;
  const dummyEvents: FeedbackEvent[] = [];
  for (const item of slice) {
    stepSimulation(next, DEFAULT_REMOTE_CONFIG.fixedDt, buildPredictionInputMap(next, myBotId, item.input), dummyEvents, DEFAULT_REMOTE_CONFIG);
  }
  const predPlayer = next.bots.find((b) => b.id === myBotId);
  if (predPlayer) {
    const errX = prevVisX - predPlayer.x;
    const errZ = prevVisZ - predPlayer.z;
    if (Math.hypot(errX, errZ) < 2.2) {
      predErrX = errX;
      predErrZ = errZ;
    } else {
      predErrX = 0;
      predErrZ = 0;
    }
  }
  predSim = next;
}
const botRigs = new Map<string, BotRig>();
const projMeshes = new Map<string, THREE.Mesh>();
const projGeo = new THREE.CapsuleGeometry(0.16, 0.65, 4, 8).rotateX(Math.PI / 2);

let previewRig: BotRig = buildBotRig(save.loadout);
previewRig.root.position.set(0, 0.22, 0);
scene.add(previewRig.root);

// Showroom Garage turntable pedestal with glowing amber ring
const turntable = new THREE.Group();
const pedBase = new THREE.Mesh(
  new THREE.CylinderGeometry(2.15, 2.38, 0.22, 36),
  new THREE.MeshStandardMaterial({ color: 0x1b2230, metalness: 0.72, roughness: 0.32 })
);
pedBase.position.y = 0.08;
pedBase.receiveShadow = true;
const pedRing = new THREE.Mesh(
  new THREE.TorusGeometry(2.12, 0.055, 8, 48).rotateX(Math.PI / 2),
  new THREE.MeshBasicMaterial({ color: 0xffb830 })
);
pedRing.position.y = 0.2;
turntable.add(pedBase, pedRing);
scene.add(turntable);

// Persistent DOM caches
interface WorldHpRefs {
  root: HTMLDivElement;
  fill: HTMLElement;
  badge: HTMLDivElement;
}
interface HudCardRefs {
  root: HTMLDivElement;
  status: HTMLSpanElement;
  fill: HTMLElement;
}
const worldHpRefs = new Map<string, WorldHpRefs>();
const hudCardRefs = new Map<string, HudCardRefs>();
const projTmpVec = new THREE.Vector3();

// === INPUT ===
const keys = new Set<string>();
const pointerNdc = new THREE.Vector2(0, 0);
const raycaster = new THREE.Raycaster();
const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const aimHit = new THREE.Vector3();

let mouseDown = false;
let mouseHoldTime = 0;
let queuedTapAttack = false;
let queuedHeavyCharge = 0;
let attackBufferTimer = 0;
let dashBufferTimer = 0;
let queuedDash = false;
let queuedEmp = false;
let queuedPatch = false;
let queuedSideAction = false;
let queuedUseItem = false;
let queuedUlt = false;
let streakTimer: number | null = null;

function pushKillFeed(killer: string, victim: string, reason: string, streak: number): void {
  arena.triggerCrowdHype(1.0);
  crowdRoarLevel = 1.0;
  const toast = document.createElement("div");
  toast.className = "kf-toast";
  toast.innerHTML = `<strong>${killer}</strong> KO'D ${victim} <span>[${reason.toUpperCase().replace("_", " ")}]</span>`;
  killFeedEl.prepend(toast);
  while (killFeedEl.children.length > 4) {
    killFeedEl.lastElementChild?.remove();
  }
  window.setTimeout(() => {
    toast.style.opacity = "0";
    toast.style.transform = "translateX(20px)";
    window.setTimeout(() => toast.remove(), 360);
  }, 4200);

  if (streak >= 2) {
    const label = streak === 2 ? "DOUBLE KO!" : streak === 3 ? "HAT-TRICK!" : "UNSTOPPABLE!";
    streakBannerEl.textContent = label;
    streakBannerEl.classList.remove("hidden");
    if (streakTimer !== null) window.clearTimeout(streakTimer);
    streakTimer = window.setTimeout(() => streakBannerEl.classList.add("hidden"), 2200);
  }
}
let lockedTargetId: string | null = null;
let cinematicIntroTimer = 0; // Rocket League-style stadium swoop on match start!
let steerYaw = 0;
let chaseYaw = 0;
let lastPointerX: number | null = null;
let currentFov = 46;
const tmpCamTarget = new THREE.Vector3();
const tmpLookAt = new THREE.Vector3();
let touchMoveX = 0;
let touchMoveZ = 0;
let touchAttack = false;
let rebindingAction: keyof Keybinds | null = null;

window.addEventListener("contextmenu", (e) => e.preventDefault());

function toggleTargetLock(): void {
  if (!sim || phase !== "battle") return;
  if (lockedTargetId) {
    lockedTargetId = null;
    return;
  }
  const p = sim.bots.find((b) => b.isPlayer);
  if (!p) return;
  let bestId: string | null = null;
  let bestD = Infinity;
  for (const b of sim.bots) {
    if (!b.alive || b.isPlayer) continue;
    const d = Math.hypot(b.x - p.x, b.z - p.z);
    if (d < bestD) {
      bestD = d;
      bestId = b.id;
    }
  }
  lockedTargetId = bestId;
}

window.addEventListener("keydown", (e) => {
  const k = e.key.toLowerCase();
  if (rebindingAction) {
    e.preventDefault();
    save.keybinds[rebindingAction] = k;
    rebindingAction = null;
    persistSave(save);
    renderKeybinds();
    syncAbilityLabels();
    return;
  }
  keys.add(k);
  sound.unlock();
  if (phase === "battle") {
    if (k === "c") {
      cycleCameraPov();
    } else if (k === save.keybinds.dash || (save.keybinds.dash === " " && e.code === "Space")) {
      e.preventDefault();
      queuedDash = true;
      dashBufferTimer = 0.16;
    } else if (k === save.keybinds.emp) {
      queuedEmp = true;
    } else if (k === save.keybinds.patch) {
      queuedPatch = true;
    } else if (k === "f") {
      queuedSideAction = true;
    } else if (k === "g") {
      queuedUseItem = true;
    } else if (k === save.keybinds.overdrive) {
      queuedUlt = true;
    } else if (k === save.keybinds.lock && k !== "f") {
      toggleTargetLock();
    } else if (k === "escape") {
      returnToMenu();
    }
  }
});

window.addEventListener("keyup", (e) => keys.delete(e.key.toLowerCase()));
window.addEventListener("pointermove", (e) => {
  pointerNdc.x = (e.clientX / window.innerWidth) * 2 - 1;
  pointerNdc.y = -(e.clientY / window.innerHeight) * 2 + 1;
  if (phase === "battle" && (save.cameraPov === "tpp" || save.cameraPov === "fpp")) {
    const rawDx =
      document.pointerLockElement === canvas
        ? e.movementX
        : lastPointerX !== null
        ? e.clientX - lastPointerX
        : 0;
    lastPointerX = e.clientX;
    // Clamp instead of dropping fast flicks so mouse-look NEVER freezes on quick turns!
    const clampedDx = Math.max(-120, Math.min(120, rawDx));
    steerYaw += clampedDx * 0.0055;
  } else {
    lastPointerX = e.clientX;
  }
});
canvas.addEventListener("pointerdown", (e) => {
  sound.unlock();
  if (e.button === 2) {
    toggleTargetLock();
    return;
  }
  if (e.button === 0 && phase === "battle") {
    // Enable seamless 360-degree mouse-look in TPP/FPP (ESC releases automatically!)
    if ((save.cameraPov === "tpp" || save.cameraPov === "fpp") && document.pointerLockElement !== canvas) {
      canvas.requestPointerLock?.();
    }
    mouseDown = true;
    mouseHoldTime = 0;
    // Zero-latency instant attack on click (feels 10x snappier!)
    queuedTapAttack = true;
    attackBufferTimer = 0.14;
  }
});
window.addEventListener("pointerup", () => {
  if (!mouseDown) return;
  if (mouseHoldTime >= 0.34) {
    queuedHeavyCharge = Math.min(1, mouseHoldTime / 0.72);
    attackBufferTimer = 0.16;
  }
  mouseDown = false;
  mouseHoldTime = 0;
});
window.addEventListener("resize", () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  composer.setSize(window.innerWidth, window.innerHeight);
  bloomPass.setSize(Math.floor(window.innerWidth / 2), Math.floor(window.innerHeight / 2));
});

// Ability & touch buttons
document.getElementById("ab-atk")!.addEventListener("click", () => {
  queuedTapAttack = true;
  attackBufferTimer = 0.14;
});
document.getElementById("ab-dash")!.addEventListener("click", () => (queuedDash = true));
document.getElementById("ab-emp")!.addEventListener("click", () => (queuedEmp = true));
document.getElementById("ab-patch")!.addEventListener("click", () => (queuedPatch = true));
abSideBtn.addEventListener("click", () => (queuedSideAction = true));
abItemBtn.addEventListener("click", () => (queuedUseItem = true));
abUltBtn.addEventListener("click", () => (queuedUlt = true));

const joyZone = document.getElementById("joystick-zone")!;
const joyKnob = document.getElementById("joystick-knob") as HTMLElement;
let joyActive = false;
joyZone.addEventListener("pointerdown", (e) => {
  if (touchLayout.isEditing()) return;
  joyActive = true;
  joyZone.setPointerCapture(e.pointerId);
  updateJoystick(e);
});
joyZone.addEventListener("pointermove", (e) => {
  if (joyActive && !touchLayout.isEditing()) updateJoystick(e);
});
const resetJoy = () => {
  joyActive = false;
  touchMoveX = 0;
  touchMoveZ = 0;
  joyKnob.style.left = "34px";
  joyKnob.style.top = "34px";
};
joyZone.addEventListener("pointerup", resetJoy);
joyZone.addEventListener("pointercancel", resetJoy);
function updateJoystick(e: PointerEvent): void {
  const rect = joyZone.getBoundingClientRect();
  let dx = e.clientX - (rect.left + rect.width / 2);
  let dy = e.clientY - (rect.top + rect.height / 2);
  const max = 38;
  const d = Math.hypot(dx, dy);
  if (d > max) {
    dx = (dx / d) * max;
    dy = (dy / d) * max;
  }
  joyKnob.style.left = `${34 + dx}px`;
  joyKnob.style.top = `${34 + dy}px`;
  touchMoveX = dx / max;
  touchMoveZ = dy / max;
}
const touchLayout = new TouchLayoutManager((action, pressed) => {
  if (pressed) sound.unlock();
  if (action === "attack") {
    touchAttack = pressed;
  } else if (pressed) {
    if (action === "dash") queuedDash = true;
    else if (action === "emp") queuedEmp = true;
    else if (action === "side") queuedSideAction = true;
    else if (action === "patch") queuedPatch = true;
    else if (action === "item") queuedUseItem = true;
    else if (action === "ult") queuedUlt = true;
  }
});
touchLayout.bindButtons();
document.getElementById("edit-touch-btn")?.addEventListener("click", () => {
  hideAllModals();
  touchLayout.openEditor();
});

// === HELPERS ===
function hideAllModals(): void {
  mpModal.classList.add("hidden");
  tutorialModal.classList.add("hidden");
  controlsModal.classList.add("hidden");
  byowModal.classList.add("hidden");
}

function cycleCameraPov(): void {
  save.cameraPov = save.cameraPov === "wide" ? "tpp" : save.cameraPov === "tpp" ? "fpp" : "wide";
  if (sim && (save.cameraPov === "tpp" || save.cameraPov === "fpp")) {
    const p = sim.bots.find((b) => b.isPlayer);
    if (p) {
      steerYaw = p.angle;
      chaseYaw = p.angle;
    }
  }
  camBtn.textContent = save.cameraPov.toUpperCase();
  persistSave(save);
}

function refreshHeader(): void {
  scrapCountEl.textContent = String(save.scrap);
  winsCountEl.textContent = String(save.wins);
  camBtn.textContent = save.cameraPov.toUpperCase();
  langBtn.textContent = save.lang.toUpperCase();
  muteBtn.textContent = save.muted ? "MUTE" : "SFX";
  taglineText.textContent = STRINGS[save.lang].tagline;
  const arenaMeta = ARENA_LIST.find((a) => a.id === save.arena) ?? ARENA_LIST[0];
  arenaPillEl.textContent = `${arenaMeta.name} • ${arenaMeta.terrain.toUpperCase()}`;
  arenaBtn.textContent = arenaMeta.short;
}

function syncAbilityLabels(): void {
  document.getElementById("lbl-dash")!.textContent = formatKeyLabel(save.keybinds.dash);
  document.getElementById("lbl-emp")!.textContent = formatKeyLabel(save.keybinds.emp);
  document.getElementById("lbl-patch")!.textContent = formatKeyLabel(save.keybinds.patch);
  document.getElementById("lbl-ult")!.textContent = formatKeyLabel(save.keybinds.overdrive);
}

function switchArena(nextArena: ArenaId, nextSize?: ArenaSize): void {
  save.arena = nextArena;
  if (nextSize) activeArenaSize = nextSize;
  scene.remove(arena.group);
  disposeObject3D(arena.group);
  arena = buildArena(nextArena, activeArenaSize);
  scene.add(arena.group);
  applyArenaLightingMood(nextArena);
  refreshDynamicEnvMap();
  refreshHeader();
  persistSave(save);
}

function applyStatBars(loadout: BotLoadout): void {
  const s = computeStats(loadout);
  buildArchetypeEl.textContent = s.archetype.toUpperCase();
  buildGarageEl.textContent = loadout.garage.toUpperCase();
  statHpEl.style.width = `${Math.min(100, (s.maxHp / 185) * 100)}%`;
  statSpeedEl.style.width = `${Math.min(100, (s.speed / 16) * 100)}%`;
  statPowerEl.style.width = `${Math.min(100, (s.damage / 1.8) * 100)}%`;
  statWeightEl.style.width = `${Math.min(100, (s.mass / 1.85) * 100)}%`;
  const cur = computeStats(save.loadout);
  const dHp = Math.round(s.maxHp - cur.maxHp);
  const dSpd = +(s.speed - cur.speed).toFixed(1);
  const dPow = +(s.damage - cur.damage).toFixed(2);
  const fmt = (n: number) => (n > 0 ? `+${n}` : `${n}`);
  statHpEl.title = `${Math.round(s.maxHp)} HP${dHp !== 0 ? ` (${fmt(dHp)})` : ""}`;
  statSpeedEl.title = `${s.speed.toFixed(1)} SPD${dSpd !== 0 ? ` (${fmt(dSpd)})` : ""}`;
  statPowerEl.title = `${s.damage.toFixed(2)} PWR${dPow !== 0 ? ` (${fmt(dPow)})` : ""}`;
  const mw = computePowerBudget(loadout);
  statMwEl.style.width = `${Math.min(100, mw.ratio * 100)}%`;
  statMwEl.className = mw.tier.toLowerCase();
  mwTierLblEl.className = `mw-tier ${mw.tier.toLowerCase()}`;
  mwTierLblEl.textContent = mw.tier === "OVERLOAD" ? "HEAVY" : mw.tier;
  statMwEl.title = `${mw.used} / ${mw.capacity} MW (${mw.tier}${mw.speedMult !== 1 ? ` ${mw.speedMult > 1 ? "+8%" : "-10%"} SPD` : ""})`;
}

function attachStatHoverPreview(btn: HTMLButtonElement, patch: Partial<BotLoadout>): void {
  btn.addEventListener("pointerenter", () => applyStatBars({ ...save.loadout, ...patch }));
  btn.addEventListener("pointerleave", () => applyStatBars(save.loadout));
}

function rebuildPreview(): void {
  scene.remove(previewRig.root);
  disposeObject3D(previewRig.root);
  previewRig = buildBotRig(save.loadout);
  previewRig.root.position.set(0, 0.22, 0);
  previewRig.root.visible = phase === "garage";
  turntable.visible = phase === "garage";
  scene.add(previewRig.root);

  applyStatBars(save.loadout);
  persistSave(save);
}

let lastPlayerHp = -1;
let dmgFlashTimer = 0;
let hitArcTimer = 0;
let hitArcDeg = 0;
const tmpCamFwd = new THREE.Vector3();
let hullSmokeAccum = 0;
let activeModeLabel: string | undefined;

const ARENA_SHAPE_SVG: Record<ArenaId, string> = {
  mumbai_dockyard: `<svg class="arena-ico" viewBox="0 0 24 24"><rect x="2" y="6" width="20" height="12" rx="3"/></svg>`,
  thar_scraplands: `<svg class="arena-ico" viewBox="0 0 24 24"><polygon points="12,2 21,7 21,17 12,22 3,17 3,7"/></svg>`,
  jaipur_stepwell: `<svg class="arena-ico" viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="1.5"/></svg>`,
  hyderabad_neon: `<svg class="arena-ico" viewBox="0 0 24 24"><polygon points="8,2 16,2 22,8 22,16 16,22 8,22 2,16 2,8"/></svg>`,
  ladakh_glacier: `<svg class="arena-ico" viewBox="0 0 24 24"><rect x="2" y="6" width="20" height="12" rx="6"/></svg>`,
  sundarbans_mud: `<svg class="arena-ico" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9.5"/></svg>`,
  varanasi_ghat: `<svg class="arena-ico" viewBox="0 0 24 24"><polygon points="12,2 22,12 12,22 2,12"/></svg>`,
};

function renderArenaPicker(): void {
  menuArenaGridEl.innerHTML = "";
  for (const a of ARENA_LIST) {
    const btn = document.createElement("button");
    btn.className = `arena-chip${save.arena === a.id ? " active" : ""}`;
    btn.innerHTML = `${ARENA_SHAPE_SVG[a.id]}<div><strong>${a.short}</strong><span>${a.terrain}</span></div>`;
    btn.onclick = () => {
      sound.unlock();
      switchArena(a.id);
      renderArenaPicker();
      sound.play("pad_pickup");
    };
    menuArenaGridEl.appendChild(btn);
  }
}

function renderGarageOptions(): void {

  bodyOptionsEl.innerHTML = "";
  // Only show clean Bloodshot modular chassis in the Garage (hide old legacy un-revamped hulls!)
  const CLEAN_BLOODSHOT_BODIES = new Set<string>(["lohar", "baagh", "gajraj", "mayura", "toofan", "indra", "hawa", "kankal", "garam", "pankh"]);
  const BODY_PREVIEW_IMG: Record<string, string> = {
    lohar: "./assets/previews/heroes/lohar.webp",
    baagh: "./assets/previews/robowars/baagh.webp",
    gajraj: "./assets/previews/heroes/gajraj.webp",
    mayura: "./assets/previews/heroes/mayura.webp",
    toofan: "./assets/previews/heroes/toofan.webp",
    indra: "./assets/previews/heroes/indra.webp",
    hawa: "./assets/previews/heroes/hawa.webp",
  };
  for (const part of BODY_LIST) {
    if (!CLEAN_BLOODSHOT_BODIES.has(part.id)) continue;
    const owned = save.unlockedBodies.includes(part.id);
    const cost = part.cost ?? 0;
    const btn = document.createElement("button");
    btn.className = `opt-btn opt-body-card${save.loadout.body === part.id ? " active" : ""}`;
    const thumb = BODY_PREVIEW_IMG[part.id];
    btn.innerHTML = `${thumb ? `<img class="opt-thumb" src="${thumb}" alt="${part.name}" loading="lazy" />` : ""}<div><strong>${part.name.split(" ")[0]}</strong><span>${owned ? part.tagline : `${cost} SCRAP`}</span></div>`;
    attachStatHoverPreview(btn, { body: part.id });
    btn.onclick = () => {
      sound.unlock();
      if (!owned) {
        if (save.scrap < cost) {
          sound.play("defeat");
          return;
        }
        save.scrap -= cost;
        save.unlockedBodies.push(part.id);
        refreshHeader();
      }
      save.loadout.presetId = undefined;
      save.loadout.body = part.id;
      renderGarageOptions();
      rebuildPreview();
      sound.play(owned ? "pad_pickup" : "launch_perfect");
    };
    bodyOptionsEl.appendChild(btn);
  }

  frontOptionsEl.innerHTML = "";
  const CLEAN_BLOODSHOT_FRONTS = new Set<string>([
    "phatak_wedge", "chakki_drum", "kawach_shield", "tala_flipper",
    "daant_crusher", "tesla_ram", "spike_forks", "twin_blasters", "flame_plow", "chumbak_maw", "bouncer_bumper",
    "hawa_cannon", "kanta_net",
  ]);
  for (const part of FRONT_LIST) {
    if (!CLEAN_BLOODSHOT_FRONTS.has(part.id)) continue;
    const btn = document.createElement("button");
    btn.className = `opt-btn${save.loadout.front === part.id ? " active" : ""}`;
    const rTag = WEAPON_SPECS[part.id]?.range ?? "MELEE";
    btn.innerHTML = `<strong>${part.name} <em class="rng-tag rng-${rTag.toLowerCase()}">${rTag}</em></strong><span>${part.tagline}</span>`;
    attachStatHoverPreview(btn, { front: part.id });
    btn.onclick = () => {
      sound.unlock();
      save.loadout.presetId = undefined;
      save.loadout.front = part.id;
      renderGarageOptions();
      rebuildPreview();
      sound.play("pad_pickup");
    };
    frontOptionsEl.appendChild(btn);
  }

  upperOptionsEl.innerHTML = "";
  const CLEAN_BLOODSHOT_UPPERS = new Set<string>([
    "aari_saw", "hathoda_hammer", "chakri_bar", "charkha_flail", "vajra_mortar", "railgun_lance", "byow_custom",
    "bhanwar_vortex", "aghor_beam",
  ]);
  for (const part of UPPER_LIST) {
    if (!CLEAN_BLOODSHOT_UPPERS.has(part.id)) continue;
    const btn = document.createElement("button");
    btn.className = `opt-btn${save.loadout.upper === part.id ? " active" : ""}`;
    const rTag = WEAPON_SPECS[part.id]?.range ?? "MELEE";
    btn.innerHTML = `<strong>${part.name} <em class="rng-tag rng-${rTag.toLowerCase()}">${rTag}</em></strong><span>${part.tagline}</span>`;
    attachStatHoverPreview(btn, { upper: part.id });
    btn.onclick = () => {
      sound.unlock();
      save.loadout.presetId = undefined;
      save.loadout.upper = part.id;
      renderGarageOptions();
      rebuildPreview();
      sound.play("pad_pickup");
    };
    upperOptionsEl.appendChild(btn);
  }

  sideOptionsEl.innerHTML = "";
  const CLEAN_BLOODSHOT_SIDES = new Set<string>([
    "none", "side_skirts", "spike_rails", "blade_wings", "taser_coils", "grappler_hook", "flame_jets",
    "smoke_canisters", "oil_slick", "emp_baffle",
  ]);
  for (const part of SIDE_PARTS) {
    if (!CLEAN_BLOODSHOT_SIDES.has(part.id)) continue;
    const btn = document.createElement("button");
    btn.className = `opt-btn${(save.loadout.side ?? "none") === part.id ? " active" : ""}`;
    btn.innerHTML = `<strong>${part.name}</strong><span>${part.tagline}</span>`;
    attachStatHoverPreview(btn, { side: part.id });
    btn.onclick = () => {
      sound.unlock();
      save.loadout.side = part.id;
      renderGarageOptions();
      rebuildPreview();
      sound.play("pad_pickup");
    };
    sideOptionsEl.appendChild(btn);
  }

  backOptionsEl.innerHTML = "";
  for (const part of BACK_PARTS) {
    const btn = document.createElement("button");
    btn.className = `opt-btn${(save.loadout.back ?? "none") === part.id ? " active" : ""}`;
    btn.innerHTML = `<strong>${part.name}</strong><span>${part.tagline}</span>`;
    attachStatHoverPreview(btn, { back: part.id });
    btn.onclick = () => {
      sound.unlock();
      save.loadout.back = part.id;
      renderGarageOptions();
      rebuildPreview();
      sound.play("pad_pickup");
    };
    backOptionsEl.appendChild(btn);
  }

  liveryOptionsEl.innerHTML = "";
  for (const liv of LIVERY_LIST) {
    const owned = save.unlockedLiveries.includes(liv.id) || liv.cost === 0;
    const btn = document.createElement("button");
    btn.className = `swatch${save.loadout.garage === liv.id ? " active" : ""}`;
    btn.style.background = `linear-gradient(135deg, ${liv.primary} 60%, ${liv.trim} 100%)`;
    btn.style.opacity = owned ? "1" : "0.62";
    btn.textContent = owned ? liv.name : `${liv.cost}S`;
    btn.onclick = () => {
      sound.unlock();
      if (!owned) {
        if (save.scrap < liv.cost) {
          sound.play("defeat");
          return;
        }
        save.scrap -= liv.cost;
        save.unlockedLiveries.push(liv.id);
        refreshHeader();
      }
      save.loadout.presetId = undefined;
      save.loadout.garage = liv.id;
      renderGarageOptions();
      rebuildPreview();
      sound.play(owned ? "pad_pickup" : "launch_perfect");
    };
    liveryOptionsEl.appendChild(btn);
  }

  const printOptionsEl = document.getElementById("print-options");
  if (printOptionsEl) {
    printOptionsEl.innerHTML = "";
    for (const pr of SKIN_PRINTS) {
      const btn = document.createElement("button");
      btn.className = `paint-chip${(save.loadout.skinPrint ?? "none") === pr.id ? " active" : ""}`;
      btn.textContent = pr.name;
      btn.onclick = () => {
        sound.unlock();
        save.loadout.skinPrint = pr.id;
        renderGarageOptions();
        rebuildPreview();
        sound.play("pad_pickup");
      };
      printOptionsEl.appendChild(btn);
    }
  }

  const finishOptionsEl = document.getElementById("finish-options");
  if (finishOptionsEl) {
    finishOptionsEl.innerHTML = "";
    for (const fin of SKIN_FINISHES) {
      const btn = document.createElement("button");
      btn.className = `paint-chip${(save.loadout.skinFinish ?? "metallic") === fin.id ? " active" : ""}`;
      btn.textContent = fin.name;
      btn.onclick = () => {
        sound.unlock();
        save.loadout.skinFinish = fin.id;
        renderGarageOptions();
        rebuildPreview();
        sound.play("pad_pickup");
      };
      finishOptionsEl.appendChild(btn);
    }
  }
}

function renderKeybinds(): void {
  const rows: Array<{ action: keyof Keybinds; label: string }> = [
    { action: "dash", label: "Dash / Deflect" },
    { action: "emp", label: "EMP Pulse" },
    { action: "patch", label: "Duct-Tape Patch (Heal)" },
    { action: "overdrive", label: "Yantra Overdrive" },
    { action: "lock", label: "Target Lock Toggle" },
  ];
  keybindListEl.innerHTML = "";
  for (const r of rows) {
    const row = document.createElement("div");
    row.className = "keybind-row";
    const lbl = document.createElement("span");
    lbl.textContent = r.label;
    const btn = document.createElement("button");
    btn.className = `keybind-btn${rebindingAction === r.action ? " listening" : ""}`;
    btn.textContent = rebindingAction === r.action ? "PRESS..." : formatKeyLabel(save.keybinds[r.action]);
    btn.onclick = () => {
      rebindingAction = r.action;
      renderKeybinds();
    };
    row.append(lbl, btn);
    keybindListEl.appendChild(row);
  }
}

function clearMatchEntities(): void {
  sound.stopBgm();
  for (const rig of botRigs.values()) scene.remove(rig.root);
  botRigs.clear();
  for (const m of projMeshes.values()) {
    scene.remove(m);
    (m.material as THREE.Material).dispose();
  }
  projMeshes.clear();
  worldHpRefs.clear();
  hudCardRefs.clear();
  worldHpLayer.innerHTML = "";
  botCardsEl.innerHTML = "";
  killFeedEl.innerHTML = "";
  streakBannerEl.classList.add("hidden");
  feedback.clear();
}

function initPersistentHud(state: SimulationState): void {
  worldHpRefs.clear();
  hudCardRefs.clear();
  worldHpLayer.innerHTML = "";
  botCardsEl.innerHTML = "";
  for (const b of state.bots) {
    const whp = document.createElement("div");
    whp.className = b.isPlayer ? "whp player" : "whp";
    const badge = document.createElement("div");
    badge.className = "whp-power hidden";
    const nm = document.createElement("div");
    nm.className = "whp-name";
    nm.textContent = b.name;
    const track = document.createElement("div");
    track.className = "whp-track";
    const fill = document.createElement("i");
    fill.style.width = "100%";
    track.appendChild(fill);
    whp.append(badge, nm, track);
    worldHpLayer.appendChild(whp);
    worldHpRefs.set(b.id, { root: whp, fill, badge });

    const card = document.createElement("div");
    card.className = "bot-card";
    const top = document.createElement("div");
    top.className = "bot-card-top";
    const cName = document.createElement("span");
    cName.textContent = b.name;
    const cStatus = document.createElement("span");
    cStatus.textContent = "100%";
    top.append(cName, cStatus);
    const bar = document.createElement("div");
    bar.className = "bot-card-bar";
    const cFill = document.createElement("i");
    cFill.style.width = "100%";
    bar.appendChild(cFill);
    card.append(top, bar);
    botCardsEl.appendChild(card);
    hudCardRefs.set(b.id, { root: card, status: cStatus, fill: cFill });
  }
}

function startMatch(overrideLoadout?: BotLoadout, modeLabel?: string, isTraining = false): void {
  // Always leave any finished/active online room before starting a local match
  // so animate() never stays frozen waiting for server snapshots (fixes stuck box bots on REMATCH!)
  if (network.connected) {
    network.disconnect();
  }
  myBotId = null;
  killCam.reset();
  crowdRoarLevel = 0.25;
  sound.unlock();
  hideAllModals();
  clearMatchEntities();
  previewRig.root.visible = false;
  turntable.visible = false;
  activeModeLabel = modeLabel;
  sim = isTraining
    ? createTrainingState(overrideLoadout ?? save.loadout, save.arena, activeArenaSize)
    : createMatchState(overrideLoadout ?? save.loadout, save.playerName, save.arena, activeArenaSize, (Date.now() & 0x7fffffff), activeAiDifficulty, activeGameMode);
  suddenDeathAnnounced = false;
  matchTimerEl.classList.remove("sudden-death");
  phase = "battle";
  lockedTargetId = null;
  const startPlayer = sim.bots.find((b) => b.isPlayer);
  if (startPlayer) {
    steerYaw = startPlayer.angle;
    chaseYaw = startPlayer.angle;
  }
  cinematicIntroTimer = isTraining ? 0.55 : 1.05; // sweeping stadium-to-bot intro!

  for (const bot of sim.bots) {
    const rig = buildBotRig(bot.loadout);
    scene.add(rig.root);
    botRigs.set(bot.id, rig);
  }
  initPersistentHud(sim);

  menuUI.classList.add("hidden");
  garageUI.classList.add("hidden");
  gameoverUI.classList.add("hidden");
  hudUI.classList.remove("hidden");
  crazyGames.gameplayStart();
  sound.play("deploy");
  sound.startBgm();
}

function returnToMenu(): void {
  if (document.pointerLockElement === canvas) document.exitPointerLock?.();
  if (network.connected) network.disconnect();
  myBotId = null;
  predSim = null;
  predErrX = 0;
  predErrZ = 0;
  updatePingBadge(null);
  rematchStatusEl.classList.add("hidden");
  rematchBtnEl.disabled = false;
  rematchBtnEl.textContent = "REMATCH";
  hideAllModals();
  clearMatchEntities();
  sim = null;
  phase = "garage";
  previewRig.root.visible = true;
  turntable.visible = true;
  aimReticle.visible = false;
  lockRing.visible = false;
  arena.sync([], { active: false, x: 0, z: 0, radius: 2, timer: 0, maxTimer: 2, cooldown: 99 }, 0);
  hudUI.classList.add("hidden");
  garageUI.classList.add("hidden");
  gameoverUI.classList.add("hidden");
  menuUI.classList.remove("hidden");
  rebuildPreview();
}

function openGarage(): void {
  hideAllModals();
  menuUI.classList.add("hidden");
  garageUI.classList.remove("hidden");
  renderGarageOptions();
  rebuildPreview();
}

function showGameOver(state: SimulationState): void {
  if (document.pointerLockElement === canvas) document.exitPointerLock?.();
  phase = "gameover";
  sound.stopBgm();
  crazyGames.gameplayStop();
  worldHpLayer.innerHTML = "";
  aimReticle.visible = false;
  lockRing.visible = false;
  hudUI.classList.add("hidden");
  gameoverUI.classList.remove("hidden");
  rematchBtnEl.disabled = false;
  rematchBtnEl.textContent = "REMATCH";
  rematchStatusEl.classList.add("hidden");
  killCamBtnEl.disabled = !killCam.canPlay();
  copyReplayBtnEl.textContent = "COPY CODE";

  const player = state.bots.find((b) => b.isPlayer)!;
  const won = state.winnerId === player.id;
  arena.triggerCrowdHype(won ? 1.0 : 0.7);
  if (won) crazyGames.happyTime();
  const s = STRINGS[save.lang];
  goTitleEl.textContent = won ? s.victory : s.defeat;
  goReasonEl.textContent = won
    ? `Champion • ${player.eliminations} KO • ${Math.round(player.damageDealt)} DMG`
    : `Rank #${player.rank} • Eliminated via ${(player.koReason ?? "drain").toUpperCase()}`;

  const reward = won ? 55 + player.eliminations * 15 : 18 + player.eliminations * 10;
  save.scrap += reward;
  if (won) save.wins += 1;
  persistSave(save);
  refreshHeader();
  goRewardEl.textContent = `+${reward} SCRAP`;

  // Auto-submit Daily Challenge score when server is online
  if (activeModeLabel === "DAILY") {
    void network.submitDailyScore({
      playerId: "local-pilot",
      name: "PILOT",
      score: Math.round(player.damageDealt + player.eliminations * 120 + (won ? 200 : 0)),
      eliminations: player.eliminations,
      timeSeconds: Math.max(1, Math.round(state.time)),
    });
  }

  const sorted = [...state.bots].sort((a, b) => a.rank - b.rank);
  const mvpBot = [...state.bots].sort(
    (a, b) => (b.damageDealt + b.eliminations * 120) - (a.damageDealt + a.eliminations * 120)
  )[0];
  const mSec = Math.max(1, Math.round(state.time));
  const mStr = `${String(Math.floor(mSec / 60)).padStart(2, "0")}:${String(mSec % 60).padStart(2, "0")}`;
  goMvpGridEl.innerHTML = `
    <div class="mvp-tile crown"><span>MATCH MVP</span><strong>${mvpBot?.name ?? player.name}</strong></div>
    <div class="mvp-tile"><span>YOUR DAMAGE</span><strong>${Math.round(player.damageDealt)}</strong></div>
    <div class="mvp-tile"><span>ELIMINATIONS</span><strong>${player.eliminations} KO</strong></div>
    <div class="mvp-tile"><span>MATCH TIME</span><strong>${mStr}</strong></div>
  `;
  goScoreboardEl.innerHTML = sorted
    .map(
      (b) =>
        `<div class="score-row${b.isPlayer ? " you" : ""}">
          <span>#${b.rank} ${b.name}</span>
          <span>${b.eliminations} KO • ${Math.round(b.damageDealt)} DMG</span>
        </div>`
    )
    .join("");
}

function readPlayerInput(playerX: number, playerZ: number, fallbackAngle: number, _dt = 0.016): BotInput {
  let mx = touchMoveX;
  let mz = touchMoveZ;
  let rawFwd = 0;
  let rawRight = 0;
  if (keys.has("w") || keys.has("arrowup")) rawFwd += 1;
  if (keys.has("s") || keys.has("arrowdown")) rawFwd -= 1;
  if (keys.has("a") || keys.has("arrowleft")) rawRight -= 1;
  if (keys.has("d") || keys.has("arrowright")) rawRight += 1;

  let aimAngle = fallbackAngle;
  const locked = lockedTargetId && sim ? sim.bots.find((b) => b.id === lockedTargetId && b.alive) : null;

  if (save.cameraPov === "tpp" || save.cameraPov === "fpp") {
    // True mouse-look FPS/TPS steering (zero feedback loop!)
    // Also allow gentle continuous turn when cursor rests near window edges without pointer lock!
    if (document.pointerLockElement !== canvas && Math.abs(pointerNdc.x) > 0.78) {
      steerYaw += Math.sign(pointerNdc.x) * (Math.abs(pointerNdc.x) - 0.78) * 0.22;
    }
    if (locked) {
      steerYaw = Math.atan2(locked.z - playerZ, locked.x - playerX);
    }
    const fx = Math.cos(steerYaw);
    const fz = Math.sin(steerYaw);
    // Right vector in Three.js XZ plane (forward x up = (-fz, fx))
    const rx = -fz;
    const rz = fx;
    mx += fx * rawFwd + rx * rawRight;
    mz += fz * rawFwd + rz * rawRight;
    aimAngle = steerYaw;
  } else {
    mx += rawRight;
    mz -= rawFwd;
    if (locked) {
      aimAngle = Math.atan2(locked.z - playerZ, locked.x - playerX);
    } else if (Math.hypot(touchMoveX, touchMoveZ) > 0.25 && sim) {
      let best = null as (typeof sim.bots)[number] | null;
      let bestD = 9.5;
      for (const b of sim.bots) {
        if (!b.alive || b.isPlayer) continue;
        const d = Math.hypot(b.x - playerX, b.z - playerZ);
        if (d < bestD) {
          bestD = d;
          best = b;
        }
      }
      aimAngle = best ? Math.atan2(best.z - playerZ, best.x - playerX) : Math.atan2(touchMoveZ, touchMoveX);
    } else {
      raycaster.setFromCamera(pointerNdc, camera);
      if (raycaster.ray.intersectPlane(groundPlane, aimHit)) {
        aimAngle = Math.atan2(aimHit.z - playerZ, aimHit.x - playerX);
      }
    }
  }

  const len = Math.hypot(mx, mz);
  if (len > 1) {
    mx /= len;
    mz /= len;
  }

  const input: BotInput = {
    moveX: mx,
    moveZ: mz,
    aimAngle,
    attack: queuedTapAttack || touchAttack || mouseDown || attackBufferTimer > 0,
    heavyCharge: queuedHeavyCharge,
    dash: queuedDash || dashBufferTimer > 0,
    emp: queuedEmp,
    patch: queuedPatch,
    sideAction: queuedSideAction,
    useItem: queuedUseItem,
    overdrive: queuedUlt,
  };
  queuedTapAttack = false;
  queuedDash = false;
  queuedEmp = false;
  queuedPatch = false;
  queuedSideAction = false;
  queuedUseItem = false;
  queuedUlt = false;
  queuedHeavyCharge = 0;
  return input;
}

function updateHud(state: SimulationState): void {
  if (state.mode === "training") {
    matchTimerEl.textContent = "TRAINING";
    matchTimerEl.classList.remove("sudden-death");
    aliveCountEl.textContent = "PRACTICE";
  } else if (state.mode === "koth" && state.koth) {
    const sec = Math.ceil(state.timeRemaining);
    matchTimerEl.textContent = `KOTH ${String(Math.floor(sec / 60)).padStart(2, "0")}:${String(sec % 60).padStart(2, "0")}`;
    matchTimerEl.classList.remove("sudden-death");
    const me = state.bots.find((b) => b.isPlayer);
    const myScore = Math.floor(me ? (state.koth.scores[me.id] ?? 0) : 0);
    aliveCountEl.textContent = `ZONE ${myScore}/100`;
  } else if (state.mode === "sumo") {
    const sec = Math.ceil(state.timeRemaining);
    matchTimerEl.textContent = `SUMO ${String(Math.floor(sec / 60)).padStart(2, "0")}:${String(sec % 60).padStart(2, "0")}`;
    matchTimerEl.classList.remove("sudden-death");
    aliveCountEl.textContent = `${state.bots.filter((b) => b.alive).length} IN RING`;
  } else {
    const sec = Math.ceil(state.timeRemaining);
    matchTimerEl.textContent = `${String(Math.floor(sec / 60)).padStart(2, "0")}:${String(sec % 60).padStart(2, "0")}`;
    const isSd = state.timeRemaining < SUDDEN_DEATH_SEC;
    matchTimerEl.classList.toggle("sudden-death", isSd);
    if (isSd && !suddenDeathAnnounced) {
      suddenDeathAnnounced = true;
      streakBannerEl.textContent = "SUDDEN DEATH • EMP RING CLOSING";
      streakBannerEl.classList.remove("hidden");
      sound.play("overdrive");
      setTimeout(() => streakBannerEl.classList.add("hidden"), 2600);
    }
    aliveCountEl.textContent = `${state.bots.filter((b) => b.alive).length} ALIVE`;
  }

  for (const b of state.bots) {
    const ref = hudCardRefs.get(b.id);
    if (!ref) continue;
    const pct = Math.max(0, Math.round((b.hp / b.maxHp) * 100));
    ref.root.className = b.alive ? "bot-card" : "bot-card dead";
    ref.status.textContent = b.alive ? `${pct}%` : (b.koReason ?? "KO").toUpperCase();
    ref.fill.style.width = `${pct}%`;
  }

  const p = state.bots.find((b) => b.isPlayer)!;
  playerHpBar.style.width = `${Math.max(0, (p.hp / p.maxHp) * 100)}%`;
  playerHpNum.textContent = String(Math.ceil(p.hp));
  playerChargeBar.style.width = `${p.charge}%`;
  playerChargeNum.textContent = `${Math.floor(p.charge)}%`;

  cdAtkEl.textContent = p.attackCd > 0 ? `${p.attackCd.toFixed(1)}s` : "RDY";
  cdDashEl.textContent = p.dashCd > 0 ? `${p.dashCd.toFixed(1)}s` : "RDY";
  cdEmpEl.textContent = p.empCd > 0 ? `${p.empCd.toFixed(1)}s` : "RDY";
  cdPatchEl.textContent = p.patchCd > 0 ? `${p.patchCd.toFixed(1)}s` : "RDY";
  cdSideEl.textContent = p.sideCd > 0 ? `${p.sideCd.toFixed(1)}s` : "RDY";
  cdItemEl.textContent = p.heldItem ? p.heldItem.toUpperCase() : "EMPTY";
  abItemBtn.classList.toggle("ready", Boolean(p.heldItem));
  cdUltEl.textContent = p.charge >= 100 ? "READY!" : `${Math.floor(p.charge)}%`;
  abUltBtn.classList.toggle("ready", p.charge >= 100);
}

function updateWorldHpBars(state: SimulationState): void {
  const w = window.innerWidth;
  const h = window.innerHeight;
  for (const b of state.bots) {
    const ref = worldHpRefs.get(b.id);
    if (!ref) continue;
    if (!b.alive) {
      ref.root.style.display = "none";
      continue;
    }
    projTmpVec.set(b.x, b.y + 2.15, b.z).project(camera);
    if (projTmpVec.z > 1) {
      ref.root.style.display = "none";
      continue;
    }
    ref.root.style.display = "block";
    ref.root.style.left = `${(projTmpVec.x * 0.5 + 0.5) * w}px`;
    ref.root.style.top = `${(-projTmpVec.y * 0.5 + 0.5) * h}px`;
    const pct = Math.max(0, Math.round((b.hp / b.maxHp) * 100));
    ref.root.className = b.isPlayer ? "whp player" : pct <= 30 ? "whp low" : "whp";
    ref.fill.style.width = `${pct}%`;

    // Show active or held power badge directly above each bot!
    let powerLabel = "";
    let powerClass = "";
    if (b.invincibleTimer > 0) {
      powerLabel = "SHIELD ON";
      powerClass = "shield";
    } else if (b.spikeRingTimer > 0) {
      powerLabel = "SPIKE ON";
      powerClass = "spike";
    } else if (b.overdriveTimer > 0) {
      powerLabel = "OVERDRIVE";
      powerClass = "ult";
    } else if (b.heldItem) {
      powerLabel = b.heldItem.toUpperCase();
      powerClass = "item";
    }
    if (powerLabel) {
      ref.badge.textContent = powerLabel;
      ref.badge.className = `whp-power ${powerClass}`;
    } else {
      ref.badge.className = "whp-power hidden";
    }
  }
}

// === BYOW CANVAS FORGE ===
let byowColor = save.loadout.customWeapon?.color ?? "#ffb830";
let byowPoints: Vec2[] = save.loadout.customWeapon?.points ?? getPresetWeapon("trishul").points;
let byowSpec: CustomWeaponSpec = save.loadout.customWeapon ?? getPresetWeapon("trishul");
let byowDrawing = false;

function drawByowCanvas(): void {
  const cw = byowCanvas.width;
  const ch = byowCanvas.height;
  byowCtx.clearRect(0, 0, cw, ch);
  byowCtx.strokeStyle = "rgba(255,255,255,0.08)";
  byowCtx.lineWidth = 1;
  for (let x = 0; x < cw; x += 20) {
    byowCtx.beginPath(); byowCtx.moveTo(x, 0); byowCtx.lineTo(x, ch); byowCtx.stroke();
  }
  for (let y = 0; y < ch; y += 20) {
    byowCtx.beginPath(); byowCtx.moveTo(0, y); byowCtx.lineTo(cw, y); byowCtx.stroke();
  }
  byowCtx.fillStyle = "rgba(255,184,48,0.28)";
  byowCtx.beginPath();
  byowCtx.arc(cw / 2, ch / 2, 10, 0, Math.PI * 2);
  byowCtx.fill();

  if (byowPoints.length >= 2) {
    byowCtx.strokeStyle = byowColor;
    byowCtx.fillStyle = `${byowColor}44`;
    byowCtx.lineWidth = 6;
    byowCtx.lineCap = "round";
    byowCtx.lineJoin = "round";
    byowCtx.beginPath();
    byowPoints.forEach((p, i) => {
      const px = cw / 2 + p.x * (cw * 0.44);
      const py = ch / 2 + p.y * (ch * 0.44);
      if (i === 0) byowCtx.moveTo(px, py);
      else byowCtx.lineTo(px, py);
    });
    byowCtx.closePath();
    byowCtx.fill();
    byowCtx.stroke();
  }

  document.getElementById("byow-arch")!.textContent = byowSpec.archetypeLabel;
  document.getElementById("byow-reach")!.textContent = `REACH ${byowSpec.reach}`;
  document.getElementById("byow-dmg")!.textContent = `DMG ${byowSpec.damageMult}x`;
  document.getElementById("byow-cd")!.textContent = `CD ${byowSpec.cooldown}s`;
  const inkPct = Math.min(100, byowSpec.inkUsedPct);
  document.getElementById("byow-ink-text")!.textContent = `${inkPct}%`;
  (document.getElementById("byow-ink-bar") as HTMLElement).style.width = `${inkPct}%`;
}

function getByowNorm(e: PointerEvent): Vec2 {
  const rect = byowCanvas.getBoundingClientRect();
  return {
    x: Math.max(-1, Math.min(1, ((e.clientX - rect.left) / rect.width - 0.5) / 0.44)),
    y: Math.max(-1, Math.min(1, ((e.clientY - rect.top) / rect.height - 0.5) / 0.44)),
  };
}

byowCanvas.addEventListener("pointerdown", (e) => {
  byowDrawing = true;
  byowPoints = [getByowNorm(e)];
  byowCanvas.setPointerCapture(e.pointerId);
  drawByowCanvas();
});
byowCanvas.addEventListener("pointermove", (e) => {
  if (!byowDrawing) return;
  const p = getByowNorm(e);
  const last = byowPoints[byowPoints.length - 1];
  if (!last || Math.hypot(p.x - last.x, p.y - last.y) > 0.04) {
    byowPoints.push(p);
    drawByowCanvas();
  }
});
byowCanvas.addEventListener("pointerup", () => {
  if (!byowDrawing) return;
  byowDrawing = false;
  byowSpec = computeCustomWeaponStats(byowPoints, "CUSTOM BLADE", byowColor);
  drawByowCanvas();
});

// === WIRE TABS, MENU, MODALS ===
document.querySelectorAll<HTMLButtonElement>(".tab-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    const target = btn.dataset.tab!;
    document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    document.querySelectorAll<HTMLElement>(".tab-pane").forEach((p) => {
      p.classList.toggle("hidden", p.dataset.pane !== target);
    });
  });
});

function showNetStatus(msg: string): void {
  netStatusEl.textContent = msg;
  netStatusEl.classList.remove("hidden");
}

function enterOnlineMatch(payload: {
  inviteCode: string;
  state: SimulationState;
  assignments: Array<{ sessionId: string; botId: string }>;
}): void {
  sound.unlock();
  hideAllModals();
  clearMatchEntities();
  previewRig.root.visible = false;
  turntable.visible = false;
  activeModeLabel = payload.inviteCode;
  sim = payload.state;
  suddenDeathAnnounced = false;
  matchTimerEl.classList.remove("sudden-death");
  predSim = null;
  predErrX = 0;
  predErrZ = 0;
  rematchBtnEl.disabled = false;
  rematchBtnEl.textContent = "REMATCH";
  rematchStatusEl.classList.add("hidden");
  killCamBtnEl.disabled = !killCam.canPlay();
  copyReplayBtnEl.textContent = "COPY CODE";
  updatePingBadge(network.rttMs);
  if (sim.arenaId && (sim.arenaId !== save.arena || (sim.arenaSize && sim.arenaSize !== activeArenaSize))) {
    switchArena(sim.arenaId, sim.arenaSize);
  }
  const mine = payload.assignments.find((a) => a.sessionId === network.sessionId);
  myBotId = mine?.botId ?? "player";
  // Mark ONLY our local bot as isPlayer for HUD highlighting & camera follow
  for (const b of sim.bots) {
    b.isPlayer = b.id === myBotId;
  }
  phase = "battle";
  lockedTargetId = null;
  const startPlayer = sim.bots.find((b) => b.id === myBotId);
  if (startPlayer) {
    steerYaw = startPlayer.angle;
    chaseYaw = startPlayer.angle;
  }
  cinematicIntroTimer = 0.85;
  for (const bot of sim.bots) {
    const rig = buildBotRig(bot.loadout);
    scene.add(rig.root);
    botRigs.set(bot.id, rig);
  }
  initPersistentHud(sim);
  menuUI.classList.add("hidden");
  garageUI.classList.add("hidden");
  gameoverUI.classList.add("hidden");
  hudUI.classList.remove("hidden");
  crazyGames.gameplayStart();
  sound.play("deploy");
  sound.startBgm();
}

const lobbyModalEl = document.getElementById("lobby-modal") as HTMLElement;
const lobbyModeLabelEl = document.getElementById("lobby-mode-label")!;
const lobbyCodeEl = document.getElementById("lobby-code")!;
const lobbyArenaNameEl = document.getElementById("lobby-arena-name")!;
const lobbyCountEl = document.getElementById("lobby-count")!;
const lobbyRosterEl = document.getElementById("lobby-roster")!;
const lobbyHintEl = document.getElementById("lobby-hint")!;
const lobbyStartBtn = document.getElementById("lobby-start-btn") as HTMLButtonElement;
const lobbyReadyBtn = document.getElementById("lobby-ready-btn") as HTMLButtonElement;
const lobbyLeaveBtn = document.getElementById("lobby-leave-btn") as HTMLButtonElement;
const lobbyCopyBtn = document.getElementById("lobby-copy-btn") as HTMLButtonElement;
const mpServerMsgEl = document.getElementById("mp-server-msg")!;

let activeLobbyCode = "";

lobbyCopyBtn.addEventListener("click", () => {
  if (!activeLobbyCode) return;
  navigator.clipboard?.writeText(activeLobbyCode).catch(() => {});
  lobbyCopyBtn.textContent = "COPIED!";
  setTimeout(() => { lobbyCopyBtn.textContent = "COPY CODE"; }, 1200);
});
lobbyReadyBtn.addEventListener("click", () => network.toggleReady());
lobbyStartBtn.addEventListener("click", () => network.startNow());
lobbyLeaveBtn.addEventListener("click", () => {
  network.disconnect();
  lobbyModalEl.classList.add("hidden");
  menuUI.classList.remove("hidden");
  netStatusEl.classList.add("hidden");
});

async function tryOnlineJoin(mode: "quick" | "private", code?: string): Promise<void> {
  mpServerMsgEl.classList.add("hidden");
  mpServerMsgEl.textContent = "";
  showNetStatus(mode === "private" ? `CONNECTING TO ROOM ${code}...` : "SEARCHING GLOBAL MATCHMAKING...");
  const ok = await network.connectArena(mode, save.playerName, save.loadout, code, {
    onLobby: (info) => {
      mpModal.classList.add("hidden");
      menuUI.classList.add("hidden");
      lobbyModalEl.classList.remove("hidden");
      activeLobbyCode = info.inviteCode;
      lobbyCodeEl.textContent = info.inviteCode;
      lobbyModeLabelEl.textContent =
        mode === "private" ? "PRIVATE ROOM • HUMANS ONLY" : "GLOBAL MATCHMAKING • HUMANS ONLY";
      const arenaMeta = ARENA_LIST.find((a) => a.id === (info.arenaId ?? save.arena));
      const sizeLbl = (info.arenaSize ?? activeArenaSize).toUpperCase();
      lobbyArenaNameEl.textContent = `${sizeLbl === "STANDARD" ? "LARGE" : sizeLbl} • ${arenaMeta?.name ?? "MUMBAI DOCKYARD"}`;
      lobbyCountEl.textContent = `${info.playerCount} / ${info.maxPlayers} PLAYERS`;

      const list = info.players ?? [];
      lobbyRosterEl.innerHTML = "";
      for (let i = 0; i < info.maxPlayers; i++) {
        const slot = list[i];
        const row = document.createElement("div");
        if (slot) {
          row.className = `lobby-slot filled${slot.sessionId === network.sessionId ? " is-me" : ""}`;
          row.innerHTML = `
            <div class="lobby-slot-name"><strong>${slot.name}</strong><span>${slot.body.toUpperCase()}</span></div>
            <div class="lobby-slot-badges">
              ${slot.isHost ? `<em class="lb-badge host">HOST</em>` : ""}
              <em class="lb-badge ${slot.ready ? "ready" : "wait"}">${slot.ready ? "READY" : "WAITING"}</em>
            </div>`;
        } else {
          row.className = "lobby-slot empty";
          row.innerHTML = `<span>SLOT ${i + 1} — WAITING FOR REAL PLAYER...</span>`;
        }
        lobbyRosterEl.appendChild(row);
      }

      const amHost = list.length > 0 && list[0].sessionId === network.sessionId;
      lobbyStartBtn.disabled = !(amHost && info.playerCount >= 2);
      lobbyStartBtn.style.display = amHost ? "" : "none";
      lobbyHintEl.textContent =
        info.playerCount < 2
          ? "Share the room code — match starts with 2+ real players (no AI bots!)."
          : amHost
          ? "Ready! Press START MATCH to begin."
          : "Waiting for host to start the match...";
    },
    onMatchStart: (payload) => {
      lobbyModalEl.classList.add("hidden");
      netStatusEl.classList.add("hidden");
      enterOnlineMatch(payload);
    },
    onSnapshot: (payload) => {
      if (!sim) return;
      if (payload.delta) {
        applyQuantizedSnapshot(sim, payload.delta);
      } else if (payload.state) {
        sim = payload.state;
      }
      // Preserve local player identity across server snapshots!
      if (myBotId) {
        for (const b of sim.bots) b.isPlayer = b.id === myBotId;
      }
      reconcilePrediction(sim);
      for (const ev of payload.events) {
        if (ev.type === "killFeed") {
          pushKillFeed(ev.killer, ev.victim, ev.reason, ev.streak);
        }
      }
      feedback.emit(payload.events);
    },
    onPing: (rttMs) => updatePingBadge(rttMs),
    onRematchState: (info) => {
      if (info.total >= 2) {
        rematchStatusEl.textContent = `REMATCH VOTES: ${info.votes} / ${info.total}`;
        rematchStatusEl.classList.remove("hidden");
      } else {
        rematchStatusEl.textContent = "Waiting for opponent to remain in room...";
        rematchStatusEl.classList.remove("hidden");
      }
      const iVoted = Boolean(network.sessionId && info.voters.includes(network.sessionId));
      rematchBtnEl.disabled = iVoted;
      rematchBtnEl.textContent = iVoted ? `WAITING (${info.votes}/${info.total})` : "REMATCH";
    },
    onPeerStatus: (info) => {
      if (info.status === "reconnecting") {
        showNetStatus(`${info.name} reconnecting (${info.graceSec ?? 15}s grace)...`);
      } else if (info.status === "reconnected") {
        showNetStatus(`${info.name} reconnected!`);
        setTimeout(() => netStatusEl.classList.add("hidden"), 2000);
      } else {
        showNetStatus(`${info.name} left the match`);
        setTimeout(() => netStatusEl.classList.add("hidden"), 2600);
      }
    },
    onReconnecting: (attempt) => {
      showNetStatus(`Connection lost — reconnecting (${attempt}/3)...`);
    },
    onDisconnect: () => {
      myBotId = null;
      predSim = null;
      updatePingBadge(null);
      lobbyModalEl.classList.add("hidden");
      showNetStatus("DISCONNECTED FROM MULTIPLAYER SERVER");
    },
  }, save.arena, activeArenaSize);
  if (!ok) {
    // NEVER silently match with AI bots when the user requested real Multiplayer!
    netStatusEl.classList.add("hidden");
    mpServerMsgEl.textContent =
      "Live multiplayer server is offline. GitHub Pages only hosts static files — deploy packages/server (e.g. Render) and set VITE_SERVER_URL to enable real player matchmaking.";
    mpServerMsgEl.classList.remove("hidden");
  }
}

netStatusEl.style.cursor = "pointer";
netStatusEl.addEventListener("click", () => {
  if (network.connected) network.startNow();
});

async function refreshLeaderboard(): Promise<void> {
  lbListEl.innerHTML = `<div class="score-row"><span>Loading daily rankings...</span></div>`;
  const data = await network.fetchDailyLeaderboard();
  if (!data.leaderboard.length) {
    lbListEl.innerHTML = `<div class="score-row muted-row"><span>No daily scores yet — set the first record!</span></div>`;
    return;
  }
  lbListEl.innerHTML = data.leaderboard
    .slice(0, 8)
    .map((e, i) => `<div class="score-row"><span>#${i + 1} ${e.name}</span><span>${e.score} PTS</span></div>`)
    .join("");
}

const daily = getDailyChallenge();
document.getElementById("daily-title")!.textContent = `${daily.title}`;

document.getElementById("play-btn")!.addEventListener("click", () => startMatch());
document.getElementById("training-btn")!.addEventListener("click", () => startMatch(save.loadout, undefined, true));
document.getElementById("open-garage-btn")!.addEventListener("click", openGarage);
document.getElementById("garage-back-btn")!.addEventListener("click", returnToMenu);
document.getElementById("garage-play-btn")!.addEventListener("click", () => startMatch());
document.getElementById("garage-testfire-btn")?.addEventListener("click", () => {
  sound.unlock();
  const ang = -previewRig.root.rotation.y;
  const fx = Math.cos(ang);
  const fz = Math.sin(ang);
  const px = previewRig.root.position.x;
  const py = previewRig.root.position.y;
  const pz = previewRig.root.position.z;
  const f = save.loadout.front;
  const u = save.loadout.upper;
  if (u === "railgun_lance") {
    feedback.weaponFx.spawnBeam(px + fx * 0.9, py + 0.72, pz + fz * 0.9, px + fx * 9.5, py + 0.68, pz + fz * 9.5, 0x38d9f5, 0.12, 0.28);
    feedback.weaponFx.spawnMuzzleFlash(px + fx * 0.95, py + 0.72, pz + fz * 0.95, 0x38d9f5, 1.8, 0.14);
    sound.play("rocket");
  } else if (f === "flame_plow" || save.loadout.side === "flame_jets") {
    feedback.weaponFx.spawnFlameCone(px + fx * 1.1, py + 0.42, pz + fz * 1.1, ang, 0xff7a18, 3.2, 0.36);
    sound.play("rocket");
  } else if (u === "vajra_mortar") {
    feedback.weaponFx.spawnMuzzleFlash(px + fx * 0.8, py + 1.0, pz + fz * 0.8, 0xffd166, 2.1, 0.18);
    feedback.spawnSmoke(px + fx * 0.9, py + 1.1, pz + fz * 0.9, "#64748b", 2, 0.38, 1.4);
    sound.play("crane_slam");
  } else if (u === "aari_saw" || u === "chakri_bar" || u === "charkha_flail") {
    feedback.weaponFx.spawnSwingArc(px, py + 0.7, pz, ang, 0xffb830, 1.45, 0.24);
    feedback.emit([{ type: "sparks", x: px + fx * 1.2, y: py + 0.7, z: pz + fz * 1.2, color: "#ffb830", count: 14, speed: 6 }]);
    sound.play("saw");
  } else {
    feedback.emit([{ type: "ringWave", x: px, z: pz, color: WEAPON_SPECS[f]?.fxColor ?? "#ffb830", maxRadius: 3.4 }]);
    feedback.emit([{ type: "sparks", x: px + fx * 1.1, y: py + 0.65, z: pz + fz * 1.1, color: "#ffd166", count: 12, speed: 5.5 }]);
    sound.play("hit_heavy");
  }
  previewRig.root.position.y = 0.36;
  setTimeout(() => { if (phase === "garage") previewRig.root.position.y = 0.22; }, 120);
});
document.getElementById("garage-train-btn")!.addEventListener("click", () => startMatch(save.loadout, undefined, true));
document.getElementById("hud-menu-btn")!.addEventListener("click", returnToMenu);
document.getElementById("rematch-btn")!.addEventListener("click", () => {
  if (network.connected) network.sendRematch();
  else startMatch();
});
document.getElementById("garage-btn")!.addEventListener("click", returnToMenu);
killCamBtnEl.addEventListener("click", () => {
  if (!sim || !killCam.canPlay()) return;
  const focus = sim.bots.find((b) => !b.alive) ?? sim.bots[0];
  gameoverUI.classList.add("hidden");
  hudUI.classList.add("hidden");
  killCam.startPlayback(focus.x, focus.z);
  sound.play("overdrive");
});
copyReplayBtnEl.addEventListener("click", () => {
  if (!sim) return;
  const code = encodeReplayCode(sim, killCam.getLastFrame());
  navigator.clipboard?.writeText(code).catch(() => {});
  copyReplayBtnEl.textContent = "COPIED!";
  setTimeout(() => {
    copyReplayBtnEl.textContent = "COPY CODE";
  }, 1800);
  sound.play("pad_pickup");
});

const playerNameInput = document.getElementById("player-name-input") as HTMLInputElement;
playerNameInput.value = save.playerName;
playerNameInput.addEventListener("input", () => {
  const cleaned = playerNameInput.value.replace(/[^\w\s-]/g, "").slice(0, 12).toUpperCase();
  save.playerName = cleaned || makeDefaultCallsign();
  persistSave(save);
});

document.getElementById("open-mp-btn")!.addEventListener("click", () => {
  playerNameInput.value = save.playerName;
  mpModal.classList.remove("hidden");
  void refreshLeaderboard();
});
document.getElementById("mp-close-btn")!.addEventListener("click", () => mpModal.classList.add("hidden"));
document.getElementById("online-btn")!.addEventListener("click", () => void tryOnlineJoin("quick"));
arenaBtn.addEventListener("click", () => {
  const idx = ARENA_LIST.findIndex((a) => a.id === save.arena);
  const next = ARENA_LIST[(idx + 1) % ARENA_LIST.length];
  switchArena(next.id);
});
document.getElementById("daily-btn")!.addEventListener("click", () => {
  save.loadout = { ...daily.loadout };
  renderGarageOptions();
  rebuildPreview();
  startMatch(daily.loadout, "DAILY");
});
document.getElementById("join-room-btn")!.addEventListener("click", () => {
  const code = (document.getElementById("room-code-input") as HTMLInputElement).value.trim().toUpperCase();
  void tryOnlineJoin("private", code || "JUG7");
});

document.getElementById("open-tutorial-btn")!.addEventListener("click", () => tutorialModal.classList.remove("hidden"));
document.getElementById("tutorial-close-btn")!.addEventListener("click", () => tutorialModal.classList.add("hidden"));
document.getElementById("tut-train-btn")!.addEventListener("click", () => startMatch(save.loadout, undefined, true));

document.getElementById("open-controls-btn")!.addEventListener("click", () => {
  renderKeybinds();
  controlsModal.classList.remove("hidden");
});
document.getElementById("controls-close-btn")!.addEventListener("click", () => {
  rebindingAction = null;
  controlsModal.classList.add("hidden");
});
document.getElementById("controls-reset-btn")!.addEventListener("click", () => {
  save.keybinds = { ...DEFAULT_KEYBINDS };
  save.shakeScale = 1.0;
  shakeSlider.value = "100";
  shakeValEl.textContent = "100%";
  persistSave(save);
  renderKeybinds();
  syncAbilityLabels();
});

shakeSlider.value = String(Math.round(save.shakeScale * 100));
shakeValEl.textContent = `${shakeSlider.value}%`;
shakeSlider.addEventListener("input", () => {
  save.shakeScale = Number(shakeSlider.value) / 100;
  shakeValEl.textContent = `${shakeSlider.value}%`;
  persistSave(save);
});

document.getElementById("open-byow-btn")!.addEventListener("click", () => {
  byowModal.classList.remove("hidden");
  drawByowCanvas();
});
document.getElementById("byow-close-btn")!.addEventListener("click", () => byowModal.classList.add("hidden"));
document.getElementById("byow-clear-btn")!.addEventListener("click", () => {
  byowPoints = [];
  drawByowCanvas();
});
for (const key of ["trishul", "chakram", "katar"] as const) {
  document.getElementById(`byow-preset-${key}`)!.addEventListener("click", () => {
    const preset = getPresetWeapon(key);
    byowPoints = preset.points;
    byowColor = preset.color;
    byowSpec = preset;
    drawByowCanvas();
  });
}
document.querySelectorAll<HTMLButtonElement>(".byow-col").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".byow-col").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    byowColor = btn.dataset.col || "#ffb830";
    byowSpec = computeCustomWeaponStats(byowPoints, byowSpec.name, byowColor);
    drawByowCanvas();
  });
});
document.getElementById("byow-equip-btn")!.addEventListener("click", () => {
  byowSpec = byowPoints.length >= 3 ? computeCustomWeaponStats(byowPoints, "CUSTOM BLADE", byowColor) : getPresetWeapon("trishul");
  save.loadout.presetId = undefined;
  save.loadout.customWeapon = byowSpec;
  save.loadout.upper = "byow_custom";
  byowModal.classList.add("hidden");
  renderGarageOptions();
  rebuildPreview();
  sound.play("launch_perfect");
});

camBtn.addEventListener("click", cycleCameraPov);
langBtn.addEventListener("click", () => {
  save.lang = save.lang === "en" ? "hi" : "en";
  sound.lang = save.lang;
  refreshHeader();
  persistSave(save);
});
muteBtn.addEventListener("click", () => {
  save.muted = !save.muted;
  sound.muted = save.muted;
  refreshHeader();
  persistSave(save);
});

// === INIT ===
refreshHeader();
syncAbilityLabels();
// Garage Quick Archetype Loadouts (1-click pro-tuned builds!)
const QUICK_ARCHETYPES: Record<string, Partial<BotLoadout>> = {
  brawler: { body: "lohar", front: "chakki_drum", upper: "hathoda_hammer", side: "side_skirts", back: "reactive_shield" },
  sniper: { body: "mayura", front: "twin_blasters", upper: "railgun_lance", side: "taser_coils", back: "reactive_shield" },
  flipper: { body: "gajraj", front: "tala_flipper", upper: "vajra_mortar", side: "spike_rails", back: "nitro_thrusters" },
  flanker: { body: "toofan", front: "spike_forks", upper: "aari_saw", side: "blade_wings", back: "nitro_thrusters" },
};
document.querySelectorAll<HTMLButtonElement>(".arch-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    const key = btn.dataset.arch ?? "";
    const preset = QUICK_ARCHETYPES[key];
    if (!preset) return;
    sound.unlock();
    save.loadout.presetId = undefined;
    Object.assign(save.loadout, preset);
    document.querySelectorAll(".arch-btn").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    renderGarageOptions();
    rebuildPreview();
    sound.play("launch_perfect");
  });
});

// Stadium Size Selector (COMPACT / LARGE / COLOSSAL)
document.querySelectorAll<HTMLButtonElement>(".size-btn").forEach((btn) => {
  const s = (btn.dataset.size ?? "standard") as ArenaSize;
  btn.classList.toggle("active", s === activeArenaSize);
  btn.addEventListener("click", () => {
    sound.unlock();
    activeArenaSize = s;
    localStorage.setItem("bb_arena_size", s);
    document.querySelectorAll(".size-btn").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    switchArena(save.arena);
    sound.play("pad_pickup");
  });
});

// AI Difficulty Selector (ROOKIE / PRO / APEX)
document.querySelectorAll<HTMLButtonElement>(".diff-btn").forEach((btn) => {
  const d = (btn.dataset.diff ?? "pro") as AiDifficulty;
  btn.classList.toggle("active", d === activeAiDifficulty);
  btn.addEventListener("click", () => {
    sound.unlock();
    activeAiDifficulty = d;
    localStorage.setItem("bb_ai_diff", d);
    document.querySelectorAll(".diff-btn").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    sound.play("pad_pickup");
  });
});

// Game Mode Selector (KNOCKOUT / KING OF PIT / SUMO)
const syncPlayModeLabel = () => {
  const playBtn = document.getElementById("play-btn");
  if (playBtn) {
    playBtn.textContent =
      activeGameMode === "koth" ? "PLAY KING OF PIT" : activeGameMode === "sumo" ? "PLAY SUMO RING-OUT" : "PLAY KNOCKOUT";
  }
};
syncPlayModeLabel();
document.querySelectorAll<HTMLButtonElement>(".mode-btn").forEach((btn) => {
  const m = (btn.dataset.mode ?? "knockout") as GameMode;
  btn.classList.toggle("active", m === activeGameMode);
  btn.addEventListener("click", () => {
    sound.unlock();
    activeGameMode = m;
    localStorage.setItem("bb_game_mode", m);
    document.querySelectorAll(".mode-btn").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    syncPlayModeLabel();
    sound.play("pad_pickup");
  });
});

// 3 Persistent Loadout Preset Slots (localStorage: bb_loadout_slots_v1)
const PRESET_SLOTS_KEY = "bb_loadout_slots_v1";
const loadPresetSlots = (): Array<BotLoadout | null> => {
  try {
    const raw = localStorage.getItem(PRESET_SLOTS_KEY);
    const parsed = raw ? (JSON.parse(raw) as Array<BotLoadout | null>) : null;
    if (Array.isArray(parsed) && parsed.length === 3) return parsed;
  } catch { /* ignore */ }
  return [null, null, null];
};
const presetSlots = loadPresetSlots();
const syncPresetSlotButtons = () => {
  document.querySelectorAll<HTMLButtonElement>(".slot-btn").forEach((btn) => {
    const i = Number(btn.dataset.slot);
    const slot = presetSlots[i];
    btn.classList.toggle("saved", Boolean(slot));
    btn.textContent = slot ? `S${i + 1}: ${slot.body.toUpperCase().slice(0, 3)}` : `S${i + 1}`;
  });
};
document.querySelectorAll<HTMLButtonElement>(".slot-btn").forEach((btn) => {
  btn.addEventListener("click", (ev) => {
    sound.unlock();
    const i = Number(btn.dataset.slot);
    if (ev.shiftKey || !presetSlots[i]) {
      presetSlots[i] = JSON.parse(JSON.stringify(save.loadout)) as BotLoadout;
      localStorage.setItem(PRESET_SLOTS_KEY, JSON.stringify(presetSlots));
      syncPresetSlotButtons();
      sound.play("launch_perfect");
      return;
    }
    save.loadout = JSON.parse(JSON.stringify(presetSlots[i]!)) as BotLoadout;
    renderGarageOptions();
    rebuildPreview();
    sound.play("pad_pickup");
  });
});
syncPresetSlotButtons();

renderArenaPicker();
renderGarageOptions();
rebuildPreview();
void crazyGames.init();

// === MAIN LOOP ===
let lastTime = performance.now();
let accumulator = 0;
let elapsed = 0;
let lastNetSend = 0;

const attackFxCooldown = new Map<string, number>();

function animate(now: number): void {
  requestAnimationFrame(animate);
  const rawDt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;
  elapsed += rawDt;

  if (phase === "garage") {
    previewRig.root.rotation.y = elapsed * 0.65;
    if (previewRig.spinnerMesh) previewRig.spinnerMesh.rotation.y = elapsed * 6;
    tmpCamTarget.set(Math.sin(elapsed * 0.25) * 0.75, 2.85, 5.4);
    const camT = 1 - Math.exp(-5.5 * rawDt);
    camera.position.lerp(tmpCamTarget, camT);
    camera.lookAt(0, 0.7, 0);
    composer.render();
    return;
  }

  if (sim) {
    if (mouseDown) mouseHoldTime = Math.min(0.85, mouseHoldTime + rawDt);
    attackBufferTimer = Math.max(0, attackBufferTimer - rawDt);
    dashBufferTimer = Math.max(0, dashBufferTimer - rawDt);

    if (killCam.active) {
      const stillPlaying = killCam.stepPlayback(sim, rawDt);
      if (!stillPlaying) {
        gameoverUI.classList.remove("hidden");
      }
    } else if (feedback.freezeTimer <= 0) {
      // Spiral-of-death guard + slow-mo final KO scale
      accumulator = Math.min(0.1, accumulator + rawDt * feedback.slowMoScale);
      const step = DEFAULT_REMOTE_CONFIG.fixedDt;
      const player =
        (network.connected && myBotId && predSim?.bots.find((b) => b.id === myBotId)) ||
        sim.bots.find((b) => b.isPlayer)!;
      if (network.connected) {
        // Throttle outgoing inputs to ~30 Hz + advance local prediction for 0ms crispness!
        const pIn = readPlayerInput(player.x, player.z, player.angle, rawDt);
        if (now - lastNetSend >= 33) {
          lastNetSend = now;
          network.sendInput(pIn);
          if (myBotId && sim.phase === "battle" && player.alive) {
            if (!predSim) predSim = cloneSimForPrediction(sim);
            const dummyEvents: FeedbackEvent[] = [];
            stepSimulation(predSim, step, buildPredictionInputMap(predSim, myBotId, pIn), dummyEvents, DEFAULT_REMOTE_CONFIG);
          }
        }
        killCam.record(sim);
        accumulator = 0;
        if (sim.phase === "gameover" && phase !== "gameover") {
          showGameOver(sim);
        }
      } else {
        while (accumulator >= step) {
          const pIn = readPlayerInput(player.x, player.z, player.angle, step);
          const events: FeedbackEvent[] = [];
          stepSimulation(sim, step, pIn, events);
          for (const ev of events) {
            if (ev.type === "killFeed") {
              pushKillFeed(ev.killer, ev.victim, ev.reason, ev.streak);
            }
          }
          feedback.emit(events);
          killCam.record(sim);
          accumulator -= step;
          if (sim.phase === "gameover" && phase !== "gameover") {
            showGameOver(sim);
            break;
          }
        }
      }
    }

    const errDecay = Math.exp(-16 * rawDt);
    predErrX *= errDecay;
    predErrZ *= errDecay;

    for (const bot of sim.bots) {
      const rig = botRigs.get(bot.id);
      if (rig) {
        if (network.connected && bot.alive) {
          const predBot = bot.id === myBotId ? predSim?.bots.find((b) => b.id === myBotId) : undefined;
          if (predBot) {
            syncBotRig(
              rig,
              {
                ...bot,
                x: predBot.x + predErrX,
                y: predBot.y,
                z: predBot.z + predErrZ,
                vx: predBot.vx,
                vz: predBot.vz,
                angle: predBot.angle,
                spinVel: predBot.spinVel,
              },
              elapsed
            );
          } else {
            // Smooth client-side position interpolation kills 20-30Hz snapshot stutter!
            const prevX = rig.root.position.x;
            const prevY = rig.root.position.y;
            const prevZ = rig.root.position.z;
            const smoothT = 1 - Math.exp(-18 * rawDt);
            const nextX = prevX + (bot.x - prevX) * smoothT;
            const nextY = prevY + (bot.y - prevY) * smoothT;
            const nextZ = prevZ + (bot.z - prevZ) * smoothT;
            syncBotRig(rig, { ...bot, x: nextX, y: nextY, z: nextZ }, elapsed);
          }
        } else {
          syncBotRig(rig, bot, elapsed);
        }
        // Clear FPP visor view: hide local bot body mesh only in FPP so you never clip inside it!
        if (bot.isPlayer && phase === "battle" && save.cameraPov === "fpp") {
          rig.root.visible = false;
        }
      }
      // Hurt-bot smoke/sparks (<50% HP) + tire drift dust!
      if (bot.alive && phase === "battle") {
        if (bot.hp < bot.maxHp * 0.5 && Math.random() < 0.16) {
          feedback.spawnSmoke(bot.x, bot.y + 0.85, bot.z, bot.hp < bot.maxHp * 0.25 ? "#2f3542" : "#64748b", 1, 0.42, 1.65);
          if (bot.hp < bot.maxHp * 0.3 && Math.random() < 0.35) {
            feedback.emit([{ type: "sparks", x: bot.x, y: bot.y + 0.75, z: bot.z, color: "#ff7a18", count: 2, speed: 4.5 }]);
          }
        }
        const spd = Math.hypot(bot.vx, bot.vz);
        // Clean directional exhaust/dust puffs (no random-angle flying spark boxes when driving!)
        if (bot.loadout.back === "nitro_thrusters" && spd > 3.0 && Math.random() < (bot.overdriveTimer > 0 ? 0.55 : 0.22)) {
          const rx = bot.x - Math.cos(bot.angle) * 1.25;
          const rz = bot.z - Math.sin(bot.angle) * 1.25;
          feedback.spawnSmoke(
            rx,
            bot.y + 0.38,
            rz,
            bot.overdriveTimer > 0 ? "#c77dff" : "#38d9f5",
            1,
            0.22,
            0.78
          );
        }
        if (bot.loadout.side === "flame_jets" && Math.random() < 0.2) {
          const sideSign = Math.random() < 0.5 ? 1 : -1;
          const sx = bot.x - Math.sin(bot.angle) * 0.88 * sideSign;
          const sz = bot.z + Math.cos(bot.angle) * 0.88 * sideSign;
          feedback.weaponFx.spawnFlameCone(sx, bot.y + 0.30, sz, bot.angle + sideSign * (Math.PI / 2), 0xff7a18, 1.9, 0.2);
        }
        if (bot.loadout.back === "cryo_vent" && Math.random() < 0.28) {
          const rx = bot.x - Math.cos(bot.angle) * 1.25;
          const rz = bot.z - Math.sin(bot.angle) * 1.25;
          feedback.weaponFx.spawnFlameCone(rx, bot.y + 0.36, rz, bot.angle + Math.PI, 0x7ce8ff, 2.1, 0.26);
        }
        // Live weapon micro-VFX & 4-phase ignition signatures (gated per-bot so every strike fires cleanly ONCE!)
        const fxCd = Math.max(0, (attackFxCooldown.get(bot.id) ?? 0) - rawDt);
        attackFxCooldown.set(bot.id, fxCd);
        if (bot.attackAnimTimer > 0.22 && fxCd <= 0) {
          attackFxCooldown.set(bot.id, 0.24);
          const fxCos = Math.cos(bot.angle);
          const fxSin = Math.sin(bot.angle);
          if (bot.loadout.upper === "aari_saw" || bot.loadout.upper === "chakri_bar") {
            feedback.weaponFx.spawnSwingArc(bot.x, bot.y + 0.68, bot.z, bot.angle, 0xffb830, bot.loadout.upper === "chakri_bar" ? 1.25 : 0.95, 0.16);
          } else if (bot.loadout.upper === "charkha_flail") {
            feedback.weaponFx.spawnSwingArc(bot.x, bot.y + 0.72, bot.z, bot.angle, 0xff9f1c, 1.48, 0.2);
            feedback.weaponFx.spawnSwingArc(bot.x, bot.y + 0.72, bot.z, bot.angle + Math.PI, 0xffd166, 1.32, 0.18);
          } else if (bot.loadout.upper === "railgun_lance") {
            const shape = getArenaShape(sim.arenaId, sim.arenaSize);
            let endDist = 16;
            for (let stepD = 2; stepD <= 16; stepD += 1.0) {
              if (sampleArenaSDF(bot.x + fxCos * stepD, bot.z + fxSin * stepD, shape).dist >= -0.25) {
                endDist = stepD;
                break;
              }
            }
            const ex = bot.x + fxCos * endDist;
            const ez = bot.z + fxSin * endDist;
            feedback.weaponFx.spawnBeam(
              bot.x + fxCos * 0.95, bot.y + 0.66, bot.z + fxSin * 0.95,
              ex, bot.y + 0.62, ez,
              0x38d9f5, 0.11, 0.22
            );
            feedback.emit([{ type: "sparks", x: ex, y: bot.y + 0.62, z: ez, color: "#38d9f5", count: 8, speed: 6.5 }]);
            feedback.spawnSmoke(bot.x + fxCos * 1.15, bot.y + 0.66, bot.z + fxSin * 1.15, "#cbd5e1", 1, 0.22, 0.95);
          } else if (bot.loadout.upper === "vajra_mortar") {
            feedback.weaponFx.spawnMuzzleFlash(bot.x + fxCos * 0.85, bot.y + 0.95, bot.z + fxSin * 0.85, 0xffd166, 1.85, 0.14);
            feedback.spawnSmoke(bot.x + fxCos * 0.85, bot.y + 1.0, bot.z + fxSin * 0.85, "#475569", 2, 0.32, 1.35);
          } else if (bot.loadout.upper === "hathoda_hammer") {
            feedback.weaponFx.spawnScorch(bot.x + fxCos * 1.35, bot.z + fxSin * 1.35, 1.85);
            feedback.spawnSmoke(bot.x + fxCos * 1.35, 0.2, bot.z + fxSin * 1.35, "#94a3b8", 2, 0.35, 1.45);
          }
          if (bot.loadout.front === "flame_plow") {
            feedback.weaponFx.spawnFlameCone(
              bot.x + fxCos * 1.15, bot.y + 0.28, bot.z + fxSin * 1.15,
              bot.angle, 0xff5a18, 2.8, 0.24
            );
          } else if (bot.loadout.front === "tala_flipper") {
            // Compressed-CO2 pneumatic hiss puff from rear hinge!
            feedback.spawnSmoke(bot.x + fxCos * 0.45, bot.y + 0.55, bot.z + fxSin * 0.45, "#e2e8f0", 2, 0.26, 1.05);
          } else if (bot.loadout.front === "twin_blasters") {
            // Alternating left/right cyan muzzle flashes!
            const sideSign = Math.sin(elapsed * 42) >= 0 ? 1 : -1;
            const mx = bot.x + fxCos * 1.4 - fxSin * 0.46 * sideSign;
            const mz = bot.z + fxSin * 1.4 + fxCos * 0.46 * sideSign;
            feedback.weaponFx.spawnMuzzleFlash(mx, bot.y + 0.44, mz, 0x38d9f5, 0.95, 0.08);
          } else if (bot.loadout.front === "chumbak_maw") {
            // Twin inward-pulling jagged cyan magnet flux filaments!
            for (const s of [-0.52, 0.52]) {
              const ax = bot.x + fxCos * 4.2 - fxSin * (s * 2.2);
              const az = bot.z + fxSin * 4.2 + fxCos * (s * 2.2);
              const bx = bot.x + fxCos * 1.35 - fxSin * s;
              const bz = bot.z + fxSin * 1.35 + fxCos * s;
              feedback.weaponFx.spawnBeam(ax, 0.42, az, bx, 0.42, bz, 0x38d9f5, 0.045, 0.16);
            }
          }
        }
        // Subtle idle electric arc crackles snapping across Tesla Ram / Taser Coils prongs!
        if ((bot.loadout.front === "tesla_ram" || bot.loadout.side === "taser_coils") && Math.random() < 0.025) {
          const fxCos = Math.cos(bot.angle);
          const fxSin = Math.sin(bot.angle);
          const isFront = bot.loadout.front === "tesla_ram";
          const dist = isFront ? 1.25 : 0.0;
          const span = isFront ? 0.62 : 1.05;
          feedback.weaponFx.spawnBeam(
            bot.x + fxCos * dist - fxSin * span, bot.y + 0.48, bot.z + fxSin * dist + fxCos * span,
            bot.x + fxCos * dist + fxSin * span, bot.y + 0.48, bot.z + fxSin * dist - fxCos * span,
            0x38d9f5, 0.032, 0.11
          );
        }
        if (spd > 8.0 && bot.y <= 0.1) {
          arena.addSkidMark(bot.x, bot.z, bot.angle);
          if (Math.random() < 0.22) {
            const rx = bot.x - Math.cos(bot.angle) * 0.85;
            const rz = bot.z - Math.sin(bot.angle) * 0.85;
            const dustColor =
              sim.arenaId === "thar_scraplands" ? "#d99b52"
              : sim.arenaId === "ladakh_glacier" ? "#e0f7ff"
              : sim.arenaId === "sundarbans_mud" ? "#5c4d3a"
              : sim.arenaId === "jaipur_stepwell" ? "#e5b887"
              : sim.arenaId === "hyderabad_neon" ? "#67e8f9"
              : sim.arenaId === "varanasi_ghat" ? "#f5c486"
              : "#94a3b8";
            feedback.spawnSmoke(rx, 0.12, rz, dustColor, 1, 0.24, 0.95);
          }
        }
      }
    }

    const activeProj = new Set(sim.projectiles.map((p) => p.id));
    for (const [id, mesh] of projMeshes.entries()) {
      if (!activeProj.has(id)) {
        scene.remove(mesh);
        (mesh.material as THREE.Material).dispose();
        projMeshes.delete(id);
      }
    }
    for (const p of sim.projectiles) {
      let mesh = projMeshes.get(p.id);
      if (!mesh) {
        mesh = new THREE.Mesh(
          projGeo,
          new THREE.MeshBasicMaterial({
            color: p.color,
            blending: THREE.AdditiveBlending,
            transparent: true,
            opacity: 0.96,
            toneMapped: false,
          })
        );
        scene.add(mesh);
        projMeshes.set(p.id, mesh);
      }
      mesh.position.set(p.x, p.y, p.z);
      mesh.rotation.y = Math.atan2(p.vx, p.vz);
      if (Math.random() < 0.35) {
        feedback.spawnSmoke(p.x, p.y, p.z, p.color, 1, 0.14, 0.55);
      }
      // Ground landing telegraph ring ahead of heavy mortar shells for PvP readability
      if (p.damage >= 16 && p.knockback >= 11 && p.life < 1.8 && Math.random() < 0.12) {
        feedback.weaponFx.spawnLandingRing(p.x + p.vx * 0.25, p.z + p.vz * 0.25, 2.3, p.color, 0.22);
      }
    }

    const empRingR =
      (sim.mode ?? "knockout") === "knockout" ? getSuddenDeathRingRadius(sim.timeRemaining, sim.arenaSize, DEFAULT_REMOTE_CONFIG.arenaRadius) : null;
    arena.sync(
      sim.pads,
      sim.crane,
      elapsed,
      sim.pillars,
      sim.crates,
      sim.mines,
      sim.boostStrips,
      empRingR,
      sim.hazards ?? [],
      sim.koth,
      sim.mode === "sumo"
    );
    aimReticle.visible = phase === "battle";
    const lockedBot =
      phase === "battle" && lockedTargetId
        ? sim.bots.find((b) => b.id === lockedTargetId && b.alive && (b.smokeTimer ?? 0) <= 0)
        : null;
    if (lockedTargetId && !lockedBot) lockedTargetId = null;
    lockRing.visible = Boolean(lockedBot);
    if (lockedBot) {
      lockRing.position.set(lockedBot.x, 0.1, lockedBot.z);
      lockRing.rotation.z = -elapsed * 2.2;
    }
    if (phase === "battle") {
      raycaster.setFromCamera(pointerNdc, camera);
      // Real 3D Raycasting against enemy bot meshes to highlight hovered targets!
      let hoveringEnemy = false;
      const enemyRoots: THREE.Object3D[] = [];
      for (const b of sim.bots) {
        if (!b.alive || b.isPlayer) continue;
        const er = botRigs.get(b.id);
        if (er) enemyRoots.push(er.root);
      }
      if (enemyRoots.length > 0) {
        const hits = raycaster.intersectObjects(enemyRoots, true);
        if (hits.length > 0) {
          hoveringEnemy = true;
          aimReticle.position.set(hits[0].point.x, 0.1, hits[0].point.z);
        }
      }
      if (!hoveringEnemy && raycaster.ray.intersectPlane(groundPlane, aimHit)) {
        aimReticle.position.set(aimHit.x, 0.08, aimHit.z);
      }
      (aimReticle.material as THREE.MeshBasicMaterial).color.setHex(hoveringEnemy ? 0xff2a2a : 0xffb830);
      aimReticle.rotation.z = elapsed * (hoveringEnemy ? 6.0 : 2.5);
      aimReticle.scale.setScalar((hoveringEnemy ? 1.25 : 1) + Math.min(0.85, mouseHoldTime * 1.1));
      updateHud(sim);
      updateWorldHpBars(sim);
    }

    const player =
      (network.connected && myBotId && predSim?.bots.find((b) => b.id === myBotId)) ||
      sim.bots.find((b) => b.isPlayer)!;
    const playerSpeed = Math.hypot(player.vx, player.vz);
    document.body.classList.toggle("high-speed", phase === "battle" && (playerSpeed > 11.5 || player.overdriveTimer > 0));
    const targetFov = 46 + Math.min(8, playerSpeed * 0.34) + feedback.fovBoost;
    if (Math.abs(targetFov - currentFov) > 0.05) {
      currentFov += (targetFov - currentFov) * (1 - Math.exp(-10 * rawDt));
      camera.fov = currentFov;
      camera.updateProjectionMatrix();
    }

    if (killCam.active) {
      const orbitA = elapsed * 0.55;
      camera.position.set(
        killCam.focusX + Math.cos(orbitA) * 11.5,
        6.2,
        killCam.focusZ + Math.sin(orbitA) * 11.5
      );
      camera.lookAt(killCam.focusX, 0.75, killCam.focusZ);
    } else if (cinematicIntroTimer > 0) {
      cinematicIntroTimer = Math.max(0, cinematicIntroTimer - rawDt);
      const t = cinematicIntroTimer / 1.05;
      const sweepAngle = t * 0.78;
      tmpCamTarget.set(
        Math.sin(sweepAngle) * (16 * t) + player.x * 0.55 * (1 - t),
        12.4 + t * 11,
        14.2 + t * 11 + player.z * 0.55 * (1 - t)
      );
      camera.position.lerp(tmpCamTarget, 1 - Math.exp(-10.0 * rawDt));
      camera.lookAt(player.x * 0.45, 0.8, player.z * 0.45);
    } else {
      // Quadratic trauma shake curve (zero-nausea, crisp impact feel!)
      const trauma = feedback.shakeIntensity * feedback.shakeIntensity * save.shakeScale;
      const shakeX = Math.sin(elapsed * 43) * trauma * 1.15;
      const shakeY = Math.sin(elapsed * 59) * trauma * 0.65;
      const followT = 1 - Math.exp((save.cameraPov === "fpp" ? -18.0 : -9.5) * rawDt);

      if (save.cameraPov === "fpp") {
        // Locked cockpit/brow cam — follows exact steering yaw (zero whip, zero drift!)
        const fx = Math.cos(steerYaw);
        const fz = Math.sin(steerYaw);
        tmpCamTarget.set(
          player.x + fx * 0.35 + shakeX * 0.18,
          player.y + 1.52 + shakeY * 0.14,
          player.z + fz * 0.35
        );
        camera.position.lerp(tmpCamTarget, 1 - Math.exp(-22 * rawDt));
        tmpLookAt.set(
          lockedBot ? lockedBot.x : player.x + fx * 14,
          0.95,
          lockedBot ? lockedBot.z : player.z + fz * 14
        );
        camera.lookAt(tmpLookAt);
      } else if (save.cameraPov === "tpp") {
        // Rock-solid behind-the-bot chase cam locked to steering heading (zero spiral!)
        let yawDiff = steerYaw - chaseYaw;
        while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
        while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
        chaseYaw += yawDiff * (1 - Math.exp(-10 * rawDt));

        const bx = Math.cos(chaseYaw);
        const bz = Math.sin(chaseYaw);
        let camX = player.x - bx * 8.2 + shakeX * 0.35;
        let camZ = player.z - bz * 8.2;
        // Clamp TPP camera strictly INSIDE the EXACT arena SDF (works on every shape & COMPACT/LARGE/COLOSSAL size!)
        const camSdf = sampleArenaSDF(camX, camZ, getArenaShape(sim.arenaId, sim.arenaSize));
        if (camSdf.dist > -1.6) {
          const push = camSdf.dist + 1.6;
          camX -= camSdf.nx * push;
          camZ -= camSdf.nz * push;
        }
        tmpCamTarget.set(
          camX,
          player.y + 4.35 - feedback.zoomBoost * 0.3 + shakeY * 0.25,
          camZ
        );
        camera.position.lerp(tmpCamTarget, 1 - Math.exp(-14 * rawDt));
        tmpLookAt.set(
          player.x + bx * 5.0,
          0.95,
          player.z + bz * 5.0
        );
        camera.lookAt(tmpLookAt);
      } else {
        // Punchy Arena Brawler Wide Cam — frames you + nearest rival tightly!
        let rival = lockedBot ?? null;
        if (!rival && player.alive) {
          let bestD = Infinity;
          for (const b of sim.bots) {
            if (!b.alive || b.isPlayer) continue;
            const d = Math.hypot(b.x - player.x, b.z - player.z);
            if (d < bestD) {
              bestD = d;
              rival = b;
            }
          }
        }
        const rivalDist = rival ? Math.min(18, Math.hypot(rival.x - player.x, rival.z - player.z)) : 8;
        const dynamicZoom = Math.max(0, (rivalDist - 6.5) * 0.42);
        const focusX = player.alive
          ? (rival ? player.x * 0.68 + rival.x * 0.32 : player.x) + Math.max(-2.0, Math.min(2.0, player.vx * 0.14))
          : 0;
        const focusZ = player.alive
          ? (rival ? player.z * 0.68 + rival.z * 0.32 : player.z) + Math.max(-2.0, Math.min(2.0, player.vz * 0.14))
          : 0;
        tmpCamTarget.set(
          focusX + shakeX,
          12.8 + dynamicZoom - feedback.zoomBoost * 0.7 + shakeY,
          focusZ + 14.4 + dynamicZoom * 0.9 - feedback.zoomBoost * 0.6
        );
        camera.position.lerp(tmpCamTarget, followT);
        camera.lookAt(focusX, 0.55, focusZ);
      }
    }
    // Keep 2048 shadow frustum locked tightly around the active player/brawl
    if (player.alive) {
      sun.target.position.set(player.x * 0.45, 0, player.z * 0.45);
      sun.position.set(player.x * 0.45 + 14, 26, player.z * 0.45 + 12);
    }
  }

  // Low-HP danger pulse + damage-taken edge flash + directional hit arc + dynamic engine hum
  const localP = sim?.bots.find((b) => b.isPlayer);
  sound.updateEngine(
    localP ? Math.hypot(localP.vx, localP.vz) : 0,
    localP ? localP.charge : 0,
    Boolean(localP && localP.alive && phase === "battle"),
    Boolean(localP && localP.overdriveTimer > 0)
  );
  // Audio 2.0: Weapon spin/charge whine & reactive crowd roar intensity bus!
  const isWhineWeapon = Boolean(
    localP &&
      (localP.loadout.upper === "chakri_bar" ||
        localP.loadout.upper === "charkha_flail" ||
        localP.loadout.upper === "aghor_beam" ||
        localP.loadout.upper === "railgun_lance" ||
        localP.loadout.front === "chakki_drum")
  );
  const whineIntensity = localP
    ? localP.loadout.upper === "railgun_lance" && localP.attackCd > 0 && localP.attackCd < 0.35
      ? 0.9
      : Math.min(1, localP.charge / 100 * 0.65 + (localP.attackAnimTimer > 0 ? 0.35 : 0))
    : 0;
  sound.updateWeaponWhine(
    whineIntensity,
    Boolean(isWhineWeapon && localP && localP.alive && phase === "battle"),
    localP?.loadout.upper === "aghor_beam" ? 420 : localP?.loadout.upper === "railgun_lance" ? 560 : 240
  );
  const sdBoost = sim && sim.mode === "knockout" && sim.timeRemaining < SUDDEN_DEATH_SEC ? 0.62 : 0;
  const lowHpBoost = localP && localP.alive && localP.hp < localP.maxHp * 0.3 ? 0.45 : 0;
  crowdRoarLevel = Math.max(sdBoost, lowHpBoost, crowdRoarLevel - rawDt * 0.25);
  sound.updateCrowdRoar(crowdRoarLevel, phase === "battle" || killCam.active);
  document.body.classList.toggle("low-hp", Boolean(localP && localP.alive && phase === "battle" && localP.hp < localP.maxHp * 0.28));
  if (localP && localP.alive && phase === "battle") {
    if (lastPlayerHp > 0 && localP.hp < lastPlayerHp - 0.5) {
      dmgFlashTimer = 0.26;
      const attacker = localP.lastHitBy ? sim?.bots.find((b) => b.id === localP.lastHitBy) : null;
      if (attacker) {
        camera.getWorldDirection(tmpCamFwd);
        const fLen = Math.hypot(tmpCamFwd.x, tmpCamFwd.z) || 1;
        const fx = tmpCamFwd.x / fLen;
        const fz = tmpCamFwd.z / fLen;
        const rx = -fz;
        const rz = fx;
        const dx = attacker.x - localP.x;
        const dz = attacker.z - localP.z;
        const fDot = dx * fx + dz * fz;
        const rDot = dx * rx + dz * rz;
        hitArcDeg = (Math.atan2(rDot, fDot) * 180) / Math.PI;
        hitArcTimer = 0.48;
      }
    }
    lastPlayerHp = localP.hp;
  } else {
    lastPlayerHp = -1;
    hitArcTimer = 0;
  }
  if (hitArcTimer > 0) {
    hitArcTimer = Math.max(0, hitArcTimer - rawDt);
    hitArcEl.style.transform = `rotate(${hitArcDeg.toFixed(1)}deg)`;
    hitArcEl.style.opacity = String(Math.min(1, hitArcTimer / 0.24));
  } else {
    hitArcEl.style.opacity = "0";
  }
  if (dmgFlashTimer > 0) {
    dmgFlashTimer = Math.max(0, dmgFlashTimer - rawDt);
    document.body.classList.toggle("dmg-flash", dmgFlashTimer > 0);
  }
  if (sim && phase === "battle") {
    hullSmokeAccum += rawDt;
    if (hullSmokeAccum >= 0.16) {
      hullSmokeAccum = 0;
      const railShape = getArenaShape(sim.arenaId, sim.arenaSize);
      for (const b of sim.bots) {
        if (!b.alive) continue;
        // Pre-fire railgun_lance targeting laser telegraph when ready to fire
        if (b.loadout.upper === "railgun_lance" && b.attackCd > 0 && b.attackCd < 0.22) {
          const rCos = Math.cos(b.angle);
          const rSin = Math.sin(b.angle);
          let endD = 15;
          for (let sd = 2; sd <= 15; sd += 1.5) {
            if (sampleArenaSDF(b.x + rCos * sd, b.z + rSin * sd, railShape).dist >= -0.25) {
              endD = sd;
              break;
            }
          }
          feedback.weaponFx.spawnTelegraphLine(b.x + rCos * 0.9, b.y + 0.66, b.z + rSin * 0.9, b.x + rCos * endD, b.y + 0.62, b.z + rSin * endD, 0x38d9f5, 0.15);
        }
        const hpRatio = b.hp / Math.max(1, b.maxHp);
        if (hpRatio < 0.7 && Math.random() < 0.35) {
          feedback.emit([{ type: "sparks", x: b.x + (Math.random() - 0.5) * 0.4, y: b.y + 0.65, z: b.z + (Math.random() - 0.5) * 0.4, color: "#ffb830", count: 2, speed: 3.4 }]);
        }
        if (hpRatio < 0.45) {
          const dark = hpRatio < 0.22 ? "#1f2937" : "#6b7280";
          feedback.spawnSmoke(b.x + (Math.random() - 0.5) * 0.4, b.y + 0.65, b.z + (Math.random() - 0.5) * 0.4, dark, 1, hpRatio < 0.22 ? 0.85 : 0.52, 1.35);
        }
        if (hpRatio < 0.22 && Math.random() < 0.65) {
          feedback.emit([{ type: "sparks", x: b.x, y: b.y + 0.82, z: b.z, color: "#38d9f5", count: 3, speed: 4.8 }]);
        }
        if ((b.smokeTimer ?? 0) > 0) {
          feedback.spawnSmoke(b.x + (Math.random() - 0.5) * 1.4, b.y + 0.72, b.z + (Math.random() - 0.5) * 1.4, "#cbd5e1", 2, 0.95, 1.85);
        }
        if ((b.burnTimer ?? 0) > 0) {
          feedback.emit([{ type: "sparks", x: b.x + (Math.random() - 0.5) * 0.5, y: b.y + 0.72, z: b.z + (Math.random() - 0.5) * 0.5, color: "#ff7a18", count: 3, speed: 4.5 }]);
        }
      }
    }
  }
  feedback.update(rawDt, camera);
  gradePass.uniforms.uTime.value = elapsed;
  gradePass.uniforms.uFlash.value = feedback.impactFlash;
  composer.render();
}

requestAnimationFrame(animate);
