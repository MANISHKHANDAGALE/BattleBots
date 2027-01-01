import * as THREE from "three";

interface Beam {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
  baseRadius: number;
}

interface SwingArc {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
  spinSpeed: number;
}

interface ScorchDecal {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
}

interface FlamePulse {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
  maxLen: number;
  mat: THREE.ShaderMaterial;
}

interface MuzzleFlash {
  sprite: THREE.Sprite;
  life: number;
  maxLife: number;
  maxScale: number;
}

interface FlashLight {
  light: THREE.PointLight;
  life: number;
  maxLife: number;
  maxIntensity: number;
}

const UP_Y = new THREE.Vector3(0, 1, 0);

function makeSoftGlowTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext("2d")!;
  const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.28, "rgba(255,245,220,0.85)");
  g.addColorStop(0.62, "rgba(255,255,255,0.22)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

function makeFeatheredBeamTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 128;
  const ctx = c.getContext("2d")!;
  // Vertical fade at both beam ends (zero hard cuts!)
  const vg = ctx.createLinearGradient(0, 0, 0, 128);
  vg.addColorStop(0, "rgba(255,255,255,0)");
  vg.addColorStop(0.14, "rgba(255,255,255,1)");
  vg.addColorStop(0.86, "rgba(255,255,255,1)");
  vg.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, 64, 128);
  return new THREE.CanvasTexture(c);
}

const FLAME_VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormalView;
  void main() {
    vUv = uv;
    vNormalView = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FLAME_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uOpacity;
  uniform vec3 uColorHot;
  uniform vec3 uColorMid;
  uniform vec3 uColorTip;
  varying vec2 vUv;
  varying vec3 vNormalView;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }
  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash(i);
    float b = hash(i + vec2(1.0, 0.0));
    float c = hash(i + vec2(0.0, 1.0));
    float d = hash(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  void main() {
    float n = noise(vec2(vUv.x * 5.0, vUv.y * 4.0 - uTime * 9.0)) * 0.65
            + noise(vec2(vUv.x * 11.0, vUv.y * 8.0 - uTime * 15.0)) * 0.35;
    float rimFade = pow(max(0.0, abs(vNormalView.z)), 0.72);
    float tipFade = smoothstep(1.0, 0.12, vUv.y + (n - 0.5) * 0.25);
    float baseFade = smoothstep(0.0, 0.14, vUv.y);
    float alpha = rimFade * tipFade * baseFade * uOpacity * (0.65 + n * 0.55);
    if (alpha < 0.01) discard;
    vec3 col = mix(uColorHot, uColorMid, smoothstep(0.05, 0.5, vUv.y));
    col = mix(col, uColorTip, smoothstep(0.45, 0.95, vUv.y));
    gl_FragColor = vec4(col * (1.25 + n * 0.45), alpha);
  }
`;

/**
 * Zero-GC pooled weapon VFX engine (Micro-Detail Polish v2):
 *  - Custom GLSL turbulent soft-edge flame shader (zero hard cone edges!)
 *  - Feathered gradient beams & melee swing ribbons
 *  - Soft 2-layer muzzle flash billboards
 *  - Cooling-ember soot scorch decals
 *  - Pooled dynamic PointLight flashes that illuminate nearby steel & floor seams
 */
export class WeaponFxPool {
  private beams: Beam[] = [];
  private arcs: SwingArc[] = [];
  private scorches: ScorchDecal[] = [];
  private flames: FlamePulse[] = [];
  private flashes: MuzzleFlash[] = [];
  private lights: FlashLight[] = [];
  private tmpA = new THREE.Vector3();
  private tmpB = new THREE.Vector3();
  private tmpDir = new THREE.Vector3();
  private clock = 0;

  constructor(private scene: THREE.Scene) {
    const softGlowTex = makeSoftGlowTexture();
    const beamTex = makeFeatheredBeamTexture();

    const beamGeo = new THREE.CylinderGeometry(1, 1, 1, 10, 1, true);
    for (let i = 0; i < 12; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0x38d9f5,
        map: beamTex,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(beamGeo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.beams.push({ mesh, life: 0, maxLife: 0.22, baseRadius: 0.08 });
    }

    const arcGeo = new THREE.RingGeometry(0.55, 1.48, 24, 1, 0, Math.PI * 0.78);
    arcGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < 8; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffb830,
        map: softGlowTex,
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(arcGeo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.arcs.push({ mesh, life: 0, maxLife: 0.22, spinSpeed: 10 });
    }

    // Multi-ring soot + subtle cooling-ember center decal
    const scorchCanvas = document.createElement("canvas");
    scorchCanvas.width = 128;
    scorchCanvas.height = 128;
    const sctx = scorchCanvas.getContext("2d")!;
    const sg = sctx.createRadialGradient(64, 64, 3, 64, 64, 60);
    sg.addColorStop(0, "rgba(255,110,24,0.34)");
    sg.addColorStop(0.22, "rgba(28,16,12,0.72)");
    sg.addColorStop(0.58, "rgba(14,14,18,0.42)");
    sg.addColorStop(1, "rgba(0,0,0,0)");
    sctx.fillStyle = sg;
    sctx.fillRect(0, 0, 128, 128);
    const scorchTex = new THREE.CanvasTexture(scorchCanvas);
    const scorchGeo = new THREE.PlaneGeometry(1, 1);
    scorchGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < 16; i++) {
      const mat = new THREE.MeshBasicMaterial({
        map: scorchTex,
        transparent: true,
        opacity: 0.65,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      });
      const mesh = new THREE.Mesh(scorchGeo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.scorches.push({ mesh, life: 0, maxLife: 12.0 });
    }

    // Custom GLSL soft turbulent flame cones (zero sharp polygon edges!)
    const flameGeo = new THREE.CylinderGeometry(0.14, 0.42, 1.0, 14, 1, true);
    flameGeo.translate(0, 0.5, 0);
    flameGeo.rotateX(Math.PI / 2);
    for (let i = 0; i < 12; i++) {
      const mat = new THREE.ShaderMaterial({
        vertexShader: FLAME_VERT,
        fragmentShader: FLAME_FRAG,
        uniforms: {
          uTime: { value: 0 },
          uOpacity: { value: 0.9 },
          uColorHot: { value: new THREE.Color(0xfff4c2) },
          uColorMid: { value: new THREE.Color(0xff9914) },
          uColorTip: { value: new THREE.Color(0xff3b14) },
        },
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(flameGeo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.flames.push({ mesh, life: 0, maxLife: 0.24, maxLen: 2.2, mat });
    }

    // Soft radial muzzle flash billboards
    for (let i = 0; i < 12; i++) {
      const mat = new THREE.SpriteMaterial({
        map: softGlowTex,
        color: 0xffe49e,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.visible = false;
      this.scene.add(sprite);
      this.flashes.push({ sprite, life: 0, maxLife: 0.09, maxScale: 1.4 });
    }

    // Dynamic impact PointLight pool (2 mobile / 4 desktop)
    const isMobile = typeof window !== "undefined" && (window.matchMedia?.("(pointer: coarse)").matches || window.innerWidth <= 820);
    const maxLights = isMobile ? 2 : 4;
    for (let i = 0; i < maxLights; i++) {
      const light = new THREE.PointLight(0xffb830, 0, 8.5, 2);
      light.visible = false;
      this.scene.add(light);
      this.lights.push({ light, life: 0, maxLife: 0.14, maxIntensity: 6 });
    }
  }

  public spawnMuzzleFlash(x: number, y: number, z: number, color: number | string = 0xffe49e, scale = 1.45, duration = 0.09): void {
    const slot = this.flashes.find((f) => f.life <= 0) ?? this.flashes[0];
    slot.sprite.position.set(x, y, z);
    slot.sprite.scale.setScalar(scale * 0.45);
    const mat = slot.sprite.material as THREE.SpriteMaterial;
    mat.color.set(color);
    mat.opacity = 0.95;
    slot.maxScale = scale;
    slot.life = duration;
    slot.maxLife = duration;
    slot.sprite.visible = true;
  }

  public spawnLightFlash(x: number, y: number, z: number, color: number | string, intensity = 5.5, duration = 0.14): void {
    const slot = this.lights.find((l) => l.life <= 0) ?? this.lights[0];
    slot.light.position.set(x, y + 0.35, z);
    slot.light.color.set(color);
    slot.light.intensity = intensity;
    slot.maxIntensity = intensity;
    slot.life = duration;
    slot.maxLife = duration;
    slot.light.visible = true;
  }

  public spawnBeam(
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number,
    color: number | string = 0x38d9f5,
    radius = 0.08,
    duration = 0.22
  ): void {
    const slot = this.beams.find((b) => b.life <= 0);
    if (!slot) return;
    this.tmpA.set(ax, ay, az);
    this.tmpB.set(bx, by, bz);
    this.tmpDir.subVectors(this.tmpB, this.tmpA);
    const len = Math.max(0.05, this.tmpDir.length());
    this.tmpDir.divideScalar(len);

    slot.mesh.position.addVectors(this.tmpA, this.tmpB).multiplyScalar(0.5);
    slot.mesh.quaternion.setFromUnitVectors(UP_Y, this.tmpDir);
    slot.mesh.scale.set(radius, len, radius);
    (slot.mesh.material as THREE.MeshBasicMaterial).color.set(color);
    (slot.mesh.material as THREE.MeshBasicMaterial).opacity = 0.92;
    slot.baseRadius = radius;
    slot.life = duration;
    slot.maxLife = duration;
    slot.mesh.visible = true;

    this.spawnMuzzleFlash(ax, ay, az, color, Math.max(0.95, radius * 12), 0.1);
    this.spawnLightFlash(ax, ay, az, color, 4.8, 0.12);
  }

  public spawnSwingArc(
    x: number,
    y: number,
    z: number,
    yaw: number,
    color: number | string = 0xffb830,
    scale = 1.5,
    duration = 0.22
  ): void {
    const slot = this.arcs.find((a) => a.life <= 0);
    if (!slot) return;
    slot.mesh.position.set(x, y, z);
    slot.mesh.rotation.set(0, -yaw, 0);
    slot.mesh.scale.setScalar(scale);
    (slot.mesh.material as THREE.MeshBasicMaterial).color.set(color);
    (slot.mesh.material as THREE.MeshBasicMaterial).opacity = 0.78;
    slot.spinSpeed = 12;
    slot.life = duration;
    slot.maxLife = duration;
    slot.mesh.visible = true;
  }

  public spawnScorch(x: number, z: number, diameter = 2.4): void {
    let slot = this.scorches.find((s) => s.life <= 0);
    if (!slot) slot = this.scorches[0];
    slot.mesh.position.set(x, 0.032, z);
    slot.mesh.rotation.y = Math.random() * Math.PI * 2;
    slot.mesh.scale.setScalar(diameter);
    (slot.mesh.material as THREE.MeshBasicMaterial).opacity = 0.7;
    slot.life = 12.0;
    slot.maxLife = 12.0;
    slot.mesh.visible = true;
    this.spawnLightFlash(x, 0.2, z, 0xff7a18, 6.2, 0.16);
  }

  public spawnFlameCone(
    x: number,
    y: number,
    z: number,
    yaw: number,
    color: number | string = 0xff7a18,
    maxLen = 2.4,
    duration = 0.24
  ): void {
    const slot = this.flames.find((f) => f.life <= 0);
    if (!slot) return;
    slot.mesh.position.set(x, y, z);
    slot.mesh.rotation.set(0, -yaw + Math.PI / 2, 0);
    slot.mesh.scale.set(0.65, 0.65, 0.3);
    slot.mat.uniforms.uColorMid.value.set(color);
    slot.mat.uniforms.uOpacity.value = 0.9;
    slot.maxLen = maxLen;
    slot.life = duration;
    slot.maxLife = duration;
    slot.mesh.visible = true;

    this.spawnMuzzleFlash(x, y, z, color, 1.05, 0.11);
  }

  public update(dt: number): void {
    this.clock += dt;
    for (const b of this.beams) {
      if (b.life <= 0) continue;
      b.life -= dt;
      if (b.life <= 0) {
        b.mesh.visible = false;
        continue;
      }
      const f = b.life / b.maxLife;
      b.mesh.scale.x = b.baseRadius * (0.35 + f * 0.85);
      b.mesh.scale.z = b.baseRadius * (0.35 + f * 0.85);
      (b.mesh.material as THREE.MeshBasicMaterial).opacity = f * 0.92;
    }
    for (const a of this.arcs) {
      if (a.life <= 0) continue;
      a.life -= dt;
      if (a.life <= 0) {
        a.mesh.visible = false;
        continue;
      }
      const f = a.life / a.maxLife;
      a.mesh.rotation.y += a.spinSpeed * dt;
      (a.mesh.material as THREE.MeshBasicMaterial).opacity = f * 0.72;
    }
    for (const s of this.scorches) {
      if (s.life <= 0) continue;
      s.life -= dt;
      if (s.life <= 0) {
        s.mesh.visible = false;
        continue;
      }
      const f = Math.min(1, s.life / 3.0);
      (s.mesh.material as THREE.MeshBasicMaterial).opacity = f * 0.65;
    }
    for (const fl of this.flames) {
      if (fl.life <= 0) continue;
      fl.life -= dt;
      if (fl.life <= 0) {
        fl.mesh.visible = false;
        continue;
      }
      const prog = 1 - fl.life / fl.maxLife;
      const sc = 0.58 + prog * 0.85;
      fl.mesh.scale.set(sc, sc, 0.35 + prog * fl.maxLen);
      fl.mat.uniforms.uTime.value = this.clock;
      fl.mat.uniforms.uOpacity.value = Math.sin(Math.min(1, fl.life / fl.maxLife) * Math.PI * 0.65) * 0.95;
    }
    for (const f of this.flashes) {
      if (f.life <= 0) continue;
      f.life -= dt;
      if (f.life <= 0) {
        f.sprite.visible = false;
        continue;
      }
      const prog = 1 - f.life / f.maxLife;
      const sc = f.maxScale * (0.4 + Math.sin(prog * Math.PI * 0.65) * 0.85);
      f.sprite.scale.setScalar(sc);
      (f.sprite.material as THREE.SpriteMaterial).opacity = (1 - prog) * (1 - prog);
    }
    for (const l of this.lights) {
      if (l.life <= 0) continue;
      l.life -= dt;
      if (l.life <= 0) {
        l.light.visible = false;
        continue;
      }
      const f = l.life / l.maxLife;
      l.light.intensity = l.maxIntensity * f * f;
    }
  }

  public clear(): void {
    for (const b of this.beams) { b.life = 0; b.mesh.visible = false; }
    for (const a of this.arcs) { a.life = 0; a.mesh.visible = false; }
    for (const s of this.scorches) { s.life = 0; s.mesh.visible = false; }
    for (const fl of this.flames) { fl.life = 0; fl.mesh.visible = false; }
    for (const f of this.flashes) { f.life = 0; f.sprite.visible = false; }
    for (const l of this.lights) { l.life = 0; l.light.visible = false; }
  }
}
