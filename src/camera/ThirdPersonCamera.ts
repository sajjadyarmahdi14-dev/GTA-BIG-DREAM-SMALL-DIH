import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import type { PhysicsWorld } from '../physics/PhysicsWorld.ts';

const MIN_PITCH = -0.35; // Look up toward sky
const MAX_PITCH = 1.05;  // Look down from high angle
const DEFAULT_DISTANCE = 4.9;
const MIN_DISTANCE = 1.1;

export class ThirdPersonCamera {
  public readonly camera: THREE.PerspectiveCamera;
  private yaw = 0;
  private pitch = 0.26;
  private currentDistance = DEFAULT_DISTANCE;
  private targetPos = new THREE.Vector3();
  private desiredCamPos = new THREE.Vector3();
  private rayDir = new THREE.Vector3();

  constructor(aspect: number) {
    this.camera = new THREE.PerspectiveCamera(60, aspect, 0.15, 580);
  }

  public getYaw(): number {
    return this.yaw;
  }

  public reset(yaw = 0, pitch = 0.26): void {
    this.yaw = yaw;
    this.pitch = pitch;
    this.currentDistance = DEFAULT_DISTANCE;
  }

  public setAspect(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  public update(
    dt: number,
    lookDelta: { dx: number; dy: number },
    sensitivity: number,
    invertY: boolean,
    targetWorldPos: THREE.Vector3,
    physics: PhysicsWorld,
    excludeCollider: RAPIER.Collider,
  ): void {
    const sensScale = 0.0024 * sensitivity;
    this.yaw -= lookDelta.dx * sensScale;
    const ySign = invertY ? -1 : 1;
    this.pitch = THREE.MathUtils.clamp(
      this.pitch + lookDelta.dy * sensScale * ySign,
      MIN_PITCH,
      MAX_PITCH,
    );

    this.targetPos.copy(targetWorldPos);

    // Camera sits behind player along +forward negated
    const cosPitch = Math.cos(this.pitch);
    const offsetX = Math.sin(this.yaw) * cosPitch * DEFAULT_DISTANCE;
    const offsetY = Math.sin(this.pitch) * DEFAULT_DISTANCE;
    const offsetZ = Math.cos(this.yaw) * cosPitch * DEFAULT_DISTANCE;

    this.desiredCamPos.set(
      this.targetPos.x + offsetX,
      this.targetPos.y + offsetY,
      this.targetPos.z + offsetZ,
    );

    // Collision pullback ray from player shoulder pivot to desired camera position
    this.rayDir.subVectors(this.desiredCamPos, this.targetPos);
    const fullDist = this.rayDir.length();
    let targetDist = fullDist;

    if (fullDist > 0.001) {
      this.rayDir.divideScalar(fullDist);
      const hit = physics.castRay(
        { x: this.targetPos.x, y: this.targetPos.y, z: this.targetPos.z },
        { x: this.rayDir.x, y: this.rayDir.y, z: this.rayDir.z },
        fullDist,
        excludeCollider,
      );
      if (hit) {
        targetDist = Math.max(MIN_DISTANCE, hit.distance - 0.32);
      }
    }

    // Fast pull-in on obstruction, smooth ease-out when clear
    const speed = targetDist < this.currentDistance ? 24 : 8;
    this.currentDistance = THREE.MathUtils.lerp(
      this.currentDistance,
      targetDist,
      Math.min(1, dt * speed),
    );

    this.camera.position.set(
      this.targetPos.x + this.rayDir.x * this.currentDistance,
      Math.max(0.35, this.targetPos.y + this.rayDir.y * this.currentDistance),
      this.targetPos.z + this.rayDir.z * this.currentDistance,
    );
    this.camera.lookAt(this.targetPos);
  }
}
