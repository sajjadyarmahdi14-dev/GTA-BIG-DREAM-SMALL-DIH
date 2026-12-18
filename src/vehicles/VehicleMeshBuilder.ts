import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  batchGroupMeshes,
  batchOpaquePivotToVertexColors,
  createColoredNonIndexedGeo,
} from '../world/GeometryBatcher.ts';
import type { VehicleHandlingSpec } from './VehicleTypes.ts';

export interface BuiltVehicleMesh {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  frontCrumpleGroup: THREE.Group;
  rearCrumpleGroup: THREE.Group;
  frontSteerPivots: [THREE.Group, THREE.Group];
  wheelSpinGroups: THREE.Group[];
  brakeLightMaterial: THREE.MeshStandardMaterial;
  policeRedMat?: THREE.MeshStandardMaterial;
  policeBlueMat?: THREE.MeshStandardMaterial;
  applyWreckAppearance: (charred: boolean) => void;
  dispose: () => void;
}

export class VehicleMeshBuilder {
  private sharedMaterials: THREE.Material[] = [];
  private sharedGeometries: THREE.BufferGeometry[] = [];
  private boxCache = new Map<string, THREE.BoxGeometry>();
  private wheelGeoCache = new Map<string, THREE.BufferGeometry>();
  private paintMaterials = new Map<number, THREE.MeshStandardMaterial>();

  private wheelMat: THREE.MeshStandardMaterial;
  private bodyVertexMat: THREE.MeshStandardMaterial;
  private glassMat: THREE.MeshStandardMaterial;
  private darkTrimMat: THREE.MeshStandardMaterial;
  private chromeMat: THREE.MeshStandardMaterial;
  private headlightMat: THREE.MeshStandardMaterial;
  private taxiSignMat: THREE.MeshStandardMaterial;
  private cargoBoxMat: THREE.MeshStandardMaterial;
  private plateMat: THREE.MeshStandardMaterial;
  private bedMat: THREE.MeshStandardMaterial;

  constructor() {
    this.wheelMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.65,
        metalness: 0.25,
      }),
    );
    this.bodyVertexMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.42,
        metalness: 0.28,
      }),
    );
    this.glassMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x203546,
        roughness: 0.08,
        metalness: 0.62,
        transparent: true,
        opacity: 0.36,
        depthWrite: false,
      }),
    );
    this.darkTrimMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x25282e, roughness: 0.75 }),
    );
    this.chromeMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xd9dde3, roughness: 0.25, metalness: 0.85 }),
    );
    this.headlightMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xfff5d6,
        emissive: 0xffe49e,
        emissiveIntensity: 0.92,
        roughness: 0.16,
      }),
    );
    this.taxiSignMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffe27a,
        emissive: 0xffb829,
        emissiveIntensity: 1.15,
        roughness: 0.22,
      }),
    );
    this.cargoBoxMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xd8dce0, roughness: 0.72 }),
    );
    this.plateMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xe6dec8, roughness: 0.65 }),
    );
    this.bedMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x2a2d33, roughness: 0.9 }),
    );
  }

  public getHeadlightMaterial(): THREE.MeshStandardMaterial {
    return this.headlightMat;
  }

  private trackMat<T extends THREE.Material>(m: T): T {
    this.sharedMaterials.push(m);
    return m;
  }

  private trackGeo<T extends THREE.BufferGeometry>(g: T): T {
    this.sharedGeometries.push(g);
    return g;
  }

  private getPaintMaterial(color: number): THREE.MeshStandardMaterial {
    let mat = this.paintMaterials.get(color);
    if (!mat) {
      mat = this.trackMat(
        new THREE.MeshStandardMaterial({
          color,
          roughness: 0.24,
          metalness: 0.48,
        }),
      );
      this.paintMaterials.set(color, mat);
    }
    return mat;
  }

  private getBoxGeo(w: number, h: number, d: number): THREE.BoxGeometry {
    const key = `${w.toFixed(3)}_${h.toFixed(3)}_${d.toFixed(3)}`;
    let g = this.boxCache.get(key);
    if (!g) {
      g = this.trackGeo(new THREE.BoxGeometry(w, h, d));
      this.boxCache.set(key, g);
    }
    return g;
  }

  private getSharedWheelGeo(radius: number, width: number): THREE.BufferGeometry {
    const key = `${radius.toFixed(3)}_${width.toFixed(3)}`;
    let cached = this.wheelGeoCache.get(key);
    if (cached) return cached;

    const tireRaw = new THREE.CylinderGeometry(radius, radius, width, 14);
    const rimRaw = new THREE.CylinderGeometry(radius * 0.58, radius * 0.58, width + 0.02, 10);
    const spokeRaw = new THREE.BoxGeometry(width + 0.03, radius * 0.92, radius * 0.16);

    const tireG = createColoredNonIndexedGeo(tireRaw, 0x1b1d22, undefined, Math.PI / 2);
    const rimG = createColoredNonIndexedGeo(rimRaw, 0xc2c8d1, undefined, Math.PI / 2);
    const spokeG = createColoredNonIndexedGeo(spokeRaw, 0x25282e);

    tireRaw.dispose();
    rimRaw.dispose();
    spokeRaw.dispose();

    const merged = mergeGeometries([tireG, rimG, spokeG], false);
    tireG.dispose();
    rimG.dispose();
    spokeG.dispose();

    cached = this.trackGeo(merged ?? new THREE.CylinderGeometry(radius, radius, width, 12));
    this.wheelGeoCache.set(key, cached);
    return cached;
  }

  private addBox(
    parent: THREE.Object3D,
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    mat: THREE.Material,
    castShadow = true,
    rotX = 0,
  ): THREE.Mesh {
    const mesh = new THREE.Mesh(this.getBoxGeo(w, h, d), mat);
    mesh.position.set(x, y, z);
    if (rotX !== 0) mesh.rotation.x = rotX;
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  private createWheel(radius: number, width: number): THREE.Group {
    const spinGroup = new THREE.Group();
    const wheelMesh = new THREE.Mesh(this.getSharedWheelGeo(radius, width), this.wheelMat);
    wheelMesh.castShadow = true;
    spinGroup.add(wheelMesh);
    return spinGroup;
  }

  private createTaperedCabinGeo(
    wBottom: number,
    lenBottom: number,
    wTop: number,
    lenTop: number,
    h: number,
    zShiftTop = 0.08,
  ): THREE.BufferGeometry {
    const xb = wBottom * 0.5;
    const xt = wTop * 0.5;
    const zbF = -lenBottom * 0.5;
    const zbR = lenBottom * 0.5;
    const ztF = -lenTop * 0.5 + zShiftTop;
    const ztR = lenTop * 0.5 + zShiftTop;

    // 8 vertices of tapered greenhouse frustum
    const v = [
      [-xb, 0, zbF], [xb, 0, zbF], [xb, 0, zbR], [-xb, 0, zbR],
      [-xt, h, ztF], [xt, h, ztF], [xt, h, ztR], [-xt, h, ztR],
    ];
    const quads = [
      [0, 1, 5, 4], // front windshield
      [2, 3, 7, 6], // rear window
      [3, 0, 4, 7], // left side window
      [1, 2, 6, 5], // right side window
      [4, 5, 6, 7], // roof glass top
    ];
    const positions: number[] = [];
    for (const [a, b, c, d] of quads) {
      positions.push(
        ...v[a], ...v[b], ...v[c],
        ...v[a], ...v[c], ...v[d],
      );
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.computeVertexNormals();
    return this.trackGeo(geo);
  }

  private addSlopedStrut(
    parent: THREE.Object3D,
    x1: number,
    y1: number,
    z1: number,
    x2: number,
    y2: number,
    z2: number,
    thickness: number,
    mat: THREE.Material,
  ): void {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const dz = z2 - z1;
    const len = Math.hypot(dx, dy, dz);
    const mesh = new THREE.Mesh(this.getBoxGeo(thickness, len, thickness), mat);
    mesh.position.set((x1 + x2) * 0.5, (y1 + y2) * 0.5, (z1 + z2) * 0.5);
    const dir = new THREE.Vector3(dx, dy, dz).normalize();
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
  }

  private addOpenCabin(
    bodyGroup: THREE.Group,
    w: number,
    roofZ: number,
    cabinLen: number,
    baseY: number,
    cabinH: number,
    paintMat: THREE.Material,
    taperLen = 0.72,
    taperWidth = 0.84,
  ): void {
    const roofY = baseY + cabinH;
    const pillarW = 0.085;
    const wBottom = w - 0.24;
    const wTop = wBottom * taperWidth;
    const lenTop = cabinLen * taperLen;
    const zShiftTop = 0.1;

    const xBot = wBottom * 0.5 - 0.04;
    const xTop = wTop * 0.5 - 0.04;
    const zBotF = roofZ - cabinLen * 0.48;
    const zBotR = roofZ + cabinLen * 0.48;
    const zTopF = roofZ - lenTop * 0.48 + zShiftTop;
    const zTopR = roofZ + lenTop * 0.48 + zShiftTop;

    // Tapered A-pillars, B-pillars & C-pillars forming an automotive fastback/sedan greenhouse
    for (const s of [-1, 1]) {
      this.addSlopedStrut(bodyGroup, s * xBot, baseY, zBotF, s * xTop, roofY, zTopF, pillarW, paintMat);
      this.addSlopedStrut(bodyGroup, s * xBot, baseY, roofZ + 0.05, s * xTop, roofY, roofZ + 0.08, pillarW * 1.1, this.darkTrimMat);
      this.addSlopedStrut(bodyGroup, s * xBot, baseY, zBotR, s * xTop, roofY, zTopR, pillarW, paintMat);
    }

    // Sleek cambered roof panel matching narrowed greenhouse crown
    this.addBox(bodyGroup, wTop, 0.075, lenTop, 0, roofY, roofZ + zShiftTop, paintMat);

    // Subtle interior seats & headrest silhouettes visible through glass
    this.addBox(bodyGroup, 0.36, 0.42, 0.09, -0.38, baseY + 0.14, roofZ + 0.16, this.darkTrimMat, false);
    this.addBox(bodyGroup, 0.36, 0.42, 0.09, 0.38, baseY + 0.14, roofZ + 0.16, this.darkTrimMat, false);

    // Seamless tapered windshield + side/rear glass shell
    const glassMesh = new THREE.Mesh(
      this.createTaperedCabinGeo(wBottom - 0.04, cabinLen - 0.08, wTop - 0.04, lenTop - 0.08, cabinH * 0.96, zShiftTop),
      this.glassMat,
    );
    glassMesh.position.set(0, baseY, roofZ);
    glassMesh.receiveShadow = true;
    bodyGroup.add(glassMesh);
  }

  public build(spec: VehicleHandlingSpec, color: number, isPolice = false): BuiltVehicleMesh {
    const root = new THREE.Group();
    const bodyGroup = new THREE.Group();
    const frontCrumpleGroup = new THREE.Group();
    const rearCrumpleGroup = new THREE.Group();
    root.add(bodyGroup);
    bodyGroup.add(frontCrumpleGroup, rearCrumpleGroup);

    const paintMat = this.getPaintMaterial(isPolice ? 0x161b24 : color);
    const doorWhiteMat = isPolice ? this.getPaintMaterial(0xf1f3f6) : paintMat;
    const brakeLightMaterial = new THREE.MeshStandardMaterial({
      color: 0xb82222,
      emissive: 0x771010,
      emissiveIntensity: 0.45,
      roughness: 0.25,
    });
    let policeRedMat: THREE.MeshStandardMaterial | undefined;
    let policeBlueMat: THREE.MeshStandardMaterial | undefined;

    const w = spec.halfWidth * 2;
    const l = spec.halfLength * 2;
    const wr = spec.wheelRadius;
    const clearance = wr * 0.62;

    if (spec.kind === 'sedan' || spec.kind === 'taxi') {
      // Lower body chassis + sculpted hood & trunk
      this.addBox(bodyGroup, w - 0.06, 0.56, l - 0.14, 0, clearance + 0.28, 0, paintMat);
      if (isPolice) {
        // White police doors & roof
        this.addBox(bodyGroup, w - 0.02, 0.48, 1.85, 0, clearance + 0.32, 0.08, doorWhiteMat);
      } else if (spec.kind === 'taxi') {
        // Side dark cab stripe
        this.addBox(bodyGroup, w - 0.01, 0.14, l * 0.62, 0, clearance + 0.34, 0.05, this.darkTrimMat, false);
      }
      // Sloped aerodynamic hood & sculpted trunk decklid
      this.addBox(bodyGroup, w - 0.18, 0.14, 1.38, 0, clearance + 0.58, -1.26, paintMat, true, 0.085);
      this.addBox(bodyGroup, w - 0.2, 0.12, 1.06, 0, clearance + 0.57, 1.44, paintMat, true, -0.055);
      // Side rocker skirts & subtle trunk lip spoiler for sleeker non-boxy profile
      this.addBox(bodyGroup, w + 0.04, 0.09, l * 0.54, 0, clearance + 0.07, 0.04, this.darkTrimMat, false);
      this.addBox(bodyGroup, w - 0.26, 0.06, 0.16, 0, clearance + 0.65, l / 2 - 0.16, this.darkTrimMat, false);
      // Recessed rear license plate backing
      this.addBox(rearCrumpleGroup, 0.44, 0.15, 0.05, 0, clearance + 0.34, l / 2 - 0.02, this.chromeMat, false);
      // Open-interior tapered cabin greenhouse & crisp mirror caps
      this.addOpenCabin(bodyGroup, w, 0.1, 1.98, clearance + 0.55, 0.47, isPolice ? doorWhiteMat : paintMat, 0.7, 0.82);
      // Side mirrors
      this.addBox(bodyGroup, 0.16, 0.11, 0.18, -w / 2 - 0.04, clearance + 0.64, -0.68, this.darkTrimMat, false);
      this.addBox(bodyGroup, 0.16, 0.11, 0.18, w / 2 + 0.04, clearance + 0.64, -0.68, this.darkTrimMat, false);
      // Bumpers & grille inside deformable front/rear crumple groups
      this.addBox(frontCrumpleGroup, w, 0.18, 0.22, 0, clearance + 0.14, -l / 2 + 0.04, isPolice ? this.darkTrimMat : this.chromeMat);
      this.addBox(rearCrumpleGroup, w, 0.18, 0.22, 0, clearance + 0.14, l / 2 - 0.04, this.chromeMat);
      this.addBox(frontCrumpleGroup, w * 0.46, 0.22, 0.08, 0, clearance + 0.36, -l / 2 + 0.04, this.darkTrimMat, false);
      if (spec.kind === 'taxi') {
        this.addBox(bodyGroup, 0.52, 0.18, 0.24, 0, clearance + 1.12, 0.02, this.taxiSignMat, false);
      }
      if (isPolice) {
        // Front pushbar & roof red/blue lightbar
        this.addBox(bodyGroup, w * 0.54, 0.34, 0.14, 0, clearance + 0.36, -l / 2 - 0.04, this.darkTrimMat);
        policeRedMat = new THREE.MeshStandardMaterial({
          color: 0xff2c2c,
          emissive: 0xff1e1e,
          emissiveIntensity: 0.9,
          roughness: 0.2,
        });
        policeBlueMat = new THREE.MeshStandardMaterial({
          color: 0x2c8cff,
          emissive: 0x2080ff,
          emissiveIntensity: 0.9,
          roughness: 0.2,
        });
        const barY = clearance + 1.1;
        this.addBox(bodyGroup, 0.26, 0.09, 0.22, 0, barY, 0.04, this.chromeMat, false);
        this.addBox(bodyGroup, 0.38, 0.11, 0.24, -0.32, barY, 0.04, policeRedMat, false);
        this.addBox(bodyGroup, 0.38, 0.11, 0.24, 0.32, barY, 0.04, policeBlueMat, false);
      }
    } else if (spec.kind === 'sports') {
      // Low aerodynamic chassis
      this.addBox(bodyGroup, w - 0.04, 0.45, l - 0.1, 0, clearance + 0.23, 0, paintMat);
      // Front splitter & rear diffuser
      this.addBox(frontCrumpleGroup, w + 0.04, 0.09, 0.32, 0, clearance + 0.06, -l / 2 + 0.1, this.darkTrimMat);
      this.addBox(rearCrumpleGroup, w - 0.14, 0.14, 0.28, 0, clearance + 0.1, l / 2 - 0.08, this.darkTrimMat);
      // Racing hood scoop / vent
      this.addBox(bodyGroup, 0.64, 0.08, 0.95, 0, clearance + 0.47, -1.15, this.darkTrimMat, false);
      // Swept fastback open-interior tapered cabin
      this.addOpenCabin(bodyGroup, w - 0.06, 0.12, 1.85, clearance + 0.44, 0.41, paintMat, 0.62, 0.78);
      // Rear spoiler wing
      this.addBox(bodyGroup, 0.1, 0.22, 0.18, -0.62, clearance + 0.54, l / 2 - 0.28, this.darkTrimMat);
      this.addBox(bodyGroup, 0.1, 0.22, 0.18, 0.62, clearance + 0.54, l / 2 - 0.28, this.darkTrimMat);
      this.addBox(bodyGroup, w - 0.16, 0.07, 0.32, 0, clearance + 0.66, l / 2 - 0.26, this.darkTrimMat);
      // Twin exhaust pipes
      this.addBox(bodyGroup, 0.14, 0.1, 0.16, -0.52, clearance + 0.12, l / 2, this.chromeMat, false);
      this.addBox(bodyGroup, 0.14, 0.1, 0.16, 0.52, clearance + 0.12, l / 2, this.chromeMat, false);
    } else if (spec.kind === 'suv') {
      // High-clearance SUV chassis + rugged trim skirt
      this.addBox(bodyGroup, w - 0.06, 0.64, l - 0.12, 0, clearance + 0.33, 0, paintMat);
      this.addBox(bodyGroup, w + 0.02, 0.16, l - 0.06, 0, clearance + 0.12, 0, this.darkTrimMat);
      // Long 4-door tapered SUV cabin
      this.addOpenCabin(bodyGroup, w + 0.02, 0.4, 2.86, clearance + 0.63, 0.58, paintMat, 0.84, 0.88);
      // Roof rack rails
      this.addBox(bodyGroup, 0.08, 0.08, 2.3, -0.68, clearance + 1.29, 0.45, this.darkTrimMat, false);
      this.addBox(bodyGroup, 0.08, 0.08, 2.3, 0.68, clearance + 1.29, 0.45, this.darkTrimMat, false);
      this.addBox(bodyGroup, 1.44, 0.06, 0.12, 0, clearance + 1.29, -0.35, this.darkTrimMat, false);
      this.addBox(bodyGroup, 1.44, 0.06, 0.12, 0, clearance + 1.29, 1.15, this.darkTrimMat, false);
      // Front bull bar + tailgate spare wheel
      this.addBox(frontCrumpleGroup, w * 0.58, 0.28, 0.16, 0, clearance + 0.34, -l / 2 - 0.02, this.chromeMat);
      const spare = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(0.36, 0.36, 0.24, 14)),
        this.darkTrimMat,
      );
      spare.rotation.x = Math.PI / 2;
      spare.position.set(0, clearance + 0.68, l / 2 + 0.08);
      spare.castShadow = true;
      bodyGroup.add(spare);
    } else if (spec.kind === 'truck') {
      // Heavy Industrial Box Freight Truck
      this.addBox(bodyGroup, w - 0.12, 0.48, l - 0.12, 0, clearance + 0.24, 0, this.darkTrimMat);
      this.addBox(frontCrumpleGroup, w - 0.06, 0.2, 0.26, 0, clearance + 0.14, -l / 2 + 0.06, this.chromeMat);
      this.addBox(rearCrumpleGroup, w - 0.06, 0.22, 0.28, 0, clearance + 0.16, l / 2 - 0.06, this.darkTrimMat);
      // Forward painted cab
      this.addBox(bodyGroup, w - 0.16, 0.85, 1.85, 0, clearance + 0.85, -l / 2 + 1.02, paintMat);
      this.addOpenCabin(bodyGroup, w - 0.16, -l / 2 + 1.1, 1.65, clearance + 1.25, 0.56, paintMat);
      this.addBox(bodyGroup, w - 0.34, 0.5, 0.22, 0, clearance + 1.48, -l / 2 + 0.3, this.glassMat, false, -0.2);
      // Dual heavy mirrors
      this.addBox(bodyGroup, 0.14, 0.32, 0.16, -w / 2 - 0.04, clearance + 1.38, -l / 2 + 0.55, this.darkTrimMat, false);
      this.addBox(bodyGroup, 0.14, 0.32, 0.16, w / 2 + 0.04, clearance + 1.38, -l / 2 + 0.55, this.darkTrimMat, false);
      // Enclosed white cargo container box behind cab
      const cargoLen = l - 2.15;
      const cargoZ = 0.92;
      this.addBox(bodyGroup, w, 1.85, cargoLen, 0, clearance + 1.4, cargoZ, this.cargoBoxMat);
      this.addBox(bodyGroup, w + 0.04, 0.12, cargoLen + 0.04, 0, clearance + 2.34, cargoZ, this.darkTrimMat, false);
      this.addBox(bodyGroup, 0.16, 0.12, 0.08, -0.55, clearance + 2.28, cargoZ - cargoLen / 2 - 0.02, this.taxiSignMat, false);
      this.addBox(bodyGroup, 0.16, 0.12, 0.08, 0.55, clearance + 2.28, cargoZ - cargoLen / 2 - 0.02, this.taxiSignMat, false);
    } else {
      // Pickup truck: front cab + recessed rear cargo bed
      this.addBox(bodyGroup, w - 0.06, 0.56, l - 0.14, 0, clearance + 0.28, 0, paintMat);
      this.addBox(frontCrumpleGroup, w, 0.18, 0.24, 0, clearance + 0.12, -l / 2 + 0.04, this.chromeMat);
      this.addBox(rearCrumpleGroup, w, 0.18, 0.24, 0, clearance + 0.12, l / 2 - 0.04, this.chromeMat);
      // 2-seat open cab
      this.addOpenCabin(bodyGroup, w, -0.45, 1.56, clearance + 0.56, 0.54, paintMat);
      this.addBox(bodyGroup, w - 0.26, 0.42, 0.42, 0, clearance + 0.79, -1.24, this.glassMat, false, -0.34);
      // Recessed cargo bed floor + side bed walls + tailgate
      this.addBox(bodyGroup, w - 0.38, 0.08, 1.95, 0, clearance + 0.56, 1.38, this.bedMat, false);
      this.addBox(bodyGroup, 0.15, 0.34, 2.0, -w / 2 + 0.12, clearance + 0.72, 1.38, paintMat);
      this.addBox(bodyGroup, 0.15, 0.34, 2.0, w / 2 - 0.12, clearance + 0.72, 1.38, paintMat);
      this.addBox(bodyGroup, w - 0.12, 0.34, 0.14, 0, clearance + 0.72, l / 2 - 0.14, paintMat);
      // Rollbar behind cab
      this.addBox(bodyGroup, w - 0.32, 0.08, 0.1, 0, clearance + 1.12, 0.48, this.darkTrimMat, false);
      this.addBox(bodyGroup, 0.1, 0.44, 0.1, -0.78, clearance + 0.9, 0.48, this.darkTrimMat, false);
      this.addBox(bodyGroup, 0.1, 0.44, 0.1, 0.78, clearance + 0.9, 0.48, this.darkTrimMat, false);
    }

    // Headlights (-Z front) & Taillights (+Z rear) & License Plates
    const lightY = clearance + 0.36;
    const frontZ = -l / 2 + 0.04;
    const rearZ = l / 2 - 0.04;
    const lx = w * 0.34;
    this.addBox(bodyGroup, 0.3, 0.14, 0.08, -lx, lightY, frontZ, this.headlightMat, false);
    this.addBox(bodyGroup, 0.3, 0.14, 0.08, lx, lightY, frontZ, this.headlightMat, false);
    this.addBox(bodyGroup, 0.32, 0.14, 0.08, -lx, lightY, rearZ, brakeLightMaterial, false);
    this.addBox(bodyGroup, 0.32, 0.14, 0.08, lx, lightY, rearZ, brakeLightMaterial, false);
    this.addBox(bodyGroup, 0.36, 0.14, 0.04, 0, clearance + 0.24, rearZ + 0.02, this.plateMat, false);

      // Wheel arch flares above front & rear wheels for grounded stance
      const wheelFlareZ = [-spec.wheelBase * 0.5, spec.wheelBase * 0.5];
      for (const fz of wheelFlareZ) {
        for (const sx of [-w * 0.5 + 0.03, w * 0.5 - 0.03]) {
          this.addBox(bodyGroup, 0.09, 0.14, wr * 1.95, sx, clearance + 0.12, fz, this.darkTrimMat, false);
        }
      }

      // Wheels (front pair inside steer pivots)
    const wheelWidth = spec.kind === 'sports' ? 0.3 : 0.26;
    const halfTrack = spec.trackWidth / 2;
    const frontAxleZ = -spec.wheelBase / 2;
    const rearAxleZ = spec.wheelBase / 2;

    const flPivot = new THREE.Group();
    flPivot.position.set(-halfTrack, wr, frontAxleZ);
    const flSpin = this.createWheel(wr, wheelWidth);
    flPivot.add(flSpin);
    root.add(flPivot);

    const frPivot = new THREE.Group();
    frPivot.position.set(halfTrack, wr, frontAxleZ);
    const frSpin = this.createWheel(wr, wheelWidth);
    frPivot.add(frSpin);
    root.add(frPivot);

    const rlSpin = this.createWheel(wr, wheelWidth);
    rlSpin.position.set(-halfTrack, wr, rearAxleZ);
    root.add(rlSpin);

    const rrSpin = this.createWheel(wr, wheelWidth);
    rrSpin.position.set(halfTrack, wr, rearAxleZ);
    root.add(rrSpin);

    const localGeos: THREE.BufferGeometry[] = [];
    const perVehicleMat = this.bodyVertexMat.clone();
    batchOpaquePivotToVertexColors(frontCrumpleGroup, perVehicleMat, {
      castShadow: true,
      outMergedGeometries: localGeos,
    });
    batchOpaquePivotToVertexColors(rearCrumpleGroup, perVehicleMat, {
      castShadow: true,
      outMergedGeometries: localGeos,
    });
    batchOpaquePivotToVertexColors(bodyGroup, perVehicleMat, {
      castShadow: true,
      outMergedGeometries: localGeos,
    });
    batchGroupMeshes(bodyGroup, {
      dedupVisualMaterials: false,
      freezeMatrices: true,
      outMergedGeometries: localGeos,
    });

    return {
      root,
      bodyGroup,
      frontCrumpleGroup,
      rearCrumpleGroup,
      frontSteerPivots: [flPivot, frPivot],
      wheelSpinGroups: [flSpin, frSpin, rlSpin, rrSpin],
      brakeLightMaterial,
      policeRedMat,
      policeBlueMat,
      applyWreckAppearance: (charred: boolean) => {
        perVehicleMat.color.setHex(charred ? 0x2a2725 : 0xffffff);
        perVehicleMat.roughness = charred ? 0.92 : 0.42;
        perVehicleMat.metalness = charred ? 0.1 : 0.28;
      },
      dispose: () => {
        for (const g of localGeos) g.dispose();
        perVehicleMat.dispose();
        brakeLightMaterial.dispose();
        policeRedMat?.dispose();
        policeBlueMat?.dispose();
      },
    };
  }

  public dispose(): void {
    for (const m of this.sharedMaterials) m.dispose();
    for (const g of this.sharedGeometries) g.dispose();
  }
}
