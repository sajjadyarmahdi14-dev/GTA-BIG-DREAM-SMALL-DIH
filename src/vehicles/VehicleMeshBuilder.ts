import * as THREE from 'three';
import type { VehicleHandlingSpec } from './VehicleTypes.ts';

export interface BuiltVehicleMesh {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  frontSteerPivots: [THREE.Group, THREE.Group];
  wheelSpinGroups: THREE.Group[];
  brakeLightMaterial: THREE.MeshStandardMaterial;
  dispose: () => void;
}

export class VehicleMeshBuilder {
  private sharedMaterials: THREE.Material[] = [];
  private sharedGeometries: THREE.BufferGeometry[] = [];
  private paintMaterials = new Map<number, THREE.MeshStandardMaterial>();

  private tireMat: THREE.MeshStandardMaterial;
  private rimMat: THREE.MeshStandardMaterial;
  private glassMat: THREE.MeshStandardMaterial;
  private darkTrimMat: THREE.MeshStandardMaterial;
  private chromeMat: THREE.MeshStandardMaterial;
  private headlightMat: THREE.MeshStandardMaterial;
  private plateMat: THREE.MeshStandardMaterial;
  private bedMat: THREE.MeshStandardMaterial;

  constructor() {
    this.tireMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x1b1d22, roughness: 0.88 }),
    );
    this.rimMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xc2c8d1, roughness: 0.35, metalness: 0.72 }),
    );
    this.glassMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x1e2c38,
        roughness: 0.16,
        metalness: 0.55,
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
        emissiveIntensity: 0.55,
        roughness: 0.2,
      }),
    );
    this.plateMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xe6dec8, roughness: 0.65 }),
    );
    this.bedMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x2a2d33, roughness: 0.9 }),
    );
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
          roughness: 0.38,
          metalness: 0.32,
        }),
      );
      this.paintMaterials.set(color, mat);
    }
    return mat;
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
    const mesh = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(w, h, d)), mat);
    mesh.position.set(x, y, z);
    if (rotX !== 0) mesh.rotation.x = rotX;
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  private createWheel(radius: number, width: number): THREE.Group {
    const spinGroup = new THREE.Group();

    const tire = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(radius, radius, width, 16)),
      this.tireMat,
    );
    tire.rotation.z = Math.PI / 2;
    tire.castShadow = true;
    spinGroup.add(tire);

    const rim = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(radius * 0.58, radius * 0.58, width + 0.02, 12)),
      this.rimMat,
    );
    rim.rotation.z = Math.PI / 2;
    spinGroup.add(rim);

    // Cross spokes so wheel rotation is visibly readable while driving
    const spoke = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(width + 0.03, radius * 0.92, radius * 0.16)),
      this.darkTrimMat,
    );
    spinGroup.add(spoke);

    return spinGroup;
  }

  public build(spec: VehicleHandlingSpec, color: number): BuiltVehicleMesh {
    const root = new THREE.Group();
    const bodyGroup = new THREE.Group();
    root.add(bodyGroup);

    const paintMat = this.getPaintMaterial(color);
    const brakeLightMaterial = new THREE.MeshStandardMaterial({
      color: 0xb82222,
      emissive: 0x771010,
      emissiveIntensity: 0.45,
      roughness: 0.25,
    });

    const w = spec.halfWidth * 2;
    const l = spec.halfLength * 2;
    const wr = spec.wheelRadius;
    const clearance = wr * 0.62;

    if (spec.kind === 'sedan') {
      // Lower body chassis + sculpted hood & trunk
      this.addBox(bodyGroup, w - 0.06, 0.56, l - 0.14, 0, clearance + 0.28, 0, paintMat);
      this.addBox(bodyGroup, w - 0.2, 0.16, 1.35, 0, clearance + 0.6, -1.25, paintMat);
      this.addBox(bodyGroup, w - 0.22, 0.12, 1.05, 0, clearance + 0.58, 1.45, paintMat);
      // Cabin & greenhouse glass
      this.addBox(bodyGroup, w - 0.26, 0.48, 2.05, 0, clearance + 0.78, 0.1, paintMat);
      this.addBox(bodyGroup, w - 0.22, 0.34, 1.5, 0, clearance + 0.79, 0.08, this.glassMat, false);
      // Sloped windshield & rear glass accents
      this.addBox(bodyGroup, w - 0.3, 0.38, 0.55, 0, clearance + 0.72, -0.78, this.glassMat, false, -0.45);
      this.addBox(bodyGroup, w - 0.3, 0.35, 0.5, 0, clearance + 0.72, 0.98, this.glassMat, false, 0.42);
      // Side mirrors
      this.addBox(bodyGroup, 0.16, 0.11, 0.18, -w / 2 - 0.04, clearance + 0.64, -0.68, this.darkTrimMat, false);
      this.addBox(bodyGroup, 0.16, 0.11, 0.18, w / 2 + 0.04, clearance + 0.64, -0.68, this.darkTrimMat, false);
      // Bumpers & grille
      this.addBox(bodyGroup, w, 0.18, 0.22, 0, clearance + 0.14, -l / 2 + 0.04, this.chromeMat);
      this.addBox(bodyGroup, w, 0.18, 0.22, 0, clearance + 0.14, l / 2 - 0.04, this.chromeMat);
      this.addBox(bodyGroup, w * 0.46, 0.22, 0.08, 0, clearance + 0.36, -l / 2 + 0.04, this.darkTrimMat, false);
    } else if (spec.kind === 'sports') {
      // Low aerodynamic chassis
      this.addBox(bodyGroup, w - 0.04, 0.45, l - 0.1, 0, clearance + 0.23, 0, paintMat);
      // Front splitter & rear diffuser
      this.addBox(bodyGroup, w + 0.04, 0.09, 0.32, 0, clearance + 0.06, -l / 2 + 0.1, this.darkTrimMat);
      this.addBox(bodyGroup, w - 0.14, 0.14, 0.28, 0, clearance + 0.1, l / 2 - 0.08, this.darkTrimMat);
      // Racing hood scoop / vent
      this.addBox(bodyGroup, 0.64, 0.08, 0.95, 0, clearance + 0.47, -1.15, this.darkTrimMat, false);
      // Swept fastback cabin
      this.addBox(bodyGroup, w - 0.32, 0.42, 1.82, 0, clearance + 0.64, 0.12, paintMat);
      this.addBox(bodyGroup, w - 0.28, 0.3, 1.25, 0, clearance + 0.64, 0.06, this.glassMat, false);
      this.addBox(bodyGroup, w - 0.34, 0.36, 0.58, 0, clearance + 0.58, -0.68, this.glassMat, false, -0.58);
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
      // Long 4-door boxy cabin
      this.addBox(bodyGroup, w - 0.2, 0.62, 2.9, 0, clearance + 0.94, 0.42, paintMat);
      this.addBox(bodyGroup, w - 0.16, 0.42, 2.4, 0, clearance + 0.95, 0.42, this.glassMat, false);
      this.addBox(bodyGroup, w - 0.26, 0.44, 0.42, 0, clearance + 0.88, -0.96, this.glassMat, false, -0.35);
      // Roof rack rails
      this.addBox(bodyGroup, 0.08, 0.08, 2.3, -0.68, clearance + 1.29, 0.45, this.darkTrimMat, false);
      this.addBox(bodyGroup, 0.08, 0.08, 2.3, 0.68, clearance + 1.29, 0.45, this.darkTrimMat, false);
      this.addBox(bodyGroup, 1.44, 0.06, 0.12, 0, clearance + 1.29, -0.35, this.darkTrimMat, false);
      this.addBox(bodyGroup, 1.44, 0.06, 0.12, 0, clearance + 1.29, 1.15, this.darkTrimMat, false);
      // Front bull bar + tailgate spare wheel
      this.addBox(bodyGroup, w * 0.58, 0.28, 0.16, 0, clearance + 0.34, -l / 2 - 0.02, this.chromeMat);
      const spare = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(0.36, 0.36, 0.24, 14)),
        this.tireMat,
      );
      spare.rotation.x = Math.PI / 2;
      spare.position.set(0, clearance + 0.68, l / 2 + 0.08);
      spare.castShadow = true;
      bodyGroup.add(spare);
    } else {
      // Pickup truck: front cab + recessed rear cargo bed
      this.addBox(bodyGroup, w - 0.06, 0.56, l - 0.14, 0, clearance + 0.28, 0, paintMat);
      this.addBox(bodyGroup, w, 0.18, 0.24, 0, clearance + 0.12, -l / 2 + 0.04, this.chromeMat);
      this.addBox(bodyGroup, w, 0.18, 0.24, 0, clearance + 0.12, l / 2 - 0.04, this.chromeMat);
      // 2-seat cab
      this.addBox(bodyGroup, w - 0.22, 0.58, 1.68, 0, clearance + 0.85, -0.45, paintMat);
      this.addBox(bodyGroup, w - 0.18, 0.38, 1.2, 0, clearance + 0.86, -0.45, this.glassMat, false);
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

    return {
      root,
      bodyGroup,
      frontSteerPivots: [flPivot, frPivot],
      wheelSpinGroups: [flSpin, frSpin, rlSpin, rrSpin],
      brakeLightMaterial,
      dispose: () => {
        brakeLightMaterial.dispose();
      },
    };
  }

  public dispose(): void {
    for (const m of this.sharedMaterials) m.dispose();
    for (const g of this.sharedGeometries) g.dispose();
  }
}
