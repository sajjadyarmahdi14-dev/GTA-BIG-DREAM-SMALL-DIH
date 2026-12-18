import * as THREE from 'three';
import type { PhysicsWorld } from '../physics/PhysicsWorld.ts';
import type { SurfaceType, WorldBlueprint } from '../core/Types.ts';
import { batchGroupMeshes } from './GeometryBatcher.ts';
import type { WorldTextures } from './TextureFactory.ts';
import type { NightEmissiveTargets } from './TimeOfDaySystem.ts';
import type { DestructibleWorld } from './DestructibleWorld.ts';
import type { TreePhysicsSystem } from './TreePhysicsSystem.ts';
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
  private destructibles: DestructibleWorld;
  private treePhysics: TreePhysicsSystem;
  private propSeq = 0;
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
  private lampGlowMat: THREE.MeshStandardMaterial;
  private lampPoolMat: THREE.MeshBasicMaterial;
  private lampPoolTex: THREE.CanvasTexture;
  private storeGlassMat: THREE.MeshStandardMaterial;
  private neonPinkMat: THREE.MeshStandardMaterial;
  private neonCyanMat: THREE.MeshStandardMaterial;
  private neonGoldMat: THREE.MeshStandardMaterial;
  private signalRedMat: THREE.MeshStandardMaterial;
  private signalGreenMat: THREE.MeshStandardMaterial;
  private waterMat: THREE.MeshStandardMaterial;

  constructor(
    scene: THREE.Scene,
    physics: PhysicsWorld,
    textures: WorldTextures,
    destructibles: DestructibleWorld,
    treePhysics: TreePhysicsSystem,
  ) {
    this.scene = scene;
    this.physics = physics;
    this.textures = textures;
    this.destructibles = destructibles;
    this.treePhysics = treePhysics;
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
    this.lampGlowMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffe4a8,
        emissive: 0xffb84d,
        emissiveIntensity: 0.9,
        roughness: 0.25,
      }),
    );
    const poolCanvas = document.createElement('canvas');
    poolCanvas.width = 128;
    poolCanvas.height = 128;
    const pCtx = poolCanvas.getContext('2d');
    if (pCtx) {
      const grad = pCtx.createRadialGradient(64, 64, 4, 64, 64, 64);
      grad.addColorStop(0, 'rgba(255, 224, 152, 0.92)');
      grad.addColorStop(0.42, 'rgba(255, 198, 110, 0.45)');
      grad.addColorStop(1, 'rgba(255, 180, 90, 0.0)');
      pCtx.fillStyle = grad;
      pCtx.fillRect(0, 0, 128, 128);
    }
    this.lampPoolTex = new THREE.CanvasTexture(poolCanvas);
    this.lampPoolTex.colorSpace = THREE.SRGBColorSpace;
    this.lampPoolMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        map: this.lampPoolTex,
        transparent: true,
        opacity: 0.0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        visible: false,
      }),
    );
    this.storeGlassMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: textures.storefrontFacade,
        emissiveMap: textures.storefrontEmissive,
        color: 0xffffff,
        emissive: 0xffe2a6,
        emissiveIntensity: 0.12,
        roughness: 0.16,
        metalness: 0.28,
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
        this.storeGlassMat,
        this.destructibles.getGlassMaterials().intact,
      ],
      lampGlowMat: this.lampGlowMat,
      lampPoolMat: this.lampPoolMat,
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
    this.buildHorizonSkyline();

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
      placeFence: (x, z, gy, w, h, d, col) =>
        this.destructibles.addFenceSegment(`fence-${++this.propSeq}`, x, gy, z, w, h, d, col),
      placeFuelBarrel: (x, z, gy) =>
        this.destructibles.addFuelBarrel(`barrel-${++this.propSeq}`, x, gy, z),
      placeRoadSign: (x, z, gy, yaw, col) => this.placeRoadSign(x, z, gy, yaw, col),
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
    const lawnCurbMat = this.getTintMat(0xb6ae9c, 0.86);
    for (const qx of quadOffsets) {
      for (const qz of quadOffsets) {
        this.addVisualBoxOnly(qx, SIDEWALK_TOP_Y, qz, quadSize + 0.5, 0.1, quadSize + 0.5, lawnCurbMat, false, true);
        this.addStaticBoxVisualAndCollider(`park-turf-${qx}-${qz}`, qx, SIDEWALK_TOP_Y + 0.03, qz, quadSize, 0.09, quadSize, this.grassMat, 'GRASS');
      }
    }

    this.addStaticBoxVisualAndCollider('park-plaza', 0, SIDEWALK_TOP_Y, 0, 17, 0.08, 17, this.plazaMat, 'PLAZA');
    this.blueprint.miniMapRects.push({ x: 0, z: 0, width: 17, depth: 17, kind: 'plaza' });

    // Sculpted octagonal stone fountain tiers (cylindrical colliders + clean stone bevels)
    const fountainStep = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(5.1, 5.4, 0.34, 8)), this.concreteMat);
    fountainStep.position.set(0, SIDEWALK_TOP_Y + 0.08 + 0.17, 0);
    fountainStep.rotation.y = Math.PI / 8;
    fountainStep.receiveShadow = true;
    this.rootGroup.add(fountainStep);
    this.physics.addStaticCylinder({
      id: 'fountain-step-1',
      centerX: 0,
      centerY: SIDEWALK_TOP_Y + 0.25,
      centerZ: 0,
      radius: 5.05,
      halfHeight: 0.17,
      surface: 'PLAZA',
    });

    const basinOuter = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(3.85, 4.05, 0.46, 8)), lawnCurbMat);
    basinOuter.position.set(0, SIDEWALK_TOP_Y + 0.42 + 0.23, 0);
    basinOuter.rotation.y = Math.PI / 8;
    basinOuter.castShadow = true;
    basinOuter.receiveShadow = true;
    this.rootGroup.add(basinOuter);
    this.physics.addStaticCylinder({
      id: 'fountain-basin-rim',
      centerX: 0,
      centerY: SIDEWALK_TOP_Y + 0.65,
      centerZ: 0,
      radius: 3.85,
      halfHeight: 0.23,
      surface: 'PLAZA',
    });

    const waterMesh = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(3.4, 3.4, 0.12, 8)), this.waterMat);
    waterMesh.position.set(0, SIDEWALK_TOP_Y + 0.85, 0);
    waterMesh.rotation.y = Math.PI / 8;
    this.rootGroup.add(waterMesh);

    const spirePedestal = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.68, 0.92, 1.38, 8)), this.concreteMat);
    spirePedestal.position.set(0, SIDEWALK_TOP_Y + 0.85 + 0.69, 0);
    spirePedestal.castShadow = true;
    this.rootGroup.add(spirePedestal);
    this.physics.addStaticCylinder({
      id: 'fountain-spire',
      centerX: 0,
      centerY: SIDEWALK_TOP_Y + 1.54,
      centerZ: 0,
      radius: 0.9,
      halfHeight: 0.69,
      surface: 'PLAZA',
    });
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
    this.placeTrashBin(-7.8, 12.0, SIDEWALK_TOP_Y);
    this.placeTrashBin(7.8, 12.0, SIDEWALK_TOP_Y);
    this.destructibles.addFenceSegment('park-rail-sw', -15, SIDEWALK_TOP_Y, 21.2, 8.4, 0.9, 0.24, 0xc8a472);
    this.destructibles.addFenceSegment('park-rail-se', 15, SIDEWALK_TOP_Y, 21.2, 8.4, 0.9, 0.24, 0xc8a472);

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
      this.placeTree(bx - 19, bz + 19, SIDEWALK_TOP_Y, 1.05);
      this.placeTree(bx + 19, bz - 19, SIDEWALK_TOP_Y, 1.0);
      this.blueprint.npcAnchors.push({ x: bx - 20, y: SIDEWALK_TOP_Y, z: bz + 18, district: 'downtown', behavior: 'walk' });
      return;
    }

    if (bx === -64 && bz === 0) {
      this.addStaticBoxVisualAndCollider('motel-lot', bx + 4, SIDEWALK_TOP_Y, bz + 4, 28, 0.04, 28, this.asphaltMat, 'ASPHALT');
      this.buildStructuredBuilding({ x: bx - 12, z: bz, w: 12, d: 36, h: 8.5, facade: 'stucco', roofColor: 0x7c5a44, hasParapet: true, awningColor: 0xd18c34, neonAccentColor: 0xffba2b });
      this.buildStructuredBuilding({ x: bx + 6, z: bz - 13, w: 24, d: 11, h: 8.5, facade: 'stucco', roofColor: 0x7c5a44, hasParapet: true });
      this.placeBillboard(bx + 15, bz + 15, SIDEWALK_TOP_Y, -Math.PI * 0.25);
      this.placeBench(bx + 16, bz + 2, -Math.PI / 2, SIDEWALK_TOP_Y);
      this.destructibles.addFenceSegment('motel-yard-fence', bx + 18.8, SIDEWALK_TOP_Y, bz + 12, 0.26, 1.0, 8.4, 0xd8d0be);
      this.placeTree(bx - 19, bz + 20, SIDEWALK_TOP_Y, 1.0);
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
      this.destructibles.addFuelBarrel('dock-barrel-1', bx - 7.5, SIDEWALK_TOP_Y, bz + 16.5);
      this.destructibles.addFuelBarrel('dock-barrel-2', bx + 14.5, SIDEWALK_TOP_Y, bz - 9.2);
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
      this.addStaticBoxVisualAndCollider('gas-pad', 128, 0, 128, 48, SIDEWALK_TOP_Y, 48, this.asphaltMat, 'ASPHALT');
      this.blueprint.miniMapRects.push({ x: 128, z: 128, width: 48, depth: 48, kind: 'commercial' });
      this.buildStructuredBuilding({ x: 140, z: 114, w: 18, d: 14, h: 5.5, facade: 'stucco', roofColor: 0x5c4f45, hasParapet: true, awningColor: 0xd95826 });
      const canopyRoof = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(12, 0.75, 18)), canopyMat);
      canopyRoof.position.set(120, SIDEWALK_TOP_Y + 4.4, 128);
      canopyRoof.castShadow = true;
      this.rootGroup.add(canopyRoof);
      for (const pz of [122, 134]) {
        this.addStaticBoxVisualAndCollider(`gas-pillar-${pz}`, 120, SIDEWALK_TOP_Y, pz, 0.55, 4.1, 0.55, this.concreteMat, 'PROP', true);
        this.destructibles.addGasPump(`gas-pump-${pz}`, 120, SIDEWALK_TOP_Y, pz + 1.4);
      }
      this.destructibles.addFuelBarrel('gas-barrel-1', 124.2, SIDEWALK_TOP_Y, 122);
      this.destructibles.addFuelBarrel('gas-barrel-2', 124.2, SIDEWALK_TOP_Y, 134);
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
    this.destructibles.addRoadSign(`sign-${++this.propSeq}`, x, groundY, z, yaw, signColor);
  }

  private placeTrashBin(x: number, z: number, groundY: number): void {
    this.destructibles.addTrashBin(`bin-${++this.propSeq}`, x, groundY, z);
  }

  private placeFireHydrant(x: number, z: number, groundY: number): void {
    this.destructibles.addFireHydrant(`hydrant-${++this.propSeq}`, x, groundY, z);
  }

  private placeBusShelter(x: number, z: number, yaw: number, groundY: number): void {
    const group = new THREE.Group();
    group.position.set(x, groundY, z);
    group.rotation.y = yaw;

    const roof = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(3.8, 0.15, 1.5)), this.darkMetalMat);
    roof.position.set(0, 2.35, 0);
    roof.castShadow = true;
    group.add(roof);

    for (const px of [-1.7, 1.7]) {
      const post = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.1, 2.35, 0.1)), this.darkMetalMat);
      post.position.set(px, 1.18, -0.58);
      group.add(post);
    }

    this.rootGroup.add(group);
    // Breakable back glass panel in world space!
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    const gx = x + -0.58 * sinY;
    const gz = z + -0.58 * cosY;
    const rot90 = Math.abs(sinY) > 0.7;
    this.destructibles.addGlassWindow({
      id: `shelter-glass-${++this.propSeq}`,
      x: gx,
      yBottom: groundY + 0.12,
      z: gz,
      w: rot90 ? 0.12 : 3.5,
      h: 2.15,
      d: rot90 ? 3.5 : 0.12,
      maxHp: 32,
      includeRecessBacking: false,
      standAloneShelter: true,
    });
  }

  private scaleBoxUVsForWorldSize(
    geo: THREE.BufferGeometry,
    w: number,
    h: number,
    d: number,
    tileW: number,
    tileH: number,
  ): void {
    const uvAttr = geo.attributes.uv as THREE.BufferAttribute | undefined;
    const normAttr = geo.attributes.normal as THREE.BufferAttribute | undefined;
    if (!uvAttr || !normAttr) return;

    const uRepW = Math.max(0.5, w / tileW);
    const uRepD = Math.max(0.5, d / tileW);
    const vRepH = Math.max(0.45, h / tileH);

    for (let i = 0; i < uvAttr.count; i++) {
      const nx = Math.abs(normAttr.getX(i));
      const ny = Math.abs(normAttr.getY(i));
      const u = uvAttr.getX(i);
      const v = uvAttr.getY(i);
      if (nx > 0.5) {
        uvAttr.setXY(i, u * uRepD, v * vRepH);
      } else if (ny > 0.5) {
        uvAttr.setXY(i, u * uRepW, v * Math.max(0.5, d / tileH));
      } else {
        uvAttr.setXY(i, u * uRepW, v * vRepH);
      }
    }
    uvAttr.needsUpdate = true;
  }

  private buildStructuredBuilding(spec: StructuredBuildingSpec): void {
    const baseY = spec.baseY ?? SIDEWALK_TOP_Y;
    const facadeMat = this.facadeMaterials[spec.facade];

    const mesh = this.addStaticBoxVisualAndCollider(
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

    const tileW = spec.facade === 'glass' ? 15.0 : spec.facade === 'industrial' ? 8.0 : 12.0;
    const tileH =
      spec.facade === 'glass'
        ? 19.2
        : spec.facade === 'industrial'
          ? Math.max(7.0, spec.h)
          : 13.6;
    this.scaleBoxUVsForWorldSize(mesh.geometry, spec.w, spec.h, spec.d, tileW, tileH);

    this.blueprint.miniMapRects.push({
      x: spec.x,
      z: spec.z,
      width: spec.w,
      depth: spec.d,
      kind: 'building',
    });

    // Architectural ground-floor shopfront/lobby bays, glazed panes, pilasters & granite base (replaces blank wall blocks)
    if (spec.baseY === undefined && spec.h >= 5.2 && spec.facade !== 'industrial') {
      const podiumH = 2.88;
      const podiumColor =
        spec.facade === 'glass' ? 0x3b4550 : spec.facade === 'brick' ? 0x5c4a42 : 0x6c6256;
      const podiumMat = this.getTintMat(podiumColor, 0.84, spec.facade === 'glass' ? 0.16 : 0.04);
      const sillMat = this.getTintMat(0x7e776c, 0.86);
      const trimMat = this.getTintMat(0xc4baa8, 0.78);
      // Lower granite plinth + main podium body + crisp upper cornice band
      this.addVisualBoxOnly(
        spec.x,
        baseY,
        spec.z,
        spec.w + 0.22,
        0.46,
        spec.d + 0.22,
        sillMat,
        false,
        true,
      );
      this.addVisualBoxOnly(
        spec.x,
        baseY + 0.46,
        spec.z,
        spec.w + 0.1,
        podiumH - 0.46,
        spec.d + 0.1,
        podiumMat,
        false,
        true,
      );
      this.addVisualBoxOnly(
        spec.x,
        baseY + podiumH,
        spec.z,
        spec.w + 0.44,
        0.28,
        spec.d + 0.44,
        trimMat,
        false,
        true,
      );

      // Rhythmic ground-floor window bays & double-door lobby entrances on street-facing spans
      const populateWallBays = (axis: 'x' | 'z', sign: -1 | 1, span: number, depthHalf: number) => {
        if (span < 7) return;
        const bayCount = Math.max(1, Math.min(6, Math.floor((span - 1.6) / 4.2)));
        const usable = span - 1.8;
        const bayStep = usable / bayCount;
        const paneW = Math.min(3.15, bayStep * 0.72);
        const faceOffset = depthHalf + 0.07;

        for (let i = 0; i < bayCount; i++) {
          const offset = -usable * 0.5 + bayStep * (i + 0.5);
          const isCenterEntry = i === Math.floor(bayCount / 2) && span >= 10;
          const bx = axis === 'x' ? spec.x + offset : spec.x + sign * faceOffset;
          const bz = axis === 'z' ? spec.z + offset : spec.z + sign * faceOffset;
          const bw = axis === 'x' ? paneW : 0.12;
          const bd = axis === 'z' ? paneW : 0.12;

          // Dark anodized storefront window frame + warm-lit interior glass pane
          const frameW = axis === 'x' ? paneW + 0.24 : 0.1;
          const frameD = axis === 'z' ? paneW + 0.24 : 0.1;
          if (isCenterEntry) {
            this.addVisualBoxOnly(bx, baseY + 0.08, bz, frameW, 2.52, frameD, this.darkMetalMat, false, true);
            this.addVisualBoxOnly(
              bx + (axis === 'z' ? sign * 0.02 : 0),
              baseY + 0.16,
              bz + (axis === 'x' ? sign * 0.02 : 0),
              axis === 'x' ? paneW * 0.86 : 0.1,
              2.3,
              axis === 'z' ? paneW * 0.86 : 0.1,
              this.storeGlassMat,
              false,
              false,
            );
            // Center vertical door mullion + subtle entry threshold step
            this.addVisualBoxOnly(
              bx + (axis === 'z' ? sign * 0.035 : 0),
              baseY + 0.12,
              bz + (axis === 'x' ? sign * 0.035 : 0),
              axis === 'x' ? 0.14 : 0.14,
              2.38,
              axis === 'z' ? 0.14 : 0.14,
              this.darkMetalMat,
              false,
              true,
            );
          } else {
            const makeDestructibleGlass =
              Math.abs(spec.x) <= 215 && Math.abs(spec.z) <= 215 && (i === 0 || i === bayCount - 1);
            if (makeDestructibleGlass) {
              this.destructibles.addGlassWindow({
                id: `bldg-win-${++this.propSeq}`,
                x: bx + (axis === 'z' ? sign * 0.06 : 0),
                yBottom: baseY + 0.62,
                z: bz + (axis === 'x' ? sign * 0.06 : 0),
                w: bw,
                h: 1.88,
                d: bd,
                maxHp: 35,
                includeRecessBacking: true,
              });
            } else {
              this.addVisualBoxOnly(bx, baseY + 0.58, bz, frameW, 1.98, frameD, this.darkMetalMat, false, true);
              this.addVisualBoxOnly(
                bx + (axis === 'z' ? sign * 0.02 : 0),
                baseY + 0.66,
                bz + (axis === 'x' ? sign * 0.02 : 0),
                bw,
                1.8,
                bd,
                this.storeGlassMat,
                false,
                false,
              );
              // Architectural upper transom mullion bar across shopfront display glass
              this.addVisualBoxOnly(
                bx + (axis === 'z' ? sign * 0.032 : 0),
                baseY + 2.02,
                bz + (axis === 'x' ? sign * 0.032 : 0),
                axis === 'x' ? paneW + 0.04 : 0.13,
                0.09,
                axis === 'z' ? paneW + 0.04 : 0.13,
                this.darkMetalMat,
                false,
                true,
              );
            }
          }
        }
        // Separating vertical stone/masonry pilasters
        for (let i = 0; i <= bayCount; i++) {
          const pilOff = -usable * 0.5 + bayStep * i;
          const px = axis === 'x' ? spec.x + pilOff : spec.x + sign * (depthHalf + 0.09);
          const pz = axis === 'z' ? spec.z + pilOff : spec.z + sign * (depthHalf + 0.09);
          this.addVisualBoxOnly(
            px,
            baseY,
            pz,
            axis === 'x' ? 0.42 : 0.22,
            podiumH,
            axis === 'z' ? 0.42 : 0.22,
            trimMat,
            false,
            true,
          );
        }
      };

      populateWallBays('x', 1, spec.w, spec.d * 0.5);
      populateWallBays('x', -1, spec.w, spec.d * 0.5);
      populateWallBays('z', 1, spec.d, spec.w * 0.5);
      populateWallBays('z', -1, spec.d, spec.w * 0.5);
    }

    // Mid-height architectural belt cornice on taller blocks for less boxy vertical rhythm
    if (spec.baseY === undefined && spec.h >= 13 && Math.min(spec.w, spec.d) >= 12) {
      const midY = baseY + spec.h * 0.58;
      const bandMat = this.getTintMat(spec.facade === 'glass' ? 0x3b444d : 0xb3a898, 0.82);
      this.addVisualBoxOnly(spec.x, midY, spec.z, spec.w + 0.36, 0.32, spec.d + 0.36, bandMat, false, true);
    }

    // Corner masonry pilasters on larger buildings for genuine depth
    if (spec.h >= 10 && Math.min(spec.w, spec.d) >= 12) {
      const pilMat =
        spec.facade === 'glass'
          ? this.darkMetalMat
          : this.getTintMat(spec.facade === 'brick' ? 0x614940 : 0x948777, 0.85);
      const pw = 0.72;
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          this.addVisualBoxOnly(
            spec.x + sx * (spec.w * 0.5 - 0.12),
            baseY,
            spec.z + sz * (spec.d * 0.5 - 0.12),
            pw,
            spec.h,
            pw,
            pilMat,
            false,
            true,
          );
        }
      }
    }

    const roofY = baseY + spec.h;
    const roofMat = this.getTintMat(spec.roofColor, 0.9);
    const roofCap = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(spec.w + 0.35, 0.45, spec.d + 0.35)), roofMat);
    roofCap.position.set(spec.x, roofY + 0.12, spec.z);
    roofCap.castShadow = false;
    roofCap.receiveShadow = true;
    this.rootGroup.add(roofCap);

    // Stepped penthouse setback crown, upper tier & spire antennas on tall towers
    if (spec.h >= 15 && Math.min(spec.w, spec.d) >= 15) {
      const phW = spec.w * 0.58;
      const phD = spec.d * 0.58;
      const phH = Math.min(3.4, spec.h * 0.14);
      this.addVisualBoxOnly(spec.x, roofY + 0.35, spec.z, phW, phH, phD, roofMat, true, true);

      // Upper mechanical crown tier on skyscrapers
      if (spec.h >= 22) {
        const crownW = phW * 0.56;
        const crownD = phD * 0.56;
        const crownH = 2.0;
        const crownY = roofY + 0.35 + phH;
        this.addVisualBoxOnly(spec.x, crownY, spec.z, crownW, crownH, crownD, this.darkMetalMat, false, true);

        // Twin radio/cell spire antennas + red beacon cap
        const spireH = 4.8 + (Math.abs(Math.sin(spec.x * 0.13 + spec.z * 0.09)) * 4.2);
        const spire = new THREE.Mesh(
          this.trackGeo(new THREE.CylinderGeometry(0.08, 0.16, spireH, 6)),
          this.darkMetalMat,
        );
        spire.position.set(spec.x + crownW * 0.22, crownY + crownH + spireH * 0.5, spec.z);
        this.rootGroup.add(spire);

        const beacon = new THREE.Mesh(
          this.trackGeo(new THREE.BoxGeometry(0.28, 0.28, 0.28)),
          this.neonPinkMat,
        );
        beacon.position.set(spec.x + crownW * 0.22, crownY + crownH + spireH + 0.12, spec.z);
        this.rootGroup.add(beacon);
      }

      // Secondary rooftop chiller unit for authentic industrial silhouette
      this.addVisualBoxOnly(
        spec.x + spec.w * 0.2,
        roofY + 0.35,
        spec.z + spec.d * 0.2,
        2.1,
        1.1,
        1.8,
        this.concreteMat,
        false,
        true,
      );
    } else if (spec.h >= 8.5 && Math.min(spec.w, spec.d) >= 12) {
      // Mid-rise architectural cornice band & rooftop skylight frame
      this.addVisualBoxOnly(spec.x, roofY - 0.15, spec.z, spec.w + 0.72, 0.28, spec.d + 0.72, this.concreteMat, false, true);
      this.addVisualBoxOnly(spec.x, roofY + 0.36, spec.z, Math.min(4.8, spec.w * 0.34), 0.38, Math.min(3.6, spec.d * 0.28), this.darkMetalMat, false, true);
    }

    if (spec.hasParapet) {
      const parapet = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(spec.w + 0.5, 0.75, spec.d + 0.5)), this.concreteMat);
      parapet.position.set(spec.x, roofY + 0.35, spec.z);
      this.rootGroup.add(parapet);
      const coping = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(spec.w + 0.64, 0.14, spec.d + 0.64)), this.darkMetalMat);
      coping.position.set(spec.x, roofY + 0.76, spec.z);
      this.rootGroup.add(coping);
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
      const awningMat = this.getTintMat(spec.awningColor, 0.74);
      const awningW = spec.w * 0.62;
      const awning = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(awningW, 0.28, 2.1)), awningMat);
      awning.position.set(spec.x, baseY + 3.38, spec.z + spec.d / 2 + 0.92);
      awning.rotation.x = 0.22;
      awning.castShadow = true;
      this.rootGroup.add(awning);

      // Clean dark awning valance bar & shop fascia plaque above entrance
      const valance = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(awningW + 0.08, 0.18, 0.12)), this.darkMetalMat);
      valance.position.set(spec.x, baseY + 3.12, spec.z + spec.d / 2 + 1.94);
      this.rootGroup.add(valance);

      const signBacking = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(Math.min(5.2, awningW * 0.65), 0.58, 0.16)), this.darkMetalMat);
      signBacking.position.set(spec.x, baseY + 3.92, spec.z + spec.d / 2 + 0.14);
      this.rootGroup.add(signBacking);
      const signFace = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(Math.min(4.85, awningW * 0.6), 0.34, 0.08)),
        this.getTintMat(0xefe6d4, 0.45),
      );
      signFace.position.set(spec.x, baseY + 3.92, spec.z + spec.d / 2 + 0.22);
      this.rootGroup.add(signFace);
    }

    if (spec.neonAccentColor !== undefined) {
      const neonMat =
        spec.neonAccentColor === 0x2ef2ff
          ? this.neonCyanMat
          : spec.neonAccentColor === 0xffba2b
            ? this.neonGoldMat
            : this.neonPinkMat;
      const stripW = spec.w * 0.74;
      const housing = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(stripW + 0.45, 0.58, 0.24)), this.darkMetalMat);
      housing.position.set(spec.x, baseY + 4.45, spec.z + spec.d / 2 + 0.12);
      this.rootGroup.add(housing);
      const strip = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(stripW, 0.26, 0.14)), neonMat);
      strip.position.set(spec.x, baseY + 4.45, spec.z + spec.d / 2 + 0.24);
      this.rootGroup.add(strip);

      // Matching subtle rooftop neon crown bar for rich district skyline glow
      const crownStrip = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(spec.w * 0.64, 0.22, 0.16)),
        neonMat,
      );
      crownStrip.position.set(spec.x, roofY + 0.56, spec.z + spec.d / 2 + 0.16);
      this.rootGroup.add(crownStrip);
    }
  }

  private placeTree(x: number, z: number, groundY: number, scale = 1.0, withCollider = true): void {
    // Concrete curb planter bed + soil mulch base around tree trunk stays static
    const planterRimMat = this.getTintMat(0x8c877c, 0.88);
    const mulchMat = this.getTintMat(0x3a2c20, 0.96);
    this.addVisualBoxOnly(x, groundY, z, 1.55 * scale, 0.11, 1.55 * scale, planterRimMat, false, true);
    this.addVisualBoxOnly(x, groundY + 0.05, z, 1.28 * scale, 0.08, 1.28 * scale, mulchMat, false, true);

    this.treePhysics.addTree(`tree-${++this.propSeq}-${Math.round(x)}-${Math.round(z)}`, x, z, groundY, scale, withCollider);
  }

  private placeStreetLight(x: number, z: number, yaw: number): void {
    const group = new THREE.Group();
    group.position.set(x, SIDEWALK_TOP_Y, z);
    group.rotation.y = yaw;

    const poleH = 6.2;
    const plinth = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.18, 0.28, 0.85, 8)), this.darkMetalMat);
    plinth.position.y = 0.425;
    group.add(plinth);

    const pole = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.09, 0.14, poleH - 0.8, 7)), this.darkMetalMat);
    pole.position.y = 0.8 + (poleH - 0.8) / 2;
    group.add(pole);

    const arm = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.12, 0.12, 1.85)), this.darkMetalMat);
    arm.position.set(0, poleH - 0.18, 0.82);
    arm.rotation.x = -0.09;
    group.add(arm);

    const hood = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.38, 0.14, 0.68)), this.darkMetalMat);
    hood.position.set(0, poleH - 0.11, 1.65);
    group.add(hood);

    const bulb = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.3, 0.08, 0.52)), this.lampGlowMat);
    bulb.position.set(0, poleH - 0.19, 1.65);
    group.add(bulb);

    // Warm night pavement illumination pool (zero extra WebGL point lights, faded dynamically by TimeOfDaySystem)
    const pool = new THREE.Mesh(this.trackGeo(new THREE.CircleGeometry(3.1, 12)), this.lampPoolMat);
    pool.rotation.x = -Math.PI * 0.5;
    pool.position.set(0, 0.015, 0.35);
    group.add(pool);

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

  private placeBench(x: number, z: number, yaw: number, groundY: number, _withCollider = true): void {
    this.destructibles.addBench(`bench-${++this.propSeq}`, x, groundY, z, yaw);
    this.blueprint.benchAnchors.push({
      id: `bench-${x}-${z}`,
      x,
      y: groundY,
      z,
      yaw,
    });
  }

  private placeCrateCluster(x: number, z: number, groundY: number): void {
    this.destructibles.addCrate(`crate-${++this.propSeq}`, x - 0.8, groundY, z, 1.25);
    this.destructibles.addCrate(`crate-${++this.propSeq}`, x + 0.65, groundY, z + 0.2, 1.0);
    this.destructibles.addCrate(`crate-${++this.propSeq}`, x - 0.65, groundY + 1.25, z, 0.95);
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
    const surroundMat = this.getTintMat(0x282d36, 0.78, 0.14);
    const kickplateMat = this.getTintMat(0x414650, 0.85);
    const interiorBackMat = this.getTintMat(0x10131a, 0.92);
    const doorGlassMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x1e2c3a,
        emissive: b.signColor,
        emissiveIntensity: 0.42,
        roughness: 0.2,
        metalness: 0.35,
      }),
    );

    // Solid opaque architectural storefront surround backing so stretched building windows never bleed behind shop doors/windows
    const backWall = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(7.2, 3.65, 0.26)), interiorBackMat);
    backWall.position.set(0, 1.825, -0.06);
    group.add(backWall);

    // Architectural fascia band + flanking stone/metal piers
    const fascia = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(7.36, 0.72, 0.38)), surroundMat);
    fascia.position.set(0, 3.3, 0.04);
    group.add(fascia);

    for (const px of [-3.52, -1.25, 1.25, 3.52]) {
      const pier = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(Math.abs(px) > 2 ? 0.32 : 0.24, 3.05, 0.34)),
        Math.abs(px) > 2 ? surroundMat : frameMat,
      );
      pier.position.set(px, 1.525, 0.07);
      group.add(pier);
    }

    // Left & right storefront display windows (real breakable display glass!) above kickplates
    for (const wx of [-2.38, 2.38]) {
      const kick = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(2.04, 0.74, 0.3)), kickplateMat);
      kick.position.set(wx, 0.37, 0.04);
      group.add(kick);

      this.destructibles.addGlassWindow({
        id: `store-win-${b.id}-${wx < 0 ? 'L' : 'R'}`,
        x: b.doorX + wx,
        yBottom: b.doorY + 0.76,
        z: b.doorZ + 0.14,
        w: 1.98,
        h: 2.02,
        d: 0.1,
        maxHp: 35,
        includeRecessBacking: false,
      });
    }

    const lintel = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(2.74, 0.32, 0.42)), frameMat);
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
        emissiveIntensity: 1.08,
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

    // Bright street-visible entrance beacon ring & translucent light column so shops are unmistakable
    const beaconRing = new THREE.Mesh(
      this.trackGeo(new THREE.RingGeometry(0.95, 1.32, 24)),
      this.trackMat(
        new THREE.MeshBasicMaterial({
          color: b.signColor,
          transparent: true,
          opacity: 0.85,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
      ),
    );
    beaconRing.rotation.x = -Math.PI * 0.5;
    beaconRing.position.set(0, 0.05, 1.65);
    group.add(beaconRing);

    const beaconPillar = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.92, 1.15, 3.4, 16, 1, true)),
      this.trackMat(
        new THREE.MeshBasicMaterial({
          color: b.signColor,
          transparent: true,
          opacity: 0.16,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
      ),
    );
    beaconPillar.position.set(0, 1.72, 1.65);
    group.add(beaconPillar);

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

    // Detailed vending cabinet trim + illuminated drink showcase on both front/back for visibility from any angle
    const trimCap = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(1.2, 0.14, 0.9)), this.darkMetalMat);
    trimCap.position.set(0, 2.06, 0);
    group.add(trimCap);

    const basePlinth = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(1.18, 0.14, 0.88)), this.darkMetalMat);
    basePlinth.position.set(0, 0.07, 0);
    group.add(basePlinth);

    for (const zSign of [-1, 1] as const) {
      const glassFront = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(0.76, 1.12, 0.06)),
        this.neonCyanMat,
      );
      glassFront.position.set(-0.1, 1.28, zSign * 0.42);
      group.add(glassFront);

      const keypad = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(0.18, 0.44, 0.08)),
        this.darkMetalMat,
      );
      keypad.position.set(0.4, 1.26, zSign * 0.42);
      group.add(keypad);

      const slot = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(0.74, 0.26, 0.09)),
        this.darkMetalMat,
      );
      slot.position.set(-0.08, 0.42, zSign * 0.43);
      group.add(slot);
    }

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

  private buildHorizonSkyline(): void {
    // Textured distant perimeter buildings using real window facades (never flat untextured shadows!)
    const count = 24;
    const baseRadius = 415;
    const facadeMats = [
      this.trackMat(
        new THREE.MeshStandardMaterial({
          map: this.textures.glassFacade,
          emissive: 0xffe0a8,
          emissiveMap: this.textures.glassEmissive,
          emissiveIntensity: 0.45,
          roughness: 0.45,
          metalness: 0.25,
        }),
      ),
      this.trackMat(
        new THREE.MeshStandardMaterial({
          map: this.textures.stuccoFacade,
          emissive: 0xffd596,
          emissiveMap: this.textures.stuccoEmissive,
          emissiveIntensity: 0.42,
          roughness: 0.78,
          metalness: 0.05,
        }),
      ),
      this.trackMat(
        new THREE.MeshStandardMaterial({
          map: this.textures.brickFacade,
          emissive: 0xffcf88,
          emissiveMap: this.textures.brickEmissive,
          emissiveIntensity: 0.4,
          roughness: 0.82,
          metalness: 0.05,
        }),
      ),
    ];
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2;
      const hash = Math.abs(Math.sin(i * 12.9898 + 78.233));
      const r = baseRadius + hash * 28;
      const x = Math.cos(angle) * r;
      const z = Math.sin(angle) * r;
      const w = 20 + hash * 16;
      const d = 18 + ((i * 7) % 11) * 1.4;
      const h = 22 + Math.abs(Math.cos(i * 3.17)) * 28;
      const mat = facadeMats[i % facadeMats.length];

      const geo = this.trackGeo(new THREE.BoxGeometry(w, h, d));
      this.scaleBoxUVsForWorldSize(geo, w, h, d, 12, 12);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(x, h * 0.5 - 0.2, z);
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      this.rootGroup.add(mesh);

      // Subtle roof trim cap
      this.addVisualBoxOnly(x, h - 0.2, z, w + 0.5, 0.8, d + 0.5, this.darkMetalMat, false, false);
    }
  }

  public dispose(): void {
    this.lampPoolTex.dispose();
    for (const m of this.materials) m.dispose();
    for (const g of this.geometries) g.dispose();
  }
}
