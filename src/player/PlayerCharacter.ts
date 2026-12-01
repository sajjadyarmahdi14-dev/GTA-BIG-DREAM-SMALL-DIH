import * as THREE from 'three';
import type { MovementState } from '../core/Types.ts';
import { batchOpaquePivotToVertexColors } from '../world/GeometryBatcher.ts';

export class PlayerCharacter {
  public readonly root = new THREE.Group();

  private hips = new THREE.Group();
  private torsoPivot = new THREE.Group();
  private headPivot = new THREE.Group();
  private leftArmPivot = new THREE.Group();
  private rightArmPivot = new THREE.Group();
  private leftForearmPivot = new THREE.Group();
  private rightForearmPivot = new THREE.Group();
  private leftLegPivot = new THREE.Group();
  private rightLegPivot = new THREE.Group();
  private leftShinPivot = new THREE.Group();
  private rightShinPivot = new THREE.Group();

  private walkPhase = 0;
  private landSquash = 0;
  private punchTimer = 0;
  private materials: THREE.Material[] = [];
  private geometries: THREE.BufferGeometry[] = [];

  constructor() {
    this.buildCharacter();
  }

  private mat(color: number, roughness = 0.78, metalness = 0.05): THREE.MeshStandardMaterial {
    const m = new THREE.MeshStandardMaterial({ color, roughness, metalness });
    this.materials.push(m);
    return m;
  }

  private geo<T extends THREE.BufferGeometry>(g: T): T {
    this.geometries.push(g);
    return g;
  }

  private buildCharacter(): void {
    const skinMat = this.mat(0xc98c63, 0.72);
    const hairMat = this.mat(0x1f1a18, 0.9);
    const shadesMat = this.mat(0x121418, 0.25, 0.45);
    const jacketMat = this.mat(0x284e3c, 0.82); // Classic olive-emerald street jacket
    const shirtMat = this.mat(0xebe6db, 0.88);
    const denimMat = this.mat(0x283c5c, 0.85);
    const shoeMat = this.mat(0xe6e4de, 0.65);
    const soleMat = this.mat(0x1b1d22, 0.9);

    // Local y=0 is bottom of feet; hip pivot sits at y=0.88
    this.hips.position.set(0, 0.88, 0);
    this.root.add(this.hips);

    // Pelvis block
    const pelvis = new THREE.Mesh(this.geo(new THREE.BoxGeometry(0.38, 0.16, 0.24)), denimMat);
    pelvis.position.set(0, 0.02, 0);
    pelvis.castShadow = true;
    this.hips.add(pelvis);

    // Torso pivot sits slightly above pelvis
    this.torsoPivot.position.set(0, 0.08, 0);
    this.hips.add(this.torsoPivot);

    // Inner white shirt front
    const shirt = new THREE.Mesh(this.geo(new THREE.BoxGeometry(0.36, 0.46, 0.23)), shirtMat);
    shirt.position.set(0, 0.25, -0.01);
    shirt.castShadow = true;
    this.torsoPivot.add(shirt);

    // Jacket panels (sides & back, leaving center chest strip open)
    const jacketBack = new THREE.Mesh(this.geo(new THREE.BoxGeometry(0.42, 0.48, 0.15)), jacketMat);
    jacketBack.position.set(0, 0.25, 0.06);
    jacketBack.castShadow = true;
    this.torsoPivot.add(jacketBack);

    for (const side of [-1, 1]) {
      const lapel = new THREE.Mesh(this.geo(new THREE.BoxGeometry(0.14, 0.48, 0.14)), jacketMat);
      lapel.position.set(side * 0.14, 0.25, -0.05);
      lapel.castShadow = true;
      this.torsoPivot.add(lapel);
    }

    // Neck & Head (facing -Z)
    this.headPivot.position.set(0, 0.5, 0);
    this.torsoPivot.add(this.headPivot);

    const neck = new THREE.Mesh(this.geo(new THREE.CylinderGeometry(0.065, 0.075, 0.1, 8)), skinMat);
    neck.position.set(0, 0.04, 0);
    this.headPivot.add(neck);

    const head = new THREE.Mesh(this.geo(new THREE.BoxGeometry(0.24, 0.26, 0.25)), skinMat);
    head.position.set(0, 0.19, 0);
    head.castShadow = true;
    this.headPivot.add(head);

    const hair = new THREE.Mesh(this.geo(new THREE.BoxGeometry(0.255, 0.11, 0.265)), hairMat);
    hair.position.set(0, 0.29, 0.01);
    hair.castShadow = true;
    this.headPivot.add(hair);

    // Sunglasses facing -Z so forward orientation is unmistakable
    const shades = new THREE.Mesh(this.geo(new THREE.BoxGeometry(0.21, 0.06, 0.04)), shadesMat);
    shades.position.set(0, 0.21, -0.125);
    this.headPivot.add(shades);

    // Arms
    this.buildArm(this.leftArmPivot, this.leftForearmPivot, -0.26, jacketMat, skinMat);
    this.buildArm(this.rightArmPivot, this.rightForearmPivot, 0.26, jacketMat, skinMat);

    // Legs
    this.buildLeg(this.leftLegPivot, this.leftShinPivot, -0.11, denimMat, shoeMat, soleMat);
    this.buildLeg(this.rightLegPivot, this.rightShinPivot, 0.11, denimMat, shoeMat, soleMat);

    const vtxMat = this.mat(0xffffff, 0.78, 0.08);
    vtxMat.vertexColors = true;
    const geos = this.geometries;
    batchOpaquePivotToVertexColors(this.torsoPivot, vtxMat, { castShadow: true, outMergedGeometries: geos });
    batchOpaquePivotToVertexColors(this.headPivot, vtxMat, { castShadow: true, outMergedGeometries: geos });
    batchOpaquePivotToVertexColors(this.leftForearmPivot, vtxMat, { castShadow: false, outMergedGeometries: geos });
    batchOpaquePivotToVertexColors(this.rightForearmPivot, vtxMat, { castShadow: false, outMergedGeometries: geos });
    batchOpaquePivotToVertexColors(this.leftShinPivot, vtxMat, { castShadow: false, outMergedGeometries: geos });
    batchOpaquePivotToVertexColors(this.rightShinPivot, vtxMat, { castShadow: false, outMergedGeometries: geos });
  }

  private buildArm(
    shoulderPivot: THREE.Group,
    forearmPivot: THREE.Group,
    offsetX: number,
    sleeveMat: THREE.Material,
    skinMat: THREE.Material,
  ): void {
    shoulderPivot.position.set(offsetX, 0.44, 0);
    this.torsoPivot.add(shoulderPivot);

    const upperArm = new THREE.Mesh(this.geo(new THREE.BoxGeometry(0.115, 0.28, 0.12)), sleeveMat);
    upperArm.position.set(0, -0.12, 0);
    upperArm.castShadow = true;
    shoulderPivot.add(upperArm);

    forearmPivot.position.set(0, -0.25, 0);
    shoulderPivot.add(forearmPivot);

    const forearm = new THREE.Mesh(this.geo(new THREE.BoxGeometry(0.095, 0.25, 0.1)), sleeveMat);
    forearm.position.set(0, -0.12, 0);
    forearm.castShadow = true;
    forearmPivot.add(forearm);

    const hand = new THREE.Mesh(this.geo(new THREE.BoxGeometry(0.085, 0.1, 0.09)), skinMat);
    hand.position.set(0, -0.27, 0);
    hand.castShadow = true;
    forearmPivot.add(hand);
  }

  private buildLeg(
    hipPivot: THREE.Group,
    shinPivot: THREE.Group,
    offsetX: number,
    pantsMat: THREE.Material,
    shoeMat: THREE.Material,
    soleMat: THREE.Material,
  ): void {
    hipPivot.position.set(offsetX, -0.02, 0);
    this.hips.add(hipPivot);

    const thigh = new THREE.Mesh(this.geo(new THREE.BoxGeometry(0.15, 0.42, 0.16)), pantsMat);
    thigh.position.set(0, -0.2, 0);
    thigh.castShadow = true;
    hipPivot.add(thigh);

    shinPivot.position.set(0, -0.4, 0);
    hipPivot.add(shinPivot);

    const shin = new THREE.Mesh(this.geo(new THREE.BoxGeometry(0.135, 0.37, 0.145)), pantsMat);
    shin.position.set(0, -0.18, 0);
    shin.castShadow = true;
    shinPivot.add(shin);

    // Sneaker facing -Z
    const shoe = new THREE.Mesh(this.geo(new THREE.BoxGeometry(0.14, 0.08, 0.24)), shoeMat);
    shoe.position.set(0, -0.4, -0.04);
    shoe.castShadow = true;
    shinPivot.add(shoe);

    const sole = new THREE.Mesh(this.geo(new THREE.BoxGeometry(0.145, 0.03, 0.25)), soleMat);
    sole.position.set(0, -0.445, -0.04);
    shinPivot.add(sole);
  }

  public triggerLandSquash(strength: number): void {
    this.landSquash = Math.min(0.22, Math.max(0.06, strength));
  }

  public triggerPunch(): void {
    this.punchTimer = 0.28;
  }

  /**
   * Updates procedural limb animation and returns true on footstep strike frames.
   */
  public update(
    dt: number,
    horizontalSpeed: number,
    verticalVel: number,
    state: MovementState,
  ): boolean {
    const prevPhase = this.walkPhase;
    let stepped = false;

    this.landSquash = Math.max(0, this.landSquash - dt * 1.4);
    this.punchTimer = Math.max(0, this.punchTimer - dt);

    if (this.punchTimer > 0) {
      const s = Math.sin((1 - this.punchTimer / 0.28) * Math.PI);
      this.hips.position.y = 0.88;
      this.torsoPivot.rotation.set(0.14 * s, -0.48 * s, 0);
      this.rightArmPivot.rotation.set(-1.74 * s, 0, -0.1);
      this.rightForearmPivot.rotation.set(0.18, 0, 0);
      this.leftArmPivot.rotation.set(-0.55, 0, 0.14);
      this.leftForearmPivot.rotation.set(0.95, 0, 0);
      this.leftLegPivot.rotation.set(0.2, 0, 0);
      this.rightLegPivot.rotation.set(-0.22, 0, 0);
      return false;
    }

    if (state === 'AIR') {
      // Airborne pose
      const lift = Math.max(-0.35, Math.min(0.45, verticalVel * 0.05));
      this.torsoPivot.rotation.x = THREE.MathUtils.lerp(this.torsoPivot.rotation.x, 0.12, dt * 10);
      this.torsoPivot.rotation.y = THREE.MathUtils.lerp(this.torsoPivot.rotation.y, 0, dt * 10);
      this.hips.position.y = THREE.MathUtils.lerp(this.hips.position.y, 0.88, dt * 10);

      this.leftLegPivot.rotation.x = THREE.MathUtils.lerp(this.leftLegPivot.rotation.x, 0.45 + lift * 0.4, dt * 10);
      this.rightLegPivot.rotation.x = THREE.MathUtils.lerp(this.rightLegPivot.rotation.x, -0.25 + lift * 0.2, dt * 10);
      this.leftShinPivot.rotation.x = THREE.MathUtils.lerp(this.leftShinPivot.rotation.x, -0.75, dt * 10);
      this.rightShinPivot.rotation.x = THREE.MathUtils.lerp(this.rightShinPivot.rotation.x, -0.35, dt * 10);

      this.leftArmPivot.rotation.x = THREE.MathUtils.lerp(this.leftArmPivot.rotation.x, -0.65, dt * 10);
      this.rightArmPivot.rotation.x = THREE.MathUtils.lerp(this.rightArmPivot.rotation.x, 0.45, dt * 10);
      this.leftForearmPivot.rotation.x = THREE.MathUtils.lerp(this.leftForearmPivot.rotation.x, 0.45, dt * 10);
      this.rightForearmPivot.rotation.x = THREE.MathUtils.lerp(this.rightForearmPivot.rotation.x, 0.35, dt * 10);
      return false;
    }

    if (horizontalSpeed > 0.35) {
      const isSprint = state === 'SPRINT';
      const strideFreq = isSprint ? 11.5 : 8.2;
      const amp = isSprint ? 0.85 : 0.56;

      this.walkPhase += dt * strideFreq * (horizontalSpeed / (isSprint ? 8.8 : 5.0));
      const sinP = Math.sin(this.walkPhase);

      // Footstep detection on phase zero-crossings
      if (Math.floor(prevPhase / Math.PI) !== Math.floor(this.walkPhase / Math.PI)) {
        stepped = true;
      }

      const bob = Math.abs(Math.cos(this.walkPhase)) * (isSprint ? 0.065 : 0.035);
      this.hips.position.y = 0.88 + bob - this.landSquash * 0.35;

      this.torsoPivot.rotation.x = THREE.MathUtils.lerp(
        this.torsoPivot.rotation.x,
        isSprint ? 0.24 : 0.09,
        dt * 12,
      );
      this.torsoPivot.rotation.y = sinP * (isSprint ? 0.14 : 0.07);
      this.headPivot.rotation.x = -this.torsoPivot.rotation.x * 0.6;

      this.leftLegPivot.rotation.x = sinP * amp;
      this.rightLegPivot.rotation.x = -sinP * amp;

      // Knees bend backward (negative X rotation bends shin toward +Z)
      this.leftShinPivot.rotation.x = Math.min(0, -Math.max(0, -sinP) * (isSprint ? 1.15 : 0.8) - 0.08);
      this.rightShinPivot.rotation.x = Math.min(0, -Math.max(0, sinP) * (isSprint ? 1.15 : 0.8) - 0.08);

      // Opposite arm swing
      this.leftArmPivot.rotation.x = -sinP * amp * 0.9;
      this.rightArmPivot.rotation.x = sinP * amp * 0.9;
      this.leftForearmPivot.rotation.x = isSprint ? 0.95 : 0.42;
      this.rightForearmPivot.rotation.x = isSprint ? 0.95 : 0.42;
    } else {
      // Idle breathing pose
      const t = performance.now() * 0.002;
      this.hips.position.y = THREE.MathUtils.lerp(
        this.hips.position.y,
        0.88 + Math.sin(t) * 0.01 - this.landSquash * 0.4,
        dt * 12,
      );
      this.torsoPivot.rotation.x = THREE.MathUtils.lerp(this.torsoPivot.rotation.x, 0.02, dt * 10);
      this.torsoPivot.rotation.y = THREE.MathUtils.lerp(this.torsoPivot.rotation.y, 0, dt * 10);
      this.headPivot.rotation.x = THREE.MathUtils.lerp(this.headPivot.rotation.x, 0, dt * 10);

      this.leftLegPivot.rotation.x = THREE.MathUtils.lerp(this.leftLegPivot.rotation.x, 0.03, dt * 10);
      this.rightLegPivot.rotation.x = THREE.MathUtils.lerp(this.rightLegPivot.rotation.x, -0.03, dt * 10);
      this.leftShinPivot.rotation.x = THREE.MathUtils.lerp(this.leftShinPivot.rotation.x, -0.04, dt * 10);
      this.rightShinPivot.rotation.x = THREE.MathUtils.lerp(this.rightShinPivot.rotation.x, -0.04, dt * 10);

      this.leftArmPivot.rotation.x = THREE.MathUtils.lerp(this.leftArmPivot.rotation.x, 0.05, dt * 10);
      this.rightArmPivot.rotation.x = THREE.MathUtils.lerp(this.rightArmPivot.rotation.x, -0.05, dt * 10);
      this.leftForearmPivot.rotation.x = THREE.MathUtils.lerp(this.leftForearmPivot.rotation.x, 0.16, dt * 10);
      this.rightForearmPivot.rotation.x = THREE.MathUtils.lerp(this.rightForearmPivot.rotation.x, 0.16, dt * 10);
    }

    return stepped;
  }

  public dispose(): void {
    for (const m of this.materials) m.dispose();
    for (const g of this.geometries) g.dispose();
  }
}
