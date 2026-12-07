import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import type { EffectsManager } from '../effects/EffectsManager.ts';
import type { PhysicsWorld } from '../physics/PhysicsWorld.ts';
import type { BuiltVehicleMesh, VehicleMeshBuilder } from './VehicleMeshBuilder.ts';
import {
  VEHICLE_SPECS,
  type DrivingTelemetry,
  type VehicleHandlingSpec,
  type VehicleKind,
  type VehicleSpawnSpec,
} from './VehicleTypes.ts';

export class Vehicle {
  public readonly id: string;
  public readonly kind: VehicleKind;
  public readonly spec: VehicleHandlingSpec;
  public isTraffic: boolean;
  public readonly isPolice: boolean;
  public readonly mesh: BuiltVehicleMesh;
  public readonly body: RAPIER.RigidBody;
  public readonly collider: RAPIER.Collider;

  public x: number;
  public y: number;
  public z: number;
  public yaw: number;

  public velX = 0;
  public velZ = 0;
  public velY = 0;
  public yawVel = 0;
  public forwardSpeed = 0;
  public lateralSpeed = 0;
  public steerAngle = 0;
  public wheelSpin = 0;
  public pitchOffset = 0;
  public rollOffset = 0;
  public terrainPitch = 0;
  public terrainRoll = 0;
  public heaveOffset = 0;
  public heaveVel = 0;

  public maxHealth: number;
  public health: number;
  public frontDamage = 0;
  public rearDamage = 0;
  public sideDentAngle = 0;
  public wrecked = false;
  public wreckFireTimer = 0;
  private smokeAccum = 0;

  public boostFuel = 100;
  public boosting = false;
  public isBraking = false;
  public isReversing = false;
  public isDrifting = false;
  public occupied = false;
  public sirenActive = false;
  public passengerId: string | null = null;
  public maxPassengers: number;

  private quatTmp = new THREE.Quaternion();
  private eulerTmp = new THREE.Euler(0, 0, 0, 'YXZ');

  constructor(
    spawn: VehicleSpawnSpec,
    builder: VehicleMeshBuilder,
    scene: THREE.Scene,
    physics: PhysicsWorld,
  ) {
    this.id = spawn.id;
    this.kind = spawn.kind;
    this.spec = VEHICLE_SPECS[spawn.kind];
    this.isTraffic = Boolean(spawn.isTraffic);
    this.isPolice = Boolean(spawn.isPolice);
    this.sirenActive = this.isPolice;
    this.maxPassengers = spawn.maxPassengers ?? 1;
    this.maxHealth = Math.round(115 * this.spec.collisionResilience);
    this.health = this.maxHealth;

    this.x = spawn.x;
    this.y = spawn.y;
    this.z = spawn.z;
    this.yaw = spawn.yaw;

    this.mesh = builder.build(this.spec, spawn.color, this.isPolice);
    scene.add(this.mesh.root);

    const created = physics.createVehicleBody(
      this.x,
      this.y + this.spec.halfHeight,
      this.z,
      this.yaw,
      this.spec.halfWidth,
      this.spec.halfHeight,
      this.spec.halfLength,
    );
    this.body = created.body;
    this.collider = created.collider;

    this.syncTransforms();
  }

  public syncTransforms(): void {
    this.mesh.root.position.set(this.x, this.y, this.z);
    this.mesh.root.rotation.y = this.yaw;

    this.mesh.bodyGroup.position.y = this.heaveOffset - (this.wrecked ? 0.055 : 0);
    this.mesh.bodyGroup.rotation.x = this.pitchOffset + this.terrainPitch;
    this.mesh.bodyGroup.rotation.z = this.rollOffset + this.terrainRoll + this.sideDentAngle;

    // Progressive physical hood/bumper crumple deformation
    if (this.frontDamage > 0.01) {
      const f = this.frontDamage;
      this.mesh.frontCrumpleGroup.position.z = f * 0.14;
      this.mesh.frontCrumpleGroup.position.y = -f * 0.04;
      this.mesh.frontCrumpleGroup.rotation.x = -f * 0.16;
      this.mesh.frontCrumpleGroup.scale.set(1 + f * 0.03, 1 - f * 0.08, 1 - f * 0.12);
    }
    if (this.rearDamage > 0.01) {
      const r = this.rearDamage;
      this.mesh.rearCrumpleGroup.position.z = -r * 0.14;
      this.mesh.rearCrumpleGroup.position.y = -r * 0.035;
      this.mesh.rearCrumpleGroup.rotation.x = r * 0.14;
      this.mesh.rearCrumpleGroup.scale.set(1 + r * 0.03, 1 - r * 0.08, 1 - r * 0.12);
    }

    this.mesh.frontSteerPivots[0].rotation.y = this.steerAngle;
    this.mesh.frontSteerPivots[1].rotation.y = this.steerAngle;

    for (const wheel of this.mesh.wheelSpinGroups) {
      wheel.rotation.x = this.wheelSpin;
    }

    // Brighten brake/reverse lights dynamically
    const lightIntensity = this.isBraking || this.isReversing ? 1.85 : this.occupied ? 0.55 : 0.2;
    this.mesh.brakeLightMaterial.emissiveIntensity = this.wrecked ? 0 : lightIntensity;

    // Flash police lightbar red/blue when siren active
    if (this.mesh.policeRedMat && this.mesh.policeBlueMat) {
      if (this.sirenActive && !this.wrecked) {
        const flashRed = Math.floor(performance.now() * 0.009) % 2 === 0;
        this.mesh.policeRedMat.emissiveIntensity = flashRed ? 2.4 : 0.2;
        this.mesh.policeBlueMat.emissiveIntensity = flashRed ? 0.2 : 2.4;
      } else {
        this.mesh.policeRedMat.emissiveIntensity = 0.25;
        this.mesh.policeBlueMat.emissiveIntensity = 0.25;
      }
    }

    // Sync kinematic Rapier body at chassis center
    this.eulerTmp.set(0, this.yaw, 0, 'YXZ');
    this.quatTmp.setFromEuler(this.eulerTmp);
    this.body.setNextKinematicTranslation({
      x: this.x,
      y: this.y + this.spec.halfHeight,
      z: this.z,
    });
    this.body.setNextKinematicRotation({
      x: this.quatTmp.x,
      y: this.quatTmp.y,
      z: this.quatTmp.z,
      w: this.quatTmp.w,
    });
  }

  public applyDamage(
    rawAmount: number,
    impactLocalFwd = 0.5,
    impactLocalSide = 0,
  ): { justWrecked: boolean; damageDealt: number } {
    if (this.wrecked || rawAmount <= 0) return { justWrecked: false, damageDealt: 0 };
    const effective = rawAmount / Math.max(0.75, this.spec.collisionResilience * 0.9);
    const dmg = Math.max(1, Math.round(effective));
    this.health = Math.max(0, this.health - dmg);

    const ratio = dmg / this.maxHealth;
    if (impactLocalFwd >= 0) {
      this.frontDamage = Math.min(1, this.frontDamage + ratio * 1.45);
    } else {
      this.rearDamage = Math.min(1, this.rearDamage + ratio * 1.45);
    }
    if (Math.abs(impactLocalSide) > 0.35) {
      this.sideDentAngle = THREE.MathUtils.clamp(
        this.sideDentAngle + Math.sign(impactLocalSide) * ratio * 0.08,
        -0.065,
        0.065,
      );
    }

    if (this.health <= 0) {
      this.wrecked = true;
      this.wreckFireTimer = 9.0;
      this.sirenActive = false;
      this.boosting = false;
      this.mesh.applyWreckAppearance(true);
      this.syncTransforms();
      return { justWrecked: true, damageDealt: dmg };
    }
    return { justWrecked: false, damageDealt: dmg };
  }

  public updateDamageEffects(dt: number, effects: EffectsManager): void {
    if (this.wrecked) {
      if (this.wreckFireTimer > 0) {
        this.wreckFireTimer = Math.max(0, this.wreckFireTimer - dt);
        this.smokeAccum += dt;
        if (this.smokeAccum >= 0.14) {
          this.smokeAccum = 0;
          const fx = -Math.sin(this.yaw);
          const fz = -Math.cos(this.yaw);
          const hx = this.x + fx * (this.spec.halfLength * 0.55);
          const hz = this.z + fz * (this.spec.halfLength * 0.55);
          effects.spawnPuff(hx, this.y + this.spec.halfHeight + 0.18, hz, 0x1d1e22, 0.72, 1.3, 2.2);
          if (this.wreckFireTimer > 2.5 && Math.random() < 0.65) {
            effects.spawnPuff(hx, this.y + this.spec.halfHeight + 0.08, hz, 0xff6e24, 0.42, 0.42, 2.5);
          }
        }
      }
      return;
    }

    const hpPct = this.health / this.maxHealth;
    if (hpPct >= 0.68) return;
    const interval = hpPct < 0.32 ? 0.12 : 0.28;
    this.smokeAccum += dt;
    if (this.smokeAccum >= interval) {
      this.smokeAccum = 0;
      const fx = -Math.sin(this.yaw);
      const fz = -Math.cos(this.yaw);
      const hx = this.x + fx * (this.spec.halfLength * 0.58);
      const hz = this.z + fz * (this.spec.halfLength * 0.58);
      const col = hpPct < 0.32 ? 0x2c3038 : 0xb8bec8;
      effects.spawnPuff(hx, this.y + this.spec.halfHeight + 0.12, hz, col, hpPct < 0.32 ? 0.52 : 0.34, 0.95, 1.7);
      if (hpPct < 0.16 && Math.random() < 0.35) {
        effects.spawnPuff(hx, this.y + this.spec.halfHeight + 0.08, hz, 0xff852b, 0.28, 0.32, 2.0);
      }
    }
  }

  public get speed(): number {
    return Math.hypot(this.velX, this.velZ);
  }

  public teleportPose(x: number, y: number, z: number, yaw: number): void {
    this.x = x;
    this.y = y;
    this.z = z;
    this.yaw = yaw;
    this.velX = 0;
    this.velY = 0;
    this.velZ = 0;
    this.forwardSpeed = 0;
    this.lateralSpeed = 0;
    this.steerAngle = 0;
    this.pitchOffset = 0;
    this.rollOffset = 0;
    this.eulerTmp.set(0, this.yaw, 0, 'YXZ');
    this.quatTmp.setFromEuler(this.eulerTmp);
    this.body.setTranslation({ x: this.x, y: this.y + this.spec.halfHeight, z: this.z }, true);
    this.body.setRotation(
      { x: this.quatTmp.x, y: this.quatTmp.y, z: this.quatTmp.z, w: this.quatTmp.w },
      true,
    );
    this.syncTransforms();
  }

  public isFullForPassenger(): boolean {
    return this.maxPassengers <= 0 || this.passengerId !== null;
  }

  public boardPassenger(npcId: string): boolean {
    if (this.isFullForPassenger() && this.passengerId !== npcId) return false;
    this.passengerId = npcId;
    return true;
  }

  public vacatePassenger(): void {
    this.passengerId = null;
  }

  public getPassengerDoorTarget(): { x: number; y: number; z: number } {
    const rightX = Math.cos(this.yaw);
    const rightZ = -Math.sin(this.yaw);
    const forwardX = -Math.sin(this.yaw);
    const forwardZ = -Math.cos(this.yaw);
    const sideOffset = this.spec.halfWidth + 0.78;
    return {
      x: this.x + rightX * sideOffset + forwardX * 0.1,
      y: this.y + 0.1,
      z: this.z + rightZ * sideOffset + forwardZ * 0.1,
    };
  }

  public getPassengerSeatWorldPose(): { x: number; y: number; z: number } {
    const rightX = Math.cos(this.yaw);
    const rightZ = -Math.sin(this.yaw);
    const forwardX = -Math.sin(this.yaw);
    const forwardZ = -Math.cos(this.yaw);
    const clearance = this.spec.wheelRadius * 0.62;
    const localX = 0.36;
    const localForward =
      this.kind === 'pickup' ? 0.42 : this.kind === 'suv' ? 0.18 : this.kind === 'sports' ? -0.04 : -0.02;
    const seatBaseOffset =
      this.kind === 'sports' ? -0.24 : this.kind === 'suv' ? 0.04 : this.kind === 'pickup' ? -0.06 : -0.2;
    return {
      x: this.x + rightX * localX + forwardX * localForward,
      y: this.y + clearance + seatBaseOffset,
      z: this.z + rightZ * localX + forwardZ * localForward,
    };
  }

  public getPassengerExitCandidates(): Array<{ x: number; y: number; z: number }> {
    const base = this.getExitCandidates();
    // Prioritize right passenger side first when a passenger disembarks
    return [base[1], base[0], base[2], base[3], base[4]];
  }

  public getCameraTarget(out: THREE.Vector3): THREE.Vector3 {
    return out.set(this.x, this.y + this.spec.cameraHeight, this.z);
  }

  public getExitCandidates(): Array<{ x: number; y: number; z: number }> {
    const rightX = Math.cos(this.yaw);
    const rightZ = -Math.sin(this.yaw);
    const forwardX = -Math.sin(this.yaw);
    const forwardZ = -Math.cos(this.yaw);
    const sideOffset = this.spec.halfWidth + 0.95;
    const endOffset = this.spec.halfLength + 1.05;
    const baseY = this.y + 0.15;

    return [
      // Left driver side first (standard)
      { x: this.x - rightX * sideOffset, y: baseY, z: this.z - rightZ * sideOffset },
      // Right passenger side fallback
      { x: this.x + rightX * sideOffset, y: baseY, z: this.z + rightZ * sideOffset },
      // Rear & front fallbacks if boxed in on both sides
      { x: this.x - forwardX * endOffset, y: baseY, z: this.z - forwardZ * endOffset },
      { x: this.x + forwardX * endOffset, y: baseY, z: this.z + forwardZ * endOffset },
      // Roof fallback if completely wedged
      { x: this.x, y: this.y + this.spec.halfHeight * 2 + 0.25, z: this.z },
    ];
  }

  public getTelemetry(): DrivingTelemetry {
    const speedMs = Math.hypot(this.velX, this.velZ);
    const speedKmh = Math.round(speedMs * 3.6);
    let gearLabel = 'N';
    if (this.isReversing) {
      gearLabel = 'R';
    } else if (speedKmh >= 1) {
      if (speedKmh < 24) gearLabel = '1';
      else if (speedKmh < 48) gearLabel = '2';
      else if (speedKmh < 76) gearLabel = '3';
      else if (speedKmh < 104) gearLabel = '4';
      else gearLabel = '5';
    }

    return {
      vehicleId: this.id,
      vehicleName: this.spec.displayName,
      kind: this.kind,
      speedKmh,
      speedMs,
      forwardSpeed: this.forwardSpeed,
      isBraking: this.isBraking,
      isReversing: this.isReversing,
      isDrifting: this.isDrifting,
      boosting: this.boosting,
      boostFuel: this.boostFuel,
      gearLabel,
      healthPct: Math.round((this.health / Math.max(1, this.maxHealth)) * 100),
      wrecked: this.wrecked,
    };
  }

  public dispose(scene: THREE.Scene): void {
    scene.remove(this.mesh.root);
    this.mesh.dispose();
  }
}
