import * as THREE from 'three';
import { CharacterLibrary, type RigBuildResult } from '../characters/CharacterGeometryLib.ts';
import { SkeletalRigBuilder } from '../characters/SkeletalRigBuilder.ts';
import type { NPCAppearanceConfig } from './NPCTypes.ts';

export type BuiltNPCMesh = RigBuildResult;

export function wrapSkeletalAsRigResult(
  lib: CharacterLibrary,
  builder: SkeletalRigBuilder,
  cfg: NPCAppearanceConfig,
): RigBuildResult {
  const skeletal = builder.build(cfg);
  const b = skeletal.bonesByName;
  const asGroup = (obj: THREE.Object3D | undefined) => (obj as unknown as THREE.Group) ?? new THREE.Group();
  void lib;
  return {
    root: skeletal.root,
    hips: asGroup(b.hips),
    torsoPivot: asGroup(b.chest),
    headPivot: asGroup(b.head),
    leftArmPivot: asGroup(b.upperArmL),
    rightArmPivot: asGroup(b.upperArmR),
    leftForearmPivot: asGroup(b.forearmL),
    rightForearmPivot: asGroup(b.forearmR),
    leftLegPivot: asGroup(b.thighL),
    rightLegPivot: asGroup(b.thighR),
    leftShinPivot: asGroup(b.shinL),
    rightShinPivot: asGroup(b.shinR),
    cigaretteSmokeTip: skeletal.cigaretteSmokeTip,
    skeletal,
    setExpression: skeletal.setExpression,
    setDetailLod: skeletal.setDetailLod,
    dispose: skeletal.dispose,
  };
}

export class NPCAppearanceBuilder {
  private lib = new CharacterLibrary();
  private skeletalBuilder = new SkeletalRigBuilder(this.lib);

  public build(cfg: NPCAppearanceConfig): BuiltNPCMesh {
    // Phase 11: Upgrade ALL cast, pedestrian, and police NPCs to skinned SkeletalMesh rigs
    return wrapSkeletalAsRigResult(this.lib, this.skeletalBuilder, cfg);
  }

  public dispose(): void {
    this.skeletalBuilder.dispose();
    this.lib.dispose();
  }
}
