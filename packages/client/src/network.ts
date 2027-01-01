import { Client, type Room } from "colyseus.js";
import type {
  ArenaId,
  ArenaSize,
  BotInput,
  BotLoadout,
  DailyChallengeSpec,
  FeedbackEvent,
  LeaderboardEntry,
  SimulationState,
} from "@jugaad-wars/shared";

const DEFAULT_WS_URL = "ws://localhost:2567";
const DEFAULT_HTTP_URL = "http://localhost:2567";

export interface LobbyPlayerInfo {
  sessionId: string;
  name: string;
  body: string;
  ready: boolean;
  isHost: boolean;
}

export interface LobbyInfo {
  inviteCode: string;
  mode?: "quick" | "private";
  arenaId?: ArenaId;
  arenaSize?: ArenaSize;
  playerCount: number;
  maxPlayers: number;
  players?: LobbyPlayerInfo[];
}

export interface OnlineCallbacks {
  onLobby?: (info: LobbyInfo) => void;
  onMatchStart?: (payload: {
    inviteCode: string;
    state: SimulationState;
    assignments: Array<{ sessionId: string; botId: string }>;
  }) => void;
  onSnapshot?: (payload: { state: SimulationState; events: FeedbackEvent[] }) => void;
  onDisconnect?: () => void;
}

/**
 * Live Colyseus multiplayer client connector + Daily Leaderboard REST client.
 * Gracefully returns null/empty when the local game server isn't running so
 * CrazyGames / offline play never errors out.
 */
export class NetworkClient {
  private client: Client | null = null;
  private room: Room | null = null;
  public inviteCode: string | null = null;
  public sessionId: string | null = null;
  public connected = false;
  private nextInputSeq = 1;
  private pendingInputs: Array<{ seq: number; input: BotInput; ts: number }> = [];

  private isLocalOrLan(host: string): boolean {
    return (
      host === "localhost" ||
      host === "127.0.0.1" ||
      host.startsWith("192.168.") ||
      host.startsWith("10.") ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    );
  }

  private getWsUrl(): string {
    const envUrl = (import.meta as unknown as { env?: { VITE_SERVER_URL?: string } }).env?.VITE_SERVER_URL;
    if (envUrl) {
      return envUrl.replace(/^http/, "ws").replace(/\/+$/, "");
    }
    const host = window.location.hostname;
    if (this.isLocalOrLan(host)) return `ws://${host}:2567`;
    return `wss://${host}`;
  }

  private getHttpUrl(): string {
    const envUrl = (import.meta as unknown as { env?: { VITE_SERVER_URL?: string } }).env?.VITE_SERVER_URL;
    if (envUrl) {
      return envUrl.replace(/^ws/, "http").replace(/\/+$/, "");
    }
    const host = window.location.hostname;
    if (this.isLocalOrLan(host)) return `http://${host}:2567`;
    return `https://${host}`;
  }

  public async connectArena(
    mode: "quick" | "private",
    name: string,
    loadout: BotLoadout,
    inviteCode: string | undefined,
    cb: OnlineCallbacks,
    arenaId?: ArenaId,
    arenaSize?: ArenaSize
  ): Promise<boolean> {
    this.disconnect();
    try {
      this.client = new Client(this.getWsUrl());
      const normalizedCode = mode === "private" ? (inviteCode || "JUG7").toUpperCase() : "";
      const joinOpts = { mode, name, loadout, arenaId, arenaSize, inviteCode: normalizedCode };
      const room = await this.client.joinOrCreate("arena", joinOpts);

      this.room = room;
      this.sessionId = room.sessionId;
      this.connected = true;

      room.onMessage("lobby", (info) => {
        this.inviteCode = info.inviteCode;
        cb.onLobby?.(info);
      });
      room.onMessage("match_start", (payload) => {
        this.inviteCode = payload.inviteCode;
        this.nextInputSeq = 1;
        this.pendingInputs.length = 0;
        cb.onMatchStart?.(payload);
      });
      room.onMessage("snapshot", (payload) => {
        if (typeof payload?.lastAckedSeq === "number") {
          this.ackInput(payload.lastAckedSeq);
        }
        cb.onSnapshot?.(payload);
      });
      room.onLeave(() => {
        this.connected = false;
        this.room = null;
        cb.onDisconnect?.();
      });
      return true;
    } catch {
      this.connected = false;
      this.room = null;
      return false;
    }
  }

  public sendInput(input: BotInput): number {
    const seq = this.nextInputSeq++;
    this.pendingInputs.push({ seq, input, ts: performance.now() });
    if (this.pendingInputs.length > 60) {
      this.pendingInputs.shift();
    }
    if (this.room && this.connected) {
      this.room.send("input", { ...input, seq });
    }
    return seq;
  }

  public ackInput(lastAckedSeq: number): void {
    while (this.pendingInputs.length > 0 && this.pendingInputs[0].seq <= lastAckedSeq) {
      this.pendingInputs.shift();
    }
  }

  public getPendingInputs(): ReadonlyArray<{ seq: number; input: BotInput; ts: number }> {
    return this.pendingInputs;
  }

  public startNow(): void {
    if (this.room && this.connected) {
      this.room.send("start_now");
    }
  }

  public toggleReady(): void {
    if (this.room && this.connected) {
      this.room.send("toggle_ready");
    }
  }

  public sendRematch(): void {
    if (this.room && this.connected) {
      this.room.send("rematch");
    }
  }

  public disconnect(): void {
    this.pendingInputs.length = 0;
    this.nextInputSeq = 1;
    if (this.room) {
      this.room.leave().catch(() => {});
      this.room = null;
    }
    this.sessionId = null;
    this.connected = false;
    this.inviteCode = null;
  }

  public async fetchDailyLeaderboard(): Promise<{ challenge?: DailyChallengeSpec; leaderboard: LeaderboardEntry[] }> {
    try {
      const res = await fetch(`${this.getHttpUrl()}/api/daily-challenge`, { method: "GET" });
      if (!res.ok) return { leaderboard: [] };
      const data = await res.json();
      return {
        challenge: data.challenge,
        leaderboard: Array.isArray(data.leaderboard) ? data.leaderboard : [],
      };
    } catch {
      return { leaderboard: [] };
    }
  }

  public async submitDailyScore(payload: {
    playerId: string;
    name: string;
    score: number;
    eliminations: number;
    timeSeconds: number;
  }): Promise<LeaderboardEntry[]> {
    try {
      const res = await fetch(`${this.getHttpUrl()}/api/daily-leaderboard`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) return [];
      const data = await res.json();
      return Array.isArray(data.leaderboard) ? data.leaderboard : [];
    } catch {
      return [];
    }
  }
}

export const network = new NetworkClient();

