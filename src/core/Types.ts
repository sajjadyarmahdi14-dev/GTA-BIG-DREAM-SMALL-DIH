export type QualityTier = 'high' | 'medium' | 'low';

export type TouchControlsMode = 'auto' | 'on' | 'off';

export type SurfaceType = 'ASPHALT' | 'SIDEWALK' | 'GRASS' | 'PLAZA' | 'PROP';

export type MovementState = 'IDLE' | 'WALK' | 'SPRINT' | 'AIR';

export interface GameSettings {
  mouseSensitivity: number;
  masterVolume: number;
  invertY: boolean;
  quality: QualityTier;
  touchControls: TouchControlsMode;
  showPerfHud: boolean;
}

export interface BoxColliderSpec {
  id: string;
  centerX: number;
  centerY: number;
  centerZ: number;
  halfX: number;
  halfY: number;
  halfZ: number;
  surface: SurfaceType;
}

export interface CylinderColliderSpec {
  id: string;
  centerX: number;
  centerY: number;
  centerZ: number;
  radius: number;
  halfHeight: number;
  surface: SurfaceType;
}

export interface MiniMapRect {
  x: number;
  z: number;
  width: number;
  depth: number;
  kind: 'road' | 'block' | 'building' | 'park' | 'water' | 'plaza';
}

export interface DistrictZone {
  name: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface WorldBlueprint {
  worldHalfExtent: number;
  miniMapRects: MiniMapRect[];
  districts: DistrictZone[];
  spawnPoint: { x: number; y: number; z: number; yaw: number };
}

export interface PlayerTelemetry {
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  grounded: boolean;
  movementState: MovementState;
  surface: SurfaceType;
  district: string;
  health: number;
  stamina: number;
  money: number;
}
