import {
  applyQuantizedSnapshot,
  encodeSnapshot,
  type ArenaId,
  type ArenaSize,
  type BotLoadout,
  type GameMode,
  type QuantizedSnapshot,
  type SimulationState,
} from "@jugaad-wars/shared";

export interface ReplayCodePayload {
  v: 1;
  arenaId: ArenaId;
  arenaSize: ArenaSize;
  mode: GameMode;
  loadout: BotLoadout;
  winnerId: string | null;
  time: number;
  koFrame: QuantizedSnapshot;
}

/**
 * Lightweight 6-second Kill-Cam circular buffer (Game Programming Patterns: Ring Buffer).
 * Stores quantized ~30 Hz snapshots (~140 KB RAM max) for deterministic 0.4× slow-mo orbit playback.
 */
export class KillCamRecorder {
  private readonly maxFrames = 180;
  private frames: QuantizedSnapshot[] = [];
  private lastSampleTime = -1;
  public active = false;
  public cursor = 0;
  public focusX = 0;
  public focusZ = 0;

  public reset(): void {
    this.frames = [];
    this.lastSampleTime = -1;
    this.active = false;
    this.cursor = 0;
  }

  public record(state: SimulationState): void {
    if (this.active || state.phase !== "battle") return;
    if (state.time - this.lastSampleTime < 1 / 30) return;
    this.lastSampleTime = state.time;
    this.frames.push(encodeSnapshot(state));
    if (this.frames.length > this.maxFrames) {
      this.frames.shift();
    }
  }

  public canPlay(): boolean {
    return this.frames.length >= 15;
  }

  public startPlayback(focusX: number, focusZ: number): void {
    if (!this.canPlay()) return;
    this.focusX = focusX;
    this.focusZ = focusZ;
    this.cursor = 0;
    this.active = true;
  }

  public stopPlayback(): void {
    this.active = false;
  }

  /** Advance at 0.4× slow-mo (30 Hz frames × 0.4 = 12 frames/s). Returns false when finished. */
  public stepPlayback(state: SimulationState, dt: number): boolean {
    if (!this.active || this.frames.length === 0) return false;
    this.cursor += dt * 30 * 0.4;
    const idx = Math.min(this.frames.length - 1, Math.floor(this.cursor));
    applyQuantizedSnapshot(state, this.frames[idx]);
    if (idx >= this.frames.length - 1) {
      this.active = false;
      return false;
    }
    return true;
  }

  public getLastFrame(): QuantizedSnapshot | null {
    return this.frames.length > 0 ? this.frames[this.frames.length - 1] : null;
  }
}

export function encodeReplayCode(state: SimulationState, lastFrame: QuantizedSnapshot | null): string {
  const player = state.bots.find((b) => b.isPlayer) ?? state.bots[0];
  const payload: ReplayCodePayload = {
    v: 1,
    arenaId: state.arenaId ?? "mumbai_dockyard",
    arenaSize: state.arenaSize ?? "standard",
    mode: state.mode ?? "knockout",
    loadout: player.loadout,
    winnerId: state.winnerId,
    time: Math.round(state.time * 10) / 10,
    koFrame: lastFrame ?? encodeSnapshot(state),
  };
  const json = JSON.stringify(payload);
  const b64 = btoa(unescape(encodeURIComponent(json))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  return `BB-R-${b64}`;
}

export function decodeReplayCode(code: string): ReplayCodePayload | null {
  try {
    if (!code.startsWith("BB-R-")) return null;
    const b64 = code.slice(5).replace(/-/g, "+").replace(/_/g, "/");
    const json = decodeURIComponent(escape(atob(b64)));
    const parsed = JSON.parse(json) as ReplayCodePayload;
    if (parsed.v !== 1 || !parsed.koFrame || !parsed.loadout) return null;
    return parsed;
  } catch {
    return null;
  }
}
