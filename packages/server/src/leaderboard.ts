import fs from "node:fs";
import path from "node:path";
import type { LeaderboardEntry } from "../../shared/src/index.js";

const DATA_FILE = path.resolve(process.env.LEADERBOARD_FILE || path.join(process.cwd(), "daily_leaderboard.json"));

function readAll(): LeaderboardEntry[] {
  try {
    if (!fs.existsSync(DATA_FILE)) return [];
    const raw = fs.readFileSync(DATA_FILE, "utf-8");
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeAll(entries: LeaderboardEntry[]): void {
  try {
    fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
    fs.writeFileSync(DATA_FILE, JSON.stringify(entries, null, 2), "utf-8");
  } catch {
    // non-fatal on read-only host
  }
}

export function getLeaderboardForDate(dateKey: string, limit = 20): LeaderboardEntry[] {
  return readAll()
    .filter((e) => e.dateKey === dateKey)
    .sort((a, b) => b.score - a.score || b.eliminations - a.eliminations || a.timeSeconds - b.timeSeconds)
    .slice(0, limit);
}

export function submitDailyScore(entry: Omit<LeaderboardEntry, "recordedAt">): LeaderboardEntry[] {
  const safeScore = Math.max(0, Math.min(10000, Math.round(entry.score)));
  const safeName = String(entry.name || "PILOT").replace(/[^\w\s-]/g, "").slice(0, 16) || "PILOT";
  const all = readAll();
  const next: LeaderboardEntry = {
    playerId: String(entry.playerId || "guest").slice(0, 48),
    name: safeName,
    score: safeScore,
    eliminations: Math.max(0, Math.min(10, Math.round(entry.eliminations))),
    timeSeconds: Math.max(0, Math.min(300, Math.round(entry.timeSeconds))),
    dateKey: entry.dateKey,
    recordedAt: new Date().toISOString(),
  };

  // Keep best entry per player per day
  const existingIdx = all.findIndex((e) => e.dateKey === next.dateKey && e.playerId === next.playerId);
  if (existingIdx >= 0) {
    if (next.score > all[existingIdx].score) {
      all[existingIdx] = next;
    }
  } else {
    all.push(next);
  }
  writeAll(all);
  return getLeaderboardForDate(next.dateKey);
}
