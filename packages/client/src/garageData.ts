import type { BotLoadout } from "@jugaad-wars/shared";

/**
 * Garage filter sets, preview thumbnails, and quick archetype definitions.
 * Extracted from main.ts to keep the game loop & rendering shell leaner.
 */
export const CLEAN_BLOODSHOT_BODIES = new Set<string>([
  "lohar", "baagh", "gajraj", "mayura", "toofan", "indra", "hawa", "kankal", "garam", "pankh",
]);

export const CLEAN_BLOODSHOT_FRONTS = new Set<string>([
  "phatak_wedge", "chakki_drum", "kawach_shield", "tala_flipper",
  "daant_crusher", "tesla_ram", "spike_forks", "twin_blasters",
  "flame_plow", "chumbak_maw", "bouncer_bumper", "hawa_cannon", "kanta_net",
]);

export const CLEAN_BLOODSHOT_UPPERS = new Set<string>([
  "aari_saw", "hathoda_hammer", "chakri_bar", "charkha_flail",
  "vajra_mortar", "railgun_lance", "byow_custom", "bhanwar_vortex", "aghor_beam",
]);

export const CLEAN_BLOODSHOT_SIDES = new Set<string>([
  "none", "side_skirts", "spike_rails", "blade_wings", "taser_coils",
  "grappler_hook", "flame_jets", "smoke_canisters", "oil_slick", "emp_baffle",
]);

export const BODY_PREVIEW_IMG: Record<string, string> = {
  lohar: "./assets/previews/heroes/lohar.webp",
  baagh: "./assets/previews/robowars/baagh.webp",
  gajraj: "./assets/previews/heroes/gajraj.webp",
  mayura: "./assets/previews/heroes/mayura.webp",
  toofan: "./assets/previews/heroes/toofan.webp",
  indra: "./assets/previews/heroes/indra.webp",
  hawa: "./assets/previews/heroes/hawa.webp",
  kankal: "./assets/previews/heroes/kankal.webp",
  garam: "./assets/previews/heroes/garam.webp",
  pankh: "./assets/previews/heroes/pankh.webp",
};

export const QUICK_ARCHETYPES: Record<string, Partial<BotLoadout>> = {
  brawler: { body: "lohar", front: "chakki_drum", upper: "hathoda_hammer", side: "side_skirts", back: "reactive_shield" },
  sniper: { body: "mayura", front: "twin_blasters", upper: "railgun_lance", side: "taser_coils", back: "reactive_shield" },
  flipper: { body: "gajraj", front: "tala_flipper", upper: "vajra_mortar", side: "spike_rails", back: "nitro_thrusters" },
  flanker: { body: "toofan", front: "spike_forks", upper: "aari_saw", side: "blade_wings", back: "nitro_thrusters" },
};
