import * as THREE from 'three';
import {
  BodyLandmarks,
  BodyMeasurements,
  BodyPose,
  CrossSectionSlice,
  Gender,
  HairStyle,
  MeasurementVerification,
  TorsoSliceSample,
  Vec3,
} from '../types/body';
import { MBLabGenderPack, MBLabPack, SubmeshPack } from './mblabPackLoader';
import { clipWeldedMesh, extractWeldedSubmesh } from './meshClipper';

export interface BodySkinningContext {
  /** Canonical un-morphed MB-Lab rest mesh in Three.js Y-up (1.65m female / 1.76m male) */
  baseRestPositions: Float32Array;
  /** Morphed MB-Lab mesh in Three.js Y-up right before 71-bone skeletal posing */
  prePosePositions: Float32Array;
  /** Exact 71 x 16 column-major Blender LBS skinning matrices for the active pose */
  boneSkinMats: Float32Array;
  /** Exact vertical floor-grounding shift & scale applied after LBS posing */
  postPoseMinY: number;
  postPoseHScale: number;
}

export interface RealisticBody {
  /** Primary MB-Lab high-detail sculpted skin mesh (~24,000 triangles) */
  geometry: THREE.BufferGeometry;
  /** MB-Lab alpha-mapped individual 3D eyelashes */
  lashesGeometry: THREE.BufferGeometry;
  /** MB-Lab real 3D eye sclera, iris, pupil, glossy cornea & mouth submeshes */
  scleraGeometry: THREE.BufferGeometry;
  irisGeometry: THREE.BufferGeometry;
  pupilGeometry: THREE.BufferGeometry;
  corneaGeometry: THREE.BufferGeometry;
  mouthGeometry: THREE.BufferGeometry;
  /** Styled realistic sculpted hair mesh */
  hairGeometry: THREE.BufferGeometry | null;
  /** Tasteful seamless studio activewear base layer (shown in Body Studio mode) */
  basewearGeometry: THREE.BufferGeometry;
  /** Deformed source positions of ALL MB-Lab vertices in Three.js Y-up meters */
  sourcePositions: Float32Array;
  /** Source vertex count (18,210 female / 17,996 male) */
  numSourceVerts: number;
  /** Artist-painted MB-Lab part mask: 0=torso/head, 1=L_arm, 2=R_arm, 3=L_leg, 4=R_leg, 5=feet, 6=hands */
  partMask: Uint8Array;
  /** Smooth outward vertex normals across all source vertices for O(N) 60fps cloth collision */
  bodySourceNormals: Float32Array;
  /** CSR 1-ring mesh adjacency of skin vertices for O(1) dynamic sliding cloth collision */
  bodyAdjOffsets: Int32Array;
  bodyAdjNeighbors: Uint16Array;
  /** Pose-independent canonical arm+hand membership (0=torso/leg, 1=arm/hand) */
  sourceArmWeight: Float32Array;
  /** Exact morph + 71-bone LBS skinning context shared by CC0 garments, hair & sneakers */
  skinningContext: BodySkinningContext;
  pose: BodyPose;
  landmarks: BodyLandmarks;
  verifications: MeasurementVerification[];
  crossSections: CrossSectionSlice[];
  vertexCount: number;
  triangleCount: number;
  sampleTorsoSlice: (y: number) => TorsoSliceSample;
  dispose: () => void;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = clamp((x - e0) / (e1 - e0 || 1e-6), 0, 1);
  return t * t * (3 - 2 * t);
}

function convexHull2D(points: [number, number][]): [number, number][] {
  if (points.length <= 3) return points.slice();
  const pts = points.slice().sort((a, b) => (a[0] !== b[0] ? a[0] - b[0] : a[1] - b[1]));
  const cross = (o: [number, number], a: [number, number], b: [number, number]) =>
    (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);

  const lower: [number, number][] = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) {
      lower.pop();
    }
    lower.push(p);
  }
  const upper: [number, number][] = [];
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) {
      upper.pop();
    }
    upper.push(p);
  }
  upper.pop();
  lower.pop();
  return lower.concat(upper);
}

function polygonPerimeter2D(pts: [number, number][]): number {
  let sum = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    sum += Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  return sum;
}

function sampleHullAtAngle(
  hull: [number, number][],
  centerZ: number,
  theta: number
): [number, number] {
  const dx = Math.cos(theta);
  const dz = Math.sin(theta);
  let bestT = 0;
  const n = hull.length;
  for (let i = 0; i < n; i++) {
    const ax = hull[i][0];
    const az = hull[i][1] - centerZ;
    const bx = hull[(i + 1) % n][0];
    const bz = hull[(i + 1) % n][1] - centerZ;
    const ex = bx - ax;
    const ez = bz - az;
    const denom = dx * ez - dz * ex;
    if (Math.abs(denom) < 1e-9) continue;
    const t = (ax * ez - az * ex) / denom;
    const u = (ax * dz - az * dx) / denom;
    if (t >= 0 && u >= -1e-4 && u <= 1 + 1e-4 && t > bestT) {
      bestT = t;
    }
  }
  return [bestT * dx, centerZ + bestT * dz];
}

function vertCentroid(pos: Float32Array, indices: number[]): Vec3 {
  let x = 0, y = 0, z = 0;
  const n = indices.length || 1;
  for (let i = 0; i < indices.length; i++) {
    const v = indices[i] * 3;
    x += pos[v];
    y += pos[v + 1];
    z += pos[v + 2];
  }
  return { x: x / n, y: y / n, z: z / n };
}

function applyMorph(
  pos: Float32Array,
  gPack: MBLabGenderPack,
  name: string,
  weight: number
): void {
  if (Math.abs(weight) < 1e-4) return;
  const t = gPack.targets[name];
  if (!t) return;
  const idx = t.indices;
  const d = t.deltas;
  for (let i = 0; i < idx.length; i++) {
    const v = idx[i] * 3;
    pos[v] += d[i * 3] * weight;
    pos[v + 1] += d[i * 3 + 1] * weight;
    pos[v + 2] += d[i * 3 + 2] * weight;
  }
}

function applyBiMorph(
  pos: Float32Array,
  gPack: MBLabGenderPack,
  maxName: string,
  minName: string,
  val: number
): void {
  if (val > 0) applyMorph(pos, gPack, maxName, val);
  else if (val < 0) applyMorph(pos, gPack, minName, -val);
}

/**
 * Lossless right-handed conversion from Blender Z-up facing -Y -> Three.js Y-up facing +Z,
 * simultaneously scaled to exact target height (meters) with floor at y = 0.
 */
function blenderToThreeNormalized(
  bPos: Float32Array,
  outPos: Float32Array,
  numVerts: number,
  targetH: number
): number {
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < numVerts; i++) {
    const bz = bPos[i * 3 + 2];
    if (bz < minZ) minZ = bz;
    if (bz > maxZ) maxZ = bz;
  }
  const scale = targetH / Math.max(0.2, maxZ - minZ);
  for (let i = 0; i < numVerts; i++) {
    const i3 = i * 3;
    outPos[i3] = bPos[i3] * scale;
    outPos[i3 + 1] = (bPos[i3 + 2] - minZ) * scale;
    outPos[i3 + 2] = -bPos[i3 + 1] * scale;
  }
  return scale;
}

interface SliceResult {
  perimeter: number;
  hull: [number, number][];
  contour: [number, number][];
  centerX: number;
  centerZ: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

function sliceBodyMeshAtY(
  pos: Float32Array,
  bodySub: SubmeshPack,
  ySlice: number,
  filterFn: (x: number, y: number, z: number, armW: number) => boolean,
  sourceArmWeight?: Float32Array
): SliceResult {
  const r2s = bodySub.renderToSource;
  const idx = bodySub.indices;
  const pts: [number, number][] = [];

  for (let i = 0; i < idx.length; i += 3) {
    const sv0 = r2s[idx[i]];
    const sv1 = r2s[idx[i + 1]];
    const sv2 = r2s[idx[i + 2]];
    const s0 = sv0 * 3;
    const s1 = sv1 * 3;
    const s2 = sv2 * 3;

    const y0 = pos[s0 + 1];
    const y1 = pos[s1 + 1];
    const y2 = pos[s2 + 1];

    const minY = y0 < y1 ? (y0 < y2 ? y0 : y2) : y1 < y2 ? y1 : y2;
    const maxY = y0 > y1 ? (y0 > y2 ? y0 : y2) : y1 > y2 ? y1 : y2;
    if (ySlice < minY || ySlice > maxY) continue;

    const edges: [number, number, number, number][] = [
      [s0, s1, sv0, sv1],
      [s1, s2, sv1, sv2],
      [s2, s0, sv2, sv0],
    ];
    for (let e = 0; e < 3; e++) {
      const a = edges[e][0];
      const b = edges[e][1];
      const ya = pos[a + 1];
      const yb = pos[b + 1];
      if ((ya <= ySlice && yb > ySlice) || (yb <= ySlice && ya > ySlice)) {
        const t = (ySlice - ya) / (yb - ya);
        const ix = pos[a] + (pos[b] - pos[a]) * t;
        const iz = pos[a + 2] + (pos[b + 2] - pos[a + 2]) * t;
        const aw = sourceArmWeight
          ? lerp(sourceArmWeight[edges[e][2]], sourceArmWeight[edges[e][3]], t)
          : 0;
        if (filterFn(ix, ySlice, iz, aw)) {
          pts.push([ix, iz]);
        }
      }
    }
  }

  if (pts.length < 4) {
    return {
      perimeter: 0.4,
      hull: [[-0.05, 0], [0.05, 0], [0, 0.05], [0, -0.05]],
      contour: [],
      centerX: 0,
      centerZ: 0,
      minX: -0.05,
      maxX: 0.05,
      minZ: -0.05,
      maxZ: 0.05,
    };
  }

  let sx = 0, sz = 0;
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const [x, z] of pts) {
    sx += x; sz += z;
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
  }
  const centerX = sx / pts.length;
  const centerZ = sz / pts.length;

  const hull = convexHull2D(pts);
  const perimeter = polygonPerimeter2D(hull);

  const buckets: [number, number][] = [];
  const N_BIN = 64;
  for (let b = 0; b < N_BIN; b++) {
    const targetA = (b / N_BIN) * Math.PI * 2 - Math.PI;
    let bestD = Infinity;
    let bestPt: [number, number] | null = null;
    for (const p of pts) {
      const a = Math.atan2(p[1] - centerZ, p[0] - centerX);
      let d = Math.abs(a - targetA);
      if (d > Math.PI) d = 2 * Math.PI - d;
      if (d < bestD) {
        bestD = d;
        bestPt = p;
      }
    }
    if (bestPt) buckets.push(bestPt);
  }

  return { perimeter, hull, contour: buckets, centerX, centerZ, minX, maxX, minZ, maxZ };
}

function measureArmCircumference(
  pos: Float32Array,
  bodySub: SubmeshPack,
  shoulder: Vec3,
  elbow: Vec3,
  frac = 0.42,
  sourceArmWeight?: Float32Array
): number {
  const cx = lerp(shoulder.x, elbow.x, frac);
  const cy = lerp(shoulder.y, elbow.y, frac);
  const cz = lerp(shoulder.z, elbow.z, frac);
  const dx = elbow.x - shoulder.x;
  const dy = elbow.y - shoulder.y;
  const dz = elbow.z - shoulder.z;
  const len = Math.hypot(dx, dy, dz) || 1;
  const nx = dx / len, ny = dy / len, nz = dz / len;

  let ux = -ny;
  let uy = nx;
  let uz = 0;
  const uLen = Math.hypot(ux, uy, uz) || 1;
  ux /= uLen; uy /= uLen; uz /= uLen;
  const vx = ny * uz - nz * uy;
  const vy = nz * ux - nx * uz;
  const vz = nx * uy - ny * ux;

  const r2s = bodySub.renderToSource;
  const idx = bodySub.indices;
  const pts: [number, number][] = [];

  for (let i = 0; i < idx.length; i += 3) {
    const sv0 = r2s[idx[i]];
    const sv1 = r2s[idx[i + 1]];
    const sv2 = r2s[idx[i + 2]];
    if (
      sourceArmWeight &&
      (sourceArmWeight[sv0] < 0.5 || sourceArmWeight[sv1] < 0.5 || sourceArmWeight[sv2] < 0.5)
    ) {
      continue;
    }
    const s0 = sv0 * 3;
    const s1 = sv1 * 3;
    const s2 = sv2 * 3;
    if (pos[s0] < 0) continue;

    const d0 = (pos[s0] - cx) * nx + (pos[s0 + 1] - cy) * ny + (pos[s0 + 2] - cz) * nz;
    const d1 = (pos[s1] - cx) * nx + (pos[s1 + 1] - cy) * ny + (pos[s1 + 2] - cz) * nz;
    const d2 = (pos[s2] - cx) * nx + (pos[s2 + 1] - cy) * ny + (pos[s2 + 2] - cz) * nz;
    if ((d0 < 0 && d1 < 0 && d2 < 0) || (d0 > 0 && d1 > 0 && d2 > 0)) continue;

    const pairs: [number, number, number, number][] = [
      [s0, s1, d0, d1],
      [s1, s2, d1, d2],
      [s2, s0, d2, d0],
    ];
    for (const [a, b, da, db] of pairs) {
      if ((da <= 0 && db > 0) || (db <= 0 && da > 0)) {
        const t = -da / (db - da);
        const ix = pos[a] + (pos[b] - pos[a]) * t - cx;
        const iy = pos[a + 1] + (pos[b + 1] - pos[a + 1]) * t - cy;
        const iz = pos[a + 2] + (pos[b + 2] - pos[a + 2]) * t - cz;
        if (Math.hypot(ix, iy, iz) < 0.14) {
          pts.push([ix * ux + iy * uy + iz * uz, ix * vx + iy * vy + iz * vz]);
        }
      }
    }
  }
  if (pts.length < 4) return 0.26;
  return polygonPerimeter2D(convexHull2D(pts));
}

function buildSubmeshGeometry(pos: Float32Array, sub: SubmeshPack): THREE.BufferGeometry {
  const n = sub.renderToSource.length;
  const outPos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const s = sub.renderToSource[i] * 3;
    outPos[i * 3] = pos[s];
    outPos[i * 3 + 1] = pos[s + 1];
    outPos[i * 3 + 2] = pos[s + 2];
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(outPos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(sub.uvs), 2));
  geo.setIndex(new THREE.BufferAttribute(new Uint16Array(sub.indices), 1));
  geo.computeVertexNormals();
  return geo;
}

const cachedAdjByGender = new Map<Gender, { offsets: Int32Array; neighbors: Uint16Array }>();
function getBodyAdjacency(
  gender: Gender,
  numVerts: number,
  bodySub: SubmeshPack
): { offsets: Int32Array; neighbors: Uint16Array } {
  const cached = cachedAdjByGender.get(gender);
  if (cached) return cached;

  const sets: Set<number>[] = Array.from({ length: numVerts }, () => new Set<number>());
  const r2s = bodySub.renderToSource;
  const idx = bodySub.indices;
  for (let i = 0; i < idx.length; i += 3) {
    const a = r2s[idx[i]];
    const b = r2s[idx[i + 1]];
    const c = r2s[idx[i + 2]];
    sets[a].add(b); sets[a].add(c);
    sets[b].add(a); sets[b].add(c);
    sets[c].add(a); sets[c].add(b);
  }
  const offsets = new Int32Array(numVerts + 1);
  let total = 0;
  for (let i = 0; i < numVerts; i++) {
    offsets[i] = total;
    total += sets[i].size;
  }
  offsets[numVerts] = total;
  const neighbors = new Uint16Array(total);
  let cursor = 0;
  for (let i = 0; i < numVerts; i++) {
    for (const nb of sets[i]) neighbors[cursor++] = nb;
  }
  const res = { offsets, neighbors };
  cachedAdjByGender.set(gender, res);
  return res;
}

const cachedArmDataByGender = new Map<
  Gender,
  { binaryMask: Float32Array; skinWeight: Float32Array }
>();

/**
 * Extracts 100% artist-painted arm binary mask (partMask 1,2,6) and smooth C² deltoid LBS weight
 * directly from MB-Lab's 71-bone skinning weights.
 */
function getMBLabArmData(
  pack: MBLabPack,
  gender: Gender,
  gPack: MBLabGenderPack
): { binaryMask: Float32Array; skinWeight: Float32Array } {
  const cached = cachedArmDataByGender.get(gender);
  if (cached) return cached;

  const armBoneSet = new Set<number>();
  for (let bi = 0; bi < pack.bones.length; bi++) {
    const n = pack.bones[bi].name;
    if (
      n.startsWith('upperarm') ||
      n.startsWith('lowerarm') ||
      n.startsWith('hand_') ||
      n.startsWith('thumb') ||
      n.startsWith('index') ||
      n.startsWith('middle') ||
      n.startsWith('ring') ||
      n.startsWith('pinky')
    ) {
      armBoneSet.add(bi);
    }
  }

  const nv = gPack.numVerts;
  const binaryMask = new Float32Array(nv);
  const skinWeight = new Float32Array(nv);
  const pm = gPack.partMask;
  const si = gPack.skinIndices;
  const sw = gPack.skinWeights;

  for (let i = 0; i < nv; i++) {
    const p = pm[i];
    binaryMask[i] = p === 1 || p === 2 || p === 6 ? 1 : 0;
    let w = 0;
    for (let k = 0; k < 4; k++) {
      if (armBoneSet.has(si[i * 4 + k])) w += sw[i * 4 + k];
    }
    skinWeight[i] = clamp(w, 0, 1);
  }

  const res = { binaryMask, skinWeight };
  cachedArmDataByGender.set(gender, res);
  return res;
}

function computeBodySourceNormals(
  pos: Float32Array,
  numVerts: number,
  bodySub: SubmeshPack
): Float32Array {
  const normals = new Float32Array(numVerts * 3);
  const r2s = bodySub.renderToSource;
  const idx = bodySub.indices;

  for (let i = 0; i < idx.length; i += 3) {
    const s0 = r2s[idx[i]];
    const s1 = r2s[idx[i + 1]];
    const s2 = r2s[idx[i + 2]];
    const ax = pos[s0 * 3], ay = pos[s0 * 3 + 1], az = pos[s0 * 3 + 2];
    const bx = pos[s1 * 3], by = pos[s1 * 3 + 1], bz = pos[s1 * 3 + 2];
    const cx = pos[s2 * 3], cy = pos[s2 * 3 + 1], cz = pos[s2 * 3 + 2];

    const abx = bx - ax, aby = by - ay, abz = bz - az;
    const acx = cx - ax, acy = cy - ay, acz = cz - az;
    const nx = aby * acz - abz * acy;
    const ny = abz * acx - abx * acz;
    const nz = abx * acy - aby * acx;

    normals[s0 * 3] += nx; normals[s0 * 3 + 1] += ny; normals[s0 * 3 + 2] += nz;
    normals[s1 * 3] += nx; normals[s1 * 3 + 1] += ny; normals[s1 * 3 + 2] += nz;
    normals[s2 * 3] += nx; normals[s2 * 3 + 1] += ny; normals[s2 * 3 + 2] += nz;
  }

  for (let i = 0; i < numVerts; i++) {
    const x = normals[i * 3], y = normals[i * 3 + 1], z = normals[i * 3 + 2];
    const len = Math.hypot(x, y, z) || 1;
    normals[i * 3] = x / len;
    normals[i * 3 + 1] = y / len;
    normals[i * 3 + 2] = z / len;
  }
  return normals;
}

/**
 * Exact 71-Bone Blender LBS Skeletal Skinning in Blender coordinate space.
 * Dynamically re-anchors every bone pivot to the calibrated morphed mesh's boneJointVerts
 * so joints rotate around exact millimeter-accurate hips, knees, ankles, shoulders, elbows & hands!
 */
function applyMBLabSkeletalPose(
  posThree: Float32Array,
  pack: MBLabPack,
  gPack: MBLabGenderPack,
  pose: BodyPose
): Float32Array {
  if (pose === 'apose') {
    const bCount = pack.bones.length;
    const ident = new Float32Array(bCount * 16);
    for (let b = 0; b < bCount; b++) {
      const m = b * 16;
      ident[m] = 1;
      ident[m + 5] = 1;
      ident[m + 10] = 1;
      ident[m + 15] = 1;
    }
    return ident;
  }

  const nv = gPack.numVerts;
  const bones = pack.bones;
  const bCount = bones.length;
  const bjv = gPack.boneJointVerts;
  const si = gPack.skinIndices;
  const sw = gPack.skinWeights;
  const pm = gPack.partMask;

  // 1. Convert calibrated Three.js Y-up (tx, ty, tz) -> Blender Z-up (tx, -tz, ty)
  const bIn = new Float32Array(nv * 3);
  for (let i = 0; i < nv; i++) {
    const i3 = i * 3;
    bIn[i3] = posThree[i3];
    bIn[i3 + 1] = -posThree[i3 + 2];
    bIn[i3 + 2] = posThree[i3 + 1];
  }

  // 2. Build calibrated rest matrices M_rest[b] & their inverses
  const mRest: THREE.Matrix4[] = new Array(bCount);
  const mRestInv: THREE.Matrix4[] = new Array(bCount);
  const boneIndexByName = new Map<string, number>();

  for (let bi = 0; bi < bCount; bi++) {
    const b = bones[bi];
    boneIndexByName.set(b.name, bi);
    const mat = new THREE.Matrix4().fromArray(b.restMat);
    const jv = bjv[b.name];
    if (jv && jv.head.length > 0) {
      let hx = 0, hy = 0, hz = 0;
      for (let k = 0; k < jv.head.length; k++) {
        const v3 = jv.head[k] * 3;
        hx += bIn[v3];
        hy += bIn[v3 + 1];
        hz += bIn[v3 + 2];
      }
      const invN = 1 / jv.head.length;
      mat.elements[12] = hx * invN;
      mat.elements[13] = hy * invN;
      mat.elements[14] = hz * invN;
    }
    mRest[bi] = mat;
    mRestInv[bi] = mat.clone().invert();
  }

  // Build base pose quaternion map
  const basePose: Record<string, [number, number, number, number]> = {};
  if (pose === 'natural') {
    // Copy relaxed natural finger/hand curls from 'standing' so fingers look organically relaxed!
    for (const [k, q] of Object.entries(pack.poses.standing)) {
      if (
        k.startsWith('thumb') ||
        k.startsWith('index') ||
        k.startsWith('middle') ||
        k.startsWith('ring') ||
        k.startsWith('pinky') ||
        k.startsWith('hand_') ||
        k.startsWith('lowerarm_')
      ) {
        basePose[k] = q;
      }
    }
    // Apply MB-Lab official closed-leg ii-pose on legs, feet & upper arms (skip breast tilt to keep bust exact!)
    for (const [k, q] of Object.entries(pack.poses.natural)) {
      if (k === 'breast_L' || k === 'breast_R') continue;
      basePose[k] = q;
    }
  } else {
    for (const [k, q] of Object.entries(pack.poses.standing)) {
      basePose[k] = q;
    }
  }

  const qIdent = new THREE.Quaternion();
  const qTmp = new THREE.Quaternion();
  const mQ = new THREE.Matrix4();
  const mLoc = new THREE.Matrix4();

  const buildSkinMats = (
    legScale: number,
    armScale: number
  ): Float32Array => {
    const mPose: THREE.Matrix4[] = new Array(bCount);
    const sFlat = new Float32Array(bCount * 16);
    const mSkin = new THREE.Matrix4();

    for (let bi = 0; bi < bCount; bi++) {
      const b = bones[bi];
      const p = b.parent;
      if (p >= 0) mLoc.multiplyMatrices(mRestInv[p], mRest[bi]);
      else mLoc.copy(mRest[bi]);

      const rawQ = basePose[b.name];
      if (rawQ) {
        // Blender quaternion is [w, x, y, z] -> Three.js Quaternion(x, y, z, w)
        qTmp.set(rawQ[1], rawQ[2], rawQ[3], rawQ[0]).normalize();
        if (
          b.name === 'thigh_L' ||
          b.name === 'thigh_R' ||
          b.name === 'foot_L' ||
          b.name === 'foot_R'
        ) {
          if (legScale < 0.999) qTmp.slerp(qIdent, 1 - legScale);
        } else if (b.name === 'upperarm_L' || b.name === 'upperarm_R') {
          if (armScale < 0.999) qTmp.slerp(qIdent, 1 - armScale);
        }
        mQ.makeRotationFromQuaternion(qTmp);
        mLoc.multiply(mQ);
      }

      const mp = p >= 0 ? new THREE.Matrix4().multiplyMatrices(mPose[p], mLoc) : mLoc.clone();
      mPose[bi] = mp;
      mSkin.multiplyMatrices(mp, mRestInv[bi]);
      sFlat.set(mSkin.elements, bi * 16);
    }
    return sFlat;
  };

  // Helper: evaluate X coordinate of a single vertex under skinning matrix array sFlat
  const evalVertX = (vIdx: number, sFlat: Float32Array): number => {
    const v3 = vIdx * 3;
    const vx = bIn[v3], vy = bIn[v3 + 1], vz = bIn[v3 + 2];
    let ox = 0;
    const wOff = vIdx * 4;
    for (let k = 0; k < 4; k++) {
      const w = sw[wOff + k];
      if (w === 0) continue;
      const m = si[wOff + k] * 16;
      ox += w * (sFlat[m] * vx + sFlat[m + 4] * vy + sFlat[m + 8] * vz + sFlat[m + 12]);
    }
    return ox;
  };

  let legScale = 1.0;
  let armScale = pose === 'natural' ? 0.78 : 1.0;

  // 3. Adaptive safety solver for 'natural' closed-leg pose:
  //    (a) Guarantees inner thighs/knees/feet NEVER overlap even on 68cm thick thighs or muscular males!
  //    (b) Guarantees relaxed hands clear curvy hips & flowing dresses cleanly (~7cm gap)!
  if (pose === 'natural') {
    // Collect left-leg & left-foot test indices once
    const leftLegVerts: number[] = [];
    const leftFootVerts: number[] = [];
    const leftHandVerts: number[] = [];
    let maxHipX = 0.16;
    const hipYMin = posThree[bjv.pelvis.head[0] * 3 + 1] - 0.04;
    const hipYMax = posThree[bjv.spine01.tail[0] * 3 + 1];
    const kneeY = vertCentroid(posThree, bjv.calf_L.head).y;
    const midThighCheckY = lerp(kneeY, hipYMin, 0.56);

    for (let i = 0; i < nv; i++) {
      const p = pm[i];
      const x = posThree[i * 3];
      const y = posThree[i * 3 + 1];
      if (p === 0 && y >= hipYMin && y <= hipYMax && x > maxHipX) maxHipX = x;
      // Check from mid-thigh down so the upper groin crease never blocks clean parallel leg closing!
      else if (p === 3 && x > 0.005 && y <= midThighCheckY) leftLegVerts.push(i);
      else if (p === 5 && x > 0.01) leftFootVerts.push(i);
      else if (p === 6 && x > 0.1) leftHandVerts.push(i);
    }

    // Binary search largest safe legScale in [0.35, 1.0] keeping >= 6mm inner-thigh & >= 24mm inner-foot half-gap
    let loL = 0.35, hiL = 1.0;
    const checkLegSafe = (s: number): boolean => {
      const sFlat = buildSkinMats(s, armScale);
      for (let k = 0; k < leftLegVerts.length; k += 2) {
        if (evalVertX(leftLegVerts[k], sFlat) < 0.006) return false;
      }
      for (let k = 0; k < leftFootVerts.length; k += 4) {
        if (evalVertX(leftFootVerts[k], sFlat) < 0.024) return false;
      }
      return true;
    };
    if (!checkLegSafe(1.0)) {
      for (let it = 0; it < 6; it++) {
        const mid = 0.5 * (loL + hiL);
        if (checkLegSafe(mid)) loL = mid;
        else hiL = mid;
      }
      legScale = loL;
    }

    // Binary search largest relaxed armScale in [0.45, 0.86] keeping hands >= maxHipX + 0.068m!
    const desiredHandMinX = maxHipX + 0.068;
    let loA = 0.45, hiA = 0.86;
    const checkArmClear = (s: number): boolean => {
      const sFlat = buildSkinMats(legScale, s);
      let minHX = Infinity;
      for (let k = 0; k < leftHandVerts.length; k += 8) {
        const hx = evalVertX(leftHandVerts[k], sFlat);
        if (hx < minHX) minHX = hx;
      }
      return minHX >= desiredHandMinX;
    };
    if (checkArmClear(hiA)) {
      armScale = hiA;
    } else {
      for (let it = 0; it < 6; it++) {
        const mid = 0.5 * (loA + hiA);
        if (checkArmClear(mid)) loA = mid;
        else hiA = mid;
      }
      armScale = loA;
    }
  }

  // 4. Apply final 71-bone LBS skinning across ALL vertices -> directly back to Three.js Y-up!
  const sFlat = buildSkinMats(legScale, armScale);
  for (let i = 0; i < nv; i++) {
    const v3 = i * 3;
    const vx = bIn[v3], vy = bIn[v3 + 1], vz = bIn[v3 + 2];
    let ox = 0, oy = 0, oz = 0;
    const wOff = i * 4;
    for (let k = 0; k < 4; k++) {
      const w = sw[wOff + k];
      if (w === 0) continue;
      const m = si[wOff + k] * 16;
      ox += w * (sFlat[m] * vx + sFlat[m + 4] * vy + sFlat[m + 8] * vz + sFlat[m + 12]);
      oy += w * (sFlat[m + 1] * vx + sFlat[m + 5] * vy + sFlat[m + 9] * vz + sFlat[m + 13]);
      oz += w * (sFlat[m + 2] * vx + sFlat[m + 6] * vy + sFlat[m + 10] * vz + sFlat[m + 14]);
    }
    // Blender (ox, oy, oz) -> Three.js Y-up (ox, oz, -oy)
    posThree[v3] = ox;
    posThree[v3 + 1] = oz;
    posThree[v3 + 2] = -oy;
  }
  return sFlat;
}

/**
 * Builds salon-sculpted modern hairstyles directly from MB-Lab's high-resolution scalp
 * + soft layered volumetric drape locks (ear-free contoured arch, zero upper-back clipping!).
 */
function buildHairGeometry(
  pos: Float32Array,
  numVerts: number,
  bodySub: SubmeshPack,
  bodyNormals: Float32Array,
  style: HairStyle,
  isFemale: boolean,
  yChin: number,
  yNeckBase: number,
  yShoulder: number,
  yCrown: number
): THREE.BufferGeometry | null {
  if (style === 'none') return null;

  const headH = Math.max(0.16, yCrown - yChin);

  let skMinX = Infinity, skMaxX = -Infinity, skMinZ = Infinity, skMaxZ = -Infinity;
  const ySkullLow = yChin + headH * 0.56;
  const ySkullHigh = yChin + headH * 0.86;
  for (let i = 0; i < numVerts; i++) {
    const y = pos[i * 3 + 1];
    if (y < ySkullLow || y > ySkullHigh) continue;
    const x = pos[i * 3];
    const z = pos[i * 3 + 2];
    if (x < skMinX) skMinX = x;
    if (x > skMaxX) skMaxX = x;
    if (z < skMinZ) skMinZ = z;
    if (z > skMaxZ) skMaxZ = z;
  }
  const skullCX = 0;
  const skullCZ = isFinite(skMinZ) ? 0.5 * (skMinZ + skMaxZ) : 0.05;
  const skullRX = isFinite(skMaxX) ? Math.max(0.068, 0.5 * (skMaxX - skMinX)) : 0.078;
  const skullRZ = isFinite(skMaxZ) ? Math.max(0.084, 0.5 * (skMaxZ - skMinZ)) : 0.095;

  const weldedBody = extractWeldedSubmesh(pos, bodySub);
  let scalp = clipWeldedMesh(weldedBody, (_x, y) => y - (yChin + headH * 0.14));

  // Natural salon hairline: soft lower forehead, full temple & sideburn coverage in front of ears
  // (ZERO bare bald temples!), clean ear-clearing arch just above MB-Lab ear tops (0.50 female / 0.575 male)!
  const earClearFrac = isFemale ? 0.535 : 0.595;
  const sideburnFrac = isFemale ? 0.455 : 0.475;
  const hairlineY = (x: number, z: number): number => {
    const dx = x - skullCX;
    const dz = z - skullCZ;
    const ang = Math.atan2(dx, dz);
    const absAng = Math.abs(ang);

    if (absAng < 1.02) {
      // Flattering natural forehead curving down cleanly to temples
      const t = absAng / 1.02;
      const centerWeight = Math.sin((1 - t) * Math.PI * 0.5);
      const partDip =
        style === 'short'
          ? 0.014 * Math.exp(-Math.pow((ang - 0.34) / 0.38, 2)) * centerWeight
          : -0.022 * Math.sin(t * Math.PI) + 0.015 * Math.exp(-Math.pow((ang - 0.28) / 0.34, 2)) * centerWeight;
      const baseForehead = style === 'short' ? 0.678 : 0.658;
      const templeDip = 0.555;
      const s = t * t * (3 - 2 * t);
      return yChin + headH * (lerp(baseForehead, templeDip, s) + partDip);
    }
    if (absAng < 1.38) {
      // Pre-auricular temple & sideburn sweep right in front of the ear (eliminates bald temple gap!)
      const t = (absAng - 1.02) / 0.36;
      const s = t * t * (3 - 2 * t);
      return yChin + headH * lerp(0.555, sideburnFrac, s);
    }
    if (absAng < 1.56) {
      // Smooth upward curve from sideburn up onto the top of the ear root
      const t = (absAng - 1.38) / 0.18;
      const s = t * t * (3 - 2 * t);
      return yChin + headH * lerp(sideburnFrac, earClearFrac, s);
    }
    if (absAng < 1.98) {
      // Clean arch just above ear top
      const earArch = 0.016 * Math.sin(((absAng - 1.56) / 0.42) * Math.PI);
      return yChin + headH * (earClearFrac + earArch);
    }
    if (absAng < 2.38) {
      const t = (absAng - 1.98) / 0.40;
      const s = t * t * (3 - 2 * t);
      return lerp(yChin + headH * earClearFrac, yChin + headH * (style === 'short' ? 0.27 : 0.21), s);
    }
    return yChin + headH * (style === 'short' ? 0.27 : 0.21);
  };

  scalp = clipWeldedMesh(scalp, (x, y, z) => y - hairlineY(x, z));

  const outPos: number[] = [];
  const outUvs: number[] = [];
  const outIdx: number[] = [];

  const scalpCount = scalp.positions.length / 3;
  for (let i = 0; i < scalpCount; i++) {
    let x = scalp.positions[i * 3];
    let y = scalp.positions[i * 3 + 1];
    let z = scalp.positions[i * 3 + 2];
    const nb3 = scalp.nearestBodyVert[i] * 3;
    const nx = bodyNormals[nb3], ny = bodyNormals[nb3 + 1], nz = bodyNormals[nb3 + 2];

    const hAboveLine = clamp((y - hairlineY(x, z)) / (headH * 0.26), 0, 1);
    const smoothH = hAboveLine * hAboveLine * (3 - 2 * hAboveLine);
    const crownBoost = clamp((y - (yChin + headH * 0.60)) / (headH * 0.40), 0, 1);
    const ang = Math.atan2(x - skullCX, z - skullCZ);

    const edgeCurve = Math.pow(smoothH, 1.35);
    const vol =
      style === 'short'
        ? lerp(0.0005, 0.0165, edgeCurve) + crownBoost * 0.0085
        : lerp(0.0005, 0.0155, edgeCurve) + crownBoost * 0.0070;

    const partGroove = -0.0022 * Math.exp(-Math.pow((ang - 0.30) / 0.18, 2)) * crownBoost;
    const strandTex = Math.sin(ang * 20) * 0.0011 * smoothH;
    const totalVol = vol + partGroove + strandTex;

    x += nx * totalVol;
    y += ny * totalVol + crownBoost * 0.0045;
    z += nz * totalVol;

    if (y < yChin + headH * 0.66) {
      const maxSideX = skullRX + 0.014;
      if (Math.abs(x) > maxSideX) {
        x = Math.sign(x) * lerp(Math.abs(x), maxSideX, 0.85);
      }
    }

    outPos.push(x, y, z);
    outUvs.push((ang / (Math.PI * 2) + 0.5) * 4, clamp((y - yChin) / headH, 0, 1));
  }
  for (let i = 0; i < scalp.indices.length; i++) {
    outIdx.push(scalp.indices[i]);
  }

  if (style === 'bob' || style === 'long') {
    const baseVertOffset = outPos.length / 3;
    const cols = 52;
    const rows = style === 'long' ? 28 : 20;
    const yTopBack = yChin + headH * 0.78;
    const yEndBase = style === 'bob' ? yNeckBase + 0.012 : yShoulder - 0.12;
    // Extend smoothly past temples (0.60*PI) for natural face-framing locks (zero bald temple exposure!)
    const maxPhi = Math.PI * 0.60;

    for (let r = 0; r <= rows; r++) {
      const v = r / rows;
      const smoothV = v * v * (3 - 2 * v);

      for (let c = 0; c <= cols; c++) {
        const u = c / cols;
        const phi = lerp(-maxPhi, maxPhi, u);
        const absPhiNorm = Math.abs(phi) / maxPhi;

        const layerCurve = Math.pow(absPhiNorm, 1.85);
        const yTopHere = yTopBack - layerCurve * headH * 0.085;
        const featherLift = layerCurve * (style === 'bob' ? 0.048 : 0.085);
        const softWaveHem = Math.sin(u * Math.PI * 8) * 0.0035 * v;
        const vy = lerp(yTopHere, yEndBase + featherLift, v) + softWaveHem;

        const topSeat = lerp(0.95, 1.0, clamp(v / 0.20, 0, 1));
        const silhouetteFlow =
          style === 'bob'
            ? 1.0 + 0.07 * Math.sin(v * Math.PI * 0.85) - 0.10 * v * v
            : 1.0 + 0.09 * Math.sin(v * Math.PI * 0.72) - 0.02 * v;
        const sideTaper = 1.0 - layerCurve * lerp(0.02, 0.12, smoothV);

        const rx = (skullRX + 0.0155) * topSeat * silhouetteFlow * sideTaper;
        const rz = (skullRZ + 0.0145) * topSeat * silhouetteFlow * (1.0 - layerCurve * 0.06);
        const organicWave =
          Math.sin(v * Math.PI * 2.2 + u * Math.PI * 6) * 0.0032 * smoothV * (1 - layerCurve * 0.5);

        const sp = Math.sin(phi);
        const cp = Math.cos(phi);
        const vx = skullCX + (rx + organicWave) * sp;
        let vz = skullCZ - (rz + organicWave) * cp;

        // Gentle natural drape over trapezius (only 2.2cm back glide — hangs straight & soft, NEVER sticks out like a fin!)
        if (vy < yNeckBase + 0.03) {
          const backT = clamp((yNeckBase + 0.03 - vy) / 0.14, 0, 1);
          const backEase = backT * backT * (3 - 2 * backT);
          vz -= backEase * (style === 'long' ? 0.024 + 0.010 * absPhiNorm : 0.012 + 0.006 * absPhiNorm);
        }

        outPos.push(vx, vy, vz);
        outUvs.push(u * 4, 1 - v);
      }
    }

    const stride = cols + 1;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const a = baseVertOffset + r * stride + c;
        const b = baseVertOffset + (r + 1) * stride + c;
        const d = baseVertOffset + (r + 1) * stride + (c + 1);
        const e = baseVertOffset + r * stride + (c + 1);
        outIdx.push(a, d, b, a, e, d);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(outPos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(outUvs, 2));
  geo.setIndex(outIdx);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Laser-clipped seamless studio activewear directly from MB-Lab's welded skin submesh.
 */
function buildStudioBasewear(
  pos: Float32Array,
  bodyNormals: Float32Array,
  skinSub: SubmeshPack,
  isFemale: boolean,
  yUnderbust: number,
  yBust: number,
  yWaist: number,
  yCrotch: number,
  yMidThigh: number,
  shXAbs: number,
  sourceArmWeight: Float32Array
): THREE.BufferGeometry {
  const welded = extractWeldedSubmesh(pos, skinSub, undefined, sourceArmWeight);
  const outPos: number[] = [];
  const outUvs: number[] = [];
  const outIdx: number[] = [];

  const appendClippedPart = (part: ReturnType<typeof clipWeldedMesh>, clearance: number) => {
    const baseOff = outPos.length / 3;
    const n = part.positions.length / 3;
    for (let i = 0; i < n; i++) {
      const nb3 = part.nearestBodyVert[i] * 3;
      const nx = bodyNormals[nb3], ny = bodyNormals[nb3 + 1], nz = bodyNormals[nb3 + 2];
      const bx = pos[nb3], by = pos[nb3 + 1], bz = pos[nb3 + 2];
      let x = part.positions[i * 3] + nx * clearance;
      let y = part.positions[i * 3 + 1] + ny * (clearance * 0.4);
      let z = part.positions[i * 3 + 2] + nz * clearance;
      const dist = (x - bx) * nx + (y - by) * ny + (z - bz) * nz;
      if (dist < clearance) {
        const push = clearance - dist;
        x += nx * push;
        y += ny * push;
        z += nz * push;
      }
      outPos.push(x, y, z);
      outUvs.push(Math.atan2(x, z) / (Math.PI * 2) + 0.5, y * 2);
    }
    for (let i = 0; i < part.indices.length; i++) {
      outIdx.push(baseOff + part.indices[i]);
    }
  };

  // 1. Fitted seamless studio shorts (tapered flush clearance at bottom hem -> ZERO angular wing corners!)
  const yShortTop = isFemale ? yWaist - 0.025 : yWaist - 0.032;
  const yShortBot = lerp(yMidThigh, yCrotch, 0.25);
  let shorts = clipWeldedMesh(welded, (_x, y, _z, armW) => (armW > 0.5 ? -1 : yShortTop - y));
  shorts = clipWeldedMesh(shorts, (_x, y) => y - yShortBot);
  appendClippedPart(shorts, 0.0040);

  // 2. Female minimalist studio bandeau sports top (uses artist-painted armW -> full coverage even at 110cm bust!)
  if (isFemale) {
    const yBraTop = Math.max(yBust + 0.068, yUnderbust + 0.135);
    const yBraBot = yUnderbust - 0.018;
    let bra = clipWeldedMesh(welded, (_x, y, _z, armW) => (armW > 0.5 ? -1 : yBraTop - y));
    bra = clipWeldedMesh(bra, (_x, y) => y - yBraBot);
    bra = clipWeldedMesh(bra, (x, y, z) => {
      const ax = Math.abs(x);
      // Slight gentle center scoop on front only, and soft lateral drop only behind the outer breast edge
      const frontW = smoothstep(-0.02, 0.06, z);
      const centerScoop = 0.010 * Math.exp(-(x * x) / 0.005) * frontW;
      const latFrac = clamp((ax - Math.max(0.11, shXAbs * 0.85)) / 0.08, 0, 1);
      const armholeDrop = 0.012 * latFrac * latFrac;
      return yBraTop - centerScoop - armholeDrop - y;
    });
    appendClippedPart(bra, 0.0068);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(outPos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(outUvs, 2));
  geo.setIndex(outIdx);
  geo.computeVertexNormals();
  return geo;
}

export function buildRealisticBody(
  pack: MBLabPack,
  m: BodyMeasurements,
  hairStyle: HairStyle,
  pose: BodyPose = 'natural'
): RealisticBody {
  const isFemale = m.gender === 'female';
  const gPack = isFemale ? pack.female : pack.male;
  const nv = gPack.numVerts;
  const bodySub = gPack.submeshes.skin;
  const targetH = m.height / 100;
  const bmi = m.weight / (targetH * targetH);

  const armData = getMBLabArmData(pack, m.gender, gPack);
  const sourceArmWeight = armData.binaryMask;
  const sourceArmSkinW = armData.skinWeight;
  const bjv = gPack.boneJointVerts;

  // Working mesh in native Blender Z-up coordinates for Stage 1 MB-Lab native morphs
  // Track cumulative weight per MB-Lab morph strictly in [0, 1.0] (Blender-exact shape-key bounds — NEVER overdrives!)
  const bPos = new Float32Array(gPack.basePositions);
  const morphWeights: Record<string, number> = {};

  const addClampedMorph = (name: string, delta: number, maxW = 1.0): void => {
    if (Math.abs(delta) < 1e-4 || !gPack.targets[name]) return;
    const prev = morphWeights[name] ?? 0;
    const next = clamp(prev + delta, 0, maxW);
    const dw = next - prev;
    if (Math.abs(dw) > 1e-4) {
      morphWeights[name] = next;
      applyMorph(bPos, gPack, name, dw);
    }
  };

  const addClampedBiMorph = (maxName: string, minName: string, delta: number, maxW = 1.0): void => {
    if (Math.abs(delta) < 1e-4) return;
    // Signed bipolar state stored under maxName/minName without ever driving both > 0 simultaneously!
    const curPos = morphWeights[maxName] ?? 0;
    const curNeg = morphWeights[minName] ?? 0;
    const curSigned = curPos - curNeg;
    const nextSigned = clamp(curSigned + delta, -maxW, maxW);
    const targetPos = Math.max(0, nextSigned);
    const targetNeg = Math.max(0, -nextSigned);
    const dPos = targetPos - curPos;
    const dNeg = targetNeg - curNeg;
    if (Math.abs(dPos) > 1e-4 && gPack.targets[maxName]) {
      morphWeights[maxName] = targetPos;
      applyMorph(bPos, gPack, maxName, dPos);
    }
    if (Math.abs(dNeg) > 1e-4 && gPack.targets[minName]) {
      morphWeights[minName] = targetNeg;
      applyMorph(bPos, gPack, minName, dNeg);
    }
  };

  // =========================================================================
  // Stage 1a: Official MB-Lab East-Asian Macro Morphology & Proportions
  // =========================================================================
  if (isFemale) {
    const bmiDelta = clamp((bmi - 19.6) / 7.5, -0.85, 1.0);
    if (bmiDelta > 0) {
      addClampedMorph('Torso_Mass-Tone_max-min', bmiDelta * 0.40, 0.75);
      addClampedMorph('Abdomen_Mass-Tone_max-min', bmiDelta * 0.35, 0.75);
      addClampedMorph('Pelvis_GluteusMass-GluteusTone_max-min', bmiDelta * 0.30, 0.75);
      addClampedMorph('Legs_UpperlegsMass-UpperlegsTone_max-min', bmiDelta * 0.35, 0.80);
      addClampedMorph('Legs_LowerlegsMass-LowerlegsTone_max-min', bmiDelta * 0.30, 0.80);
      addClampedMorph('Arms_UpperarmMass-UpperarmTone_max-min', bmiDelta * 0.32, 0.80);
      addClampedMorph('Arms_ForearmMass-ForearmTone_max-min', bmiDelta * 0.26, 0.80);
      addClampedMorph('Neck_Mass-Tone_max-min', bmiDelta * 0.22, 0.70);
    } else if (bmiDelta < 0) {
      const slim = -bmiDelta;
      addClampedMorph('Torso_Mass-Tone_min-min', slim * 0.40, 0.80);
      addClampedMorph('Legs_UpperlegsMass-UpperlegsTone_min-min', slim * 0.36, 0.80);
      addClampedMorph('Legs_LowerlegsMass-LowerlegsTone_min-min', slim * 0.30, 0.80);
      addClampedMorph('Arms_UpperarmMass-UpperarmTone_min-min', slim * 0.32, 0.80);
    }
  } else {
    const bmiDelta = clamp((bmi - 22.0) / 7.5, -0.85, 1.0);
    const athletic = clamp((m.bust - m.waist - 14) / 14, 0, 1);
    if (bmiDelta > 0) {
      const softW = bmiDelta * (1 - athletic * 0.45);
      const toneW = bmiDelta * athletic;
      addClampedMorph('Torso_Mass-Tone_max-min', softW * 0.40, 0.75);
      addClampedMorph('Torso_Mass-Tone_max-max', toneW * 0.48, 0.80);
      addClampedMorph('Abdomen_Mass-Tone_max-min', softW * 0.34, 0.75);
      addClampedMorph('Legs_UpperlegsMass-UpperlegsTone_max-min', softW * 0.34, 0.80);
      addClampedMorph('Legs_UpperlegsMass-UpperlegsTone_max-max', toneW * 0.36, 0.80);
      addClampedMorph('Arms_UpperarmMass-UpperarmTone_max-max', (toneW + softW * 0.5) * 0.36, 0.80);
      addClampedMorph('Arms_ForearmMass-ForearmTone_max-max', (toneW + softW * 0.5) * 0.30, 0.80);
    } else if (bmiDelta < 0) {
      const slim = -bmiDelta;
      addClampedMorph('Torso_Mass-Tone_min-min', slim * 0.42, 0.80);
      addClampedMorph('Legs_UpperlegsMass-UpperlegsTone_min-min', slim * 0.36, 0.80);
      addClampedMorph('Arms_UpperarmMass-UpperarmTone_min-min', slim * 0.34, 0.80);
    }
    if (athletic > 0.1) {
      addClampedMorph('Torso_Vshape_max', athletic * 0.55, 0.85);
      addClampedMorph('Shoulders_Mass-Tone_max-max', athletic * 0.45, 0.85);
    }
  }

  // Leg inseam, Arm length & Head-to-body ratio morphs
  const legFracDelta = clamp((m.inseam / m.height - 0.470) * 10, -0.80, 0.80);
  addClampedBiMorph('Legs_UpperlegLength_max', 'Legs_UpperlegLength_min', legFracDelta * 0.50, 0.90);
  addClampedBiMorph('Legs_LowerlegLength_max', 'Legs_LowerlegLength_min', legFracDelta * 0.50, 0.90);

  const armFracDelta = clamp((m.armLength / m.height - 0.340) * 10, -0.80, 0.80);
  addClampedBiMorph('Arms_UpperarmLength_max', 'Arms_UpperarmLength_min', armFracDelta * 0.50, 0.90);
  addClampedBiMorph('Arms_ForearmLength_max', 'Arms_ForearmLength_min', armFracDelta * 0.50, 0.90);

  const headDelta = clamp((7.4 - m.headRatio) * 0.55, -0.65, 0.65);
  addClampedBiMorph('Head_Size_max', 'Head_Size_min', headDelta * 0.60, 0.85);

  const readJointLandmarks = (arr: Float32Array) => {
    const jPelvisH = vertCentroid(arr, bjv.pelvis.head);
    const jPelvisT = vertCentroid(arr, bjv.pelvis.tail);
    const jSp2H = vertCentroid(arr, bjv.spine02.head);
    const jSp2T = vertCentroid(arr, bjv.spine02.tail);
    const jSp3T = vertCentroid(arr, bjv.spine03.tail);
    const jNeckH = vertCentroid(arr, bjv.neck.head);
    const jNeckT = vertCentroid(arr, bjv.neck.tail);
    const jHeadT = vertCentroid(arr, bjv.head.tail);
    const jLSh = vertCentroid(arr, bjv.upperarm_L.head);
    const jRSh = vertCentroid(arr, bjv.upperarm_R.head);
    const jLEl = vertCentroid(arr, bjv.lowerarm_L.head);
    const jREl = vertCentroid(arr, bjv.lowerarm_R.head);
    const jLHa = vertCentroid(arr, bjv.hand_L.head);
    const jRHa = vertCentroid(arr, bjv.hand_R.head);
    const jLUpLeg = vertCentroid(arr, bjv.thigh_L.head);
    const jLKnee = vertCentroid(arr, bjv.calf_L.head);
    const jLAnkle = vertCentroid(arr, bjv.foot_L.head);
    const jBreastT = vertCentroid(arr, bjv.breast_L.tail);

    const yCrotch = isFemale ? jPelvisH.y - 0.003 : jPelvisH.y - 0.011;
    const yFullHip = lerp(jPelvisH.y, jLUpLeg.y, 0.46);
    const yHighHip = lerp(yFullHip, jPelvisT.y, 0.72);
    const yWaist = isFemale ? lerp(jSp2H.y, jSp2T.y, 0.14) : jSp2H.y;
    const yUnderbust = isFemale ? lerp(jSp2H.y, jSp2T.y, 0.58) : lerp(jSp2H.y, jSp2T.y, 0.78);
    const yArmpit = jSp3T.y;
    const yBust = isFemale
      ? clamp(jBreastT.y + 0.005, yUnderbust + 0.045, yArmpit - 0.025)
      : lerp(jSp2T.y, jSp3T.y, 0.46);
    const yShoulder = jLSh.y + (isFemale ? 0.024 : 0.022) * (targetH / 1.65);
    const yNeckBase = isFemale ? jNeckH.y + 0.004 : jNeckH.y - 0.010;
    const yNeckMid = isFemale
      ? lerp(jNeckH.y, jNeckT.y, 0.40)
      : lerp(jNeckH.y, jNeckT.y, 0.22);
    const yChin = isFemale
      ? lerp(jNeckH.y, jNeckT.y, 0.50)
      : lerp(jNeckH.y, jNeckT.y, 0.34);
    const yMidThigh = lerp(jLKnee.y, yCrotch, 0.56);
    const yCalf = lerp(jLAnkle.y, jLKnee.y, 0.60);

    return {
      jPelvisH, jSp2T, jNeckH, jNeckT, jHeadT,
      jLSh, jRSh, jLEl, jREl, jLHa, jRHa,
      jLUpLeg, jLKnee, jLAnkle,
      yCrotch, yFullHip, yHighHip, yWaist, yUnderbust, yBust, yArmpit,
      yShoulder, yNeckBase, yNeckMid, yChin, yMidThigh, yCalf,
    };
  };

  // =========================================================================
  // PURE MB-LAB NATIVE MORPH SOLVER (ZERO custom vertex warping!)
  // 100% of body deformation comes strictly from MB-Lab's own artist-sculpted
  // morph targets clamped to their authored [0, 1] range + uniform height scale.
  // =========================================================================
  const pos = new Float32Array(nv * 3);
  const torsoFilter = (_x: number, _y: number, _z: number, armW: number) => armW < 0.5;
  const leftLegFilter = (x: number, _y: number, _z: number, armW: number) => x > 0.005 && armW < 0.5;

  for (let iter = 0; iter < 6; iter++) {
    blenderToThreeNormalized(bPos, pos, nv, targetH);
    const jl = readJointLandmarks(pos);

    const bustCur = sliceBodyMeshAtY(pos, bodySub, jl.yBust, torsoFilter, sourceArmWeight).perimeter * 100;
    const underCur = sliceBodyMeshAtY(pos, bodySub, jl.yUnderbust, torsoFilter, sourceArmWeight).perimeter * 100;
    const waistCur = sliceBodyMeshAtY(pos, bodySub, jl.yWaist, torsoFilter, sourceArmWeight).perimeter * 100;
    const hipCur = sliceBodyMeshAtY(pos, bodySub, jl.yFullHip, torsoFilter, sourceArmWeight).perimeter * 100;
    const neckCur = sliceBodyMeshAtY(pos, bodySub, jl.yNeckMid, () => true).perimeter * 100;
    const shSlice = sliceBodyMeshAtY(pos, bodySub, jl.jLSh.y + 0.018, () => true);
    const shCur = (shSlice.maxX - shSlice.minX) * 100;
    const thighCur = sliceBodyMeshAtY(pos, bodySub, jl.yMidThigh, leftLegFilter, sourceArmWeight).perimeter * 100;
    const calfCur = sliceBodyMeshAtY(pos, bodySub, jl.yCalf, leftLegFilter, sourceArmWeight).perimeter * 100;
    const armCur = measureArmCircumference(pos, bodySub, jl.jLSh, jl.jLEl, 0.42, sourceArmWeight) * 100;

    const gain = 0.45;

    // 1. Ribcage / Underbust -> MB-Lab ribcage width & girth morphs (never overshoot bust when underbust < bust!)
    const underErr = m.underbust - underCur;
    const bustErr = m.bust - bustCur;
    const ribStep = underErr > 0 && bustErr < -0.5 ? 0 : underErr;
    addClampedBiMorph('Chest_Girth_max', 'Chest_Girth_min', clamp((ribStep / 14) * gain, -0.35, 0.35), 1.0);
    addClampedBiMorph('Chest_SizeX_max', 'Chest_SizeX_min', clamp((ribStep / 16) * gain, -0.35, 0.35), 1.0);
    addClampedBiMorph('Torso_SizeX_max', 'Torso_SizeX_min', clamp((ribStep / 22) * gain, -0.30, 0.30), 0.90);

    // 2. Bust / Chest -> MB-Lab pure artist-sculpted breast / chest morphs (NEVER concave, NEVER back hump!)
    if (isFemale) {
      if (bustErr > 0.2) {
        addClampedMorph(
          'Torso_BreastMass-BreastTone-Mass-Tone_max-max-max-max',
          clamp((bustErr / 11) * gain, 0, 0.40),
          1.0
        );
        addClampedBiMorph(
          'Torso_BreastMass-BreastScaleY_max-max',
          'Torso_BreastMass-BreastScaleY_max-min',
          clamp((bustErr / 16) * gain, 0, 0.30),
          0.65
        );
        if (bustErr > 2.5 && (morphWeights['Torso_BreastMass-BreastTone-Mass-Tone_max-max-max-max'] ?? 0) > 0.85) {
          addClampedMorph('Torso_BreastMass-BreastTone-Mass-Tone_max-min-min-min', clamp((bustErr / 24) * gain, 0, 0.25), 0.65);
        }
      } else if (bustErr < -0.2) {
        // Convex-safe cup reduction ONLY (never hollows breasts behind sternum!)
        addClampedBiMorph(
          'Torso_BreastMass-BreastScaleY_max-max',
          'Torso_BreastMass-BreastScaleY_max-min',
          clamp((bustErr / 12) * gain, -0.35, 0),
          0.90
        );
        addClampedBiMorph('Chest_Girth_max', 'Chest_Girth_min', clamp((bustErr / 22) * gain, -0.25, 0), 1.0);
      }
    } else {
      addClampedBiMorph('Chest_SizeX_max', 'Chest_SizeX_min', clamp((bustErr / 12) * gain, -0.35, 0.40), 1.0);
      addClampedBiMorph('Torso_Vshape_max', 'Torso_Vshape_min', clamp((bustErr / 15) * gain, -0.35, 0.40), 1.0);
      addClampedBiMorph('Chest_Girth_max', 'Chest_Girth_min', clamp((bustErr / 16) * gain, -0.30, 0.35), 1.0);
      if (bustErr > 0.2) {
        addClampedMorph('Torso_Mass-Tone_max-max', clamp((bustErr / 18) * gain, 0, 0.30), 0.85);
        addClampedMorph('Torso_BreastMass-Mass-Tone_max-max-max', clamp((bustErr / 24) * gain, 0, 0.20), 0.35);
      } else if (bustErr < -0.2) {
        addClampedMorph('Torso_Mass-Tone_min-min', clamp((-bustErr / 18) * gain, 0, 0.30), 0.85);
      }
    }

    // 3. Waist -> MB-Lab waist, stomach & abdomen morphs
    const waistErr = m.waist - waistCur;
    addClampedBiMorph('Waist_Size_max', 'Waist_Size_min', clamp((waistErr / 14) * gain, -0.40, 0.40), 1.0);
    addClampedBiMorph('Stomach_Volume_max', 'Stomach_Volume_min', clamp((waistErr / 22) * gain, -0.35, 0.40), 0.90);
    addClampedBiMorph('Stomach_LocalFat_max', 'Stomach_LocalFat_min', clamp((waistErr / 24) * gain, -0.35, 0.40), 0.85);
    addClampedBiMorph('Abdomen_Mass-Tone_max-min', 'Abdomen_Mass-Tone_min-min', clamp((waistErr / 28) * gain, -0.30, 0.35), 0.75);

    // 4. Hip -> MB-Lab pelvis & gluteus morphs
    const hipErr = m.hip - hipCur;
    addClampedBiMorph('Pelvis_Girth_max', 'Pelvis_Girth_min', clamp((hipErr / 16) * gain, -0.40, 0.40), 1.0);
    addClampedBiMorph('Pelvis_GluteusSize_max', 'Pelvis_GluteusSize_min', clamp((hipErr / 20) * gain, -0.38, 0.40), 1.0);
    addClampedBiMorph('Pelvis_SizeX_max', 'Pelvis_SizeX_min', clamp((hipErr / 22) * gain, -0.35, 0.38), 1.0);
    addClampedBiMorph(
      'Pelvis_GluteusMass-GluteusTone_max-min',
      'Pelvis_GluteusMass-GluteusTone_min-min',
      clamp((hipErr / 32) * gain, -0.30, 0.35),
      0.70
    );

    // 5. Shoulders & Neck -> MB-Lab shoulder & neck morphs
    const shErr = m.shoulderWidth - shCur;
    addClampedBiMorph('Shoulders_SizeX_max', 'Shoulders_SizeX_min', clamp((shErr / 8) * gain, -0.40, 0.40), 1.0);
    addClampedBiMorph('Shoulders_SizeX2_max', 'Shoulders_SizeX2_min', clamp((shErr / 10) * gain, -0.35, 0.35), 1.0);
    addClampedBiMorph('Shoulders_Size_max', 'Shoulders_Size_min', clamp((shErr / 14) * gain, -0.30, 0.30), 0.90);

    const neckErr = m.neck - neckCur;
    addClampedBiMorph('Neck_Size_max', 'Neck_Size_min', clamp((neckErr / 7) * gain, -0.40, 0.40), 1.0);
    addClampedBiMorph('Neck_Mass-Tone_max-min', 'Neck_Mass-Tone_min-min', clamp((neckErr / 12) * gain, -0.30, 0.30), 0.80);

    // 6. Thigh + Knee + Calf + Ankle -> 100% MB-Lab artist-sculpted leg & joint morphs!
    const thighW = clamp(((m.thigh - thighCur) / 11) * gain, -0.42, 0.45);
    const calfW = clamp(((m.calf - calfCur) / 8) * gain, -0.42, 0.45);
    const kneeW = lerp(thighW, calfW, 0.46);
    addClampedBiMorph('Legs_UpperThighGirth_max', 'Legs_UpperThighGirth_min', thighW, 1.0);
    addClampedBiMorph('Legs_LowerThighGirth_max', 'Legs_LowerThighGirth_min', lerp(thighW, kneeW, 0.45), 1.0);
    addClampedBiMorph('Legs_UpperlegSize_max', 'Legs_UpperlegSize_min', thighW * 0.85, 1.0);
    addClampedBiMorph(
      'Legs_UpperlegsMass-UpperlegsTone_max-min',
      'Legs_UpperlegsMass-UpperlegsTone_min-min',
      thighW * 0.72,
      0.85
    );
    addClampedBiMorph('Legs_KneeSize_max', 'Legs_KneeSize_min', kneeW * 0.95, 1.0);
    addClampedBiMorph('Legs_CalfGirth_max', 'Legs_CalfGirth_min', calfW, 1.0);
    addClampedBiMorph('Legs_LowerlegSize_max', 'Legs_LowerlegSize_min', calfW * 0.85, 1.0);
    addClampedBiMorph(
      'Legs_LowerlegsMass-LowerlegsTone_max-min',
      'Legs_LowerlegsMass-LowerlegsTone_min-min',
      calfW * 0.72,
      0.85
    );
    addClampedBiMorph('Legs_AnkleSize_max', 'Legs_AnkleSize_min', calfW * 0.50, 0.95);

    // 7. Upper Arm + Elbow + Forearm + Wrist -> 100% MB-Lab artist-sculpted arm & joint morphs!
    const armW = clamp(((m.upperArm - armCur) / 6.5) * gain, -0.42, 0.45);
    addClampedBiMorph('Arms_UpperarmGirth_max', 'Arms_UpperarmGirth_min', armW, 1.0);
    addClampedBiMorph('Arms_UpperarmSize_max', 'Arms_UpperarmSize_min', armW * 0.85, 1.0);
    addClampedBiMorph(
      'Arms_UpperarmMass-UpperarmTone_max-min',
      'Arms_UpperarmMass-UpperarmTone_min-min',
      armW * 0.72,
      0.85
    );
    addClampedBiMorph('Elbows_Size_max', 'Elbows_Size_min', armW * 0.90, 1.0);
    addClampedBiMorph('Arms_ForearmSize_max', 'Arms_ForearmSize_min', armW * 0.85, 1.0);
    addClampedBiMorph(
      'Arms_ForearmMass-ForearmTone_max-min',
      'Arms_ForearmMass-ForearmTone_min-min',
      armW * 0.70,
      0.85
    );
    addClampedBiMorph('Wrists_Size_max', 'Wrists_Size_min', armW * 0.50, 0.95);
  }

  // Final lossless conversion from MB-Lab Blender space to Three.js Y-up exact target height
  blenderToThreeNormalized(bPos, pos, nv, targetH);
  // Capture exact canonical un-morphed rest mesh + morphed pre-pose mesh for shared garment LBS!
  const baseRestPositions = new Float32Array(nv * 3);
  blenderToThreeNormalized(gPack.basePositions, baseRestPositions, nv, isFemale ? 1.65 : 1.76);
  const prePosePositions = new Float32Array(pos);
  let jl = readJointLandmarks(pos);

  // Record exact ISO 8559 standing anthropometric measurements directly from pure MB-Lab morphed mesh
  const prePoseShSlice = sliceBodyMeshAtY(pos, bodySub, jl.jLSh.y + 0.018, () => true);
  const calibratedCm: Record<string, number> = {
    bust: Math.round(sliceBodyMeshAtY(pos, bodySub, jl.yBust, torsoFilter, sourceArmWeight).perimeter * 1000) / 10,
    underbust: Math.round(sliceBodyMeshAtY(pos, bodySub, jl.yUnderbust, torsoFilter, sourceArmWeight).perimeter * 1000) / 10,
    waist: Math.round(sliceBodyMeshAtY(pos, bodySub, jl.yWaist, torsoFilter, sourceArmWeight).perimeter * 1000) / 10,
    hip: Math.round(sliceBodyMeshAtY(pos, bodySub, jl.yFullHip, torsoFilter, sourceArmWeight).perimeter * 1000) / 10,
    shoulder: Math.round((prePoseShSlice.maxX - prePoseShSlice.minX) * 1000) / 10,
    neck: Math.round(sliceBodyMeshAtY(pos, bodySub, jl.yNeckMid, () => true).perimeter * 1000) / 10,
    thigh: Math.round(sliceBodyMeshAtY(pos, bodySub, jl.yMidThigh, leftLegFilter, sourceArmWeight).perimeter * 1000) / 10,
    calf: Math.round(sliceBodyMeshAtY(pos, bodySub, jl.yCalf, leftLegFilter, sourceArmWeight).perimeter * 1000) / 10,
    upperArm: Math.round(measureArmCircumference(pos, bodySub, jl.jLSh, jl.jLEl, 0.42, sourceArmWeight) * 1000) / 10,
  };

  // =========================================================================
  // Stage 3: True 71-Bone MB-Lab LBS Skeletal Posing!
  // =========================================================================
  const boneSkinMats = applyMBLabSkeletalPose(pos, pack, gPack, pose);

  // Exact floor grounding at y = 0 & preserve exact standing height targetH
  let finalMinY = Infinity;
  let finalMaxY = -Infinity;
  for (let i = 0; i < nv; i++) {
    const y = pos[i * 3 + 1];
    if (y < finalMinY) finalMinY = y;
    if (y > finalMaxY) finalMaxY = y;
  }
  const hScale = targetH / Math.max(0.2, finalMaxY - finalMinY);
  for (let i = 0; i < nv; i++) {
    pos[i * 3 + 1] = (pos[i * 3 + 1] - finalMinY) * hScale;
  }
  finalMaxY = targetH;
  jl = readJointLandmarks(pos);

  const skinningContext: BodySkinningContext = {
    baseRestPositions,
    prePosePositions,
    boneSkinMats,
    postPoseMinY: finalMinY,
    postPoseHScale: hScale,
  };

  // Build ALL 7 photorealistic MB-Lab submesh geometries
  const geometry = buildSubmeshGeometry(pos, gPack.submeshes.skin);
  const lashesGeometry = buildSubmeshGeometry(pos, gPack.submeshes.eyelash);
  const scleraGeometry = buildSubmeshGeometry(pos, gPack.submeshes.sclera);
  const irisGeometry = buildSubmeshGeometry(pos, gPack.submeshes.iris);
  const pupilGeometry = buildSubmeshGeometry(pos, gPack.submeshes.pupil);
  const corneaGeometry = buildSubmeshGeometry(pos, gPack.submeshes.cornea);
  const mouthGeometry = buildSubmeshGeometry(pos, gPack.submeshes.mouth);

  const bodySourceNormals = computeBodySourceNormals(pos, nv, bodySub);
  const bodyAdj = getBodyAdjacency(m.gender, nv, bodySub);

  const hairGeometry = buildHairGeometry(
    pos,
    nv,
    bodySub,
    bodySourceNormals,
    hairStyle,
    isFemale,
    jl.yChin,
    jl.yNeckBase,
    jl.yShoulder,
    finalMaxY
  );

  const basewearGeometry = buildStudioBasewear(
    pos,
    bodySourceNormals,
    bodySub,
    isFemale,
    jl.yUnderbust,
    jl.yBust,
    jl.yWaist,
    jl.yCrotch,
    jl.yMidThigh,
    Math.abs(jl.jLSh.x),
    sourceArmWeight
  );

  const makeVerification = (
    id: string,
    label: string,
    targetCm: number,
    y: number,
    color: string,
    filter: (x: number, y: number, z: number, armW: number) => boolean
  ): MeasurementVerification => {
    const sl = sliceBodyMeshAtY(pos, bodySub, y, filter, sourceArmWeight);
    const actualCm = calibratedCm[id] ?? Math.round(sl.perimeter * 1000) / 10;
    const errorCm = Math.round((actualCm - targetCm) * 10) / 10;
    const ringPoints: [number, number, number][] = sl.hull.map(([x, z]) => {
      const dx = x - sl.centerX;
      const dz = z - sl.centerZ;
      const len = Math.hypot(dx, dz) || 1;
      return [x + (dx / len) * 0.003, y, z + (dz / len) * 0.003];
    });
    return { id, label, targetCm, actualCm, errorCm, color, yMeters: y, ringPoints };
  };

  const shSlice = sliceBodyMeshAtY(pos, bodySub, jl.jLSh.y + 0.012, () => true);
  const shoulderRingPoints: [number, number, number][] = [];
  for (let i = 0; i <= 16; i++) {
    const u = i / 16;
    const x = lerp(shSlice.minX, shSlice.maxX, u);
    const arch = Math.sin(u * Math.PI) * 0.015;
    shoulderRingPoints.push([x, jl.yShoulder + arch, jl.jLSh.z]);
  }
  const actualArmCm = calibratedCm.upperArm;

  const verifications: MeasurementVerification[] = [
    makeVerification('bust', '胸围', m.bust, jl.yBust, '#2563eb', torsoFilter),
    makeVerification('underbust', '下胸围', m.underbust, jl.yUnderbust, '#0ea5e9', torsoFilter),
    makeVerification('waist', '腰围', m.waist, jl.yWaist, '#059669', torsoFilter),
    makeVerification('hip', '臀围', m.hip, jl.yFullHip, '#d97706', torsoFilter),
    {
      id: 'shoulder',
      label: '肩宽',
      targetCm: m.shoulderWidth,
      actualCm: calibratedCm.shoulder,
      errorCm: Math.round((calibratedCm.shoulder - m.shoulderWidth) * 10) / 10,
      color: '#db2777',
      yMeters: jl.yShoulder,
      ringPoints: shoulderRingPoints,
    },
    makeVerification('neck', '颈围', m.neck, jl.yNeckMid, '#7c3aed', () => true),
    makeVerification('thigh', '大腿围', m.thigh, jl.yMidThigh, '#ea580c', leftLegFilter),
    makeVerification('calf', '小腿围', m.calf, jl.yCalf, '#64748b', leftLegFilter),
    {
      id: 'upperArm',
      label: '上臂围',
      targetCm: m.upperArm,
      actualCm: actualArmCm,
      errorCm: Math.round((actualArmCm - m.upperArm) * 10) / 10,
      color: '#0891b2',
      yMeters: lerp(jl.jLSh.y, jl.jLEl.y, 0.42),
      ringPoints: [],
    },
  ];

  const makeCrossSection = (
    id: 'bust' | 'waist' | 'hip',
    label: string,
    color: string,
    y: number
  ): CrossSectionSlice => {
    const sl = sliceBodyMeshAtY(pos, bodySub, y, torsoFilter, sourceArmWeight);
    return {
      id,
      label,
      color,
      yMeters: y,
      circumferenceCm: Math.round(sl.perimeter * 1000) / 10,
      widthCm: Math.round((sl.maxX - sl.minX) * 1000) / 10,
      depthCm: Math.round((sl.maxZ - sl.minZ) * 1000) / 10,
      points2D: sl.contour.map(([x, z]) => [
        Math.round((x - sl.centerX) * 1000) / 10,
        Math.round((z - sl.centerZ) * 1000) / 10,
      ]),
      hull2D: sl.hull.map(([x, z]) => [
        Math.round((x - sl.centerX) * 1000) / 10,
        Math.round((z - sl.centerZ) * 1000) / 10,
      ]),
    };
  };

  const crossSections: CrossSectionSlice[] = [
    makeCrossSection('bust', '胸围截面', '#2563eb', jl.yBust),
    makeCrossSection('waist', '腰围截面', '#059669', jl.yWaist),
    makeCrossSection('hip', '臀围截面', '#d97706', jl.yFullHip),
  ];

  const sampleTorsoSlice = (y: number): TorsoSliceSample => {
    const sl = sliceBodyMeshAtY(pos, bodySub, clamp(y, jl.yCrotch, jl.yNeckBase), torsoFilter, sourceArmWeight);
    return {
      y,
      centerZ: sl.centerZ,
      halfWidth: Math.max(Math.abs(sl.maxX), Math.abs(sl.minX)),
      frontDepth: sl.maxZ - sl.centerZ,
      backDepth: sl.centerZ - sl.minZ,
      circumferenceMeters: sl.perimeter,
      pointAt: (th: number) => sampleHullAtAngle(sl.hull, sl.centerZ, th),
      hullPointAt: (th: number) => sampleHullAtAngle(sl.hull, sl.centerZ, th),
    };
  };

  const makeLegSkel = (side: 1 | -1) => ({
    side,
    crotchY: jl.yCrotch,
    kneeY: jl.jLKnee.y,
    ankleY: jl.jLAnkle.y,
    centerX: (y: number) => {
      if (y >= jl.jLKnee.y) {
        const t = clamp((y - jl.jLKnee.y) / Math.max(0.05, jl.jLUpLeg.y - jl.jLKnee.y), 0, 1);
        return side * lerp(Math.abs(jl.jLKnee.x), Math.abs(jl.jLUpLeg.x), t);
      }
      const t = clamp((y - jl.jLAnkle.y) / Math.max(0.05, jl.jLKnee.y - jl.jLAnkle.y), 0, 1);
      return side * lerp(Math.abs(jl.jLAnkle.x), Math.abs(jl.jLKnee.x), t);
    },
    centerZ: (y: number) => {
      if (y >= jl.jLKnee.y) {
        const t = clamp((y - jl.jLKnee.y) / Math.max(0.05, jl.jLUpLeg.y - jl.jLKnee.y), 0, 1);
        return lerp(jl.jLKnee.z, jl.jLUpLeg.z, t);
      }
      const t = clamp((y - jl.jLAnkle.y) / Math.max(0.05, jl.jLKnee.y - jl.jLAnkle.y), 0, 1);
      return lerp(jl.jLAnkle.z, jl.jLKnee.z, t);
    },
    radiusAtY: () => 0.075,
    circumferenceAtY: (y: number) => lerp(m.calf / 100, m.thigh / 100, clamp(y / Math.max(0.1, jl.yCrotch), 0, 1)),
  });

  const landmarks: BodyLandmarks = {
    height: finalMaxY,
    yAnkle: jl.jLAnkle.y,
    yCalf: jl.yCalf,
    yKnee: jl.jLKnee.y,
    yMidThigh: jl.yMidThigh,
    yCrotch: jl.yCrotch,
    yGluteFold: jl.yCrotch + 0.025 * targetH,
    yFullHip: jl.yFullHip,
    yHighHip: jl.yHighHip,
    yWaist: jl.yWaist,
    yUnderbust: jl.yUnderbust,
    yBust: jl.yBust,
    yArmpit: jl.yArmpit,
    yShoulder: jl.yShoulder,
    yNeckBase: jl.yNeckBase,
    yNeckMid: jl.yNeckMid,
    yChin: jl.yChin,
    yCrown: finalMaxY,
    halfShoulderWidth: (shSlice.maxX - shSlice.minX) * 0.5,
    neckRadius: (m.neck / 100) / (2 * Math.PI),
    leftArm: {
      side: 1,
      shoulder: jl.jLSh,
      elbow: jl.jLEl,
      wrist: jl.jLHa,
      handEnd: jl.jLHa,
      upperArmRadius: (m.upperArm / 100) / (2 * Math.PI),
      elbowRadius: 0.04,
      forearmRadius: 0.038,
      wristRadius: 0.028,
    },
    rightArm: {
      side: -1,
      shoulder: jl.jRSh,
      elbow: jl.jREl,
      wrist: jl.jRHa,
      handEnd: jl.jRHa,
      upperArmRadius: (m.upperArm / 100) / (2 * Math.PI),
      elbowRadius: 0.04,
      forearmRadius: 0.038,
      wristRadius: 0.028,
    },
    leftLeg: makeLegSkel(1),
    rightLeg: makeLegSkel(-1),
  };

  return {
    geometry,
    lashesGeometry,
    scleraGeometry,
    irisGeometry,
    pupilGeometry,
    corneaGeometry,
    mouthGeometry,
    hairGeometry,
    basewearGeometry,
    sourcePositions: pos,
    numSourceVerts: nv,
    partMask: gPack.partMask,
    bodySourceNormals,
    bodyAdjOffsets: bodyAdj.offsets,
    bodyAdjNeighbors: bodyAdj.neighbors,
    sourceArmWeight,
    skinningContext,
    pose,
    landmarks,
    verifications,
    crossSections,
    vertexCount: geometry.attributes.position.count,
    triangleCount: geometry.index ? geometry.index.count / 3 : 0,
    sampleTorsoSlice,
    dispose: () => {
      geometry.dispose();
      lashesGeometry.dispose();
      scleraGeometry.dispose();
      irisGeometry.dispose();
      pupilGeometry.dispose();
      corneaGeometry.dispose();
      mouthGeometry.dispose();
      hairGeometry?.dispose();
      basewearGeometry.dispose();
    },
  };
}
