import * as THREE from 'three';

/**
 * Lightweight reusable world-space beacons for mission starts (amber), active objectives (emerald),
 * and an optional pickup crate/parcel prop for interact_spot stages.
 * Uses non-shadow-casting shared meshes for zero frame-rate impact.
 */
export class MissionMarkerMesh {
  private startGroup = new THREE.Group();
  private startRing: THREE.Mesh;
  private startArrow: THREE.Mesh;

  private objGroup = new THREE.Group();
  private objRing: THREE.Mesh;
  private objArrow: THREE.Mesh;
  private objProp: THREE.Mesh;

  private materials: THREE.Material[] = [];
  private geometries: THREE.BufferGeometry[] = [];
  private animPhase = 0;

  private startOverhead = false;
  private objOverhead = false;
  private lastStartKey = '';
  private lastObjKey = '';

  constructor(scene: THREE.Scene) {
    const ringGeo = this.geo(new THREE.RingGeometry(1.15, 1.48, 24));
    ringGeo.rotateX(-Math.PI / 2);

    const arrowGeo = this.geo(new THREE.ConeGeometry(0.34, 0.68, 6));
    arrowGeo.rotateX(Math.PI);

    const propGeo = this.geo(new THREE.BoxGeometry(0.56, 0.38, 0.44));

    const startMat = this.mat(0xf2a93b, 0.85);
    this.startRing = new THREE.Mesh(ringGeo, startMat);
    this.startRing.position.y = 0.06;
    this.startArrow = new THREE.Mesh(arrowGeo, startMat);
    this.startArrow.position.y = 1.65;
    this.startGroup.add(this.startRing, this.startArrow);
    this.startGroup.visible = false;

    const objMat = this.mat(0x34d890, 0.9);
    this.objRing = new THREE.Mesh(ringGeo, objMat);
    this.objRing.position.y = 0.06;
    this.objArrow = new THREE.Mesh(arrowGeo, objMat);
    this.objArrow.position.y = 1.85;

    const propMat = new THREE.MeshStandardMaterial({
      color: 0xd99b43,
      emissive: 0x5c3a10,
      emissiveIntensity: 0.45,
      roughness: 0.45,
      metalness: 0.15,
    });
    this.materials.push(propMat);
    this.objProp = new THREE.Mesh(propGeo, propMat);
    this.objProp.position.y = 0.34;
    this.objProp.visible = false;

    this.objGroup.add(this.objRing, this.objArrow, this.objProp);
    this.objGroup.visible = false;

    scene.add(this.startGroup);
    scene.add(this.objGroup);
  }

  private geo<T extends THREE.BufferGeometry>(g: T): T {
    this.geometries.push(g);
    return g;
  }

  private mat(color: number, emissiveIntensity: number): THREE.MeshStandardMaterial {
    const m = new THREE.MeshStandardMaterial({
      color,
      emissive: color,
      emissiveIntensity,
      roughness: 0.35,
      transparent: true,
      opacity: 0.86,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.materials.push(m);
    return m;
  }

  public setStartMarker(
    pos: { x: number; y: number; z: number } | null,
    overheadOnly = false,
  ): void {
    if (!pos) {
      if (this.startGroup.visible) {
        this.startGroup.visible = false;
        this.lastStartKey = '';
      }
      return;
    }
    const key = `${pos.x.toFixed(2)},${pos.y.toFixed(2)},${pos.z.toFixed(2)},${overheadOnly ? 1 : 0}`;
    if (key === this.lastStartKey && this.startGroup.visible) return;
    this.lastStartKey = key;

    this.startOverhead = overheadOnly;
    this.startRing.visible = !overheadOnly;
    this.startGroup.position.set(pos.x, pos.y, pos.z);
    this.startGroup.visible = true;
  }

  public setObjectiveMarker(
    pos: { x: number; y: number; z: number } | null,
    options: { overheadOnly?: boolean; showProp?: boolean } = {},
  ): void {
    if (!pos) {
      if (this.objGroup.visible) {
        this.objGroup.visible = false;
        this.objProp.visible = false;
        this.lastObjKey = '';
      }
      return;
    }
    const overheadOnly = Boolean(options.overheadOnly);
    const showProp = Boolean(options.showProp);
    const key = `${pos.x.toFixed(2)},${pos.y.toFixed(2)},${pos.z.toFixed(2)},${overheadOnly ? 1 : 0},${showProp ? 1 : 0}`;
    if (key === this.lastObjKey && this.objGroup.visible) return;
    this.lastObjKey = key;

    this.objOverhead = overheadOnly;
    this.objRing.visible = !overheadOnly;
    this.objProp.visible = showProp && !overheadOnly;
    this.objGroup.position.set(pos.x, pos.y, pos.z);
    this.objGroup.visible = true;
  }

  public update(dt: number): void {
    if (!this.startGroup.visible && !this.objGroup.visible) return;
    this.animPhase += dt * 3.2;
    const bob = Math.sin(this.animPhase) * 0.18;

    if (this.startGroup.visible) {
      const baseH = this.startOverhead ? 2.45 : 1.65;
      this.startArrow.position.y = baseH + bob;
      this.startArrow.rotation.y += dt * 1.8;
    }

    if (this.objGroup.visible) {
      const baseH = this.objOverhead ? 2.45 : 1.85;
      this.objArrow.position.y = baseH + bob;
      this.objArrow.rotation.y += dt * 2.2;
      if (this.objProp.visible) {
        this.objProp.position.y = 0.38 + Math.sin(this.animPhase * 0.8) * 0.06;
        this.objProp.rotation.y += dt * 1.25;
      }
    }
  }

  public dispose(scene: THREE.Scene): void {
    scene.remove(this.startGroup);
    scene.remove(this.objGroup);
    for (const m of this.materials) m.dispose();
    for (const g of this.geometries) g.dispose();
  }
}
