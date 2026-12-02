import * as THREE from 'three';
import { CharacterLibrary, type RigBuildResult } from '../characters/CharacterGeometryLib.ts';
import type { MovementState } from '../core/Types.ts';
import { PLAYER_VISUAL_SPEC } from '../npcs/NPCVisualProfiles.ts';

export type PlayerActivityAnim = 'none' | 'sit' | 'dance' | 'weights' | 'bag' | 'pullup';

export class PlayerCharacter {
  public readonly root: THREE.Group;

  private lib = new CharacterLibrary();
  private rig: RigBuildResult;
  private walkPhase = 0;
  private landSquash = 0;
  private punchTimer = 0;
  private activityAnim: PlayerActivityAnim = 'none';
  private activityTimer = 0;

  constructor() {
    this.rig = this.lib.buildHumanoidRig(PLAYER_VISUAL_SPEC);
    this.root = this.rig.root;
  }

  public triggerLandSquash(strength: number): void {
    this.landSquash = Math.min(0.22, Math.max(0.06, strength));
  }

  public triggerPunch(): void {
    this.punchTimer = 0.28;
  }

  public setActivityAnimation(kind: PlayerActivityAnim, durationSec = 0): void {
    this.activityAnim = kind;
    this.activityTimer = durationSec;
  }

  public getActivityAnimation(): PlayerActivityAnim {
    return this.activityAnim;
  }

  /**
   * Updates procedural stylized limb animation, posture, facial expression, and footstep frames.
   */
  public update(
    dt: number,
    horizontalSpeed: number,
    verticalVel: number,
    state: MovementState,
  ): boolean {
    const prevPhase = this.walkPhase;
    let stepped = false;
    const r = this.rig;

    this.landSquash = Math.max(0, this.landSquash - dt * 1.4);
    this.punchTimer = Math.max(0, this.punchTimer - dt);
    if (this.activityTimer > 0) {
      this.activityTimer = Math.max(0, this.activityTimer - dt);
      if (this.activityTimer === 0 && this.activityAnim !== 'sit' && this.activityAnim !== 'dance') {
        this.activityAnim = 'none';
      }
    }

    if (this.activityAnim !== 'none' && this.punchTimer <= 0 && horizontalSpeed < 0.35 && state !== 'AIR') {
      const t = performance.now() * 0.004;
      if (this.activityAnim === 'sit') {
        r.setExpression('happy');
        r.hips.position.y = 0.56;
        r.hips.rotation.set(0, 0, 0);
        r.torsoPivot.rotation.set(-0.04, 0, 0);
        r.headPivot.rotation.set(0.02, Math.sin(t * 0.35) * 0.14, 0);
        r.leftLegPivot.rotation.set(1.38, 0, 0);
        r.rightLegPivot.rotation.set(1.38, 0, 0);
        r.leftShinPivot.rotation.set(-1.35, 0, 0);
        r.rightShinPivot.rotation.set(-1.35, 0, 0);
        r.leftArmPivot.rotation.set(0.32, 0, -0.1);
        r.rightArmPivot.rotation.set(0.32, 0, 0.1);
        r.leftForearmPivot.rotation.set(0.7, 0, 0);
        r.rightForearmPivot.rotation.set(0.7, 0, 0);
        return false;
      }
      if (this.activityAnim === 'dance') {
        const beat = Math.sin(t * 1.9);
        r.setExpression('happy');
        r.hips.position.y = 0.88 + Math.abs(beat) * 0.04;
        r.hips.rotation.set(0, beat * 0.14, Math.cos(t * 0.95) * 0.04);
        r.torsoPivot.rotation.set(-0.04, -beat * 0.16, Math.cos(t * 1.9) * 0.06);
        r.headPivot.rotation.set(beat * 0.08, Math.sin(t * 0.9) * 0.18, 0);
        r.leftLegPivot.rotation.set(Math.max(0, beat) * 0.16, 0, 0);
        r.rightLegPivot.rotation.set(Math.max(0, -beat) * 0.16, 0, 0);
        r.leftShinPivot.rotation.set(-0.14, 0, 0);
        r.rightShinPivot.rotation.set(-0.14, 0, 0);
        r.leftArmPivot.rotation.set(0.45 + beat * 0.45, 0, -0.35);
        r.rightArmPivot.rotation.set(0.45 - beat * 0.45, 0, 0.35);
        r.leftForearmPivot.rotation.set(1.05, 0, 0.25);
        r.rightForearmPivot.rotation.set(1.05, 0, -0.25);
        return false;
      }
      if (this.activityAnim === 'weights' || this.activityAnim === 'pullup') {
        const curl = 0.5 + 0.5 * Math.sin(t * 2.2);
        r.setExpression('angry');
        r.hips.position.y = 0.88 - curl * 0.03;
        r.torsoPivot.rotation.set(0.06, 0, 0);
        r.headPivot.rotation.set(-0.06, 0, 0);
        r.leftArmPivot.rotation.set(0.2 + curl * 0.35, 0, -0.22);
        r.rightArmPivot.rotation.set(0.2 + curl * 0.35, 0, 0.22);
        r.leftForearmPivot.rotation.set(0.3 + curl * 1.45, 0, 0);
        r.rightForearmPivot.rotation.set(0.3 + curl * 1.45, 0, 0);
        return false;
      }
      if (this.activityAnim === 'bag') {
        const alt = Math.sin(t * 3.4);
        r.setExpression('angry');
        r.hips.position.y = 0.88;
        r.torsoPivot.rotation.set(-0.12, alt * 0.42, 0);
        r.leftArmPivot.rotation.set(0.95 + alt * 0.72, 0, -0.14);
        r.rightArmPivot.rotation.set(0.95 - alt * 0.72, 0, 0.14);
        r.leftForearmPivot.rotation.set(0.6 - alt * 0.4, 0, 0);
        r.rightForearmPivot.rotation.set(0.6 + alt * 0.4, 0, 0);
        return false;
      }
    }

    if (this.punchTimer > 0) {
      r.setExpression('angry');
      const s = Math.sin((1 - this.punchTimer / 0.28) * Math.PI);
      r.hips.position.y = 0.88 - 0.02 * s;
      r.hips.rotation.set(0, 0.16 * s, 0);
      r.torsoPivot.rotation.set(-0.14 * s, -0.52 * s, 0);
      r.headPivot.rotation.set(0.08 * s, 0.32 * s, 0);
      r.rightArmPivot.rotation.set(1.68 * s, 0.12 * s, 0.12);
      r.rightForearmPivot.rotation.set(0.24, 0, 0);
      r.leftArmPivot.rotation.set(0.56, 0, -0.16);
      r.leftForearmPivot.rotation.set(1.12, 0, 0);
      r.leftLegPivot.rotation.set(0.24, 0, 0);
      r.rightLegPivot.rotation.set(-0.26, 0, 0);
      return false;
    }

    if (state === 'AIR') {
      r.setExpression(verticalVel < -10 ? 'surprised' : 'neutral');
      const lift = Math.max(-0.35, Math.min(0.45, verticalVel * 0.05));
      r.hips.rotation.set(0, THREE.MathUtils.lerp(r.hips.rotation.y, 0, dt * 10), 0);
      r.torsoPivot.rotation.x = THREE.MathUtils.lerp(r.torsoPivot.rotation.x, -0.12, dt * 10);
      r.torsoPivot.rotation.y = THREE.MathUtils.lerp(r.torsoPivot.rotation.y, 0, dt * 10);
      r.hips.position.y = THREE.MathUtils.lerp(r.hips.position.y, 0.88, dt * 10);

      r.leftLegPivot.rotation.x = THREE.MathUtils.lerp(r.leftLegPivot.rotation.x, 0.48 + lift * 0.4, dt * 10);
      r.rightLegPivot.rotation.x = THREE.MathUtils.lerp(r.rightLegPivot.rotation.x, -0.24 + lift * 0.2, dt * 10);
      r.leftShinPivot.rotation.x = THREE.MathUtils.lerp(r.leftShinPivot.rotation.x, -0.78, dt * 10);
      r.rightShinPivot.rotation.x = THREE.MathUtils.lerp(r.rightShinPivot.rotation.x, -0.35, dt * 10);

      r.leftArmPivot.rotation.set(THREE.MathUtils.lerp(r.leftArmPivot.rotation.x, 0.65, dt * 10), 0, -0.16);
      r.rightArmPivot.rotation.set(THREE.MathUtils.lerp(r.rightArmPivot.rotation.x, -0.45, dt * 10), 0, 0.16);
      r.leftForearmPivot.rotation.x = THREE.MathUtils.lerp(r.leftForearmPivot.rotation.x, 0.48, dt * 10);
      r.rightForearmPivot.rotation.x = THREE.MathUtils.lerp(r.rightForearmPivot.rotation.x, 0.36, dt * 10);
      return false;
    }

    if (horizontalSpeed > 0.35) {
      const isSprint = state === 'SPRINT';
      r.setExpression(isSprint ? 'angry' : 'neutral');
      const strideFreq = isSprint ? 11.4 : 8.1;
      const amp = isSprint ? 0.86 : 0.54;

      this.walkPhase += dt * strideFreq * (horizontalSpeed / (isSprint ? 8.8 : 5.0));
      const sinP = Math.sin(this.walkPhase);

      if (Math.floor(prevPhase / Math.PI) !== Math.floor(this.walkPhase / Math.PI)) {
        stepped = true;
      }

      const bob = Math.abs(Math.cos(this.walkPhase)) * (isSprint ? 0.068 : 0.036);
      r.hips.position.y = 0.88 + bob - this.landSquash * 0.35;
      r.hips.rotation.set(0, -sinP * (isSprint ? 0.08 : 0.045), sinP * 0.025);

      r.torsoPivot.rotation.x = THREE.MathUtils.lerp(r.torsoPivot.rotation.x, isSprint ? -0.22 : -0.07, dt * 12);
      r.torsoPivot.rotation.y = sinP * (isSprint ? 0.16 : 0.085);
      r.headPivot.rotation.set(-r.torsoPivot.rotation.x * 0.65, -sinP * 0.04, 0);

      r.leftLegPivot.rotation.set(sinP * amp, 0, 0);
      r.rightLegPivot.rotation.set(-sinP * amp, 0, 0);

      r.leftShinPivot.rotation.x = Math.min(0, -Math.max(0, -sinP) * (isSprint ? 1.15 : 0.8) - 0.08);
      r.rightShinPivot.rotation.x = Math.min(0, -Math.max(0, sinP) * (isSprint ? 1.15 : 0.8) - 0.08);

      r.leftArmPivot.rotation.set(-sinP * amp * 0.9, 0, -0.08);
      r.rightArmPivot.rotation.set(sinP * amp * 0.9, 0, 0.08);
      r.leftForearmPivot.rotation.x = isSprint ? 0.98 + sinP * 0.14 : 0.4 + Math.max(0, -sinP) * 0.16;
      r.rightForearmPivot.rotation.x = isSprint ? 0.98 - sinP * 0.14 : 0.4 + Math.max(0, sinP) * 0.16;
    } else {
      r.setExpression('neutral');
      const t = performance.now() * 0.0018;
      r.hips.position.y = THREE.MathUtils.lerp(
        r.hips.position.y,
        0.88 + Math.sin(t) * 0.01 - this.landSquash * 0.4,
        dt * 12,
      );
      r.hips.rotation.set(0, THREE.MathUtils.lerp(r.hips.rotation.y, 0.04, dt * 8), THREE.MathUtils.lerp(r.hips.rotation.z, 0.015, dt * 8));
      r.torsoPivot.rotation.x = THREE.MathUtils.lerp(r.torsoPivot.rotation.x, -0.02 + Math.sin(t) * 0.012, dt * 10);
      r.torsoPivot.rotation.y = THREE.MathUtils.lerp(r.torsoPivot.rotation.y, -0.04, dt * 10);
      r.headPivot.rotation.set(
        THREE.MathUtils.lerp(r.headPivot.rotation.x, 0.02, dt * 8),
        THREE.MathUtils.lerp(r.headPivot.rotation.y, Math.sin(t * 0.45) * 0.12, dt * 5),
        0,
      );

      r.leftLegPivot.rotation.x = THREE.MathUtils.lerp(r.leftLegPivot.rotation.x, 0.04, dt * 10);
      r.rightLegPivot.rotation.x = THREE.MathUtils.lerp(r.rightLegPivot.rotation.x, -0.05, dt * 10);
      r.leftShinPivot.rotation.x = THREE.MathUtils.lerp(r.leftShinPivot.rotation.x, -0.05, dt * 10);
      r.rightShinPivot.rotation.x = THREE.MathUtils.lerp(r.rightShinPivot.rotation.x, -0.04, dt * 10);

      r.leftArmPivot.rotation.set(THREE.MathUtils.lerp(r.leftArmPivot.rotation.x, -0.05, dt * 10), 0, -0.08);
      r.rightArmPivot.rotation.set(THREE.MathUtils.lerp(r.rightArmPivot.rotation.x, 0.05, dt * 10), 0, 0.08);
      r.leftForearmPivot.rotation.x = THREE.MathUtils.lerp(r.leftForearmPivot.rotation.x, 0.22, dt * 10);
      r.rightForearmPivot.rotation.x = THREE.MathUtils.lerp(r.rightForearmPivot.rotation.x, 0.26, dt * 10);
    }

    return stepped;
  }

  public dispose(): void {
    this.rig.dispose();
    this.lib.dispose();
  }
}
