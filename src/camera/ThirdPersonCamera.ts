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
  aiming?: boolean;
  onFootSpeed?: number;
  sprinting?: boolean;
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
  private currentShoulderOffset = 0;
  private smoothTarget = new THREE.Vector3();
  private hasInitializedTarget = false;
  private desiredCamPos = new THREE.Vector3();
  private rayDir = new THREE.Vector3();
  private shakeIntensity = 0;
  private shakeTimer = 0;
  private fovKick = 0;

  constructor(aspect: number) {
    this.camera = new THREE.PerspectiveCamera(60, aspect, 0.15, 760);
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

  public addShake(intensity: number, durationSec = 0.24): void {
    this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
    this.shakeTimer = Math.max(this.shakeTimer, durationSec);
  }

  public addFovKick(deltaFov: number): void {
    this.fovKick = THREE.MathUtils.clamp(this.fovKick + deltaFov, -6, 12);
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
      const horizTrack = params.mode === 'vehicle' ? 24 : 20;
      const vertTrack = params.mode === 'vehicle' ? 18 : 13;
      const alphaXZ = 1 - Math.exp(-horizTrack * dt);
      const alphaY = 1 - Math.exp(-vertTrack * dt);
      this.smoothTarget.x = THREE.MathUtils.lerp(this.smoothTarget.x, params.targetPos.x, alphaXZ);
      this.smoothTarget.z = THREE.MathUtils.lerp(this.smoothTarget.z, params.targetPos.z, alphaXZ);
      this.smoothTarget.y = THREE.MathUtils.lerp(this.smoothTarget.y, params.targetPos.y, alphaY);
    }

    let desiredDist = ON_FOOT_DISTANCE + this.zoomOffset * 0.45;
    let targetFov = 60;
    let shoulderRightOffset = 0;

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
    } else if (params.aiming) {
      this.pitch = THREE.MathUtils.clamp(this.pitch, -0.28, 0.72);
      desiredDist = 2.55;
      targetFov = 46;
      shoulderRightOffset = 0.54;
    } else {
      const footSpeed = params.onFootSpeed ?? 0;
      const sprintPull = params.sprinting ? 0.45 : Math.min(0.22, footSpeed * 0.03);
      desiredDist = THREE.MathUtils.clamp(desiredDist + sprintPull, 2.4, 8.6);
      targetFov = 60 + (params.sprinting ? 4.8 : Math.min(2.0, footSpeed * 0.32));
    }

    this.currentShoulderOffset = THREE.MathUtils.lerp(
      this.currentShoulderOffset,
      shoulderRightOffset,
      1 - Math.exp(-11 * dt),
    );
    shoulderRightOffset = this.currentShoulderOffset;

    if (Math.abs(targetFov - this.currentFov) > 0.05) {
      this.currentFov = THREE.MathUtils.lerp(this.currentFov, targetFov, 1 - Math.exp(-9 * dt));
      this.camera.fov = this.currentFov;
      this.camera.updateProjectionMatrix();
    }

    const cosPitch = Math.cos(this.pitch);
    const dirRightX = Math.cos(this.yaw);
    const dirRightZ = -Math.sin(this.yaw);
    let safeShoulder = shoulderRightOffset;
    if (Math.abs(safeShoulder) > 0.05) {
      const shHit = physics.castRay(
        { x: this.smoothTarget.x, y: this.smoothTarget.y, z: this.smoothTarget.z },
        { x: dirRightX * Math.sign(safeShoulder), y: 0, z: dirRightZ * Math.sign(safeShoulder) },
        Math.abs(safeShoulder) + 0.3,
        undefined,
        excludeHandles,
      );
      if (shHit) {
        safeShoulder = Math.sign(safeShoulder) * Math.max(0.08, shHit.distance - 0.3);
      }
    }
    const rightX = dirRightX * safeShoulder;
    const rightZ = dirRightZ * safeShoulder;
    const lookFocusX = this.smoothTarget.x + rightX;
    const lookFocusY = this.smoothTarget.y + (params.aiming ? 0.06 : 0);
    const lookFocusZ = this.smoothTarget.z + rightZ;
    const offsetX = Math.sin(this.yaw) * cosPitch * desiredDist;
    const offsetY = Math.sin(this.pitch) * desiredDist;
    const offsetZ = Math.cos(this.yaw) * cosPitch * desiredDist;

    this.desiredCamPos.set(
      lookFocusX + offsetX,
      lookFocusY + offsetY,
      lookFocusZ + offsetZ,
    );

    // Collision pullback multi-ray sweep (distinguish thin street props from walls to prevent sudden snap jitter)
    this.rayDir.set(
      this.desiredCamPos.x - lookFocusX,
      this.desiredCamPos.y - lookFocusY,
      this.desiredCamPos.z - lookFocusZ,
    );
    const fullDist = this.rayDir.length();
    let clampedDist = fullDist;
    let solidHitCount = 0;

    if (fullDist > 0.001) {
      this.rayDir.divideScalar(fullDist);
      const sideX = Math.cos(this.yaw) * 0.24;
      const sideZ = -Math.sin(this.yaw) * 0.24;
      for (const lat of [0, -1, 1]) {
        const hit = physics.castRay(
          {
            x: lookFocusX + sideX * lat,
            y: lookFocusY + (lat === 0 ? 0 : 0.08),
            z: lookFocusZ + sideZ * lat,
          },
          { x: this.rayDir.x, y: this.rayDir.y, z: this.rayDir.z },
          fullDist,
          undefined,
          excludeHandles,
        );
        if (hit && hit.distance > 0.55) {
          solidHitCount++;
          clampedDist = Math.min(clampedDist, Math.max(MIN_COLLISION_DISTANCE, hit.distance - 0.38));
        }
      }
    }

    // Only snap fast when multiple rays confirm a broad wall/building; soften single thin-pole hits
    const pullRate = clampedDist < this.currentDistance ? (solidHitCount >= 2 ? 32 : 13) : 10;
    if (returningFromCut && this.camera.position.distanceTo(this.smoothTarget) > 24) {
      this.currentDistance = clampedDist;
    } else {
      this.currentDistance = THREE.MathUtils.lerp(
        this.currentDistance,
        clampedDist,
        1 - Math.exp(-pullRate * dt),
      );
    }

    // Decay dynamic FOV kick smoothly for blink dash / force push / impacts
    if (Math.abs(this.fovKick) > 0.01) {
      this.fovKick = THREE.MathUtils.lerp(this.fovKick, 0, 1 - Math.exp(-8 * dt));
      this.camera.fov = THREE.MathUtils.clamp(this.currentFov + this.fovKick, 48, 86);
      this.camera.updateProjectionMatrix();
    }

    // Subtle speed shake + impulse event shake (explosions / spells / impacts)
    let shakeX = 0;
    let shakeY = 0;
    if (this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - dt);
      const falloff = this.shakeTimer > 0 ? this.shakeIntensity * Math.min(1, this.shakeTimer * 4.5) : 0;
      const st = performance.now() * 0.065;
      shakeX += Math.sin(st * 2.1) * falloff;
      shakeY += Math.cos(st * 2.9) * falloff * 0.8;
      if (this.shakeTimer === 0) this.shakeIntensity = 0;
    }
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
      lookFocusX + this.rayDir.x * this.currentDistance + shakeX,
      Math.max(floorClamp, lookFocusY + this.rayDir.y * this.currentDistance + shakeY),
      lookFocusZ + this.rayDir.z * this.currentDistance,
    );
    this.camera.lookAt(lookFocusX, lookFocusY, lookFocusZ);
  }
}
