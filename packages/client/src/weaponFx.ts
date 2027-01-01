import * as THREE from "three";

interface Beam {
  mesh: THREE.Mesh;
  bolt: THREE.Line;
  boltPos: Float32Array;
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

interface LandingRing {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
  radius: number;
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

const ARC_SLASH_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const ARC_SLASH_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uOpacity;
  uniform vec3 uColor;
  varying vec2 vUv;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y);
  }
  void main() {
    // Taper both ends into a razor-sharp crescent smear with animated trailing streaks!
    float arcT = smoothstep(0.0, 0.25, vUv.x) * smoothstep(1.0, 0.35, vUv.x);
    float radT = smoothstep(0.0, 0.35, vUv.y) * smoothstep(1.0, 0.15, vUv.y);
    float n = noise(vec2(vUv.x * 10.0 - uTime * 14.0, vUv.y * 4.0));
    float alpha = arcT * radT * uOpacity * (0.55 + n * 0.65);
    if (alpha < 0.01) discard;
    vec3 col = mix(uColor, vec3(1.0, 0.97, 0.88), smoothstep(0.5, 0.95, vUv.x * radT));
    gl_FragColor = vec4(col * 1.35, alpha);
  }
`;

/**
 * Zero-GC pooled weapon VFX engine (GPU Gems 1/2 & Real-Time Rendering):
 *  - Jagged midpoint-displaced plasma/lightning arcs + soft additive core halo
 *  - Custom GLSL turbulent soft-edge flame shader (zero hard cone edges!)
 *  - Tapered GLSL crescent slash ribbons for melee swings
 *  - Soft radial muzzle flash billboards & cooling-ember soot scorch decals
 *  - Pooled dynamic PointLight flashes that illuminate nearby steel & floor seams
 */
export class WeaponFxPool {
  private beams: Beam[] = [];
  private arcs: SwingArc[] = [];
  private scorches: ScorchDecal[] = [];
  private flames: FlamePulse[] = [];
  private flashes: MuzzleFlash[] = [];
  private lights: FlashLight[] = [];
  private landingRings: LandingRing[] = [];
  private tmpA = new THREE.Vector3();
  private tmpB = new THREE.Vector3();
  private tmpDir = new THREE.Vector3();
  private clock = 0;

  constructor(private scene: THREE.Scene) {
    const softGlowTex = makeSoftGlowTexture();
    const beamTex = makeFeatheredBeamTexture();

    const BOLT_SEGS = 12;
    const beamGeo = new THREE.CylinderGeometry(1, 1, 1, 10, 1, true);
    for (let i = 0; i < 12; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0x38d9f5,
        map: beamTex,
        transparent: true,
        opacity: 0.38,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(beamGeo, mat);
      mesh.visible = false;
      this.scene.add(mesh);

      // Jagged white-hot plasma/lightning filament overlaid on the soft halo!
      const boltPos = new Float32Array((BOLT_SEGS + 1) * 3);
      const boltGeo = new THREE.BufferGeometry();
      boltGeo.setAttribute("position", new THREE.BufferAttribute(boltPos, 3));
      const boltMat = new THREE.LineBasicMaterial({
        color: 0xf4fcff,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      });
      const bolt = new THREE.Line(boltGeo, boltMat);
      bolt.visible = false;
      this.scene.add(bolt);
      this.beams.push({ mesh, bolt, boltPos, life: 0, maxLife: 0.22, baseRadius: 0.08 });
    }

    // Tapered GLSL crescent slash ribbon (replaces flat ring slice!)
    const arcGeo = new THREE.RingGeometry(0.62, 1.55, 28, 2, 0, Math.PI * 0.85);
    arcGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < 8; i++) {
      const mat = new THREE.ShaderMaterial({
        vertexShader: ARC_SLASH_VERT,
        fragmentShader: ARC_SLASH_FRAG,
        uniforms: {
          uTime: { value: 0 },
          uOpacity: { value: 0.9 },
          uColor: { value: new THREE.Color(0xffb830) },
        },
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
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
    const ringGeo = new THREE.RingGeometry(0.76, 1.0, 32);
    ringGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < 8; i++) {
      const rMat = new THREE.MeshBasicMaterial({
        color: 0xffb830,
        transparent: true,
        opacity: 0.72,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const rMesh = new THREE.Mesh(ringGeo, rMat);
      rMesh.position.y = 0.08;
      rMesh.visible = false;
      this.scene.add(rMesh);
      this.landingRings.push({ mesh: rMesh, life: 0, maxLife: 0.5, radius: 2.2 });
    }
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
    slot.mesh.scale.set(radius * 2.1, len, radius * 2.1);
    (slot.mesh.material as THREE.MeshBasicMaterial).color.set(color);
    (slot.mesh.material as THREE.MeshBasicMaterial).opacity = 0.42;

    // Populate jagged recursive plasma filament vertices along A -> B!
    const segs = slot.boltPos.length / 3 - 1;
    const perpX = -this.tmpDir.z;
    const perpZ = this.tmpDir.x;
    const jitterAmp = Math.min(0.45, len * 0.065);
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const env = Math.sin(t * Math.PI); // pin endpoints cleanly to muzzle & target
      const jSide = (Math.random() - 0.5) * 2 * jitterAmp * env;
      const jUp = (Math.random() - 0.5) * 1.4 * jitterAmp * env;
      slot.boltPos[i * 3] = ax + (bx - ax) * t + perpX * jSide;
      slot.boltPos[i * 3 + 1] = ay + (by - ay) * t + jUp;
      slot.boltPos[i * 3 + 2] = az + (bz - az) * t + perpZ * jSide;
    }
    (slot.bolt.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (slot.bolt.material as THREE.LineBasicMaterial).color.set(0xf8fdff);
    (slot.bolt.material as THREE.LineBasicMaterial).opacity = 0.98;
    slot.bolt.visible = true;

    slot.baseRadius = radius * 2.1;
    slot.life = duration;
    slot.maxLife = duration;
    slot.mesh.visible = true;

    this.spawnMuzzleFlash(ax, ay, az, color, Math.max(0.85, radius * 10), 0.1);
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
    const arcMat = slot.mesh.material as THREE.ShaderMaterial;
    arcMat.uniforms.uColor.value.set(color);
    arcMat.uniforms.uOpacity.value = 0.92;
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

  /** Thin additive pre-fire targeting laser for railgun_lance windup readability. */
  public spawnTelegraphLine(
    x1: number,
    y1: number,
    z1: number,
    x2: number,
    y2: number,
    z2: number,
    color = 0x38d9f5,
    duration = 0.16
  ): void {
    const slot = this.beams.find((b) => b.life <= 0) ?? this.beams[0];
    this.tmpA.set(x1, y1, z1);
    this.tmpB.set(x2, y2, z2);
    this.tmpDir.subVectors(this.tmpB, this.tmpA);
    const len = Math.max(0.2, this.tmpDir.length());
    slot.mesh.position.copy(this.tmpA).add(this.tmpB).multiplyScalar(0.5);
    slot.mesh.quaternion.setFromUnitVectors(UP_Y, this.tmpDir.normalize());
    slot.mesh.scale.set(0.025, len, 0.025);
    const mat = slot.mesh.material as THREE.MeshBasicMaterial;
    mat.color.set(color);
    mat.opacity = 0.55;
    slot.mesh.visible = true;
    slot.bolt.visible = false;
    slot.baseRadius = 0.028;
    slot.life = duration;
    slot.maxLife = duration;
  }

  /** Pulsing ground target telegraph ring for incoming mortar shells. */
  public spawnLandingRing(x: number, z: number, radius = 2.6, color: number | string = 0xff9f1c, duration = 0.35): void {
    const slot = this.landingRings.find((r) => r.life <= 0) ?? this.landingRings[0];
    slot.mesh.position.set(x, 0.085, z);
    slot.mesh.scale.setScalar(radius);
    (slot.mesh.material as THREE.MeshBasicMaterial).color.set(color);
    (slot.mesh.material as THREE.MeshBasicMaterial).opacity = 0.65;
    slot.radius = radius;
    slot.life = duration;
    slot.maxLife = duration;
    slot.mesh.visible = true;
  }

  public update(dt: number): void {
    this.clock += dt;
    for (const b of this.beams) {
      if (b.life <= 0) continue;
      b.life -= dt;
      if (b.life <= 0) {
        b.mesh.visible = false;
        b.bolt.visible = false;
        continue;
      }
      const f = b.life / b.maxLife;
      b.mesh.scale.x = b.baseRadius * (0.35 + f * 0.85);
      b.mesh.scale.z = b.baseRadius * (0.35 + f * 0.85);
      (b.mesh.material as THREE.MeshBasicMaterial).opacity = f * 0.42;
      (b.bolt.material as THREE.LineBasicMaterial).opacity = f;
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
      const am = a.mesh.material as THREE.ShaderMaterial;
      am.uniforms.uTime.value = this.clock;
      am.uniforms.uOpacity.value = f * 0.92;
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
    for (const r of this.landingRings) {
      if (r.life <= 0) continue;
      r.life -= dt;
      if (r.life <= 0) {
        r.mesh.visible = false;
        continue;
      }
      const f = r.life / r.maxLife;
      r.mesh.scale.setScalar(r.radius * (0.72 + (1 - f) * 0.28));
      (r.mesh.material as THREE.MeshBasicMaterial).opacity = f * 0.62;
    }
  }

  public clear(): void {
    for (const b of this.beams) { b.life = 0; b.mesh.visible = false; b.bolt.visible = false; }
    for (const a of this.arcs) { a.life = 0; a.mesh.visible = false; }
    for (const s of this.scorches) { s.life = 0; s.mesh.visible = false; }
    for (const fl of this.flames) { fl.life = 0; fl.mesh.visible = false; }
    for (const f of this.flashes) { f.life = 0; f.sprite.visible = false; }
    for (const l of this.lights) { l.life = 0; l.light.visible = false; }
    for (const r of this.landingRings) { r.life = 0; r.mesh.visible = false; }
  }
}
