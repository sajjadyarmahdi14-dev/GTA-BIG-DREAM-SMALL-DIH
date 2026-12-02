import { CharacterLibrary, type RigBuildResult } from '../characters/CharacterGeometryLib.ts';
import type { NPCAppearanceConfig } from './NPCTypes.ts';

export type BuiltNPCMesh = RigBuildResult;

export class NPCAppearanceBuilder {
  private lib = new CharacterLibrary();

  public build(cfg: NPCAppearanceConfig): BuiltNPCMesh {
    return this.lib.buildHumanoidRig(cfg);
  }

  public dispose(): void {
    this.lib.dispose();
  }
}
