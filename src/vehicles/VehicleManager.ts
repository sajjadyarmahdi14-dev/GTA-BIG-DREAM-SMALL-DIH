import * as THREE from 'three';
import type { AudioSystem } from '../audio/AudioSystem.ts';
import type { EffectsManager } from '../effects/EffectsManager.ts';
import type { PhysicsWorld } from '../physics/PhysicsWorld.ts';
import type { WorldInteractionSystem } from '../physics/WorldInteractionSystem.ts';
import { ROAD_TOP_Y, SIDEWALK_TOP_Y } from '../world/WorldMapData.ts';
import { Vehicle } from './Vehicle.ts';
import { VehicleMeshBuilder } from './VehicleMeshBuilder.ts';
import {
  stepVehiclePhysics,
  type DrivingInput,
  type VehiclePhysicsContext,
  type VehicleStepOutcome,
} from './VehiclePhysics.ts';
import type { VehicleSpawnSpec } from './VehicleTypes.ts';

const PARKED_SPAWNS: VehicleSpawnSpec[] = [
  // Right near Sunview Park spawn so player immediately spots driveable cars
  { id: 'parked-sedan-park-s', kind: 'sedan', x: -11, y: ROAD_TOP_Y, z: 25.4, yaw: -Math.PI / 2, color: 0x3b638f },
  { id: 'parked-sports-park-e', kind: 'sports', x: 25.4, y: ROAD_TOP_Y, z: 11, yaw: 0, color: 0xd93c2e },
  { id: 'parked-suv-park-w', kind: 'suv', x: -25.4, y: ROAD_TOP_Y, z: -10, yaw: Math.PI, color: 0x3f5e46 },

  // Midtown Motel parking lot (-60, 4)
  { id: 'parked-sedan-motel-1', kind: 'sedan', x: -53, y: SIDEWALK_TOP_Y + 0.04, z: 12, yaw: Math.PI, color: 0xc29848 },
  { id: 'parked-suv-motel-2', kind: 'suv', x: -61, y: SIDEWALK_TOP_Y + 0.04, z: 12, yaw: Math.PI, color: 0x5c6470 },

  // Downtown North curb & Civic Arcade
  { id: 'parked-sports-downtown', kind: 'sports', x: 14, y: ROAD_TOP_Y, z: -38.6, yaw: Math.PI / 2, color: 0xe6a327 },
  { id: 'parked-sedan-pacific', kind: 'sedan', x: 56, y: ROAD_TOP_Y, z: -38.6, yaw: Math.PI / 2, color: 0x4b6e58 },
  { id: 'parked-sedan-civic', kind: 'sedan', x: 38.6, y: ROAD_TOP_Y, z: 14, yaw: Math.PI, color: 0x7a3342 },

  // Southport Industrial & Commerce
  { id: 'parked-pickup-southport', kind: 'pickup', x: -54, y: ROAD_TOP_Y, z: 89.4, yaw: -Math.PI / 2, color: 0x38506e },
  { id: 'parked-pickup-commerce', kind: 'pickup', x: 12, y: ROAD_TOP_Y, z: 89.4, yaw: Math.PI / 2, color: 0x8f4e2e },

  // Sunbelt Gas & Service Station (128, 128)
  { id: 'parked-pickup-gas', kind: 'pickup', x: 116, y: SIDEWALK_TOP_Y, z: 120, yaw: Math.PI / 2, color: 0x326e55 },
  { id: 'parked-sedan-gas', kind: 'sedan', x: 138, y: SIDEWALK_TOP_Y, z: 136, yaw: 0, color: 0xc9ccd1 },

  // Northgate Parking Plaza (-128, -128)
  { id: 'parked-suv-northgate', kind: 'suv', x: -136, y: SIDEWALK_TOP_Y, z: -120, yaw: 0, color: 0x263547 },
  { id: 'parked-sports-northgate', kind: 'sports', x: -122, y: SIDEWALK_TOP_Y, z: -134, yaw: Math.PI, color: 0x3885c7 },

  // Harborview Auto Lot (128, -128)
  { id: 'parked-sports-harbor', kind: 'sports', x: 122, y: SIDEWALK_TOP_Y, z: -122, yaw: -Math.PI / 4, color: 0xd44b3e },
  { id: 'parked-suv-harbor', kind: 'suv', x: 136, y: SIDEWALK_TOP_Y, z: -122, yaw: Math.PI / 4, color: 0xdad6cc },

  // Phase 5 Expanded Districts: Downtown Core
  { id: 'parked-taxi-downtown-spire', kind: 'taxi', x: -25.4, y: ROAD_TOP_Y, z: -192, yaw: Math.PI, color: 0xe8b523 },
  { id: 'parked-sports-downtown-spire', kind: 'sports', x: 25.4, y: ROAD_TOP_Y, z: -182, yaw: 0, color: 0xc2cad4 },
  { id: 'parked-sedan-downtown-n', kind: 'sedan', x: -38.6, y: ROAD_TOP_Y, z: -128, yaw: Math.PI, color: 0x3b4859 },

  // Commercial: Jelly Mall & Auto Show
  { id: 'parked-sedan-mall', kind: 'sedan', x: 186, y: ROAD_TOP_Y, z: -38.6, yaw: Math.PI / 2, color: 0x2b7280 },
  { id: 'parked-taxi-mall', kind: 'taxi', x: 204, y: ROAD_TOP_Y, z: -38.6, yaw: -Math.PI / 2, color: 0xe8b523 },
  { id: 'parked-sports-automall', kind: 'sports', x: 186, y: SIDEWALK_TOP_Y + 0.04, z: -179, yaw: Math.PI / 4, color: 0xe33b2e },
  { id: 'parked-suv-automall', kind: 'suv', x: 202, y: SIDEWALK_TOP_Y + 0.04, z: -179, yaw: -Math.PI / 4, color: 0x2d3845 },

  // Nightlife: Neon Quarter & Club Mirage
  { id: 'parked-taxi-mirage', kind: 'taxi', x: 186, y: ROAD_TOP_Y, z: 153.4, yaw: -Math.PI / 2, color: 0xe8b523 },
  { id: 'parked-sports-mirage', kind: 'sports', x: 200, y: ROAD_TOP_Y, z: 153.4, yaw: -Math.PI / 2, color: 0xb83078 },
  { id: 'parked-sedan-neon', kind: 'sedan', x: 250, y: ROAD_TOP_Y, z: 89.4, yaw: Math.PI / 2, color: 0x222630 },

  // Industrial: Southport Warehouses & Construction Site
  { id: 'parked-truck-construction', kind: 'truck', x: -134, y: ROAD_TOP_Y, z: 217.4, yaw: -Math.PI / 2, color: 0xc97324 },
  { id: 'parked-truck-freight', kind: 'truck', x: -192, y: ROAD_TOP_Y, z: 153.4, yaw: Math.PI / 2, color: 0x325878 },
  { id: 'parked-pickup-depot', kind: 'pickup', x: -153.4, y: ROAD_TOP_Y, z: 128, yaw: Math.PI, color: 0x5b646e },
  { id: 'parked-truck-westind', kind: 'truck', x: -256, y: ROAD_TOP_Y, z: 89.4, yaw: -Math.PI / 2, color: 0x7d3a30 },

  // Oakwood Residential, Parks & Sunbelt Suburbs
  { id: 'parked-sedan-oakwood', kind: 'sedan', x: -192, y: ROAD_TOP_Y, z: -89.4, yaw: Math.PI / 2, color: 0x4b7085 },
  { id: 'parked-suv-oakwood', kind: 'suv', x: -217.4, y: ROAD_TOP_Y, z: -128, yaw: Math.PI, color: 0x50664a },
  { id: 'parked-taxi-emeraldpark', kind: 'taxi', x: -89.4, y: ROAD_TOP_Y, z: -256, yaw: 0, color: 0xe8b523 },
  { id: 'parked-sedan-southbay', kind: 'sedan', x: 28, y: ROAD_TOP_Y, z: 217.4, yaw: -Math.PI / 2, color: 0x78503c },
  { id: 'parked-suv-suburb-n', kind: 'suv', x: 0, y: ROAD_TOP_Y, z: -345.4, yaw: Math.PI / 2, color: 0x3e596e },
  { id: 'parked-sedan-suburb-s', kind: 'sedan', x: 128, y: ROAD_TOP_Y, z: 345.4, yaw: -Math.PI / 2, color: 0xa64438 },
  { id: 'parked-pickup-suburb-e', kind: 'pickup', x: 345.4, y: ROAD_TOP_Y, z: -128, yaw: 0, color: 0x5b6e49 },
];

export interface NearbyVehiclePrompt {
  vehicle: Vehicle;
  distance: number;
}

export class VehicleManager {
  private scene: THREE.Scene;
  private physics: PhysicsWorld;
  private meshBuilder = new VehicleMeshBuilder();
  private vehicles: Vehicle[] = [];
  private vehicleByCollider = new Map<number, Vehicle>();
  private exteriorHidden = false;
  private interaction?: WorldInteractionSystem;
  private effects?: EffectsManager;
  private audio?: AudioSystem;
  private onVehicleWreckedCb?: (vehicle: Vehicle) => void;

  public activeVehicle: Vehicle | null = null;

  constructor(scene: THREE.Scene, physics: PhysicsWorld) {
    this.scene = scene;
    this.physics = physics;
  }

  public setWorldHooks(hooks: {
    interaction: WorldInteractionSystem;
    effects: EffectsManager;
    audio: AudioSystem;
    onVehicleWrecked?: (vehicle: Vehicle) => void;
  }): void {
    this.interaction = hooks.interaction;
    this.effects = hooks.effects;
    this.audio = hooks.audio;
    this.onVehicleWreckedCb = hooks.onVehicleWrecked;
  }

  public spawnInitialParkedVehicles(): void {
    for (const spec of PARKED_SPAWNS) {
      this.spawnVehicle(spec);
    }
  }

  public spawnVehicle(spec: VehicleSpawnSpec): Vehicle {
    const vehicle = new Vehicle(spec, this.meshBuilder, this.scene, this.physics);
    this.vehicles.push(vehicle);
    this.vehicleByCollider.set(vehicle.collider.handle, vehicle);
    return vehicle;
  }

  public removeVehicle(vehicle: Vehicle): void {
    const idx = this.vehicles.indexOf(vehicle);
    if (idx === -1) return;
    if (this.activeVehicle === vehicle) {
      this.activeVehicle = null;
    }
    this.vehicles.splice(idx, 1);
    this.vehicleByCollider.delete(vehicle.collider.handle);
    vehicle.dispose(this.scene);
    this.physics.removeRigidBody(vehicle.body, vehicle.collider.handle);
  }

  public getAllVehicles(): readonly Vehicle[] {
    return this.vehicles;
  }

  public getByCollider(handle: number): Vehicle | undefined {
    return this.vehicleByCollider.get(handle);
  }

  public findNearestEnterable(
    px: number,
    py: number,
    pz: number,
    maxDistance = 4.0,
  ): NearbyVehiclePrompt | null {
    if (this.activeVehicle) return null;

    let best: Vehicle | null = null;
    let bestDist = maxDistance;

    for (const v of this.vehicles) {
      if (v.occupied || v.wrecked) continue;
      const dy = Math.abs(v.y - py);
      if (dy > 2.4) continue;
      const dist = Math.hypot(v.x - px, v.z - pz);
      if (dist < bestDist) {
        bestDist = dist;
        best = v;
      }
    }

    return best ? { vehicle: best, distance: bestDist } : null;
  }

  public enterVehicle(vehicle: Vehicle): void {
    if (this.activeVehicle) return;
    this.activeVehicle = vehicle;
    vehicle.occupied = true;
    vehicle.syncTransforms();
  }

  public findSafeExitPose(
    vehicle: Vehicle,
    playerHalfHeight: number,
    playerRadius: number,
    playerColliderHandle: number,
  ): { x: number; y: number; z: number; yaw: number } {
    const exclude = new Set<number>([vehicle.collider.handle, playerColliderHandle]);
    const candidates = vehicle.getExitCandidates();
    const bottomOffset = playerHalfHeight + playerRadius;

    for (const cand of candidates) {
      // Cast downward ray to find exact ground height at candidate exit location
      const groundHit = this.physics.castRay(
        { x: cand.x, y: cand.y + 1.5, z: cand.z },
        { x: 0, y: -1, z: 0 },
        4.0,
        undefined,
        exclude,
      );
      if (!groundHit) continue;

      const groundY = cand.y + 1.5 - groundHit.distance;
      const capsuleCenterY = groundY + bottomOffset + 0.05;

      if (
        this.physics.isCapsuleSpotClear(
          cand.x,
          capsuleCenterY,
          cand.z,
          playerHalfHeight,
          playerRadius,
          exclude,
        )
      ) {
        return { x: cand.x, y: groundY + 0.04, z: cand.z, yaw: vehicle.yaw };
      }
    }

    // Guaranteed roof fallback
    return {
      x: vehicle.x,
      y: vehicle.y + vehicle.spec.halfHeight * 2 + 0.15,
      z: vehicle.z,
      yaw: vehicle.yaw,
    };
  }

  public exitActiveVehicle(): Vehicle | null {
    const v = this.activeVehicle;
    if (!v) return null;
    v.occupied = false;
    v.isBraking = false;
    v.isReversing = false;
    v.isDrifting = false;
    v.boosting = false;
    v.syncTransforms();
    this.activeVehicle = null;
    return v;
  }

  private resolveVehicleToVehicleHit(
    v: Vehicle,
    otherHandle: number,
    pushX: number,
    pushZ: number,
    impactSpeed: number,
    approachDot: number,
  ): boolean {
    const other = this.vehicleByCollider.get(otherHandle);
    if (!other || other === v) return false;

    const mA = v.spec.massFactor;
    const mB = other.spec.massFactor;
    const relVn = (v.velX - other.velX) * pushX + (v.velZ - other.velZ) * pushZ;
    if (relVn > 0) {
      const restitution = 0.28 + 0.16 * approachDot;
      const j = ((1 + restitution) * relVn) / (1 / mA + 1 / mB);
      const dvA = j / mA;
      const dvB = j / mB;

      v.velX -= pushX * dvA;
      v.velZ -= pushZ * dvA;
      other.velX += pushX * dvB;
      other.velZ += pushZ * dvB;

      // Angular yaw deflection scaled by mass imbalance
      const fxA = -Math.sin(v.yaw);
      const fzA = -Math.cos(v.yaw);
      const crossYaw = fxA * pushZ - fzA * pushX;
      v.yawVel = THREE.MathUtils.clamp(v.yawVel + crossYaw * dvA * 0.25, -2.5, 2.5);
      other.yawVel = THREE.MathUtils.clamp(other.yawVel - crossYaw * dvB * 0.35, -3.2, 3.2);
    }

    other.x += pushX * 0.065;
    other.z += pushZ * 0.065;
    other.heaveVel -= Math.min(0.85, impactSpeed * 0.09);
    v.heaveVel -= Math.min(0.65, impactSpeed * 0.06);

    if (impactSpeed * approachDot > 3.2) {
      this.audio?.playMetalHit(Math.min(1, impactSpeed / 18));
      const dmgToOther = impactSpeed * approachDot * (1.8 * (mA / (mA + mB)));
      const localOtherFwd =
        (-Math.sin(other.yaw) * -pushX + -Math.cos(other.yaw) * -pushZ) >= 0 ? 1 : -1;
      const res = other.applyDamage(dmgToOther, localOtherFwd, 0.3);
      if (res.justWrecked) {
        this.handleWreckedVehicleExplosion(other);
      }
    }

    other.syncTransforms();
    return true;
  }

  public handleWreckedVehicleExplosion(v: Vehicle): void {
    this.onVehicleWreckedCb?.(v);
    this.interaction?.triggerExplosion({
      x: v.x,
      y: v.y + v.spec.halfHeight * 0.7,
      z: v.z,
      radius: 9.5,
      maxDamage: 105,
      maxImpulse: 14,
      attackerIsPlayer: v.occupied,
      sourceVehicleId: v.id,
    });
  }

  public getPhysicsContext(
    v: Vehicle,
    extraCollisionHook?: (
      otherHandle: number,
      pushX: number,
      pushZ: number,
      impactSpeed: number,
      approachDot: number,
    ) => boolean,
  ): VehiclePhysicsContext {
    return {
      interaction: this.interaction,
      effects: this.effects,
      audio: this.audio,
      onVehicleWrecked: (wreckedV) => this.handleWreckedVehicleExplosion(wreckedV),
      onVehicleCollision: (otherHandle, pushX, pushZ, speed, approachDot) => {
        if (this.resolveVehicleToVehicleHit(v, otherHandle, pushX, pushZ, speed, approachDot)) {
          return true;
        }
        return extraCollisionHook ? extraCollisionHook(otherHandle, pushX, pushZ, speed, approachDot) : false;
      },
    };
  }

  public updateActiveVehicle(
    dt: number,
    input: DrivingInput,
    playerColliderHandle: number,
  ): VehicleStepOutcome | null {
    const v = this.activeVehicle;
    if (!v) return null;

    const exclude = new Set<number>([v.collider.handle, playerColliderHandle]);
    return stepVehiclePhysics(v, input, dt, this.physics, exclude, this.getPhysicsContext(v));
  }

  /**
   * Gently settles any non-active parked vehicles that were bumped by the player or explosions.
   */
  public settleIdleVehicles(dt: number, playerColliderHandle: number): void {
    for (const v of this.vehicles) {
      if (v === this.activeVehicle || v.isTraffic || v.isPolice) continue;
      if (Math.hypot(v.velX, v.velZ) > 0.08 || Math.abs(v.yawVel) > 0.04) {
        const exclude = new Set<number>([v.collider.handle, playerColliderHandle]);
        stepVehiclePhysics(
          v,
          { throttle: 0, steer: 0, handbrake: true, boost: false },
          dt,
          this.physics,
          exclude,
          this.getPhysicsContext(v),
        );
      }
    }
  }

  public updateDamageVisuals(dt: number, px: number, pz: number): void {
    if (!this.effects) return;
    for (const v of this.vehicles) {
      if (v !== this.activeVehicle) {
        const dx = v.x - px;
        const dz = v.z - pz;
        if (dx * dx + dz * dz > 98 * 98) continue;
      }
      v.updateDamageEffects(dt, this.effects);
    }
  }

  public affectVehiclesInBlast(
    x: number,
    y: number,
    z: number,
    radius: number,
    maxDamage: number,
    maxImpulse: number,
    sourceVehicleId?: string,
  ): void {
    for (const v of this.vehicles) {
      if (v.id === sourceVehicleId) continue;
      const dx = v.x - x;
      const dy = v.y - y;
      const dz = v.z - z;
      const dist = Math.hypot(dx, dy, dz);
      if (dist > radius * 1.15) continue;

      const falloff = Math.max(0.12, 1 - dist / (radius * 1.15));
      const hLen = Math.hypot(dx, dz) || 1;
      const push = (maxImpulse * falloff) / Math.max(0.75, v.spec.massFactor);
      v.velX += (dx / hLen) * push;
      v.velZ += (dz / hLen) * push;
      v.velY = Math.max(v.velY, 2.2 * falloff);
      v.yawVel = THREE.MathUtils.clamp(v.yawVel + (Math.random() - 0.5) * 3.0 * falloff, -3.5, 3.5);
      v.heaveVel -= Math.min(0.9, 0.7 * falloff);

      const dmgRes = v.applyDamage(maxDamage * falloff, 0, 0.5);
      if (dmgRes.justWrecked) {
        this.handleWreckedVehicleExplosion(v);
      }
      v.syncTransforms();
    }
  }

  public getHeadlightMaterial(): THREE.MeshStandardMaterial {
    return this.meshBuilder.getHeadlightMaterial();
  }

  public setExteriorHidden(hidden: boolean): void {
    this.exteriorHidden = hidden;
    if (hidden) {
      for (const v of this.vehicles) {
        v.mesh.root.visible = false;
      }
    }
  }

  public updateVisibility(px: number, pz: number): void {
    if (this.exteriorHidden) return;
    for (const v of this.vehicles) {
      if (v === this.activeVehicle) {
        v.mesh.root.visible = true;
        continue;
      }
      const dx = v.x - px;
      const dz = v.z - pz;
      v.mesh.root.visible = dx * dx + dz * dz < 128 * 128;
    }
  }

  public dispose(): void {
    for (const v of this.vehicles) {
      v.dispose(this.scene);
    }
    this.vehicles = [];
    this.vehicleByCollider.clear();
    this.meshBuilder.dispose();
  }
}
