import * as THREE from 'three';
import type { PhysicsWorld } from '../physics/PhysicsWorld.ts';
import type { SurfaceType, WorldBlueprint } from '../core/Types.ts';
import { batchGroupMeshes } from './GeometryBatcher.ts';
import type { WorldTextures } from './TextureFactory.ts';
import type { NightEmissiveTargets } from './TimeOfDaySystem.ts';
import { ENTERABLE_BUILDINGS } from '../interiors/InteriorCatalog.ts';
import type { BuildingEntranceDef } from '../interiors/InteriorTypes.ts';
import {
  buildExpandedDistrictBlock,
  buildOuterSuburbRimLots,
  type CityBlockContext,
  type StructuredBuildingSpec,
} from './DistrictBlocks.ts';
import {
  BLOCK_CENTERS,
  BLOCK_SIZE,
  ROAD_CENTERS,
  ROAD_TOP_Y,
  ROAD_WIDTH,
  SIDEWALK_TOP_Y,
  URBAN_GRID_EXTENT,
  WORLD_HALF_EXTENT,
  createInitialBlueprint,
  getBlockDistrictKind,
} from './WorldMapData.ts';

type FacadeKind = 'stucco' | 'brick' | 'glass' | 'industrial';

export class CityBuilder {
  private scene: THREE.Scene;
  private physics: PhysicsWorld;
  private textures: WorldTextures;
  private blueprint: WorldBlueprint;
  private rootGroup = new THREE.Group();

  private materials: THREE.Material[] = [];
  private geometries: THREE.BufferGeometry[] = [];
  private tintMatCache = new Map<string, THREE.MeshStandardMaterial>();

  private facadeMaterials: Record<FacadeKind, THREE.MeshStandardMaterial>;
  private sidewalkMat: THREE.MeshStandardMaterial;
  private grassMat: THREE.MeshStandardMaterial;
  private plazaMat: THREE.MeshStandardMaterial;
  private asphaltMat: THREE.MeshStandardMaterial;
  private concreteMat: THREE.MeshStandardMaterial;
  private darkMetalMat: THREE.MeshStandardMaterial;
  private crateMat: THREE.MeshStandardMaterial;
  private barkMat: THREE.MeshStandardMaterial;
  private foliageMatA: THREE.MeshStandardMaterial;
  private foliageMatB: THREE.MeshStandardMaterial;
  private lampGlowMat: THREE.MeshStandardMaterial;
  private neonPinkMat: THREE.MeshStandardMaterial;
  private neonCyanMat: THREE.MeshStandardMaterial;
  private neonGoldMat: THREE.MeshStandardMaterial;
  private signalRedMat: THREE.MeshStandardMaterial;
  private signalGreenMat: THREE.MeshStandardMaterial;
  private waterMat: THREE.MeshStandardMaterial;

  constructor(scene: THREE.Scene, physics: PhysicsWorld, textures: WorldTextures) {
    this.scene = scene;
    this.physics = physics;
    this.textures = textures;
    this.blueprint = createInitialBlueprint();

    this.facadeMaterials = {
      stucco: this.trackMat(
        new THREE.MeshStandardMaterial({
          map: textures.stuccoFacade,
          emissiveMap: textures.stuccoEmissive,
          emissive: 0xffffff,
          emissiveIntensity: 0.08,
          roughness: 0.85,
        }),
      ),
      brick: this.trackMat(
        new THREE.MeshStandardMaterial({
          map: textures.brickFacade,
          emissiveMap: textures.brickEmissive,
          emissive: 0xffffff,
          emissiveIntensity: 0.08,
          roughness: 0.88,
        }),
      ),
      glass: this.trackMat(
        new THREE.MeshStandardMaterial({
          map: textures.glassFacade,
          emissiveMap: textures.glassEmissive,
          emissive: 0xffffff,
          emissiveIntensity: 0.08,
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

    this.sidewalkMat = this.trackMat(
      new THREE.MeshStandardMaterial({ map: textures.sidewalk, roughness: 0.9 }),
    );
    this.grassMat = this.trackMat(
      new THREE.MeshStandardMaterial({ map: textures.grass, roughness: 0.95 }),
    );
    this.plazaMat = this.trackMat(
      new THREE.MeshStandardMaterial({ map: textures.plaza, roughness: 0.85 }),
    );
    this.asphaltMat = this.trackMat(
      new THREE.MeshStandardMaterial({ map: textures.asphalt, roughness: 0.92 }),
    );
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
    this.neonPinkMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xff80c0,
        emissive: 0xff2b93,
        emissiveIntensity: 1.0,
        roughness: 0.22,
      }),
    );
    this.neonCyanMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x99f8ff,
        emissive: 0x23e6ff,
        emissiveIntensity: 1.0,
        roughness: 0.22,
      }),
    );
    this.neonGoldMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffe082,
        emissive: 0xffab24,
        emissiveIntensity: 1.0,
        roughness: 0.22,
      }),
    );
    this.signalRedMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xff5a52,
        emissive: 0xff2c24,
        emissiveIntensity: 1.0,
        roughness: 0.25,
      }),
    );
    this.signalGreenMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x5eff9a,
        emissive: 0x1ee66c,
        emissiveIntensity: 1.0,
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

  public getNightEmissiveTargets(): NightEmissiveTargets {
    return {
      windowMats: [
        this.facadeMaterials.stucco,
        this.facadeMaterials.brick,
        this.facadeMaterials.glass,
      ],
      lampGlowMat: this.lampGlowMat,
      neonMats: [this.neonPinkMat, this.neonCyanMat, this.neonGoldMat],
      signalRedMat: this.signalRedMat,
      signalGreenMat: this.signalGreenMat,
    };
  }

  private trackMat<T extends THREE.Material>(m: T): T {
    this.materials.push(m);
    return m;
  }

  private trackGeo<T extends THREE.BufferGeometry>(g: T): T {
    this.geometries.push(g);
    return g;
  }

  private getTintMat(color: number, roughness = 0.85, metalness = 0.05): THREE.MeshStandardMaterial {
    const key = `${color}_${roughness.toFixed(2)}_${metalness.toFixed(2)}`;
    const cached = this.tintMatCache.get(key);
    if (cached) return cached;
    const mat = this.trackMat(new THREE.MeshStandardMaterial({ color, roughness, metalness }));
    this.tintMatCache.set(key, mat);
    return mat;
  }

  public build(): WorldBlueprint {
    this.buildTerrainAndBoundaries();
    this.buildRoadNetwork();
    this.buildAllCityBlocks();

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
      cellSize: 300,
      mergeUntexturedOpaqueWithMat: cityVertexMat,
      outMergedGeometries: mergedGeometries,
    });
    for (const g of this.geometries) g.dispose();
    this.geometries = mergedGeometries;

    this.scene.add(this.rootGroup);
    return this.blueprint;
  }

  private createBlockContext(): CityBlockContext {
    return {
      sceneRoot: this.rootGroup,
      miniMapRects: this.blueprint.miniMapRects,
      miniMapLandmarks: this.blueprint.miniMapLandmarks,
      npcAnchors: this.blueprint.npcAnchors,
      trackMat: (m) => this.trackMat(m),
      trackGeo: (g) => this.trackGeo(g),
      getTintMat: (c, r, m) => this.getTintMat(c, r, m),
      addStaticBox: (id, x, yb, z, w, h, d, mat, surf, cs, rs) =>
        this.addStaticBoxVisualAndCollider(id, x, yb, z, w, h, d, mat, surf, cs, rs),
      addVisualBox: (x, yb, z, w, h, d, mat, cs, rs) =>
        this.addVisualBoxOnly(x, yb, z, w, h, d, mat, cs, rs),
      addStaticCylinderCollider: (id, x, cy, z, r, hh) =>
        this.physics.addStaticCylinder({
          id,
          centerX: x,
          centerY: cy,
          centerZ: z,
          radius: r,
          halfHeight: hh,
          surface: 'PROP',
        }),
      buildBuilding: (spec) => this.buildStructuredBuilding(spec),
      placeTree: (x, z, gy, s, wc) => this.placeTree(x, z, gy, s, wc),
      placeBench: (x, z, y, gy, wc) => this.placeBench(x, z, y, gy, wc),
      placeCrateCluster: (x, z, gy) => this.placeCrateCluster(x, z, gy),
      placeDumpster: (x, z, gy) => this.placeDumpster(x, z, gy),
      placeTrashBin: (x, z, gy) => this.placeTrashBin(x, z, gy),
      materials: {
        sidewalk: this.sidewalkMat,
        grass: this.grassMat,
        plaza: this.plazaMat,
        asphalt: this.asphaltMat,
        concrete: this.concreteMat,
        darkMetal: this.darkMetalMat,
        crate: this.crateMat,
        water: this.waterMat,
        lampGlow: this.lampGlowMat,
        neonPink: this.neonPinkMat,
        neonCyan: this.neonCyanMat,
        neonGold: this.neonGoldMat,
      },
    };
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

  private addVisualBoxOnly(
    x: number,
    yBottom: number,
    z: number,
    w: number,
    h: number,
    d: number,
    mat: THREE.Material,
    castShadow = false,
    receiveShadow = true,
  ): THREE.Mesh {
    const geo = this.trackGeo(new THREE.BoxGeometry(w, h, d));
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, yBottom + h / 2, z);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = receiveShadow;
    this.rootGroup.add(mesh);
    return mesh;
  }

  private buildTerrainAndBoundaries(): void {
    const size = WORLD_HALF_EXTENT * 2;
    const groundGeo = this.trackGeo(new THREE.PlaneGeometry(size, size));
    const groundMat = this.trackMat(
      new THREE.MeshStandardMaterial({ map: this.textures.grass, roughness: 0.96 }),
    );
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = 0;
    ground.receiveShadow = true;
    this.rootGroup.add(ground);

    // Outer open-world floor collider sitting at y = 0.0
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

    // Single unified urban asphalt roadbed collider spanning [-360, 360] (eliminates 400+ tile colliders)
    this.physics.addStaticBox({
      id: 'urban-roadbed',
      centerX: 0,
      centerY: ROAD_TOP_Y - 1.5,
      centerZ: 0,
      halfX: URBAN_GRID_EXTENT,
      halfY: 1.5,
      halfZ: URBAN_GRID_EXTENT,
      surface: 'ASPHALT',
    });

    // Perimeter concrete retaining walls at +-476m
    const wallOffset = WORLD_HALF_EXTENT - 4;
    const wallLen = WORLD_HALF_EXTENT * 2;
    const wallHeight = 3.4;
    const wallThick = 4;

    this.addStaticBoxVisualAndCollider('border-north', 0, 0, -wallOffset, wallLen, wallHeight, wallThick, this.concreteMat, 'PROP', false);
    this.addStaticBoxVisualAndCollider('border-south', 0, 0, wallOffset, wallLen, wallHeight, wallThick, this.concreteMat, 'PROP', false);
    this.addStaticBoxVisualAndCollider('border-west', -wallOffset, 0, 0, wallThick, wallHeight, wallLen, this.concreteMat, 'PROP', false);
    this.addStaticBoxVisualAndCollider('border-east', wallOffset, 0, 0, wallThick, wallHeight, wallLen, this.concreteMat, 'PROP', false);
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

    const roadThickness = 0.02;
    const roadBottom = ROAD_TOP_Y - roadThickness;

    // 1. Intersections at each ROAD_CENTERS pair (visual only; urban-roadbed supplies ASPHALT collider)
    for (const rx of ROAD_CENTERS) {
      for (const rz of ROAD_CENTERS) {
        const geo = this.trackGeo(new THREE.BoxGeometry(ROAD_WIDTH, roadThickness, ROAD_WIDTH));
        const mesh = new THREE.Mesh(geo, intersectionMat);
        mesh.position.set(rx, ROAD_TOP_Y - roadThickness / 2 + 0.001, rz);
        mesh.receiveShadow = true;
        this.rootGroup.add(mesh);

        this.blueprint.miniMapRects.push({
          x: rx,
          z: rz,
          width: ROAD_WIDTH,
          depth: ROAD_WIDTH,
          kind: 'road',
        });
      }
    }

    // 2. Road spans connecting consecutive intersections
    for (let i = 0; i < ROAD_CENTERS.length - 1; i++) {
      const c0 = ROAD_CENTERS[i] + ROAD_WIDTH / 2;
      const c1 = ROAD_CENTERS[i + 1] - ROAD_WIDTH / 2;
      const len = c1 - c0;
      const mid = (c0 + c1) / 2;

      for (const rx of ROAD_CENTERS) {
        const nsMesh = new THREE.Mesh(
          this.trackGeo(new THREE.BoxGeometry(ROAD_WIDTH, roadThickness, len)),
          roadNsMat,
        );
        nsMesh.position.set(rx, roadBottom + roadThickness / 2, mid);
        nsMesh.receiveShadow = true;
        this.rootGroup.add(nsMesh);

        this.blueprint.miniMapRects.push({
          x: rx,
          z: mid,
          width: ROAD_WIDTH,
          depth: len,
          kind: 'road',
        });
      }

      for (const rz of ROAD_CENTERS) {
        const ewMesh = new THREE.Mesh(
          this.trackGeo(new THREE.BoxGeometry(len, roadThickness, ROAD_WIDTH)),
          roadEwMat,
        );
        ewMesh.position.set(mid, roadBottom + roadThickness / 2, rz);
        ewMesh.receiveShadow = true;
        this.rootGroup.add(ewMesh);

        this.blueprint.miniMapRects.push({
          x: mid,
          z: rz,
          width: len,
          depth: ROAD_WIDTH,
          kind: 'road',
        });
      }
    }

    // 3. Streetlights & traffic signals distributed smoothly across intersections
    for (let ix = 0; ix < ROAD_CENTERS.length; ix++) {
      for (let iz = 0; iz < ROAD_CENTERS.length; iz++) {
        const rx = ROAD_CENTERS[ix];
        const rz = ROAD_CENTERS[iz];
        const inCore = Math.abs(rx) <= 96 && Math.abs(rz) <= 96;
        if (inCore) {
          this.placeStreetLight(rx - 9.2, rz - 9.2, Math.PI * 0.25);
          this.placeStreetLight(rx + 9.2, rz + 9.2, -Math.PI * 0.75);
        } else if ((ix + iz) % 2 === 0) {
          this.placeStreetLight(rx - 9.2, rz - 9.2, Math.PI * 0.25);
        }

        // Major signalized intersections along inner arterials
        const isMajorJunction =
          Math.abs(rx) <= 160 &&
          Math.abs(rz) <= 160 &&
          ix % 2 === 1 &&
          iz % 2 === 1;
        if (isMajorJunction) {
          this.placeTrafficSignal(rx + 9.2, rz - 9.2, -Math.PI * 0.25);
        }
      }
    }

    // Central roadside hydrants & district transit shelters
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
    this.placeBusShelter(192, -41.5, Math.PI, SIDEWALK_TOP_Y);
    this.placeBusShelter(-192, -41.5, Math.PI, SIDEWALK_TOP_Y);
    this.placeBusShelter(174, 150.5, 0, SIDEWALK_TOP_Y);

    // Gateway district direction signs
    this.placeRoadSign(23.5, -42, SIDEWALK_TOP_Y, Math.PI * 0.25, 0x226644);
    this.placeRoadSign(150.5, 42, SIDEWALK_TOP_Y, -Math.PI * 0.25, 0x8f225a);
    this.placeRoadSign(-42, 150.5, SIDEWALK_TOP_Y, Math.PI * 0.25, 0x99621c);
  }

  private buildAllCityBlocks(): void {
    const ctx = this.createBlockContext();

    for (const bx of BLOCK_CENTERS) {
      for (const bz of BLOCK_CENTERS) {
        // 1. Central Sunview Park + Phase 1-4 core 9 blocks preserved verbatim
        if (bx === 0 && bz === 0) {
          this.buildSunviewParkBlock();
          continue;
        }
        if (Math.abs(bx) <= 64 && Math.abs(bz) <= 64) {
          this.buildPreservedCentralBlock(bx, bz);
          continue;
        }

        // 2. Preserved Phase 1-4 driving hubs & mission yards
        if (
          (bx === 128 && bz === 128) ||
          (bx === -128 && bz === -128) ||
          (bx === 128 && bz === -128) ||
          (bx === -128 && bz === 128)
        ) {
          this.buildPreservedDrivingHub(bx, bz);
          continue;
        }

        // 3. Expanded Phase 5 multi-district blocks
        const kind = getBlockDistrictKind(bx, bz);
        buildExpandedDistrictBlock(ctx, bx, bz, kind);
      }
    }

    // Outer perimeter suburban estates around [+-398m]
    buildOuterSuburbRimLots(ctx);

    this.blueprint.miniMapLandmarks.push(
      { name: 'SUNVIEW PARK', x: 0, z: 0, kind: 'park' },
      { name: 'GAS STATION', x: 128, z: 140, kind: 'commercial' },
      { name: 'TRUCK DEPOT', x: -128, z: 128, kind: 'industrial' },
    );

    // Phase 7: Illuminated storefronts & doorways for the 5 enterable buildings
    for (const bldg of ENTERABLE_BUILDINGS) {
      this.placeInteractiveStorefront(bldg);
      if (bldg.id !== 'club_mirage') {
        this.blueprint.miniMapLandmarks.push({
          name: bldg.shortLabel,
          x: bldg.doorX,
          z: bldg.doorZ,
          kind: bldg.district,
        });
      }
    }

    // Phase 7: Interactive sidewalk vending machines in high-traffic areas
    this.placeVendingMachine('vending-sunview', 6.8, 17.2, 0, SIDEWALK_TOP_Y, 0x2692d9);
    this.placeVendingMachine('vending-downtown', -15, -51, Math.PI, SIDEWALK_TOP_Y, 0xd94436);
    this.placeVendingMachine('vending-harborview', 139, -118, -Math.PI / 2, SIDEWALK_TOP_Y, 0x2bb884);
    this.placeVendingMachine('vending-nightlife', 211, 134, -Math.PI / 2, SIDEWALK_TOP_Y, 0xd43898);
  }

  public getRootGroup(): THREE.Group {
    return this.rootGroup;
  }

  private buildSunviewParkBlock(): void {
    this.addStaticBoxVisualAndCollider('park-sidewalk', 0, 0, 0, BLOCK_SIZE, SIDEWALK_TOP_Y, BLOCK_SIZE, this.sidewalkMat, 'SIDEWALK');
    this.blueprint.miniMapRects.push({ x: 0, z: 0, width: BLOCK_SIZE, depth: BLOCK_SIZE, kind: 'park' });

    const quadSize = 11;
    const quadOffsets = [-15, 15];
    for (const qx of quadOffsets) {
      for (const qz of quadOffsets) {
        this.addStaticBoxVisualAndCollider(`park-turf-${qx}-${qz}`, qx, SIDEWALK_TOP_Y, qz, quadSize, 0.08, quadSize, this.grassMat, 'GRASS');
      }
    }

    this.addStaticBoxVisualAndCollider('park-plaza', 0, SIDEWALK_TOP_Y, 0, 17, 0.08, 17, this.plazaMat, 'PLAZA');
    this.blueprint.miniMapRects.push({ x: 0, z: 0, width: 17, depth: 17, kind: 'plaza' });

    this.addStaticBoxVisualAndCollider('fountain-step-1', 0, SIDEWALK_TOP_Y + 0.08, 0, 9.4, 0.34, 9.4, this.concreteMat, 'PLAZA', true);
    this.addStaticBoxVisualAndCollider('fountain-basin-rim', 0, SIDEWALK_TOP_Y + 0.42, 0, 6.8, 0.45, 6.8, this.concreteMat, 'PLAZA', true);

    const waterMesh = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(5.6, 0.12, 5.6)), this.waterMat);
    waterMesh.position.set(0, SIDEWALK_TOP_Y + 0.85, 0);
    this.rootGroup.add(waterMesh);

    this.addStaticBoxVisualAndCollider('fountain-spire', 0, SIDEWALK_TOP_Y + 0.85, 0, 1.6, 1.35, 1.6, this.concreteMat, 'PLAZA', true);
    const upperBowl = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(1.5, 0.9, 0.45, 8)), this.concreteMat);
    upperBowl.position.set(0, SIDEWALK_TOP_Y + 2.4, 0);
    upperBowl.castShadow = true;
    this.rootGroup.add(upperBowl);
    const finial = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.18, 0.34, 0.85, 8)), this.waterMat);
    finial.position.set(0, SIDEWALK_TOP_Y + 2.95, 0);
    this.rootGroup.add(finial);

    for (const [tx, tz] of [[-17, -17], [17, -17], [-17, 17], [17, 17], [-12, -12], [12, 12]]) {
      this.placeTree(tx, tz, SIDEWALK_TOP_Y + 0.08, (Math.abs(tx + tz) % 3) * 0.15 + 0.95);
    }

    this.placeBench(0, -11.5, 0, SIDEWALK_TOP_Y);
    this.placeBench(-11.5, 0, Math.PI / 2, SIDEWALK_TOP_Y);
    this.placeBench(11.5, 0, -Math.PI / 2, SIDEWALK_TOP_Y);

    for (const bx of [-7.5, 7.5]) {
      for (const bz of [-7.5, 7.5]) {
        this.addStaticBoxVisualAndCollider(`plaza-bollard-${bx}-${bz}`, bx, SIDEWALK_TOP_Y + 0.08, bz, 0.75, 0.75, 0.75, this.concreteMat, 'PROP', true);
      }
    }

    // Sajjad's Outdoor Calisthenics Pull-Up Rig & Plyo Boxes (clear of Sajjad at (18.5,-3.5))
    const rigX = 19.8;
    const rigZ = 6.2;
    this.addStaticBoxVisualAndCollider('gym-plyo', rigX - 1.8, SIDEWALK_TOP_Y, rigZ + 1.8, 1.3, 0.65, 1.0, this.getTintMat(0xc44830, 0.75), 'PROP', true);
    for (const pz of [rigZ - 1.1, rigZ + 1.1]) {
      const post = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.08, 0.09, 2.5, 6)), this.darkMetalMat);
      post.position.set(rigX, SIDEWALK_TOP_Y + 1.25, pz);
      this.rootGroup.add(post);
    }
    const bar = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.05, 0.05, 2.3, 6)), this.getTintMat(0xd4dde6, 0.3, 0.8));
    bar.rotation.x = Math.PI / 2;
    bar.position.set(rigX, SIDEWALK_TOP_Y + 2.4, rigZ);
    this.rootGroup.add(bar);

    this.blueprint.npcAnchors.push(
      { x: -12, y: SIDEWALK_TOP_Y, z: 4, district: 'park', behavior: 'park_stroll' },
      { x: 10, y: SIDEWALK_TOP_Y, z: -12, district: 'park', behavior: 'bench_linger' },
      { x: 0, y: SIDEWALK_TOP_Y + 0.08, z: -14, district: 'park', behavior: 'park_stroll' },
    );
  }

  private buildPreservedCentralBlock(bx: number, bz: number): void {
    const kind = getBlockDistrictKind(bx, bz);
    this.addStaticBoxVisualAndCollider(`sidewalk-${bx}-${bz}`, bx, 0, bz, BLOCK_SIZE, SIDEWALK_TOP_Y, BLOCK_SIZE, this.sidewalkMat, 'SIDEWALK');
    this.blueprint.miniMapRects.push({
      x: bx,
      z: bz,
      width: BLOCK_SIZE,
      depth: BLOCK_SIZE,
      kind: kind === 'commercial' ? 'commercial' : 'block',
    });

    if (bx === -64 && bz === -64) {
      this.buildStructuredBuilding({ x: bx - 8, z: bz - 7, w: 22, d: 24, h: 18, facade: 'stucco', roofColor: 0x6f6253, hasParapet: true, hasWaterTower: true, awningColor: 0x9c3f2e });
      this.buildStructuredBuilding({ x: bx + 11, z: bz + 8, w: 16, d: 20, h: 12, facade: 'brick', roofColor: 0x514944, hasParapet: true, hasHvac: true });
      this.placeCrateCluster(bx - 12, bz + 12, SIDEWALK_TOP_Y);
      this.placeTree(bx + 16, bz - 16, SIDEWALK_TOP_Y, 1.1);
      this.blueprint.npcAnchors.push({ x: bx - 18, y: SIDEWALK_TOP_Y, z: bz + 18, district: 'downtown', behavior: 'walk' });
      return;
    }

    if (bx === 0 && bz === -64) {
      this.buildStructuredBuilding({ x: bx, z: bz - 2, w: 32, d: 28, h: 7.5, facade: 'stucco', roofColor: 0x62676d, hasParapet: true });
      this.buildStructuredBuilding({ x: bx, z: bz - 2, w: 20, d: 18, h: 26, baseY: SIDEWALK_TOP_Y + 7.5, facade: 'glass', roofColor: 0x2c3842, hasParapet: true, hasHvac: true });
      this.addStaticBoxVisualAndCollider('tower-step-1', bx, SIDEWALK_TOP_Y, bz + 14.5, 14, 0.35, 5, this.concreteMat, 'PLAZA', true);
      this.placeTree(bx - 16, bz + 17, SIDEWALK_TOP_Y, 1.0);
      this.placeTree(bx + 16, bz + 17, SIDEWALK_TOP_Y, 1.0);
      this.blueprint.npcAnchors.push(
        { x: bx - 10, y: SIDEWALK_TOP_Y, z: bz + 18, district: 'downtown', behavior: 'stand_chat' },
        { x: bx + 10, y: SIDEWALK_TOP_Y, z: bz + 18, district: 'downtown', behavior: 'walk' },
      );
      return;
    }

    if (bx === 64 && bz === -64) {
      this.buildStructuredBuilding({ x: bx - 11, z: bz, w: 16, d: 34, h: 15, facade: 'brick', roofColor: 0x4c433e, hasParapet: true, hasWaterTower: true, awningColor: 0x2f6048 });
      this.buildStructuredBuilding({ x: bx + 11, z: bz + 2, w: 16, d: 30, h: 19, facade: 'stucco', roofColor: 0x695d4f, hasParapet: true, hasHvac: true });
      this.placeDumpster(bx, bz - 8, SIDEWALK_TOP_Y);
      this.placeCrateCluster(bx, bz + 7, SIDEWALK_TOP_Y);
      this.blueprint.npcAnchors.push({ x: bx - 20, y: SIDEWALK_TOP_Y, z: bz + 18, district: 'downtown', behavior: 'walk' });
      return;
    }

    if (bx === -64 && bz === 0) {
      this.addStaticBoxVisualAndCollider('motel-lot', bx + 4, SIDEWALK_TOP_Y, bz + 4, 28, 0.04, 28, this.asphaltMat, 'ASPHALT');
      this.buildStructuredBuilding({ x: bx - 12, z: bz, w: 12, d: 36, h: 8.5, facade: 'stucco', roofColor: 0x7c5a44, hasParapet: true, awningColor: 0xd18c34, neonAccentColor: 0xffba2b });
      this.buildStructuredBuilding({ x: bx + 6, z: bz - 13, w: 24, d: 11, h: 8.5, facade: 'stucco', roofColor: 0x7c5a44, hasParapet: true });
      this.placeBillboard(bx + 15, bz + 15, SIDEWALK_TOP_Y, -Math.PI * 0.25);
      this.placeBench(bx + 16, bz + 2, -Math.PI / 2, SIDEWALK_TOP_Y);
      this.blueprint.npcAnchors.push({ x: bx + 18, y: SIDEWALK_TOP_Y, z: bz - 2, district: 'residential', behavior: 'walk' });
      return;
    }

    if (bx === 64 && bz === 0) {
      this.buildStructuredBuilding({ x: bx + 8, z: bz - 4, w: 22, d: 30, h: 16, facade: 'glass', roofColor: 0x3b444d, hasParapet: true, hasHvac: true });
      this.addStaticBoxVisualAndCollider('civic-deck-upper', bx - 12, SIDEWALK_TOP_Y, bz - 8, 14, 2.0, 16, this.concreteMat, 'PLAZA', true);
      const stepCount = 10;
      for (let i = 0; i < stepCount; i++) {
        const stepH = ((i + 1) / stepCount) * 2.0;
        const stepZ = bz + 0.55 + (stepCount - 1 - i) * 1.1;
        this.addStaticBoxVisualAndCollider(`civic-step-${i}`, bx - 12, SIDEWALK_TOP_Y, stepZ, 7, stepH, 1.1, this.concreteMat, 'PLAZA', true);
      }
      this.placeCrateCluster(bx - 12, bz - 8, SIDEWALK_TOP_Y + 2.0);
      this.blueprint.npcAnchors.push({ x: bx + 18, y: SIDEWALK_TOP_Y, z: bz + 16, district: 'commercial', behavior: 'walk' });
      return;
    }

    if (bx === -64 && bz === 64) {
      this.buildStructuredBuilding({ x: bx - 4, z: bz - 5, w: 30, d: 24, h: 12, facade: 'industrial', roofColor: 0x4b5158, hasHvac: true });
      this.addStaticBoxVisualAndCollider('loading-dock', bx - 4, SIDEWALK_TOP_Y, bz + 10, 24, 1.0, 6, this.concreteMat, 'PLAZA', true);
      this.addStaticBoxVisualAndCollider('loading-dock-step', bx + 10.5, SIDEWALK_TOP_Y, bz + 10, 5, 0.5, 4, this.concreteMat, 'PLAZA', true);
      this.placeCrateCluster(bx - 10, bz + 16, SIDEWALK_TOP_Y);
      this.placeDumpster(bx + 15, bz - 12, SIDEWALK_TOP_Y);
      this.blueprint.npcAnchors.push({ x: bx + 18, y: SIDEWALK_TOP_Y, z: bz + 16, district: 'industrial', behavior: 'worker_idle' });
      return;
    }

    if (bx === 0 && bz === 64) {
      this.buildStructuredBuilding({ x: bx - 12, z: bz, w: 16, d: 32, h: 11, facade: 'brick', roofColor: 0x4c403c, hasParapet: true, awningColor: 0x2e5e8a });
      this.buildStructuredBuilding({ x: bx + 12, z: bz, w: 16, d: 32, h: 15, facade: 'stucco', roofColor: 0x6f6152, hasParapet: true, hasWaterTower: true, awningColor: 0xb24a32 });
      this.placeBench(bx, bz - 8, 0, SIDEWALK_TOP_Y);
      this.placeBench(bx, bz + 8, Math.PI, SIDEWALK_TOP_Y);
      this.placeTree(bx, bz, SIDEWALK_TOP_Y, 1.15);
      this.blueprint.npcAnchors.push({ x: bx, y: SIDEWALK_TOP_Y, z: bz + 18, district: 'commercial', behavior: 'stand_chat' });
      return;
    }

    // SE (64, 64): Palm Grove Court
    this.buildStructuredBuilding({ x: bx + 9, z: bz - 9, w: 20, d: 18, h: 8, facade: 'stucco', roofColor: 0x80604c, hasParapet: true, awningColor: 0x3b7250 });
    this.buildStructuredBuilding({ x: bx - 10, z: bz + 10, w: 18, d: 16, h: 9.5, facade: 'brick', roofColor: 0x56463f, hasParapet: true });
    this.addStaticBoxVisualAndCollider('court-ledge-1', bx - 10, SIDEWALK_TOP_Y, bz - 10, 8, 0.7, 2.2, this.concreteMat, 'PLAZA', true);
    this.addStaticBoxVisualAndCollider('court-ledge-2', bx + 10, SIDEWALK_TOP_Y, bz + 10, 2.2, 0.9, 8, this.concreteMat, 'PLAZA', true);
    this.placeTree(bx - 16, bz - 16, SIDEWALK_TOP_Y, 1.2);
    this.placeTree(bx + 16, bz + 16, SIDEWALK_TOP_Y, 1.1);
    this.blueprint.npcAnchors.push({ x: bx - 18, y: SIDEWALK_TOP_Y, z: bz - 2, district: 'commercial', behavior: 'walk' });
  }

  private buildPreservedDrivingHub(bx: number, bz: number): void {
    if (bx === 128 && bz === 128) {
      const canopyMat = this.getTintMat(0xe38f29, 0.45);
      const pumpMat = this.getTintMat(0xd93829, 0.5);
      this.addStaticBoxVisualAndCollider('gas-pad', 128, 0, 128, 48, SIDEWALK_TOP_Y, 48, this.asphaltMat, 'ASPHALT');
      this.blueprint.miniMapRects.push({ x: 128, z: 128, width: 48, depth: 48, kind: 'commercial' });
      this.buildStructuredBuilding({ x: 140, z: 114, w: 18, d: 14, h: 5.5, facade: 'stucco', roofColor: 0x5c4f45, hasParapet: true, awningColor: 0xd95826 });
      const canopyRoof = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(12, 0.75, 18)), canopyMat);
      canopyRoof.position.set(120, SIDEWALK_TOP_Y + 4.4, 128);
      canopyRoof.castShadow = true;
      this.rootGroup.add(canopyRoof);
      for (const pz of [122, 134]) {
        this.addStaticBoxVisualAndCollider(`gas-pillar-${pz}`, 120, SIDEWALK_TOP_Y, pz, 0.55, 4.1, 0.55, this.concreteMat, 'PROP', true);
        this.addStaticBoxVisualAndCollider(`gas-pump-${pz}`, 120, SIDEWALK_TOP_Y, pz + 1.4, 1.1, 1.55, 0.85, pumpMat, 'PROP', true);
      }
      this.blueprint.npcAnchors.push({ x: 132, y: SIDEWALK_TOP_Y, z: 138, district: 'commercial', behavior: 'stand_chat' });
      return;
    }

    if (bx === -128 && bz === -128) {
      this.addStaticBoxVisualAndCollider('northgate-pad', -128, 0, -128, 48, SIDEWALK_TOP_Y, 48, this.asphaltMat, 'ASPHALT');
      this.blueprint.miniMapRects.push({ x: -128, z: -128, width: 48, depth: 48, kind: 'commercial' });
      this.buildStructuredBuilding({ x: -144, z: -142, w: 7, d: 7, h: 3.6, facade: 'glass', roofColor: 0x2e3942 });
      const lineMat = this.getTintMat(0xe6c85c, 0.8);
      for (const px of [-140, -133, -126, -119]) {
        const stripe = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.18, 0.02, 5.5)), lineMat);
        stripe.position.set(px, SIDEWALK_TOP_Y + 0.015, -120);
        this.rootGroup.add(stripe);
      }
      this.placeTree(-146, -110, SIDEWALK_TOP_Y, 1.05);
      this.placeTree(-110, -146, SIDEWALK_TOP_Y, 1.05);
      this.blueprint.npcAnchors.push({ x: -115, y: SIDEWALK_TOP_Y, z: -115, district: 'commercial', behavior: 'walk' });
      return;
    }

    if (bx === 128 && bz === -128) {
      this.addStaticBoxVisualAndCollider('harbor-pad', 128, 0, -128, 48, SIDEWALK_TOP_Y, 48, this.sidewalkMat, 'SIDEWALK');
      this.blueprint.miniMapRects.push({ x: 128, z: -128, width: 48, depth: 48, kind: 'commercial' });
      this.buildStructuredBuilding({ x: 128, z: -142, w: 30, d: 12, h: 7.0, facade: 'glass', roofColor: 0x333c44, hasParapet: true, awningColor: 0x366da8 });
      this.blueprint.npcAnchors.push({ x: 128, y: SIDEWALK_TOP_Y, z: -112, district: 'commercial', behavior: 'walk' });
      return;
    }

    // Southport Truck Depot (-128, 128)
    this.addStaticBoxVisualAndCollider('depot-pad', -128, 0, 128, 48, SIDEWALK_TOP_Y, 48, this.asphaltMat, 'ASPHALT');
    this.blueprint.miniMapRects.push({ x: -128, z: 128, width: 48, depth: 48, kind: 'industrial' });
    this.buildStructuredBuilding({ x: -136, z: 140, w: 22, d: 14, h: 8.5, facade: 'industrial', roofColor: 0x454a50, hasHvac: true });
    this.placeCrateCluster(-114, 140, SIDEWALK_TOP_Y);
    this.placeDumpster(-144, 114, SIDEWALK_TOP_Y);
    this.blueprint.npcAnchors.push({ x: -112, y: SIDEWALK_TOP_Y, z: 120, district: 'industrial', behavior: 'worker_idle' });
  }

  private placeTrafficSignal(x: number, z: number, yaw: number): void {
    const group = new THREE.Group();
    group.position.set(x, SIDEWALK_TOP_Y, z);
    group.rotation.y = yaw;

    const pole = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.11, 0.15, 5.4, 6)), this.darkMetalMat);
    pole.position.y = 2.7;
    group.add(pole);

    const arm = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.14, 0.14, 2.2)), this.darkMetalMat);
    arm.position.set(0, 5.2, 1.0);
    group.add(arm);

    const housing = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.4, 1.1, 0.36)), this.darkMetalMat);
    housing.position.set(0, 4.75, 1.9);
    group.add(housing);

    const redLamp = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.24, 0.24, 0.42)), this.signalRedMat);
    redLamp.position.set(0, 5.05, 1.9);
    group.add(redLamp);

    const greenLamp = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.24, 0.24, 0.42)), this.signalGreenMat);
    greenLamp.position.set(0, 4.45, 1.9);
    group.add(greenLamp);

    this.rootGroup.add(group);
    this.physics.addStaticCylinder({
      id: `signal-${x}-${z}`,
      centerX: x,
      centerY: SIDEWALK_TOP_Y + 2.7,
      centerZ: z,
      radius: 0.2,
      halfHeight: 2.7,
      surface: 'PROP',
    });
  }

  private placeRoadSign(x: number, z: number, groundY: number, yaw: number, signColor: number): void {
    const group = new THREE.Group();
    group.position.set(x, groundY, z);
    group.rotation.y = yaw;

    const post = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.06, 0.08, 2.7, 6)), this.darkMetalMat);
    post.position.y = 1.35;
    group.add(post);

    const panel = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(1.6, 0.75, 0.1)), this.getTintMat(signColor, 0.5));
    panel.position.y = 2.6;
    group.add(panel);

    this.rootGroup.add(group);
  }

  private placeTrashBin(x: number, z: number, groundY: number): void {
    const bin = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.32, 0.28, 0.85, 8)),
      this.getTintMat(0x284e3d, 0.75),
    );
    bin.position.set(x, groundY + 0.42, z);
    this.rootGroup.add(bin);
  }

  private placeFireHydrant(x: number, z: number, groundY: number): void {
    const hydrantMat = this.getTintMat(0xc92c24, 0.45);
    const body = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.16, 0.19, 0.72, 8)), hydrantMat);
    body.position.set(x, groundY + 0.36, z);
    body.castShadow = true;
    this.rootGroup.add(body);

    const cap = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.1, 0.18, 0.16, 8)), this.darkMetalMat);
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

  private buildStructuredBuilding(spec: StructuredBuildingSpec): void {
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
    const roofMat = this.getTintMat(spec.roofColor, 0.9);
    const roofCap = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(spec.w + 0.35, 0.45, spec.d + 0.35)), roofMat);
    roofCap.position.set(spec.x, roofY + 0.12, spec.z);
    roofCap.castShadow = false;
    roofCap.receiveShadow = true;
    this.rootGroup.add(roofCap);

    if (spec.hasParapet) {
      const parapet = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(spec.w + 0.5, 0.75, spec.d + 0.5)), this.concreteMat);
      parapet.position.set(spec.x, roofY + 0.35, spec.z);
      this.rootGroup.add(parapet);
    }

    if (spec.hasHvac) {
      const hvac = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(3.2, 1.5, 2.4)), this.darkMetalMat);
      hvac.position.set(spec.x - spec.w * 0.2, roofY + 1.15, spec.z + spec.d * 0.15);
      this.rootGroup.add(hvac);
    }

    if (spec.hasWaterTower) {
      const towerBaseX = spec.x + spec.w * 0.22;
      const towerBaseZ = spec.z - spec.d * 0.2;
      const legs = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(1.1, 1.4, 2.0, 6)), this.darkMetalMat);
      legs.position.set(towerBaseX, roofY + 1.4, towerBaseZ);
      this.rootGroup.add(legs);

      const tank = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(1.4, 1.4, 2.5, 8)), this.crateMat);
      tank.position.set(towerBaseX, roofY + 3.5, towerBaseZ);
      this.rootGroup.add(tank);

      const cone = new THREE.Mesh(this.trackGeo(new THREE.ConeGeometry(1.55, 1.0, 8)), this.darkMetalMat);
      cone.position.set(towerBaseX, roofY + 5.2, towerBaseZ);
      this.rootGroup.add(cone);
    }

    if (spec.awningColor !== undefined) {
      const awningMat = this.getTintMat(spec.awningColor, 0.75);
      const awning = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(spec.w * 0.6, 0.35, 2.0)), awningMat);
      awning.position.set(spec.x, baseY + 3.4, spec.z + spec.d / 2 + 0.9);
      awning.rotation.x = 0.18;
      this.rootGroup.add(awning);
    }

    if (spec.neonAccentColor !== undefined) {
      const neonMat =
        spec.neonAccentColor === 0x2ef2ff
          ? this.neonCyanMat
          : spec.neonAccentColor === 0xffba2b
            ? this.neonGoldMat
            : this.neonPinkMat;
      const strip = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(spec.w * 0.74, 0.42, 0.25)), neonMat);
      strip.position.set(spec.x, baseY + 4.4, spec.z + spec.d / 2 + 0.16);
      this.rootGroup.add(strip);
    }
  }

  private placeTree(x: number, z: number, groundY: number, scale = 1.0, withCollider = true): void {
    const trunkH = 3.2 * scale;
    const trunkR = 0.28 * scale;

    const trunk = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(trunkR * 0.75, trunkR, trunkH, 7)), this.barkMat);
    trunk.position.set(x, groundY + trunkH / 2, z);
    trunk.castShadow = true;
    trunk.receiveShadow = true;
    this.rootGroup.add(trunk);

    const canopy1 = new THREE.Mesh(this.trackGeo(new THREE.DodecahedronGeometry(1.9 * scale, 0)), this.foliageMatA);
    canopy1.position.set(x, groundY + trunkH + 1.1 * scale, z);
    canopy1.castShadow = true;
    this.rootGroup.add(canopy1);

    const canopy2 = new THREE.Mesh(this.trackGeo(new THREE.DodecahedronGeometry(1.35 * scale, 0)), this.foliageMatB);
    canopy2.position.set(x + 0.55 * scale, groundY + trunkH + 2.0 * scale, z - 0.35 * scale);
    this.rootGroup.add(canopy2);

    if (withCollider) {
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
  }

  private placeStreetLight(x: number, z: number, yaw: number): void {
    const group = new THREE.Group();
    group.position.set(x, SIDEWALK_TOP_Y, z);
    group.rotation.y = yaw;

    const poleH = 6.2;
    const pole = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.1, 0.16, poleH, 6)), this.darkMetalMat);
    pole.position.y = poleH / 2;
    group.add(pole);

    const arm = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.14, 0.14, 1.8)), this.darkMetalMat);
    arm.position.set(0, poleH - 0.1, 0.85);
    group.add(arm);

    const bulb = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.32, 0.14, 0.55)), this.lampGlowMat);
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

  private placeBench(x: number, z: number, yaw: number, groundY: number, withCollider = true): void {
    const benchGroup = new THREE.Group();
    benchGroup.position.set(x, groundY, z);
    benchGroup.rotation.y = yaw;

    const seat = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(2.2, 0.14, 0.65)), this.crateMat);
    seat.position.set(0, 0.48, 0);
    benchGroup.add(seat);

    const back = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(2.2, 0.55, 0.12)), this.crateMat);
    back.position.set(0, 0.82, -0.26);
    benchGroup.add(back);

    for (const lx of [-0.9, 0.9]) {
      const leg = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.14, 0.48, 0.58)), this.darkMetalMat);
      leg.position.set(lx, 0.24, 0);
      benchGroup.add(leg);
    }

    this.rootGroup.add(benchGroup);
    this.blueprint.benchAnchors.push({
      id: `bench-${x}-${z}`,
      x,
      y: groundY,
      z,
      yaw,
    });
    if (withCollider && Math.hypot(x, z) < 110) {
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
  }

  private placeCrateCluster(x: number, z: number, groundY: number): void {
    this.addVisualBoxOnly(x - 0.8, groundY, z, 1.3, 1.2, 1.3, this.crateMat, true);
    this.addVisualBoxOnly(x + 0.65, groundY, z + 0.2, 1.1, 0.95, 1.1, this.crateMat, true);
    this.addVisualBoxOnly(x - 0.65, groundY + 1.2, z, 1.0, 0.95, 1.0, this.crateMat, true);
    this.physics.addStaticBox({
      id: `crate-cluster-${x}-${z}`,
      centerX: x - 0.1,
      centerY: groundY + 1.05,
      centerZ: z + 0.05,
      halfX: 1.35,
      halfY: 1.05,
      halfZ: 0.75,
      surface: 'PROP',
    });
  }

  private placeDumpster(x: number, z: number, groundY: number): void {
    const greenMat = this.getTintMat(0x2c523b, 0.7);
    this.addStaticBoxVisualAndCollider(`dumpster-${x}-${z}`, x, groundY, z, 2.6, 1.45, 1.6, greenMat, 'PROP', true);
  }

  private placeBillboard(x: number, z: number, groundY: number, yaw: number): void {
    const group = new THREE.Group();
    group.position.set(x, groundY, z);
    group.rotation.y = yaw;

    const post = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.28, 0.35, 6.2, 6)), this.darkMetalMat);
    post.position.y = 3.1;
    group.add(post);

    const boardMat = this.getTintMat(0xebac38, 0.6);
    const board = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(7.2, 3.2, 0.35)), boardMat);
    board.position.y = 6.8;
    group.add(board);

    const frame = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(7.5, 3.5, 0.2)), this.darkMetalMat);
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

  private placeInteractiveStorefront(b: BuildingEntranceDef): void {
    const group = new THREE.Group();
    group.position.set(b.doorX, b.doorY, b.doorZ);

    const frameMat = this.getTintMat(b.frameColor, 0.55, 0.25);
    const doorGlassMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x1e2c3a,
        emissive: b.signColor,
        emissiveIntensity: 0.42,
        roughness: 0.2,
        metalness: 0.35,
      }),
    );

    // Door frame pillars & header
    for (const sx of [-1.25, 1.25]) {
      const post = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.24, 2.8, 0.32)), frameMat);
      post.position.set(sx, 1.4, 0.08);
      group.add(post);
    }
    const lintel = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(2.74, 0.32, 0.4)), frameMat);
    lintel.position.set(0, 2.86, 0.08);
    group.add(lintel);

    // Double glass entry doors + brass push bars
    const doorPane = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(2.26, 2.68, 0.14)), doorGlassMat);
    doorPane.position.set(0, 1.34, 0.04);
    group.add(doorPane);

    const mullion = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.08, 2.68, 0.2)), this.darkMetalMat);
    mullion.position.set(0, 1.34, 0.08);
    group.add(mullion);

    for (const hx of [-0.22, 0.22]) {
      const handle = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.06, 0.52, 0.08)), this.lampGlowMat);
      handle.position.set(hx, 1.2, 0.16);
      group.add(handle);
    }

    // Exterior signboard with legible procedural canvas signage
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const accentHex = `#${new THREE.Color(b.signColor).getHexString()}`;
      ctx.fillStyle = '#12151f';
      ctx.fillRect(0, 0, 512, 128);
      ctx.strokeStyle = accentHex;
      ctx.lineWidth = 8;
      ctx.strokeRect(8, 8, 496, 112);
      ctx.fillStyle = accentHex;
      ctx.font = 'bold 34px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(b.title.toUpperCase(), 256, 52);
      ctx.fillStyle = '#eef2fa';
      ctx.font = '600 20px system-ui, sans-serif';
      ctx.fillText(b.kind === 'store' ? 'OPEN 24/7 • ENTER' : 'OPEN • PRESS E TO ENTER', 256, 92);
    }
    const signTex = new THREE.CanvasTexture(canvas);
    signTex.colorSpace = THREE.SRGBColorSpace;
    signTex.needsUpdate = true;
    const signMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: signTex,
        emissive: 0xffffff,
        emissiveMap: signTex,
        emissiveIntensity: 0.72,
        roughness: 0.3,
      }),
    );
    // Projecting entrance marquee canopy so building awnings never occlude the venue title
    const marqueeBox = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(4.0, 1.06, 2.02)), frameMat);
    marqueeBox.position.set(0, 3.56, 1.04);
    group.add(marqueeBox);

    const signPanel = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(3.84, 0.96, 0.14)), signMat);
    signPanel.position.set(0, 3.56, 2.06);
    group.add(signPanel);

    // Inviting lit sidewalk doormat marker right in front of the door (non-colliding)
    const glowMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: b.signColor,
        emissive: b.signColor,
        emissiveIntensity: 0.68,
        roughness: 0.35,
      }),
    );
    const matBorder = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(2.5, 0.03, 1.5)), glowMat);
    matBorder.position.set(0, 0.015, 0.95);
    group.add(matBorder);

    const innerMat = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(2.15, 0.04, 1.2)), this.darkMetalMat);
    innerMat.position.set(0, 0.018, 0.95);
    group.add(innerMat);

    this.rootGroup.add(group);
  }

  private placeVendingMachine(
    id: string,
    x: number,
    z: number,
    yaw: number,
    groundY: number,
    color: number,
  ): void {
    const group = new THREE.Group();
    group.position.set(x, groundY, z);
    group.rotation.y = yaw;

    const bodyMat = this.getTintMat(color, 0.45, 0.25);
    const cabinet = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(1.15, 2.05, 0.85)), bodyMat);
    cabinet.position.set(0, 1.025, 0);
    cabinet.castShadow = true;
    group.add(cabinet);

    const glassFront = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.84, 1.15, 0.08)),
      this.neonCyanMat,
    );
    glassFront.position.set(-0.08, 1.25, -0.42);
    group.add(glassFront);

    const slot = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.7, 0.24, 0.1)), this.darkMetalMat);
    slot.position.set(-0.08, 0.42, -0.43);
    group.add(slot);

    this.rootGroup.add(group);
    this.physics.addStaticBox({
      id,
      centerX: x,
      centerY: groundY + 1.02,
      centerZ: z,
      halfX: 0.62,
      halfY: 1.02,
      halfZ: 0.48,
      surface: 'PROP',
    });
    this.blueprint.vendingAnchors.push({ id, x, y: groundY, z, yaw });
  }

  public dispose(): void {
    for (const m of this.materials) m.dispose();
    for (const g of this.geometries) g.dispose();
  }
}
