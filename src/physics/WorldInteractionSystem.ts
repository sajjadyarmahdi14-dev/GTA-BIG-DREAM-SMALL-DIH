import type { AudioSystem } from '../audio/AudioSystem.ts';
import type { EffectsManager, ImpactMaterialKind } from '../effects/EffectsManager.ts';
import type { PhysicsWorld } from './PhysicsWorld.ts';

export type DamageSourceKind =
  | 'melee_light'
  | 'melee_heavy'
  | 'kick'
  | 'bullet'
  | 'vehicle_impact'
  | 'explosion'
  | 'falling_prop';

export interface WorldImpactPayload {
  damage: number;
  impulse: number;
  source: DamageSourceKind;
  pointX: number;
  pointY: number;
  pointZ: number;
  dirX: number;
  dirY: number;
  dirZ: number;
  attackerIsPlayer: boolean;
  vehicleMassFactor?: number;
}

export interface WorldImpactOutcome {
  handled: boolean;
  material: ImpactMaterialKind;
  broken: boolean;
  cracked: boolean;
  plowThrough: boolean;
  momentumLossRatio: number; // 0..1 speed loss when vehicle plows through
}

export interface InteractableWorldObject {
  id: string;
  material: ImpactMaterialKind;
  x: number;
  y: number;
  z: number;
  breakMomentumThreshold: number;
  plowMomentumLoss: number;
  isDestroyed: () => boolean;
  onImpact: (payload: WorldImpactPayload) => WorldImpactOutcome;
}

export interface ExplosionRequest {
  x: number;
  y: number;
  z: number;
  radius: number;
  maxDamage: number;
  maxImpulse: number;
  attackerIsPlayer: boolean;
  sourceVehicleId?: string;
}

export interface ExplosionHooks {
  getPlayerPosition: () => { x: number; y: number; z: number; colliderHandle: number; inVehicle: boolean };
  damagePlayer: (damage: number, vx: number, vy: number, vz: number, srcX: number, srcZ: number) => void;
  affectNpcsInBlast: (
    x: number,
    y: number,
    z: number,
    radius: number,
    maxDamage: number,
    maxImpulse: number,
    attackerIsPlayer: boolean,
    checkLos: (tx: number, ty: number, tz: number) => boolean,
  ) => void;
  affectVehiclesInBlast: (
    x: number,
    y: number,
    z: number,
    radius: number,
    maxDamage: number,
    maxImpulse: number,
    sourceVehicleId?: string,
  ) => void;
  notifyViolence: (x: number, z: number, byPlayer: boolean, radius: number) => void;
}

export class WorldInteractionSystem {
  private objectsByCollider = new Map<number, InteractableWorldObject>();
  private cellSize = 12;
  private grid = new Map<string, Set<InteractableWorldObject>>();
  private activeQueue: Array<{ id: string; obj: InteractableWorldObject }> = [];
  private effects: EffectsManager;
  private audio: AudioSystem;
  private physics: PhysicsWorld;
  private explosionHooks?: ExplosionHooks;
  private activeExplosionsLock = 0;

  private rayOrigin = { x: 0, y: 0, z: 0 };
  private rayDir = { x: 0, y: 0, z: 0 };

  public destructibleBrokenCount = 0;
  public glassBrokenCount = 0;
  public treesFelledCount = 0;
  public explosionCount = 0;

  constructor(physics: PhysicsWorld, effects: EffectsManager, audio: AudioSystem) {
    this.physics = physics;
    this.effects = effects;
    this.audio = audio;
  }

  public setExplosionHooks(hooks: ExplosionHooks): void {
    this.explosionHooks = hooks;
  }

  private cellKey(cx: number, cz: number): string {
    return `${cx}:${cz}`;
  }

  public registerObject(colliderHandle: number, obj: InteractableWorldObject): void {
    this.objectsByCollider.set(colliderHandle, obj);
    const cx = Math.floor(obj.x / this.cellSize);
    const cz = Math.floor(obj.z / this.cellSize);
    const k = this.cellKey(cx, cz);
    let bucket = this.grid.get(k);
    if (!bucket) {
      bucket = new Set();
      this.grid.set(k, bucket);
    }
    bucket.add(obj);
    void this.activeQueue;
  }

  public unregisterCollider(colliderHandle: number): void {
    this.objectsByCollider.delete(colliderHandle);
  }

  public hasCollider(colliderHandle: number): boolean {
    return this.objectsByCollider.has(colliderHandle);
  }

  public getObjectByCollider(colliderHandle: number): InteractableWorldObject | undefined {
    return this.objectsByCollider.get(colliderHandle);
  }

  public queryNear(x: number, z: number, radius: number): InteractableWorldObject[] {
    const minCx = Math.floor((x - radius) / this.cellSize);
    const maxCx = Math.floor((x + radius) / this.cellSize);
    const minCz = Math.floor((z - radius) / this.cellSize);
    const maxCz = Math.floor((z + radius) / this.cellSize);
    const rSq = radius * radius;
    const out: InteractableWorldObject[] = [];
    const seen = new Set<InteractableWorldObject>();
    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cz = minCz; cz <= maxCz; cz++) {
        const bucket = this.grid.get(this.cellKey(cx, cz));
        if (!bucket) continue;
        for (const obj of bucket) {
          if (seen.has(obj) || obj.isDestroyed()) continue;
          const dx = obj.x - x;
          const dz = obj.z - z;
          if (dx * dx + dz * dz <= rSq) {
            seen.add(obj);
            out.push(obj);
          }
        }
      }
    }
    return out;
  }

  public applyImpactByHandle(colliderHandle: number, payload: WorldImpactPayload): WorldImpactOutcome {
    const obj = this.objectsByCollider.get(colliderHandle);
    if (!obj || obj.isDestroyed()) {
      return {
        handled: false,
        material: 'concrete',
        broken: false,
        cracked: false,
        plowThrough: false,
        momentumLossRatio: 0,
      };
    }
    return obj.onImpact(payload);
  }

  public applyMeleeCone(
    x: number,
    y: number,
    z: number,
    fwdX: number,
    fwdZ: number,
    range: number,
    payloadBase: Omit<WorldImpactPayload, 'pointX' | 'pointY' | 'pointZ' | 'dirX' | 'dirY' | 'dirZ'>,
  ): boolean {
    const near = this.queryNear(x, z, range + 1.2);
    let anyHit = false;
    for (const obj of near) {
      if (Math.abs(obj.y - y) > 2.4) continue;
      const dx = obj.x - x;
      const dz = obj.z - z;
      const d = Math.hypot(dx, dz);
      if (d > range + 0.65) continue;
      if (d > 0.35) {
        const dot = (dx / d) * fwdX + (dz / d) * fwdZ;
        if (dot < 0.2) continue;
      }
      const outcome = obj.onImpact({
        ...payloadBase,
        pointX: obj.x,
        pointY: y + 0.85,
        pointZ: obj.z,
        dirX: fwdX,
        dirY: 0.1,
        dirZ: fwdZ,
      });
      if (outcome.handled) anyHit = true;
    }
    return anyHit;
  }

  public hasLineOfSight(sx: number, sy: number, sz: number, tx: number, ty: number, tz: number): boolean {
    const dx = tx - sx;
    const dy = ty - sy;
    const dz = tz - sz;
    const dist = Math.hypot(dx, dy, dz);
    if (dist < 0.25) return true;
    this.rayOrigin.x = sx;
    this.rayOrigin.y = sy;
    this.rayOrigin.z = sz;
    this.rayDir.x = dx / dist;
    this.rayDir.y = dy / dist;
    this.rayDir.z = dz / dist;
    const hit = this.physics.castRay(this.rayOrigin, this.rayDir, dist - 0.18, undefined, undefined, true);
    if (!hit) return true;
    // Destructible glass or light props shouldn't block big shockwaves completely
    const obj = this.objectsByCollider.get(hit.colliderHandle);
    if (obj && (obj.material === 'glass' || obj.material === 'foliage')) {
      return true;
    }
    return hit.distance >= dist - 0.55;
  }

  public triggerExplosion(req: ExplosionRequest): void {
    // Re-entrancy cap against infinite chain explosion loops in the same tick
    if (this.activeExplosionsLock >= 4) return;
    this.activeExplosionsLock++;
    this.explosionCount++;

    try {
      this.rayOrigin.x = req.x;
      this.rayOrigin.y = req.y + 1.2;
      this.rayOrigin.z = req.z;
      this.rayDir.x = 0;
      this.rayDir.y = -1;
      this.rayDir.z = 0;
      const gHit = this.physics.castRay(this.rayOrigin, this.rayDir, 4.5);
      const groundY = gHit ? this.rayOrigin.y - gHit.distance : Math.max(0.02, req.y - 0.2);

      this.effects.spawnExplosionVfx(req.x, req.y, req.z, req.radius, groundY);

      const playerPos = this.explosionHooks?.getPlayerPosition();
      const playerDist = playerPos ? Math.hypot(playerPos.x - req.x, playerPos.z - req.z) : 12;
      const atten = Math.max(0.18, 1 - playerDist / 75);
      this.audio.playExplosion(atten);

      // 1. Shatter/break exposed destructibles & trees inside blast radius (with LOS wall check)
      const nearObjs = this.queryNear(req.x, req.z, req.radius * 1.15);
      for (const obj of nearObjs) {
        const dx = obj.x - req.x;
        const dy = obj.y + 0.6 - req.y;
        const dz = obj.z - req.z;
        const dist = Math.hypot(dx, dy, dz);
        if (dist > req.radius * 1.15) continue;
        // Thin glass breaks even slightly further out from overpressure wave
        const effectiveRadius = obj.material === 'glass' ? req.radius * 1.12 : req.radius;
        if (dist > effectiveRadius) continue;

        const losClear =
          dist < 2.2 ||
          obj.material === 'glass' ||
          this.hasLineOfSight(req.x, req.y + 0.65, req.z, obj.x, obj.y + 0.65, obj.z);
        if (!losClear) continue;

        const falloff = Math.max(0.12, 1 - dist / effectiveRadius);
        const len = dist > 0.05 ? dist : 1;
        obj.onImpact({
          damage: req.maxDamage * falloff,
          impulse: req.maxImpulse * falloff,
          source: 'explosion',
          pointX: obj.x,
          pointY: obj.y + 0.6,
          pointZ: obj.z,
          dirX: dx / len,
          dirY: 0.38,
          dirZ: dz / len,
          attackerIsPlayer: req.attackerIsPlayer,
        });
      }

      // 2. Affect nearby vehicles with shockwave push & progressive vehicle damage
      this.explosionHooks?.affectVehiclesInBlast(
        req.x,
        req.y,
        req.z,
        req.radius,
        req.maxDamage,
        req.maxImpulse,
        req.sourceVehicleId,
      );

      // 3. Affect nearby NPCs with radial directional ragdoll launch & damage (respecting wall cover!)
      this.explosionHooks?.affectNpcsInBlast(
        req.x,
        req.y,
        req.z,
        req.radius,
        req.maxDamage,
        req.maxImpulse,
        req.attackerIsPlayer,
        (tx, ty, tz) => this.hasLineOfSight(req.x, req.y + 0.7, req.z, tx, ty + 0.8, tz),
      );

      // 4. Affect player if within radius & not completely shielded by solid concrete wall
      if (playerPos && playerDist < req.radius) {
        const shielded =
          playerDist > 2.5 &&
          !this.hasLineOfSight(req.x, req.y + 0.7, req.z, playerPos.x, playerPos.y + 0.4, playerPos.z);
        if (!shielded) {
          const falloff = Math.max(0.15, 1 - playerDist / req.radius);
          const dmg = Math.round(req.maxDamage * 0.52 * falloff);
          const dx = playerPos.x - req.x;
          const dz = playerPos.z - req.z;
          const len = Math.hypot(dx, dz) || 1;
          const pushSpd = Math.min(13, req.maxImpulse * 0.78 * falloff);
          this.explosionHooks?.damagePlayer(
            dmg,
            (dx / len) * pushSpd,
            3.5 + 4.5 * falloff,
            (dz / len) * pushSpd,
            req.x,
            req.z,
          );
        }
      }

      this.explosionHooks?.notifyViolence(req.x, req.z, req.attackerIsPlayer, req.radius * 3.5);
    } finally {
      this.activeExplosionsLock--;
    }
  }
}
