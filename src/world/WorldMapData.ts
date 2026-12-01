import type { DistrictZone, MiniMapRect, WorldBlueprint } from '../core/Types.ts';

export const ROAD_CENTERS = [-96, -32, 32, 96] as const;
export const ROAD_WIDTH = 16;
export const BLOCK_SIZE = 48; // 64 center-to-center minus 16 road width
export const BLOCK_CENTERS = [-64, 0, 64] as const;
export const WORLD_HALF_EXTENT = 280;
export const ROAD_TOP_Y = 0.03;
export const SIDEWALK_TOP_Y = 0.16;

export const DISTRICTS: DistrictZone[] = [
  { name: 'SUNVIEW PARK', minX: -26, maxX: 26, minZ: -26, maxZ: 26 },
  { name: 'NORTHGATE PLAZA', minX: -168, maxX: -100, minZ: -168, maxZ: -100 },
  { name: 'HARBORVIEW AUTO LOT', minX: 100, maxX: 168, minZ: -168, maxZ: -100 },
  { name: 'SOUTHPORT TRUCK DEPOT', minX: -168, maxX: -100, minZ: 100, maxZ: 168 },
  { name: 'SUNBELT GAS & SERVICE', minX: 100, maxX: 168, minZ: 100, maxZ: 168 },
  { name: 'DOWNTOWN NORTH', minX: -120, maxX: 120, minZ: -120, maxZ: -26 },
  { name: 'MIDTOWN WEST', minX: -120, maxX: -26, minZ: -26, maxZ: 26 },
  { name: 'CIVIC EAST', minX: 26, maxX: 120, minZ: -26, maxZ: 26 },
  { name: 'SOUTHPORT & COMMERCE', minX: -120, maxX: 120, minZ: 26, maxZ: 120 },
  { name: 'OUTER SUNBELT BASIN', minX: -280, maxX: 280, minZ: -280, maxZ: 280 },
];

export function getDistrictAt(x: number, z: number): string {
  for (const d of DISTRICTS) {
    if (x >= d.minX && x <= d.maxX && z >= d.minZ && z <= d.maxZ) {
      return d.name;
    }
  }
  return 'SUNBELT PERIMETER';
}

export function createInitialBlueprint(): WorldBlueprint {
  const miniMapRects: MiniMapRect[] = [];
  return {
    worldHalfExtent: WORLD_HALF_EXTENT,
    miniMapRects,
    districts: DISTRICTS,
    spawnPoint: { x: 0, y: SIDEWALK_TOP_Y + 0.05, z: 19, yaw: 0 },
  };
}
