import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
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
  public readonly isTraffic: boolean;
  public readonly mesh: BuiltVehicleMesh;
  public readonly body: RAPIER.RigidBody;
  public readonly collider: RAPIER.Collider;

  public x: number;
  public y: number;
  public z: number;
  public yaw: number;

  public velX = 0;
  public velY = 0;
  public velZ = 0;
  public forwardSpeed = 0;
  public lateralSpeed = 0;
  public steerAngle = 0;
  public wheelSpin = 0;
  public pitchOffset = 0;
  public rollOffset = 0;

  public boostFuel = 100;
  public boosting = false;
  public isBraking = false;
  public isReversing = false;
  public isDrifting = false;
  public occupied = false;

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

    this.x = spawn.x;
    this.y = spawn.y;
    this.z = spawn.z;
    this.yaw = spawn.yaw;

    this.mesh = builder.build(this.spec, spawn.color);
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

    this.mesh.bodyGroup.rotation.x = this.pitchOffset;
    this.mesh.bodyGroup.rotation.z = this.rollOffset;

    this.mesh.frontSteerPivots[0].rotation.y = this.steerAngle;
    this.mesh.frontSteerPivots[1].rotation.y = this.steerAngle;

    for (const wheel of this.mesh.wheelSpinGroups) {
      wheel.rotation.x = this.wheelSpin;
    }

    // Brighten brake/reverse lights dynamically
    const lightIntensity = this.isBraking || this.isReversing ? 1.85 : this.occupied ? 0.55 : 0.2;
    this.mesh.brakeLightMaterial.emissiveIntensity = lightIntensity;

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
    };
  }

  public dispose(scene: THREE.Scene): void {
    scene.remove(this.mesh.root);
    this.mesh.dispose();
  }
}
