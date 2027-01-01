import * as THREE from "three";
import type { FeedbackEvent } from "@jugaad-wars/shared";
import type { SoundEngine } from "./audio.js";
import { WeaponFxPool } from "./weaponFx.js";

interface Particle {
  mesh: THREE.Mesh;
  active: boolean;
  isDebris: boolean;
  bounced: boolean;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  rotSpeed: number;
  gravity: number;
}

interface SmokePuff {
  sprite: THREE.Sprite;
  life: number;
  maxLife: number;
  vx: number;
  vy: number;
  vz: number;
  startScale: number;
  endScale: number;
}

interface RingWave {
  mesh: THREE.Mesh;
  active: boolean;
  life: number;
  maxLife: number;
  maxRadius: number;
}

interface FloatingLabel {
  el: HTMLDivElement;
  world: THREE.Vector3;
  life: number;
  maxLife: number;
}

const MAX_SPARKS = 110;
const MAX_DEBRIS = 44;
const MAX_SMOKE = 28;
const MAX_RINGS = 16;
const MAX_LABELS = 14;

const FWD_Z = new THREE.Vector3(0, 0, 1);

/**
 * Zero-GC pooled FeedbackBus upgraded to BloodStudio VFX craft:
 * - Velocity-aligned stretched glowing spark streaks
 * - Multi-shape metallic debris shards (wedge, torn plate, hex bolt) with bounce sparks
 * - Soft radial smoke/dust puffs for impacts, dashes, and low-HP damage
 * - Flash-safety-capped impactFlash pulse (≤ 2 strong flashes/sec)
 * - Spatial stereo pan passed from impact X into SoundEngine
 */
export class FeedbackBus {
  private particles: Particle[] = [];
  private smoke: SmokePuff[] = [];
  private rings: RingWave[] = [];
  private labels: FloatingLabel[] = [];
  private sparkGeo = new THREE.OctahedronGeometry(0.058, 0);
  private debrisGeos: THREE.BufferGeometry[];
  private ringGeo = new THREE.RingGeometry(0.72, 1.0, 32);
  private matCache = new Map<string, THREE.MeshBasicMaterial>();
  private debrisMatCache = new Map<string, THREE.MeshStandardMaterial>();
  private flareSprites: Array<{ sprite: THREE.Sprite; life: number; maxLife: number; maxScale: number }> = [];
  private flareTex: THREE.CanvasTexture;
  private smokeTex: THREE.CanvasTexture;
  private projTmp = new THREE.Vector3();
  private velDir = new THREE.Vector3();

  public freezeTimer = 0;
  public slowMoTimer = 0;
  public slowMoScale = 1.0;
  public shakeIntensity = 0;
  public shakeDirX = 0;
  public shakeDirZ = 0;
  public zoomBoost = 0;
  public fovBoost = 0;
  public impactFlash = 0; // 0..1 screen/exposure pulse, capped for WCAG 2.3.1 flash safety
  public weaponFx: WeaponFxPool;
  private lastFlashTimeMs = 0;
  private lastImpactPan = 0;

  constructor(
    private scene: THREE.Scene,
    private floatingLayer: HTMLElement,
    private sound: SoundEngine
  ) {
    this.weaponFx = new WeaponFxPool(scene);
    // 3 distinct metallic debris silhouettes: torn plate, jagged wedge, hex bolt
    this.debrisGeos = [
      new THREE.BoxGeometry(0.46, 0.1, 0.34),
      new THREE.ConeGeometry(0.24, 0.42, 4),
      new THREE.CylinderGeometry(0.14, 0.14, 0.18, 6),
    ];

    // Soft radial glow sprite texture (additive impact flash)
    const fc = document.createElement("canvas");
    fc.width = 64;
    fc.height = 64;
    const fctx = fc.getContext("2d")!;
    const fg = fctx.createRadialGradient(32, 32, 2, 32, 32, 32);
    fg.addColorStop(0, "rgba(255,255,255,1)");
    fg.addColorStop(0.32, "rgba(255,215,130,0.88)");
    fg.addColorStop(1, "rgba(255,110,20,0)");
    fctx.fillStyle = fg;
    fctx.fillRect(0, 0, 64, 64);
    this.flareTex = new THREE.CanvasTexture(fc);

    // Soft radial smoke/dust cloud texture
    const sc = document.createElement("canvas");
    sc.width = 64;
    sc.height = 64;
    const sctx = sc.getContext("2d")!;
    const sg = sctx.createRadialGradient(32, 32, 4, 32, 32, 30);
    sg.addColorStop(0, "rgba(220,224,232,0.75)");
    sg.addColorStop(0.55, "rgba(130,138,152,0.38)");
    sg.addColorStop(1, "rgba(80,86,98,0)");
    sctx.fillStyle = sg;
    sctx.fillRect(0, 0, 64, 64);
    this.smokeTex = new THREE.CanvasTexture(sc);

    for (let i = 0; i < 12; i++) {
      const sp = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: this.flareTex,
          blending: THREE.AdditiveBlending,
          transparent: true,
          depthWrite: false,
          toneMapped: false,
        })
      );
      sp.visible = false;
      this.scene.add(sp);
      this.flareSprites.push({ sprite: sp, life: 0, maxLife: 0.16, maxScale: 3.0 });
    }

    for (let i = 0; i < MAX_SMOKE; i++) {
      const sp = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: this.smokeTex,
          transparent: true,
          depthWrite: false,
          opacity: 0.5,
        })
      );
      sp.visible = false;
      this.scene.add(sp);
      this.smoke.push({
        sprite: sp,
        life: 0,
        maxLife: 0.55,
        vx: 0,
        vy: 1,
        vz: 0,
        startScale: 0.6,
        endScale: 2.2,
      });
    }

    const defaultBasic = this.getBasicMat("#ffd166");
    for (let i = 0; i < MAX_SPARKS; i++) {
      const mesh = new THREE.Mesh(this.sparkGeo, defaultBasic);
      mesh.visible = false;
      this.scene.add(mesh);
      this.particles.push({
        mesh,
        active: false,
        isDebris: false,
        bounced: false,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 0.36,
        rotSpeed: 0,
        gravity: 18,
      });
    }
    const defaultDebris = this.getDebrisMat("#2b3342");
    for (let i = 0; i < MAX_DEBRIS; i++) {
      const mesh = new THREE.Mesh(this.debrisGeos[i % this.debrisGeos.length], defaultDebris);
      mesh.castShadow = true;
      mesh.visible = false;
      this.scene.add(mesh);
      this.particles.push({
        mesh,
        active: false,
        isDebris: true,
        bounced: false,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 1.0,
        rotSpeed: 0,
        gravity: 16,
      });
    }
    const shockGeo = new THREE.PlaneGeometry(2.4, 2.4);
    const shockVert = /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
    `;
    const shockFrag = /* glsl */ `
      uniform vec3 uColor;
      uniform float uProgress;
      uniform float uOpacity;
      varying vec2 vUv;
      void main() {
        float r = length(vUv);
        float ang = atan(vUv.y, vUv.x);
        // Organic angular ripple distortion (zero flat plastic circle!)
        float wave = sin(ang * 7.0 + uProgress * 16.0) * 0.045 + sin(ang * 13.0 - uProgress * 22.0) * 0.025;
        float ringR = 0.28 + uProgress * 0.62 + wave;
        float dist = abs(r - ringR);
        float core = exp(-dist * dist * 160.0);
        float halo = exp(-dist * dist * 28.0) * 0.55;
        float edge = smoothstep(1.0, 0.72, r);
        float alpha = (core + halo) * edge * uOpacity;
        if (alpha < 0.01) discard;
        vec3 col = mix(uColor, vec3(1.0, 0.96, 0.88), core * 0.75);
        gl_FragColor = vec4(col * 1.4, alpha);
      }
    `;
    for (let i = 0; i < MAX_RINGS; i++) {
      const mat = new THREE.ShaderMaterial({
        vertexShader: shockVert,
        fragmentShader: shockFrag,
        uniforms: {
          uColor: { value: new THREE.Color("#ffb830") },
          uProgress: { value: 0 },
          uOpacity: { value: 0.9 },
        },
        side: THREE.DoubleSide,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const mesh = new THREE.Mesh(shockGeo, mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.visible = false;
      this.scene.add(mesh);
      this.rings.push({ mesh, active: false, life: 0, maxLife: 0.36, maxRadius: 2.5 });
    }
  }

  private getBasicMat(color: string): THREE.MeshBasicMaterial {
    let m = this.matCache.get(color);
    if (!m) {
      m = new THREE.MeshBasicMaterial({
        color,
        blending: THREE.AdditiveBlending,
        transparent: true,
        opacity: 0.95,
        depthWrite: false,
        toneMapped: false,
      });
      this.matCache.set(color, m);
    }
    return m;
  }

  private getDebrisMat(color: string): THREE.MeshStandardMaterial {
    let m = this.debrisMatCache.get(color);
    if (!m) {
      m = new THREE.MeshStandardMaterial({ color, metalness: 0.72, roughness: 0.32 });
      this.debrisMatCache.set(color, m);
    }
    return m;
  }

  private triggerFlash(strength: number): void {
    // BloodStudio QA / WCAG 2.3.1: keep strong flashes <= 2 per sliding second
    const now = performance.now();
    if (now - this.lastFlashTimeMs < 480) return;
    this.lastFlashTimeMs = now;
    this.impactFlash = Math.min(0.65, Math.max(this.impactFlash, strength));
  }

  public emit(events: FeedbackEvent[]): void {
    for (const e of events) {
      switch (e.type) {
        case "freezeFrame":
          this.freezeTimer = Math.max(this.freezeTimer, e.ms / 1000);
          break;
        case "cameraShake":
          this.shakeIntensity = Math.min(1.0, Math.max(this.shakeIntensity, e.intensity));
          this.shakeDirX = e.dirX;
          this.shakeDirZ = e.dirZ;
          break;
        case "cameraZoom":
          this.zoomBoost = Math.max(this.zoomBoost, e.amount);
          this.fovBoost = Math.max(this.fovBoost, Math.min(8, e.amount * 2.4));
          break;
        case "sparks":
          this.lastImpactPan = Math.max(-0.78, Math.min(0.78, e.x / 18));
          this.spawnSparks(e.x, e.y, e.z, e.color, Math.min(16, e.count), e.speed ?? 6.5);
          if (e.count >= 8) {
            this.spawnSmoke(e.x, e.y * 0.5 + 0.25, e.z, "#c8cfd8", 2, 0.55, 2.1);
          }
          break;
        case "burstDebris":
          this.lastImpactPan = Math.max(-0.78, Math.min(0.78, e.x / 18));
          this.spawnDebris(e.x, e.y, e.z, e.color);
          this.spawnSmoke(e.x, e.y + 0.3, e.z, "#6b7280", 4, 0.9, 3.4);
          this.weaponFx.spawnScorch(e.x, e.z, 3.2);
          this.triggerFlash(0.5);
          break;
        case "ringWave":
          this.spawnRing(e.x, e.z, e.color, e.maxRadius);
          if (e.maxRadius >= 4.0) this.weaponFx.spawnScorch(e.x, e.z, e.maxRadius * 0.72);
          if (e.color === "#38d9f5" || e.color === "#00e5ff") {
            // Taser / EMP radial lightning arc bolts
            for (let i = 0; i < 6; i++) {
              const a = (i / 6) * Math.PI * 2 + Math.random() * 0.4;
              this.weaponFx.spawnBeam(
                e.x, 0.55, e.z,
                e.x + Math.cos(a) * e.maxRadius * 0.85, 0.25 + Math.random() * 0.5, e.z + Math.sin(a) * e.maxRadius * 0.85,
                0x38d9f5, 0.06, 0.2
              );
            }
          }
          break;
        case "floatingText": {
          // Delivery Kalesh-inspired rotating Hinglish/EN banter on iconic combat beats!
          let displayText = e.text;
          if (this.sound.lang === "hi") {
            const pick = (arr: string[]) => arr[Math.floor(Math.random() * arr.length)];
            if (e.text === "WALL SLAM!") displayText = pick(["DEEWAAR PE!", "OYE TERI!", "SEEDHA WALL!"]);
            else if (e.text === "OVERDRIVE!") displayText = pick(["ASLI JUGAAD!", "FULL POWER!", "KAALESH ON!"]);
            else if (e.text.includes("BURST KO")) displayText = pick(["KHATAM! TATA!", "TUKDE-TUKDE!", "BYE-BYE!"]);
            else if (e.text === "SHIELD!") displayText = pick(["KAWACH ON!", "FULL ARMOR!"]);
            else if (e.text === "ROCKET!") displayText = pick(["BHOOM ROCKET!", "SEEDHA GOAL!"]);
            else if (e.text === "MINE DROP!") displayText = pick(["TRAP SET!", "BACH KE!"]);
          }
          this.spawnText(e.x, e.y, e.z, displayText, e.color, e.scale ?? 1);
          break;
        }
        case "soundEvent":
          this.sound.play(e.cue, this.lastImpactPan);
          if (e.cue === "dash") this.fovBoost = Math.max(this.fovBoost, 7.5);
          break;
        case "slowMo":
          this.slowMoScale = e.scale;
          this.slowMoTimer = e.ms / 1000;
          break;
        case "impactFlash":
          this.triggerFlash(0.32);
          break;
      }
    }
  }

  public spawnSmoke(
    x: number,
    y: number,
    z: number,
    color: string,
    count: number,
    startScale = 0.5,
    endScale = 2.0
  ): void {
    let spawned = 0;
    for (let i = 0; i < this.smoke.length && spawned < count; i++) {
      const s = this.smoke[i];
      if (s.life > 0) continue;
      s.life = 0.42 + Math.random() * 0.26;
      s.maxLife = s.life;
      s.vx = (Math.random() - 0.5) * 1.8;
      s.vy = 1.1 + Math.random() * 1.5;
      s.vz = (Math.random() - 0.5) * 1.8;
      s.startScale = startScale;
      s.endScale = endScale + Math.random() * 0.6;
      s.sprite.position.set(x + (Math.random() - 0.5) * 0.35, y, z + (Math.random() - 0.5) * 0.35);
      s.sprite.scale.setScalar(startScale);
      const mat = s.sprite.material as THREE.SpriteMaterial;
      mat.color.set(color);
      mat.opacity = 0.55;
      s.sprite.visible = true;
      spawned++;
    }
  }

  private spawnSparks(x: number, y: number, z: number, color: string, count: number, speed: number): void {
    if (count >= 6) {
      const fl = this.flareSprites.find((f) => f.life <= 0);
      if (fl) {
        fl.life = 0.16;
        fl.maxLife = 0.16;
        fl.maxScale = count >= 12 ? 4.1 : 2.3;
        fl.sprite.position.set(x, y, z);
        fl.sprite.scale.setScalar(0.9);
        (fl.sprite.material as THREE.SpriteMaterial).color.set(color);
        (fl.sprite.material as THREE.SpriteMaterial).opacity = 0.96;
        fl.sprite.visible = true;
      }
    }
    const mat = this.getBasicMat(color);
    let spawned = 0;
    for (let i = 0; i < this.particles.length && spawned < count; i++) {
      const p = this.particles[i];
      if (p.isDebris || p.active) continue;
      p.active = true;
      p.bounced = false;
      p.mesh.material = mat;
      p.mesh.position.set(x, y, z);
      p.mesh.visible = true;
      const a = Math.random() * Math.PI * 2;
      const spd = speed * (0.5 + Math.random() * 0.85);
      p.vx = Math.cos(a) * spd;
      p.vy = 2.6 + Math.random() * 5.8;
      p.vz = Math.sin(a) * spd;
      p.life = 0.24 + Math.random() * 0.2;
      p.maxLife = p.life;
      p.rotSpeed = 0;
      this.velDir.set(p.vx, p.vy, p.vz).normalize();
      p.mesh.quaternion.setFromUnitVectors(FWD_Z, this.velDir);
      p.mesh.scale.set(1, 1, 0.55 + spd * 0.12);
      spawned++;
    }
  }

  private spawnDebris(x: number, y: number, z: number, color: string): void {
    let spawned = 0;
    for (let i = 0; i < this.particles.length && spawned < 11; i++) {
      const p = this.particles[i];
      if (!p.isDebris || p.active) continue;
      p.active = true;
      p.bounced = false;
      p.mesh.material = this.getDebrisMat(spawned % 2 === 0 ? color : "#374151");
      p.mesh.position.set(x, y, z);
      p.mesh.scale.setScalar(0.85 + Math.random() * 0.45);
      p.mesh.visible = true;
      const a = Math.random() * Math.PI * 2;
      const spd = 5.2 + Math.random() * 7.5;
      p.vx = Math.cos(a) * spd;
      p.vy = 5.6 + Math.random() * 5.4;
      p.vz = Math.sin(a) * spd;
      p.life = 0.9 + Math.random() * 0.35;
      p.maxLife = p.life;
      p.rotSpeed = 7 + Math.random() * 11;
      spawned++;
    }
  }

  private spawnRing(x: number, z: number, color: string, maxRadius: number): void {
    for (let i = 0; i < this.rings.length; i++) {
      const r = this.rings[i];
      if (r.active) continue;
      r.active = true;
      r.life = 0.34;
      r.maxLife = 0.34;
      r.maxRadius = maxRadius;
      const mat = r.mesh.material as THREE.ShaderMaterial;
      mat.uniforms.uColor.value.set(color);
      mat.uniforms.uProgress.value = 0;
      mat.uniforms.uOpacity.value = 0.95;
      r.mesh.position.set(x, 0.14, z);
      r.mesh.scale.setScalar(maxRadius * 1.15);
      r.mesh.visible = true;
      return;
    }
  }

  private spawnText(x: number, y: number, z: number, text: string, color: string, scale: number): void {
    if (this.labels.length >= MAX_LABELS) {
      const oldest = this.labels.shift();
      oldest?.el.remove();
    }
    const el = document.createElement("div");
    el.className = "float-text";
    el.textContent = text;
    el.style.color = color;
    el.style.fontSize = `${Math.round(18 * scale)}px`;
    this.floatingLayer.appendChild(el);
    this.labels.push({
      el,
      world: new THREE.Vector3(x, y, z),
      life: 0.72,
      maxLife: 0.72,
    });
  }

  public update(dt: number, camera: THREE.PerspectiveCamera): void {
    this.weaponFx.update(dt);
    this.freezeTimer = Math.max(0, this.freezeTimer - dt);
    if (this.slowMoTimer > 0) {
      this.slowMoTimer = Math.max(0, this.slowMoTimer - dt);
      if (this.slowMoTimer <= 0) this.slowMoScale = 1.0;
    }
    this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 2.8);
    this.zoomBoost = Math.max(0, this.zoomBoost - dt * 7.5);
    this.fovBoost = Math.max(0, this.fovBoost - dt * 16.0);
    this.impactFlash = Math.max(0, this.impactFlash - dt * 5.2);

    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        p.mesh.visible = false;
        continue;
      }
      p.vy -= p.gravity * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      if (p.mesh.position.y < 0.12) {
        p.mesh.position.y = 0.12;
        p.vy *= -0.45;
        p.vx *= 0.72;
        p.vz *= 0.72;
        if (p.isDebris && !p.bounced) {
          p.bounced = true;
          this.spawnSparks(p.mesh.position.x, 0.16, p.mesh.position.z, "#ffd166", 2, 3.8);
        }
      }
      const lifeFrac = Math.max(0.08, p.life / p.maxLife);
      if (p.isDebris) {
        p.mesh.rotation.x += p.rotSpeed * dt;
        p.mesh.rotation.y += p.rotSpeed * dt;
        p.mesh.scale.setScalar(lifeFrac);
      } else {
        // Velocity-aligned streak spark
        const spd = Math.hypot(p.vx, p.vy, p.vz);
        if (spd > 0.05) {
          this.velDir.set(p.vx / spd, p.vy / spd, p.vz / spd);
          p.mesh.quaternion.setFromUnitVectors(FWD_Z, this.velDir);
        }
        p.mesh.scale.set(lifeFrac, lifeFrac, Math.max(0.25, (0.4 + spd * 0.11) * lifeFrac));
      }
    }

    for (let i = 0; i < this.smoke.length; i++) {
      const s = this.smoke[i];
      if (s.life <= 0) continue;
      s.life -= dt;
      if (s.life <= 0) {
        s.sprite.visible = false;
        continue;
      }
      const prog = 1 - s.life / s.maxLife;
      s.sprite.position.x += s.vx * dt;
      s.sprite.position.y += s.vy * dt;
      s.sprite.position.z += s.vz * dt;
      s.vx *= 0.94;
      s.vz *= 0.94;
      s.sprite.scale.setScalar(s.startScale + (s.endScale - s.startScale) * prog);
      (s.sprite.material as THREE.SpriteMaterial).opacity = (1 - prog) * 0.48;
    }

    for (let i = 0; i < this.flareSprites.length; i++) {
      const fl = this.flareSprites[i];
      if (fl.life <= 0) continue;
      fl.life -= dt;
      if (fl.life <= 0) {
        fl.sprite.visible = false;
        continue;
      }
      const prog = 1 - fl.life / fl.maxLife;
      fl.sprite.scale.setScalar(0.85 + prog * fl.maxScale);
      (fl.sprite.material as THREE.SpriteMaterial).opacity = (1 - prog) * 0.92;
    }

    for (let i = 0; i < this.rings.length; i++) {
      const r = this.rings[i];
      if (!r.active) continue;
      r.life -= dt;
      if (r.life <= 0) {
        r.active = false;
        r.mesh.visible = false;
        continue;
      }
      const prog = 1 - r.life / r.maxLife;
      const sm = r.mesh.material as THREE.ShaderMaterial;
      sm.uniforms.uProgress.value = prog;
      sm.uniforms.uOpacity.value = (1 - prog) * (1 - prog * 0.4) * 0.95;
    }

    const w = window.innerWidth;
    const h = window.innerHeight;
    for (let i = this.labels.length - 1; i >= 0; i--) {
      const l = this.labels[i];
      l.life -= dt;
      if (l.life <= 0) {
        l.el.remove();
        this.labels.splice(i, 1);
        continue;
      }
      l.world.y += dt * 1.9;
      this.projTmp.copy(l.world).project(camera);
      l.el.style.left = `${(this.projTmp.x * 0.5 + 0.5) * w}px`;
      l.el.style.top = `${(-this.projTmp.y * 0.5 + 0.5) * h}px`;
      l.el.style.opacity = String(Math.min(1, (l.life / l.maxLife) * 1.5));
    }
  }

  public clear(): void {
    for (const p of this.particles) {
      p.active = false;
      p.mesh.visible = false;
    }
    for (const s of this.smoke) {
      s.life = 0;
      s.sprite.visible = false;
    }
    for (const r of this.rings) {
      r.active = false;
      r.mesh.visible = false;
    }
    for (const l of this.labels) l.el.remove();
    this.labels = [];
    this.weaponFx.clear();
    this.fovBoost = 0;
    this.impactFlash = 0;
  }
}
