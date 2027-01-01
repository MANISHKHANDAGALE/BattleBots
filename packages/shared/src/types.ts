import type { CustomWeaponSpec } from "./byow.js";

export type ArchetypeId = "hamla" | "tikau" | "deewar" | "jugaad";
export type GarageId =
  | "agni"
  | "bijli"
  | "pawan"
  | "mitti"
  | "dhatu"
  | "kaal"
  | "sona"
  | "neel"
  | "rang"
  | "barf"
  | "rust";
export type SkinPrintId = "none" | "hazard" | "carbon" | "camo" | "mandala" | "tiger";
export type SkinFinishId = "metallic" | "matte" | "chrome" | "anodized";
export type BodyId =
  | "lohar"
  | "baagh"
  | "gajraj"
  | "mayura"
  | "toofan"
  | "indra"
  | "hawa"
  | "bijli"
  | "kabadi"
  | "garuda"
  | "rakshasa"
  | "trishul"
  | "kankal"
  | "garam"
  | "pankh"
  | "gizmo";
export type ArenaId =
  | "mumbai_dockyard"
  | "thar_scraplands"
  | "jaipur_stepwell"
  | "hyderabad_neon"
  | "ladakh_glacier"
  | "sundarbans_mud"
  | "varanasi_ghat";
export type FrontId =
  | "phatak_wedge"
  | "chakki_drum"
  | "kawach_shield"
  | "tala_flipper"
  | "daant_crusher"
  | "boulder_plow"
  | "tesla_ram"
  | "spike_forks"
  | "twin_blasters"
  | "harpoon_spear"
  | "flame_plow"
  | "shock_cannon"
  | "chumbak_maw"
  | "bouncer_bumper"
  | "hawa_cannon"
  | "kanta_net";
export type UpperId =
  | "aari_saw"
  | "hathoda_hammer"
  | "agni_rocket"
  | "chakri_bar"
  | "byow_custom"
  | "vajra_mortar"
  | "plasma_flail"
  | "railgun_lance"
  | "plasma_repeater"
  | "acid_lobber"
  | "shrapnel_shotgun"
  | "charkha_flail"
  | "bhanwar_vortex"
  | "aghor_beam";

export type MatchPhase = "garage" | "launch" | "battle" | "gameover";
export type KoReason = "drain" | "ring_out" | "burst";
export type PowerPadType = "overcharge" | "repair" | "magnet";
export type MysteryItemType = "rocket" | "mine" | "shield" | "spike";
export type Language = "en" | "hi";
export type AiDifficulty = "rookie" | "pro" | "apex";
export type AiTacticState = "ENGAGE" | "FLANK" | "KITE" | "FETCH_CRATE" | "RETREAT_HEAL" | "EVADE_HAZARD";

export type SideId =
  | "none"
  | "side_skirts"
  | "spike_rails"
  | "blade_wings"
  | "taser_coils"
  | "grappler_hook"
  | "flame_jets"
  | "buzz_saws"
  | "smoke_canisters"
  | "oil_slick"
  | "emp_baffle";
export type BackId =
  | "none"
  | "nitro_thrusters"
  | "tail_spike"
  | "reactive_shield"
  | "mine_layer"
  | "cryo_vent"
  | "shock_anchors";

export interface BotLoadout {
  presetId?: string; // When set, renders the dedicated unique 3D GLB from /assets/models/bots/<presetId>.glb
  body: BodyId;
  front: FrontId;
  upper: UpperId;
  side?: SideId;
  back?: BackId;
  garage: GarageId;
  skinPrint?: SkinPrintId;
  skinFinish?: SkinFinishId;
  customWeapon?: CustomWeaponSpec;
}

export interface ComputedStats {
  maxHp: number;
  speed: number;
  accel: number;
  mass: number;
  knockback: number;
  damage: number;
  chargeGain: number;
  archetype: ArchetypeId;
}

export interface PartDef<T extends string> {
  id: T;
  name: string;
  tagline: string;
  cost?: number;
  hpBonus: number;
  speedBonus: number;
  massBonus: number;
  knockbackBonus: number;
  damageBonus: number;
  cooldown: number;
  archetypeHint: ArchetypeId;
}

export interface GarageLivery {
  id: GarageId;
  name: string;
  element: string;
  cost: number;
  primary: string;
  secondary: string;
  trim: string;
  eye: string;
}

export interface BotInput {
  moveX: number; // -1..1
  moveZ: number; // -1..1
  aimAngle: number; // radians in XZ plane
  attack: boolean;
  heavyCharge?: number; // 0..1 release charge multiplier for Power Strike
  dash: boolean;
  emp: boolean;
  patch: boolean;
  sideAction?: boolean;
  overdrive: boolean;
  useItem?: boolean;
}

export interface BotState {
  id: string;
  name: string;
  isPlayer: boolean;
  loadout: BotLoadout;
  stats: ComputedStats;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  angle: number;
  spinVel?: number;
  dashMineCd?: number;
  cryoSlowTimer?: number;
  burnTimer?: number;
  burnTickCd?: number;
  magnetTimer?: number;
  smokeTimer?: number;
  heat?: number; // Garam thermal tank heat 0..100
  ventTimer?: number; // Garam forced steam vent slow
  netTimer?: number; // Kanta Bola slow + turn drag
  baffleTimer?: number; // EMP Baffle anti-projectile/mine dome
  jumpCharges?: number; // Pankh double-jump charges
  beamRamp?: number; // Aghor Lance continuous heat ramp 0..1.4
  aiState?: AiTacticState;
  aiStateTimer?: number;
  empRingTickCd?: number;
  radius: number;
  hp: number;
  maxHp: number;
  charge: number; // 0..100 (RPM / Overdrive meter)
  alive: boolean;
  koReason?: KoReason;
  eliminations: number;
  damageDealt: number;
  rank: number;

  // Timers (seconds)
  deployTimer: number; // Bakugan crate unfold animation 0..0.75
  overclockTimer: number; // Launch sweet spot bonus
  overdriveTimer: number;
  dashShieldTimer: number; // brief damage reduction frames on dash
  invincibleTimer: number; // SmashKarts Mystery Shield!
  spikeRingTimer: number; // SmashKarts Spiky Ring contact shredder!
  heldItem: MysteryItemType | null;
  streakCount: number;
  comboCount: number;
  comboTimer: number;
  clutchActive: boolean;
  stunTimer: number;
  flashTimer: number;
  attackCd: number;
  dashCd: number;
  empCd: number;
  patchCd: number;
  sideCd: number;
  attackAnimTimer: number;
  spinPhase: number;
  lastHitBy: string | null;
  lastHitTimer: number;
}

export interface ProjectileState {
  id: string;
  ownerId: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  life: number;
  damage: number;
  knockback: number;
  color: string;
}

export interface PowerPadState {
  id: string;
  type: PowerPadType;
  x: number;
  z: number;
  radius: number;
  life: number;
  cooldown: number;
}

export interface CraneHazardState {
  active: boolean;
  x: number;
  z: number;
  radius: number;
  timer: number; // counts down to slam
  maxTimer: number;
  cooldown: number;
}

export interface BumperPillar {
  id: string;
  x: number;
  z: number;
  radius: number;
}

export interface ScrapCrate {
  id: string;
  x: number;
  z: number;
  radius: number;
  alive: boolean;
  respawnTimer: number;
  reward: "charge" | "hp" | "mystery";
}

export interface MineState {
  id: string;
  ownerId: string;
  x: number;
  z: number;
  radius: number;
  armTimer: number;
  life: number;
}

export interface BoostStripState {
  id: string;
  x: number;
  z: number;
  angle: number;
  radius: number;
}

export type FeedbackEvent =
  | { type: "freezeFrame"; ms: number }
  | { type: "cameraShake"; intensity: number; dirX: number; dirZ: number }
  | { type: "cameraZoom"; amount: number; ms: number }
  | { type: "impactFlash"; botId: string; ms: number }
  | { type: "floatingText"; x: number; y: number; z: number; text: string; color: string; scale?: number }
  | { type: "sparks"; x: number; y: number; z: number; color: string; count: number; speed?: number }
  | { type: "burstDebris"; botId: string; x: number; y: number; z: number; color: string }
  | { type: "ringWave"; x: number; z: number; color: string; maxRadius: number }
  | { type: "slowMo"; scale: number; ms: number }
  | { type: "killFeed"; killer: string; victim: string; reason: KoReason; streak: number }
  | { type: "soundEvent"; cue: SoundCue };

export type SoundCue =
  | "countdown"
  | "launch_perfect"
  | "launch_go"
  | "deploy"
  | "hit_light"
  | "hit_heavy"
  | "saw"
  | "hammer"
  | "rocket"
  | "dash"
  | "emp"
  | "patch"
  | "overdrive"
  | "pad_pickup"
  | "crane_slam"
  | "burst_ko"
  | "ring_out"
  | "drain_ko"
  | "victory"
  | "defeat";

export interface RemoteConfig {
  arenaRadius: number;
  pitRadius: number;
  bowlGravity: number;
  friction: number;
  matchDuration: number;
  burstHpThreshold: number;
  burstHitDamage: number;
  clutchHpThreshold: number;
  padSpawnInterval: number;
  craneCooldown: number;
  fixedDt: number;
}

export type ArenaSize = "compact" | "standard" | "colossal";

export type FloorHazardKind = "oil" | "fire" | "vortex";

export interface FloorHazardState {
  id: string;
  ownerId: string;
  kind: FloorHazardKind;
  x: number;
  z: number;
  radius: number;
  life: number;
}

export interface KothState {
  x: number;
  z: number;
  radius: number;
  moveTimer: number;
  scores: Record<string, number>;
}

export type GameMode = "knockout" | "training" | "koth" | "sumo";

export interface SimulationState {
  phase: MatchPhase;
  mode?: GameMode;
  arenaId?: ArenaId;
  arenaSize?: ArenaSize;
  aiDifficulty?: AiDifficulty;
  time: number;
  timeRemaining: number;
  bots: BotState[];
  projectiles: ProjectileState[];
  pads: PowerPadState[];
  pillars: BumperPillar[];
  crates: ScrapCrate[];
  mines: MineState[];
  boostStrips: BoostStripState[];
  hazards?: FloorHazardState[];
  koth?: KothState;
  crane: CraneHazardState;
  launchTimer: number;
  launchNeedle: number; // 0..1 oscillating
  launchDir: number;
  launchAttempted: boolean;
  launchQuality: "none" | "good" | "perfect";
  padSpawnTimer: number;
  winnerId: string | null;
  nextProjId?: number;
  nextPadId?: number;
  nextMineId?: number;
  rngState?: number;
}

