import RAPIER from '@dimforge/rapier3d-compat';
import type { BoxColliderSpec, CylinderColliderSpec, SurfaceType } from '../core/Types.ts';

export interface RayHitResult {
  distance: number;
  colliderHandle: number;
  surface: SurfaceType;
}

export class PhysicsWorld {
  public readonly world: RAPIER.World;
  private surfaceByCollider = new Map<number, SurfaceType>();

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

  public createCharacterController(): RAPIER.KinematicCharacterController {
    const controller = this.world.createCharacterController(0.02);
    controller.setUp({ x: 0, y: 1, z: 0 });
    controller.setMaxSlopeClimbAngle((48 * Math.PI) / 180);
    controller.setMinSlopeSlideAngle((35 * Math.PI) / 180);
    controller.enableAutostep(0.24, 0.2, false);
    controller.enableSnapToGround(0.25);
    controller.setSlideEnabled(true);
    return controller;
  }

  public castRay(
    origin: { x: number; y: number; z: number },
    dir: { x: number; y: number; z: number },
    maxDistance: number,
    excludeCollider?: RAPIER.Collider,
  ): RayHitResult | null {
    const ray = new RAPIER.Ray(origin, dir);
    const hit = this.world.castRay(
      ray,
      maxDistance,
      true,
      undefined,
      undefined,
      excludeCollider,
    );
    if (!hit) return null;
    const handle = hit.collider.handle;
    return {
      distance: hit.timeOfImpact,
      colliderHandle: handle,
      surface: this.surfaceByCollider.get(handle) ?? 'ASPHALT',
    };
  }

  public getSurfaceForCollider(handle: number): SurfaceType {
    return this.surfaceByCollider.get(handle) ?? 'SIDEWALK';
  }

  public step(dt: number): void {
    this.world.timestep = Math.min(dt, 0.05);
    this.world.step();
  }

  public dispose(): void {
    this.world.free();
  }
}
