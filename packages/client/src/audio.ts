import type { Language, SoundCue } from "@jugaad-wars/shared";

const VO_CUES = new Set<SoundCue>([
  "countdown",
  "launch_perfect",
  "burst_ko",
  "ring_out",
  "overdrive",
  "victory",
  "defeat",
]);

/**
 * jsfxr-inspired zero-dependency Web Audio synthesizer +
 * VoiceStudio announcer hook (`public/assets/vo/<lang>/<cue>.ogg`).
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private voMissing = new Set<string>();
  private sfxBuffers = new Map<string, AudioBuffer>();
  private bgmTimer: number | null = null;
  private bgmStep = 0;
  public muted = false;
  public lang: Language = "en";

  private preloadSfx(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    for (const name of ["impact", "skid", "engine", "ambience"]) {
      if (this.sfxBuffers.has(name)) continue;
      fetch(`./assets/kenney/audio/${name}.ogg`)
        .then((r) => (r.ok ? r.arrayBuffer() : null))
        .then((buf) => (buf ? ctx.decodeAudioData(buf) : null))
        .then((decoded) => {
          if (decoded) this.sfxBuffers.set(name, decoded);
        })
        .catch(() => {});
    }
  }

  private playBuffer(name: string, gainVal = 0.28, rate = 1.0): boolean {
    const ctx = this.ensureContext();
    const buf = this.sfxBuffers.get(name);
    if (!ctx || !buf) return false;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;
    const gain = ctx.createGain();
    gain.gain.value = gainVal;
    src.connect(gain);
    gain.connect(ctx.destination);
    src.start();
    return true;
  }

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx && typeof window !== "undefined") {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AC) this.ctx = new AC();
    }
    if (this.ctx && this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    this.preloadSfx();
    return this.ctx;
  }

  public unlock(): void {
    this.ensureContext();
  }

  /**
   * Zero-download procedural tabla + electronic driving arena groove (~126 BPM).
   * Automatically starts during battle and stops on mute/gameover.
   */
  public startBgm(): void {
    if (this.bgmTimer !== null) return;
    this.bgmStep = 0;
    const stepMs = 119; // ~126 BPM 16th-note pulse
    this.bgmTimer = window.setInterval(() => {
      if (this.muted) return;
      const step = this.bgmStep % 16;
      this.bgmStep += 1;

      // Dhol/tabla bayan low thump pattern: Dha - - Ge | Dha - Ti - | ...
      if (step === 0 || step === 6 || step === 8 || step === 14) {
        this.tone(step === 0 || step === 8 ? 112 : 96, 44, 0.14, "sine", 0.11);
      }
      // Tabla dayan crisp mid-tap
      if (step === 3 || step === 10 || step === 12) {
        this.tone(360, 220, 0.055, "triangle", 0.065);
      }
      // Electronic hat pulse
      if (step % 2 === 0) {
        this.noiseBurst(0.025, 0.024, 5200);
      }
      // Driving synth sub-bass
      if (step === 0 || step === 4 || step === 8 || step === 12) {
        const note = step === 8 ? 65.4 : step === 12 ? 73.4 : 55.0;
        this.tone(note, note * 0.98, 0.19, "sawtooth", 0.032);
      }
    }, stepMs);
  }

  public stopBgm(): void {
    if (this.bgmTimer !== null) {
      window.clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
  }

  private tryPlayVo(cue: SoundCue): void {
    if (this.muted || !VO_CUES.has(cue)) return;
    const key = `${this.lang}:${cue}`;
    if (this.voMissing.has(key)) return;
    const url = `./assets/vo/${this.lang}/${cue}.ogg`;
    const audio = new Audio(url);
    audio.volume = 0.9;
    audio.onerror = () => {
      this.voMissing.add(key);
    };
    audio.play().catch(() => {
      this.voMissing.add(key);
    });
  }

  private tone(
    freqStart: number,
    freqEnd: number,
    dur: number,
    type: OscillatorType = "triangle",
    gainVal = 0.16,
    delay = 0
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(25, freqEnd), now + dur);
    gain.gain.setValueAtTime(gainVal, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  private noiseBurst(dur: number, gainVal = 0.14, freq = 1400): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const bufferSize = Math.floor(ctx.sampleRate * dur);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = freq;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(gainVal, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start();
  }

  public play(cue: SoundCue): void {
    if (this.muted) return;
    this.tryPlayVo(cue);
    switch (cue) {
      case "countdown":
        this.tone(520, 480, 0.12, "square", 0.09);
        break;
      case "launch_perfect":
        this.tone(440, 880, 0.18, "sawtooth", 0.14);
        this.tone(660, 1320, 0.22, "triangle", 0.14, 0.07);
        break;
      case "launch_go":
        this.tone(440, 660, 0.16, "triangle", 0.14);
        break;
      case "deploy":
        this.tone(180, 420, 0.15, "sawtooth", 0.14);
        this.noiseBurst(0.12, 0.12, 900);
        break;
      case "hit_light":
        this.playBuffer("impact", 0.22, 1.15 + Math.random() * 0.2);
        this.noiseBurst(0.06, 0.08, 1800);
        this.tone(240, 90, 0.09, "square", 0.08);
        break;
      case "hit_heavy":
        this.playBuffer("impact", 0.42, 0.85 + Math.random() * 0.14);
        this.noiseBurst(0.14, 0.14, 700);
        this.tone(150, 42, 0.18, "sawtooth", 0.14);
        break;
      case "saw":
        this.tone(260, 390, 0.12, "sawtooth", 0.08);
        break;
      case "hammer":
        this.tone(210, 55, 0.22, "square", 0.16);
        this.noiseBurst(0.12, 0.14, 520);
        break;
      case "rocket":
        this.noiseBurst(0.22, 0.11, 2200);
        this.tone(420, 160, 0.2, "sawtooth", 0.09);
        break;
      case "dash":
        this.playBuffer("skid", 0.18, 1.2);
        this.tone(300, 740, 0.14, "sine", 0.1);
        break;
      case "emp":
        this.tone(920, 120, 0.32, "sawtooth", 0.14);
        break;
      case "patch":
        this.tone(380, 760, 0.18, "triangle", 0.12);
        this.tone(520, 980, 0.18, "sine", 0.1, 0.08);
        break;
      case "overdrive":
        this.tone(220, 880, 0.38, "sawtooth", 0.16);
        this.tone(330, 1100, 0.32, "triangle", 0.14, 0.08);
        break;
      case "pad_pickup":
        this.tone(540, 1080, 0.16, "triangle", 0.12);
        break;
      case "crane_slam":
        this.tone(95, 28, 0.35, "sawtooth", 0.24);
        this.noiseBurst(0.28, 0.22, 340);
        break;
      case "burst_ko":
        this.tone(190, 35, 0.42, "sawtooth", 0.24);
        this.noiseBurst(0.32, 0.24, 980);
        // Stadium crowd roar swell!
        this.noiseBurst(0.85, 0.16, 620);
        break;
      case "ring_out":
        this.tone(620, 180, 0.45, "triangle", 0.18);
        break;
      case "drain_ko":
        this.tone(310, 70, 0.3, "square", 0.16);
        this.noiseBurst(0.55, 0.12, 580);
        break;
      case "victory":
        this.tone(523, 523, 0.14, "triangle", 0.15, 0);
        this.tone(659, 659, 0.14, "triangle", 0.15, 0.12);
        this.tone(784, 1046, 0.3, "triangle", 0.18, 0.24);
        this.noiseBurst(1.1, 0.14, 700);
        break;
      case "defeat":
        this.tone(330, 260, 0.2, "sawtooth", 0.13, 0);
        this.tone(220, 110, 0.38, "sawtooth", 0.13, 0.18);
        break;
    }
  }
}
