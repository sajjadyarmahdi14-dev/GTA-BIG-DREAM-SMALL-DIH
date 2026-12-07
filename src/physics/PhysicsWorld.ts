import RAPIER from '@dimforge/rapier3d-compat';
import type { BoxColliderSpec, CylinderColliderSpec, SurfaceType } from '../core/Types.ts';

export interface RayHitResult {
  distance: number;
  colliderHandle: number;
  surface: SurfaceType;
}

export interface ShapeHitResult {
  timeOfImpact: number;
  normalX: number;
  normalY: number;
  normalZ: number;
  colliderHandle: number;
}

export const PHYSICS_FIXED_DT = 1 / 60;

export class PhysicsWorld {
  public readonly world: RAPIER.World;
  private surfaceByCollider = new Map<number, SurfaceType>();
  private npcColliderHandles = new Set<number>();
  private cachedCapsules = new Map<string, RAPIER.Capsule>();
  private cachedCuboids = new Map<string, RAPIER.Cuboid>();

  private getCachedCuboid(halfW: number, halfH: number, halfL: number): RAPIER.Cuboid {
    const key = `${halfW.toFixed(3)}:${halfH.toFixed(3)}:${halfL.toFixed(3)}`;
    let box = this.cachedCuboids.get(key);
    if (!box) {
      box = new RAPIER.Cuboid(halfW, halfH, halfL);
      this.cachedCuboids.set(key, box);
    }
    return box;
  }

  private getCachedCapsule(halfHeight: number, radius: number): RAPIER.Capsule {
    const key = `${halfHeight.toFixed(3)}:${radius.toFixed(3)}`;
    let cap = this.cachedCapsules.get(key);
    if (!cap) {
      cap = new RAPIER.Capsule(halfHeight, radius);
      this.cachedCapsules.set(key, cap);
    }
    return cap;
  }

  private constructor(world: RAPIER.World) {
    this.world = world;
  }

  public static async create(): Promise<PhysicsWorld> {
    await RAPIER.init();
    const world = new RAPIER.World({ x: 0, y: -22, z: 0 });
    return new PhysicsWorld(world);
  }

  public addStaticBox(spec: BoxColliderSpec): RAPIER.Collider {
    const bodyDesc = RAPIER.RigidBodyDesc.fixed().setTranslation(
      spec.centerX,
      spec.centerY,
      spec.centerZ,
    );
    const body = this.world.createRigidBody(bodyDesc);
    const colDesc = RAPIER.ColliderDesc.cuboid(spec.halfX, spec.halfY, spec.halfZ)
      .setFriction(0.8)
      .setRestitution(0.0);
    const collider = this.world.createCollider(colDesc, body);
    this.surfaceByCollider.set(collider.handle, spec.surface);
    return collider;
  }

  public addStaticCylinder(spec: CylinderColliderSpec): RAPIER.Collider {
    const bodyDesc = RAPIER.RigidBodyDesc.fixed().setTranslation(
      spec.centerX,
      spec.centerY,
      spec.centerZ,
    );
    const body = this.world.createRigidBody(bodyDesc);
    const colDesc = RAPIER.ColliderDesc.cylinder(spec.halfHeight, spec.radius)
      .setFriction(0.75)
      .setRestitution(0.0);
    const collider = this.world.createCollider(colDesc, body);
    this.surfaceByCollider.set(collider.handle, spec.surface);
    return collider;
  }

  public createPlayerBody(
    x: number,
    y: number,
    z: number,
    capsuleHalfHeight: number,
    capsuleRadius: number,
  ): { body: RAPIER.RigidBody; collider: RAPIER.Collider } {
    const bodyDesc = RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(x, y, z);
    const body = this.world.createRigidBody(bodyDesc);
    const colDesc = RAPIER.ColliderDesc.capsule(capsuleHalfHeight, capsuleRadius);
    const collider = this.world.createCollider(colDesc, body);
    return { body, collider };
  }

  public createNpcBody(
    x: number,
    y: number,
    z: number,
    capsuleHalfHeight: number,
    capsuleRadius: number,
  ): { body: RAPIER.RigidBody; collider: RAPIER.Collider } {
    const created = this.createPlayerBody(x, y, z, capsuleHalfHeight, capsuleRadius);
    this.npcColliderHandles.add(created.collider.handle);
    return created;
  }

  public removeRigidBody(body: RAPIER.RigidBody, colliderHandle?: number): void {
    if (colliderHandle !== undefined) {
      this.npcColliderHandles.delete(colliderHandle);
      this.surfaceByCollider.delete(colliderHandle);
    }
    this.world.removeRigidBody(body);
  }

  public removeStaticCollider(collider: RAPIER.Collider): void {
    this.npcColliderHandles.delete(collider.handle);
    this.surfaceByCollider.delete(collider.handle);
    const parent = collider.parent();
    if (parent) {
      this.world.removeRigidBody(parent);
    } else {
      this.world.removeCollider(collider, true);
    }
  }

  public isNpcCollider(handle: number): boolean {
    return this.npcColliderHandles.has(handle);
  }

  public createVehicleBody(
    x: number,
    y: number,
    z: number,
    yaw: number,
    halfW: number,
    halfH: number,
    halfL: number,
  ): { body: RAPIER.RigidBody; collider: RAPIER.Collider } {
    const halfYaw = yaw * 0.5;
    const bodyDesc = RAPIER.RigidBodyDesc.kinematicPositionBased()
      .setTranslation(x, y, z)
      .setRotation({ x: 0, y: Math.sin(halfYaw), z: 0, w: Math.cos(halfYaw) });
    const body = this.world.createRigidBody(bodyDesc);
    const colDesc = RAPIER.ColliderDesc.cuboid(halfW, halfH, halfL)
      .setFriction(0.6)
      .setRestitution(0.1);
    const collider = this.world.createCollider(colDesc, body);
    this.surfaceByCollider.set(collider.handle, 'PROP');
    return { body, collider };
  }

  public createCharacterController(): RAPIER.KinematicCharacterController {
    const controller = this.world.createCharacterController(0.025);
    controller.setUp({ x: 0, y: 1, z: 0 });
    controller.setMaxSlopeClimbAngle((48 * Math.PI) / 180);
    controller.setMinSlopeSlideAngle((52 * Math.PI) / 180);
    controller.enableAutostep(0.32, 0.16, false);
    controller.enableSnapToGround(0.24);
    controller.setSlideEnabled(true);
    controller.setApplyImpulsesToDynamicBodies(true);
    return controller;
  }

  public castRay(
    origin: { x: number; y: number; z: number },
    dir: { x: number; y: number; z: number },
    maxDistance: number,
    excludeCollider?: RAPIER.Collider,
    excludeHandles?: Set<number>,
    ignoreNpcs = true,
  ): RayHitResult | null {
    const ray = new RAPIER.Ray(origin, dir);
    const hit = this.world.castRay(
      ray,
      maxDistance,
      true,
      undefined,
      undefined,
      excludeCollider,
      undefined,
      (col) => {
        if (ignoreNpcs && this.npcColliderHandles.has(col.handle)) return false;
        if (excludeHandles && excludeHandles.has(col.handle)) return false;
        return true;
      },
    );
    if (!hit) return null;
    const handle = hit.collider.handle;
    return {
      distance: hit.timeOfImpact,
      colliderHandle: handle,
      surface: this.surfaceByCollider.get(handle) ?? 'ASPHALT',
    };
  }

  public castRayAny(
    origin: { x: number; y: number; z: number },
    dir: { x: number; y: number; z: number },
    maxDistance: number,
    excludeCollider?: RAPIER.Collider,
    excludeHandles?: Set<number>,
  ): RayHitResult | null {
    return this.castRay(origin, dir, maxDistance, excludeCollider, excludeHandles, false);
  }

  public castBoxShape(
    center: { x: number; y: number; z: number },
    yaw: number,
    vel: { x: number; y: number; z: number },
    halfW: number,
    halfH: number,
    halfL: number,
    maxToi: number,
    excludeHandles: Set<number>,
  ): ShapeHitResult | null {
    const halfYaw = yaw * 0.5;
    const rot = { x: 0, y: Math.sin(halfYaw), z: 0, w: Math.cos(halfYaw) };
    const shape = this.getCachedCuboid(halfW, halfH, halfL);
    const hit = this.world.castShape(
      center,
      rot,
      vel,
      shape,
      0.02,
      maxToi,
      false,
      undefined,
      undefined,
      undefined,
      undefined,
      (col) => !excludeHandles.has(col.handle) && !this.npcColliderHandles.has(col.handle),
    );
    if (!hit) return null;
    return {
      timeOfImpact: hit.time_of_impact,
      normalX: hit.normal1.x,
      normalY: hit.normal1.y,
      normalZ: hit.normal1.z,
      colliderHandle: hit.collider.handle,
    };
  }

  public castCapsuleShape(
    center: { x: number; y: number; z: number },
    dir: { x: number; y: number; z: number },
    halfHeight: number,
    radius: number,
    maxToi: number,
    excludeCollider?: RAPIER.Collider,
    excludeHandles?: Set<number>,
    ignoreNpcs = true,
  ): ShapeHitResult | null {
    const shape = this.getCachedCapsule(halfHeight, radius);
    const hit = this.world.castShape(
      center,
      { x: 0, y: 0, z: 0, w: 1 },
      dir,
      shape,
      0.015,
      maxToi,
      false,
      undefined,
      undefined,
      excludeCollider,
      undefined,
      (col) => {
        if (ignoreNpcs && this.npcColliderHandles.has(col.handle)) return false;
        if (excludeHandles && excludeHandles.has(col.handle)) return false;
        return true;
      },
    );
    if (!hit) return null;
    return {
      timeOfImpact: hit.time_of_impact,
      normalX: hit.normal1.x,
      normalY: hit.normal1.y,
      normalZ: hit.normal1.z,
      colliderHandle: hit.collider.handle,
    };
  }

  public isCapsuleSpotClear(
    x: number,
    yCenter: number,
    z: number,
    halfHeight: number,
    radius: number,
    excludeHandles?: Set<number>,
  ): boolean {
    const shape = this.getCachedCapsule(halfHeight * 0.85, radius * 0.9);
    const hit = this.world.intersectionWithShape(
      { x, y: yCenter, z },
      { x: 0, y: 0, z: 0, w: 1 },
      shape,
      undefined,
      undefined,
      undefined,
      undefined,
      (col) => {
        if (this.npcColliderHandles.has(col.handle)) return false;
        if (excludeHandles && excludeHandles.has(col.handle)) return false;
        return true;
      },
    );
    return hit === null;
  }

  public getSurfaceForCollider(handle: number): SurfaceType {
    return this.surfaceByCollider.get(handle) ?? 'SIDEWALK';
  }

  public getBodyCount(): number {
    return this.world.bodies.len();
  }

  public getColliderCount(): number {
    return this.world.colliders.len();
  }

  public step(dt: number): void {
    this.world.timestep = Math.min(dt, 0.05);
    this.world.step();
  }

  public dispose(): void {
    this.world.free();
  }
}
