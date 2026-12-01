import * as THREE from 'three';
import type { PhysicsWorld } from '../physics/PhysicsWorld.ts';
import type { SurfaceType, WorldBlueprint } from '../core/Types.ts';
import { batchGroupMeshes } from './GeometryBatcher.ts';
import type { WorldTextures } from './TextureFactory.ts';
import {
  BLOCK_CENTERS,
  BLOCK_SIZE,
  ROAD_CENTERS,
  ROAD_TOP_Y,
  ROAD_WIDTH,
  SIDEWALK_TOP_Y,
  WORLD_HALF_EXTENT,
  createInitialBlueprint,
} from './WorldMapData.ts';

type FacadeKind = 'stucco' | 'brick' | 'glass' | 'industrial';

interface BuildingSpec {
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  facade: FacadeKind;
  roofColor: number;
  baseY?: number;
  hasParapet?: boolean;
  hasWaterTower?: boolean;
  hasHvac?: boolean;
  awningColor?: number;
}

export class CityBuilder {
  private scene: THREE.Scene;
  private physics: PhysicsWorld;
  private textures: WorldTextures;
  private blueprint: WorldBlueprint;
  private rootGroup = new THREE.Group();

  private materials: THREE.Material[] = [];
  private geometries: THREE.BufferGeometry[] = [];

  private facadeMaterials: Record<FacadeKind, THREE.MeshStandardMaterial>;
  private concreteMat: THREE.MeshStandardMaterial;
  private darkMetalMat: THREE.MeshStandardMaterial;
  private crateMat: THREE.MeshStandardMaterial;
  private barkMat: THREE.MeshStandardMaterial;
  private foliageMatA: THREE.MeshStandardMaterial;
  private foliageMatB: THREE.MeshStandardMaterial;
  private lampGlowMat: THREE.MeshStandardMaterial;
  private waterMat: THREE.MeshStandardMaterial;

  constructor(scene: THREE.Scene, physics: PhysicsWorld, textures: WorldTextures) {
    this.scene = scene;
    this.physics = physics;
    this.textures = textures;
    this.blueprint = createInitialBlueprint();

    this.facadeMaterials = {
      stucco: this.trackMat(
        new THREE.MeshStandardMaterial({ map: textures.stuccoFacade, roughness: 0.85 }),
      ),
      brick: this.trackMat(
        new THREE.MeshStandardMaterial({ map: textures.brickFacade, roughness: 0.88 }),
      ),
      glass: this.trackMat(
        new THREE.MeshStandardMaterial({
          map: textures.glassFacade,
          roughness: 0.28,
          metalness: 0.35,
        }),
      ),
      industrial: this.trackMat(
        new THREE.MeshStandardMaterial({
          map: textures.industrialFacade,
          roughness: 0.6,
          metalness: 0.4,
        }),
      ),
    };

    this.concreteMat = this.trackMat(
      new THREE.MeshStandardMaterial({ map: textures.concrete, roughness: 0.9 }),
    );
    this.darkMetalMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x2c323b, roughness: 0.55, metalness: 0.5 }),
    );
    this.crateMat = this.trackMat(
      new THREE.MeshStandardMaterial({ map: textures.woodCrate, roughness: 0.85 }),
    );
    this.barkMat = this.trackMat(
      new THREE.MeshStandardMaterial({ map: textures.bark, roughness: 0.92 }),
    );
    this.foliageMatA = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x3b6b33, roughness: 0.88 }),
    );
    this.foliageMatB = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x4b7d39, roughness: 0.86 }),
    );
    this.lampGlowMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffe4a8,
        emissive: 0xffb84d,
        emissiveIntensity: 0.9,
        roughness: 0.25,
      }),
    );
    this.waterMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x3587a4,
        roughness: 0.18,
        metalness: 0.15,
      }),
    );
  }

  private trackMat<T extends THREE.Material>(m: T): T {
    this.materials.push(m);
    return m;
  }

  private trackGeo<T extends THREE.BufferGeometry>(g: T): T {
    this.geometries.push(g);
    return g;
  }

  public build(): WorldBlueprint {
    this.buildTerrainAndBoundaries();
    this.buildRoadNetwork();
    this.buildBlocks();
    this.buildOuterCityLandmarks();

    const cityVertexMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.78,
        metalness: 0.12,
      }),
    );
    const mergedGeometries: THREE.BufferGeometry[] = [];
    batchGroupMeshes(this.rootGroup, {
      dedupVisualMaterials: true,
      freezeMatrices: true,
      cellSize: 150,
      mergeUntexturedOpaqueWithMat: cityVertexMat,
      outMergedGeometries: mergedGeometries,
    });
    for (const g of this.geometries) g.dispose();
    this.geometries = mergedGeometries;

    this.scene.add(this.rootGroup);
    return this.blueprint;
  }

  private addStaticBoxVisualAndCollider(
    id: string,
    x: number,
    yBottom: number,
    z: number,
    w: number,
    h: number,
    d: number,
    mat: THREE.Material,
    surface: SurfaceType,
    castShadow = false,
    receiveShadow = true,
  ): THREE.Mesh {
    const geo = this.trackGeo(new THREE.BoxGeometry(w, h, d));
    const mesh = new THREE.Mesh(geo, mat);
    const cy = yBottom + h / 2;
    mesh.position.set(x, cy, z);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = receiveShadow;
    this.rootGroup.add(mesh);

    this.physics.addStaticBox({
      id,
      centerX: x,
      centerY: cy,
      centerZ: z,
      halfX: w / 2,
      halfY: h / 2,
      halfZ: d / 2,
      surface,
    });
    return mesh;
  }

  private buildTerrainAndBoundaries(): void {
    const size = WORLD_HALF_EXTENT * 2;
    const groundMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: this.textures.grass,
        roughness: 0.96,
      }),
    );
    const groundGeo = this.trackGeo(new THREE.PlaneGeometry(size, size));
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = 0;
    ground.receiveShadow = true;
    this.rootGroup.add(ground);

    // Solid thick floor collider whose top sits at y = 0.0
    this.physics.addStaticBox({
      id: 'world-ground',
      centerX: 0,
      centerY: -1.5,
      centerZ: 0,
      halfX: WORLD_HALF_EXTENT + 20,
      halfY: 1.5,
      halfZ: WORLD_HALF_EXTENT + 20,
      surface: 'GRASS',
    });

    // Concrete perimeter retaining barriers around the 560m x 560m playable basin
    const wallOffset = WORLD_HALF_EXTENT - 4;
    const wallLen = WORLD_HALF_EXTENT * 2;
    const wallHeight = 3.2;
    const wallThick = 4;

    this.addStaticBoxVisualAndCollider(
      'border-north',
      0,
      0,
      -wallOffset,
      wallLen,
      wallHeight,
      wallThick,
      this.concreteMat,
      'PROP',
      true,
    );
    this.addStaticBoxVisualAndCollider(
      'border-south',
      0,
      0,
      wallOffset,
      wallLen,
      wallHeight,
      wallThick,
      this.concreteMat,
      'PROP',
      true,
    );
    this.addStaticBoxVisualAndCollider(
      'border-west',
      -wallOffset,
      0,
      0,
      wallThick,
      wallHeight,
      wallLen,
      this.concreteMat,
      'PROP',
      true,
    );
    this.addStaticBoxVisualAndCollider(
      'border-east',
      wallOffset,
      0,
      0,
      wallThick,
      wallHeight,
      wallLen,
      this.concreteMat,
      'PROP',
      true,
    );
  }

  private buildRoadNetwork(): void {
    const roadNsMat = this.trackMat(
      new THREE.MeshStandardMaterial({ map: this.textures.roadStripNS, roughness: 0.9 }),
    );
    const roadEwMat = this.trackMat(
      new THREE.MeshStandardMaterial({ map: this.textures.roadStripEW, roughness: 0.9 }),
    );
    const intersectionMat = this.trackMat(
      new THREE.MeshStandardMaterial({ map: this.textures.intersection, roughness: 0.88 }),
    );
    const asphaltMat = this.trackMat(
      new THREE.MeshStandardMaterial({ map: this.textures.asphalt, roughness: 0.92 }),
    );

    const roadThickness = 0.06;
    const roadBottom = ROAD_TOP_Y - roadThickness;

    // 1. Intersections at each ROAD_CENTERS pair
    for (const rx of ROAD_CENTERS) {
      for (const rz of ROAD_CENTERS) {
        this.addStaticBoxVisualAndCollider(
          `inter-${rx}-${rz}`,
          rx,
          roadBottom,
          rz,
          ROAD_WIDTH,
          roadThickness,
          ROAD_WIDTH,
          intersectionMat,
          'ASPHALT',
          false,
          true,
        );
        this.blueprint.miniMapRects.push({
          x: rx,
          z: rz,
          width: ROAD_WIDTH,
          depth: ROAD_WIDTH,
          kind: 'road',
        });
      }
    }

    // 2. Road segments between intersections + outer extensions out to +-168
    const spans: Array<[number, number]> = [
      [-168, -104],
      [-88, -40],
      [-24, 24],
      [40, 88],
      [104, 168],
    ];

    for (const rx of ROAD_CENTERS) {
      for (const [z0, z1] of spans) {
        const len = z1 - z0;
        const cz = (z0 + z1) / 2;
        this.addStaticBoxVisualAndCollider(
          `road-ns-${rx}-${cz}`,
          rx,
          roadBottom,
          cz,
          ROAD_WIDTH,
          roadThickness,
          len,
          roadNsMat,
          'ASPHALT',
        );
        this.blueprint.miniMapRects.push({
          x: rx,
          z: cz,
          width: ROAD_WIDTH,
          depth: len,
          kind: 'road',
        });
      }
    }

    for (const rz of ROAD_CENTERS) {
      for (const [x0, x1] of spans) {
        const len = x1 - x0;
        const cx = (x0 + x1) / 2;
        this.addStaticBoxVisualAndCollider(
          `road-ew-${cx}-${rz}`,
          cx,
          roadBottom,
          rz,
          len,
          roadThickness,
          ROAD_WIDTH,
          roadEwMat,
          'ASPHALT',
        );
        this.blueprint.miniMapRects.push({
          x: cx,
          z: rz,
          width: len,
          depth: ROAD_WIDTH,
          kind: 'road',
        });
      }
    }

    // 3. Outer beltway perimeter loop at +-160
    const beltCoords = [-160, 160];
    for (const bx of beltCoords) {
      this.addStaticBoxVisualAndCollider(
        `belt-ns-${bx}`,
        bx,
        roadBottom,
        0,
        ROAD_WIDTH,
        roadThickness,
        336,
        asphaltMat,
        'ASPHALT',
      );
      this.blueprint.miniMapRects.push({
        x: bx,
        z: 0,
        width: ROAD_WIDTH,
        depth: 336,
        kind: 'road',
      });
    }
    for (const bz of beltCoords) {
      this.addStaticBoxVisualAndCollider(
        `belt-ew-${bz}`,
        0,
        roadBottom,
        bz,
        304,
        roadThickness,
        ROAD_WIDTH,
        asphaltMat,
        'ASPHALT',
      );
      this.blueprint.miniMapRects.push({
        x: 0,
        z: bz,
        width: 304,
        depth: ROAD_WIDTH,
        kind: 'road',
      });
    }

    // Add intersection traffic poles & corner streetlights
    for (const rx of ROAD_CENTERS) {
      for (const rz of ROAD_CENTERS) {
        this.placeStreetLight(rx - 9.2, rz - 9.2, Math.PI * 0.25);
        this.placeStreetLight(rx + 9.2, rz + 9.2, -Math.PI * 0.75);
      }
    }

    // Outer beltway intersections & roadside hydrants / bus shelters
    for (const [hx, hz] of [
      [-22.2, 22.2],
      [22.2, -22.2],
      [41.8, 22.2],
      [-41.8, -22.2],
      [-22.2, 86.2],
      [22.2, 86.2],
    ]) {
      this.placeFireHydrant(hx, hz, SIDEWALK_TOP_Y);
    }

    this.placeBusShelter(-4.5, 22.5, 0, SIDEWALK_TOP_Y);
    this.placeBusShelter(4.5, -41.5, Math.PI, SIDEWALK_TOP_Y);
  }

  private buildBlocks(): void {
    const sidewalkMat = this.trackMat(
      new THREE.MeshStandardMaterial({ map: this.textures.sidewalk, roughness: 0.9 }),
    );
    const grassMat = this.trackMat(
      new THREE.MeshStandardMaterial({ map: this.textures.grass, roughness: 0.95 }),
    );
    const plazaMat = this.trackMat(
      new THREE.MeshStandardMaterial({ map: this.textures.plaza, roughness: 0.85 }),
    );
    const asphaltMat = this.trackMat(
      new THREE.MeshStandardMaterial({ map: this.textures.asphalt, roughness: 0.92 }),
    );

    // Build each of the 9 central 48m x 48m city blocks
    for (const bx of BLOCK_CENTERS) {
      for (const bz of BLOCK_CENTERS) {
        if (bx === 0 && bz === 0) {
          this.buildSunviewParkBlock(sidewalkMat, grassMat, plazaMat);
          continue;
        }

        // Raised concrete sidewalk pad
        this.addStaticBoxVisualAndCollider(
          `sidewalk-${bx}-${bz}`,
          bx,
          0,
          bz,
          BLOCK_SIZE,
          SIDEWALK_TOP_Y,
          BLOCK_SIZE,
          sidewalkMat,
          'SIDEWALK',
          false,
          true,
        );
        this.blueprint.miniMapRects.push({
          x: bx,
          z: bz,
          width: BLOCK_SIZE,
          depth: BLOCK_SIZE,
          kind: 'block',
        });

        this.populateCityBlock(bx, bz, asphaltMat);
      }
    }
  }

  private buildSunviewParkBlock(
    sidewalkMat: THREE.MeshStandardMaterial,
    grassMat: THREE.MeshStandardMaterial,
    plazaMat: THREE.MeshStandardMaterial,
  ): void {
    // Outer sidewalk apron
    this.addStaticBoxVisualAndCollider(
      'park-sidewalk',
      0,
      0,
      0,
      BLOCK_SIZE,
      SIDEWALK_TOP_Y,
      BLOCK_SIZE,
      sidewalkMat,
      'SIDEWALK',
    );
    this.blueprint.miniMapRects.push({
      x: 0,
      z: 0,
      width: BLOCK_SIZE,
      depth: BLOCK_SIZE,
      kind: 'park',
    });

    // Raised park turf quadrants leaving cross walkways & plaza clear (no z-fighting)
    const quadSize = 11;
    const quadOffsets = [-15, 15];
    for (const qx of quadOffsets) {
      for (const qz of quadOffsets) {
        this.addStaticBoxVisualAndCollider(
          `park-turf-${qx}-${qz}`,
          qx,
          SIDEWALK_TOP_Y,
          qz,
          quadSize,
          0.08,
          quadSize,
          grassMat,
          'GRASS',
        );
      }
    }

    // Central sandstone plaza ([-8.5, 8.5], 1m paved gap to turf at [9.5, 20.5])
    this.addStaticBoxVisualAndCollider(
      'park-plaza',
      0,
      SIDEWALK_TOP_Y,
      0,
      17,
      0.08,
      17,
      plazaMat,
      'PLAZA',
    );
    this.blueprint.miniMapRects.push({
      x: 0,
      z: 0,
      width: 17,
      depth: 17,
      kind: 'plaza',
    });

    // Jumpable fountain steps & centerpiece
    this.addStaticBoxVisualAndCollider(
      'fountain-step-1',
      0,
      SIDEWALK_TOP_Y + 0.08,
      0,
      9.4,
      0.34,
      9.4,
      this.concreteMat,
      'PLAZA',
      true,
    );
    this.addStaticBoxVisualAndCollider(
      'fountain-basin-rim',
      0,
      SIDEWALK_TOP_Y + 0.42,
      0,
      6.8,
      0.45,
      6.8,
      this.concreteMat,
      'PLAZA',
      true,
    );

    // Water surface visual inside fountain
    const waterMesh = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(5.6, 0.12, 5.6)),
      this.waterMat,
    );
    waterMesh.position.set(0, SIDEWALK_TOP_Y + 0.85, 0);
    this.rootGroup.add(waterMesh);

    this.addStaticBoxVisualAndCollider(
      'fountain-spire',
      0,
      SIDEWALK_TOP_Y + 0.85,
      0,
      1.6,
      1.35,
      1.6,
      this.concreteMat,
      'PLAZA',
      true,
    );
    const upperBowl = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(1.5, 0.9, 0.45, 8)),
      this.concreteMat,
    );
    upperBowl.position.set(0, SIDEWALK_TOP_Y + 2.4, 0);
    upperBowl.castShadow = true;
    this.rootGroup.add(upperBowl);
    const finial = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.18, 0.34, 0.85, 8)),
      this.waterMat,
    );
    finial.position.set(0, SIDEWALK_TOP_Y + 2.95, 0);
    this.rootGroup.add(finial);

    // Park trees, benches & jumpable low stone bollards
    const treeCoords: Array<[number, number]> = [
      [-17, -17],
      [17, -17],
      [-17, 17],
      [17, 17],
      [-12, -12],
      [12, 12],
    ];
    for (const [tx, tz] of treeCoords) {
      this.placeTree(tx, tz, SIDEWALK_TOP_Y + 0.08, (Math.abs(tx + tz) % 3) * 0.15 + 0.95);
    }

    this.placeBench(0, -11.5, 0, SIDEWALK_TOP_Y);
    this.placeBench(-11.5, 0, Math.PI / 2, SIDEWALK_TOP_Y);
    this.placeBench(11.5, 0, -Math.PI / 2, SIDEWALK_TOP_Y);

    // Decorative corner plaza bollards (great for jump testing near spawn)
    for (const bx of [-7.5, 7.5]) {
      for (const bz of [-7.5, 7.5]) {
        this.addStaticBoxVisualAndCollider(
          `plaza-bollard-${bx}-${bz}`,
          bx,
          SIDEWALK_TOP_Y + 0.08,
          bz,
          0.75,
          0.75,
          0.75,
          this.concreteMat,
          'PROP',
          true,
        );
      }
    }
  }

  private populateCityBlock(
    bx: number,
    bz: number,
    asphaltMat: THREE.MeshStandardMaterial,
  ): void {
    // NW (-64, -64): Sunview Apartments
    if (bx === -64 && bz === -64) {
      this.buildStructuredBuilding({
        x: bx - 8,
        z: bz - 7,
        w: 22,
        d: 24,
        h: 18,
        facade: 'stucco',
        roofColor: 0x6f6253,
        hasParapet: true,
        hasWaterTower: true,
        awningColor: 0x9c3f2e,
      });
      this.buildStructuredBuilding({
        x: bx + 11,
        z: bz + 8,
        w: 16,
        d: 20,
        h: 12,
        facade: 'brick',
        roofColor: 0x514944,
        hasParapet: true,
        hasHvac: true,
      });
      this.placeCrateCluster(bx - 12, bz + 12, SIDEWALK_TOP_Y);
      this.placeTree(bx + 16, bz - 16, SIDEWALK_TOP_Y, 1.1);
      return;
    }

    // N (0, -64): Downtown Glass Tower & Podium
    if (bx === 0 && bz === -64) {
      // Podium base
      this.buildStructuredBuilding({
        x: bx,
        z: bz - 2,
        w: 32,
        d: 28,
        h: 7.5,
        facade: 'stucco',
        roofColor: 0x62676d,
        hasParapet: true,
      });
      // Upper glass tower setback
      this.buildStructuredBuilding({
        x: bx,
        z: bz - 2,
        w: 20,
        d: 18,
        h: 26,
        baseY: SIDEWALK_TOP_Y + 7.5,
        facade: 'glass',
        roofColor: 0x2c3842,
        hasParapet: true,
        hasHvac: true,
      });
      // Front concrete steps & planters on south side facing park
      this.addStaticBoxVisualAndCollider(
        'tower-step-1',
        bx,
        SIDEWALK_TOP_Y,
        bz + 14.5,
        14,
        0.35,
        5,
        this.concreteMat,
        'PLAZA',
        true,
      );
      this.placeTree(bx - 16, bz + 17, SIDEWALK_TOP_Y, 1.0);
      this.placeTree(bx + 16, bz + 17, SIDEWALK_TOP_Y, 1.0);
      return;
    }

    // NE (64, -64): Pacific Brick Lofts + Alley
    if (bx === 64 && bz === -64) {
      this.buildStructuredBuilding({
        x: bx - 11,
        z: bz,
        w: 16,
        d: 34,
        h: 15,
        facade: 'brick',
        roofColor: 0x4c433e,
        hasParapet: true,
        hasWaterTower: true,
        awningColor: 0x2f6048,
      });
      this.buildStructuredBuilding({
        x: bx + 11,
        z: bz + 2,
        w: 16,
        d: 30,
        h: 19,
        facade: 'stucco',
        roofColor: 0x695d4f,
        hasParapet: true,
        hasHvac: true,
      });
      // Alley crates & dumpster between the two buildings (x = 64)
      this.placeDumpster(bx, bz - 8, SIDEWALK_TOP_Y);
      this.placeCrateCluster(bx, bz + 7, SIDEWALK_TOP_Y);
      return;
    }

    // W (-64, 0): Midtown Motel & Courtyard Parking
    if (bx === -64 && bz === 0) {
      // Courtyard asphalt pad
      this.addStaticBoxVisualAndCollider(
        'motel-lot',
        bx + 4,
        SIDEWALK_TOP_Y,
        bz + 4,
        28,
        0.04,
        28,
        asphaltMat,
        'ASPHALT',
      );
      this.buildStructuredBuilding({
        x: bx - 12,
        z: bz,
        w: 12,
        d: 36,
        h: 8.5,
        facade: 'stucco',
        roofColor: 0x7c5a44,
        hasParapet: true,
        awningColor: 0xd18c34,
      });
      this.buildStructuredBuilding({
        x: bx + 6,
        z: bz - 13,
        w: 24,
        d: 11,
        h: 8.5,
        facade: 'stucco',
        roofColor: 0x7c5a44,
        hasParapet: true,
      });
      this.placeBillboard(bx + 15, bz + 15, SIDEWALK_TOP_Y, -Math.PI * 0.25);
      this.placeBench(bx + 16, bz + 2, -Math.PI / 2, SIDEWALK_TOP_Y);
      return;
    }

    // E (64, 0): Civic Arcade & Walkable Garage Ramp
    if (bx === 64 && bz === 0) {
      this.buildStructuredBuilding({
        x: bx + 8,
        z: bz - 4,
        w: 22,
        d: 30,
        h: 16,
        facade: 'glass',
        roofColor: 0x3b444d,
        hasParapet: true,
        hasHvac: true,
      });
      // Walkable 2.0m concrete terrace & staircase leading up onto it from South to North
      this.addStaticBoxVisualAndCollider(
        'civic-deck-upper',
        bx - 12,
        SIDEWALK_TOP_Y,
        bz - 8,
        14,
        2.0,
        16,
        this.concreteMat,
        'PLAZA',
        true,
      );
      const stepCount = 10;
      for (let i = 0; i < stepCount; i++) {
        const stepH = ((i + 1) / stepCount) * 2.0;
        const stepZ = bz + 0.55 + (stepCount - 1 - i) * 1.1;
        this.addStaticBoxVisualAndCollider(
          `civic-step-${i}`,
          bx - 12,
          SIDEWALK_TOP_Y,
          stepZ,
          7,
          stepH,
          1.1,
          this.concreteMat,
          'PLAZA',
          true,
        );
      }
      this.placeCrateCluster(bx - 12, bz - 8, SIDEWALK_TOP_Y + 2.0);
      return;
    }

    // SW (-64, 64): Southport Industrial Warehouse & Loading Dock
    if (bx === -64 && bz === 64) {
      this.buildStructuredBuilding({
        x: bx - 4,
        z: bz - 5,
        w: 30,
        d: 24,
        h: 12,
        facade: 'industrial',
        roofColor: 0x4b5158,
        hasHvac: true,
      });
      // Jumpable concrete loading dock + stairs + crates
      this.addStaticBoxVisualAndCollider(
        'loading-dock',
        bx - 4,
        SIDEWALK_TOP_Y,
        bz + 10,
        24,
        1.0,
        6,
        this.concreteMat,
        'PLAZA',
        true,
      );
      this.addStaticBoxVisualAndCollider(
        'loading-dock-step',
        bx + 10.5,
        SIDEWALK_TOP_Y,
        bz + 10,
        5,
        0.5,
        4,
        this.concreteMat,
        'PLAZA',
        true,
      );
      this.placeCrateCluster(bx - 10, bz + 16, SIDEWALK_TOP_Y);
      this.placeDumpster(bx + 15, bz - 12, SIDEWALK_TOP_Y);
      return;
    }

    // S (0, 64): Commerce Corner Twin Storefronts
    if (bx === 0 && bz === 64) {
      this.buildStructuredBuilding({
        x: bx - 12,
        z: bz,
        w: 16,
        d: 32,
        h: 11,
        facade: 'brick',
        roofColor: 0x4c403c,
        hasParapet: true,
        awningColor: 0x2e5e8a,
      });
      this.buildStructuredBuilding({
        x: bx + 12,
        z: bz,
        w: 16,
        d: 32,
        h: 15,
        facade: 'stucco',
        roofColor: 0x6f6152,
        hasParapet: true,
        hasWaterTower: true,
        awningColor: 0xb24a32,
      });
      // Pedestrian arcade plaza down the middle (x = 0)
      this.placeBench(bx, bz - 8, 0, SIDEWALK_TOP_Y);
      this.placeBench(bx, bz + 8, Math.PI, SIDEWALK_TOP_Y);
      this.placeTree(bx, bz, SIDEWALK_TOP_Y, 1.15);
      return;
    }

    // SE (64, 64): Palm Grove Court & Concrete Skate/Parkour Plaza
    this.buildStructuredBuilding({
      x: bx + 9,
      z: bz - 9,
      w: 20,
      d: 18,
      h: 8,
      facade: 'stucco',
      roofColor: 0x80604c,
      hasParapet: true,
      awningColor: 0x3b7250,
    });
    this.buildStructuredBuilding({
      x: bx - 10,
      z: bz + 10,
      w: 18,
      d: 16,
      h: 9.5,
      facade: 'brick',
      roofColor: 0x56463f,
      hasParapet: true,
    });
    // Jumpable courtyard concrete ledges
    this.addStaticBoxVisualAndCollider(
      'court-ledge-1',
      bx - 10,
      SIDEWALK_TOP_Y,
      bz - 10,
      8,
      0.7,
      2.2,
      this.concreteMat,
      'PLAZA',
      true,
    );
    this.addStaticBoxVisualAndCollider(
      'court-ledge-2',
      bx + 10,
      SIDEWALK_TOP_Y,
      bz + 10,
      2.2,
      0.9,
      8,
      this.concreteMat,
      'PLAZA',
      true,
    );
    this.placeTree(bx - 16, bz - 16, SIDEWALK_TOP_Y, 1.2);
    this.placeTree(bx + 16, bz + 16, SIDEWALK_TOP_Y, 1.1);
  }

  private buildOuterCityLandmarks(): void {
    // Outer ring blocks at +-128 around the central district to frame the skyline
    const outerSpecs: BuildingSpec[] = [
      { x: -128, z: -64, w: 28, d: 34, h: 14, facade: 'industrial', roofColor: 0x4b5158, hasHvac: true },
      { x: -128, z: 0, w: 24, d: 32, h: 17, facade: 'stucco', roofColor: 0x6a5c4e, hasParapet: true },
      { x: -128, z: 64, w: 30, d: 30, h: 11, facade: 'industrial', roofColor: 0x494f55 },
      { x: 128, z: -64, w: 26, d: 32, h: 21, facade: 'glass', roofColor: 0x2e3942, hasParapet: true },
      { x: 128, z: 0, w: 28, d: 30, h: 13, facade: 'brick', roofColor: 0x52453e, hasParapet: true },
      { x: 128, z: 64, w: 26, d: 28, h: 16, facade: 'stucco', roofColor: 0x726152, hasWaterTower: true },
      { x: -64, z: -128, w: 34, d: 24, h: 20, facade: 'brick', roofColor: 0x4d423c, hasParapet: true },
      { x: 0, z: -128, w: 32, d: 26, h: 28, facade: 'glass', roofColor: 0x29343d, hasParapet: true, hasHvac: true },
      { x: 64, z: -128, w: 30, d: 24, h: 15, facade: 'stucco', roofColor: 0x6e6050, hasParapet: true },
      { x: -64, z: 128, w: 32, d: 24, h: 12, facade: 'industrial', roofColor: 0x484f56 },
      { x: 0, z: 128, w: 28, d: 24, h: 14, facade: 'stucco', roofColor: 0x6f5f4e, hasParapet: true },
      { x: 64, z: 128, w: 30, d: 24, h: 10, facade: 'brick', roofColor: 0x55473e, hasParapet: true },
    ];

    const sidewalkMat = this.trackMat(
      new THREE.MeshStandardMaterial({ map: this.textures.sidewalk, roughness: 0.9 }),
    );

    for (const spec of outerSpecs) {
      this.addStaticBoxVisualAndCollider(
        `outer-pad-${spec.x}-${spec.z}`,
        spec.x,
        0,
        spec.z,
        spec.w + 10,
        SIDEWALK_TOP_Y,
        spec.d + 10,
        sidewalkMat,
        'SIDEWALK',
      );
      this.blueprint.miniMapRects.push({
        x: spec.x,
        z: spec.z,
        width: spec.w + 10,
        depth: spec.d + 10,
        kind: 'block',
      });
      this.buildStructuredBuilding(spec);
    }

    // Perimeter trees out in the open Sunbelt basin (between 175m and 255m)
    const outerTrees: Array<[number, number, number]> = [
      [-190, -180, 1.3],
      [-130, -210, 1.15],
      [0, -205, 1.35],
      [140, -195, 1.2],
      [205, -150, 1.25],
      [210, 0, 1.3],
      [195, 185, 1.2],
      [80, 210, 1.1],
      [-75, 205, 1.35],
      [-195, 185, 1.2],
      [-215, 30, 1.25],
      [-205, -90, 1.1],
    ];
    for (const [tx, tz, scale] of outerTrees) {
      this.placeTree(tx, tz, 0, scale);
    }

    this.buildDrivingHubs(sidewalkMat);
  }

  private buildDrivingHubs(sidewalkMat: THREE.MeshStandardMaterial): void {
    const asphaltMat = this.trackMat(
      new THREE.MeshStandardMaterial({ map: this.textures.asphalt, roughness: 0.92 }),
    );
    const canopyMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xe38f29, roughness: 0.45 }),
    );
    const pumpMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xd93829, roughness: 0.5 }),
    );

    // 1. Sunbelt Gas & Service Station (128, 128)
    this.addStaticBoxVisualAndCollider('gas-pad', 128, 0, 128, 48, SIDEWALK_TOP_Y, 48, asphaltMat, 'ASPHALT');
    this.blueprint.miniMapRects.push({ x: 128, z: 128, width: 48, depth: 48, kind: 'block' });
    this.buildStructuredBuilding({
      x: 140,
      z: 114,
      w: 18,
      d: 14,
      h: 5.5,
      facade: 'stucco',
      roofColor: 0x5c4f45,
      hasParapet: true,
      awningColor: 0xd95826,
    });
    // Gas station overhead canopy & 2 fuel pump islands at x=120
    const canopyRoof = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(12, 0.75, 18)),
      canopyMat,
    );
    canopyRoof.position.set(120, SIDEWALK_TOP_Y + 4.4, 128);
    canopyRoof.castShadow = true;
    this.rootGroup.add(canopyRoof);
    for (const pz of [122, 134]) {
      this.addStaticBoxVisualAndCollider(
        `gas-pillar-${pz}`,
        120,
        SIDEWALK_TOP_Y,
        pz,
        0.55,
        4.1,
        0.55,
        this.concreteMat,
        'PROP',
        true,
      );
      this.addStaticBoxVisualAndCollider(
        `gas-pump-${pz}`,
        120,
        SIDEWALK_TOP_Y,
        pz + 1.4,
        1.1,
        1.55,
        0.85,
        pumpMat,
        'PROP',
        true,
      );
    }

    // 2. Northgate Parking Plaza (-128, -128)
    this.addStaticBoxVisualAndCollider('northgate-pad', -128, 0, -128, 48, SIDEWALK_TOP_Y, 48, asphaltMat, 'ASPHALT');
    this.blueprint.miniMapRects.push({ x: -128, z: -128, width: 48, depth: 48, kind: 'block' });
    this.buildStructuredBuilding({
      x: -144,
      z: -142,
      w: 7,
      d: 7,
      h: 3.6,
      facade: 'glass',
      roofColor: 0x2e3942,
    });
    // Painted parking lines (visual only, flush above asphalt)
    const lineMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xe6c85c, roughness: 0.8 }),
    );
    for (const px of [-140, -133, -126, -119]) {
      const stripe = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.18, 0.02, 5.5)), lineMat);
      stripe.position.set(px, SIDEWALK_TOP_Y + 0.015, -120);
      this.rootGroup.add(stripe);
    }
    this.placeTree(-146, -110, SIDEWALK_TOP_Y, 1.05);
    this.placeTree(-110, -146, SIDEWALK_TOP_Y, 1.05);

    // 3. Harborview Auto Lot (128, -128)
    this.addStaticBoxVisualAndCollider('harbor-pad', 128, 0, -128, 48, SIDEWALK_TOP_Y, 48, sidewalkMat, 'SIDEWALK');
    this.blueprint.miniMapRects.push({ x: 128, z: -128, width: 48, depth: 48, kind: 'block' });
    this.buildStructuredBuilding({
      x: 128,
      z: -142,
      w: 30,
      d: 12,
      h: 7.0,
      facade: 'glass',
      roofColor: 0x333c44,
      hasParapet: true,
      awningColor: 0x366da8,
    });

    // 4. Southport Truck Depot (-128, 128)
    this.addStaticBoxVisualAndCollider('depot-pad', -128, 0, 128, 48, SIDEWALK_TOP_Y, 48, asphaltMat, 'ASPHALT');
    this.blueprint.miniMapRects.push({ x: -128, z: 128, width: 48, depth: 48, kind: 'block' });
    this.buildStructuredBuilding({
      x: -136,
      z: 140,
      w: 22,
      d: 14,
      h: 8.5,
      facade: 'industrial',
      roofColor: 0x454a50,
      hasHvac: true,
    });
    this.placeCrateCluster(-114, 140, SIDEWALK_TOP_Y);
    this.placeDumpster(-144, 114, SIDEWALK_TOP_Y);
  }

  private placeFireHydrant(x: number, z: number, groundY: number): void {
    const hydrantMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xc92c24, roughness: 0.45 }),
    );
    const body = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.16, 0.19, 0.72, 8)),
      hydrantMat,
    );
    body.position.set(x, groundY + 0.36, z);
    body.castShadow = true;
    this.rootGroup.add(body);

    const cap = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.1, 0.18, 0.16, 8)),
      this.darkMetalMat,
    );
    cap.position.set(x, groundY + 0.78, z);
    this.rootGroup.add(cap);

    this.physics.addStaticCylinder({
      id: `hydrant-${x}-${z}`,
      centerX: x,
      centerY: groundY + 0.4,
      centerZ: z,
      radius: 0.24,
      halfHeight: 0.4,
      surface: 'PROP',
    });
  }

  private placeBusShelter(x: number, z: number, yaw: number, groundY: number): void {
    const group = new THREE.Group();
    group.position.set(x, groundY, z);
    group.rotation.y = yaw;

    const glassMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x5c89a6, roughness: 0.2, transparent: true, opacity: 0.55 }),
    );
    const roof = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(3.8, 0.15, 1.5)), this.darkMetalMat);
    roof.position.set(0, 2.35, 0);
    roof.castShadow = true;
    group.add(roof);

    const back = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(3.6, 2.2, 0.08)), glassMat);
    back.position.set(0, 1.2, -0.58);
    group.add(back);

    for (const px of [-1.7, 1.7]) {
      const post = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.1, 2.35, 0.1)), this.darkMetalMat);
      post.position.set(px, 1.18, -0.58);
      group.add(post);
    }

    this.rootGroup.add(group);
    this.physics.addStaticBox({
      id: `shelter-${x}-${z}`,
      centerX: x,
      centerY: groundY + 1.2,
      centerZ: z,
      halfX: 1.9,
      halfY: 1.2,
      halfZ: 0.65,
      surface: 'PROP',
    });
  }

  private buildStructuredBuilding(spec: BuildingSpec): void {
    const baseY = spec.baseY ?? SIDEWALK_TOP_Y;
    const facadeMat = this.facadeMaterials[spec.facade];

    this.addStaticBoxVisualAndCollider(
      `bldg-${spec.x}-${spec.z}-${Math.round(baseY)}`,
      spec.x,
      baseY,
      spec.z,
      spec.w,
      spec.h,
      spec.d,
      facadeMat,
      'PROP',
      true,
      true,
    );

    this.blueprint.miniMapRects.push({
      x: spec.x,
      z: spec.z,
      width: spec.w,
      depth: spec.d,
      kind: 'building',
    });

    const roofY = baseY + spec.h;
    const roofMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: spec.roofColor, roughness: 0.9 }),
    );

    // Roof cap slab
    const roofCap = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(spec.w + 0.35, 0.45, spec.d + 0.35)),
      roofMat,
    );
    roofCap.position.set(spec.x, roofY + 0.12, spec.z);
    roofCap.castShadow = true;
    roofCap.receiveShadow = true;
    this.rootGroup.add(roofCap);

    if (spec.hasParapet) {
      const parapet = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(spec.w + 0.5, 0.75, spec.d + 0.5)),
        this.concreteMat,
      );
      parapet.position.set(spec.x, roofY + 0.35, spec.z);
      parapet.castShadow = true;
      this.rootGroup.add(parapet);
    }

    if (spec.hasHvac) {
      const hvac = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(3.2, 1.5, 2.4)),
        this.darkMetalMat,
      );
      hvac.position.set(spec.x - spec.w * 0.2, roofY + 1.15, spec.z + spec.d * 0.15);
      hvac.castShadow = true;
      this.rootGroup.add(hvac);
    }

    if (spec.hasWaterTower) {
      const towerBaseX = spec.x + spec.w * 0.22;
      const towerBaseZ = spec.z - spec.d * 0.2;
      const legs = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(1.1, 1.4, 2.0, 6)),
        this.darkMetalMat,
      );
      legs.position.set(towerBaseX, roofY + 1.4, towerBaseZ);
      legs.castShadow = true;
      this.rootGroup.add(legs);

      const tank = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(1.4, 1.4, 2.5, 10)),
        this.crateMat,
      );
      tank.position.set(towerBaseX, roofY + 3.5, towerBaseZ);
      tank.castShadow = true;
      this.rootGroup.add(tank);

      const cone = new THREE.Mesh(
        this.trackGeo(new THREE.ConeGeometry(1.55, 1.0, 10)),
        this.darkMetalMat,
      );
      cone.position.set(towerBaseX, roofY + 5.2, towerBaseZ);
      this.rootGroup.add(cone);
    }

    if (spec.awningColor !== undefined) {
      const awningMat = this.trackMat(
        new THREE.MeshStandardMaterial({ color: spec.awningColor, roughness: 0.75 }),
      );
      const awning = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(spec.w * 0.6, 0.35, 2.0)),
        awningMat,
      );
      awning.position.set(spec.x, baseY + 3.4, spec.z + spec.d / 2 + 0.9);
      awning.rotation.x = 0.18;
      awning.castShadow = true;
      this.rootGroup.add(awning);
    }
  }

  private placeTree(x: number, z: number, groundY: number, scale = 1.0): void {
    const trunkH = 3.2 * scale;
    const trunkR = 0.28 * scale;

    const trunk = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(trunkR * 0.75, trunkR, trunkH, 7)),
      this.barkMat,
    );
    trunk.position.set(x, groundY + trunkH / 2, z);
    trunk.castShadow = true;
    trunk.receiveShadow = true;
    this.rootGroup.add(trunk);

    const canopy1 = new THREE.Mesh(
      this.trackGeo(new THREE.DodecahedronGeometry(1.9 * scale, 0)),
      this.foliageMatA,
    );
    canopy1.position.set(x, groundY + trunkH + 1.1 * scale, z);
    canopy1.castShadow = true;
    this.rootGroup.add(canopy1);

    const canopy2 = new THREE.Mesh(
      this.trackGeo(new THREE.DodecahedronGeometry(1.35 * scale, 0)),
      this.foliageMatB,
    );
    canopy2.position.set(x + 0.55 * scale, groundY + trunkH + 2.0 * scale, z - 0.35 * scale);
    canopy2.castShadow = true;
    this.rootGroup.add(canopy2);

    this.physics.addStaticCylinder({
      id: `tree-${x}-${z}`,
      centerX: x,
      centerY: groundY + trunkH / 2,
      centerZ: z,
      radius: trunkR * 1.25,
      halfHeight: trunkH / 2,
      surface: 'PROP',
    });
  }

  private placeStreetLight(x: number, z: number, yaw: number): void {
    const group = new THREE.Group();
    group.position.set(x, SIDEWALK_TOP_Y, z);
    group.rotation.y = yaw;

    const poleH = 6.2;
    const pole = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.1, 0.16, poleH, 8)),
      this.darkMetalMat,
    );
    pole.position.y = poleH / 2;
    pole.castShadow = true;
    group.add(pole);

    const arm = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.14, 0.14, 1.8)),
      this.darkMetalMat,
    );
    arm.position.set(0, poleH - 0.1, 0.85);
    group.add(arm);

    const bulb = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.32, 0.14, 0.55)),
      this.lampGlowMat,
    );
    bulb.position.set(0, poleH - 0.2, 1.65);
    group.add(bulb);

    this.rootGroup.add(group);

    this.physics.addStaticCylinder({
      id: `lamp-${x}-${z}`,
      centerX: x,
      centerY: SIDEWALK_TOP_Y + poleH / 2,
      centerZ: z,
      radius: 0.22,
      halfHeight: poleH / 2,
      surface: 'PROP',
    });
  }

  private placeBench(x: number, z: number, yaw: number, groundY: number): void {
    const benchGroup = new THREE.Group();
    benchGroup.position.set(x, groundY, z);
    benchGroup.rotation.y = yaw;

    const seat = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(2.2, 0.14, 0.65)),
      this.crateMat,
    );
    seat.position.set(0, 0.48, 0);
    seat.castShadow = true;
    benchGroup.add(seat);

    const back = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(2.2, 0.55, 0.12)),
      this.crateMat,
    );
    back.position.set(0, 0.82, -0.26);
    back.castShadow = true;
    benchGroup.add(back);

    for (const lx of [-0.9, 0.9]) {
      const leg = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(0.14, 0.48, 0.58)),
        this.darkMetalMat,
      );
      leg.position.set(lx, 0.24, 0);
      benchGroup.add(leg);
    }

    this.rootGroup.add(benchGroup);

    const isRotated = Math.abs(Math.sin(yaw)) > 0.7;
    this.physics.addStaticBox({
      id: `bench-${x}-${z}`,
      centerX: x,
      centerY: groundY + 0.45,
      centerZ: z,
      halfX: isRotated ? 0.4 : 1.15,
      halfY: 0.45,
      halfZ: isRotated ? 1.15 : 0.4,
      surface: 'PROP',
    });
  }

  private placeCrateCluster(x: number, z: number, groundY: number): void {
    this.addStaticBoxVisualAndCollider(
      `crate-a-${x}-${z}`,
      x - 0.8,
      groundY,
      z,
      1.3,
      1.2,
      1.3,
      this.crateMat,
      'PROP',
      true,
    );
    this.addStaticBoxVisualAndCollider(
      `crate-b-${x}-${z}`,
      x + 0.65,
      groundY,
      z + 0.2,
      1.1,
      0.95,
      1.1,
      this.crateMat,
      'PROP',
      true,
    );
    this.addStaticBoxVisualAndCollider(
      `crate-c-${x}-${z}`,
      x - 0.65,
      groundY + 1.2,
      z,
      1.0,
      0.95,
      1.0,
      this.crateMat,
      'PROP',
      true,
    );
  }

  private placeDumpster(x: number, z: number, groundY: number): void {
    const greenMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x2c523b, roughness: 0.7 }),
    );
    this.addStaticBoxVisualAndCollider(
      `dumpster-${x}-${z}`,
      x,
      groundY,
      z,
      2.6,
      1.45,
      1.6,
      greenMat,
      'PROP',
      true,
    );
  }

  private placeBillboard(x: number, z: number, groundY: number, yaw: number): void {
    const group = new THREE.Group();
    group.position.set(x, groundY, z);
    group.rotation.y = yaw;

    const post = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.28, 0.35, 6.2, 8)),
      this.darkMetalMat,
    );
    post.position.y = 3.1;
    post.castShadow = true;
    group.add(post);

    const boardMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xebac38, roughness: 0.6 }),
    );
    const board = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(7.2, 3.2, 0.35)),
      boardMat,
    );
    board.position.y = 6.8;
    board.castShadow = true;
    group.add(board);

    const frame = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(7.5, 3.5, 0.2)),
      this.darkMetalMat,
    );
    frame.position.set(0, 6.8, -0.14);
    group.add(frame);

    this.rootGroup.add(group);

    this.physics.addStaticCylinder({
      id: `billboard-${x}-${z}`,
      centerX: x,
      centerY: groundY + 3.1,
      centerZ: z,
      radius: 0.45,
      halfHeight: 3.1,
      surface: 'PROP',
    });
  }

  public dispose(): void {
    for (const m of this.materials) m.dispose();
    for (const g of this.geometries) g.dispose();
  }
}
