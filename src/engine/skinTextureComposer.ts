import * as THREE from 'three';
import { Gender, SkinTone } from '../types/body';

export const SKIN_TONE_PALETTE: Record<
  SkinTone,
  { label: string; baseHex: string; blushHex: string; lipHex: string; sheenHex: string }
> = {
  porcelain: {
    label: '瓷白',
    baseHex: '#f0d8c8',
    blushHex: '#e6b19f',
    lipHex: '#c97b74',
    sheenHex: '#ffede0',
  },
  natural: {
    label: '自然',
    baseHex: '#e4bfa4',
    blushHex: '#d59980',
    lipHex: '#b96d64',
    sheenHex: '#f8dfd0',
  },
  warm: {
    label: '暖麦',
    baseHex: '#cc9c78',
    blushHex: '#ba7c5c',
    lipHex: '#9e5a50',
    sheenHex: '#e6be9e',
  },
  bronze: {
    label: '古铜',
    baseHex: '#9a6d4f',
    blushHex: '#87553b',
    lipHex: '#78423a',
    sheenHex: '#bd8d6c',
  },
};

export interface MBLabTextureSet {
  albedo: THREE.CanvasTexture;
  bump: THREE.Texture;
  roughness: THREE.Texture;
  eyelash: THREE.CanvasTexture;
  iris: THREE.CanvasTexture;
  sclera: THREE.CanvasTexture;
}

function loadImg(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = url;
  });
}

function loadLinearTex(url: string): Promise<THREE.Texture> {
  return loadImg(url).then((img) => {
    const tex = new THREE.Texture(img);
    tex.colorSpace = THREE.NoColorSpace;
    tex.flipY = true;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    return tex;
  });
}

interface GenderBaseAssets {
  rawAlbedoImg: HTMLImageElement;
  bump: THREE.Texture;
  roughness: THREE.Texture;
  eyelash: THREE.CanvasTexture;
}

const genderBasePromises = new Map<Gender, Promise<GenderBaseAssets>>();
let sharedEyePromise: Promise<{ iris: THREE.CanvasTexture; sclera: THREE.CanvasTexture }> | null = null;
const albedoCache = new Map<string, THREE.CanvasTexture>();

/**
 * Converts MB-Lab's dark-lash-on-white RGB eyelash map into a crisp RGBA alpha texture.
 */
function buildEyelashAlphaTexture(img: HTMLImageElement): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(img, 0, 0, size, size);
  const imgData = ctx.getImageData(0, 0, size, size);
  const d = imgData.data;

  for (let i = 0; i < d.length; i += 4) {
    const lum = (d[i] + d[i + 1] + d[i + 2]) / 3;
    const alpha = Math.max(0, Math.min(255, Math.round((246 - lum) * 2.4)));
    d[i] = 24;
    d[i + 1] = 17;
    d[i + 2] = 14;
    d[i + 3] = alpha;
  }
  ctx.putImageData(imgData, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.flipY = true;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Enhances MB-Lab's photorealistic iris texture with warm dark-brown East-Asian iris depth.
 */
function buildEnhancedIrisTexture(img: HTMLImageElement): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(img, 0, 0, size, size);
  const imgData = ctx.getImageData(0, 0, size, size);
  const d = imgData.data;

  for (let i = 0; i < d.length; i += 4) {
    const r = Math.min(255, Math.round(Math.pow(d[i] / 255, 0.80) * 245 * 1.16));
    const g = Math.min(255, Math.round(Math.pow(d[i + 1] / 255, 0.85) * 225 * 0.94));
    const b = Math.min(255, Math.round(Math.pow(d[i + 2] / 255, 0.92) * 195 * 0.78));
    d[i] = r;
    d[i + 1] = g;
    d[i + 2] = b;
    d[i + 3] = 255;
  }
  ctx.putImageData(imgData, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.flipY = true;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Neutralizes MB-Lab's raw heavily bloodshot red sclera_color.jpg ([83,0,0] corners)
 * into clean, healthy, luminous studio-lit sclera (#f5f2ee with ultra-subtle soft outer shading).
 */
function buildCleanScleraTexture(img: HTMLImageElement): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(img, 0, 0, size, size);
  const imgData = ctx.getImageData(0, 0, size, size);
  const d = imgData.data;

  for (let i = 0; i < d.length; i += 4) {
    // Use green/blue brightness (which cleanly isolates the bright front sclera vs shaded corners)
    const cleanLum = Math.min(1, (d[i + 1] * 0.6 + d[i + 2] * 0.4) / 215);
    const shade = 0.86 + 0.14 * Math.pow(cleanLum, 0.55);
    d[i] = Math.round(248 * shade);
    d[i + 1] = Math.round(242 * shade);
    d[i + 2] = Math.round(238 * shade);
    d[i + 3] = 255;
  }
  ctx.putImageData(imgData, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.flipY = true;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function getSharedEyeAssets(): Promise<{ iris: THREE.CanvasTexture; sclera: THREE.CanvasTexture }> {
  if (!sharedEyePromise) {
    sharedEyePromise = Promise.all([
      loadImg('/assets/mblab/iris_color.png'),
      loadImg('/assets/mblab/sclera_color.jpg'),
    ]).then(([irisImg, scleraImg]) => ({
      iris: buildEnhancedIrisTexture(irisImg),
      sclera: buildCleanScleraTexture(scleraImg),
    }));
  }
  return sharedEyePromise;
}

function getGenderBaseAssets(gender: Gender): Promise<GenderBaseAssets> {
  let p = genderBasePromises.get(gender);
  if (!p) {
    const prefix = gender === 'female' ? 'f' : 'm';
    p = Promise.all([
      loadImg(`/assets/mblab/${prefix}_asian_albedo.jpg`),
      loadLinearTex(`/assets/mblab/${prefix}_bump.jpg`),
      loadLinearTex(`/assets/mblab/${prefix}_roughness.jpg`),
      loadImg(`/assets/mblab/${prefix}_eyelash.png`),
    ]).then(([rawAlbedoImg, bump, roughness, lashImg]) => ({
      rawAlbedoImg,
      bump,
      roughness,
      eyelash: buildEyelashAlphaTexture(lashImg),
    }));
    genderBasePromises.set(gender, p);
  }
  return p;
}

/**
 * Paints photorealistic feathered eyebrows, soft upper-lid crease depth & natural rosy lips
 * at exact UV-verified MB-Lab face coordinates (symmetry center canvasX = 512.0!).
 */
function enhanceMBLabFacialFeatures(
  ctx: CanvasRenderingContext2D,
  skinTone: SkinTone,
  gender: Gender
): void {
  const isFem = gender === 'female';
  const pal = SKIN_TONE_PALETTE[skinTone];
  const centerX = 512.0;

  // 1. Feathered natural anatomical eyebrows (verified from MB-Lab UV vertices:
  //    Female brow inner=(512+-22, 828), arch=(512+-60, 822), outer=(512+-82, 830);
  //    Male   brow inner=(512+-18, 834), arch=(512+-56, 825), outer=(512+-76, 826))
  const browDark = skinTone === 'bronze' ? '#1c1410' : '#261b16';
  const browMid = skinTone === 'bronze' ? '#2c201a' : '#3d2c23';
  const baseThick = isFem ? 4.8 : 6.8;

  for (const side of [-1, 1] as const) {
    const p0x = centerX + side * (isFem ? 21 : 17);
    const p0y = isFem ? 830 : 835;
    const p1x = centerX + side * (isFem ? 58 : 54);
    const p1y = isFem ? 820 : 824;
    const p2x = centerX + side * (isFem ? 82 : 76);
    const p2y = isFem ? 830 : 826;

    const evalQ = (t: number): [number, number] => {
      const it = 1 - t;
      return [
        it * it * p0x + 2 * it * t * p1x + t * t * p2x,
        it * it * p0y + 2 * it * t * p1y + t * t * p2y,
      ];
    };

    ctx.save();
    ctx.lineCap = 'round';
    // Soft diffused under-shadow base so brows blend seamlessly into skin
    for (let i = 0; i < 28; i++) {
      const t = i / 27;
      const [bx, by] = evalQ(t);
      const taper =
        t < 0.16
          ? 0.55 + 0.45 * (t / 0.16)
          : t > 0.62
            ? Math.max(0.22, 1 - ((t - 0.62) / 0.38) * 0.78)
            : 1.0;
      const r = baseThick * taper;
      const grad = ctx.createRadialGradient(bx, by, 0, bx, by, r * 1.45);
      grad.addColorStop(0, isFem ? 'rgba(38,27,21,0.34)' : 'rgba(32,22,17,0.42)');
      grad.addColorStop(1, 'rgba(38,27,21,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(bx, by, r * 1.45, 0, Math.PI * 2);
      ctx.fill();
    }

    // Fine directional feathered brow hairs along the arch
    const hairCount = isFem ? 52 : 64;
    for (let i = 0; i < hairCount; i++) {
      const t = i / (hairCount - 1);
      const [bx, by] = evalQ(t);
      const [nx, ny] = evalQ(Math.min(1, t + 0.06));
      const tx = nx - bx;
      const ty = ny - by;
      const tLen = Math.hypot(tx, ty) || 1;
      const upBias = (1 - t) * -0.45;
      const dx = (tx / tLen) * 0.92;
      const dy = (ty / tLen) * 0.78 + upBias;
      const dLen = Math.hypot(dx, dy) || 1;
      const strokeLen = baseThick * (t > 0.75 ? 1.1 : 1.6);
      const jitterY = (((i * 37) % 11) / 11 - 0.5) * baseThick * 0.72;

      ctx.strokeStyle = i % 3 === 0 ? browMid : browDark;
      ctx.globalAlpha =
        (t < 0.14 ? 0.35 + t * 2.5 : t > 0.8 ? 0.62 - (t - 0.8) * 1.8 : 0.62) * (isFem ? 0.95 : 1.08);
      ctx.lineWidth = isFem ? 1.15 : 1.45;
      ctx.beginPath();
      ctx.moveTo(bx - (dx / dLen) * strokeLen * 0.45, by + jitterY - (dy / dLen) * strokeLen * 0.45);
      ctx.lineTo(bx + (dx / dLen) * strokeLen * 0.55, by + jitterY + (dy / dLen) * strokeLen * 0.55);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 2. Natural healthy rose-tinted lips (UV-verified center canvasX = 512, canvasY = 932..958)
  ctx.save();
  const lipCol = new THREE.Color(pal.lipHex);
  const lr = Math.round(lipCol.r * 255);
  const lg = Math.round(lipCol.g * 255);
  const lb = Math.round(lipCol.b * 255);
  const lipCY = isFem ? 945 : 937;
  const lipRX = isFem ? 28 : 29;
  const lipRY = isFem ? 12.5 : 11.5;

  // Soft blended lip pigment gradient (stronger at center, feathering cleanly at vermilion border!)
  ctx.save();
  ctx.translate(centerX, lipCY);
  ctx.scale(1, lipRY / lipRX);
  const lipGrad = ctx.createRadialGradient(0, 0, 2, 0, 0, lipRX);
  const lipAlpha = isFem ? 0.46 : 0.24;
  lipGrad.addColorStop(0.0, `rgba(${lr},${lg},${lb},${lipAlpha})`);
  lipGrad.addColorStop(0.62, `rgba(${lr},${lg},${lb},${lipAlpha * 0.82})`);
  lipGrad.addColorStop(0.88, `rgba(${lr},${lg},${lb},${lipAlpha * 0.28})`);
  lipGrad.addColorStop(1.0, `rgba(${lr},${lg},${lb},0)`);
  ctx.fillStyle = lipGrad;
  ctx.beginPath();
  ctx.arc(0, 0, lipRX, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Subtle lip-line definition right along mouth parting
  const partGrad = ctx.createLinearGradient(centerX - 24, lipCY, centerX + 24, lipCY);
  partGrad.addColorStop(0, 'rgba(110,48,44,0)');
  partGrad.addColorStop(0.5, `rgba(110,48,44,${isFem ? 0.26 : 0.18})`);
  partGrad.addColorStop(1, 'rgba(110,48,44,0)');
  ctx.strokeStyle = partGrad;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(centerX - 23, lipCY);
  ctx.quadraticCurveTo(centerX, lipCY + 1.5, centerX + 23, lipCY);
  ctx.stroke();

  // 3. Soft warm healthy cheek flush (female subtle editorial blush)
  if (isFem) {
    const blushCol = new THREE.Color(pal.blushHex);
    const br = Math.round(blushCol.r * 255);
    const bg = Math.round(blushCol.g * 255);
    const bb = Math.round(blushCol.b * 255);
    for (const side of [-1, 1] as const) {
      const cx = centerX + side * 66;
      const cy = 900;
      const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, 34);
      g.addColorStop(0, `rgba(${br},${bg},${bb},0.16)`);
      g.addColorStop(1, `rgba(${br},${bg},${bb},0)`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, 34, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

/**
 * Calibrates MB-Lab's raw Blender Cycles subsurface albedo map into luminous natural studio
 * East-Asian skin tones and enhances facial eyebrows, lip warmth & subtle complexion blush.
 */
function buildGradedAlbedoTexture(
  rawImg: HTMLImageElement,
  skinTone: SkinTone,
  gender: Gender
): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(rawImg, 0, 0, size, size);

  const imgData = ctx.getImageData(0, 0, size, size);
  const d = imgData.data;

  const mR = gender === 'female' ? 161 : 182;
  const mG = gender === 'female' ? 92 : 107;
  const mB = gender === 'female' ? 73 : 84;

  const hex = SKIN_TONE_PALETTE[skinTone].baseHex;
  const tR = parseInt(hex.slice(1, 3), 16);
  const tG = parseInt(hex.slice(3, 5), 16);
  const tB = parseInt(hex.slice(5, 7), 16);

  const gamma = skinTone === 'bronze' ? 1.02 : 0.94;

  const lutR = new Uint8Array(256);
  const lutG = new Uint8Array(256);
  const lutB = new Uint8Array(256);
  for (let v = 0; v < 256; v++) {
    lutR[v] = Math.max(0, Math.min(255, Math.round(Math.pow(v / mR, gamma) * tR)));
    lutG[v] = Math.max(0, Math.min(255, Math.round(Math.pow(v / mG, gamma) * tG)));
    lutB[v] = Math.max(0, Math.min(255, Math.round(Math.pow(v / mB, gamma) * tB)));
  }

  for (let i = 0; i < d.length; i += 4) {
    d[i] = lutR[d[i]];
    d[i + 1] = lutG[d[i + 1]];
    d[i + 2] = lutB[d[i + 2]];
  }
  ctx.putImageData(imgData, 0, 0);

  // Enhance eyebrows, lips & soft complexion warmth on the UV-aligned face island
  enhanceMBLabFacialFeatures(ctx, skinTone, gender);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.flipY = true;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

export async function getMBLabTextureSet(
  skinTone: SkinTone,
  gender: Gender
): Promise<MBLabTextureSet> {
  const [base, eyes] = await Promise.all([
    getGenderBaseAssets(gender),
    getSharedEyeAssets(),
  ]);

  const key = `${skinTone}_${gender}`;
  let albedo = albedoCache.get(key);
  if (!albedo) {
    albedo = buildGradedAlbedoTexture(base.rawAlbedoImg, skinTone, gender);
    albedoCache.set(key, albedo);
  }

  return {
    albedo,
    bump: base.bump,
    roughness: base.roughness,
    eyelash: base.eyelash,
    iris: eyes.iris,
    sclera: eyes.sclera,
  };
}
