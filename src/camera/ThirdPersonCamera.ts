import * as THREE from 'three';
import type { PhysicsWorld } from '../physics/PhysicsWorld.ts';

const MIN_PITCH = -0.32;
const MAX_PITCH = 1.05;
const ON_FOOT_DISTANCE = 4.9;
const MIN_COLLISION_DISTANCE = 1.15;

function lerpAngle(current: number, target: number, factor: number): number {
  let diff = ((target - current + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * Math.min(1, factor);
}

export interface CameraTargetParams {
  targetPos: THREE.Vector3;
  mode: 'foot' | 'vehicle';
  vehicleYaw?: number;
  vehicleSpeed?: number;
  vehicleTopSpeed?: number;
  baseDistance?: number;
  boosting?: boolean;
  interiorMode?: boolean;
  minFloorY?: number;
  cinematicFrame?: {
    posX: number;
    posY: number;
    posZ: number;
    lookX: number;
    lookY: number;
    lookZ: number;
    fov?: number;
  } | null;
}

export class ThirdPersonCamera {
  public readonly camera: THREE.PerspectiveCamera;
  private yaw = 0;
  private pitch = 0.26;
  private zoomOffset = 0;
  private manualLookCooldown = 0;
  private currentDistance = ON_FOOT_DISTANCE;
  private currentFov = 60;
  private smoothTarget = new THREE.Vector3();
  private hasInitializedTarget = false;
  private desiredCamPos = new THREE.Vector3();
  private rayDir = new THREE.Vector3();

  constructor(aspect: number) {
    this.camera = new THREE.PerspectiveCamera(60, aspect, 0.15, 540);
  }

  public getYaw(): number {
    return this.yaw;
  }

  public reset(yaw = 0, pitch = 0.26): void {
    this.yaw = yaw;
    this.pitch = pitch;
    this.zoomOffset = 0;
    this.manualLookCooldown = 0;
    this.currentDistance = ON_FOOT_DISTANCE;
    this.currentFov = 60;
    this.hasInitializedTarget = false;
  }

  public adjustZoom(delta: number): void {
    this.zoomOffset = THREE.MathUtils.clamp(this.zoomOffset + delta, -2.0, 4.5);
  }

  public setAspect(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  public update(
    dt: number,
    lookDelta: { dx: number; dy: number },
    zoomDelta: number,
    sensitivity: number,
    invertY: boolean,
    params: CameraTargetParams,
    physics: PhysicsWorld,
    excludeHandles: Set<number>,
  ): void {
    if (Math.abs(zoomDelta) > 0.001) {
      this.adjustZoom(zoomDelta);
    }

    const hasLookInput = Math.abs(lookDelta.dx) > 0.01 || Math.abs(lookDelta.dy) > 0.01;
    if (params.cinematicFrame) {
      const cf = params.cinematicFrame;
      const desiredFov = cf.fov ?? 52;
      if (Math.abs(desiredFov - this.currentFov) > 0.05) {
        this.currentFov = THREE.MathUtils.lerp(this.currentFov, desiredFov, Math.min(1, dt * 6));
        this.camera.fov = this.currentFov;
        this.camera.updateProjectionMatrix();
      }
      this.smoothTarget.set(cf.lookX, cf.lookY, cf.lookZ);
      this.desiredCamPos.set(cf.posX, cf.posY, cf.posZ);
      this.rayDir.subVectors(this.desiredCamPos, this.smoothTarget);
      const dist = this.rayDir.length();
      let safeDist = dist;
      if (dist > 0.01) {
        this.rayDir.divideScalar(dist);
        const hit = physics.castRay(
          { x: this.smoothTarget.x, y: this.smoothTarget.y, z: this.smoothTarget.z },
          { x: this.rayDir.x, y: this.rayDir.y, z: this.rayDir.z },
          dist,
          undefined,
          excludeHandles,
        );
        if (hit) {
          safeDist = Math.max(1.25, hit.distance - 0.35);
        }
      }
      const floorClamp = params.minFloorY ?? 0.45;
      const safeX = this.smoothTarget.x + this.rayDir.x * safeDist;
      const safeY = Math.max(floorClamp, this.smoothTarget.y + this.rayDir.y * safeDist);
      const safeZ = this.smoothTarget.z + this.rayDir.z * safeDist;
      this.desiredCamPos.set(safeX, safeY, safeZ);
      if (this.camera.position.distanceTo(this.desiredCamPos) > 24) {
        this.camera.position.copy(this.desiredCamPos);
      } else {
        const blend = Math.min(1, dt * 8.5);
        this.camera.position.lerp(this.desiredCamPos, blend);
      }
      this.camera.lookAt(this.smoothTarget);
      this.hasInitializedTarget = false;
      return;
    }

    if (hasLookInput) {
      const sensScale = 0.0024 * sensitivity;
      this.yaw -= lookDelta.dx * sensScale;
      const ySign = invertY ? -1 : 1;
      this.pitch = THREE.MathUtils.clamp(
        this.pitch + lookDelta.dy * sensScale * ySign,
        MIN_PITCH,
        MAX_PITCH,
      );
      this.manualLookCooldown = 1.6;
    } else {
      this.manualLookCooldown = Math.max(0, this.manualLookCooldown - dt);
    }

    // Direct zero-delay camera target tracking (eliminates sluggish camera lag on movement)
    const returningFromCut = !this.hasInitializedTarget;
    if (!this.hasInitializedTarget) {
      this.smoothTarget.copy(params.targetPos);
      this.hasInitializedTarget = true;
    } else {
      const trackSpeed = params.mode === 'vehicle' ? 28 : 48;
      this.smoothTarget.lerp(params.targetPos, Math.min(1, dt * trackSpeed));
    }

    let desiredDist = ON_FOOT_DISTANCE + this.zoomOffset * 0.45;
    let targetFov = 60;

    if (params.mode === 'vehicle') {
      const vSpeed = Math.abs(params.vehicleSpeed ?? 0);
      const topSpeed = Math.max(10, params.vehicleTopSpeed ?? 30);
      const speedNorm = THREE.MathUtils.clamp(vSpeed / topSpeed, 0, 1.25);

      // Gently re-center behind car when moving and player isn't orbiting camera
      if (
        params.vehicleYaw !== undefined &&
        vSpeed > 2.2 &&
        this.manualLookCooldown <= 0
      ) {
        const alignRate = 2.6 * Math.min(1, vSpeed / 12);
        this.yaw = lerpAngle(this.yaw, params.vehicleYaw, dt * alignRate);
        this.pitch = THREE.MathUtils.lerp(this.pitch, 0.24, dt * 2.2);
      }

      const base = params.baseDistance ?? 6.5;
      desiredDist = THREE.MathUtils.clamp(
        base + speedNorm * 1.45 + this.zoomOffset,
        3.5,
        12.5,
      );
      targetFov = 61 + speedNorm * 7.5 + (params.boosting ? 4.0 : 0);
    } else if (params.interiorMode) {
      this.pitch = THREE.MathUtils.clamp(this.pitch, -0.18, 0.58);
      desiredDist = THREE.MathUtils.clamp(2.9 + this.zoomOffset * 0.3, 1.85, 4.1);
    } else {
      desiredDist = THREE.MathUtils.clamp(desiredDist, 2.4, 8.2);
    }

    if (Math.abs(targetFov - this.currentFov) > 0.05) {
      this.currentFov = THREE.MathUtils.lerp(this.currentFov, targetFov, Math.min(1, dt * 6));
      this.camera.fov = this.currentFov;
      this.camera.updateProjectionMatrix();
    }

    const cosPitch = Math.cos(this.pitch);
    const offsetX = Math.sin(this.yaw) * cosPitch * desiredDist;
    const offsetY = Math.sin(this.pitch) * desiredDist;
    const offsetZ = Math.cos(this.yaw) * cosPitch * desiredDist;

    this.desiredCamPos.set(
      this.smoothTarget.x + offsetX,
      this.smoothTarget.y + offsetY,
      this.smoothTarget.z + offsetZ,
    );

    // Collision pullback ray from target pivot to desired camera position
    this.rayDir.subVectors(this.desiredCamPos, this.smoothTarget);
    const fullDist = this.rayDir.length();
    let clampedDist = fullDist;

    if (fullDist > 0.001) {
      this.rayDir.divideScalar(fullDist);
      const hit = physics.castRay(
        { x: this.smoothTarget.x, y: this.smoothTarget.y, z: this.smoothTarget.z },
        { x: this.rayDir.x, y: this.rayDir.y, z: this.rayDir.z },
        fullDist,
        undefined,
        excludeHandles,
      );
      if (hit) {
        clampedDist = Math.max(MIN_COLLISION_DISTANCE, hit.distance - 0.35);
      }
    }

    const pullRate = clampedDist < this.currentDistance ? 38 : 16;
    if (returningFromCut && this.camera.position.distanceTo(this.smoothTarget) > 24) {
      this.currentDistance = clampedDist;
    } else {
      this.currentDistance = THREE.MathUtils.lerp(
        this.currentDistance,
        clampedDist,
        Math.min(1, dt * pullRate),
      );
    }

    // Subtle speed shake in vehicle mode at high speed
    let shakeX = 0;
    let shakeY = 0;
    if (params.mode === 'vehicle') {
      const vSpeed = Math.abs(params.vehicleSpeed ?? 0);
      if (vSpeed > 18) {
        const amp = Math.min(0.032, (vSpeed - 18) * 0.0014);
        const t = performance.now() * 0.045;
        shakeX = Math.sin(t * 1.7) * amp;
        shakeY = Math.cos(t * 2.3) * amp * 0.7;
      }
    }

    const floorClamp = params.minFloorY ?? 0.45;
    this.camera.position.set(
      this.smoothTarget.x + this.rayDir.x * this.currentDistance + shakeX,
      Math.max(floorClamp, this.smoothTarget.y + this.rayDir.y * this.currentDistance + shakeY),
      this.smoothTarget.z + this.rayDir.z * this.currentDistance,
    );
    this.camera.lookAt(this.smoothTarget);
  }
}
