import * as THREE from 'three';
import { MeshBVH, HitPointInfo } from 'three-mesh-bvh';
import { Gender, HairStyle } from '../types/body';
import { GarmentMeasurements } from '../types/garment';
import { CC0GarmentPreset } from './cc0GarmentCatalog';
import { LiveClothPiece, LiveOutfitSimulation } from './garmentSimulationTypes';
import { RealisticBody } from './realisticBodyEngine';

interface BufSlice {
  offset: number;
  count: number;
}

interface AssetBindingMetaV2 {
  restPos: BufSlice;
  restNorm: BufSlice;
  skinIndices: BufSlice;
  skinWeights: BufSlice;
  morphVerts: BufSlice;
  morphWeights: BufSlice;
  meta: BufSlice;
}

interface AssetManifestEntry {
  kind: 'hair' | 'shoes' | 'tshirt' | 'sweatshirt' | 'jeans' | 'dress';
  numVerts: number;
  numIndices: number;
  textures: {
    map?: string;
    normalMap?: string;
    aoMap?: string;
  };
  uv: BufSlice;
  indices: BufSlice;
  bindings: Partial<Record<Gender, AssetBindingMetaV2>>;
}

interface CC0Manifest {
  version: number;
  license: string;
  assets: Record<string, AssetManifestEntry>;
}

export interface CC0BindingArrays {
  restPos: Float32Array;
  restNorm: Float32Array;
  skinIndices: Uint8Array;
  skinWeights: Float32Array;
  morphVerts: Uint16Array;
  morphWeights: Float32Array;
  meta: Float32Array;
}

export interface CC0AssetMesh {
  id: string;
  kind: AssetManifestEntry['kind'];
  numVerts: number;
  numIndices: number;
  uv: Float32Array;
  indices: Uint16Array;
  textures: AssetManifestEntry['textures'];
  bindings: Partial<Record<Gender, CC0BindingArrays>>;
}

export interface CC0AssetPack {
  assets: Record<string, CC0AssetMesh>;
  getTexture: (filename: string, isSRGB: boolean) => THREE.Texture;
}

let cachedPackPromise: Promise<CC0AssetPack> | null = null;

export function loadCC0Pack(): Promise<CC0AssetPack> {
  if (cachedPackPromise) return cachedPackPromise;
  cachedPackPromise = (async () => {
    const [jsonRes, binRes] = await Promise.all([
      fetch('/assets/cc0/cc0-pack.json'),
      fetch('/assets/cc0/cc0-pack.bin'),
    ]);
    if (!jsonRes.ok || !binRes.ok) {
      throw new Error(`CC0 asset pack load failed (${jsonRes.status}/${binRes.status})`);
    }
    const manifest: CC0Manifest = await jsonRes.json();
    const buf = await binRes.arrayBuffer();

    const assets: Record<string, CC0AssetMesh> = {};
    for (const [id, entry] of Object.entries(manifest.assets)) {
      const bindings: Partial<Record<Gender, CC0BindingArrays>> = {};
      for (const g of ['female', 'male'] as Gender[]) {
        const b = entry.bindings[g];
        if (!b) continue;
        bindings[g] = {
          restPos: new Float32Array(buf, b.restPos.offset, b.restPos.count),
          restNorm: new Float32Array(buf, b.restNorm.offset, b.restNorm.count),
          skinIndices: new Uint8Array(buf, b.skinIndices.offset, b.skinIndices.count),
          skinWeights: new Float32Array(buf, b.skinWeights.offset, b.skinWeights.count),
          morphVerts: new Uint16Array(buf, b.morphVerts.offset, b.morphVerts.count),
          morphWeights: new Float32Array(buf, b.morphWeights.offset, b.morphWeights.count),
          meta: new Float32Array(buf, b.meta.offset, b.meta.count),
        };
      }
      assets[id] = {
        id,
        kind: entry.kind,
        numVerts: entry.numVerts,
        numIndices: entry.numIndices,
        uv: new Float32Array(buf, entry.uv.offset, entry.uv.count),
        indices: new Uint16Array(buf, entry.indices.offset, entry.indices.count),
        textures: entry.textures,
        bindings,
      };
    }

    const texLoader = new THREE.TextureLoader();
    const texCache = new Map<string, THREE.Texture>();
    const getTexture = (filename: string, isSRGB: boolean): THREE.Texture => {
      const key = `${filename}_${isSRGB ? 's' : 'l'}`;
      const existing = texCache.get(key);
      if (existing) return existing;
      const tex = texLoader.load(`/assets/cc0/${filename}`);
      tex.colorSpace = isSRGB ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      tex.anisotropy = 8;
      tex.needsUpdate = true;
      texCache.set(key, tex);
      return tex;
    };

    return { assets, getTexture };
  })();
  return cachedPackPromise;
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

function strainToRGB(strain: number): [number, number, number] {
  const s = clamp(strain, -1, 1);
  const cLoose = [0.22, 0.62, 0.98];
  const cIdeal = [0.16, 0.80, 0.56];
  const cSnug = [0.98, 0.72, 0.16];
  const cTight = [0.96, 0.23, 0.30];
  if (s < 0) {
    const t = -s;
    return [lerp(cIdeal[0], cLoose[0], t), lerp(cIdeal[1], cLoose[1], t), lerp(cIdeal[2], cLoose[2], t)];
  }
  if (s < 0.5) {
    const t = s / 0.5;
    return [lerp(cIdeal[0], cSnug[0], t), lerp(cIdeal[1], cSnug[1], t), lerp(cIdeal[2], cSnug[2], t)];
  }
  const t = (s - 0.5) / 0.5;
  return [lerp(cSnug[0], cTight[0], t), lerp(cSnug[1], cTight[1], t), lerp(cSnug[2], cTight[2], t)];
}

function easeToStrain(easeCm: number, idealMin: number, idealMax: number): number {
  if (easeCm < 0.5) return clamp(0.68 + (0.5 - easeCm) / 5.5, 0.68, 1.0);
  if (easeCm < idealMin) return lerp(0.68, 0.15, (easeCm - 0.5) / Math.max(0.5, idealMin - 0.5));
  if (easeCm <= idealMax) return ((0.5 * (idealMin + idealMax) - easeCm) / (idealMax - idealMin)) * 0.22;
  return clamp(-((easeCm - idealMax) / 14), -1.0, -0.1);
}

// ---------------------------------------------------------------------------
// Per-Body Cached MeshBVH Hard Anti-Clipping Shield (Powered by three-mesh-bvh)
// ---------------------------------------------------------------------------

interface CachedBodyBVH {
  bvh: MeshBVH;
  positions: Float32Array;
  normals: Float32Array;
  index: THREE.BufferAttribute;
}

const bodyBVHCache = new WeakMap<THREE.BufferGeometry, CachedBodyBVH>();

function getBodyBVH(body: RealisticBody): CachedBodyBVH {
  const existing = bodyBVHCache.get(body.geometry);
  if (existing) return existing;
  const posAttr = body.geometry.getAttribute('position') as THREE.BufferAttribute;
  const normAttr = body.geometry.getAttribute('normal') as THREE.BufferAttribute;
  const idxAttr = body.geometry.getIndex() as THREE.BufferAttribute;
  const bvh = new MeshBVH(body.geometry, { indirect: true, maxDepth: 28 });
  const entry: CachedBodyBVH = {
    bvh,
    positions: posAttr.array as Float32Array,
    normals: normAttr.array as Float32Array,
    index: idxAttr,
  };
  bodyBVHCache.set(body.geometry, entry);
  return entry;
}

const _qPt = new THREE.Vector3();
const _hit: HitPointInfo = { point: new THREE.Vector3(), distance: 0, faceIndex: 0 };
const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vC = new THREE.Vector3();
const _bary = new THREE.Vector3();
const _nA = new THREE.Vector3();
const _nB = new THREE.Vector3();
const _nC = new THREE.Vector3();
const _hitN = new THREE.Vector3();
const _tri = new THREE.Triangle();

function pushOutsideSkinBVH(
  bvhData: CachedBodyBVH,
  pos: Float32Array,
  idx3: number,
  minClearance: number,
  maxQueryDist = 0.065
): void {
  _qPt.set(pos[idx3], pos[idx3 + 1], pos[idx3 + 2]);
  const res = bvhData.bvh.closestPointToPoint(_qPt, _hit, 0, maxQueryDist);
  if (!res) return;

  const f = res.faceIndex * 3;
  const ia = bvhData.index.getX(f);
  const ib = bvhData.index.getX(f + 1);
  const ic = bvhData.index.getX(f + 2);

  const bp = bvhData.positions;
  const bn = bvhData.normals;
  _vA.set(bp[ia * 3], bp[ia * 3 + 1], bp[ia * 3 + 2]);
  _vB.set(bp[ib * 3], bp[ib * 3 + 1], bp[ib * 3 + 2]);
  _vC.set(bp[ic * 3], bp[ic * 3 + 1], bp[ic * 3 + 2]);
  _tri.set(_vA, _vB, _vC);
  _tri.getBarycoord(res.point, _bary);

  _nA.set(bn[ia * 3], bn[ia * 3 + 1], bn[ia * 3 + 2]);
  _nB.set(bn[ib * 3], bn[ib * 3 + 1], bn[ib * 3 + 2]);
  _nC.set(bn[ic * 3], bn[ic * 3 + 1], bn[ic * 3 + 2]);
  _hitN
    .set(0, 0, 0)
    .addScaledVector(_nA, clamp(_bary.x, 0, 1))
    .addScaledVector(_nB, clamp(_bary.y, 0, 1))
    .addScaledVector(_nC, clamp(_bary.z, 0, 1));
  if (_hitN.lengthSq() < 1e-6) _tri.getNormal(_hitN);
  else _hitN.normalize();

  const dx = pos[idx3] - res.point.x;
  const dy = pos[idx3 + 1] - res.point.y;
  const dz = pos[idx3 + 2] - res.point.z;
  const signedDist = dx * _hitN.x + dy * _hitN.y + dz * _hitN.z;

  if (signedDist < minClearance) {
    const push = minClearance - signedDist;
    pos[idx3] += _hitN.x * push;
    pos[idx3 + 1] += _hitN.y * push;
    pos[idx3 + 2] += _hitN.z * push;
  }
}

// ---------------------------------------------------------------------------
// V2 Reconstruction: IDW Morph Transfer + Shared 71-Bone MB-Lab LBS + MeshBVH Shield!
// ---------------------------------------------------------------------------

interface ReconstructedMesh {
  positions: Float32Array;
  outwardNormals: Float32Array;
  swayWeight: Float32Array;
  strains: Float32Array;
}

function reconstructCC0PositionsV2(
  asset: CC0AssetMesh,
  gender: Gender,
  body: RealisticBody,
  opts?: {
    garment?: GarmentMeasurements;
    bodyBustCm?: number;
    bodyWaistCm?: number;
    bodyHipCm?: number;
    bodyThighCm?: number;
    bodyShoulderCm?: number;
    isCompanion?: boolean;
  }
): ReconstructedMesh {
  const b = asset.bindings[gender] ?? asset.bindings.female ?? asset.bindings.male!;
  const nv = asset.numVerts;
  const lm = body.landmarks;
  const sc = body.skinningContext;
  const basePos = sc.baseRestPositions;
  const prePose = sc.prePosePositions;
  const sFlat = sc.boneSkinMats;

  const outPos = new Float32Array(nv * 3);
  const outNorm = new Float32Array(nv * 3);
  const swayWeight = new Float32Array(nv);
  const strains = new Float32Array(nv);

  const g = opts?.garment;
  const bustEaseCm = g && opts?.bodyBustCm ? g.chest - opts.bodyBustCm : 12;
  const waistEaseCm = g && opts?.bodyWaistCm ? g.waist - opts.bodyWaistCm : 18;
  const hipEaseCm = g && opts?.bodyHipCm ? g.hip - opts.bodyHipCm : 10;
  const thighEaseCm = g && opts?.bodyThighCm ? g.thigh - opts.bodyThighCm : 8;
  const shEaseCm = g && opts?.bodyShoulderCm ? g.shoulderWidth - opts.bodyShoulderCm : 3;

  const baseLenCm =
    asset.kind === 'tshirt'
      ? gender === 'female' ? 62 : 69
      : asset.kind === 'sweatshirt'
        ? gender === 'female' ? 65 : 71
        : asset.kind === 'dress'
          ? 100
          : asset.kind === 'jeans'
            ? gender === 'female' ? 99 : 104
            : 65;

  const lenDeltaM = g && !opts?.isCompanion ? clamp((g.length - baseLenCm) / 100, -0.08, 0.14) : 0;
  const baseSleeveCm = asset.kind === 'tshirt' ? 21 : 58;
  const sleeveDeltaM =
    g && !opts?.isCompanion && (asset.kind === 'tshirt' || asset.kind === 'sweatshirt')
      ? clamp((g.sleeveLength - baseSleeveCm) / 100, -0.04, 0.08)
      : 0;

  const bustStrain = easeToStrain(bustEaseCm, 6, 16);
  const waistStrain = easeToStrain(waistEaseCm, 8, 22);
  const hipStrain = easeToStrain(hipEaseCm, 4, 14);
  const shStrain = easeToStrain(shEaseCm, 1, 7);
  const thighStrain = easeToStrain(thighEaseCm, 5, 14);

  // Pre-sample upper-back Z profile on live posed body for long hair anti-clipping guarantee
  const backTorsoSamples: { y: number; backZ: number }[] = [];
  if (asset.kind === 'hair') {
    for (let i = 0; i <= 10; i++) {
      const y = lerp(lm.yWaist, lm.yNeckBase, i / 10);
      const sl = body.sampleTorsoSlice(y);
      backTorsoSamples.push({ y, backZ: sl.centerZ - sl.backDepth });
    }
  }
  const getBackSkinZ = (y: number): number => {
    if (backTorsoSamples.length === 0) return -0.10;
    const y0 = backTorsoSamples[0].y;
    const y1 = backTorsoSamples[backTorsoSamples.length - 1].y;
    const t = clamp((y - y0) / (y1 - y0 || 1e-6), 0, 1) * (backTorsoSamples.length - 1);
    const i0 = Math.floor(t);
    const i1 = Math.min(backTorsoSamples.length - 1, i0 + 1);
    return lerp(backTorsoSamples[i0].backZ, backTorsoSamples[i1].backZ, t - i0);
  };

  // Pre-pose arm axis directions for clean sleeve-length adjustment
  const lArmDir = new THREE.Vector3(
    lm.leftArm.elbow.x - lm.leftArm.shoulder.x,
    lm.leftArm.elbow.y - lm.leftArm.shoulder.y,
    lm.leftArm.elbow.z - lm.leftArm.shoulder.z
  ).normalize();
  const rArmDir = new THREE.Vector3(
    lm.rightArm.elbow.x - lm.rightArm.shoulder.x,
    lm.rightArm.elbow.y - lm.rightArm.shoulder.y,
    lm.rightArm.elbow.z - lm.rightArm.shoulder.z
  ).normalize();

  for (let i = 0; i < nv; i++) {
    const i3 = i * 3;
    const i4 = i * 4;

    // 1. Start from smooth rest-fitted CC0 vertex position & outward normal
    let x = b.restPos[i3];
    let y = b.restPos[i3 + 1];
    let z = b.restPos[i3 + 2];
    const rnx = b.restNorm[i3];
    const rny = b.restNorm[i3 + 1];
    const rnz = b.restNorm[i3 + 2];

    // 2. Apply pure IDW body-morph translation delta (prePose - baseRest) -> ZERO tangent-frame twisting!
    let dmx = 0, dmy = 0, dmz = 0;
    for (let k = 0; k < 4; k++) {
      const mw = b.morphWeights[i4 + k];
      if (mw <= 0) continue;
      const mv3 = b.morphVerts[i4 + k] * 3;
      dmx += mw * (prePose[mv3] - basePos[mv3]);
      dmy += mw * (prePose[mv3 + 1] - basePos[mv3 + 1]);
      dmz += mw * (prePose[mv3 + 2] - basePos[mv3 + 2]);
    }
    x += dmx;
    y += dmy;
    z += dmz;

    // 3. Apply parametric garment size ease & length (strictly outward >= 0 -> ZERO clipping!)
    const normY = b.meta[i4];
    const armFrac = b.meta[i4 + 1];
    const sideSign = b.meta[i4 + 2];
    const zone = b.meta[i4 + 3];

    let easeN = 0;
    let dropY = 0;
    let armShift = 0;

    if (asset.kind === 'tshirt' || asset.kind === 'sweatshirt') {
      const lowerWeight = smoothstep(0.68, 0.0, normY);
      const bustAdd = clamp((bustEaseCm - 8) * 0.0014, 0, 0.028);
      const waistAdd = clamp((waistEaseCm - 12) * 0.0012, 0, 0.030);
      if (zone > 0.5) {
        const cuffAdd = g ? clamp((g.cuff - 32) * 0.0008, 0, 0.015) : 0;
        easeN = cuffAdd * smoothstep(0.15, 0.9, armFrac) + bustAdd * 0.3;
        armShift = sleeveDeltaM * smoothstep(0.18, 0.95, armFrac);
        swayWeight[i] = smoothstep(0.50, 1.0, armFrac) * 0.35;
        strains[i] = shStrain;
      } else {
        easeN = lerp(bustAdd * 0.72, Math.max(bustAdd, waistAdd), lowerWeight);
        dropY = -lenDeltaM * smoothstep(0.55, 0.0, normY);
        swayWeight[i] = smoothstep(0.42, 0.0, normY) * 0.75;
        strains[i] = normY > 0.72 ? shStrain : normY > 0.38 ? bustStrain : waistStrain;
      }
    } else if (asset.kind === 'jeans') {
      const legLow = smoothstep(0.75, 0.0, normY);
      if (!opts?.isCompanion) {
        const hipAdd = clamp((hipEaseCm - 6) * 0.0012, 0, 0.022);
        const thighAdd = clamp((thighEaseCm - 6) * 0.0014, 0, 0.026);
        const hemAdd = g ? clamp((g.hemWidth - 38) * 0.0013, 0, 0.030) : 0;
        easeN = lerp(hipAdd, lerp(thighAdd, hemAdd, smoothstep(0.48, 0.0, normY)), legLow);
        dropY = -lenDeltaM * smoothstep(0.52, 0.0, normY);
        swayWeight[i] = smoothstep(0.30, 0.0, normY) * 0.45;
      }
      strains[i] = normY > 0.78 ? waistStrain : normY > 0.56 ? hipStrain : thighStrain;
    } else if (asset.kind === 'dress') {
      const isSkirt = zone > 1.5;
      const bustAdd = clamp((bustEaseCm - 5) * 0.0012, 0, 0.020);
      const flareAdd = g ? clamp((g.hemWidth - 140) * 0.0007, 0, 0.032) : 0;
      easeN = isSkirt ? flareAdd * smoothstep(0.58, 0.0, normY) : bustAdd;
      dropY = -lenDeltaM * smoothstep(0.50, 0.0, normY);
      swayWeight[i] = isSkirt ? smoothstep(0.55, 0.0, normY) * 1.1 : 0;
      strains[i] = normY > 0.72 ? bustStrain : normY > 0.54 ? waistStrain : hipStrain;
    }

    x += rnx * easeN;
    y += rny * easeN + dropY;
    z += rnz * easeN;

    // 4. Apply EXACT SAME 71-Bone MB-Lab Blender LBS Armature Skinning as the Human Body!
    // Three.js (x, y, z) -> Blender (bx = x, by = -z, bz = y)
    const bx = x;
    const by = -z;
    const bz = y;
    let ox = 0, oy = 0, oz = 0;
    for (let k = 0; k < 4; k++) {
      const sw = b.skinWeights[i4 + k];
      if (sw <= 0) continue;
      const m = b.skinIndices[i4 + k] * 16;
      ox += sw * (sFlat[m] * bx + sFlat[m + 4] * by + sFlat[m + 8] * bz + sFlat[m + 12]);
      oy += sw * (sFlat[m + 1] * bx + sFlat[m + 5] * by + sFlat[m + 9] * bz + sFlat[m + 13]);
      oz += sw * (sFlat[m + 2] * bx + sFlat[m + 6] * by + sFlat[m + 10] * bz + sFlat[m + 14]);
    }
    // Blender (ox, oy, oz) -> Three.js Y-up (ox, oz, -oy) + exact floor-grounding transform!
    let px = ox;
    let py = (oz - sc.postPoseMinY) * sc.postPoseHScale;
    let pz = -oy;

    if (armShift !== 0) {
      const dir = sideSign >= 0 ? lArmDir : rArmDir;
      px += dir.x * armShift;
      py += dir.y * armShift;
      pz += dir.z * armShift;
    }

    // Hair & footwear floor/back guards
    if (asset.kind === 'hair') {
      if (py < lm.yNeckBase + 0.02 && pz < 0.0) {
        const backSkinZ = getBackSkinZ(py);
        const safeBackZ = backSkinZ - 0.038;
        if (pz > safeBackZ) pz = safeBackZ;
      }
    } else if (asset.kind === 'shoes') {
      if (py < 0.001) py = 0.001;
    } else if (asset.kind === 'jeans') {
      if (py < 0.020) py = 0.020;
    }

    outPos[i3] = px;
    outPos[i3 + 1] = py;
    outPos[i3 + 2] = pz;
    outNorm[i3] = rnx;
    outNorm[i3 + 1] = rny;
    outNorm[i3 + 2] = rnz;
  }

  // 5. FINAL HARD ANTI-CLIPPING SHIELD via three-mesh-bvh against the LIVE POSED MB-Lab Skin!
  // Includes scalp shield for hair (ZERO bald skull!), toe/heel shield for sneakers, and crotch/ankle shield for jeans!
  const bvhData = getBodyBVH(body);
  for (let i = 0; i < nv; i++) {
    const i3 = i * 3;
    const px = outPos[i3];
    const py = outPos[i3 + 1];
    if (asset.kind === 'hair') {
      if (py >= lm.yNeckBase + 0.035) {
        pushOutsideSkinBVH(bvhData, outPos, i3, 0.0065, 0.045);
      }
      continue;
    }
    let clr = 0.010;
    if (asset.kind === 'shoes') {
      clr = 0.0085;
    } else if (asset.kind === 'jeans') {
      const crotchExtra = Math.abs(px) < 0.065 && Math.abs(py - lm.yCrotch) < 0.08 ? 0.0045 : 0;
      const ankleExtra = py < lm.yAnkle + 0.14 ? 0.004 : 0;
      clr = (opts?.isCompanion ? 0.0095 : 0.0105) + crotchExtra + ankleExtra;
    } else if (asset.kind === 'tshirt' || asset.kind === 'sweatshirt') {
      // Strictly outside Layer-1 companion jeans over waist/hips -> 20.5mm!
      const overJeans = smoothstep(lm.yWaist + 0.07, lm.yWaist - 0.05, py);
      clr = 0.011 + overJeans * 0.010;
    } else if (asset.kind === 'dress') {
      clr = py >= lm.yWaist ? 0.0125 : 0.0165;
    }
    pushOutsideSkinBVH(bvhData, outPos, i3, clr, 0.07);
    if (asset.kind === 'shoes' && outPos[i3 + 1] < 0.001) outPos[i3 + 1] = 0.001;
  }

  // 6. Runtime Woven-Cotton Front Bust-to-Hem Drape Bridge on T-Shirts & Sweatshirts!
  // Keeps cleavage smoothly bridged & front torso hanging straight across ALL custom bust sizes!
  if (asset.kind === 'tshirt' || asset.kind === 'sweatshirt') {
    const bustSlice = body.sampleTorsoSlice(lm.yBust);
    const bustZPeak = bustSlice.centerZ + bustSlice.frontDepth + 0.015;
    const torsoZMid = bustSlice.centerZ;
    for (let i = 0; i < nv; i++) {
      const i3 = i * 3;
      const px = outPos[i3];
      const py = outPos[i3 + 1];
      const pz = outPos[i3 + 2];
      if (
        b.meta[i * 4 + 3] < 0.5 &&
        pz > torsoZMid + 0.015 &&
        Math.abs(px) < 0.165 &&
        py < lm.yBust + 0.04 &&
        py > lm.yCrotch - 0.08
      ) {
        const lat = Math.pow(Math.cos(clamp(Math.abs(px) / 0.175, 0, 1) * Math.PI * 0.5), 0.68);
        const below = clamp((lm.yBust - py) / 0.34, 0, 1);
        const targetZ = torsoZMid + (bustZPeak - torsoZMid) * lat - below * 0.008;
        if (pz < targetZ) outPos[i3 + 2] = targetZ;
      }
    }
  }

  return { positions: outPos, outwardNormals: outNorm, swayWeight, strains };
}

// ---------------------------------------------------------------------------
// Public Builders: Real CC0 3D Hair, Sneakers, and Full-Outfit Try-On!
// ---------------------------------------------------------------------------

export function buildCC0HairGeometry(
  pack: CC0AssetPack,
  body: RealisticBody,
  gender: Gender,
  hairStyle: HairStyle
): { geometry: THREE.BufferGeometry; map: THREE.Texture } | null {
  if (hairStyle === 'none') return null;
  const assetId = hairStyle === 'long' ? 'hair_long' : hairStyle === 'bob' ? 'hair_bob' : 'hair_short';
  const asset = pack.assets[assetId];
  if (!asset) return null;

  const rec = reconstructCC0PositionsV2(asset, gender, body);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(rec.positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(asset.uv), 2));
  geo.setIndex(new THREE.BufferAttribute(new Uint16Array(asset.indices), 1));
  geo.computeVertexNormals();
  const map = pack.getTexture(asset.textures.map ?? 'hair_long.png', true);
  return { geometry: geo, map };
}

export function buildCC0Footwear(
  pack: CC0AssetPack,
  body: RealisticBody,
  gender: Gender,
  footwearId: string
): { geometry: THREE.BufferGeometry; map: THREE.Texture } {
  const asset = pack.assets[footwearId];
  if (!asset || asset.kind !== 'shoes') {
    throw new Error(`CC0 footwear asset not found: ${footwearId}`);
  }
  const rec = reconstructCC0PositionsV2(asset, gender, body);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(rec.positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(asset.uv), 2));
  geo.setIndex(new THREE.BufferAttribute(new Uint16Array(asset.indices), 1));
  geo.computeVertexNormals();
  const map = pack.getTexture(asset.textures.map!, true);
  return { geometry: geo, map };
}

function createCC0ClothPiece(
  pack: CC0AssetPack,
  assetId: string,
  role: 'primary' | 'companion',
  colorHex: string,
  body: RealisticBody,
  gender: Gender,
  garment: GarmentMeasurements,
  drapeFactor: number,
  bodyBustCm: number,
  bodyWaistCm: number,
  bodyHipCm: number,
  bodyThighCm: number,
  bodyShoulderCm: number
): LiveClothPiece {
  const asset = pack.assets[assetId];
  if (!asset) throw new Error(`CC0 garment asset not found: ${assetId}`);
  const b = asset.bindings[gender] ?? asset.bindings.female ?? asset.bindings.male!;
  const rec = reconstructCC0PositionsV2(asset, gender, body, {
    garment,
    bodyBustCm,
    bodyWaistCm,
    bodyHipCm,
    bodyThighCm,
    bodyShoulderCm,
    isCompanion: role === 'companion',
  });

  const nv = asset.numVerts;
  const restPos = new Float32Array(rec.positions);
  const livePos = new Float32Array(rec.positions);
  const colors = new Float32Array(nv * 3);
  colors.fill(1.0);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(livePos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(asset.uv), 2));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setIndex(new THREE.BufferAttribute(new Uint16Array(asset.indices), 1));
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  const photoWidth = Math.max(geo.boundingBox!.max.x - geo.boundingBox!.min.x, 1e-5);
  const photoHeight = Math.max(geo.boundingBox!.max.y - geo.boundingBox!.min.y, 1e-5);
  const photoUv = new Float32Array(nv * 2);
  const photoMask = new Float32Array(nv);
  const normals = geo.attributes.normal.array as Float32Array;
  for (let i = 0; i < nv; i++) {
    const i3 = i * 3;
    const i2 = i * 2;
    photoUv[i2] = (livePos[i3] - geo.boundingBox!.min.x) / photoWidth;
    photoUv[i2 + 1] = (livePos[i3 + 1] - geo.boundingBox!.min.y) / photoHeight;
    const front = Math.max(0, Math.min(1, (normals[i3 + 2] - 0.08) / 0.38));
    photoMask[i] = front * front * (3 - 2 * front);
  }
  geo.setAttribute('photoUv', new THREE.BufferAttribute(photoUv, 2));
  geo.setAttribute('photoMask', new THREE.BufferAttribute(photoMask, 1));

  // Read live computed smooth normals for outward-only breeze sway!
  const swayNorms = new Float32Array((geo.attributes.normal as THREE.BufferAttribute).array);
  let dropPulse = 0.0;

  const setHeatmapEnabled = (enabled: boolean) => {
    if (enabled) {
      for (let i = 0; i < nv; i++) {
        const [r, g, bl] = strainToRGB(rec.strains[i]);
        colors[i * 3] = r;
        colors[i * 3 + 1] = g;
        colors[i * 3 + 2] = bl;
      }
    } else {
      colors.fill(1.0);
    }
    (geo.attributes.color as THREE.BufferAttribute).needsUpdate = true;
  };

  const stepPhysics = (dt: number, timeSec: number, breezeEnabled: boolean) => {
    if (dropPulse > 0.001) dropPulse = Math.max(0, dropPulse - dt * 2.2);
    if (!breezeEnabled && dropPulse <= 0.001) return;

    const amp = (breezeEnabled ? lerp(0.0018, 0.0048, drapeFactor) : 0) + dropPulse * 0.012;
    for (let i = 0; i < nv; i++) {
      const sw = rec.swayWeight[i];
      if (sw <= 0.001) continue;
      const i3 = i * 3;
      const rx = restPos[i3], ry = restPos[i3 + 1], rz = restPos[i3 + 2];
      // Strictly non-negative outward push -> secondary breeze NEVER clips inward into skin!
      const wave = 0.5 + 0.5 * Math.sin(timeSec * 2.4 + rx * 9.0 + ry * 4.0 + rz * 7.0);
      const lift = dropPulse * 0.010 * sw;
      const push = wave * amp * sw;
      livePos[i3] = rx + swayNorms[i3] * push;
      livePos[i3 + 1] = ry + lift - wave * amp * 0.12 * sw;
      livePos[i3 + 2] = rz + swayNorms[i3 + 2] * push;
    }
    (geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    geo.computeVertexNormals();
  };

  const map = asset.textures.map ? pack.getTexture(asset.textures.map, true) : null;
  const normalMap = asset.textures.normalMap ? pack.getTexture(asset.textures.normalMap, false) : null;
  const aoMap = asset.textures.aoMap ? pack.getTexture(asset.textures.aoMap, false) : null;

  return {
    id: assetId,
    role,
    geometry: geo,
    trimGeometry: null,
    colorHex,
    map,
    normalMap,
    aoMap,
    stepPhysics,
    triggerDrop: () => {
      dropPulse = 1.0;
    },
    setHeatmapEnabled,
    dispose: () => {
      geo.dispose();
    },
  };
}

export function buildCC0LiveOutfit(
  cc0Pack: CC0AssetPack,
  body: RealisticBody,
  gender: Gender,
  primaryGarment: GarmentMeasurements,
  primaryColorHex: string,
  drapeFactor: number,
  bodyHeightCm: number,
  bodyWaistCm: number,
  bodyHipCm: number,
  bodyBustCm: number,
  bodyThighCm: number,
  bodyShoulderCm: number,
  preset: CC0GarmentPreset,
  footwearId: string
): LiveOutfitSimulation {
  const topIsPrimary = primaryGarment.category === preset.topCategory;
  const bottomIsPrimary = primaryGarment.category === preset.bottomCategory;
  const topGarment: GarmentMeasurements = topIsPrimary
    ? primaryGarment
    : {
        ...primaryGarment,
        category: preset.topCategory,
        length: preset.topCategory === 'tshirt' ? (gender === 'female' ? 62 : 69) : 68,
        chest: Math.round(bodyBustCm + 12),
        waist: Math.round(bodyWaistCm + 14),
        hip: Math.round(bodyHipCm + 10),
        shoulderWidth: Math.round(bodyShoulderCm + 4),
        sleeveLength: preset.topCategory === 'tshirt' ? 21 : 58,
        cuff: preset.topCategory === 'tshirt' ? 34 : 24,
      };
  const bottomGarment: GarmentMeasurements = bottomIsPrimary
    ? primaryGarment
    : {
        ...primaryGarment,
        category: preset.bottomCategory,
        length:
          preset.bottomCategory === 'dress'
            ? 100
            : Math.round(bodyHeightCm * 0.6),
        chest: Math.round(bodyBustCm + 12),
        waist: Math.round(bodyWaistCm + 8),
        hip: Math.round(bodyHipCm + 10),
        thigh: Math.round(bodyThighCm + 8),
        hemWidth: preset.bottomCategory === 'dress' ? 150 : 42,
      };
  const topRole = topIsPrimary ? 'primary' : 'companion';
  const bottomRole = bottomIsPrimary ? 'primary' : 'companion';
  const pieces: LiveClothPiece[] = [
    createCC0ClothPiece(
      cc0Pack,
      preset.topAssetId,
      topRole,
      topIsPrimary ? primaryColorHex : '#ffffff',
      body,
      gender,
      topGarment,
      drapeFactor,
      bodyBustCm,
      bodyWaistCm,
      bodyHipCm,
      bodyThighCm,
      bodyShoulderCm
    ),
    createCC0ClothPiece(
      cc0Pack,
      preset.bottomAssetId,
      bottomRole,
      bottomIsPrimary ? primaryColorHex : '#ffffff',
      body,
      gender,
      bottomGarment,
      drapeFactor,
      bodyBustCm,
      bodyWaistCm,
      bodyHipCm,
      bodyThighCm,
      bodyShoulderCm
    ),
  ];

  const footwear = buildCC0Footwear(cc0Pack, body, gender, footwearId);

  return {
    pieces,
    footwearGeometry: footwear.geometry,
    footwearMap: footwear.map,
    stepAll: (dt, timeSec, breezeEnabled) => {
      for (const p of pieces) p.stepPhysics(dt, timeSec, breezeEnabled);
    },
    triggerDrop: () => {
      for (const p of pieces) p.triggerDrop();
    },
    setHeatmapEnabled: (enabled) => {
      for (const p of pieces) p.setHeatmapEnabled(enabled);
    },
    dispose: () => {
      for (const p of pieces) p.dispose();
      footwear.geometry.dispose();
    },
  };
}
