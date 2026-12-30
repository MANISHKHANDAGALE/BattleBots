import { FRONT_LIST, LIVERY_LIST, UPPER_LIST } from "./catalog.js";
import type { BotLoadout, FrontId, GarageId, UpperId } from "./types.js";

export interface DailyChallengeSpec {
  dateKey: string; // YYYY-MM-DD UTC
  title: string;
  loadout: BotLoadout;
  modifierLabel: string;
  bowlGravityMult: number;
  damageMult: number;
}

export interface LeaderboardEntry {
  playerId: string;
  name: string;
  score: number;
  eliminations: number;
  timeSeconds: number;
  dateKey: string;
  recordedAt: string;
}

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

const MODIFIERS = [
  { label: "HIGH GRAVITY BOWL (+35% Pull)", bowlGravityMult: 1.35, damageMult: 1.0 },
  { label: "GLASS CANNON (+30% Damage)", bowlGravityMult: 1.0, damageMult: 1.3 },
  { label: "TURBO CLASH (+20% Pull, +15% DMG)", bowlGravityMult: 1.2, damageMult: 1.15 },
];

export function getTodayDateKey(now = new Date()): string {
  return now.toISOString().slice(0, 10);
}

export function getDailyChallenge(dateKey = getTodayDateKey()): DailyChallengeSpec {
  const seed = hashString(`jugaad-wars-daily:${dateKey}`);
  const front = FRONT_LIST[seed % FRONT_LIST.length];
  const upper = UPPER_LIST[Math.floor(seed / 7) % UPPER_LIST.length];
  const garage = LIVERY_LIST[Math.floor(seed / 31) % LIVERY_LIST.length];
  const mod = MODIFIERS[Math.floor(seed / 97) % MODIFIERS.length];

  return {
    dateKey,
    title: `DAILY #${seed % 900 + 100}: ${garage.name} ${front.name.split(" ")[0].toUpperCase()}`,
    loadout: {
      body: "lohar",
      front: front.id as FrontId,
      upper: upper.id as UpperId,
      garage: garage.id as GarageId,
    },
    modifierLabel: mod.label,
    bowlGravityMult: mod.bowlGravityMult,
    damageMult: mod.damageMult,
  };
}
