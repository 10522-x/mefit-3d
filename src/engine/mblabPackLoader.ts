export interface BufferSliceInfo {
  offset: number;
  length: number;
  bytes: number;
}

export interface SubmeshPack {
  renderToSource: Uint16Array;
  uvs: Float32Array;
  indices: Uint16Array;
}

export interface MorphTargetData {
  indices: Uint16Array;
  deltas: Float32Array;
}

export interface MBLabBone {
  name: string;
  parent: number;
  /** Column-major 4x4 Blender rest matrix (matches THREE.Matrix4.fromArray) */
  restMat: number[];
  head: [number, number, number];
  tail: [number, number, number];
}

export interface MBLabGenderPack {
  numVerts: number;
  /** Native Blender Z-up, facing -Y coordinates */
  basePositions: Float32Array;
  /** Top-4 bone indices per vertex (length = numVerts * 4) */
  skinIndices: Uint8Array;
  /** Top-4 normalized LBS weights per vertex (length = numVerts * 4) */
  skinWeights: Float32Array;
  /** 0=torso/head, 1=L_arm, 2=R_arm, 3=L_leg, 4=R_leg, 5=feet, 6=hands */
  partMask: Uint8Array;
  submeshes: {
    skin: SubmeshPack;
    eyelash: SubmeshPack;
    sclera: SubmeshPack;
    iris: SubmeshPack;
    pupil: SubmeshPack;
    cornea: SubmeshPack;
    mouth: SubmeshPack;
  };
  targets: Record<string, MorphTargetData>;
  boneJointVerts: Record<string, { head: number[]; tail: number[] }>;
}

export type MBLabPoseName = 'apose' | 'natural' | 'standing' | 'editorial';

export interface MBLabPack {
  bones: MBLabBone[];
  /** Bone-local quaternions [w, x, y, z] in Blender rest-bone space */
  poses: Record<MBLabPoseName, Record<string, [number, number, number, number]>>;
  female: MBLabGenderPack;
  male: MBLabGenderPack;
}

interface RawSubmesh {
  renderToSource: BufferSliceInfo;
  uvs: BufferSliceInfo;
  indices: BufferSliceInfo;
}

interface RawGenderManifest {
  numVerts: number;
  basePositions: BufferSliceInfo;
  skinIndices: BufferSliceInfo;
  skinWeights: BufferSliceInfo;
  partMask: BufferSliceInfo;
  submeshes: Record<string, RawSubmesh>;
  targets: Record<string, { indices: BufferSliceInfo; deltas: BufferSliceInfo }>;
  boneJointVerts: Record<string, { head: number[]; tail: number[] }>;
}

interface RawMBLabManifest {
  version: number;
  source: string;
  bones: MBLabBone[];
  poses: Record<MBLabPoseName, Record<string, [number, number, number, number]>>;
  female: RawGenderManifest;
  male: RawGenderManifest;
}

let cachedMBLabPromise: Promise<MBLabPack> | null = null;

function decodeGenderPack(raw: RawGenderManifest, ab: ArrayBuffer): MBLabGenderPack {
  const f32 = (s: BufferSliceInfo) => new Float32Array(ab, s.offset, s.length);
  const u16 = (s: BufferSliceInfo) => new Uint16Array(ab, s.offset, s.length);
  const u8 = (s: BufferSliceInfo) => new Uint8Array(ab, s.offset, s.length);

  const buildSub = (k: string): SubmeshPack => {
    const sm = raw.submeshes[k];
    return {
      renderToSource: u16(sm.renderToSource),
      uvs: f32(sm.uvs),
      indices: u16(sm.indices),
    };
  };

  const targets: Record<string, MorphTargetData> = {};
  for (const [k, t] of Object.entries(raw.targets)) {
    targets[k] = {
      indices: u16(t.indices),
      deltas: f32(t.deltas),
    };
  }

  return {
    numVerts: raw.numVerts,
    basePositions: f32(raw.basePositions),
    skinIndices: u8(raw.skinIndices),
    skinWeights: f32(raw.skinWeights),
    partMask: u8(raw.partMask),
    submeshes: {
      skin: buildSub('skin'),
      eyelash: buildSub('eyelash'),
      sclera: buildSub('sclera'),
      iris: buildSub('iris'),
      pupil: buildSub('pupil'),
      cornea: buildSub('cornea'),
      mouth: buildSub('mouth'),
    },
    targets,
    boneJointVerts: raw.boneJointVerts,
  };
}

export function loadMBLabPack(): Promise<MBLabPack> {
  if (cachedMBLabPromise) return cachedMBLabPromise;

  cachedMBLabPromise = (async () => {
    const [metaRes, femRes, maleRes] = await Promise.all([
      fetch('/assets/mblab/mblab-pack.json'),
      fetch('/assets/mblab/mblab-female.bin'),
      fetch('/assets/mblab/mblab-male.bin'),
    ]);

    if (!metaRes.ok || !femRes.ok || !maleRes.ok) {
      throw new Error('无法加载本地 MB-Lab 高精度真人网格资产 (public/assets/mblab/)');
    }

    const [manifest, femBuf, maleBuf] = await Promise.all([
      metaRes.json() as Promise<RawMBLabManifest>,
      femRes.arrayBuffer(),
      maleRes.arrayBuffer(),
    ]);

    return {
      bones: manifest.bones,
      poses: manifest.poses,
      female: decodeGenderPack(manifest.female, femBuf),
      male: decodeGenderPack(manifest.male, maleBuf),
    };
  })();

  return cachedMBLabPromise;
}
