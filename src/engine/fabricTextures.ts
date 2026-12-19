import * as THREE from 'three';
import { FabricType } from '../types/garment';

export type FabricPattern = 'solid' | 'stripes' | 'plaid' | 'denim';

export const FABRIC_PATTERNS: { id: FabricPattern; label: string }[] = [
  { id: 'solid', label: '纯色质感' },
  { id: 'stripes', label: '法式条纹' },
  { id: 'plaid', label: '复古格纹' },
  { id: 'denim', label: '斜纹牛仔' },
];

const texCache = new Map<string, { map: THREE.CanvasTexture; bump: THREE.CanvasTexture }>();

/**
 * Generates realistic woven textile diffuse + micro-bump textures (Jersey, Diagonal Denim Twill,
 * Ribbed Knit, Breton Stripes, Heritage Plaid).
 */
export function getProceduralFabricTextures(
  baseHex: string,
  fabricType: FabricType,
  pattern: FabricPattern
): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const key = `${baseHex}_${fabricType}_${pattern}`;
  const cached = texCache.get(key);
  if (cached) return cached;

  const size = 512;
  const diffCanvas = document.createElement('canvas');
  diffCanvas.width = size;
  diffCanvas.height = size;
  const dCtx = diffCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  const baseCol = new THREE.Color(baseHex);
  const darkCol = baseCol.clone().multiplyScalar(0.76);
  const lightCol = baseCol.clone().lerp(new THREE.Color('#ffffff'), 0.24);
  const creamCol = new THREE.Color('#f4efe6');

  // 1. Base Fill
  dCtx.fillStyle = `#${baseCol.getHexString()}`;
  dCtx.fillRect(0, 0, size, size);

  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  // 2. Micro-Weave Pattern (Diffuse & Bump)
  if (pattern === 'denim' || fabricType === 'denim') {
    // Authentic 45-degree diagonal denim twill with pale weft flecks!
    dCtx.strokeStyle = `rgba(240, 244, 248, 0.14)`;
    dCtx.lineWidth = 1.4;
    bCtx.strokeStyle = '#a4a4a4';
    bCtx.lineWidth = 1.6;
    for (let i = -size; i < size * 2; i += 6) {
      dCtx.beginPath();
      dCtx.moveTo(i, 0);
      dCtx.lineTo(i + size, size);
      dCtx.stroke();

      bCtx.beginPath();
      bCtx.moveTo(i, 0);
      bCtx.lineTo(i + size, size);
      bCtx.stroke();
    }
    // Subtle vertical indigo slub grain
    dCtx.strokeStyle = `rgba(10, 15, 28, 0.10)`;
    dCtx.lineWidth = 1;
    for (let x = 0; x < size; x += 5) {
      dCtx.beginPath();
      dCtx.moveTo(x, 0);
      dCtx.lineTo(x, size);
      dCtx.stroke();
    }
  } else if (fabricType === 'knit') {
    // Fine vertical ribbed knit wales
    for (let x = 0; x < size; x += 6) {
      dCtx.fillStyle = x % 12 === 0 ? 'rgba(0,0,0,0.055)' : 'rgba(255,255,255,0.04)';
      dCtx.fillRect(x, 0, 3, size);
      bCtx.fillStyle = x % 12 === 0 ? '#666666' : '#9c9c9c';
      bCtx.fillRect(x, 0, 3, size);
    }
  } else {
    // Combed cotton jersey / silk fine cross-hatch
    const step = fabricType === 'silk' ? 8 : 4;
    for (let y = 0; y < size; y += step) {
      dCtx.fillStyle = y % (step * 2) === 0 ? 'rgba(0,0,0,0.032)' : 'rgba(255,255,255,0.024)';
      dCtx.fillRect(0, y, size, 1);
      bCtx.fillStyle = y % (step * 2) === 0 ? '#707070' : '#929292';
      bCtx.fillRect(0, y, size, 1);
    }
    for (let x = 0; x < size; x += step) {
      bCtx.fillStyle = x % (step * 2) === 0 ? '#747474' : '#8e8e8e';
      bCtx.fillRect(x, 0, 1, size);
    }
  }

  // 3. Fashion Surface Pattern Overlay
  if (pattern === 'stripes') {
    // Classic Parisian Breton horizontal stripes
    const stripeCol = baseCol.getHSL({ h: 0, s: 0, l: 0 }).l > 0.65 ? '#1f2937' : `#${creamCol.getHexString()}`;
    dCtx.fillStyle = stripeCol;
    dCtx.globalAlpha = 0.85;
    for (let y = 0; y < size; y += 44) {
      dCtx.fillRect(0, y, size, 13);
    }
    dCtx.globalAlpha = 1;
  } else if (pattern === 'plaid') {
    // Heritage woven tartan check
    dCtx.fillStyle = `#${darkCol.getHexString()}`;
    dCtx.globalAlpha = 0.42;
    for (let i = 0; i < size; i += 64) {
      dCtx.fillRect(i, 0, 22, size);
      dCtx.fillRect(0, i, size, 22);
    }
    dCtx.fillStyle = `#${lightCol.getHexString()}`;
    dCtx.globalAlpha = 0.55;
    for (let i = 32; i < size; i += 64) {
      dCtx.fillRect(i, 0, 4, size);
      dCtx.fillRect(0, i, size, 4);
    }
    dCtx.globalAlpha = 1;
  }

  const map = new THREE.CanvasTexture(diffCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2.4, 2.4);
  map.anisotropy = 4;

  const bump = new THREE.CanvasTexture(bumpCanvas);
  bump.wrapS = THREE.RepeatWrapping;
  bump.wrapT = THREE.RepeatWrapping;
  bump.repeat.set(3.2, 3.2);

  const pair = { map, bump };
  texCache.set(key, pair);
  return pair;
}

/**
 * Fine anisotropic hair-strand bump/diffuse texture for natural studio hair lighting.
 */
let cachedHairTex: { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } | null = null;
export function getHairTextures(): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  if (cachedHairTex) return cachedHairTex;
  const w = 256, h = 256;
  const c1 = document.createElement('canvas');
  c1.width = w; c1.height = h;
  const ctx1 = c1.getContext('2d')!;
  ctx1.fillStyle = '#1e1917';
  ctx1.fillRect(0, 0, w, h);

  const c2 = document.createElement('canvas');
  c2.width = w; c2.height = h;
  const ctx2 = c2.getContext('2d')!;
  ctx2.fillStyle = '#808080';
  ctx2.fillRect(0, 0, w, h);

  let seed = 99;
  for (let x = 0; x < w; x += 2) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const tone = 22 + ((seed >>> 24) % 24);
    ctx1.fillStyle = `rgb(${tone + 6}, ${tone + 1}, ${tone - 1})`;
    ctx1.fillRect(x, 0, 2, h);

    const bTone = 96 + ((seed >>> 24) % 64);
    ctx2.fillStyle = `rgb(${bTone},${bTone},${bTone})`;
    ctx2.fillRect(x, 0, 2, h);
  }

  const map = new THREE.CanvasTexture(c1);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  const bump = new THREE.CanvasTexture(c2);
  bump.wrapS = THREE.RepeatWrapping;
  bump.wrapT = THREE.RepeatWrapping;
  cachedHairTex = { map, bump };
  return cachedHairTex;
}
