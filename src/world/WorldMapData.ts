import type { DistrictKind, DistrictZone, WorldBlueprint } from '../core/Types.ts';

export const ROAD_CENTERS = [-352, -288, -224, -160, -96, -32, 32, 96, 160, 224, 288, 352] as const;
export const ROAD_WIDTH = 16;
export const SECONDARY_STREET_WIDTH = 10;
export const BLOCK_SIZE = 48; // 64 center-to-center minus 16 road width
export const BLOCK_CENTERS = [-320, -256, -192, -128, -64, 0, 64, 128, 192, 256, 320] as const;
export const WORLD_HALF_EXTENT = 480;
export const URBAN_GRID_EXTENT = 360;
export const ROAD_TOP_Y = 0.03;
export const SIDEWALK_TOP_Y = 0.16;

export const DISTRICTS: DistrictZone[] = [
  // Preserved central park & mission hubs
  { name: 'SUNVIEW PARK', kind: 'park', minX: -26, maxX: 26, minZ: -26, maxZ: 26 },
  { name: 'EMERALD CENTRAL PARK', kind: 'park', minX: -92, maxX: 92, minZ: -282, maxZ: -230 },
  { name: 'SOUTHBAY GREENBELT', kind: 'park', minX: -92, maxX: 92, minZ: 166, maxZ: 222 },

  // Central specialized landmark districts
  { name: 'PACIFIC LOFTS & DOWNTOWN', kind: 'downtown', minX: -96, maxX: 96, minZ: -96, maxZ: -26 },
  { name: 'MIDTOWN WEST', kind: 'residential', minX: -96, maxX: -26, minZ: -26, maxZ: 26 },
  { name: 'CIVIC EAST', kind: 'commercial', minX: 26, maxX: 96, minZ: -26, maxZ: 26 },
  { name: 'COMMERCE & PALM COURT', kind: 'commercial', minX: -26, maxX: 96, minZ: 26, maxZ: 96 },

  // Major expanded city districts
  { name: 'DOWNTOWN CORE', kind: 'downtown', minX: -96, maxX: 96, minZ: -348, maxZ: -96 },
  { name: 'NORTHGATE PLAZA', kind: 'commercial', minX: -156, maxX: -100, minZ: -156, maxZ: -100 },
  { name: 'HARBORVIEW AUTO LOT', kind: 'commercial', minX: 100, maxX: 156, minZ: -156, maxZ: -100 },
  { name: 'SUNBELT GAS & SERVICE', kind: 'commercial', minX: 100, maxX: 156, minZ: 100, maxZ: 156 },
  { name: 'SOUTHPORT TRUCK DEPOT', kind: 'industrial', minX: -156, maxX: -100, minZ: 100, maxZ: 156 },

  { name: 'HARBORVIEW COMMERCIAL', kind: 'commercial', minX: 96, maxX: 348, minZ: -288, maxZ: 32 },
  { name: 'NEON QUARTER (NIGHTLIFE)', kind: 'nightlife', minX: 96, maxX: 348, minZ: 32, maxZ: 224 },
  { name: 'SOUTHPORT INDUSTRIAL', kind: 'industrial', minX: -348, maxX: -26, minZ: 26, maxZ: 288 },
  { name: 'OAKWOOD RESIDENTIAL', kind: 'residential', minX: -288, maxX: -96, minZ: -224, maxZ: 26 },
  { name: 'SOUTHBAY COMMERCIAL', kind: 'commercial', minX: -96, maxX: 96, minZ: 96, maxZ: 166 },
  { name: 'SOUTHBAY COASTAL', kind: 'residential', minX: -96, maxX: 288, minZ: 222, maxZ: 296 },
  { name: 'SUNBELT SUBURBS', kind: 'suburbs', minX: -480, maxX: 480, minZ: -480, maxZ: 480 },
];

export function getDistrictAt(x: number, z: number): string {
  for (const d of DISTRICTS) {
    if (x >= d.minX && x <= d.maxX && z >= d.minZ && z <= d.maxZ) {
      return d.name;
    }
  }
  return 'SUNBELT SUBURBS';
}

export function getDistrictKindAt(x: number, z: number): DistrictKind {
  for (const d of DISTRICTS) {
    if (x >= d.minX && x <= d.maxX && z >= d.minZ && z <= d.maxZ) {
      return d.kind;
    }
  }
  return 'suburbs';
}

/**
 * Classifies each of the 11x11 interior city block slots ([-320..320]) into its district role.
 */
export function getBlockDistrictKind(bx: number, bz: number): DistrictKind {
  // Exact central parks
  if (bx === 0 && bz === 0) return 'park';
  if (bz === -256 && Math.abs(bx) <= 64) return 'park';
  if (bz === 192 && Math.abs(bx) <= 64) return 'park';

  // Outer suburbs ring on north/west/south/east edges
  if (bz <= -288 || bz >= 288 || bx <= -288 || bx >= 288) {
    // Keep SW corner (-320, 64..256) industrial freight edge
    if (bx === -320 && bz >= 64 && bz <= 256) return 'industrial';
    // Keep East boardwalk nightlife/commercial edge
    if (bx === 320 && bz >= 64 && bz <= 192) return 'nightlife';
    if (bx === 320 && bz >= -192 && bz <= 0) return 'commercial';
    return 'suburbs';
  }

  // Downtown Spine
  if (Math.abs(bx) <= 64 && bz <= -64 && bz >= -224) {
    return 'downtown';
  }

  // Southport Industrial quadrant
  if (bx <= -64 && bz >= 64 && bz <= 224) {
    return 'industrial';
  }
  if (bx <= -128 && bz === 256) {
    return 'industrial';
  }

  // Nightlife Neon Quarter (East/SE)
  if (bx >= 128 && bz >= 64 && bz <= 192) {
    if (bx === 128 && bz === 128) return 'commercial'; // Sunbelt Gas preserved
    return 'nightlife';
  }

  // Harborview & Civic Commercial (East & Center-South)
  if (bx >= 128 && bz >= -256 && bz <= 0) return 'commercial';
  if (bx === 64 && bz === 0) return 'commercial';
  if (bx >= 0 && bx <= 64 && (bz === 64 || bz === 128)) return 'commercial';
  if (bx === 0 && bz === 256) return 'commercial';

  // Oakwood Residential (West & NW + Southbay Residential)
  return 'residential';
}

export function createInitialBlueprint(): WorldBlueprint {
  return {
    worldHalfExtent: WORLD_HALF_EXTENT,
    miniMapRects: [],
    miniMapLandmarks: [],
    districts: DISTRICTS,
    npcAnchors: [],
    benchAnchors: [],
    vendingAnchors: [],
    spawnPoint: { x: 0, y: SIDEWALK_TOP_Y + 0.05, z: 19, yaw: 0 },
  };
}
