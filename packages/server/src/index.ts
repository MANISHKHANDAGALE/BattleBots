import http from "node:http";
import express from "express";
import cors from "cors";
import { Server } from "@colyseus/core";
import { WebSocketTransport } from "@colyseus/ws-transport";
import { getDailyChallenge, getTodayDateKey } from "../../shared/src/index.js";
import { JugaadArenaRoom } from "./arenaRoom.js";
import { getLeaderboardForDate, submitDailyScore } from "./leaderboard.js";

const PORT = Number(process.env.PORT || 2567);

const app = express();
app.use(cors());
app.use(express.json());

app.get("/health", (_req, res) => {
  res.json({ ok: true, service: "battlebots-server", timestamp: new Date().toISOString() });
});

app.get("/api/daily-challenge", (_req, res) => {
  const challenge = getDailyChallenge(getTodayDateKey());
  const leaderboard = getLeaderboardForDate(challenge.dateKey, 20);
  res.json({ challenge, leaderboard });
});

app.post("/api/daily-leaderboard", (req, res) => {
  const dateKey = getTodayDateKey();
  const body = req.body ?? {};
  const leaderboard = submitDailyScore({
    playerId: String(body.playerId || "guest"),
    name: String(body.name || "PILOT"),
    score: Number(body.score) || 0,
    eliminations: Number(body.eliminations) || 0,
    timeSeconds: Number(body.timeSeconds) || 0,
    dateKey,
  });
  res.json({ dateKey, leaderboard });
});

const httpServer = http.createServer(app);
const gameServer = new Server({
  transport: new WebSocketTransport({ server: httpServer }),
});

gameServer.define("arena", JugaadArenaRoom).filterBy(["mode", "inviteCode"]);

httpServer.listen(PORT, () => {
  console.log(`[battlebots] Colyseus server listening on ws://localhost:${PORT}`);
  console.log(`[battlebots] Daily challenge API: http://localhost:${PORT}/api/daily-challenge`);
});
