import { Room, type Client } from "@colyseus/core";
import {
  ARENA_LIST,
  DEFAULT_REMOTE_CONFIG,
  attemptLaunch,
  computeStats,
  createMatchState,
  encodeSnapshot,
  sanitizeBotInput,
  sanitizeLoadout,
  stepSimulation,
  type ArenaId,
  type ArenaSize,
  type BotInput,
  type BotLoadout,
  type FeedbackEvent,
  type SimulationState,
} from "../../shared/src/index.js";

interface JoinOptions {
  name?: string;
  loadout?: BotLoadout;
  inviteCode?: string;
  arenaId?: ArenaId;
  arenaSize?: ArenaSize;
  mode?: "quick" | "private";
}

interface ConnectedPlayer {
  sessionId: string;
  name: string;
  loadout: BotLoadout;
  botId: string | null;
  latestInput: BotInput;
  lastSeq: number;
  ready: boolean;
  connected: boolean;
  inputWindowStart: number;
  inputWindowCount: number;
}

const VALID_ARENA_IDS = new Set<string>(ARENA_LIST.map((a) => a.id));
const MAX_INPUTS_PER_SEC = 45;
const RECONNECT_GRACE_SEC = 15;

const EMPTY_INPUT: BotInput = {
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

const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function generateInviteCode(): string {
  let code = "";
  for (let i = 0; i < 4; i++) {
    code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  }
  return code;
}

/**
 * Server-authoritative humans-only Knockout room (Colyseus).
 * - Static match data sent once on `match_start`; quantized tuple snapshots sent at 30 Hz.
 * - Strict loadout sanitization, input clamping, and 45 msg/s rate limiting per socket.
 * - 15s reconnect grace window on mid-match drops + unanimous rematch voting.
 */
export class JugaadArenaRoom extends Room {
  public maxClients = 4;
  private players = new Map<string, ConnectedPlayer>();
  private rematchVotes = new Set<string>();
  private sim: SimulationState | null = null;
  private inviteCode = "";
  private mode: "quick" | "private" = "quick";
  private arenaId: ArenaId = "mumbai_dockyard";
  private arenaSize: ArenaSize = "standard";
  private matchStarted = false;
  private simInterval: ReturnType<typeof setInterval> | null = null;

  public onCreate(options: JoinOptions): void {
    this.mode = options.mode === "private" ? "private" : "quick";
    if (typeof options.arenaId === "string" && VALID_ARENA_IDS.has(options.arenaId)) {
      this.arenaId = options.arenaId as ArenaId;
    }
    if (options.arenaSize === "compact" || options.arenaSize === "standard" || options.arenaSize === "colossal") {
      this.arenaSize = options.arenaSize;
    }
    const cleanCode = String(options.inviteCode ?? "")
      .replace(/[^A-Za-z0-9]/g, "")
      .toUpperCase()
      .slice(0, 6);
    this.inviteCode = cleanCode || generateInviteCode();
    this.setMetadata({
      mode: this.mode,
      inviteCode: this.inviteCode,
      started: false,
    });

    this.onMessage("ping", (client, payload: { t?: number }) => {
      client.send("pong", { t: typeof payload?.t === "number" ? payload.t : Date.now() });
    });

    this.onMessage("input", (client, raw: Partial<BotInput> & { seq?: number }) => {
      const p = this.players.get(client.sessionId);
      if (!p) return;

      // Per-socket sliding 1-second rate limiter (<= 45 inputs/sec)
      const now = Date.now();
      if (now - p.inputWindowStart >= 1000) {
        p.inputWindowStart = now;
        p.inputWindowCount = 0;
      }
      if (++p.inputWindowCount > MAX_INPUTS_PER_SEC) return;

      if (typeof raw?.seq === "number" && Number.isFinite(raw.seq) && raw.seq > p.lastSeq) {
        p.lastSeq = Math.floor(raw.seq);
      }
      p.latestInput = sanitizeBotInput(raw);
    });

    this.onMessage("launch_tap", () => {
      if (!this.sim || this.sim.phase !== "launch") return;
      const events: FeedbackEvent[] = [];
      attemptLaunch(this.sim, events);
      this.broadcast("events", events);
    });

    this.onMessage("toggle_ready", (client) => {
      const p = this.players.get(client.sessionId);
      if (!p || this.matchStarted) return;
      p.ready = !p.ready;
      this.broadcastLobbyState();
    });

    this.onMessage("start_now", (client) => {
      const host = Array.from(this.players.values())[0];
      if (!host || host.sessionId !== client.sessionId) return;
      if (!this.matchStarted && this.players.size >= 2) this.startMatch();
    });

    this.onMessage("rematch", (client) => {
      if (!this.sim || this.sim.phase !== "gameover") return;
      if (!this.players.has(client.sessionId)) return;
      this.rematchVotes.add(client.sessionId);
      this.broadcastRematchState();

      if (this.rematchVotes.size >= this.players.size && this.players.size >= 2) {
        this.rematchVotes.clear();
        if (this.simInterval) {
          clearInterval(this.simInterval);
          this.simInterval = null;
        }
        this.matchStarted = false;
        this.startMatch();
      }
    });
  }

  public onJoin(client: Client, options: JoinOptions): void {
    const rawName = String(options.name || "PILOT").replace(/[^\w\s-]/g, "").trim().slice(0, 14) || "PILOT";
    const existing = new Set(Array.from(this.players.values()).map((p) => p.name.toUpperCase()));
    let safeName = rawName.toUpperCase();
    let suffix = 2;
    while (existing.has(safeName)) {
      safeName = `${rawName.toUpperCase().slice(0, 11)}-${suffix}`;
      suffix++;
    }
    const loadout = sanitizeLoadout(options.loadout);
    this.players.set(client.sessionId, {
      sessionId: client.sessionId,
      name: safeName,
      loadout,
      botId: null,
      latestInput: { ...EMPTY_INPUT },
      lastSeq: 0,
      ready: this.players.size === 0,
      connected: true,
      inputWindowStart: Date.now(),
      inputWindowCount: 0,
    });

    this.broadcastLobbyState();

    if (this.players.size >= this.maxClients && !this.matchStarted) {
      this.startMatch();
    }
  }

  public async onLeave(client: Client, consented?: boolean): Promise<void> {
    const player = this.players.get(client.sessionId);
    if (!player) return;

    // Mid-match unexpected disconnect: hold seat for 15s (mobile Wi-Fi / tab blip grace!)
    if (!consented && this.matchStarted && this.sim && this.sim.phase !== "gameover") {
      player.connected = false;
      player.latestInput = { ...EMPTY_INPUT };
      this.broadcast("peer_status", { name: player.name, status: "reconnecting", graceSec: RECONNECT_GRACE_SEC });
      try {
        const reconnected = await this.allowReconnection(client, RECONNECT_GRACE_SEC);
        player.connected = true;
        player.lastSeq = 0;
        reconnected.send("match_start", {
          inviteCode: this.inviteCode,
          state: this.sim,
          assignments: Array.from(this.players.values()).map((p) => ({ sessionId: p.sessionId, botId: p.botId })),
        });
        this.broadcast("peer_status", { name: player.name, status: "reconnected" });
        return;
      } catch {
        // Grace window expired; proceed with removal below.
      }
    }

    this.players.delete(client.sessionId);
    this.rematchVotes.delete(client.sessionId);
    if (!this.matchStarted) {
      this.broadcastLobbyState();
    } else if (this.sim?.phase === "gameover") {
      this.broadcastRematchState();
    } else {
      this.broadcast("peer_status", { name: player.name, status: "left" });
    }
  }

  private broadcastLobbyState(): void {
    const list = Array.from(this.players.values());
    this.broadcast("lobby", {
      roomId: this.roomId,
      inviteCode: this.inviteCode,
      mode: this.mode,
      arenaId: this.arenaId,
      arenaSize: this.arenaSize,
      playerCount: list.length,
      maxPlayers: this.maxClients,
      players: list.map((p, idx) => ({
        sessionId: p.sessionId,
        name: p.name,
        body: p.loadout.body,
        ready: p.ready,
        isHost: idx === 0,
      })),
    });
  }

  private broadcastRematchState(): void {
    this.broadcast("rematch_state", {
      votes: this.rematchVotes.size,
      total: this.players.size,
      voters: Array.from(this.rematchVotes),
    });
  }

  private startMatch(): void {
    if (this.matchStarted) return;
    this.matchStarted = true;
    this.rematchVotes.clear();
    this.lock().catch(() => {});

    const joined = Array.from(this.players.values());
    const first = joined[0];
    const hostLoadout = first?.loadout ?? sanitizeLoadout(undefined);
    const hostName = first?.name ?? "PILOT";
    const matchSeed = (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0;
    this.sim = createMatchState(hostLoadout, hostName, this.arenaId, this.arenaSize, matchSeed);

    joined.forEach((p, idx) => {
      const bot = this.sim!.bots[idx];
      if (!bot) return;
      bot.name = p.name;
      bot.loadout = p.loadout;
      bot.stats = computeStats(p.loadout);
      bot.maxHp = bot.stats.maxHp;
      bot.hp = bot.stats.maxHp;
      bot.isPlayer = true;
      p.botId = bot.id;
      p.lastSeq = 0;
      p.latestInput = { ...EMPTY_INPUT };
    });

    // Humans-only multiplayer: zero AI backfill bots in any mode.
    this.sim.bots = this.sim.bots.slice(0, Math.max(1, joined.length));

    this.setMetadata({
      mode: this.mode,
      inviteCode: this.inviteCode,
      started: true,
    });

    // Static match geometry + bot loadouts/names are transmitted ONCE here.
    this.broadcast("match_start", {
      inviteCode: this.inviteCode,
      state: this.sim,
      assignments: joined.map((p) => ({ sessionId: p.sessionId, botId: p.botId })),
    });

    // Authoritative 30 Hz server simulation tick with quantized tuple snapshots.
    const tickDt = 1 / 30;
    this.simInterval = setInterval(() => {
      if (!this.sim) return;
      const inputsByBotId: Record<string, BotInput> = {};
      for (const p of this.players.values()) {
        if (p.botId) inputsByBotId[p.botId] = p.latestInput;
      }
      const events: FeedbackEvent[] = [];
      stepSimulation(this.sim, tickDt, inputsByBotId, events, DEFAULT_REMOTE_CONFIG);

      const delta = encodeSnapshot(this.sim);
      for (const client of this.clients) {
        const slot = this.players.get(client.sessionId);
        client.send("snapshot", {
          d: delta,
          e: events,
          a: slot?.lastSeq ?? 0,
        });
      }

      if (this.sim.phase === "gameover") {
        if (this.simInterval) {
          clearInterval(this.simInterval);
          this.simInterval = null;
        }
        this.broadcastRematchState();
      }
    }, 33);
  }

  public onDispose(): void {
    if (this.simInterval) clearInterval(this.simInterval);
  }
}
