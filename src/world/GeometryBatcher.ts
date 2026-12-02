import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

interface MergeBucket {
  material: THREE.Material;
  castShadow: boolean;
  receiveShadow: boolean;
  geos: THREE.BufferGeometry[];
}

function getStandardMaterialSignature(mat: THREE.Material): string {
  if (!(mat instanceof THREE.MeshStandardMaterial)) {
    return mat.uuid;
  }
  return [
    'std',
    mat.color.getHexString(),
    mat.emissive.getHexString(),
    mat.emissiveIntensity.toFixed(2),
    mat.roughness.toFixed(2),
    mat.metalness.toFixed(2),
    mat.transparent ? '1' : '0',
    mat.opacity.toFixed(2),
    mat.depthWrite ? '1' : '0',
    mat.vertexColors ? '1' : '0',
    mat.map ? mat.map.uuid : 'nomap',
  ].join(':');
}

function toNormalizedNonIndexed(
  source: THREE.BufferGeometry,
  matrix: THREE.Matrix4,
): THREE.BufferGeometry {
  const base = source.index ? source.toNonIndexed() : source.clone();
  base.applyMatrix4(matrix);
  // Keep core geometry attributes uniform across heterogeneous primitives (preserve existing vertex colors)
  for (const attrName of Object.keys(base.attributes)) {
    if (attrName !== 'position' && attrName !== 'normal' && attrName !== 'uv' && attrName !== 'color') {
      base.deleteAttribute(attrName);
    }
  }
  if (!base.attributes.normal) {
    base.computeVertexNormals();
  }
  if (!base.attributes.uv) {
    const count = base.attributes.position.count;
    base.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  return base;
}

/**
 * Merges static child meshes inside a Group into minimum draw-call batches by material & shadow flags.
 * Preserves physics colliders (managed externally) and frees intermediate cloned buffers.
 */
export function batchGroupMeshes(
  group: THREE.Group,
  options: {
    dedupVisualMaterials?: boolean;
    freezeMatrices?: boolean;
    cellSize?: number;
    mergeUntexturedOpaqueWithMat?: THREE.Material;
    outMergedGeometries?: THREE.BufferGeometry[];
  } = {},
): THREE.Mesh[] {
  const {
    dedupVisualMaterials = true,
    freezeMatrices = true,
    cellSize = 0,
    mergeUntexturedOpaqueWithMat,
    outMergedGeometries,
  } = options;

  group.updateMatrixWorld(true);
  const invGroupMatrix = new THREE.Matrix4().copy(group.matrixWorld).invert();
  const relMatrix = new THREE.Matrix4();
  const tmpPos = new THREE.Vector3();

  const canonicalMats = new Map<string, THREE.Material>();
  const buckets = new Map<string, MergeBucket>();
  const sourceMeshes: THREE.Mesh[] = [];

  group.traverse((obj) => {
    if (obj instanceof THREE.Mesh && obj.geometry instanceof THREE.BufferGeometry) {
      sourceMeshes.push(obj);
    }
  });

  if (sourceMeshes.length <= 1) return [];

  for (const mesh of sourceMeshes) {
    const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
    if (!mat) continue;

    relMatrix.multiplyMatrices(invGroupMatrix, mesh.matrixWorld);
    let cellKey = '';
    if (cellSize > 0) {
      tmpPos.setFromMatrixPosition(relMatrix);
      const cx = Math.round(tmpPos.x / cellSize);
      const cz = Math.round(tmpPos.z / cellSize);
      cellKey = `|c${cx},${cz}`;
    }

    const canVertexBake =
      Boolean(mergeUntexturedOpaqueWithMat) &&
      mat instanceof THREE.MeshStandardMaterial &&
      !mat.map &&
      !mat.transparent &&
      mat.emissiveIntensity <= 0.05;

    const chosenMat = canVertexBake
      ? mergeUntexturedOpaqueWithMat!
      : (() => {
          const matSig = dedupVisualMaterials ? getStandardMaterialSignature(mat) : mat.uuid;
          let c = canonicalMats.get(matSig);
          if (!c) {
            c = mat;
            canonicalMats.set(matSig, c);
          }
          return c;
        })();

    const bucketMatId = canVertexBake
      ? 'vtx'
      : dedupVisualMaterials
        ? getStandardMaterialSignature(chosenMat)
        : chosenMat.uuid;

    const bucketKey = `${bucketMatId}|${mesh.castShadow ? 1 : 0}|${mesh.receiveShadow ? 1 : 0}${cellKey}`;
    let bucket = buckets.get(bucketKey);
    if (!bucket) {
      bucket = {
        material: chosenMat,
        castShadow: mesh.castShadow,
        receiveShadow: mesh.receiveShadow,
        geos: [],
      };
      buckets.set(bucketKey, bucket);
    }

    const baked = toNormalizedNonIndexed(mesh.geometry, relMatrix);
    if (canVertexBake && mat instanceof THREE.MeshStandardMaterial) {
      const count = baked.attributes.position.count;
      const colors = new Float32Array(count * 3);
      const col = mat.color;
      for (let i = 0; i < count; i++) {
        colors[i * 3] = col.r;
        colors[i * 3 + 1] = col.g;
        colors[i * 3 + 2] = col.b;
      }
      baked.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    } else if (mergeUntexturedOpaqueWithMat && !canVertexBake) {
      // Non-vertex-colored buckets keep only position/normal/uv
      baked.deleteAttribute('color');
    }
    bucket.geos.push(baked);
  }

  group.clear();
  const created: THREE.Mesh[] = [];

  for (const bucket of buckets.values()) {
    if (bucket.geos.length === 0) continue;
    const merged = bucket.geos.length === 1 ? bucket.geos[0] : mergeGeometries(bucket.geos, false);
    if (!merged) continue;

    if (bucket.geos.length > 1) {
      for (const g of bucket.geos) g.dispose();
    }
    merged.computeBoundingSphere();
    outMergedGeometries?.push(merged);

    const mergedMesh = new THREE.Mesh(merged, bucket.material);
    mergedMesh.castShadow = bucket.castShadow;
    mergedMesh.receiveShadow = bucket.receiveShadow;
    if (freezeMatrices) {
      mergedMesh.updateMatrix();
      mergedMesh.matrixAutoUpdate = false;
    }
    group.add(mergedMesh);
    created.push(mergedMesh);
  }

  return created;
}

/**
 * Stamps uniform RGB vertex color onto a BufferGeometry for vertex-colored batching.
 */
export function createColoredNonIndexedGeo(
  source: THREE.BufferGeometry,
  hexColor: number,
  translate?: [number, number, number],
  rotZ = 0,
): THREE.BufferGeometry {
  const geo = source.index ? source.toNonIndexed() : source.clone();
  for (const attrName of Object.keys(geo.attributes)) {
    if (attrName !== 'position' && attrName !== 'normal' && attrName !== 'uv') {
      geo.deleteAttribute(attrName);
    }
  }
  if (!geo.attributes.normal) geo.computeVertexNormals();
  if (!geo.attributes.uv) {
    const count = geo.attributes.position.count;
    geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  if (rotZ !== 0) geo.rotateZ(rotZ);
  if (translate) geo.translate(translate[0], translate[1], translate[2]);

  const count = geo.attributes.position.count;
  const c = new THREE.Color(hexColor);
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

/**
 * Collapses static child meshes inside a Pivot Group into 1 single vertex-colored Mesh.
 * Preserves textured/transparent/emissive child meshes intact so patterned shirts & glass remain distinct.
 */
export function batchOpaquePivotToVertexColors(
  pivot: THREE.Group,
  sharedVertexMat: THREE.Material,
  options: {
    castShadow?: boolean;
    receiveShadow?: boolean;
    outMergedGeometries?: THREE.BufferGeometry[];
  } = {},
): void {
  const { castShadow = false, receiveShadow = true, outMergedGeometries } = options;
  pivot.updateMatrixWorld(true);
  const invPivot = new THREE.Matrix4().copy(pivot.matrixWorld).invert();
  const relMatrix = new THREE.Matrix4();

  const coloredGeos: THREE.BufferGeometry[] = [];
  const mergeTargets: THREE.Mesh[] = [];

  for (const child of [...pivot.children]) {
    if (!(child instanceof THREE.Mesh) || !(child.geometry instanceof THREE.BufferGeometry)) continue;
    const mat = Array.isArray(child.material) ? child.material[0] : child.material;
    if (!(mat instanceof THREE.MeshStandardMaterial)) continue;
    // Skip patterned textures, transparents, or actually-emitting materials (default Three.js emissiveIntensity=1 with black emissive is NOT emissive)
    const isEmissive = mat.emissive.getHex() !== 0 && mat.emissiveIntensity > 0.05;
    if (mat.map || mat.transparent || isEmissive) continue;

    relMatrix.multiplyMatrices(invPivot, child.matrixWorld);
    const nonIdx = toNormalizedNonIndexed(child.geometry, relMatrix);
    const count = nonIdx.attributes.position.count;
    const colors = new Float32Array(count * 3);
    const col = mat.color;
    for (let i = 0; i < count; i++) {
      colors[i * 3] = col.r;
      colors[i * 3 + 1] = col.g;
      colors[i * 3 + 2] = col.b;
    }
    nonIdx.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    coloredGeos.push(nonIdx);
    mergeTargets.push(child);
  }

  if (coloredGeos.length <= 1) {
    for (const g of coloredGeos) g.dispose();
    return;
  }

  for (const m of mergeTargets) pivot.remove(m);
  const merged = mergeGeometries(coloredGeos, false);
  for (const g of coloredGeos) g.dispose();
  if (!merged) return;

  merged.computeBoundingSphere();
  outMergedGeometries?.push(merged);
  const mesh = new THREE.Mesh(merged, sharedVertexMat);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = receiveShadow;
  pivot.add(mesh);
}
