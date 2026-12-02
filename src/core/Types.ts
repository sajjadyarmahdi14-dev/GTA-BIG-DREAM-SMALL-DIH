export type QualityTier = 'high' | 'medium' | 'low';

export type TouchControlsMode = 'auto' | 'on' | 'off';

export type TimeOfDayMode = 'auto' | 'day' | 'evening' | 'night';

export type TimePhase = 'DAY' | 'EVENING' | 'NIGHT';

export type SurfaceType = 'ASPHALT' | 'SIDEWALK' | 'GRASS' | 'PLAZA' | 'PROP' | 'INDOOR';

export type MovementState = 'IDLE' | 'WALK' | 'SPRINT' | 'AIR';

export type DistrictKind =
  | 'downtown'
  | 'residential'
  | 'commercial'
  | 'industrial'
  | 'nightlife'
  | 'suburbs'
  | 'park';

export interface GameSettings {
  mouseSensitivity: number;
  masterVolume: number;
  muted: boolean;
  invertY: boolean;
  quality: QualityTier;
  touchControls: TouchControlsMode;
  timeOfDay: TimeOfDayMode;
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
  kind:
    | 'road'
    | 'block'
    | 'building'
    | 'park'
    | 'water'
    | 'plaza'
    | 'commercial'
    | 'residential'
    | 'industrial'
    | 'nightlife'
    | 'suburbs';
}

export interface MiniMapLandmark {
  name: string;
  x: number;
  z: number;
  kind: DistrictKind;
}

export interface DistrictZone {
  name: string;
  kind: DistrictKind;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface RegionalNpcAnchor {
  x: number;
  y: number;
  z: number;
  yaw?: number;
  district: DistrictKind;
  behavior: 'walk' | 'stand_chat' | 'bench_linger' | 'club_queue' | 'worker_idle' | 'park_stroll';
}

export interface WorldBenchAnchor {
  id: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
}

export interface WorldVendingAnchor {
  id: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
}

export interface WorldBlueprint {
  worldHalfExtent: number;
  miniMapRects: MiniMapRect[];
  miniMapLandmarks: MiniMapLandmark[];
  districts: DistrictZone[];
  npcAnchors: RegionalNpcAnchor[];
  benchAnchors: WorldBenchAnchor[];
  vendingAnchors: WorldVendingAnchor[];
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
