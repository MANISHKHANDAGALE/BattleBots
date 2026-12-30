import type { ArenaId, RemoteConfig } from "./types.js";

export interface ArenaMeta {
  id: ArenaId;
  name: string;
  short: string;
  terrain: string;
  frictionMult: number;
}

export const ARENA_LIST: ArenaMeta[] = [
  { id: "mumbai_dockyard", name: "MUMBAI DOCKYARD", short: "MUMBAI", terrain: "Steel Deck", frictionMult: 1.0 },
  { id: "thar_scraplands", name: "THAR SCRAPLANDS", short: "THAR", terrain: "Desert Sand", frictionMult: 0.92 },
  { id: "jaipur_stepwell", name: "JAIPUR STEPWELL", short: "JAIPUR", terrain: "Carved Sandstone", frictionMult: 1.04 },
  { id: "hyderabad_neon", name: "HYDERABAD NEON", short: "HYD NEON", terrain: "Cyber Slate", frictionMult: 1.08 },
  { id: "ladakh_glacier", name: "LADAKH GLACIER", short: "LADAKH", terrain: "Glacial Ice", frictionMult: 0.72 },
  { id: "sundarbans_mud", name: "SUNDARBANS MUD", short: "SUNDAR", terrain: "Wet Jungle Mud", frictionMult: 1.18 },
  { id: "varanasi_ghat", name: "VARANASI GHAT", short: "VARANASI", terrain: "Festival Stone", frictionMult: 1.0 },
];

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
  burstHpThreshold: 0.3, // below 30% HP, a heavy hit can trigger Jugaad Burst KO
  burstHitDamage: 15,
  clutchHpThreshold: 0.25,
  padSpawnInterval: 7.5,
  craneCooldown: 10.0,
  fixedDt: 1 / 60,
};

