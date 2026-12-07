import * as THREE from 'three';
import type { EffectsIntensity } from '../core/Types.ts';
import type { PhysicsWorld } from '../physics/PhysicsWorld.ts';
import { ROAD_TOP_Y, SIDEWALK_TOP_Y } from '../world/WorldMapData.ts';

export type ImpactMaterialKind = 'flesh' | 'glass' | 'wood' | 'metal' | 'concrete' | 'foliage' | 'water';

interface ParticleSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  vrx: number;
  vry: number;
  vrz: number;
  sx: number;
  sy: number;
  sz: number;
  gravity: number;
  drag: number;
  restitution: number;
  age: number;
  maxAge: number;
  settled: boolean;
  groundY: number;
  bounces: number;
  baseColor: number;
  expandRate: number;
}

interface ShockRingSlot {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  age: number;
  maxAge: number;
  maxRadius: number;
}

interface DecalSlot {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  age: number;
  maxAge: number;
  baseOpacity: number;
}

const MAX_SOLID = 128;
const MAX_GLASS = 76;
const MAX_PUFFS = 52;
const MAX_RINGS = 4;
const MAX_DECALS = 26;

function createRadialDecalTexture(mode: 'blood' | 'scorch'): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  if (ctx) {
    if (mode === 'blood') {
      ctx.clearRect(0, 0, 64, 64);
      const grad = ctx.createRadialGradient(32, 32, 3, 32, 32, 26);
      grad.addColorStop(0, 'rgba(128, 12, 16, 0.94)');
      grad.addColorStop(0.55, 'rgba(92, 8, 12, 0.78)');
      grad.addColorStop(1, 'rgba(60, 4, 8, 0.0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(32, 32, 25, 0, Math.PI * 2);
      ctx.fill();
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + (i % 2) * 0.3;
        const r = 16 + (i % 3) * 4;
        ctx.fillStyle = 'rgba(110, 10, 14, 0.85)';
        ctx.beginPath();
        ctx.arc(32 + Math.cos(a) * r, 32 + Math.sin(a) * r, 3.2 + (i % 2) * 1.4, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      ctx.clearRect(0, 0, 64, 64);
      const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 31);
      grad.addColorStop(0, 'rgba(12, 12, 14, 0.92)');
      grad.addColorStop(0.55, 'rgba(26, 22, 18, 0.65)');
      grad.addColorStop(0.85, 'rgba(34, 30, 26, 0.25)');
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 64, 64);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createEmptyParticle(): ParticleSlot {
  return {
    active: false,
    x: 0,
    y: -50,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    rx: 0,
    ry: 0,
    rz: 0,
    vrx: 0,
    vry: 0,
    vrz: 0,
    sx: 0,
    sy: 0,
    sz: 0,
    gravity: -20,
    drag: 0.99,
    restitution: 0.3,
    age: 0,
    maxAge: 1,
    settled: false,
    groundY: ROAD_TOP_Y,
    bounces: 0,
    baseColor: 0xffffff,
    expandRate: 0,
  };
}

export class EffectsManager {
  private scene: THREE.Scene;
  private intensityScale = 1.0;

  private solidMesh: THREE.InstancedMesh;
  private solidSlots: ParticleSlot[] = [];
  private solidCursor = 0;

  private glassMesh: THREE.InstancedMesh;
  private glassSlots: ParticleSlot[] = [];
  private glassCursor = 0;

  private puffMesh: THREE.InstancedMesh;
  private puffSlots: ParticleSlot[] = [];
  private puffCursor = 0;

  private rings: ShockRingSlot[] = [];
  private ringCursor = 0;

  private decals: DecalSlot[] = [];
  private decalCursor = 0;
  private bloodDecalTex: THREE.CanvasTexture;
  private scorchDecalTex: THREE.CanvasTexture;

  private sharedBoxGeo: THREE.BoxGeometry;
  private sharedGlassGeo: THREE.BoxGeometry;
  private sharedPuffGeo: THREE.IcosahedronGeometry;
  private sharedRingGeo: THREE.RingGeometry;
  private sharedDecalGeo: THREE.PlaneGeometry;
  private solidMat: THREE.MeshStandardMaterial;
  private glassMat: THREE.MeshStandardMaterial;
  private puffMat: THREE.MeshStandardMaterial;

  private dummy = new THREE.Object3D();
  private tmpColor = new THREE.Color();
  private groundRayOrigin = { x: 0, y: 0, z: 0 };
  private groundRayDown = { x: 0, y: -1, z: 0 };

  public totalGlassSpawned = 0;
  public totalGlassSettled = 0;
  public totalBloodSpawned = 0;
  public totalExplosions = 0;
  public totalDecalsSpawned = 0;

  constructor(scene: THREE.Scene, intensity: EffectsIntensity = 'normal') {
    this.scene = scene;
    this.setIntensity(intensity);

    this.sharedBoxGeo = new THREE.BoxGeometry(1, 1, 1);
    this.sharedGlassGeo = new THREE.BoxGeometry(1, 0.14, 0.85);
    this.sharedPuffGeo = new THREE.IcosahedronGeometry(0.55, 1);
    this.sharedRingGeo = new THREE.RingGeometry(0.68, 1.0, 22);
    this.sharedRingGeo.rotateX(-Math.PI / 2);
    this.sharedDecalGeo = new THREE.PlaneGeometry(1, 1);
    this.sharedDecalGeo.rotateX(-Math.PI / 2);

    this.solidMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.72,
      metalness: 0.15,
    });
    this.glassMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.1,
      metalness: 0.45,
      transparent: true,
      opacity: 0.78,
    });
    this.puffMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.94,
      metalness: 0.0,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
    });

    this.solidMesh = new THREE.InstancedMesh(this.sharedBoxGeo, this.solidMat, MAX_SOLID);
    this.solidMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.solidMesh.frustumCulled = false;
    this.solidMesh.count = MAX_SOLID;
    for (let i = 0; i < MAX_SOLID; i++) {
      this.solidSlots.push(createEmptyParticle());
      this.hideInstance(this.solidMesh, i);
      this.solidMesh.setColorAt(i, this.tmpColor.setHex(0xffffff));
    }
    scene.add(this.solidMesh);

    this.glassMesh = new THREE.InstancedMesh(this.sharedGlassGeo, this.glassMat, MAX_GLASS);
    this.glassMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.glassMesh.frustumCulled = false;
    this.glassMesh.count = MAX_GLASS;
    for (let i = 0; i < MAX_GLASS; i++) {
      this.glassSlots.push(createEmptyParticle());
      this.hideInstance(this.glassMesh, i);
      this.glassMesh.setColorAt(i, this.tmpColor.setHex(0xb8e6ff));
    }
    scene.add(this.glassMesh);

    this.puffMesh = new THREE.InstancedMesh(this.sharedPuffGeo, this.puffMat, MAX_PUFFS);
    this.puffMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.puffMesh.frustumCulled = false;
    this.puffMesh.count = MAX_PUFFS;
    for (let i = 0; i < MAX_PUFFS; i++) {
      this.puffSlots.push(createEmptyParticle());
      this.hideInstance(this.puffMesh, i);
      this.puffMesh.setColorAt(i, this.tmpColor.setHex(0x888888));
    }
    scene.add(this.puffMesh);

    for (let i = 0; i < MAX_RINGS; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffb347,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.sharedRingGeo, mat);
      mesh.visible = false;
      scene.add(mesh);
      this.rings.push({ mesh, mat, age: 1, maxAge: 1, maxRadius: 8 });
    }

    this.bloodDecalTex = createRadialDecalTexture('blood');
    this.scorchDecalTex = createRadialDecalTexture('scorch');
    for (let i = 0; i < MAX_DECALS; i++) {
      const mat = new THREE.MeshBasicMaterial({
        map: this.bloodDecalTex,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      });
      const mesh = new THREE.Mesh(this.sharedDecalGeo, mat);
      mesh.visible = false;
      scene.add(mesh);
      this.decals.push({ mesh, mat, age: 0, maxAge: 14, baseOpacity: 0.78 });
    }
  }

  public setIntensity(intensity: EffectsIntensity): void {
    this.intensityScale = intensity === 'low' ? 0.45 : intensity === 'high' ? 1.45 : 1.0;
  }

  private scaledCount(base: number): number {
    return Math.max(1, Math.round(base * this.intensityScale));
  }

  private hideInstance(mesh: THREE.InstancedMesh, idx: number): void {
    this.dummy.position.set(0, -100, 0);
    this.dummy.scale.set(0.0001, 0.0001, 0.0001);
    this.dummy.updateMatrix();
    mesh.setMatrixAt(idx, this.dummy.matrix);
  }

  private allocSlot(slots: ParticleSlot[], cursorRef: 'solid' | 'glass' | 'puff'): number {
    let cur = cursorRef === 'solid' ? this.solidCursor : cursorRef === 'glass' ? this.glassCursor : this.puffCursor;
    const len = slots.length;
    for (let step = 0; step < len; step++) {
      const idx = (cur + step) % len;
      if (!slots[idx].active) {
        const nextCur = (idx + 1) % len;
        if (cursorRef === 'solid') this.solidCursor = nextCur;
        else if (cursorRef === 'glass') this.glassCursor = nextCur;
        else this.puffCursor = nextCur;
        return idx;
      }
    }
    const idx = cur;
    const nextCur = (idx + 1) % len;
    if (cursorRef === 'solid') this.solidCursor = nextCur;
    else if (cursorRef === 'glass') this.glassCursor = nextCur;
    else this.puffCursor = nextCur;
    return idx;
  }

  public spawnGlassShatter(
    x: number,
    y: number,
    z: number,
    dirX: number,
    dirZ: number,
    count = 14,
    groundY = SIDEWALK_TOP_Y,
  ): void {
    const n = this.scaledCount(count);
    for (let i = 0; i < n; i++) {
      const idx = this.allocSlot(this.glassSlots, 'glass');
      const p = this.glassSlots[idx];
      p.active = true;
      p.settled = false;
      p.bounces = 0;
      p.age = 0;
      p.maxAge = 2.8 + Math.random() * 1.4;
      p.groundY = groundY;
      p.gravity = -22;
      p.drag = 0.992;
      p.restitution = 0.34;
      p.x = x + (Math.random() - 0.5) * 0.7;
      p.y = y + (Math.random() - 0.5) * 0.7;
      p.z = z + (Math.random() - 0.5) * 0.7;
      const spread = 2.6 + Math.random() * 4.4;
      p.vx = dirX * (2.0 + Math.random() * 3.5) + (Math.random() - 0.5) * spread;
      p.vy = 1.6 + Math.random() * 3.8;
      p.vz = dirZ * (2.0 + Math.random() * 3.5) + (Math.random() - 0.5) * spread;
      p.rx = Math.random() * Math.PI * 2;
      p.ry = Math.random() * Math.PI * 2;
      p.rz = Math.random() * Math.PI * 2;
      p.vrx = (Math.random() - 0.5) * 18;
      p.vry = (Math.random() - 0.5) * 18;
      p.vrz = (Math.random() - 0.5) * 18;
      p.sx = 0.14 + Math.random() * 0.18;
      p.sy = 0.12 + Math.random() * 0.12;
      p.sz = 0.14 + Math.random() * 0.2;
      p.expandRate = 0;
      const shade = Math.random() > 0.4 ? 0xbce6ff : 0xe3f6ff;
      p.baseColor = shade;
      this.glassMesh.setColorAt(idx, this.tmpColor.setHex(shade));
      this.totalGlassSpawned++;
    }
    if (this.glassMesh.instanceColor) this.glassMesh.instanceColor.needsUpdate = true;
  }

  public spawnMaterialImpact(
    matKind: ImpactMaterialKind,
    x: number,
    y: number,
    z: number,
    dirX: number,
    dirY: number,
    dirZ: number,
    intensity = 1.0,
    groundY = ROAD_TOP_Y,
  ): void {
    if (matKind === 'glass') {
      this.spawnGlassShatter(x, y, z, dirX, dirZ, Math.round(6 * intensity), groundY);
      return;
    }

    const baseCount = matKind === 'flesh' ? 9 : matKind === 'metal' ? 8 : matKind === 'foliage' ? 11 : 8;
    const n = this.scaledCount(Math.max(2, Math.round(baseCount * intensity)));
    let colorA = 0xb8b2a6;
    let colorB = 0x8e887e;
    let grav = -21;
    let maxLife = 1.6;
    let sx = 0.08;
    let sy = 0.08;
    let sz = 0.08;

    if (matKind === 'flesh') {
      colorA = 0xb81820;
      colorB = 0x7d0d12;
      grav = -23;
      maxLife = 0.85;
      sx = 0.055;
      sy = 0.055;
      sz = 0.07;
      this.totalBloodSpawned += n;
    } else if (matKind === 'wood') {
      colorA = 0xa87644;
      colorB = 0x6e4a27;
      maxLife = 2.3;
      sx = 0.16;
      sy = 0.04;
      sz = 0.05;
    } else if (matKind === 'metal') {
      colorA = 0xffe285;
      colorB = 0xff9b32;
      maxLife = 0.45;
      sx = 0.045;
      sy = 0.045;
      sz = 0.16;
    } else if (matKind === 'foliage') {
      colorA = 0x458038;
      colorB = 0x6ba144;
      grav = -7.5;
      maxLife = 2.6;
      sx = 0.18;
      sy = 0.035;
      sz = 0.14;
    } else if (matKind === 'water') {
      colorA = 0xb8ecff;
      colorB = 0x67c8f2;
      grav = -14;
      maxLife = 0.75;
      sx = 0.11;
      sy = 0.11;
      sz = 0.11;
    }

    for (let i = 0; i < n; i++) {
      const idx = this.allocSlot(this.solidSlots, 'solid');
      const p = this.solidSlots[idx];
      p.active = true;
      p.settled = false;
      p.bounces = 0;
      p.age = 0;
      p.maxAge = maxLife * (0.8 + Math.random() * 0.45);
      p.groundY = groundY;
      p.gravity = grav;
      p.drag = matKind === 'foliage' ? 0.94 : 0.99;
      p.restitution = matKind === 'flesh' ? 0.08 : matKind === 'metal' ? 0.42 : 0.25;
      p.x = x + (Math.random() - 0.5) * 0.25;
      p.y = y + (Math.random() - 0.5) * 0.22;
      p.z = z + (Math.random() - 0.5) * 0.25;

      const sp = (matKind === 'metal' ? 5.5 : matKind === 'flesh' ? 3.2 : 4.2) * (0.7 + intensity * 0.5);
      p.vx = dirX * sp + (Math.random() - 0.5) * sp * 0.95;
      p.vy = dirY * sp * 0.6 + (matKind === 'water' ? 5.2 + Math.random() * 2.5 : 1.4 + Math.random() * 3.0);
      p.vz = dirZ * sp + (Math.random() - 0.5) * sp * 0.95;
      p.rx = Math.random() * Math.PI * 2;
      p.ry = Math.random() * Math.PI * 2;
      p.rz = Math.random() * Math.PI * 2;
      p.vrx = (Math.random() - 0.5) * 14;
      p.vry = (Math.random() - 0.5) * 14;
      p.vrz = (Math.random() - 0.5) * 14;
      const scaleJitter = 0.75 + Math.random() * 0.65;
      p.sx = sx * scaleJitter;
      p.sy = sy * scaleJitter;
      p.sz = sz * scaleJitter;
      p.expandRate = 0;
      p.baseColor = i % 2 === 0 ? colorA : colorB;
      this.solidMesh.setColorAt(idx, this.tmpColor.setHex(p.baseColor));
    }
    if (this.solidMesh.instanceColor) this.solidMesh.instanceColor.needsUpdate = true;

    if (matKind === 'concrete' || matKind === 'wood') {
      this.spawnPuff(x, y, z, 0xbab3a5, 0.38, 0.55, 0.5);
    }
  }

  public spawnPuff(
    x: number,
    y: number,
    z: number,
    colorHex: number,
    size = 0.45,
    maxAge = 0.95,
    riseSpeed = 1.6,
  ): void {
    const idx = this.allocSlot(this.puffSlots, 'puff');
    const p = this.puffSlots[idx];
    p.active = true;
    p.settled = false;
    p.bounces = 0;
    p.age = 0;
    p.maxAge = maxAge;
    p.groundY = ROAD_TOP_Y;
    p.gravity = 0.6;
    p.drag = 0.97;
    p.restitution = 0;
    p.x = x + (Math.random() - 0.5) * 0.3;
    p.y = y + (Math.random() - 0.5) * 0.2;
    p.z = z + (Math.random() - 0.5) * 0.3;
    p.vx = (Math.random() - 0.5) * 1.1;
    p.vy = riseSpeed + Math.random() * 0.8;
    p.vz = (Math.random() - 0.5) * 1.1;
    p.rx = Math.random() * Math.PI;
    p.ry = Math.random() * Math.PI;
    p.rz = 0;
    p.vrx = 1.2;
    p.vry = 1.4;
    p.vrz = 0.6;
    p.sx = size;
    p.sy = size;
    p.sz = size;
    p.expandRate = size * 1.35;
    p.baseColor = colorHex;
    this.puffMesh.setColorAt(idx, this.tmpColor.setHex(colorHex));
    if (this.puffMesh.instanceColor) this.puffMesh.instanceColor.needsUpdate = true;
  }

  public spawnExplosionVfx(x: number, y: number, z: number, radius = 8, groundY = ROAD_TOP_Y): void {
    this.totalExplosions++;
    const coreCount = this.scaledCount(8);
    for (let i = 0; i < coreCount; i++) {
      const fireCol = i % 2 === 0 ? 0xff6e24 : 0xffc145;
      this.spawnPuff(
        x + (Math.random() - 0.5) * 1.3,
        y + 0.4 + Math.random() * 0.9,
        z + (Math.random() - 0.5) * 1.3,
        fireCol,
        0.95 + Math.random() * 0.6,
        0.55 + Math.random() * 0.25,
        2.6,
      );
      this.spawnPuff(
        x + (Math.random() - 0.5) * 1.6,
        y + 0.6 + Math.random() * 1.2,
        z + (Math.random() - 0.5) * 1.6,
        i % 2 === 0 ? 0x2b2d33 : 0x454952,
        1.15 + Math.random() * 0.75,
        1.45 + Math.random() * 0.65,
        2.2,
      );
    }

    const debrisCount = this.scaledCount(16);
    for (let i = 0; i < debrisCount; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 4.5 + Math.random() * 8.5;
      const dx = Math.cos(ang);
      const dz = Math.sin(ang);
      const isSpark = i % 3 === 0;
      const idx = this.allocSlot(this.solidSlots, 'solid');
      const p = this.solidSlots[idx];
      p.active = true;
      p.settled = false;
      p.bounces = 0;
      p.age = 0;
      p.maxAge = isSpark ? 0.65 : 2.4;
      p.groundY = groundY;
      p.gravity = -22;
      p.drag = 0.99;
      p.restitution = 0.3;
      p.x = x + dx * 0.35;
      p.y = y + 0.4;
      p.z = z + dz * 0.35;
      p.vx = dx * spd;
      p.vy = 4.2 + Math.random() * 6.2;
      p.vz = dz * spd;
      p.rx = Math.random() * Math.PI;
      p.ry = Math.random() * Math.PI;
      p.rz = 0;
      p.vrx = (Math.random() - 0.5) * 16;
      p.vry = (Math.random() - 0.5) * 16;
      p.vrz = (Math.random() - 0.5) * 16;
      p.sx = isSpark ? 0.07 : 0.18;
      p.sy = isSpark ? 0.07 : 0.12;
      p.sz = isSpark ? 0.22 : 0.18;
      p.expandRate = 0;
      p.baseColor = isSpark ? 0xffc74a : i % 2 === 0 ? 0x3b3d42 : 0x7a746c;
      this.solidMesh.setColorAt(idx, this.tmpColor.setHex(p.baseColor));
    }
    if (this.solidMesh.instanceColor) this.solidMesh.instanceColor.needsUpdate = true;

    const ring = this.rings[this.ringCursor];
    this.ringCursor = (this.ringCursor + 1) % this.rings.length;
    ring.age = 0;
    ring.maxAge = 0.38;
    ring.maxRadius = radius * 1.05;
    ring.mesh.position.set(x, groundY + 0.12, z);
    ring.mesh.scale.setScalar(0.5);
    ring.mat.opacity = 0.85;
    ring.mesh.visible = true;

    this.spawnDecal('scorch', x, groundY + 0.03, z, Math.min(4.8, radius * 0.55));
  }

  public spawnBloodDecal(x: number, y: number, z: number, size = 0.95): void {
    this.spawnDecal('blood', x, y + 0.024, z, size * (0.65 + 0.35 * this.intensityScale));
  }

  private spawnDecal(kind: 'blood' | 'scorch', x: number, y: number, z: number, size: number): void {
    const slot = this.decals[this.decalCursor];
    this.decalCursor = (this.decalCursor + 1) % this.decals.length;
    slot.age = 0;
    slot.maxAge = kind === 'scorch' ? 18 : 14;
    slot.baseOpacity = kind === 'scorch' ? 0.85 : 0.76;
    slot.mat.map = kind === 'scorch' ? this.scorchDecalTex : this.bloodDecalTex;
    slot.mat.opacity = slot.baseOpacity;
    slot.mat.needsUpdate = true;
    slot.mesh.position.set(x, y, z);
    slot.mesh.rotation.y = Math.random() * Math.PI * 2;
    slot.mesh.scale.setScalar(size);
    slot.mesh.visible = true;
    this.totalDecalsSpawned++;
  }

  private stepPool(
    slots: ParticleSlot[],
    mesh: THREE.InstancedMesh,
    dt: number,
    isGlass: boolean,
    isPuff: boolean,
    physics?: PhysicsWorld,
  ): void {
    let anyDirty = false;
    for (let i = 0; i < slots.length; i++) {
      const p = slots[i];
      if (!p.active) continue;
      anyDirty = true;
      p.age += dt;
      if (p.age >= p.maxAge) {
        p.active = false;
        this.hideInstance(mesh, i);
        continue;
      }

      if (!p.settled) {
        p.vy += p.gravity * dt;
        p.vx *= p.drag;
        p.vz *= p.drag;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        p.rx += p.vrx * dt;
        p.ry += p.vry * dt;
        p.rz += p.vrz * dt;

        if (!isPuff) {
          // Periodic quick ground sample only once while falling near ground if physics available
          if (physics && p.vy < 0 && p.bounces === 0 && p.y <= p.groundY + 0.55) {
            this.groundRayOrigin.x = p.x;
            this.groundRayOrigin.y = p.y + 0.4;
            this.groundRayOrigin.z = p.z;
            const gHit = physics.castRay(this.groundRayOrigin, this.groundRayDown, 2.2);
            if (gHit) {
              p.groundY = Math.max(ROAD_TOP_Y, this.groundRayOrigin.y - gHit.distance);
            }
          }
          const halfH = Math.max(0.02, p.sy * 0.45);
          if (p.y <= p.groundY + halfH) {
            p.y = p.groundY + halfH;
            if (Math.abs(p.vy) > 1.25 && p.bounces < 3) {
              p.vy = -p.vy * p.restitution;
              p.vx *= 0.58;
              p.vz *= 0.58;
              p.vrx *= 0.45;
              p.vry *= 0.45;
              p.vrz *= 0.45;
              p.bounces++;
            } else {
              p.vy = 0;
              p.vx *= 0.7;
              p.vz *= 0.7;
              if (Math.hypot(p.vx, p.vz) < 0.14) {
                p.vx = 0;
                p.vz = 0;
                p.vrx = 0;
                p.vry = 0;
                p.vrz = 0;
                p.rx = 0;
                p.rz = 0;
                p.settled = true;
                if (isGlass) this.totalGlassSettled++;
              }
            }
          }
        }
      }

      const lifeLeftRatio = Math.max(0, 1 - p.age / p.maxAge);
      const shrink = !isPuff && lifeLeftRatio < 0.25 ? lifeLeftRatio / 0.25 : 1.0;
      const grow = isPuff ? 1 + p.age * p.expandRate : 1;

      this.dummy.position.set(p.x, p.y, p.z);
      this.dummy.rotation.set(p.rx, p.ry, p.rz);
      this.dummy.scale.set(p.sx * shrink * grow, p.sy * shrink * grow, p.sz * shrink * grow);
      this.dummy.updateMatrix();
      mesh.setMatrixAt(i, this.dummy.matrix);
    }
    if (anyDirty) {
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  public update(dt: number, physics?: PhysicsWorld): void {
    this.stepPool(this.solidSlots, this.solidMesh, dt, false, false, physics);
    this.stepPool(this.glassSlots, this.glassMesh, dt, true, false, physics);
    this.stepPool(this.puffSlots, this.puffMesh, dt, false, true, physics);

    for (const r of this.rings) {
      if (!r.mesh.visible) continue;
      r.age += dt;
      if (r.age >= r.maxAge) {
        r.mesh.visible = false;
        continue;
      }
      const u = r.age / r.maxAge;
      const sc = 0.6 + u * r.maxRadius;
      r.mesh.scale.setScalar(sc);
      r.mat.opacity = (1 - u) * 0.85;
    }

    for (const d of this.decals) {
      if (!d.mesh.visible) continue;
      d.age += dt;
      if (d.age >= d.maxAge) {
        d.mesh.visible = false;
        continue;
      }
      const rem = d.maxAge - d.age;
      d.mat.opacity = rem < 3.0 ? d.baseOpacity * (rem / 3.0) : d.baseOpacity;
    }
  }

  public getStats(): {
    activeGlass: number;
    settledGlass: number;
    activeSolid: number;
    activePuffs: number;
    activeDecals: number;
    totalGlassSpawned: number;
    totalGlassSettled: number;
    totalBloodSpawned: number;
    totalExplosions: number;
    totalDecalsSpawned: number;
  } {
    let activeGlass = 0;
    let settledGlass = 0;
    for (const g of this.glassSlots) {
      if (g.active) {
        activeGlass++;
        if (g.settled) settledGlass++;
      }
    }
    let activeSolid = 0;
    for (const s of this.solidSlots) if (s.active) activeSolid++;
    let activePuffs = 0;
    for (const p of this.puffSlots) if (p.active) activePuffs++;
    let activeDecals = 0;
    for (const d of this.decals) if (d.mesh.visible) activeDecals++;
    return {
      activeGlass,
      settledGlass,
      activeSolid,
      activePuffs,
      activeDecals,
      totalGlassSpawned: this.totalGlassSpawned,
      totalGlassSettled: this.totalGlassSettled,
      totalBloodSpawned: this.totalBloodSpawned,
      totalExplosions: this.totalExplosions,
      totalDecalsSpawned: this.totalDecalsSpawned,
    };
  }

  public dispose(): void {
    this.scene.remove(this.solidMesh, this.glassMesh, this.puffMesh);
    for (const r of this.rings) {
      this.scene.remove(r.mesh);
      r.mat.dispose();
    }
    for (const d of this.decals) {
      this.scene.remove(d.mesh);
      d.mat.dispose();
    }
    this.sharedBoxGeo.dispose();
    this.sharedGlassGeo.dispose();
    this.sharedPuffGeo.dispose();
    this.sharedRingGeo.dispose();
    this.sharedDecalGeo.dispose();
    this.solidMat.dispose();
    this.glassMat.dispose();
    this.puffMat.dispose();
    this.bloodDecalTex.dispose();
    this.scorchDecalTex.dispose();
  }
}
