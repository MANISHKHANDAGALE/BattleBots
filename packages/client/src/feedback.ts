import * as THREE from "three";
import type { FeedbackEvent } from "@jugaad-wars/shared";
import type { SoundEngine } from "./audio.js";

interface Particle {
  mesh: THREE.Mesh;
  active: boolean;
  isDebris: boolean;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  rotSpeed: number;
  gravity: number;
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

const MAX_SPARKS = 90;
const MAX_DEBRIS = 40;
const MAX_RINGS = 14;
const MAX_LABELS = 14;

/**
 * Zero-GC pooled FeedbackBus (MMFeedbacks-style juice primitives):
 * Reuses pre-allocated meshes & cached materials to eliminate frame stutters/lag
 * during intense multi-bot combat.
 */
export class FeedbackBus {
  private particles: Particle[] = [];
  private rings: RingWave[] = [];
  private labels: FloatingLabel[] = [];
  private sparkGeo = new THREE.BoxGeometry(0.08, 0.08, 0.65);
  private debrisGeo = new THREE.BoxGeometry(0.4, 0.26, 0.4);
  private ringGeo = new THREE.RingGeometry(0.74, 1.0, 28);
  private matCache = new Map<string, THREE.MeshBasicMaterial>();
  private debrisMatCache = new Map<string, THREE.MeshStandardMaterial>();
  private flareSprites: Array<{ sprite: THREE.Sprite; life: number; maxLife: number; maxScale: number }> = [];
  private flareTex: THREE.CanvasTexture;
  private projTmp = new THREE.Vector3();

  public freezeTimer = 0;
  public slowMoTimer = 0;
  public slowMoScale = 1.0;
  public shakeIntensity = 0;
  public shakeDirX = 0;
  public shakeDirZ = 0;
  public zoomBoost = 0;
  public fovBoost = 0;

  constructor(
    private scene: THREE.Scene,
    private floatingLayer: HTMLElement,
    private sound: SoundEngine
  ) {
    // Soft radial glow sprite texture (Effekseer-style additive impact flash!)
    const fc = document.createElement("canvas");
    fc.width = 64;
    fc.height = 64;
    const fctx = fc.getContext("2d")!;
    const fg = fctx.createRadialGradient(32, 32, 2, 32, 32, 32);
    fg.addColorStop(0, "rgba(255,255,255,1)");
    fg.addColorStop(0.35, "rgba(255,210,120,0.85)");
    fg.addColorStop(1, "rgba(255,120,20,0)");
    fctx.fillStyle = fg;
    fctx.fillRect(0, 0, 64, 64);
    this.flareTex = new THREE.CanvasTexture(fc);

    for (let i = 0; i < 10; i++) {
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
      this.flareSprites.push({ sprite: sp, life: 0, maxLife: 0.18, maxScale: 3.0 });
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
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 0.4,
        rotSpeed: 0,
        gravity: 16,
      });
    }
    const defaultDebris = this.getDebrisMat("#2b3342");
    for (let i = 0; i < MAX_DEBRIS; i++) {
      const mesh = new THREE.Mesh(this.debrisGeo, defaultDebris);
      mesh.visible = false;
      this.scene.add(mesh);
      this.particles.push({
        mesh,
        active: false,
        isDebris: true,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 1.0,
        rotSpeed: 0,
        gravity: 15,
      });
    }
    for (let i = 0; i < MAX_RINGS; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: "#ffb830",
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.ringGeo, mat);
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
        opacity: 0.92,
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
      m = new THREE.MeshStandardMaterial({ color, metalness: 0.55, roughness: 0.42 });
      this.debrisMatCache.set(color, m);
    }
    return m;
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
          this.spawnSparks(e.x, e.y, e.z, e.color, Math.min(14, e.count), e.speed ?? 6);
          break;
        case "burstDebris":
          this.spawnDebris(e.x, e.y, e.z, e.color);
          break;
        case "ringWave":
          this.spawnRing(e.x, e.z, e.color, e.maxRadius);
          break;
        case "floatingText":
          this.spawnText(e.x, e.y, e.z, e.text, e.color, e.scale ?? 1);
          break;
        case "soundEvent":
          this.sound.play(e.cue);
          if (e.cue === "dash") this.fovBoost = Math.max(this.fovBoost, 7.5);
          break;
        case "slowMo":
          this.slowMoScale = e.scale;
          this.slowMoTimer = e.ms / 1000;
          break;
        case "impactFlash":
          break;
      }
    }
  }

  private spawnSparks(x: number, y: number, z: number, color: string, count: number, speed: number): void {
    // Trigger one crisp Effekseer-style additive impact flash flare on heavy bursts!
    if (count >= 6) {
      const fl = this.flareSprites.find((f) => f.life <= 0);
      if (fl) {
        fl.life = 0.18;
        fl.maxLife = 0.18;
        fl.maxScale = count >= 12 ? 3.8 : 2.2;
        fl.sprite.position.set(x, y, z);
        fl.sprite.scale.setScalar(0.8);
        (fl.sprite.material as THREE.SpriteMaterial).color.set(color);
        (fl.sprite.material as THREE.SpriteMaterial).opacity = 0.95;
        fl.sprite.visible = true;
      }
    }
    const mat = this.getBasicMat(color);
    let spawned = 0;
    for (let i = 0; i < this.particles.length && spawned < count; i++) {
      const p = this.particles[i];
      if (p.isDebris || p.active) continue;
      p.active = true;
      p.mesh.material = mat;
      p.mesh.position.set(x, y, z);
      p.mesh.scale.setScalar(1);
      p.mesh.visible = true;
      const a = Math.random() * Math.PI * 2;
      const spd = speed * (0.45 + Math.random() * 0.75);
      p.vx = Math.cos(a) * spd;
      p.vy = 2.8 + Math.random() * 5.2;
      p.vz = Math.sin(a) * spd;
      p.life = 0.28 + Math.random() * 0.18;
      p.maxLife = p.life;
      p.rotSpeed = 9 + Math.random() * 11;
      spawned++;
    }
  }

  private spawnDebris(x: number, y: number, z: number, color: string): void {
    let spawned = 0;
    for (let i = 0; i < this.particles.length && spawned < 9; i++) {
      const p = this.particles[i];
      if (!p.isDebris || p.active) continue;
      p.active = true;
      p.mesh.material = this.getDebrisMat(spawned % 2 === 0 ? color : "#2b3342");
      p.mesh.position.set(x, y, z);
      p.mesh.scale.setScalar(1);
      p.mesh.visible = true;
      const a = Math.random() * Math.PI * 2;
      const spd = 5 + Math.random() * 7;
      p.vx = Math.cos(a) * spd;
      p.vy = 5.5 + Math.random() * 5;
      p.vz = Math.sin(a) * spd;
      p.life = 0.85 + Math.random() * 0.3;
      p.maxLife = p.life;
      p.rotSpeed = 8 + Math.random() * 10;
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
      const mat = r.mesh.material as THREE.MeshBasicMaterial;
      mat.color.set(color);
      mat.opacity = 0.9;
      r.mesh.position.set(x, 0.14, z);
      r.mesh.scale.setScalar(0.3);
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
    this.freezeTimer = Math.max(0, this.freezeTimer - dt);
    if (this.slowMoTimer > 0) {
      this.slowMoTimer = Math.max(0, this.slowMoTimer - dt);
      if (this.slowMoTimer <= 0) this.slowMoScale = 1.0;
    }
    this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 2.8);
    this.zoomBoost = Math.max(0, this.zoomBoost - dt * 7.5);
    this.fovBoost = Math.max(0, this.fovBoost - dt * 16.0);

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
        p.vx *= 0.7;
        p.vz *= 0.7;
      }
      p.mesh.rotation.x += p.rotSpeed * dt;
      p.mesh.rotation.y += p.rotSpeed * dt;
      p.mesh.scale.setScalar(Math.max(0.08, p.life / p.maxLife));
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
      fl.sprite.scale.setScalar(0.8 + prog * fl.maxScale);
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
      r.mesh.scale.setScalar(0.3 + prog * r.maxRadius);
      (r.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - prog) * 0.9;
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
    for (const r of this.rings) {
      r.active = false;
      r.mesh.visible = false;
    }
    for (const l of this.labels) l.el.remove();
    this.labels = [];
    this.fovBoost = 0;
  }
}
