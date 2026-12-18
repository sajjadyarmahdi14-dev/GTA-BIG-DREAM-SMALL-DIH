import * as THREE from 'three';
import type { AudioSystem } from '../audio/AudioSystem.ts';
import type { EventBus } from '../core/EventBus.ts';
import type { EffectsManager } from '../effects/EffectsManager.ts';
import type { PhysicsWorld } from '../physics/PhysicsWorld.ts';
import type { WorldInteractionSystem } from '../physics/WorldInteractionSystem.ts';
import {
  SPELL_ORDER,
  SPELL_SPECS,
  type SpellHudSnapshot,
  type SpellId,
} from './SpellTypes.ts';

interface ProjectileInstance {
  active: boolean;
  mesh: THREE.Mesh;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  radius: number;
  trailAccum: number;
}

interface RingWaveInstance {
  active: boolean;
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  life: number;
  maxLife: number;
  startScale: number;
  endScale: number;
  riseSpeed: number;
}

interface BoltInstance {
  active: boolean;
  line: THREE.Line;
  mat: THREE.LineBasicMaterial;
  life: number;
  maxLife: number;
}

interface SparkInstance {
  active: boolean;
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  vx: number;
  vy: number;
  vz: number;
  gravity: number;
  life: number;
  maxLife: number;
}

export interface MagicCastContext {
  playerX: number;
  playerY: number;
  playerZ: number;
  playerYaw: number;
  playerColliderHandle: number;
  aimDirX: number;
  aimDirY: number;
  aimDirZ: number;
  inVehicle: boolean;
  healPlayer: (amount: number) => void;
  blinkPlayer: (toX: number, toY: number, toZ: number) => void;
}

export interface MagicHooks {
  physics: PhysicsWorld;
  worldInteraction: WorldInteractionSystem;
  effects: EffectsManager;
  audio: AudioSystem;
  events: EventBus;
}

const MAX_MANA = 100;
const MANA_REGEN_PER_SEC = 10.5;
const MAX_PROJECTILES = 10;
const MAX_RINGS = 12;
const MAX_BOLTS = 4;
const MAX_SPARKS = 56;

export class MagicSystem {
  private group = new THREE.Group();
  private hooks: MagicHooks;

  private mana = MAX_MANA;
  private selectedId: SpellId = 'fireball';
  private cooldowns: Record<SpellId, number> = {
    fireball: 0,
    force_push: 0,
    lightning: 0,
    blink: 0,
    heal: 0,
    frost_nova: 0,
  };
  private maxCooldowns: Record<SpellId, number> = {
    fireball: SPELL_SPECS.fireball.cooldownSec,
    force_push: SPELL_SPECS.force_push.cooldownSec,
    lightning: SPELL_SPECS.lightning.cooldownSec,
    blink: SPELL_SPECS.blink.cooldownSec,
    heal: SPELL_SPECS.heal.cooldownSec,
    frost_nova: SPELL_SPECS.frost_nova.cooldownSec,
  };

  private projectiles: ProjectileInstance[] = [];
  private rings: RingWaveInstance[] = [];
  private bolts: BoltInstance[] = [];
  private sparks: SparkInstance[] = [];
  private boltPosBuffer = new Float32Array(12 * 3);

  private sharedOrbGeo: THREE.SphereGeometry;
  private sharedOrbMat: THREE.MeshBasicMaterial;
  private sharedRingGeo: THREE.RingGeometry;
  private sharedSparkGeo: THREE.BoxGeometry;

  private flashLight: THREE.PointLight;
  private flashTimer = 0;

  constructor(scene: THREE.Scene, hooks: MagicHooks) {
    this.hooks = hooks;
    this.group.name = 'MagicSystemFX';
    scene.add(this.group);

    this.sharedOrbGeo = new THREE.SphereGeometry(0.32, 12, 10);
    this.sharedOrbMat = new THREE.MeshBasicMaterial({ color: 0xff7a2f });
    this.sharedRingGeo = new THREE.RingGeometry(0.55, 0.92, 24);
    this.sharedRingGeo.rotateX(-Math.PI * 0.5);
    this.sharedSparkGeo = new THREE.BoxGeometry(0.16, 0.16, 0.16);

    // Pre-allocate pools for zero runtime GC stalls on Android
    for (let i = 0; i < MAX_PROJECTILES; i++) {
      const mesh = new THREE.Mesh(this.sharedOrbGeo, this.sharedOrbMat);
      mesh.visible = false;
      mesh.frustumCulled = false;
      this.group.add(mesh);
      this.projectiles.push({
        active: false,
        mesh,
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 1,
        radius: 0.35,
        trailAccum: 0,
      });
    }

    for (let i = 0; i < MAX_RINGS; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0x62d2ff,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.sharedRingGeo, mat);
      mesh.visible = false;
      this.group.add(mesh);
      this.rings.push({
        active: false,
        mesh,
        mat,
        life: 0,
        maxLife: 0.5,
        startScale: 0.5,
        endScale: 5,
        riseSpeed: 0,
      });
    }

    for (let i = 0; i < MAX_BOLTS; i++) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(12 * 3), 3));
      const mat = new THREE.LineBasicMaterial({
        color: 0xbde6ff,
        transparent: true,
        opacity: 0.95,
      });
      const line = new THREE.Line(geo, mat);
      line.visible = false;
      line.frustumCulled = false;
      this.group.add(line);
      this.bolts.push({
        active: false,
        line,
        mat,
        life: 0,
        maxLife: 0.22,
      });
    }

    for (let i = 0; i < MAX_SPARKS; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffaa44,
        transparent: true,
        opacity: 0.95,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.sharedSparkGeo, mat);
      mesh.visible = false;
      this.group.add(mesh);
      this.sparks.push({
        active: false,
        mesh,
        mat,
        vx: 0,
        vy: 0,
        vz: 0,
        gravity: 9.8,
        life: 0,
        maxLife: 0.5,
      });
    }

    this.flashLight = new THREE.PointLight(0xffbb77, 0, 18, 2);
    this.flashLight.castShadow = false;
    this.group.add(this.flashLight);
  }

  public getSelectedSpell(): SpellId {
    return this.selectedId;
  }

  public selectSpell(id: SpellId): void {
    this.selectedId = id;
    this.hooks.events.emit('magic:mana', { current: this.mana, max: MAX_MANA });
  }

  public cycleSpell(dir: 1 | -1 = 1): SpellId {
    const idx = SPELL_ORDER.indexOf(this.selectedId);
    const nextIdx = (idx + dir + SPELL_ORDER.length) % SPELL_ORDER.length;
    this.selectedId = SPELL_ORDER[nextIdx];
    this.hooks.events.emit('ui:toast', {
      speaker: 'SPELL',
      text: `${SPELL_SPECS[this.selectedId].glyph} ${SPELL_SPECS[this.selectedId].name}`,
      durationSec: 1.4,
    });
    return this.selectedId;
  }

  public getHudSnapshot(): SpellHudSnapshot {
    return {
      selectedId: this.selectedId,
      mana: this.mana,
      maxMana: MAX_MANA,
      cooldowns: { ...this.cooldowns },
      maxCooldowns: { ...this.maxCooldowns },
    };
  }

  public castSelected(ctx: MagicCastContext): boolean {
    return this.castSpell(this.selectedId, ctx);
  }

  public castSpell(id: SpellId, ctx: MagicCastContext): boolean {
    const spec = SPELL_SPECS[id];
    if (this.cooldowns[id] > 0) return false;
    if (this.mana < spec.manaCost) {
      this.hooks.events.emit('ui:toast', {
        speaker: 'MANA LOW',
        text: `Need ${spec.manaCost} mana for ${spec.shortName}`,
        durationSec: 1.2,
      });
      return false;
    }

    this.mana = Math.max(0, this.mana - spec.manaCost);
    this.cooldowns[id] = spec.cooldownSec;
    this.hooks.events.emit('magic:mana', { current: this.mana, max: MAX_MANA });

    const ox = ctx.playerX + ctx.aimDirX * 1.15;
    const oy = ctx.playerY + 1.35 + ctx.aimDirY * 0.25;
    const oz = ctx.playerZ + ctx.aimDirZ * 1.15;

    let targetX: number | undefined;
    let targetY: number | undefined;
    let targetZ: number | undefined;

    if (id === 'fireball') {
      this.spawnProjectile(ox, oy, oz, ctx.aimDirX, ctx.aimDirY, ctx.aimDirZ, spec.projectileSpeed);
      this.spawnBurst(ox, oy, oz, 0xff8c42, 6, 3.2, 4.0);
      this.playSpellTone(320, 140, 0.22, 'sawtooth', 0.12);
      this.hooks.events.emit('camera:shake', { intensity: 0.12, durationSec: 0.14 });
    } else if (id === 'force_push') {
      const fx = ctx.playerX + ctx.aimDirX * 4.2;
      const fy = ctx.playerY + 0.9;
      const fz = ctx.playerZ + ctx.aimDirZ * 4.2;
      targetX = fx;
      targetY = fy;
      targetZ = fz;
      this.spawnRing(ctx.playerX, ctx.playerY + 0.65, ctx.playerZ, 0x62d2ff, 0.6, 8.8, 0.42, 0.4);
      this.spawnRing(fx, fy, fz, 0xbef2ff, 0.9, 6.2, 0.34, 1.2);
      this.spawnBurst(fx, fy, fz, 0x7ae2ff, 14, 9.5, -1.5);
      this.hooks.worldInteraction.triggerExplosion({
        x: fx,
        y: fy,
        z: fz,
        radius: spec.aoeRadius,
        maxDamage: spec.damage,
        maxImpulse: spec.impulse,
        attackerIsPlayer: true,
      });
      this.playSpellTone(190, 62, 0.34, 'triangle', 0.18);
      this.hooks.events.emit('camera:shake', { intensity: 0.28, durationSec: 0.26 });
      this.hooks.events.emit('camera:fovKick', { deltaFov: 5.5 });
      this.hooks.events.emit('physics:hitstop', { durationSec: 0.032 });
    } else if (id === 'lightning') {
      const exclude = new Set<number>([ctx.playerColliderHandle]);
      const hit = this.hooks.physics.castRayAny(
        { x: ox, y: oy, z: oz },
        { x: ctx.aimDirX, y: ctx.aimDirY, z: ctx.aimDirZ },
        spec.range,
        undefined,
        exclude,
      );
      const tx = hit ? ox + ctx.aimDirX * hit.distance : ox + ctx.aimDirX * Math.min(26, spec.range);
      const ty = hit ? Math.max(0.15, oy + ctx.aimDirY * hit.distance) : Math.max(0.15, ctx.playerY);
      const tz = hit ? oz + ctx.aimDirZ * hit.distance : oz + ctx.aimDirZ * Math.min(26, spec.range);
      targetX = tx;
      targetY = ty;
      targetZ = tz;
      this.spawnBolt(tx, ty, tz);
      this.spawnRing(tx, ty + 0.18, tz, 0x9bd6ff, 0.5, 5.2, 0.32, 0);
      this.spawnBurst(tx, ty + 0.8, tz, 0xcceeff, 16, 8.2, 5.0);
      this.triggerFlash(tx, ty + 3.2, tz, 0x8fd8ff, 4.8, 0.24);
      this.hooks.worldInteraction.triggerExplosion({
        x: tx,
        y: ty + 0.4,
        z: tz,
        radius: spec.aoeRadius,
        maxDamage: spec.damage,
        maxImpulse: spec.impulse,
        attackerIsPlayer: true,
      });
      this.playSpellTone(880, 110, 0.28, 'square', 0.14);
      this.hooks.events.emit('camera:shake', { intensity: 0.34, durationSec: 0.28 });
      this.hooks.events.emit('physics:hitstop', { durationSec: 0.04 });
    } else if (id === 'blink') {
      const exclude = new Set<number>([ctx.playerColliderHandle]);
      const hLen = Math.hypot(ctx.aimDirX, ctx.aimDirZ) || 1;
      const dx = ctx.aimDirX / hLen;
      const dz = ctx.aimDirZ / hLen;
      const hit = this.hooks.physics.castRayAny(
        { x: ctx.playerX, y: ctx.playerY + 1.0, z: ctx.playerZ },
        { x: dx, y: 0, z: dz },
        spec.range,
        undefined,
        exclude,
      );
      const dist = hit ? Math.max(1.2, hit.distance - 1.1) : spec.range;
      const destX = ctx.playerX + dx * dist;
      const destZ = ctx.playerZ + dz * dist;
      targetX = destX;
      targetY = ctx.playerY;
      targetZ = destZ;
      this.spawnRing(ctx.playerX, ctx.playerY + 0.25, ctx.playerZ, 0xc58bff, 0.6, 3.0, 0.32, 0.6);
      this.spawnBurst(ctx.playerX, ctx.playerY + 1.0, ctx.playerZ, 0xc58bff, 10, 4.2, -0.5);
      if (!ctx.inVehicle) {
        ctx.blinkPlayer(destX, ctx.playerY + 0.2, destZ);
      }
      this.spawnRing(destX, ctx.playerY + 0.25, destZ, 0xf2d1ff, 2.8, 0.4, 0.32, 0.8);
      this.spawnBurst(destX, ctx.playerY + 1.0, destZ, 0xf2d1ff, 12, 4.5, -1.2);
      this.playSpellTone(620, 1240, 0.16, 'sine', 0.12);
      this.hooks.events.emit('camera:fovKick', { deltaFov: 8.0 });
    } else if (id === 'heal') {
      ctx.healPlayer(Math.abs(spec.damage));
      this.spawnRing(ctx.playerX, ctx.playerY + 0.2, ctx.playerZ, 0x45f0a8, 0.5, 3.8, 0.72, 2.2);
      this.spawnRing(ctx.playerX, ctx.playerY + 0.8, ctx.playerZ, 0x8effdc, 0.9, 2.8, 0.55, 2.8);
      this.spawnBurst(ctx.playerX, ctx.playerY + 0.6, ctx.playerZ, 0x45f0a8, 16, 2.6, -3.2);
      this.triggerFlash(ctx.playerX, ctx.playerY + 1.8, ctx.playerZ, 0x45f0a8, 2.4, 0.45);
      this.playSpellTone(420, 840, 0.36, 'sine', 0.13);
      this.hooks.events.emit('ui:toast', {
        speaker: 'VITAL AURA',
        text: `+${Math.abs(spec.damage)} HP restored`,
        durationSec: 1.5,
      });
    } else if (id === 'frost_nova') {
      this.spawnRing(ctx.playerX, ctx.playerY + 0.22, ctx.playerZ, 0x7ef3ff, 0.8, spec.aoeRadius, 0.55, 0.1);
      this.spawnRing(ctx.playerX, ctx.playerY + 0.65, ctx.playerZ, 0xd4fbff, 0.5, spec.aoeRadius * 0.72, 0.42, 0.8);
      this.spawnBurst(ctx.playerX, ctx.playerY + 0.8, ctx.playerZ, 0xb8f9ff, 20, 10.5, 1.5);
      this.triggerFlash(ctx.playerX, ctx.playerY + 1.8, ctx.playerZ, 0x7ef3ff, 3.2, 0.3);
      this.hooks.worldInteraction.triggerExplosion({
        x: ctx.playerX,
        y: ctx.playerY + 0.6,
        z: ctx.playerZ,
        radius: spec.aoeRadius,
        maxDamage: spec.damage,
        maxImpulse: spec.impulse,
        attackerIsPlayer: true,
      });
      this.playSpellTone(720, 260, 0.42, 'triangle', 0.14);
      this.hooks.events.emit('camera:shake', { intensity: 0.22, durationSec: 0.22 });
    }

    this.hooks.events.emit('magic:cast', {
      spellId: id,
      originX: ox,
      originY: oy,
      originZ: oz,
      dirX: ctx.aimDirX,
      dirY: ctx.aimDirY,
      dirZ: ctx.aimDirZ,
      targetX,
      targetY,
      targetZ,
      byPlayer: true,
    });
    return true;
  }

  public playRemoteSpellFx(
    spellId: string,
    ox: number,
    oy: number,
    oz: number,
    dirX: number,
    dirY: number,
    dirZ: number,
    targetX?: number,
    targetY?: number,
    targetZ?: number,
  ): void {
    if (spellId === 'fireball') {
      this.spawnProjectile(ox, oy, oz, dirX, dirY, dirZ, SPELL_SPECS.fireball.projectileSpeed);
    } else if (spellId === 'lightning' && targetX !== undefined && targetY !== undefined && targetZ !== undefined) {
      this.spawnBolt(targetX, targetY, targetZ);
      this.spawnRing(targetX, targetY + 0.2, targetZ, 0x9bd6ff, 0.5, 4.2, 0.3, 0);
    } else if (spellId === 'heal') {
      this.spawnRing(ox, oy - 0.8, oz, 0x45f0a8, 0.5, 3.2, 0.6, 2.0);
    } else if (spellId === 'frost_nova') {
      this.spawnRing(ox, oy - 0.8, oz, 0x7ef3ff, 0.8, 9.0, 0.5, 0.1);
    } else if (spellId === 'force_push') {
      this.spawnRing(ox, oy - 0.5, oz, 0x62d2ff, 0.6, 7.5, 0.4, 0.4);
    } else if (spellId === 'blink') {
      this.spawnRing(ox, oy - 0.8, oz, 0xc58bff, 0.6, 2.8, 0.3, 0.6);
    }
  }

  public update(dt: number, playerColliderHandle: number): void {
    if (this.mana < MAX_MANA) {
      this.mana = Math.min(MAX_MANA, this.mana + MANA_REGEN_PER_SEC * dt);
    }
    for (const id of SPELL_ORDER) {
      if (this.cooldowns[id] > 0) {
        this.cooldowns[id] = Math.max(0, this.cooldowns[id] - dt);
      }
    }

    if (this.flashTimer > 0) {
      this.flashTimer -= dt;
      this.flashLight.intensity = Math.max(0, this.flashTimer * 18);
    }

    const exclude = new Set<number>([playerColliderHandle]);
    for (const p of this.projectiles) {
      if (!p.active) continue;
      p.life += dt;
      p.trailAccum += dt;
      const stepX = p.vx * dt;
      const stepY = p.vy * dt;
      const stepZ = p.vz * dt;
      const stepDist = Math.hypot(stepX, stepY, stepZ);
      let hitPoint: { x: number; y: number; z: number } | null = null;

      if (stepDist > 0.001) {
        const hit = this.hooks.physics.castRayAny(
          { x: p.x, y: p.y, z: p.z },
          { x: stepX / stepDist, y: stepY / stepDist, z: stepZ / stepDist },
          stepDist + p.radius,
          undefined,
          exclude,
        );
        if (hit) {
          hitPoint = {
            x: p.x + (stepX / stepDist) * hit.distance,
            y: p.y + (stepY / stepDist) * hit.distance,
            z: p.z + (stepZ / stepDist) * hit.distance,
          };
        }
      }

      p.x += stepX;
      p.y += stepY;
      p.z += stepZ;
      p.mesh.position.set(p.x, p.y, p.z);
      const pulse = 1 + Math.sin(p.life * 28) * 0.14;
      p.mesh.scale.setScalar(pulse);

      if (p.trailAccum >= 0.04) {
        p.trailAccum = 0;
        this.spawnBurst(p.x, p.y, p.z, 0xff9a3c, 1, 1.4, 0.8);
      }

      if (hitPoint || p.y <= 0.15 || p.life >= p.maxLife) {
        const ix = hitPoint ? hitPoint.x : p.x;
        const iy = hitPoint ? hitPoint.y : Math.max(0.2, p.y);
        const iz = hitPoint ? hitPoint.z : p.z;
        p.active = false;
        p.mesh.visible = false;
        this.detonateFireball(ix, iy, iz);
      }
    }

    for (const r of this.rings) {
      if (!r.active) continue;
      r.life += dt;
      const t = Math.min(1, r.life / r.maxLife);
      const s = THREE.MathUtils.lerp(r.startScale, r.endScale, 1 - Math.pow(1 - t, 3));
      r.mesh.scale.setScalar(s);
      r.mesh.position.y += r.riseSpeed * dt;
      r.mat.opacity = (1 - t) * 0.85;
      if (t >= 1) {
        r.active = false;
        r.mesh.visible = false;
      }
    }

    for (const b of this.bolts) {
      if (!b.active) continue;
      b.life += dt;
      const t = Math.min(1, b.life / b.maxLife);
      b.mat.opacity = (1 - t);
      if (t >= 1) {
        b.active = false;
        b.line.visible = false;
      }
    }

    for (const s of this.sparks) {
      if (!s.active) continue;
      s.life += dt;
      const t = Math.min(1, s.life / s.maxLife);
      s.vy -= s.gravity * dt;
      s.mesh.position.x += s.vx * dt;
      s.mesh.position.y += s.vy * dt;
      s.mesh.position.z += s.vz * dt;
      s.mesh.scale.setScalar(Math.max(0.05, 1 - t));
      s.mat.opacity = 1 - t;
      if (t >= 1) {
        s.active = false;
        s.mesh.visible = false;
      }
    }
  }

  private detonateFireball(x: number, y: number, z: number): void {
    const spec = SPELL_SPECS.fireball;
    this.spawnRing(x, y + 0.15, z, 0xff6b2b, 0.7, spec.aoeRadius * 1.08, 0.45, 0.4);
    this.spawnBurst(x, y + 0.4, z, 0xff7b29, 18, 9.5, 8.0);
    this.triggerFlash(x, y + 1.5, z, 0xff8a3a, 4.2, 0.25);
    this.hooks.worldInteraction.triggerExplosion({
      x,
      y: y + 0.2,
      z,
      radius: spec.aoeRadius,
      maxDamage: spec.damage,
      maxImpulse: spec.impulse,
      attackerIsPlayer: true,
    });
    this.hooks.effects.spawnExplosionVfx(x, y, z, spec.aoeRadius, Math.max(0.03, y - 0.15));
    this.hooks.events.emit('magic:impact', { spellId: 'fireball', x, y, z, intensity: 1.0 });
    this.hooks.events.emit('camera:shake', { intensity: 0.36, durationSec: 0.32 });
    this.hooks.events.emit('physics:hitstop', { durationSec: 0.036 });
  }

  private spawnProjectile(
    ox: number,
    oy: number,
    oz: number,
    dx: number,
    dy: number,
    dz: number,
    speed: number,
  ): void {
    const slot = this.projectiles.find((p) => !p.active);
    if (!slot) return;
    slot.active = true;
    slot.x = ox;
    slot.y = oy;
    slot.z = oz;
    slot.vx = dx * speed;
    slot.vy = dy * speed;
    slot.vz = dz * speed;
    slot.life = 0;
    slot.maxLife = 1.9;
    slot.trailAccum = 0;
    slot.mesh.position.set(ox, oy, oz);
    slot.mesh.visible = true;
  }

  private spawnRing(
    x: number,
    y: number,
    z: number,
    colorHex: number,
    startScale: number,
    endScale: number,
    maxLife: number,
    riseSpeed: number,
  ): void {
    const slot = this.rings.find((r) => !r.active);
    if (!slot) return;
    slot.active = true;
    slot.life = 0;
    slot.maxLife = maxLife;
    slot.startScale = startScale;
    slot.endScale = endScale;
    slot.riseSpeed = riseSpeed;
    slot.mat.color.setHex(colorHex);
    slot.mat.opacity = 0.85;
    slot.mesh.position.set(x, y, z);
    slot.mesh.scale.setScalar(startScale);
    slot.mesh.visible = true;
  }

  private spawnBolt(tx: number, ty: number, tz: number): void {
    const slot = this.bolts.find((b) => !b.active);
    if (!slot) return;
    slot.active = true;
    slot.life = 0;
    slot.maxLife = 0.24;
    const skyY = ty + 24;
    for (let i = 0; i < 12; i++) {
      const f = i / 11;
      const jitter = i === 0 || i === 11 ? 0 : 1.35 * (1 - Math.abs(f - 0.5) * 0.9);
      this.boltPosBuffer[i * 3] = tx + (Math.random() - 0.5) * jitter;
      this.boltPosBuffer[i * 3 + 1] = THREE.MathUtils.lerp(skyY, ty, f);
      this.boltPosBuffer[i * 3 + 2] = tz + (Math.random() - 0.5) * jitter;
    }
    const attr = slot.line.geometry.getAttribute('position') as THREE.BufferAttribute;
    attr.copyArray(this.boltPosBuffer);
    attr.needsUpdate = true;
    slot.mat.opacity = 1;
    slot.line.visible = true;
  }

  private spawnBurst(
    x: number,
    y: number,
    z: number,
    colorHex: number,
    count: number,
    speed: number,
    gravity: number,
  ): void {
    let spawned = 0;
    for (const s of this.sparks) {
      if (s.active) continue;
      s.active = true;
      s.life = 0;
      s.maxLife = 0.28 + Math.random() * 0.34;
      s.gravity = gravity;
      const theta = Math.random() * Math.PI * 2;
      const spd = speed * (0.45 + Math.random() * 0.75);
      s.vx = Math.cos(theta) * spd;
      s.vy = Math.abs(gravity < 0 ? 1 : 0.65) * spd * (0.35 + Math.random() * 0.65);
      s.vz = Math.sin(theta) * spd;
      s.mat.color.setHex(colorHex);
      s.mat.opacity = 0.95;
      s.mesh.position.set(x, y, z);
      s.mesh.scale.setScalar(0.8 + Math.random() * 0.7);
      s.mesh.visible = true;
      spawned += 1;
      if (spawned >= count) break;
    }
  }

  private triggerFlash(
    x: number,
    y: number,
    z: number,
    colorHex: number,
    intensity: number,
    durationSec: number,
  ): void {
    this.flashLight.position.set(x, y, z);
    this.flashLight.color.setHex(colorHex);
    this.flashLight.intensity = intensity;
    this.flashTimer = durationSec;
  }

  private playSpellTone(
    freqStart: number,
    freqEnd: number,
    duration: number,
    wave: OscillatorType,
    volume: number,
  ): void {
    try {
      const ctx = (this.hooks.audio as unknown as { ctx?: AudioContext | null }).ctx;
      if (!ctx || ctx.state !== 'running') return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = wave;
      osc.frequency.setValueAtTime(freqStart, now);
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + duration);
      gain.gain.setValueAtTime(volume, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + duration + 0.02);
    } catch {
      // Safe silent fallback if audio context is unavailable
    }
  }

  public dispose(): void {
    this.sharedOrbGeo.dispose();
    this.sharedOrbMat.dispose();
    this.sharedRingGeo.dispose();
    this.sharedSparkGeo.dispose();
    for (const r of this.rings) r.mat.dispose();
    for (const b of this.bolts) {
      b.line.geometry.dispose();
      b.mat.dispose();
    }
    for (const s of this.sparks) s.mat.dispose();
    this.group.parent?.remove(this.group);
  }
}
