import type { Language, SoundCue } from "@jugaad-wars/shared";

const VO_CUES = new Set<SoundCue>([
  "countdown",
  "launch_perfect",
  "deploy",
  "hit_heavy",
  "overdrive",
  "patch",
  "pad_pickup",
  "burst_ko",
  "drain_ko",
  "ring_out",
  "victory",
  "defeat",
]);

/**
 * 3-Bus Web Audio Engine inspired by BloodStudio's MixGraph & single-clock craft:
 * - Dedicated sfxBus, musicBus, and voBus
 * - Smooth music ducking (-8 dB) when announcer VO speaks
 * - Glue compressor + brickwall peak limiter (-1.5 dBTP) so heavy multi-bot hits never clip
 * - Lookahead BGM scheduler locked to AudioContext.currentTime (zero JS setInterval jitter)
 * - Spatial stereo panning + impulse-scaled gain support
 * - Pre-decoded AudioBuffer VO & SFX caching
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private sfxBus: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private musicDuck: GainNode | null = null;
  private voBus: GainNode | null = null;
  private masterGain: GainNode | null = null;
  private voMissing = new Set<string>();
  private voBuffers = new Map<string, AudioBuffer>();
  private voLoading = new Set<string>();
  private sfxBuffers = new Map<string, AudioBuffer>();
  private bgmTimer: number | null = null;
  private bgmNextNoteTime = 0;
  private bgmStep = 0;
  private engineOsc: OscillatorNode | null = null;
  private engineSub: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;
  private whineOsc: OscillatorNode | null = null;
  private whineGain: GainNode | null = null;
  private crowdSrc: AudioBufferSourceNode | null = null;
  private crowdFilter: BiquadFilterNode | null = null;
  private crowdGain: GainNode | null = null;
  private readonly bpm = 126;
  private readonly lookaheadMs = 25;
  private readonly scheduleAheadS = 0.12;
  private noiseBuffer: AudioBuffer | null = null;
  public muted = false;
  public lang: Language = "en";

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx && typeof window !== "undefined") {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AC) {
        this.ctx = new AC();
        this.buildMixerGraph(this.ctx);
      }
    }
    if (this.ctx && this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    this.preloadSfx();
    this.preloadVo();
    return this.ctx;
  }

  private buildMixerGraph(ctx: AudioContext): void {
    // Master glue compressor -> brickwall peak limiter (~ -1.5 dBTP headroom) -> output
    const glue = ctx.createDynamicsCompressor();
    glue.threshold.value = -14;
    glue.knee.value = 18;
    glue.ratio.value = 3.0;
    glue.attack.value = 0.008;
    glue.release.value = 0.12;

    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -1.5;
    limiter.knee.value = 0.0;
    limiter.ratio.value = 20.0;
    limiter.attack.value = 0.001;
    limiter.release.value = 0.06;

    this.masterGain = ctx.createGain();
    this.masterGain.gain.value = 0.92;

    this.sfxBus = ctx.createGain();
    this.sfxBus.gain.value = 0.88;

    this.musicBus = ctx.createGain();
    this.musicBus.gain.value = 0.62;

    this.musicDuck = ctx.createGain();
    this.musicDuck.gain.value = 1.0;

    this.voBus = ctx.createGain();
    this.voBus.gain.value = 1.0;

    this.sfxBus.connect(glue);
    this.musicBus.connect(this.musicDuck);
    this.musicDuck.connect(glue);
    this.voBus.connect(glue);

    glue.connect(limiter);
    limiter.connect(this.masterGain);
    this.masterGain.connect(ctx.destination);

    // Reusable 0.5s white noise buffer (zero GC during combat bursts)
    const len = Math.floor(ctx.sampleRate * 0.5);
    this.noiseBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = this.noiseBuffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  }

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

  private preloadVo(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    for (const cue of VO_CUES) {
      const key = `${this.lang}:${cue}`;
      if (this.voBuffers.has(key) || this.voMissing.has(key) || this.voLoading.has(key)) continue;
      this.voLoading.add(key);
      fetch(`./assets/vo/${this.lang}/${cue}.ogg`)
        .then((r) => (r.ok ? r.arrayBuffer() : null))
        .then((buf) => (buf ? ctx.decodeAudioData(buf) : null))
        .then((decoded) => {
          if (decoded) this.voBuffers.set(key, decoded);
          else this.voMissing.add(key);
        })
        .catch(() => {
          this.voMissing.add(key);
        })
        .finally(() => {
          this.voLoading.delete(key);
        });
    }
  }

  private connectWithPan(node: AudioNode, bus: GainNode, pan: number): void {
    const ctx = this.ctx;
    if (ctx && Math.abs(pan) > 0.02 && typeof ctx.createStereoPanner === "function") {
      const panner = ctx.createStereoPanner();
      panner.pan.value = Math.max(-0.85, Math.min(0.85, pan));
      node.connect(panner);
      panner.connect(bus);
    } else {
      node.connect(bus);
    }
  }

  private playBuffer(name: string, gainVal = 0.28, rate = 1.0, pan = 0): boolean {
    const ctx = this.ensureContext();
    const buf = this.sfxBuffers.get(name);
    if (!ctx || !buf || !this.sfxBus) return false;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;
    const gain = ctx.createGain();
    gain.gain.value = gainVal;
    src.connect(gain);
    this.connectWithPan(gain, this.sfxBus, pan);
    src.start();
    return true;
  }

  public unlock(): void {
    this.ensureContext();
  }

  private scheduleBgmStep(step: number, time: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.musicBus) return;

    // Dhol/tabla bayan low thump pattern: Dha - - Ge | Dha - Ti - | ...
    if (step === 0 || step === 6 || step === 8 || step === 14) {
      this.toneAt(time, step === 0 || step === 8 ? 114 : 96, 44, 0.145, "sine", 0.14, this.musicBus);
    }
    // Tabla dayan crisp mid-tap
    if (step === 3 || step === 10 || step === 12) {
      this.toneAt(time, 370, 215, 0.055, "triangle", 0.08, this.musicBus, step === 10 ? 0.22 : -0.18);
    }
    // Electronic hat pulse
    if (step % 2 === 0) {
      this.noiseAt(time, 0.024, step % 4 === 0 ? 0.032 : 0.02, 5400, this.musicBus, step % 4 === 0 ? -0.14 : 0.14);
    }
    // Driving synth sub-bass
    if (step === 0 || step === 4 || step === 8 || step === 12) {
      const note = step === 8 ? 65.4 : step === 12 ? 73.4 : 55.0;
      this.toneAt(time, note, note * 0.985, 0.19, "sawtooth", 0.038, this.musicBus);
    }
  }

  /**
   * Lookahead Web Audio scheduler locked strictly to AudioContext.currentTime.
   * Immune to requestAnimationFrame spikes and JS timer drift.
   */
  public startBgm(): void {
    if (this.bgmTimer !== null) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.bgmStep = 0;
    this.bgmNextNoteTime = ctx.currentTime + 0.04;
    const sixteenthDur = 60 / this.bpm / 4;

    this.bgmTimer = window.setInterval(() => {
      if (this.muted || !this.ctx || this.ctx.state !== "running") return;
      // Guard against long background tab pauses causing burst catch-up
      if (this.bgmNextNoteTime < this.ctx.currentTime - 0.1) {
        this.bgmNextNoteTime = this.ctx.currentTime + 0.02;
      }
      while (this.bgmNextNoteTime < this.ctx.currentTime + this.scheduleAheadS) {
        this.scheduleBgmStep(this.bgmStep % 16, this.bgmNextNoteTime);
        this.bgmStep += 1;
        this.bgmNextNoteTime += sixteenthDur;
      }
    }, this.lookaheadMs);
  }

  public stopBgm(): void {
    if (this.bgmTimer !== null) {
      window.clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
    this.updateEngine(0, 0, false, false);
    this.updateWeaponWhine(0, false);
    this.updateCrowdRoar(0, false);
  }

  /**
   * Weapon-specific spinner/charge whine (Game Engine Architecture).
   */
  public updateWeaponWhine(intensity01: number, active: boolean, baseHz = 280): void {
    if (this.muted || !active || !this.ctx || !this.sfxBus || this.ctx.state !== "running") {
      if (this.whineGain && this.ctx) {
        this.whineGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.06);
      }
      return;
    }
    const ctx = this.ctx;
    if (!this.whineOsc || !this.whineGain) {
      this.whineOsc = ctx.createOscillator();
      this.whineGain = ctx.createGain();
      this.whineOsc.type = "triangle";
      this.whineGain.gain.value = 0;
      this.whineOsc.connect(this.whineGain);
      this.whineGain.connect(this.sfxBus);
      this.whineOsc.start();
    }
    const lvl = Math.max(0, Math.min(1, intensity01));
    this.whineOsc.frequency.setTargetAtTime(baseHz + lvl * 520, ctx.currentTime, 0.06);
    this.whineGain.gain.setTargetAtTime(lvl * 0.022, ctx.currentTime, 0.08);
  }

  /**
   * Dynamic stadium crowd roar intensity bus reacting to Sudden Death, KOs & clutches.
   */
  public updateCrowdRoar(level01: number, active: boolean): void {
    if (this.muted || !active || !this.ctx || !this.musicBus || !this.noiseBuffer || this.ctx.state !== "running") {
      if (this.crowdGain && this.ctx) {
        this.crowdGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.14);
      }
      return;
    }
    const ctx = this.ctx;
    if (!this.crowdSrc || !this.crowdFilter || !this.crowdGain) {
      this.crowdSrc = ctx.createBufferSource();
      this.crowdSrc.buffer = this.noiseBuffer;
      this.crowdSrc.loop = true;
      this.crowdFilter = ctx.createBiquadFilter();
      this.crowdFilter.type = "bandpass";
      this.crowdFilter.frequency.value = 680;
      this.crowdFilter.Q.value = 0.85;
      this.crowdGain = ctx.createGain();
      this.crowdGain.gain.value = 0;
      this.crowdSrc.connect(this.crowdFilter);
      this.crowdFilter.connect(this.crowdGain);
      this.crowdGain.connect(this.musicBus);
      this.crowdSrc.start();
    }
    const lvl = Math.max(0, Math.min(1, level01));
    this.crowdFilter.frequency.setTargetAtTime(520 + lvl * 720, ctx.currentTime, 0.18);
    this.crowdGain.gain.setTargetAtTime(0.008 + lvl * 0.065, ctx.currentTime, 0.18);
  }

  /**
   * Velocity- and RPM-mapped continuous engine hum (GameDevBooks: Game Engine Architecture).
   * Smoothly modulates pitch & filter cutoff via AudioParam.setTargetAtTime (zero zipper noise).
   */
  public updateEngine(speed: number, chargePct: number, active: boolean, overdrive: boolean): void {
    if (this.muted || !active || !this.ctx || !this.sfxBus || this.ctx.state !== "running") {
      if (this.engineGain && this.ctx) {
        this.engineGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.08);
      }
      return;
    }
    const ctx = this.ctx;
    if (!this.engineOsc || !this.engineSub || !this.engineFilter || !this.engineGain) {
      this.engineOsc = ctx.createOscillator();
      this.engineSub = ctx.createOscillator();
      this.engineFilter = ctx.createBiquadFilter();
      this.engineGain = ctx.createGain();
      this.engineOsc.type = "sawtooth";
      this.engineSub.type = "triangle";
      this.engineFilter.type = "lowpass";
      this.engineFilter.Q.value = 1.8;
      this.engineGain.gain.value = 0;
      this.engineOsc.connect(this.engineFilter);
      this.engineSub.connect(this.engineFilter);
      this.engineFilter.connect(this.engineGain);
      this.engineGain.connect(this.sfxBus);
      this.engineOsc.start();
      this.engineSub.start();
    }
    const t = ctx.currentTime;
    const spdNorm = Math.min(1, Math.max(0, speed / 15));
    const rpmNorm = Math.min(1, Math.max(0, chargePct / 100));
    const baseFreq = 52 + spdNorm * 66 + rpmNorm * 28 + (overdrive ? 26 : 0);
    this.engineOsc.frequency.setTargetAtTime(baseFreq, t, 0.06);
    this.engineSub.frequency.setTargetAtTime(baseFreq * 0.5, t, 0.06);
    this.engineFilter.frequency.setTargetAtTime(175 + spdNorm * 420 + rpmNorm * 210 + (overdrive ? 260 : 0), t, 0.08);
    this.engineGain.gain.setTargetAtTime(0.016 + spdNorm * 0.032 + (overdrive ? 0.012 : 0), t, 0.09);
  }

  private duckMusic(durationS: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.musicDuck) return;
    const now = ctx.currentTime;
    const g = this.musicDuck.gain;
    g.cancelScheduledValues(now);
    g.setTargetAtTime(0.38, now, 0.02); // ~ -8.4 dB duck
    g.setTargetAtTime(1.0, now + Math.max(0.25, durationS * 0.85), 0.18);
  }

  private lastVoAt = 0;

  private tryPlayVo(cue: SoundCue): void {
    if (this.muted || !VO_CUES.has(cue)) return;
    const nowMs = performance.now();
    // Prevent overlapping voice spam during chaotic 4-bot brawls (2.2s gate)
    if (nowMs - this.lastVoAt < 2200) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.voBus) return;
    const key = `${this.lang}:${cue}`;
    const buf = this.voBuffers.get(key);
    if (!buf) {
      this.preloadVo();
      return;
    }
    this.lastVoAt = nowMs;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const gain = ctx.createGain();
    gain.gain.value = 0.92;
    src.connect(gain);
    gain.connect(this.voBus);
    src.start();
    this.duckMusic(buf.duration);
  }

  private toneAt(
    startTime: number,
    freqStart: number,
    freqEnd: number,
    dur: number,
    type: OscillatorType,
    gainVal: number,
    bus: GainNode,
    pan = 0
  ): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, startTime);
    osc.frequency.exponentialRampToValueAtTime(Math.max(25, freqEnd), startTime + dur);
    gain.gain.setValueAtTime(gainVal, startTime);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + dur);
    osc.connect(gain);
    this.connectWithPan(gain, bus, pan);
    osc.start(startTime);
    osc.stop(startTime + dur + 0.025);
  }

  private tone(
    freqStart: number,
    freqEnd: number,
    dur: number,
    type: OscillatorType = "triangle",
    gainVal = 0.16,
    delay = 0,
    pan = 0
  ): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxBus) return;
    this.toneAt(ctx.currentTime + delay, freqStart, freqEnd, dur, type, gainVal, this.sfxBus, pan);
  }

  private noiseAt(
    startTime: number,
    dur: number,
    gainVal: number,
    freq: number,
    bus: GainNode,
    pan = 0
  ): void {
    const ctx = this.ctx;
    if (!ctx || !this.noiseBuffer) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = freq;
    filter.Q.value = 1.2;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(gainVal, startTime);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + dur);
    src.connect(filter);
    filter.connect(gain);
    this.connectWithPan(gain, bus, pan);
    src.start(startTime);
    src.stop(startTime + dur + 0.02);
  }

  private noiseBurst(dur: number, gainVal = 0.14, freq = 1400, pan = 0): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxBus) return;
    this.noiseAt(ctx.currentTime, dur, gainVal, freq, this.sfxBus, pan);
  }

  public play(cue: SoundCue, pan = 0, gainScale = 1.0): void {
    if (this.muted) return;
    const gs = Math.max(0.25, Math.min(1.4, gainScale));
    this.tryPlayVo(cue);
    switch (cue) {
      case "countdown":
        this.tone(520, 480, 0.12, "square", 0.09 * gs, 0, pan);
        break;
      case "launch_perfect":
        this.tone(440, 880, 0.18, "sawtooth", 0.14 * gs, 0, pan);
        this.tone(660, 1320, 0.22, "triangle", 0.14 * gs, 0.07, pan);
        break;
      case "launch_go":
        this.tone(440, 660, 0.16, "triangle", 0.14 * gs, 0, pan);
        break;
      case "deploy":
        this.tone(180, 420, 0.15, "sawtooth", 0.14 * gs, 0, pan);
        this.noiseBurst(0.12, 0.12 * gs, 900, pan);
        break;
      case "hit_light":
        this.playBuffer("impact", 0.22 * gs, 1.12 + Math.random() * 0.22, pan);
        this.noiseBurst(0.06, 0.08 * gs, 1850, pan);
        this.tone(245, 92, 0.09, "square", 0.075 * gs, 0, pan);
        break;
      case "hit_heavy":
        this.playBuffer("impact", 0.42 * gs, 0.82 + Math.random() * 0.14, pan);
        this.noiseBurst(0.14, 0.15 * gs, 680, pan);
        this.tone(150, 40, 0.19, "sawtooth", 0.14 * gs, 0, pan);
        // Comic steel-pan clang metallic ring!
        this.tone(820 + Math.random() * 140, 560, 0.18, "triangle", 0.08 * gs, 0.01, pan);
        break;
      case "saw":
        this.tone(260, 390, 0.12, "sawtooth", 0.08 * gs, 0, pan);
        break;
      case "hammer":
        this.tone(210, 52, 0.24, "square", 0.16 * gs, 0, pan);
        this.noiseBurst(0.13, 0.15 * gs, 500, pan);
        break;
      case "rocket":
        this.noiseBurst(0.22, 0.11 * gs, 2200, pan);
        this.tone(420, 160, 0.2, "sawtooth", 0.09 * gs, 0, pan);
        break;
      case "dash":
        this.playBuffer("skid", 0.18 * gs, 1.18, pan);
        this.tone(300, 740, 0.14, "sine", 0.1 * gs, 0, pan);
        break;
      case "emp":
        this.tone(920, 120, 0.32, "sawtooth", 0.14 * gs, 0, pan);
        break;
      case "patch":
        // Duct-tape rip noise + cheerful repair chime!
        this.noiseBurst(0.14, 0.16 * gs, 2600, pan);
        this.tone(420, 780, 0.16, "triangle", 0.12 * gs, 0.06, pan);
        this.tone(620, 1080, 0.18, "sine", 0.1 * gs, 0.14, pan);
        break;
      case "overdrive":
        // Stadium air-horn triple blast!
        for (const t of [0, 0.13, 0.26]) {
          this.tone(466, 460, 0.11, "sawtooth", 0.12 * gs, t, pan);
          this.tone(587, 580, 0.11, "sawtooth", 0.09 * gs, t, pan);
        }
        this.tone(220, 880, 0.36, "triangle", 0.11 * gs, 0.02, pan);
        this.duckMusic(0.7);
        break;
      case "pad_pickup":
        this.tone(540, 1080, 0.16, "triangle", 0.12 * gs, 0, pan);
        break;
      case "crane_slam":
        this.tone(95, 28, 0.36, "sawtooth", 0.24 * gs, 0, pan);
        this.noiseBurst(0.28, 0.22 * gs, 320, pan);
        break;
      case "burst_ko":
        this.tone(190, 32, 0.48, "sawtooth", 0.25 * gs, 0, pan);
        this.tone(110, 26, 0.55, "sine", 0.22 * gs, 0, pan);
        this.noiseBurst(0.32, 0.24 * gs, 980, pan);
        this.noiseBurst(0.55, 0.18 * gs, 620, 0);
        this.duckMusic(1.1);
        break;
      case "ring_out":
        this.tone(920, 140, 0.52, "triangle", 0.18 * gs, 0, pan);
        break;
      case "drain_ko":
        this.tone(310, 70, 0.32, "square", 0.16 * gs, 0, pan);
        this.noiseBurst(0.45, 0.15 * gs, 580, 0);
        break;
      case "victory":
        this.tone(523, 523, 0.14, "triangle", 0.15 * gs, 0);
        this.tone(659, 659, 0.14, "triangle", 0.15 * gs, 0.12);
        this.tone(784, 1046, 0.32, "triangle", 0.18 * gs, 0.24);
        this.noiseBurst(0.52, 0.16 * gs, 720, 0);
        this.duckMusic(1.4);
        break;
      case "defeat":
        // Classic comedic fail horn descending drop
        this.tone(311, 294, 0.18, "sawtooth", 0.12 * gs, 0);
        this.tone(277, 262, 0.18, "sawtooth", 0.12 * gs, 0.18);
        this.tone(246, 110, 0.44, "sawtooth", 0.13 * gs, 0.36);
        this.duckMusic(1.3);
        break;
    }
  }
}
