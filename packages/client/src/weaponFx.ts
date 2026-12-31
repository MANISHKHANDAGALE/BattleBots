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
}

const UP_Y = new THREE.Vector3(0, 1, 0);

/**
 * Zero-GC pooled weapon VFX engine (inspired by GameDevBooks' Game Programming Patterns
 * Object Pool + Real-Time Rendering additive ribbons/billboards):
 *  - Beams: live Railgun lances, Grappler harpoon cables, Tesla/Taser lightning bolts
 *  - Arcs: curved melee smear ribbons for saws, horizontal bars, and hammers
 *  - FlamePulses: directional additive tongues for Flame Jets / Flame Plow
 *  - ScorchDecals: fading ground impact soot rings for Mortars, Hammers & Burst KOs
 */
export class WeaponFxPool {
  private beams: Beam[] = [];
  private arcs: SwingArc[] = [];
  private scorches: ScorchDecal[] = [];
  private flames: FlamePulse[] = [];
  private tmpA = new THREE.Vector3();
  private tmpB = new THREE.Vector3();
  private tmpDir = new THREE.Vector3();

  constructor(private scene: THREE.Scene) {
    const beamGeo = new THREE.CylinderGeometry(1, 1, 1, 8, 1, true);
    for (let i = 0; i < 12; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0x38d9f5,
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

    const arcGeo = new THREE.RingGeometry(0.65, 1.42, 20, 1, 0, Math.PI * 0.72);
    arcGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < 8; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffb830,
        transparent: true,
        opacity: 0.75,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(arcGeo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.arcs.push({ mesh, life: 0, maxLife: 0.2, spinSpeed: 10 });
    }

    const scorchCanvas = document.createElement("canvas");
    scorchCanvas.width = 64;
    scorchCanvas.height = 64;
    const sctx = scorchCanvas.getContext("2d")!;
    const sg = sctx.createRadialGradient(32, 32, 4, 32, 32, 30);
    sg.addColorStop(0, "rgba(10,12,16,0.72)");
    sg.addColorStop(0.55, "rgba(22,18,16,0.42)");
    sg.addColorStop(1, "rgba(0,0,0,0)");
    sctx.fillStyle = sg;
    sctx.fillRect(0, 0, 64, 64);
    const scorchTex = new THREE.CanvasTexture(scorchCanvas);
    const scorchGeo = new THREE.PlaneGeometry(1, 1);
    scorchGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < 16; i++) {
      const mat = new THREE.MeshBasicMaterial({
        map: scorchTex,
        transparent: true,
        opacity: 0.6,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      });
      const mesh = new THREE.Mesh(scorchGeo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.scorches.push({ mesh, life: 0, maxLife: 12.0 });
    }

    const flameGeo = new THREE.ConeGeometry(0.32, 1.0, 10, 1, true);
    flameGeo.translate(0, 0.5, 0);
    flameGeo.rotateX(Math.PI / 2);
    for (let i = 0; i < 12; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xff7a18,
        transparent: true,
        opacity: 0.78,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(flameGeo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.flames.push({ mesh, life: 0, maxLife: 0.24, maxLen: 2.2 });
    }
  }

  public spawnBeam(
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number,
    color: number | string,
    radius = 0.08,
    duration = 0.22
  ): void {
    const slot = this.beams.find((b) => b.life <= 0);
    if (!slot) return;
    this.tmpA.set(ax, ay, az);
    this.tmpB.set(bx, by, bz);
    const len = this.tmpA.distanceTo(this.tmpB);
    if (len < 0.05) return;
    this.tmpDir.subVectors(this.tmpB, this.tmpA).normalize();
    slot.mesh.position.copy(this.tmpA).addScaledVector(this.tmpDir, len * 0.5);
    slot.mesh.quaternion.setFromUnitVectors(UP_Y, this.tmpDir);
    slot.mesh.scale.set(radius, len, radius);
    (slot.mesh.material as THREE.MeshBasicMaterial).color.set(color);
    (slot.mesh.material as THREE.MeshBasicMaterial).opacity = 0.92;
    slot.baseRadius = radius;
    slot.life = duration;
    slot.maxLife = duration;
    slot.mesh.visible = true;
  }

  public spawnSwingArc(
    x: number,
    y: number,
    z: number,
    angle: number,
    color: number | string,
    scale = 1.0,
    duration = 0.18
  ): void {
    const slot = this.arcs.find((a) => a.life <= 0);
    if (!slot) return;
    slot.mesh.position.set(x, y, z);
    slot.mesh.rotation.set(0, -angle, 0);
    slot.mesh.scale.setScalar(scale);
    (slot.mesh.material as THREE.MeshBasicMaterial).color.set(color);
    (slot.mesh.material as THREE.MeshBasicMaterial).opacity = 0.82;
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
    (slot.mesh.material as THREE.MeshBasicMaterial).opacity = 0.65;
    slot.life = 12.0;
    slot.maxLife = 12.0;
    slot.mesh.visible = true;
  }

  public spawnFlameCone(
    x: number,
    y: number,
    z: number,
    yaw: number,
    color: number | string = 0xff7a18,
    maxLen = 2.4,
    duration = 0.22
  ): void {
    const slot = this.flames.find((f) => f.life <= 0);
    if (!slot) return;
    slot.mesh.position.set(x, y, z);
    slot.mesh.rotation.set(0, -yaw + Math.PI / 2, 0);
    slot.mesh.scale.set(0.65, 0.65, 0.3);
    (slot.mesh.material as THREE.MeshBasicMaterial).color.set(color);
    (slot.mesh.material as THREE.MeshBasicMaterial).opacity = 0.82;
    slot.maxLen = maxLen;
    slot.life = duration;
    slot.maxLife = duration;
    slot.mesh.visible = true;
  }

  public update(dt: number): void {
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
      (a.mesh.material as THREE.MeshBasicMaterial).opacity = f * 0.78;
    }
    for (const s of this.scorches) {
      if (s.life <= 0) continue;
      s.life -= dt;
      if (s.life <= 0) {
        s.mesh.visible = false;
        continue;
      }
      const f = Math.min(1, s.life / 3.0);
      (s.mesh.material as THREE.MeshBasicMaterial).opacity = f * 0.6;
    }
    for (const fl of this.flames) {
      if (fl.life <= 0) continue;
      fl.life -= dt;
      if (fl.life <= 0) {
        fl.mesh.visible = false;
        continue;
      }
      const prog = 1 - fl.life / fl.maxLife;
      const sc = 0.55 + prog * 0.8;
      fl.mesh.scale.set(sc, sc, 0.35 + prog * fl.maxLen);
      (fl.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - prog) * 0.82;
    }
  }

  public clear(): void {
    for (const b of this.beams) { b.life = 0; b.mesh.visible = false; }
    for (const a of this.arcs) { a.life = 0; a.mesh.visible = false; }
    for (const s of this.scorches) { s.life = 0; s.mesh.visible = false; }
    for (const fl of this.flames) { fl.life = 0; fl.mesh.visible = false; }
  }
}
