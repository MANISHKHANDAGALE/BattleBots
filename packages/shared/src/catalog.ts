import type { ArchetypeId, BodyId, BotLoadout, ComputedStats, FrontId, GarageId, GarageLivery, PartDef, UpperId } from "./types.js";

export const BODY_PARTS: Record<BodyId, PartDef<BodyId>> = {
  lohar: {
    id: "lohar",
    name: "Lohar Mk-I",
    tagline: "Balanced steel rig",
    cost: 0,
    hpBonus: 115,
    speedBonus: 11.5,
    massBonus: 1.0,
    knockbackBonus: 1.0,
    damageBonus: 1.0,
    cooldown: 0,
    archetypeHint: "jugaad",
  },
  baagh: {
    id: "baagh",
    name: "Baagh Wedge",
    tagline: "Fast razor striker",
    cost: 80,
    hpBonus: 98,
    speedBonus: 13.6,
    massBonus: 0.86,
    knockbackBonus: 1.08,
    damageBonus: 1.15,
    cooldown: 0,
    archetypeHint: "hamla",
  },
  gajraj: {
    id: "gajraj",
    name: "Gajraj Tank",
    tagline: "Heavy tusk juggernaut",
    cost: 110,
    hpBonus: 148,
    speedBonus: 9.8,
    massBonus: 1.38,
    knockbackBonus: 1.24,
    damageBonus: 1.06,
    cooldown: 0,
    archetypeHint: "deewar",
  },
  mayura: {
    id: "mayura",
    name: "Mayura Shell",
    tagline: "Full-body ring spinner",
    cost: 0,
    hpBonus: 112,
    speedBonus: 12.6,
    massBonus: 1.04,
    knockbackBonus: 1.18,
    damageBonus: 1.16,
    cooldown: 0,
    archetypeHint: "tikau",
  },
  toofan: {
    id: "toofan",
    name: "Toofan Aero",
    tagline: "Ultra-fast drift razor",
    cost: 90,
    hpBonus: 88,
    speedBonus: 14.8,
    massBonus: 0.78,
    knockbackBonus: 0.96,
    damageBonus: 1.14,
    cooldown: 0,
    archetypeHint: "hamla",
  },
  bijli: {
    id: "bijli",
    name: "Bijli Coil",
    tagline: "High-RPM capacitor hull",
    cost: 100,
    hpBonus: 104,
    speedBonus: 13.0,
    massBonus: 0.92,
    knockbackBonus: 1.08,
    damageBonus: 1.2,
    cooldown: 0,
    archetypeHint: "tikau",
  },
  kabadi: {
    id: "kabadi",
    name: "Kabadi Scrap",
    tagline: "Welded brawler frame",
    cost: 75,
    hpBonus: 128,
    speedBonus: 11.0,
    massBonus: 1.16,
    knockbackBonus: 1.16,
    damageBonus: 1.05,
    cooldown: 0,
    archetypeHint: "jugaad",
  },
  garuda: {
    id: "garuda",
    name: "Garuda Wing",
    tagline: "Winged thruster interceptor",
    cost: 120,
    hpBonus: 96,
    speedBonus: 14.2,
    massBonus: 0.84,
    knockbackBonus: 1.12,
    damageBonus: 1.18,
    cooldown: 0,
    archetypeHint: "hamla",
  },
  rakshasa: {
    id: "rakshasa",
    name: "Rakshasa Brute",
    tagline: "Horned siege fortress",
    cost: 140,
    hpBonus: 158,
    speedBonus: 9.2,
    massBonus: 1.48,
    knockbackBonus: 1.32,
    damageBonus: 1.12,
    cooldown: 0,
    archetypeHint: "deewar",
  },
  trishul: {
    id: "trishul",
    name: "Trishul Vanguard",
    tagline: "Tri-prong balanced striker",
    cost: 130,
    hpBonus: 122,
    speedBonus: 12.2,
    massBonus: 1.1,
    knockbackBonus: 1.22,
    damageBonus: 1.18,
    cooldown: 0,
    archetypeHint: "jugaad",
  },
  indra: {
    id: "indra",
    name: "Indra Heavy",
    tagline: "Thunder-ram armored juggernaut",
    cost: 0,
    hpBonus: 148,
    speedBonus: 10.6,
    massBonus: 1.38,
    knockbackBonus: 1.34,
    damageBonus: 1.16,
    cooldown: 0,
    archetypeHint: "deewar",
  },
  hawa: {
    id: "hawa",
    name: "Hawa Hover",
    tagline: "Omni-drift repulsor chassis (mud-immune)",
    cost: 0,
    hpBonus: 102,
    speedBonus: 14.2,
    massBonus: 0.88,
    knockbackBonus: 1.04,
    damageBonus: 1.12,
    cooldown: 0,
    archetypeHint: "hamla",
  },
  kankal: {
    id: "kankal",
    name: "Kankal Walker",
    tagline: "Spider holonomic strafe (zero drift)",
    cost: 0,
    hpBonus: 108,
    speedBonus: 11.4,
    massBonus: 1.06,
    knockbackBonus: 1.08,
    damageBonus: 1.1,
    cooldown: 0,
    archetypeHint: "tikau",
  },
  garam: {
    id: "garam",
    name: "Garam Thermal",
    tagline: "Heat ramps melee DMG +28% (auto-vents!)",
    cost: 0,
    hpBonus: 136,
    speedBonus: 10.6,
    massBonus: 1.24,
    knockbackBonus: 1.18,
    damageBonus: 1.12,
    cooldown: 0,
    archetypeHint: "deewar",
  },
  pankh: {
    id: "pankh",
    name: "Pankh Skimmer",
    tagline: "Double-jump [Space] hops mines & slams!",
    cost: 0,
    hpBonus: 86,
    speedBonus: 14.6,
    massBonus: 0.8,
    knockbackBonus: 1.02,
    damageBonus: 1.14,
    cooldown: 0,
    archetypeHint: "hamla",
  },
  gizmo: {
    id: "gizmo",
    name: "Gizmo Pro CAD",
    tagline: "Imported sculpted OBJ chassis",
    cost: 0,
    hpBonus: 130,
    speedBonus: 13.4,
    massBonus: 1.08,
    knockbackBonus: 1.26,
    damageBonus: 1.2,
    cooldown: 0,
    archetypeHint: "hamla",
  },
};

export const FRONT_PARTS: Record<FrontId, PartDef<FrontId>> = {
  phatak_wedge: {
    id: "phatak_wedge",
    name: "Phatak Wedge",
    tagline: "Flip & Wall-Slam ramp",
    hpBonus: 0,
    speedBonus: 1.4,
    massBonus: -0.05,
    knockbackBonus: 1.32,
    damageBonus: 0.95,
    cooldown: 0.55,
    archetypeHint: "hamla",
  },
  chakki_drum: {
    id: "chakki_drum",
    name: "Chakki Drum",
    tagline: "High-RPM shredder",
    hpBonus: 10,
    speedBonus: 0.6,
    massBonus: 0.12,
    knockbackBonus: 1.15,
    damageBonus: 1.18,
    cooldown: 0.48,
    archetypeHint: "tikau",
  },
  kawach_shield: {
    id: "kawach_shield",
    name: "Kawach Shield",
    tagline: "Armored push wall",
    hpBonus: 32,
    speedBonus: -0.6,
    massBonus: 0.35,
    knockbackBonus: 1.25,
    damageBonus: 0.9,
    cooldown: 0.6,
    archetypeHint: "deewar",
  },
  tala_flipper: {
    id: "tala_flipper",
    name: "Tala Flipper",
    tagline: "Pneumatic toss arm",
    hpBonus: 8,
    speedBonus: 0.9,
    massBonus: 0.08,
    knockbackBonus: 1.44,
    damageBonus: 0.98,
    cooldown: 0.62,
    archetypeHint: "hamla",
  },
  daant_crusher: {
    id: "daant_crusher",
    name: "Daant Crusher",
    tagline: "Hydraulic clamp jaws",
    hpBonus: 20,
    speedBonus: -0.2,
    massBonus: 0.22,
    knockbackBonus: 1.12,
    damageBonus: 1.24,
    cooldown: 0.58,
    archetypeHint: "deewar",
  },
  boulder_plow: {
    id: "boulder_plow",
    name: "Boulder Plow",
    tagline: "Wide bulldozer slam ram",
    hpBonus: 28,
    speedBonus: -0.5,
    massBonus: 0.3,
    knockbackBonus: 1.42,
    damageBonus: 0.96,
    cooldown: 0.64,
    archetypeHint: "deewar",
  },
  tesla_ram: {
    id: "tesla_ram",
    name: "Tesla Ram",
    tagline: "Shock-charged prong bumper",
    hpBonus: 10,
    speedBonus: 0.4,
    massBonus: 0.08,
    knockbackBonus: 1.22,
    damageBonus: 1.12,
    cooldown: 0.66,
    archetypeHint: "tikau",
  },
  spike_forks: {
    id: "spike_forks",
    name: "Spike Forks",
    tagline: "Armor-piercing twin lances",
    hpBonus: 4,
    speedBonus: 0.9,
    massBonus: 0.04,
    knockbackBonus: 1.24,
    damageBonus: 1.16,
    cooldown: 0.62,
    archetypeHint: "hamla",
  },
  twin_blasters: {
    id: "twin_blasters",
    name: "Twin Blasters",
    tagline: "LONG: Dual nose cyan bolts",
    hpBonus: 0,
    speedBonus: 0.2,
    massBonus: 0.04,
    knockbackBonus: 0.92,
    damageBonus: 1.06,
    cooldown: 0.64,
    archetypeHint: "tikau",
  },
  harpoon_spear: {
    id: "harpoon_spear",
    name: "Harpoon Spear",
    tagline: "LONG: High-speed front lance",
    hpBonus: 8,
    speedBonus: 0.3,
    massBonus: 0.08,
    knockbackBonus: 1.34,
    damageBonus: 1.16,
    cooldown: 0.65,
    archetypeHint: "hamla",
  },
  flame_plow: {
    id: "flame_plow",
    name: "Flame Plow",
    tagline: "MED: Brazed fire-jet bumper",
    hpBonus: 18,
    speedBonus: 0.0,
    massBonus: 0.16,
    knockbackBonus: 1.18,
    damageBonus: 1.14,
    cooldown: 0.6,
    archetypeHint: "deewar",
  },
  shock_cannon: {
    id: "shock_cannon",
    name: "Shock Cannon",
    tagline: "MED: Front violet pulse orb",
    hpBonus: 12,
    speedBonus: 0.1,
    massBonus: 0.12,
    knockbackBonus: 1.28,
    damageBonus: 1.12,
    cooldown: 0.62,
    archetypeHint: "tikau",
  },
  chumbak_maw: {
    id: "chumbak_maw",
    name: "Chumbak Maw",
    tagline: "MID: Magnet-pulls foes into melee!",
    hpBonus: 10,
    speedBonus: 0.4,
    massBonus: 0.12,
    knockbackBonus: 1.0,
    damageBonus: 1.04,
    cooldown: 0.68,
    archetypeHint: "tikau",
  },
  bouncer_bumper: {
    id: "bouncer_bumper",
    name: "Bouncer Bumper",
    tagline: "Reflects front projectiles + pinball bounce!",
    hpBonus: 24,
    speedBonus: -0.1,
    massBonus: 0.22,
    knockbackBonus: 1.48,
    damageBonus: 0.92,
    cooldown: 0.6,
    archetypeHint: "deewar",
  },
  hawa_cannon: {
    id: "hawa_cannon",
    name: "Hawa Cannon",
    tagline: "MID: Massive air-gust push for Wall Slams & Ring-Outs!",
    hpBonus: 6,
    speedBonus: 0.5,
    massBonus: 0.08,
    knockbackBonus: 1.65,
    damageBonus: 0.88,
    cooldown: 0.72,
    archetypeHint: "hamla",
  },
  kanta_net: {
    id: "kanta_net",
    name: "Kanta Bola",
    tagline: "MID: Magnetic tether halves foe speed 2.4s!",
    hpBonus: 8,
    speedBonus: 0.3,
    massBonus: 0.06,
    knockbackBonus: 1.05,
    damageBonus: 1.02,
    cooldown: 0.86,
    archetypeHint: "tikau",
  },
};

export const UPPER_PARTS: Record<UpperId, PartDef<UpperId>> = {
  aari_saw: {
    id: "aari_saw",
    name: "Aari Saw",
    tagline: "Fast melee slash",
    hpBonus: 4,
    speedBonus: 0.9,
    massBonus: 0.0,
    knockbackBonus: 1.05,
    damageBonus: 1.14,
    cooldown: 0.62,
    archetypeHint: "hamla",
  },
  hathoda_hammer: {
    id: "hathoda_hammer",
    name: "Hathoda Hammer",
    tagline: "Heavy stun slam",
    hpBonus: 18,
    speedBonus: -0.5,
    massBonus: 0.2,
    knockbackBonus: 1.38,
    damageBonus: 1.18,
    cooldown: 0.96,
    archetypeHint: "deewar",
  },
  agni_rocket: {
    id: "agni_rocket",
    name: "Agni Rocket",
    tagline: "Ranged knockback shot",
    hpBonus: 5,
    speedBonus: 0.5,
    massBonus: 0.05,
    knockbackBonus: 1.25,
    damageBonus: 1.18,
    cooldown: 0.84,
    archetypeHint: "tikau",
  },
  chakri_bar: {
    id: "chakri_bar",
    name: "Chakri Bar",
    tagline: "Wide kinetic bar spinner",
    hpBonus: 6,
    speedBonus: 0.2,
    massBonus: 0.14,
    knockbackBonus: 1.32,
    damageBonus: 1.16,
    cooldown: 0.78,
    archetypeHint: "hamla",
  },
  byow_custom: {
    id: "byow_custom",
    name: "BYOW Custom",
    tagline: "Your hand-drawn weapon!",
    hpBonus: 10,
    speedBonus: 0.4,
    massBonus: 0.08,
    knockbackBonus: 1.18,
    damageBonus: 1.14,
    cooldown: 0.72,
    archetypeHint: "jugaad",
  },
  vajra_mortar: {
    id: "vajra_mortar",
    name: "Vajra Mortar",
    tagline: "LONG: Explosive shock cannon",
    hpBonus: 12,
    speedBonus: -0.4,
    massBonus: 0.16,
    knockbackBonus: 1.46,
    damageBonus: 1.18,
    cooldown: 1.18,
    archetypeHint: "deewar",
  },
  plasma_flail: {
    id: "plasma_flail",
    name: "Plasma Flail",
    tagline: "Spinning chain arc mace",
    hpBonus: 8,
    speedBonus: 0.5,
    massBonus: 0.1,
    knockbackBonus: 1.32,
    damageBonus: 1.18,
    cooldown: 0.74,
    archetypeHint: "tikau",
  },
  railgun_lance: {
    id: "railgun_lance",
    name: "Railgun Lance",
    tagline: "LONG: Ultra-fast sniper bolt",
    hpBonus: -4,
    speedBonus: -0.2,
    massBonus: 0.12,
    knockbackBonus: 1.36,
    damageBonus: 1.18,
    cooldown: 1.22,
    archetypeHint: "hamla",
  },
  plasma_repeater: {
    id: "plasma_repeater",
    name: "Plasma Repeater",
    tagline: "MED: Rapid-fire dual energy",
    hpBonus: 4,
    speedBonus: 0.6,
    massBonus: 0.04,
    knockbackBonus: 0.92,
    damageBonus: 0.95,
    cooldown: 0.38,
    archetypeHint: "tikau",
  },
  acid_lobber: {
    id: "acid_lobber",
    name: "Acid Lobber",
    tagline: "MED: Wide toxic splash blast",
    hpBonus: 10,
    speedBonus: -0.2,
    massBonus: 0.14,
    knockbackBonus: 1.12,
    damageBonus: 1.12,
    cooldown: 1.0,
    archetypeHint: "deewar",
  },
  shrapnel_shotgun: {
    id: "shrapnel_shotgun",
    name: "Shrapnel Scatter",
    tagline: "MED: 3-pellet spread cone",
    hpBonus: 8,
    speedBonus: 0.1,
    massBonus: 0.08,
    knockbackBonus: 1.22,
    damageBonus: 1.02,
    cooldown: 0.88,
    archetypeHint: "hamla",
  },
  charkha_flail: {
    id: "charkha_flail",
    name: "Charkha Flail",
    tagline: "Twin expanding wrecking chains!",
    hpBonus: 8,
    speedBonus: 0.1,
    massBonus: 0.14,
    knockbackBonus: 1.42,
    damageBonus: 1.16,
    cooldown: 0.86,
    archetypeHint: "hamla",
  },
  bhanwar_vortex: {
    id: "bhanwar_vortex",
    name: "Bhanwar Vortex",
    tagline: "MID: Gravity orb pulls bots & mines 2.2s!",
    hpBonus: 10,
    speedBonus: -0.1,
    massBonus: 0.12,
    knockbackBonus: 1.2,
    damageBonus: 1.1,
    cooldown: 1.45,
    archetypeHint: "tikau",
  },
  aghor_beam: {
    id: "aghor_beam",
    name: "Aghor Lance",
    tagline: "MID: Thermal beam ramps DPS 1× → 2.4×!",
    hpBonus: 2,
    speedBonus: 0.2,
    massBonus: 0.1,
    knockbackBonus: 1.0,
    damageBonus: 1.12,
    cooldown: 0.34,
    archetypeHint: "hamla",
  },
};

export const GARAGE_LIVERIES: Record<GarageId, GarageLivery> = {
  agni: {
    id: "agni",
    name: "AGNI",
    element: "Thermal",
    cost: 0,
    primary: "#ff5a36",
    secondary: "#242936",
    trim: "#ffb830",
    eye: "#fff07c",
  },
  bijli: {
    id: "bijli",
    name: "BIJLI",
    element: "Electric",
    cost: 0,
    primary: "#00c2ff",
    secondary: "#1e2738",
    trim: "#72efdd",
    eye: "#9bf6ff",
  },
  pawan: {
    id: "pawan",
    name: "PAWAN",
    element: "Aero",
    cost: 60,
    primary: "#1ed7a0",
    secondary: "#202c39",
    trim: "#f8f9fa",
    eye: "#b8fff0",
  },
  mitti: {
    id: "mitti",
    name: "MITTI",
    element: "Earth",
    cost: 90,
    primary: "#e09f3e",
    secondary: "#2d2621",
    trim: "#fff3b0",
    eye: "#ffdd57",
  },
  dhatu: {
    id: "dhatu",
    name: "DHATU",
    element: "Steel",
    cost: 0,
    primary: "#9aa5b1",
    secondary: "#1f2933",
    trim: "#f97316",
    eye: "#ff7b54",
  },
  kaal: {
    id: "kaal",
    name: "KAAL",
    element: "Stealth",
    cost: 0,
    primary: "#1e222b",
    secondary: "#0d1016",
    trim: "#ef4444",
    eye: "#ff3b30",
  },
  sona: {
    id: "sona",
    name: "SONA",
    element: "Royal",
    cost: 0,
    primary: "#d4a234",
    secondary: "#1b1710",
    trim: "#fff3b0",
    eye: "#ffd166",
  },
  neel: {
    id: "neel",
    name: "NEEL",
    element: "Cobalt",
    cost: 0,
    primary: "#2563eb",
    secondary: "#111c33",
    trim: "#38d9f5",
    eye: "#7ce8ff",
  },
  rang: {
    id: "rang",
    name: "RANG",
    element: "Jaipur",
    cost: 0,
    primary: "#db2777",
    secondary: "#231426",
    trim: "#fbbf24",
    eye: "#fde68a",
  },
  barf: {
    id: "barf",
    name: "BARF",
    element: "Arctic",
    cost: 0,
    primary: "#e2e8f0",
    secondary: "#334155",
    trim: "#06b6d4",
    eye: "#67e8f9",
  },
  rust: {
    id: "rust",
    name: "RUST",
    element: "Thar",
    cost: 0,
    primary: "#9a4b2a",
    secondary: "#2b1c15",
    trim: "#f59e0b",
    eye: "#ffb830",
  },
};

export const SKIN_PRINTS: Array<{ id: import("./types.js").SkinPrintId; name: string }> = [
  { id: "none", name: "FACTORY" },
  { id: "hazard", name: "HAZARD" },
  { id: "carbon", name: "CARBON" },
  { id: "camo", name: "CAMO" },
  { id: "mandala", name: "MANDALA" },
  { id: "tiger", name: "TIGER" },
];

export const SKIN_FINISHES: Array<{ id: import("./types.js").SkinFinishId; name: string; metalness: number; roughness: number; clearcoat: number }> = [
  { id: "metallic", name: "METALLIC", metalness: 0.72, roughness: 0.24, clearcoat: 1.0 },
  { id: "matte", name: "MATTE", metalness: 0.24, roughness: 0.8, clearcoat: 0.0 },
  { id: "chrome", name: "CHROME", metalness: 0.96, roughness: 0.09, clearcoat: 0.92 },
  { id: "anodized", name: "ANODIZED", metalness: 0.86, roughness: 0.34, clearcoat: 0.65 },
];

export const SIDE_PARTS: Array<{
  id: "none" | "side_skirts" | "spike_rails" | "blade_wings" | "taser_coils" | "grappler_hook" | "flame_jets" | "buzz_saws" | "smoke_canisters" | "oil_slick" | "emp_baffle";
  name: string;
  tagline: string;
  hpBonus: number;
  speedBonus: number;
}> = [
  { id: "none", name: "Stock Sides", tagline: "Lightweight open frame", hpBonus: 0, speedBonus: 0.4 },
  { id: "side_skirts", name: "Side Skirts", tagline: "Blocks flanking CRIT ×1.45!", hpBonus: 14, speedBonus: -0.2 },
  { id: "spike_rails", name: "Spike Rails", tagline: "Reflects 18% melee hits", hpBonus: 8, speedBonus: 0.0 },
  { id: "blade_wings", name: "Blade Wings", tagline: "+Speed & spin-grazing", hpBonus: 4, speedBonus: 0.9 },
  { id: "taser_coils", name: "Taser Coils", tagline: "[F] 7m lightning nova + 1.25s paralyze!", hpBonus: 6, speedBonus: 0.1 },
  { id: "grappler_hook", name: "Grappler Hook", tagline: "[F] 17m harpoon yank + 1.15s paralyze!", hpBonus: 8, speedBonus: 0.0 },
  { id: "flame_jets", name: "Flame Jets", tagline: "[F] 6.8m inferno blast + ignites oil!", hpBonus: 4, speedBonus: 0.3 },
  { id: "buzz_saws", name: "Mini Buzzsaws", tagline: "[F] Shred dash lunge + 5.4m slice", hpBonus: 6, speedBonus: -0.1 },
  { id: "smoke_canisters", name: "Smoke Canisters", tagline: "[F] 3.2s lock-breaker veil + dash back!", hpBonus: 6, speedBonus: 0.3 },
  { id: "oil_slick", name: "Oil Slick", tagline: "[F] -55% traction puddle (IGNITES w/ fire!)", hpBonus: 6, speedBonus: 0.2 },
  { id: "emp_baffle", name: "EMP Baffle", tagline: "[F] 1.2s dome deletes bolts & mines!", hpBonus: 10, speedBonus: -0.1 },
];

export const BACK_PARTS: Array<{
  id: "none" | "nitro_thrusters" | "tail_spike" | "reactive_shield" | "mine_layer" | "cryo_vent" | "shock_anchors";
  name: string;
  tagline: string;
  hpBonus: number;
  speedBonus: number;
}> = [
  { id: "none", name: "Stock Rear", tagline: "Clean rear profile", hpBonus: 0, speedBonus: 0.3 },
  { id: "nitro_thrusters", name: "Nitro Thrusters", tagline: "+Speed & stronger dash!", hpBonus: 0, speedBonus: 1.2 },
  { id: "tail_spike", name: "Tail Spike", tagline: "Punishes rear flankers", hpBonus: 10, speedBonus: 0.1 },
  { id: "reactive_shield", name: "Reactive Shield", tagline: "+24 HP rear armor", hpBonus: 24, speedBonus: -0.4 },
  { id: "mine_layer", name: "Mine Layer", tagline: "Drops mini-mine on Dash (5s CD)", hpBonus: 6, speedBonus: 0.1 },
  { id: "cryo_vent", name: "Cryo Vent", tagline: "Frost trail slows pursuers -24%", hpBonus: 4, speedBonus: 0.4 },
  { id: "shock_anchors", name: "Shock Anchors", tagline: "-52% knockback when braced + 12% ranged DMG", hpBonus: 18, speedBonus: -0.45 },
];

export const BODY_LIST = Object.values(BODY_PARTS);
export const FRONT_LIST = Object.values(FRONT_PARTS);
export const UPPER_LIST = Object.values(UPPER_PARTS);
export const LIVERY_LIST = Object.values(GARAGE_LIVERIES);

export type SignaturePower =
  | "bleed_shred"
  | "tusk_slam"
  | "vortex_spin"
  | "iron_guard"
  | "arc_chain"
  | "mega_knockback"
  | "rapid_drum"
  | "sky_launch"
  | "overheat_saw"
  | "armor_pierce"
  | "shock_stun"
  | "thorns_reflect"
  | "aero_boost"
  | "scrap_leech"
  | "thermal_burn"
  | "crit_uppercut"
  | "ring_graze"
  | "titan_crush"
  | "wind_push"
  | "turbo_drift";

export interface PresetBotDef {
  id: string;
  name: string;
  role: string;
  inspiration: string;
  power: SignaturePower;
  powerLabel: string;
  /** Unique physics & combat tuning override so EVERY bot plays differently! */
  speedMult: number;
  massMult: number;
  kbMult: number;
  dmgMult: number;
  loadout: BotLoadout;
}

/**
 * 20 pre-ready, playable combat robots — each with its own dedicated `.glb`,
 * UNIQUE signature passive power, and distinct driving/physics tuning!
 */
export const BOT_ROSTER_20: PresetBotDef[] = [
  { id: "baagh", name: "BAAGH", role: "Wedge Saw", inspiration: "Tiger striker", power: "bleed_shred", powerLabel: "Shred +20% DMG vs <60% HP", speedMult: 1.08, massMult: 0.96, kbMult: 1.05, dmgMult: 1.12, loadout: { body: "baagh", front: "phatak_wedge", upper: "aari_saw", garage: "agni" } },
  { id: "gajraj", name: "GAJRAJ", role: "Crusher Tank", inspiration: "Elephant juggernaut", power: "tusk_slam", powerLabel: "Heavy slam stuns 0.35s", speedMult: 0.88, massMult: 1.32, kbMult: 1.28, dmgMult: 1.08, loadout: { body: "gajraj", front: "daant_crusher", upper: "hathoda_hammer", garage: "mitti" } },
  { id: "mayura", name: "MAYURA", role: "Full-Body Shell", inspiration: "Peacock spinner", power: "vortex_spin", powerLabel: "+25% Charge/RPM gain", speedMult: 1.1, massMult: 1.0, kbMult: 1.14, dmgMult: 1.04, loadout: { body: "mayura", front: "phatak_wedge", upper: "chakri_bar", garage: "pawan" } },
  { id: "lohar", name: "LOHAR", role: "Blacksmith Rig", inspiration: "Balanced brawler", power: "iron_guard", powerLabel: "-18% incoming damage", speedMult: 0.98, massMult: 1.18, kbMult: 1.12, dmgMult: 1.02, loadout: { body: "lohar", front: "kawach_shield", upper: "hathoda_hammer", garage: "dhatu" } },
  { id: "bijli_x", name: "BIJLI-X", role: "Drum Rocket", inspiration: "Arc striker", power: "arc_chain", powerLabel: "Hits drain enemy RPM", speedMult: 1.12, massMult: 0.92, kbMult: 1.06, dmgMult: 1.08, loadout: { body: "mayura", front: "chakki_drum", upper: "agni_rocket", garage: "bijli" } },
  { id: "shaitan", name: "SHAITAN", role: "Bar Spinner", inspiration: "Tombstone archetype", power: "mega_knockback", powerLabel: "+40% knockback force", speedMult: 0.96, massMult: 1.06, kbMult: 1.4, dmgMult: 1.15, loadout: { body: "baagh", front: "phatak_wedge", upper: "chakri_bar", garage: "dhatu" } },
  { id: "rudra", name: "RUDRA", role: "Drum Brawler", inspiration: "Minotaur archetype", power: "rapid_drum", powerLabel: "Fast attack cooldown", speedMult: 1.04, massMult: 1.12, kbMult: 1.18, dmgMult: 1.06, loadout: { body: "gajraj", front: "chakki_drum", upper: "hathoda_hammer", garage: "agni" } },
  { id: "toofan", name: "TOOFAN", role: "Pneumatic Flipper", inspiration: "Hydra archetype", power: "sky_launch", powerLabel: "Launches foes sky-high!", speedMult: 1.16, massMult: 0.9, kbMult: 1.32, dmgMult: 0.96, loadout: { body: "baagh", front: "tala_flipper", upper: "agni_rocket", garage: "bijli" } },
  { id: "kaal", name: "KAAL", role: "Hammer-Saw", inspiration: "SawBlaze archetype", power: "overheat_saw", powerLabel: "Combo hits ramp +10% DMG", speedMult: 1.06, massMult: 1.02, kbMult: 1.08, dmgMult: 1.1, loadout: { body: "baagh", front: "tala_flipper", upper: "aari_saw", garage: "mitti" } },
  { id: "rakshasa", name: "RAKSHASA", role: "Hydraulic Jaw", inspiration: "Quantum archetype", power: "armor_pierce", powerLabel: "Ignores front shield BLOCK", speedMult: 1.0, massMult: 1.16, kbMult: 1.04, dmgMult: 1.18, loadout: { body: "gajraj", front: "daant_crusher", upper: "aari_saw", garage: "bijli" } },
  { id: "indra", name: "INDRA", role: "Thunder Hammer", inspiration: "Shatter archetype", power: "shock_stun", powerLabel: "Heavy hits zap 0.5s stun", speedMult: 0.95, massMult: 1.15, kbMult: 1.24, dmgMult: 1.1, loadout: { body: "lohar", front: "tala_flipper", upper: "hathoda_hammer", garage: "bijli" } },
  { id: "yodha", name: "YODHA", role: "Shield Wall", inspiration: "Defensive ram", power: "thorns_reflect", powerLabel: "Reflects 20% melee DMG", speedMult: 0.92, massMult: 1.28, kbMult: 1.22, dmgMult: 0.98, loadout: { body: "gajraj", front: "kawach_shield", upper: "chakri_bar", garage: "pawan" } },
  { id: "garuda_x", name: "GARUDA-X", role: "Aero Rocket", inspiration: "Swift interceptor", power: "aero_boost", powerLabel: "Fastest dash & air speed", speedMult: 1.2, massMult: 0.86, kbMult: 1.05, dmgMult: 1.02, loadout: { body: "mayura", front: "tala_flipper", upper: "agni_rocket", garage: "agni" } },
  { id: "kabadi", name: "KABADI", role: "Scrap Welder", inspiration: "Jugaad special", power: "scrap_leech", powerLabel: "Heals +3 HP per hit landed", speedMult: 1.0, massMult: 1.1, kbMult: 1.06, dmgMult: 1.02, loadout: { body: "lohar", front: "daant_crusher", upper: "aari_saw", garage: "mitti" } },
  { id: "agni_v", name: "AGNI-V", role: "Thermal Bar", inspiration: "BloodSport archetype", power: "thermal_burn", powerLabel: "Crits deal +25% bonus DMG", speedMult: 1.04, massMult: 1.06, kbMult: 1.26, dmgMult: 1.12, loadout: { body: "mayura", front: "phatak_wedge", upper: "chakri_bar", garage: "agni" } },
  { id: "vajra", name: "VAJRA", role: "Heavy Drum", inspiration: "End Game archetype", power: "crit_uppercut", powerLabel: "Huge vertical launch hits", speedMult: 1.06, massMult: 1.08, kbMult: 1.3, dmgMult: 1.12, loadout: { body: "baagh", front: "chakki_drum", upper: "chakri_bar", garage: "dhatu" } },
  { id: "chakra", name: "CHAKRA", role: "Ring Shredder", inspiration: "Full-body disc", power: "ring_graze", powerLabel: "+20% collision ram force", speedMult: 1.1, massMult: 0.98, kbMult: 1.2, dmgMult: 1.08, loadout: { body: "mayura", front: "chakki_drum", upper: "aari_saw", garage: "bijli" } },
  { id: "bheem", name: "BHEEM", role: "Titan Sledge", inspiration: "Heavy tank", power: "titan_crush", powerLabel: "Highest mass & wall slam", speedMult: 0.86, massMult: 1.42, kbMult: 1.36, dmgMult: 1.14, loadout: { body: "gajraj", front: "kawach_shield", upper: "hathoda_hammer", garage: "dhatu" } },
  { id: "marut", name: "MARUT", role: "Wind Flipper", inspiration: "Bronco archetype", power: "wind_push", powerLabel: "Extra flip toss height", speedMult: 1.08, massMult: 1.0, kbMult: 1.34, dmgMult: 1.0, loadout: { body: "lohar", front: "tala_flipper", upper: "chakri_bar", garage: "pawan" } },
  { id: "tez", name: "TEZ", role: "Razor Wedge", inspiration: "Speed rusher", power: "turbo_drift", powerLabel: "Top speed & tight grip", speedMult: 1.24, massMult: 0.84, kbMult: 1.02, dmgMult: 1.04, loadout: { body: "baagh", front: "phatak_wedge", upper: "agni_rocket", garage: "pawan" } },
];

export const BOT_ROSTER_MAP: Record<string, PresetBotDef> = Object.fromEntries(
  BOT_ROSTER_20.map((b) => [b.id, b])
);

export const AI_PRESETS: Array<{ name: string; loadout: BotLoadout }> = BOT_ROSTER_20.map((b) => ({
  name: b.name,
  loadout: { ...b.loadout, presetId: b.id },
}));

export function computeStats(loadout: BotLoadout): ComputedStats {
  const body = BODY_PARTS[loadout.body];
  const front = FRONT_PARTS[loadout.front];
  const upper = UPPER_PARTS[loadout.upper];
  const cw = loadout.upper === "byow_custom" ? loadout.customWeapon : undefined;

  const preset = loadout.presetId ? BOT_ROSTER_MAP[loadout.presetId] : undefined;
  const maxHp = Math.round(body.hpBonus + front.hpBonus + (cw ? cw.hpBonus : upper.hpBonus));
  const speed = +((body.speedBonus + front.speedBonus + upper.speedBonus) * (preset?.speedMult ?? 1)).toFixed(2);
  const mass = +((body.massBonus + front.massBonus + (cw ? cw.massBonus : upper.massBonus)) * (preset?.massMult ?? 1)).toFixed(2);
  const knockback = +(body.knockbackBonus * front.knockbackBonus * (cw ? cw.knockbackMult : upper.knockbackBonus) * (preset?.kbMult ?? 1)).toFixed(2);
  const damage = +(body.damageBonus * front.damageBonus * (cw ? cw.damageMult : upper.damageBonus) * (preset?.dmgMult ?? 1)).toFixed(2);
  const accel = +(28 / Math.max(0.85, mass)).toFixed(2);
  const chargeGain = +((1.05 + (front.archetypeHint === "tikau" ? 0.15 : 0)) * (preset?.power === "vortex_spin" ? 1.25 : 1)).toFixed(2);

  let archetype: ArchetypeId = "jugaad";
  if (front.archetypeHint === upper.archetypeHint) {
    archetype = front.archetypeHint;
  } else if (mass >= 1.45) {
    archetype = "deewar";
  } else if (speed >= 12.8) {
    archetype = "hamla";
  }

  return { maxHp, speed, accel, mass, knockback, damage, chargeGain, archetype };
}

export const STRINGS = {
  en: {
    tagline: "7 Unique Stadiums • 4-Bot Physics Knockout • Burst KO & Wall Slam",
    launchHint: "HIT SPACE / CLICK IN GOLD ZONE!",
    perfect: "OVERCLOCK! CHALA!",
    good: "GOOD LAUNCH!",
    ringOut: "RING OUT!",
    burstKo: "BURST KO!",
    drainKo: "KO!",
    clutch: "CLUTCH!",
    overdrive: "OVERDRIVE!",
    emp: "EMP!",
    patch: "+28 HP",
    victory: "VICTORY!",
    defeat: "KNOCKED OUT!",
  },
  hi: {
    tagline: "7 Unique Stadiums • 4-Bot Jugaad Fight • Burst KO & Wall Slam",
    launchHint: "GOLD ZONE MEIN SPACE / CLICK DABAO!",
    perfect: "EKDUM KADAK! CHALA!",
    good: "BADHIYA START!",
    ringOut: "BAHAR PHENK DIYA!",
    burstKo: "DHAMAKA BURST KO!",
    drainKo: "KHATAM!",
    clutch: "AKHIRI JOSH!",
    overdrive: "OVERDRIVE!",
    emp: "BIJLI SHOCK!",
    patch: "JUGAAD +28 HP",
    victory: "JEET GAYE!",
    defeat: "HAAR GAYE!",
  },
} as const;

