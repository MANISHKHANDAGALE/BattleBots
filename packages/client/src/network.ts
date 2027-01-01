import { Client, type Room } from "colyseus.js";
import type {
  ArenaId,
  ArenaSize,
  BotInput,
  BotLoadout,
  DailyChallengeSpec,
  FeedbackEvent,
  LeaderboardEntry,
  QuantizedSnapshot,
  SimulationState,
} from "@jugaad-wars/shared";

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

export interface RematchStateInfo {
  votes: number;
  total: number;
  voters: string[];
}

export interface PeerStatusInfo {
  name: string;
  status: "reconnecting" | "reconnected" | "left";
  graceSec?: number;
}

export interface SnapshotPayload {
  delta?: QuantizedSnapshot;
  state?: SimulationState;
  events: FeedbackEvent[];
  lastAckedSeq: number;
}

export interface OnlineCallbacks {
  onLobby?: (info: LobbyInfo) => void;
  onMatchStart?: (payload: {
    inviteCode: string;
    state: SimulationState;
    assignments: Array<{ sessionId: string; botId: string }>;
  }) => void;
  onSnapshot?: (payload: SnapshotPayload) => void;
  onPing?: (rttMs: number) => void;
  onRematchState?: (info: RematchStateInfo) => void;
  onPeerStatus?: (info: PeerStatusInfo) => void;
  onReconnecting?: (attempt: number) => void;
  onDisconnect?: () => void;
}

/**
 * Live Colyseus multiplayer client connector + Daily Leaderboard REST client.
 * - Supports quantized tuple snapshots + seq-tagged pending input buffer for prediction replay.
 * - Lightweight 2s ping/pong RTT tracker, 15s-grace auto-reconnect, and online rematch voting.
 */
export class NetworkClient {
  private client: Client | null = null;
  private room: Room | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private intentionalLeave = false;
  private reconnecting = false;
  private lastToken: string | null = null;
  public inviteCode: string | null = null;
  public sessionId: string | null = null;
  public connected = false;
  public rttMs: number | null = null;
  public lastAckedSeq = 0;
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

  private startPingLoop(): void {
    this.stopPingLoop();
    const sendPing = () => {
      if (this.room && this.connected) {
        this.room.send("ping", { t: performance.now() });
      }
    };
    sendPing();
    this.pingTimer = setInterval(sendPing, 2000);
  }

  private stopPingLoop(): void {
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  private attachRoomHandlers(room: Room, cb: OnlineCallbacks): void {
    this.room = room;
    this.sessionId = room.sessionId;
    this.lastToken = room.reconnectionToken || this.lastToken;
    this.connected = true;
    this.startPingLoop();

    room.onMessage("pong", (payload: { t?: number }) => {
      if (typeof payload?.t !== "number") return;
      const sample = Math.max(0, Math.round(performance.now() - payload.t));
      this.rttMs = this.rttMs === null ? sample : Math.round(this.rttMs * 0.5 + sample * 0.5);
      cb.onPing?.(this.rttMs);
    });

    room.onMessage("lobby", (info) => {
      this.inviteCode = info.inviteCode;
      cb.onLobby?.(info);
    });

    room.onMessage("match_start", (payload) => {
      this.inviteCode = payload.inviteCode;
      this.nextInputSeq = 1;
      this.lastAckedSeq = 0;
      this.pendingInputs.length = 0;
      cb.onMatchStart?.(payload);
    });

    room.onMessage("snapshot", (payload) => {
      const ack = typeof payload?.a === "number" ? payload.a : typeof payload?.lastAckedSeq === "number" ? payload.lastAckedSeq : 0;
      if (ack > 0) this.ackInput(ack);
      cb.onSnapshot?.({
        delta: payload?.d,
        state: payload?.state,
        events: Array.isArray(payload?.e) ? payload.e : Array.isArray(payload?.events) ? payload.events : [],
        lastAckedSeq: ack,
      });
    });

    room.onMessage("rematch_state", (info: RematchStateInfo) => {
      cb.onRematchState?.(info);
    });

    room.onMessage("peer_status", (info: PeerStatusInfo) => {
      cb.onPeerStatus?.(info);
    });

    room.onLeave((code) => {
      this.stopPingLoop();
      this.connected = false;
      this.room = null;
      if (this.intentionalLeave || code === 1000 || !this.lastToken || !this.client || this.reconnecting) {
        cb.onDisconnect?.();
        return;
      }
      void this.tryReconnect(cb);
    });
  }

  private async tryReconnect(cb: OnlineCallbacks): Promise<void> {
    if (!this.client || !this.lastToken) {
      cb.onDisconnect?.();
      return;
    }
    this.reconnecting = true;
    const delays = [800, 1800, 3000];
    for (let i = 0; i < delays.length; i++) {
      if (this.intentionalLeave) {
        this.reconnecting = false;
        return;
      }
      cb.onReconnecting?.(i + 1);
      await new Promise((r) => setTimeout(r, delays[i]));
      if (this.intentionalLeave || !this.client || !this.lastToken) break;
      try {
        const room = await this.client.reconnect(this.lastToken);
        this.reconnecting = false;
        this.attachRoomHandlers(room, cb);
        return;
      } catch {
        // retry next backoff
      }
    }
    this.reconnecting = false;
    this.lastToken = null;
    cb.onDisconnect?.();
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
    this.intentionalLeave = false;
    try {
      this.client = new Client(this.getWsUrl());
      const normalizedCode = mode === "private" ? (inviteCode || "JUG7").toUpperCase() : "";
      const joinOpts = { mode, name, loadout, arenaId, arenaSize, inviteCode: normalizedCode };
      const room = await this.client.joinOrCreate("arena", joinOpts);
      this.attachRoomHandlers(room, cb);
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
    this.lastAckedSeq = Math.max(this.lastAckedSeq, lastAckedSeq);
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
    this.intentionalLeave = true;
    this.reconnecting = false;
    this.stopPingLoop();
    this.pendingInputs.length = 0;
    this.nextInputSeq = 1;
    this.lastAckedSeq = 0;
    this.rttMs = null;
    this.lastToken = null;
    if (this.room) {
      this.room.leave(true).catch(() => {});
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
