import { BodyMeasurements, Gender } from '../types/body';
import {
  FabricType,
  FitAnalysisReport,
  FitZoneReport,
  FitZoneStatus,
  GarmentCategory,
  GarmentMeasurements,
  StandardSize,
} from '../types/garment';

export const STANDARD_SIZES: StandardSize[] = ['XS', 'S', 'M', 'L', 'XL', 'XXL'];

export const GARMENT_CATEGORIES: { id: GarmentCategory; label: string; desc: string }[] = [
  { id: 'tshirt', label: '短袖 T 恤', desc: '前片 + 后片 + 双袖片' },
  { id: 'sweatshirt', label: '长袖卫衣', desc: '前片 + 后片 + 长袖片' },
  { id: 'dress', label: '收腰连衣裙', desc: '立体收腰前/后片 + 短袖' },
  { id: 'trousers', label: '直筒休闲裤', desc: '前/后左右四片裤片' },
];

export const FABRIC_SWATCHES: { id: string; name: string; hex: string }[] = [
  { id: 'source', name: '原版纹理', hex: '#ffffff' },
  { id: 'charcoal', name: '曜石炭黑', hex: '#23252b' },
  { id: 'mistblue', name: '巴黎雾蓝', hex: '#57708b' },
  { id: 'sage', name: '橄榄灰绿', hex: '#6c7c6d' },
  { id: 'oat', name: '驼色羊绒', hex: '#bfa588' },
  { id: 'terracotta', name: '砖红陶土', hex: '#9e4c3c' },
  { id: 'navy', name: '午夜藏青', hex: '#24324a' },
  { id: 'plum', name: '梅子酒红', hex: '#5e2937' },
];

export const FABRIC_TYPES: { id: FabricType; label: string; roughness: number; drapeFactor: number }[] = [
  { id: 'cotton', label: '精梳纯棉', roughness: 0.88, drapeFactor: 0.55 },
  { id: 'knit', label: '柔软针织', roughness: 0.92, drapeFactor: 0.85 },
  { id: 'denim', label: '挺括斜纹', roughness: 0.82, drapeFactor: 0.25 },
  { id: 'silk', label: '垂坠真丝', roughness: 0.45, drapeFactor: 1.0 },
];

type SizeChartTable = Record<StandardSize, GarmentMeasurements>;

const FEMALE_TSHIRT: SizeChartTable = {
  XS: { category: 'tshirt', sizeLabel: 'XS', length: 58, chest: 92,  waist: 90,  hip: 92,  shoulderWidth: 40,   sleeveLength: 19,   cuff: 34, neckWidth: 16.5, thigh: 56, hemWidth: 92,  rise: 27 },
  S:  { category: 'tshirt', sizeLabel: 'S',  length: 61, chest: 98,  waist: 96,  hip: 98,  shoulderWidth: 42.5, sleeveLength: 20.5, cuff: 36, neckWidth: 17,   thigh: 58, hemWidth: 98,  rise: 28 },
  M:  { category: 'tshirt', sizeLabel: 'M',  length: 64, chest: 104, waist: 102, hip: 104, shoulderWidth: 45,   sleeveLength: 22,   cuff: 38, neckWidth: 17.5, thigh: 60, hemWidth: 104, rise: 29 },
  L:  { category: 'tshirt', sizeLabel: 'L',  length: 67, chest: 110, waist: 108, hip: 110, shoulderWidth: 47.5, sleeveLength: 23.5, cuff: 40, neckWidth: 18,   thigh: 62, hemWidth: 110, rise: 30 },
  XL: { category: 'tshirt', sizeLabel: 'XL', length: 70, chest: 118, waist: 116, hip: 118, shoulderWidth: 50,   sleeveLength: 25,   cuff: 42, neckWidth: 18.5, thigh: 65, hemWidth: 118, rise: 31 },
  XXL:{ category: 'tshirt', sizeLabel: 'XXL',length: 73, chest: 126, waist: 124, hip: 126, shoulderWidth: 52.5, sleeveLength: 26.5, cuff: 44, neckWidth: 19,   thigh: 68, hemWidth: 126, rise: 32 },
};

const MALE_TSHIRT: SizeChartTable = {
  XS: { category: 'tshirt', sizeLabel: 'XS', length: 65, chest: 100, waist: 98,  hip: 100, shoulderWidth: 44,   sleeveLength: 20.5, cuff: 36, neckWidth: 17.5, thigh: 58, hemWidth: 100, rise: 28 },
  S:  { category: 'tshirt', sizeLabel: 'S',  length: 68, chest: 106, waist: 104, hip: 106, shoulderWidth: 46.5, sleeveLength: 22,   cuff: 38, neckWidth: 18,   thigh: 60, hemWidth: 106, rise: 29 },
  M:  { category: 'tshirt', sizeLabel: 'M',  length: 71, chest: 112, waist: 110, hip: 112, shoulderWidth: 49,   sleeveLength: 23.5, cuff: 40, neckWidth: 18.5, thigh: 62, hemWidth: 112, rise: 30 },
  L:  { category: 'tshirt', sizeLabel: 'L',  length: 74, chest: 118, waist: 116, hip: 118, shoulderWidth: 51.5, sleeveLength: 25,   cuff: 42, neckWidth: 19,   thigh: 65, hemWidth: 118, rise: 31 },
  XL: { category: 'tshirt', sizeLabel: 'XL', length: 77, chest: 124, waist: 122, hip: 124, shoulderWidth: 54,   sleeveLength: 26.5, cuff: 44, neckWidth: 19.5, thigh: 68, hemWidth: 124, rise: 32 },
  XXL:{ category: 'tshirt', sizeLabel: 'XXL',length: 80, chest: 132, waist: 130, hip: 132, shoulderWidth: 56.5, sleeveLength: 28,   cuff: 46, neckWidth: 20,   thigh: 71, hemWidth: 132, rise: 33 },
};

const SWEATSHIRT_BASE = (gender: Gender): SizeChartTable => {
  const src = gender === 'female' ? FEMALE_TSHIRT : MALE_TSHIRT;
  const out = {} as SizeChartTable;
  for (const s of STANDARD_SIZES) {
    const b = src[s];
    out[s] = {
      ...b,
      category: 'sweatshirt',
      length: b.length + 3,
      chest: b.chest + 12,
      waist: b.waist + 10,
      hip: b.hip + 6,
      hemWidth: b.chest + 2,
      shoulderWidth: b.shoulderWidth + 5.5,
      sleeveLength: gender === 'female' ? 54 + STANDARD_SIZES.indexOf(s) * 1.5 : 59 + STANDARD_SIZES.indexOf(s) * 1.6,
      cuff: gender === 'female' ? 23 + STANDARD_SIZES.indexOf(s) * 0.8 : 25 + STANDARD_SIZES.indexOf(s) * 0.9,
    };
  }
  return out;
};

const DRESS_TABLE: SizeChartTable = {
  XS: { category: 'dress', sizeLabel: 'XS', length: 96,  chest: 86,  waist: 68, hip: 98,  shoulderWidth: 36.5, sleeveLength: 18, cuff: 31, neckWidth: 17,   thigh: 60, hemWidth: 144, rise: 28 },
  S:  { category: 'dress', sizeLabel: 'S',  length: 100, chest: 90,  waist: 72, hip: 102, shoulderWidth: 38,   sleeveLength: 19, cuff: 33, neckWidth: 17.5, thigh: 62, hemWidth: 152, rise: 28 },
  M:  { category: 'dress', sizeLabel: 'M',  length: 104, chest: 95,  waist: 76, hip: 108, shoulderWidth: 39.5, sleeveLength: 20, cuff: 35, neckWidth: 18,   thigh: 65, hemWidth: 162, rise: 29 },
  L:  { category: 'dress', sizeLabel: 'L',  length: 108, chest: 101, waist: 82, hip: 114, shoulderWidth: 41.5, sleeveLength: 21, cuff: 37, neckWidth: 18.5, thigh: 68, hemWidth: 172, rise: 30 },
  XL: { category: 'dress', sizeLabel: 'XL', length: 112, chest: 108, waist: 88, hip: 122, shoulderWidth: 43.5, sleeveLength: 22, cuff: 39, neckWidth: 19,   thigh: 72, hemWidth: 182, rise: 31 },
  XXL:{ category: 'dress', sizeLabel: 'XXL',length: 115, chest: 116, waist: 96, hip: 130, shoulderWidth: 45.5, sleeveLength: 23, cuff: 41, neckWidth: 19.5, thigh: 76, hemWidth: 192, rise: 32 },
};

const FEMALE_TROUSERS: SizeChartTable = {
  XS: { category: 'trousers', sizeLabel: 'XS', length: 95,  chest: 88,  waist: 64, hip: 95,  shoulderWidth: 38, sleeveLength: 18, cuff: 32, neckWidth: 17, thigh: 58, hemWidth: 42, rise: 28 },
  S:  { category: 'trousers', sizeLabel: 'S',  length: 98,  chest: 92,  waist: 68, hip: 100, shoulderWidth: 39, sleeveLength: 19, cuff: 33, neckWidth: 17, thigh: 61, hemWidth: 44, rise: 29 },
  M:  { category: 'trousers', sizeLabel: 'M',  length: 101, chest: 96,  waist: 72, hip: 105, shoulderWidth: 40, sleeveLength: 20, cuff: 34, neckWidth: 17, thigh: 64, hemWidth: 47, rise: 30 },
  L:  { category: 'trousers', sizeLabel: 'L',  length: 104, chest: 100, waist: 77, hip: 111, shoulderWidth: 42, sleeveLength: 21, cuff: 36, neckWidth: 18, thigh: 67, hemWidth: 50, rise: 31 },
  XL: { category: 'trousers', sizeLabel: 'XL', length: 106, chest: 106, waist: 83, hip: 117, shoulderWidth: 44, sleeveLength: 22, cuff: 38, neckWidth: 18, thigh: 70, hemWidth: 53, rise: 32 },
  XXL:{ category: 'trousers', sizeLabel: 'XXL',length: 108, chest: 112, waist: 90, hip: 124, shoulderWidth: 46, sleeveLength: 23, cuff: 40, neckWidth: 19, thigh: 74, hemWidth: 56, rise: 33 },
};

const MALE_TROUSERS: SizeChartTable = {
  XS: { category: 'trousers', sizeLabel: 'XS', length: 98,  chest: 96,  waist: 74,  hip: 98,  shoulderWidth: 42, sleeveLength: 20, cuff: 35, neckWidth: 18,   thigh: 60, hemWidth: 42, rise: 28.5 },
  S:  { category: 'trousers', sizeLabel: 'S',  length: 101, chest: 100, waist: 78,  hip: 103, shoulderWidth: 44, sleeveLength: 21, cuff: 37, neckWidth: 18,   thigh: 63, hemWidth: 44, rise: 29.5 },
  M:  { category: 'trousers', sizeLabel: 'M',  length: 104, chest: 106, waist: 83,  hip: 109, shoulderWidth: 46, sleeveLength: 22, cuff: 39, neckWidth: 18.5, thigh: 66, hemWidth: 46, rise: 30.5 },
  L:  { category: 'trousers', sizeLabel: 'L',  length: 107, chest: 112, waist: 88,  hip: 115, shoulderWidth: 48, sleeveLength: 23, cuff: 41, neckWidth: 19,   thigh: 69, hemWidth: 49, rise: 31.5 },
  XL: { category: 'trousers', sizeLabel: 'XL', length: 109, chest: 118, waist: 94,  hip: 121, shoulderWidth: 50, sleeveLength: 24, cuff: 43, neckWidth: 19.5, thigh: 72, hemWidth: 52, rise: 32.5 },
  XXL:{ category: 'trousers', sizeLabel: 'XXL',length: 111, chest: 124, waist: 101, hip: 128, shoulderWidth: 52, sleeveLength: 25, cuff: 45, neckWidth: 20,   thigh: 76, hemWidth: 55, rise: 33.5 },
};

export function getSizeChart(category: GarmentCategory, gender: Gender): SizeChartTable {
  if (category === 'tshirt') return gender === 'female' ? FEMALE_TSHIRT : MALE_TSHIRT;
  if (category === 'sweatshirt') return SWEATSHIRT_BASE(gender);
  if (category === 'dress') return DRESS_TABLE;
  return gender === 'female' ? FEMALE_TROUSERS : MALE_TROUSERS;
}

export function getDefaultGarment(
  category: GarmentCategory,
  gender: Gender,
  size: StandardSize = 'M'
): GarmentMeasurements {
  return { ...getSizeChart(category, gender)[size] };
}

/**
 * Local regex parser for pasted e-commerce garment size text.
 * Supports patterns like: "L码 衣长70 胸围108 肩宽48 袖长23" or "腰围72 臀围98 裤长102 大腿围58 裤脚40"
 */
export function parseGarmentSizeText(
  rawText: string,
  current: GarmentMeasurements
): { updated: Partial<GarmentMeasurements>; matchedFields: string[] } {
  const text = rawText.trim();
  const updated: Partial<GarmentMeasurements> = {};
  const matchedFields: string[] = [];
  if (!text) return { updated, matchedFields };

  const sizeMatch = text.match(/(?:^|[\s,，])(XXL|XL|XS|S|M|L)(?:码|号)?(?=[\s,，:：]|$)/i);
  if (sizeMatch) {
    updated.sizeLabel = sizeMatch[1].toUpperCase();
    matchedFields.push('尺码');
  }

  const rules: { key: keyof GarmentMeasurements; label: string; regex: RegExp; min: number; max: number }[] = [
    { key: 'length', label: '衣/裙/裤长', regex: /(?:衣长|裙长|裤长|全长|总长|length)\s*[:：=]?\s*(\d{2,3}(?:\.\d)?)/i, min: 35, max: 145 },
    { key: 'chest', label: '胸围', regex: /(?:胸围|胸宽|chest|bust)\s*[:：=]?\s*(\d{2,3}(?:\.\d)?)/i, min: 34, max: 160 },
    { key: 'waist', label: '腰围', regex: /(?:腰围|腰宽|waist)\s*[:：=]?\s*(\d{2,3}(?:\.\d)?)/i, min: 26, max: 150 },
    { key: 'hip', label: '臀围', regex: /(?:臀围|臀宽|hip)\s*[:：=]?\s*(\d{2,3}(?:\.\d)?)/i, min: 35, max: 165 },
    { key: 'shoulderWidth', label: '肩宽', regex: /(?:肩宽|shoulder)\s*[:：=]?\s*(\d{2}(?:\.\d)?)/i, min: 30, max: 68 },
    { key: 'sleeveLength', label: '袖长', regex: /(?:袖长|sleeve)\s*[:：=]?\s*(\d{1,2}(?:\.\d)?)/i, min: 8, max: 78 },
    { key: 'cuff', label: '袖口', regex: /(?:袖口围|袖口|cuff)\s*[:：=]?\s*(\d{2}(?:\.\d)?)/i, min: 14, max: 52 },
    { key: 'thigh', label: '大腿围', regex: /(?:大腿围|腿围|脚围|thigh)\s*[:：=]?\s*(\d{2}(?:\.\d)?)/i, min: 40, max: 90 },
    { key: 'hemWidth', label: '下摆/裤脚', regex: /(?:下摆围|下摆|裙摆|裤脚围|裤脚口|裤脚|hem)\s*[:：=]?\s*(\d{2,3}(?:\.\d)?)/i, min: 24, max: 220 },
  ];

  for (const r of rules) {
    const m = text.match(r.regex);
    if (m) {
      let val = parseFloat(m[1]);
      if (!Number.isFinite(val)) continue;
      // If user pasted flat half-width ("胸宽 52" instead of full circumference "胸围 104"), smart-double!
      if ((r.key === 'chest' || r.key === 'waist' || r.key === 'hip') && /宽/.test(m[0]) && val < 72) {
        val *= 2;
      }
      if (val >= r.min && val <= r.max) {
        (updated as Record<string, number>)[r.key] = Math.round(val * 10) / 10;
        matchedFields.push(r.label);
      }
    }
  }

  // Keep top waist/hem synced if only chest was pasted
  if (
    (current.category === 'tshirt' || current.category === 'sweatshirt') &&
    updated.chest !== undefined
  ) {
    if (updated.waist === undefined) updated.waist = Math.round((updated.chest - 3) * 10) / 10;
    if (updated.hip === undefined) updated.hip = updated.chest;
    if (updated.hemWidth === undefined) updated.hemWidth = updated.chest;
  }

  return { updated, matchedFields };
}

// ---------------------------------------------------------------------------
// Fit Analysis Engine
// ---------------------------------------------------------------------------

function gradeEase(
  ease: number,
  idealMin: number,
  idealMax: number,
  tightFloor = 0
): { status: FitZoneStatus; score: number; verdict: string } {
  if (ease < tightFloor) {
    const deficit = tightFloor - ease;
    return {
      status: 'tight',
      score: Math.max(15, Math.round(52 - deficit * 5.5)),
      verdict: `明显偏紧 (${ease >= 0 ? '+' : ''}${ease.toFixed(1)}cm)，面料拉伸高张力`,
    };
  }
  if (ease < idealMin) {
    return {
      status: 'snug',
      score: Math.round(78 - ((idealMin - ease) / Math.max(1, idealMin - tightFloor)) * 18),
      verdict: `偏修身贴体 (+${ease.toFixed(1)}cm)`,
    };
  }
  if (ease <= idealMax) {
    return {
      status: 'ideal',
      score: 96,
      verdict: `标准舒适合身 (+${ease.toFixed(1)}cm)`,
    };
  }
  if (ease <= idealMax + 10) {
    return {
      status: 'relaxed',
      score: 86,
      verdict: `微宽松廓形 (+${ease.toFixed(1)}cm)`,
    };
  }
  return {
    status: 'loose',
    score: Math.max(55, Math.round(78 - (ease - idealMax - 10) * 1.4)),
    verdict: `显著宽松 / Oversize (+${ease.toFixed(1)}cm)`,
  };
}

export function analyzeGarmentFit(
  body: BodyMeasurements,
  garment: GarmentMeasurements
): FitAnalysisReport {
  const zones: FitZoneReport[] = [];

  if (garment.category === 'tshirt' || garment.category === 'sweatshirt') {
    const isSweat = garment.category === 'sweatshirt';
    const chestIdeal: [number, number] = isSweat ? [18, 34] : [10, 22];
    const waistIdeal: [number, number] = isSweat ? [20, 38] : [14, 28];
    const shIdeal: [number, number] = isSweat ? [4, 14] : [1, 8];

    const cEase = garment.chest - body.bust;
    const cG = gradeEase(cEase, chestIdeal[0], chestIdeal[1], 1.5);
    zones.push({
      id: 'chest',
      label: '胸围松量',
      bodyCm: body.bust,
      garmentCm: garment.chest,
      easeCm: Math.round(cEase * 10) / 10,
      idealRange: chestIdeal,
      status: cG.status,
      verdict: cG.verdict,
    });

    const wEase = garment.waist - body.waist;
    const wG = gradeEase(wEase, waistIdeal[0], waistIdeal[1], 1.0);
    zones.push({
      id: 'waist',
      label: '腰腹松量',
      bodyCm: body.waist,
      garmentCm: garment.waist,
      easeCm: Math.round(wEase * 10) / 10,
      idealRange: waistIdeal,
      status: wG.status,
      verdict: wG.verdict,
    });

    const shEase = garment.shoulderWidth - body.shoulderWidth;
    const shG = gradeEase(shEase, shIdeal[0], shIdeal[1], -2.0);
    zones.push({
      id: 'shoulder',
      label: '肩宽差值',
      bodyCm: body.shoulderWidth,
      garmentCm: garment.shoulderWidth,
      easeCm: Math.round(shEase * 10) / 10,
      idealRange: shIdeal,
      status: shG.status,
      verdict:
        shEase < -2
          ? `肩线偏窄 (${shEase.toFixed(1)}cm)，抬臂易绷紧`
          : shEase <= 2
            ? `精准正肩贴合 (${shEase >= 0 ? '+' : ''}${shEase.toFixed(1)}cm)`
            : `自然落肩设计 (+${shEase.toFixed(1)}cm)`,
    });

    const hEase = garment.hemWidth - body.hip;
    const hG = gradeEase(hEase, 2, 16, -2.5);
    zones.push({
      id: 'hem',
      label: '下摆/胯部',
      bodyCm: body.hip,
      garmentCm: garment.hemWidth,
      easeCm: Math.round(hEase * 10) / 10,
      idealRange: [2, 16],
      status: hG.status,
      verdict: hG.verdict,
    });
  } else if (garment.category === 'dress') {
    const cEase = garment.chest - body.bust;
    const cG = gradeEase(cEase, 3, 10, 0.5);
    zones.push({
      id: 'chest',
      label: '胸围松量',
      bodyCm: body.bust,
      garmentCm: garment.chest,
      easeCm: Math.round(cEase * 10) / 10,
      idealRange: [3, 10],
      status: cG.status,
      verdict: cG.verdict,
    });

    const wEase = garment.waist - body.waist;
    const wG = gradeEase(wEase, 2, 8, -0.5);
    zones.push({
      id: 'waist',
      label: '收腰贴合',
      bodyCm: body.waist,
      garmentCm: garment.waist,
      easeCm: Math.round(wEase * 10) / 10,
      idealRange: [2, 8],
      status: wG.status,
      verdict: wG.verdict,
    });

    const hEase = garment.hip - body.hip;
    const hG = gradeEase(hEase, 6, 18, 1.5);
    zones.push({
      id: 'hip',
      label: '臀部松量',
      bodyCm: body.hip,
      garmentCm: garment.hip,
      easeCm: Math.round(hEase * 10) / 10,
      idealRange: [6, 18],
      status: hG.status,
      verdict: hG.verdict,
    });

    const shEase = garment.shoulderWidth - body.shoulderWidth;
    const shG = gradeEase(shEase, -1.5, 2.5, -2.5);
    zones.push({
      id: 'shoulder',
      label: '肩线贴合',
      bodyCm: body.shoulderWidth,
      garmentCm: garment.shoulderWidth,
      easeCm: Math.round(shEase * 10) / 10,
      idealRange: [-1.5, 2.5],
      status: shG.status,
      verdict: shG.verdict,
    });
  } else {
    // Trousers
    const wEase = garment.waist - body.waist;
    const wG = gradeEase(wEase, 1, 6, -1.0);
    zones.push({
      id: 'waist',
      label: '裤腰松量',
      bodyCm: body.waist,
      garmentCm: garment.waist,
      easeCm: Math.round(wEase * 10) / 10,
      idealRange: [1, 6],
      status: wG.status,
      verdict: wG.verdict,
    });

    const hEase = garment.hip - body.hip;
    const hG = gradeEase(hEase, 4, 13, 1.0);
    zones.push({
      id: 'hip',
      label: '臀围松量',
      bodyCm: body.hip,
      garmentCm: garment.hip,
      easeCm: Math.round(hEase * 10) / 10,
      idealRange: [4, 13],
      status: hG.status,
      verdict: hG.verdict,
    });

    const tEase = garment.thigh - body.thigh;
    const tG = gradeEase(tEase, 3, 12, 0.5);
    zones.push({
      id: 'thigh',
      label: '大腿围松量',
      bodyCm: body.thigh,
      garmentCm: garment.thigh,
      easeCm: Math.round(tEase * 10) / 10,
      idealRange: [3, 12],
      status: tG.status,
      verdict: tG.verdict,
    });
  }

  // Compute overall score (heavily penalize any tight zone!)
  let total = 0;
  let hasTight = false;
  for (const z of zones) {
    const score =
      z.status === 'ideal' ? 96 : z.status === 'relaxed' ? 86 : z.status === 'snug' ? 76 : z.status === 'loose' ? 68 : 35;
    if (z.status === 'tight') hasTight = true;
    total += score;
  }
  const overallScore = Math.round(clampVal(total / Math.max(1, zones.length) - (hasTight ? 12 : 0), 18, 99));

  // Recommend best size across standard table
  const table = getSizeChart(garment.category, body.gender);
  let bestSize: StandardSize = 'M';
  let bestScore = -1;
  for (const sz of STANDARD_SIZES) {
    const candidate = table[sz];
    const score = quickScoreCandidate(body, candidate);
    if (score > bestScore) {
      bestScore = score;
      bestSize = sz;
    }
  }

  // Descriptive length & shoulder notes
  const torsoEst = body.height * 0.31; // shoulder to hip approx
  let lengthNote = '';
  if (garment.category === 'trousers') {
    const outseamEst = body.inseam + body.height * 0.145;
    const diff = garment.length - outseamEst;
    if (diff < -8) lengthNote = `裤长 ${garment.length}cm → 露出脚踝（九分裤效果）`;
    else if (diff <= 2) lengthNote = `裤长 ${garment.length}cm → 刚好及踝标准长裤`;
    else lengthNote = `裤长 ${garment.length}cm → 微堆叠拖地垂感 (+${diff.toFixed(0)}cm)`;
  } else if (garment.category === 'dress') {
    const kneeDistFromShoulder = body.height * 0.56;
    const diff = garment.length - kneeDistFromShoulder;
    if (diff < -10) lengthNote = `裙长 ${garment.length}cm → 膝上短裙位置`;
    else if (diff <= 6) lengthNote = `裙长 ${garment.length}cm → 优雅过膝中长裙`;
    else lengthNote = `裙长 ${garment.length}cm → 及小腿/脚踝长裙`;
  } else {
    const diff = garment.length - (torsoEst + 12);
    if (diff < -7) lengthNote = `衣长 ${garment.length}cm → 短款高腰露胯比例`;
    else if (diff <= 5) lengthNote = `衣长 ${garment.length}cm → 覆盖上臀标准常规衣长`;
    else lengthNote = `衣长 ${garment.length}cm → 遮臀中长宽松下摆`;
  }

  const shDiff = garment.shoulderWidth - body.shoulderWidth;
  const shoulderNote =
    garment.category === 'trousers'
      ? `立裆深 ${garment.rise}cm · 裤脚围 ${garment.hemWidth}cm`
      : shDiff < -1.5
        ? `肩宽比身材窄 ${Math.abs(shDiff).toFixed(1)}cm（偏小）`
        : shDiff <= 2.5
          ? `肩线与肩峰精准对齐（正肩版型）`
          : `肩线自然外延 +${shDiff.toFixed(1)}cm（落肩松弛感）`;

  const tightZones = zones.filter((z) => z.status === 'tight').map((z) => z.label.replace('松量', ''));
  let summaryVerdict = '版型与当前三维体型高度契合';
  if (tightZones.length > 0) {
    summaryVerdict = `${tightZones.join('、')}存在紧绷风险，建议升码至 ${bestSize}`;
  } else if (overallScore >= 90) {
    summaryVerdict = '黄金合身比例，松量分布均衡自然';
  } else if (zones.every((z) => z.status === 'loose' || z.status === 'relaxed')) {
    summaryVerdict = `整体偏宽松廓形（如偏好合身可选 ${bestSize} 码）`;
  }

  return {
    overallScore,
    summaryVerdict,
    recommendedSize: bestSize,
    zones,
    lengthNote,
    shoulderNote,
  };
}

function quickScoreCandidate(body: BodyMeasurements, g: GarmentMeasurements): number {
  if (g.category === 'trousers') {
    const sW = gradeEase(g.waist - body.waist, 1, 6, -1).score;
    const sH = gradeEase(g.hip - body.hip, 4, 13, 1).score;
    const sT = gradeEase(g.thigh - body.thigh, 3, 12, 0.5).score;
    return sW * 0.4 + sH * 0.4 + sT * 0.2;
  }
  if (g.category === 'dress') {
    const sC = gradeEase(g.chest - body.bust, 3, 10, 0.5).score;
    const sW = gradeEase(g.waist - body.waist, 2, 8, -0.5).score;
    const sH = gradeEase(g.hip - body.hip, 6, 18, 1.5).score;
    return sC * 0.35 + sW * 0.4 + sH * 0.25;
  }
  const isSweat = g.category === 'sweatshirt';
  const sC = gradeEase(g.chest - body.bust, isSweat ? 12 : 6, isSweat ? 24 : 16, 1.5).score;
  const sW = gradeEase(g.waist - body.waist, isSweat ? 14 : 8, isSweat ? 28 : 22, 1).score;
  const sSh = gradeEase(g.shoulderWidth - body.shoulderWidth, isSweat ? 2 : -0.5, isSweat ? 10 : 6, -2).score;
  return sC * 0.45 + sW * 0.25 + sSh * 0.3;
}

function clampVal(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}
