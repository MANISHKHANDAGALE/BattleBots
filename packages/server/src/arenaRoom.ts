import { Room, type Client } from "@colyseus/core";
import {
  DEFAULT_REMOTE_CONFIG,
  attemptLaunch,
  computeStats,
  createMatchState,
  stepSimulation,
  type ArenaId,
  type BotInput,
  type BotLoadout,
  type FeedbackEvent,
  type SimulationState,
} from "@jugaad-wars/shared";

interface JoinOptions {
  name?: string;
  loadout?: BotLoadout;
  inviteCode?: string;
  arenaId?: ArenaId;
  mode?: "quick" | "private";
}

interface ConnectedPlayer {
  sessionId: string;
  name: string;
  loadout: BotLoadout;
  botId: string | null;
  latestInput: BotInput;
  lastSeq: number;
}

const DEFAULT_LOADOUT: BotLoadout = {
  body: "lohar",
  front: "phatak_wedge",
  upper: "aari_saw",
  garage: "agni",
};

const EMPTY_INPUT: BotInput = {
  moveX: 0,
  moveZ: 0,
  aimAngle: 0,
  attack: false,
  dash: false,
  emp: false,
  patch: false,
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
 * Server-authoritative 4-bot Knockout room (Colyseus).
 * - Quick Play: waits 2.5s for real players, then backfills empty slots with AI bots.
 * - Private Room: exposes a 4-letter invite code (e.g. JUG7) and lets host start early.
 * - Reuses `@jugaad-wars/shared` directly so client & server stay in lockstep.
 */
export class JugaadArenaRoom extends Room {
  public maxClients = 4;
  private players = new Map<string, ConnectedPlayer>();
  private sim: SimulationState | null = null;
  private inviteCode = "";
  private mode: "quick" | "private" = "quick";
  private arenaId: ArenaId = "mumbai_dockyard";
  private matchStarted = false;
  private backfillTimer: ReturnType<typeof setTimeout> | null = null;
  private simInterval: ReturnType<typeof setInterval> | null = null;

  public onCreate(options: JoinOptions): void {
    this.mode = options.mode === "private" ? "private" : "quick";
    if (options.arenaId) this.arenaId = options.arenaId;
    this.inviteCode = options.inviteCode?.toUpperCase() || generateInviteCode();
    this.setMetadata({
      mode: this.mode,
      inviteCode: this.inviteCode,
      started: false,
    });

    this.onMessage("input", (client, input: Partial<BotInput> & { seq?: number }) => {
      const p = this.players.get(client.sessionId);
      if (!p) return;
      if (typeof input.seq === "number" && input.seq > p.lastSeq) {
        p.lastSeq = input.seq;
      }
      p.latestInput = {
        moveX: Math.max(-1, Math.min(1, Number(input.moveX) || 0)),
        moveZ: Math.max(-1, Math.min(1, Number(input.moveZ) || 0)),
        aimAngle: Number(input.aimAngle) || 0,
        attack: Boolean(input.attack),
        dash: Boolean(input.dash),
        emp: Boolean(input.emp),
        patch: Boolean(input.patch),
        sideAction: Boolean(input.sideAction),
        useItem: Boolean(input.useItem),
        overdrive: Boolean(input.overdrive),
      };
    });

    this.onMessage("launch_tap", (client) => {
      if (!this.sim || this.sim.phase !== "launch") return;
      const events: FeedbackEvent[] = [];
      attemptLaunch(this.sim, events);
      this.broadcast("events", events);
    });

    this.onMessage("start_now", () => {
      if (!this.matchStarted) this.startMatchWithBackfill();
    });

    this.onMessage("rematch", () => {
      if (this.sim && this.sim.phase !== "gameover") return;
      if (this.simInterval) {
        clearInterval(this.simInterval);
        this.simInterval = null;
      }
      this.matchStarted = false;
      this.startMatchWithBackfill();
    });

    // Quick Play: 10s lobby window so real players reliably match together before AI backfill
    if (this.mode === "quick") {
      this.backfillTimer = setTimeout(() => {
        if (!this.matchStarted) this.startMatchWithBackfill();
      }, 10000);
    }
  }

  public onJoin(client: Client, options: JoinOptions): void {
    const rawName = String(options.name || "PILOT").replace(/[^\w\s-]/g, "").trim().slice(0, 14) || "PILOT";
    // Guarantee every player in the room has a UNIQUE callsign!
    const existing = new Set(Array.from(this.players.values()).map((p) => p.name.toUpperCase()));
    let safeName = rawName.toUpperCase();
    let suffix = 2;
    while (existing.has(safeName)) {
      safeName = `${rawName.toUpperCase().slice(0, 11)}-${suffix}`;
      suffix++;
    }
    const loadout = options.loadout ?? DEFAULT_LOADOUT;
    this.players.set(client.sessionId, {
      sessionId: client.sessionId,
      name: safeName,
      loadout,
      botId: null,
      latestInput: { ...EMPTY_INPUT },
      lastSeq: 0,
    });

    this.broadcast("lobby", {
      roomId: this.roomId,
      inviteCode: this.inviteCode,
      mode: this.mode,
      playerCount: this.players.size,
      maxPlayers: this.maxClients,
    });

    if (this.players.size >= this.maxClients && !this.matchStarted) {
      this.startMatchWithBackfill();
    }
  }

  public onLeave(client: Client): void {
    this.players.delete(client.sessionId);
  }

  private startMatchWithBackfill(): void {
    if (this.matchStarted) return;
    this.matchStarted = true;
    this.lock().catch(() => {});
    if (this.backfillTimer) {
      clearTimeout(this.backfillTimer);
      this.backfillTimer = null;
    }

    const joined = Array.from(this.players.values());
    const hostLoadout = joined[0]?.loadout ?? DEFAULT_LOADOUT;
    const hostName = joined[0]?.name ?? "PILOT";
    this.sim = createMatchState(hostLoadout, hostName, this.arenaId);

    // Bind each connected client to their own bot slot with their real stats & unique name!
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
    });

    // Private Multiplayer Rooms = HUMANS ONLY (zero unwanted AI bots in 1v1 / friend matches!)
    if (this.mode === "private" && joined.length >= 1) {
      this.sim.bots = this.sim.bots.slice(0, joined.length);
    }

    this.setMetadata({
      mode: this.mode,
      inviteCode: this.inviteCode,
      started: true,
    });

    this.broadcast("match_start", {
      inviteCode: this.inviteCode,
      state: this.sim,
      assignments: joined.map((p) => ({ sessionId: p.sessionId, botId: p.botId })),
    });

    // Authoritative 30 Hz server simulation tick (33 ms) — smoother online sync for all connected players!
    const tickDt = 1 / 30;
    this.simInterval = setInterval(() => {
      if (!this.sim) return;
      const inputsByBotId: Record<string, BotInput> = {};
      for (const p of this.players.values()) {
        if (p.botId) inputsByBotId[p.botId] = p.latestInput;
      }
      const events: FeedbackEvent[] = [];
      stepSimulation(this.sim, tickDt, inputsByBotId, events, DEFAULT_REMOTE_CONFIG);

      for (const client of this.clients) {
        const slot = this.players.get(client.sessionId);
        client.send("snapshot", {
          state: this.sim,
          events,
          lastAckedSeq: slot?.lastSeq ?? 0,
        });
      }

      if (this.sim.phase === "gameover") {
        if (this.simInterval) {
          clearInterval(this.simInterval);
          this.simInterval = null;
        }
      }
    }, 33);
  }

  public onDispose(): void {
    if (this.backfillTimer) clearTimeout(this.backfillTimer);
    if (this.simInterval) clearInterval(this.simInterval);
  }
}
