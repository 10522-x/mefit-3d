/**
 * Offline Asset Packer: Downloads official CC0 Public Domain MakeHuman (hm08)
 * real human base mesh, helper garment/hair/eye cages, joint cubes, and 49
 * official anthropometric morph targets, then compiles them into a single
 * blazing-fast local binary pack under public/assets/ for 100% offline 60fps runtime.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const RAW_MPFB = 'https://raw.githubusercontent.com/makehumancommunity/mpfb2/master/src/mpfb/data';
const RAW_MH = 'https://raw.githubusercontent.com/makehumancommunity/makehuman/master/makehuman/data';

const OUT_DIR = path.resolve(process.cwd(), 'public', 'assets');
fs.mkdirSync(OUT_DIR, { recursive: true });

const TARGET_MANIFEST = {
  asian_f: 'targets/macrodetails/asian-female-young.target.gz',
  asian_m: 'targets/macrodetails/asian-male-young.target.gz',
  u_f_avg: 'targets/macrodetails/universal-female-young-averagemuscle-averageweight.target.gz',
  u_f_maxw: 'targets/macrodetails/universal-female-young-averagemuscle-maxweight.target.gz',
  u_f_minw: 'targets/macrodetails/universal-female-young-averagemuscle-minweight.target.gz',
  u_f_maxm: 'targets/macrodetails/universal-female-young-maxmuscle-averageweight.target.gz',
  u_m_avg: 'targets/macrodetails/universal-male-young-averagemuscle-averageweight.target.gz',
  u_m_maxw: 'targets/macrodetails/universal-male-young-averagemuscle-maxweight.target.gz',
  u_m_minw: 'targets/macrodetails/universal-male-young-averagemuscle-minweight.target.gz',
  u_m_maxm: 'targets/macrodetails/universal-male-young-maxmuscle-averageweight.target.gz',
  cup_max: 'targets/breast/female-young-averagemuscle-averageweight-maxcup-averagefirmness.target.gz',
  cup_min: 'targets/breast/female-young-averagemuscle-averageweight-mincup-averagefirmness.target.gz',
  bust_inc: 'targets/torso/measure-bust-circ-incr.target.gz',
  bust_dec: 'targets/torso/measure-bust-circ-decr.target.gz',
  underbust_inc: 'targets/torso/measure-underbust-circ-incr.target.gz',
  underbust_dec: 'targets/torso/measure-underbust-circ-decr.target.gz',
  pec_inc: 'targets/torso/torso-muscle-pectoral-incr.target.gz',
  vshape_inc: 'targets/torso/torso-vshape-incr.target.gz',
  waist_inc: 'targets/torso/measure-waist-circ-incr.target.gz',
  waist_dec: 'targets/torso/measure-waist-circ-decr.target.gz',
  hip_inc: 'targets/torso/measure-hips-circ-incr.target.gz',
  hip_dec: 'targets/torso/measure-hips-circ-decr.target.gz',
  glute_inc: 'targets/buttocks/buttocks-volume-incr.target.gz',
  glute_dec: 'targets/buttocks/buttocks-volume-decr.target.gz',
  belly_inc: 'targets/stomach/stomach-tone-decr.target.gz',
  shoulder_inc: 'targets/torso/measure-shoulder-dist-incr.target.gz',
  shoulder_dec: 'targets/torso/measure-shoulder-dist-decr.target.gz',
  neck_inc: 'targets/neck/measure-neck-circ-incr.target.gz',
  neck_dec: 'targets/neck/measure-neck-circ-decr.target.gz',
  thigh_inc: 'targets/legs/measure-thigh-circ-incr.target.gz',
  thigh_dec: 'targets/legs/measure-thigh-circ-decr.target.gz',
  calf_inc: 'targets/legs/measure-calf-circ-incr.target.gz',
  calf_dec: 'targets/legs/measure-calf-circ-decr.target.gz',
  leg_up_inc: 'targets/legs/measure-upperleg-height-incr.target.gz',
  leg_up_dec: 'targets/legs/measure-upperleg-height-decr.target.gz',
  leg_lo_inc: 'targets/legs/measure-lowerleg-height-incr.target.gz',
  leg_lo_dec: 'targets/legs/measure-lowerleg-height-decr.target.gz',
  arm_circ_inc: 'targets/arms/measure-upperarm-circ-incr.target.gz',
  arm_circ_dec: 'targets/arms/measure-upperarm-circ-decr.target.gz',
  arm_up_inc: 'targets/arms/measure-upperarm-length-incr.target.gz',
  arm_up_dec: 'targets/arms/measure-upperarm-length-decr.target.gz',
  arm_lo_inc: 'targets/arms/measure-lowerarm-length-incr.target.gz',
  arm_lo_dec: 'targets/arms/measure-lowerarm-length-decr.target.gz',
  head_h_inc: 'targets/head/head-scale-horiz-incr.target.gz',
  head_v_inc: 'targets/head/head-scale-vert-incr.target.gz',
  head_d_inc: 'targets/head/head-scale-depth-incr.target.gz',
  head_h_dec: 'targets/head/head-scale-horiz-decr.target.gz',
  head_v_dec: 'targets/head/head-scale-vert-decr.target.gz',
  head_d_dec: 'targets/head/head-scale-depth-decr.target.gz',
};

const KEEP_JOINTS = [
  'joint-ground',
  'joint-pelvis',
  'joint-spine-1',
  'joint-spine-2',
  'joint-spine-3',
  'joint-spine-4',
  'joint-neck',
  'joint-head',
  'joint-head-2',
  'joint-jaw',
  'joint-l-eye',
  'joint-r-eye',
  'joint-l-clavicle',
  'joint-r-clavicle',
  'joint-l-shoulder',
  'joint-r-shoulder',
  'joint-l-elbow',
  'joint-r-elbow',
  'joint-l-hand',
  'joint-r-hand',
  'joint-l-upper-leg',
  'joint-r-upper-leg',
  'joint-l-knee',
  'joint-r-knee',
  'joint-l-ankle',
  'joint-r-ankle',
  'joint-l-foot-1',
  'joint-r-foot-1',
  'joint-l-foot-2',
  'joint-r-foot-2',
];

async function fetchBuf(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return Buffer.from(await res.arrayBuffer());
}

function parseOBJ(text) {
  const verts = [];
  const uvs = [];
  const groupFaces = new Map();
  let curGroup = 'default';

  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line || line.startsWith('#')) continue;
    if (line.startsWith('v ')) {
      const p = line.split(/\s+/);
      verts.push(parseFloat(p[1]), parseFloat(p[2]), parseFloat(p[3]));
    } else if (line.startsWith('vt ')) {
      const p = line.split(/\s+/);
      uvs.push(parseFloat(p[1]), parseFloat(p[2]));
    } else if (line.startsWith('g ')) {
      curGroup = line.slice(2).trim();
    } else if (line.startsWith('f ')) {
      const tokens = line.split(/\s+/).slice(1);
      const poly = tokens.map((tok) => {
        const parts = tok.split('/');
        return [parseInt(parts[0], 10) - 1, parts[1] ? parseInt(parts[1], 10) - 1 : -1];
      });
      if (!groupFaces.has(curGroup)) groupFaces.set(curGroup, []);
      groupFaces.get(curGroup).push(poly);
    }
  }
  return { verts, uvs, groupFaces };
}

function buildSubmesh(groupNames, groupFaces, uvs) {
  const pairMap = new Map();
  const renderToSource = [];
  const outUvs = [];
  const indices = [];

  const getVert = (vi, ti) => {
    const key = `${vi}_${ti}`;
    let id = pairMap.get(key);
    if (id === undefined) {
      id = renderToSource.length;
      pairMap.set(key, id);
      renderToSource.push(vi);
      if (ti >= 0 && ti * 2 + 1 < uvs.length) {
        outUvs.push(uvs[ti * 2], uvs[ti * 2 + 1]);
      } else {
        outUvs.push(0, 0);
      }
    }
    return id;
  };

  for (const gName of groupNames) {
    const faces = groupFaces.get(gName) || [];
    for (const poly of faces) {
      if (poly.length < 3) continue;
      const v0 = getVert(poly[0][0], poly[0][1]);
      for (let k = 1; k < poly.length - 1; k++) {
        const v1 = getVert(poly[k][0], poly[k][1]);
        const v2 = getVert(poly[k + 1][0], poly[k + 1][1]);
        indices.push(v0, v1, v2);
      }
    }
  }

  return {
    renderToSource: new Uint16Array(renderToSource),
    uvs: new Float32Array(outUvs),
    indices: new Uint16Array(indices),
  };
}

function computeNearestBodyVerts(sourceVerts, submeshSourceIndices, bodyCount = 13380) {
  // For each unique source vertex in helper mesh, find nearest body skin vertex (for O(N) runtime cloth collision!)
  const n = submeshSourceIndices.length;
  const nearest = new Uint16Array(n);
  const cache = new Map();

  for (let i = 0; i < n; i++) {
    const si = submeshSourceIndices[i];
    if (cache.has(si)) {
      nearest[i] = cache.get(si);
      continue;
    }
    const sx = sourceVerts[si * 3];
    const sy = sourceVerts[si * 3 + 1];
    const sz = sourceVerts[si * 3 + 2];
    let bestIdx = 0;
    let bestD2 = Infinity;
    for (let b = 0; b < bodyCount; b++) {
      const dx = sourceVerts[b * 3] - sx;
      const dy = sourceVerts[b * 3 + 1] - sy;
      const dz = sourceVerts[b * 3 + 2] - sz;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < bestD2) {
        bestD2 = d2;
        bestIdx = b;
      }
    }
    cache.set(si, bestIdx);
    nearest[i] = bestIdx;
  }
  return nearest;
}

function parseTarget(gzBuf) {
  const txt = zlib.gunzipSync(gzBuf).toString('utf8');
  const lines = txt.split(/\r?\n/);
  const indices = [];
  const deltas = [];
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const p = line.split(/\s+/);
    if (p.length < 4) continue;
    const idx = parseInt(p[0], 10);
    const dx = parseFloat(p[1]);
    const dy = parseFloat(p[2]);
    const dz = parseFloat(p[3]);
    if (!Number.isFinite(idx) || (dx === 0 && dy === 0 && dz === 0)) continue;
    indices.push(idx);
    deltas.push(dx, dy, dz);
  }
  return {
    indices: new Uint16Array(indices),
    deltas: new Float32Array(deltas),
  };
}

async function main() {
  console.log('1/4 Downloading MakeHuman CC0 base.obj, vertex groups & face/eye textures...');
  const [objBuf, vgBuf, eyePng, faceMask, lipsMask, eyelidsMask] = await Promise.all([
    fetchBuf(`${RAW_MPFB}/3dobjs/base.obj`),
    fetchBuf(`${RAW_MPFB}/mesh_metadata/basemesh_vertex_groups.json`),
    fetchBuf(`${RAW_MH}/eyes/materials/brown_eye.png`),
    fetchBuf(`${RAW_MPFB}/textures/mpfb_face.jpg`),
    fetchBuf(`${RAW_MPFB}/textures/mpfb_lips.jpg`),
    fetchBuf(`${RAW_MPFB}/textures/mpfb_eyelids.jpg`),
  ]);

  fs.writeFileSync(path.join(OUT_DIR, 'mh-eye.png'), eyePng);
  fs.writeFileSync(path.join(OUT_DIR, 'mh-face-mask.jpg'), faceMask);
  fs.writeFileSync(path.join(OUT_DIR, 'mh-lips-mask.jpg'), lipsMask);
  fs.writeFileSync(path.join(OUT_DIR, 'mh-eyelids-mask.jpg'), eyelidsMask);

  const { verts, uvs, groupFaces } = parseOBJ(objBuf.toString('utf8'));
  const vg = JSON.parse(vgBuf.toString('utf8'));
  const numSourceVerts = verts.length / 3;
  console.log(`   Parsed ${numSourceVerts} source vertices and ${uvs.length / 2} UVs.`);

  // Extract joint cube vertex ranges
  const joints = {};
  for (const jName of KEEP_JOINTS) {
    if (vg[jName] && vg[jName].length > 0) {
      joints[jName] = vg[jName][0]; // [startIdx, endIdx]
    }
  }

  console.log('2/4 Building UV-clean submeshes (body, tights, skirt, hair, eyes, lashes)...');
  const submeshes = {
    body: buildSubmesh(['body'], groupFaces, uvs),
    tights: buildSubmesh(['helper-tights'], groupFaces, uvs),
    skirt: buildSubmesh(['helper-skirt'], groupFaces, uvs),
    hair: buildSubmesh(['helper-hair'], groupFaces, uvs),
    eyeL: buildSubmesh(['helper-l-eye'], groupFaces, uvs),
    eyeR: buildSubmesh(['helper-r-eye'], groupFaces, uvs),
    lashes: buildSubmesh(
      ['helper-l-eyelashes-1', 'helper-l-eyelashes-2', 'helper-r-eyelashes-1', 'helper-r-eyelashes-2'],
      groupFaces,
      uvs
    ),
  };

  console.log('   Precomputing exact nearest-body skin indices for O(N) 60fps cloth collision...');
  const tightsNearest = computeNearestBodyVerts(verts, submeshes.tights.renderToSource);
  const skirtNearest = computeNearestBodyVerts(verts, submeshes.skirt.renderToSource);

  console.log(`3/4 Downloading ${Object.keys(TARGET_MANIFEST).length} official CC0 MakeHuman morph targets...`);
  const entries = Object.entries(TARGET_MANIFEST);
  const targets = {};
  // Download in batches of 10
  for (let i = 0; i < entries.length; i += 10) {
    const batch = entries.slice(i, i + 10);
    const results = await Promise.all(
      batch.map(async ([key, relPath]) => {
        const gz = await fetchBuf(`${RAW_MPFB}/${relPath}`);
        return [key, parseTarget(gz)];
      })
    );
    for (const [k, parsed] of results) {
      targets[k] = parsed;
    }
  }

  console.log('4/4 Packing binary bundle public/assets/human-pack.bin + human-pack.json...');
  const chunks = [];
  let byteOffset = 0;
  const appendTyped = (typedArr) => {
    // 4-byte align
    const pad = (4 - (byteOffset % 4)) % 4;
    if (pad > 0) {
      chunks.push(Buffer.alloc(pad));
      byteOffset += pad;
    }
    const buf = Buffer.from(typedArr.buffer, typedArr.byteOffset, typedArr.byteLength);
    const info = { offset: byteOffset, length: typedArr.length, bytes: buf.byteLength };
    chunks.push(buf);
    byteOffset += buf.byteLength;
    return info;
  };

  const manifest = {
    version: 1,
    numSourceVerts,
    joints,
    basePositions: appendTyped(new Float32Array(verts)),
    submeshes: {},
    clothCollision: {
      tightsNearest: appendTyped(tightsNearest),
      skirtNearest: appendTyped(skirtNearest),
    },
    targets: {},
  };

  for (const [name, sm] of Object.entries(submeshes)) {
    manifest.submeshes[name] = {
      renderToSource: appendTyped(sm.renderToSource),
      uvs: appendTyped(sm.uvs),
      indices: appendTyped(sm.indices),
    };
  }

  for (const [key, t] of Object.entries(targets)) {
    manifest.targets[key] = {
      indices: appendTyped(t.indices),
      deltas: appendTyped(t.deltas),
    };
  }

  const binBuf = Buffer.concat(chunks);
  fs.writeFileSync(path.join(OUT_DIR, 'human-pack.bin'), binBuf);
  fs.writeFileSync(path.join(OUT_DIR, 'human-pack.json'), JSON.stringify(manifest));

  console.log(
    `DONE! human-pack.bin = ${(binBuf.byteLength / 1024 / 1024).toFixed(2)} MB (${Object.keys(targets).length} morph targets, ${submeshes.body.indices.length / 3} body triangles).`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
