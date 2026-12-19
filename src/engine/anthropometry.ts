import { BodyMeasurements, BodyMetrics, BodyPreset, Gender } from '../types/body';

export const BODY_PRESETS: BodyPreset[] = [
  {
    id: 'female-standard',
    name: '标准女性人台',
    tag: '165cm · 52kg',
    description: '亚洲常见标准 S/M 码匀称身材，经典服装打版 165/84A 原型比例',
    measurements: {
      gender: 'female',
      height: 165,
      weight: 52,
      bust: 85,
      underbust: 73,
      waist: 65,
      hip: 91,
      shoulderWidth: 38.5,
      inseam: 76,
      armLength: 55,
      neck: 33,
      thigh: 52,
      calf: 33.5,
      upperArm: 25.5,
      headRatio: 7.4,
    },
  },
  {
    id: 'female-pear',
    name: '经典梨形身材',
    tag: '162cm · 56kg',
    description: '窄肩细腰、臀胯与大腿丰满，最容易遇到“腰合适但臀卡住”的网购痛点',
    measurements: {
      gender: 'female',
      height: 162,
      weight: 56,
      bust: 83,
      underbust: 72,
      waist: 64,
      hip: 99,
      shoulderWidth: 37,
      inseam: 74,
      armLength: 54,
      neck: 32.5,
      thigh: 57,
      calf: 35,
      upperArm: 26,
      headRatio: 7.3,
    },
  },
  {
    id: 'female-model',
    name: '高挑秀场女模',
    tag: '176cm · 55kg',
    description: '修长腿部比例与舒展肩线，典型衣架子体型，适合测试衣长与袖长',
    measurements: {
      gender: 'female',
      height: 176,
      weight: 55,
      bust: 86,
      underbust: 74,
      waist: 62,
      hip: 91,
      shoulderWidth: 40.5,
      inseam: 84,
      armLength: 60,
      neck: 33,
      thigh: 50,
      calf: 33,
      upperArm: 24.5,
      headRatio: 8.0,
    },
  },
  {
    id: 'female-curvy',
    name: '丰满曲线 / 大码',
    tag: '166cm · 68kg',
    description: '丰腴沙漏曲线，重点展示胸围张力与腰臀贴合度模拟',
    measurements: {
      gender: 'female',
      height: 166,
      weight: 68,
      bust: 99,
      underbust: 84,
      waist: 78,
      hip: 106,
      shoulderWidth: 41,
      inseam: 75.5,
      armLength: 56,
      neck: 36,
      thigh: 61,
      calf: 38.5,
      upperArm: 31,
      headRatio: 7.3,
    },
  },
  {
    id: 'male-standard',
    name: '标准男性人台',
    tag: '178cm · 70kg',
    description: '常见男性 L 码标准体态（175/96A 附近），匀称挺拔',
    measurements: {
      gender: 'male',
      height: 178,
      weight: 70,
      bust: 96,
      underbust: 88,
      waist: 79,
      hip: 95,
      shoulderWidth: 45.5,
      inseam: 82,
      armLength: 61,
      neck: 38.5,
      thigh: 55,
      calf: 37,
      upperArm: 31,
      headRatio: 7.6,
    },
  },
  {
    id: 'male-athletic',
    name: '健美倒三角男',
    tag: '183cm · 84kg',
    description: '宽肩厚胸细腰，常遇到“胸肩紧绷而下摆空荡”的尺码难题',
    measurements: {
      gender: 'male',
      height: 183,
      weight: 84,
      bust: 109,
      underbust: 96,
      waist: 81,
      hip: 99,
      shoulderWidth: 50,
      inseam: 85,
      armLength: 63.5,
      neck: 41.5,
      thigh: 61,
      calf: 39.5,
      upperArm: 37.5,
      headRatio: 7.8,
    },
  },
  {
    id: 'male-plus',
    name: '微胖商务体型',
    tag: '174cm · 86kg',
    description: '腰腹偏圆润体型，直观检验衬衫与 T 恤腰腹松量与热力预警',
    measurements: {
      gender: 'male',
      height: 174,
      weight: 86,
      bust: 106,
      underbust: 100,
      waist: 98,
      hip: 105,
      shoulderWidth: 46.5,
      inseam: 78,
      armLength: 59.5,
      neck: 42,
      thigh: 62,
      calf: 40,
      upperArm: 35,
      headRatio: 7.3,
    },
  },
];

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

/**
 * Anthropometric regression model based on GB/T 10000 & fashion sizing standards.
 * Estimates coherent full-body dimensions from gender, height (cm), and weight (kg).
 */
export function estimateBodyFromHeightWeight(
  gender: Gender,
  height: number,
  weight: number
): BodyMeasurements {
  const hM = height / 100;
  const bmi = weight / (hM * hM);
  const bmiDelta = bmi - (gender === 'female' ? 19.5 : 22.0);

  if (gender === 'female') {
    const bust = clamp(round1(0.49 * height + 2.35 * bmiDelta + 3.5), 72, 130);
    const underbust = clamp(round1(bust - (11.0 + Math.max(0, bmiDelta) * 0.45)), 62, bust - 6);
    const waist = clamp(round1(0.365 * height + 2.75 * bmiDelta + 4.5), 53, 120);
    const hip = clamp(round1(0.53 * height + 2.45 * bmiDelta + 3.2), 78, 136);
    const shoulderWidth = clamp(round1(0.228 * height + 0.36 * bmiDelta + 0.8), 33, 50);
    const inseam = clamp(round1(0.462 * height - 0.12 * Math.max(0, bmiDelta)), 64, 96);
    const armLength = clamp(round1(0.335 * height), 48, 70);
    const neck = clamp(round1(0.195 * height + 0.55 * bmiDelta + 0.6), 29, 44);
    const thigh = clamp(round1(hip * 0.57 + 0.25 * bmiDelta), 42, 76);
    const calf = clamp(round1(0.198 * height + 0.72 * bmiDelta + 0.8), 27, 48);
    const upperArm = clamp(round1(0.148 * height + 0.85 * bmiDelta + 1.1), 21, 42);
    return {
      gender,
      height: round1(height),
      weight: round1(weight),
      bust,
      underbust,
      waist,
      hip,
      shoulderWidth,
      inseam,
      armLength,
      neck,
      thigh,
      calf,
      upperArm,
      headRatio: round1(clamp(7.1 + (height - 158) * 0.035, 6.8, 8.2)),
    };
  } else {
    const bust = clamp(round1(0.525 * height + 2.55 * bmiDelta + 2.5), 78, 135);
    const underbust = clamp(round1(bust - 7.5), 70, bust - 4);
    const waist = clamp(round1(0.435 * height + 3.15 * bmiDelta + 1.5), 62, 125);
    const hip = clamp(round1(0.525 * height + 2.15 * bmiDelta + 1.5), 80, 135);
    const shoulderWidth = clamp(round1(0.252 * height + 0.48 * bmiDelta + 0.6), 38, 56);
    const inseam = clamp(round1(0.46 * height - 0.1 * Math.max(0, bmiDelta)), 66, 98);
    const armLength = clamp(round1(0.343 * height), 50, 74);
    const neck = clamp(round1(0.212 * height + 0.68 * bmiDelta + 0.8), 33, 48);
    const thigh = clamp(round1(hip * 0.58 + 0.3 * bmiDelta), 45, 78);
    const calf = clamp(round1(0.205 * height + 0.68 * bmiDelta + 0.6), 29, 50);
    const upperArm = clamp(round1(0.168 * height + 0.92 * bmiDelta + 1.2), 24, 46);
    return {
      gender,
      height: round1(height),
      weight: round1(weight),
      bust,
      underbust,
      waist,
      hip,
      shoulderWidth,
      inseam,
      armLength,
      neck,
      thigh,
      calf,
      upperArm,
      headRatio: round1(clamp(7.3 + (height - 168) * 0.03, 6.9, 8.3)),
    };
  }
}

export function analyzeBodyMetrics(m: BodyMeasurements): BodyMetrics {
  const hM = m.height / 100;
  const bmi = round1(m.weight / (hM * hM));
  let bmiCategory = '标准体重';
  if (bmi < 18.5) bmiCategory = '偏瘦体型';
  else if (bmi < 24) bmiCategory = '标准健康';
  else if (m.gender === 'male' && m.bust - m.waist >= 18 && bmi < 28) bmiCategory = '健美精壮';
  else if (bmi < 28) bmiCategory = '微胖丰润';
  else bmiCategory = '大码体型';

  const whr = Math.round((m.waist / m.hip) * 100) / 100;
  // Approximate full shoulder circumference proxy compared to hip width
  const estHipWidth = m.hip / 2.82;
  const shr = Math.round((m.shoulderWidth / estHipWidth) * 100) / 100;

  const bustWaistDiff = round1(m.bust - m.waist);
  const hipWaistDiff = round1(m.hip - m.waist);

  let bodyShape = '匀称 H 型';
  let bodyShapeEn = 'Balanced Rectangle';
  let styleAdvice = '上下身比例协调，常规直筒、微廓形与收腰单品均可轻松驾驭。';

  if (m.gender === 'female') {
    if (m.hip - m.bust >= 6 && hipWaistDiff >= 20) {
      bodyShape = '经典梨形 (A型)';
      bodyShapeEn = 'Pear / Triangle';
      styleAdvice = '下身丰满腰线纤细，上衣可选正肩或微泡泡袖平衡肩胯比，下装优先 A 字高腰或直筒阔腿版型。';
    } else if (bustWaistDiff >= 17 && hipWaistDiff >= 20 && Math.abs(m.bust - m.hip) <= 7) {
      bodyShape = '沙漏曲线型 (X型)';
      bodyShapeEn = 'Hourglass';
      styleAdvice = '胸臀比例均衡且腰线分明，收腰剪裁与微弹针织最能凸显立体比例。';
    } else if (whr >= 0.83 || m.waist >= m.bust - 8) {
      bodyShape = '苹果圆润型 (O型)';
      bodyShapeEn = 'Apple / Oval';
      styleAdvice = '腰腹容积略大，建议选胸腰松量 +10cm 以上、直筒 H 型或 V 领微廓形上衣，避免腰部紧绷。';
    } else if (m.bust - m.hip >= 5 || shr >= 1.24) {
      bodyShape = '倒三角型 (V型)';
      bodyShapeEn = 'Inverted Triangle';
      styleAdvice = '肩背舒展有型，推荐自然落肩、插肩袖上衣与微阔下装营造视觉平衡。';
    }
  } else {
    if (m.bust - m.waist >= 18 && shr >= 1.32) {
      bodyShape = '健美倒三角 (V型)';
      bodyShapeEn = 'Athletic V-Taper';
      styleAdvice = '肩宽胸厚腰细，选购衬衫/T恤重点关注胸围与肩宽松量，优先修身立体剪裁避免腰部堆积。';
    } else if (whr >= 0.94 || m.waist >= m.bust - 6) {
      bodyShape = '圆润宽厚型 (O型)';
      bodyShapeEn = 'Broad Oval';
      styleAdvice = '腰腹需要留足松量（建议腰围松量 +10~14cm），推荐硬挺面料与标准直筒版型。';
    } else if (bmi < 19.5) {
      bodyShape = '修长清瘦型 (I型)';
      bodyShapeEn = 'Lean Column';
      styleAdvice = '身材修长纤细，可适当选落肩或挺括廓形增强肩胸量感，注意衣长与袖长不要过短。';
    } else {
      bodyShape = '标准匀称型 (H型)';
      bodyShapeEn = 'Standard Athletic';
      styleAdvice = '骨架匀称标准，常规合身或微宽松版型皆可贴合呈现。';
    }
  }

  return {
    bmi,
    bmiCategory,
    whr,
    shr,
    bustWaistDiff,
    hipWaistDiff,
    bodyShape,
    bodyShapeEn,
    styleAdvice,
  };
}

/**
 * Local smart parser for pasted Chinese/English measurement notes or CSV/JSON text.
 * Example: "女 身高166 体重52 胸围86 腰围64 臀围92 肩宽38 腿长76"
 */
export function parseBodyMeasurementText(
  rawText: string,
  current: BodyMeasurements
): { updated: Partial<BodyMeasurements>; matchedFields: string[] } {
  const text = rawText.trim();
  const updated: Partial<BodyMeasurements> = {};
  const matchedFields: string[] = [];

  if (!text) return { updated, matchedFields };

  // Try JSON directly first
  if (text.startsWith('{')) {
    try {
      const obj = JSON.parse(text) as Record<string, unknown>;
      const numKeys: (keyof BodyMeasurements)[] = [
        'height', 'weight', 'bust', 'underbust', 'waist', 'hip',
        'shoulderWidth', 'inseam', 'armLength', 'neck', 'thigh', 'calf', 'upperArm', 'headRatio',
      ];
      if (obj.gender === 'female' || obj.gender === 'male') {
        updated.gender = obj.gender;
        matchedFields.push('性别');
      }
      for (const key of numKeys) {
        if (typeof obj[key] === 'number' && Number.isFinite(obj[key])) {
          (updated as Record<string, number>)[key] = obj[key] as number;
          matchedFields.push(key);
        }
      }
      if (matchedFields.length > 0) return { updated, matchedFields };
    } catch {
      // Fall through to regex parser
    }
  }

  // Detect gender keywords
  if (/(^|[\s,，;；])(女|女性|female|woman|girl)/i.test(text)) {
    updated.gender = 'female';
    matchedFields.push('性别');
  } else if (/(^|[\s,，;；])(男|男性|male|man|boy)/i.test(text)) {
    updated.gender = 'male';
    matchedFields.push('性别');
  }

  // Support shorthand "三围 86/64/92" or "86-64-92"
  const bwhMatch = text.match(/(?:三围\s*[:：]?\s*)?(\d{2,3}(?:\.\d)?)\s*[/\-—]\s*(\d{2,3}(?:\.\d)?)\s*[/\-—]\s*(\d{2,3}(?:\.\d)?)/);
  if (bwhMatch) {
    const b = parseFloat(bwhMatch[1]);
    const w = parseFloat(bwhMatch[2]);
    const h = parseFloat(bwhMatch[3]);
    if (b >= 68 && b <= 135 && w >= 50 && w <= 125 && h >= 74 && h <= 140) {
      updated.bust = b;
      updated.waist = w;
      updated.hip = h;
      matchedFields.push('胸围', '腰围', '臀围');
    }
  }

  const patterns: { key: keyof BodyMeasurements; label: string; regex: RegExp; min: number; max: number }[] = [
    { key: 'height', label: '身高', regex: /(?:身高|height)\s*[:：=]?\s*(\d{3}(?:\.\d)?)/i, min: 145, max: 205 },
    { key: 'weight', label: '体重', regex: /(?:体重|weight)\s*[:：=]?\s*(\d{2,3}(?:\.\d)?)/i, min: 35, max: 130 },
    { key: 'underbust', label: '下胸围', regex: /(?:下胸围|underbust)\s*[:：=]?\s*(\d{2,3}(?:\.\d)?)/i, min: 58, max: 125 },
    { key: 'bust', label: '胸围', regex: /(?:(?<!下)胸围|上胸围|bust|chest)\s*[:：=]?\s*(\d{2,3}(?:\.\d)?)/i, min: 68, max: 135 },
    { key: 'waist', label: '腰围', regex: /(?:腰围|waist)\s*[:：=]?\s*(\d{2,3}(?:\.\d)?)/i, min: 50, max: 125 },
    { key: 'hip', label: '臀围', regex: /(?:臀围|hip)\s*[:：=]?\s*(\d{2,3}(?:\.\d)?)/i, min: 74, max: 140 },
    { key: 'shoulderWidth', label: '肩宽', regex: /(?:肩宽|shoulder(?:\s*width)?)\s*[:：=]?\s*(\d{2}(?:\.\d)?)/i, min: 32, max: 58 },
    { key: 'inseam', label: '腿长/裆高', regex: /(?:腿内长|腿长|裆高|股下|inseam)\s*[:：=]?\s*(\d{2,3}(?:\.\d)?)/i, min: 62, max: 100 },
    { key: 'armLength', label: '臂长', regex: /(?:臂长|袖长|arm(?:\s*length)?)\s*[:：=]?\s*(\d{2}(?:\.\d)?)/i, min: 45, max: 75 },
    { key: 'neck', label: '颈围', regex: /(?:颈围|领围|neck)\s*[:：=]?\s*(\d{2}(?:\.\d)?)/i, min: 28, max: 48 },
    { key: 'thigh', label: '大腿围', regex: /(?:大腿围|大腿|thigh)\s*[:：=]?\s*(\d{2}(?:\.\d)?)/i, min: 40, max: 80 },
    { key: 'calf', label: '小腿围', regex: /(?:小腿围|小腿|calf)\s*[:：=]?\s*(\d{2}(?:\.\d)?)/i, min: 26, max: 52 },
    { key: 'upperArm', label: '上臂围', regex: /(?:上臂围|大臂围|臂围|upper\s*arm)\s*[:：=]?\s*(\d{2}(?:\.\d)?)/i, min: 20, max: 46 },
  ];

  for (const p of patterns) {
    const m = text.match(p.regex);
    if (m) {
      const val = parseFloat(m[1]);
      if (Number.isFinite(val) && val >= p.min && val <= p.max) {
        (updated as Record<string, number>)[p.key] = round1(val);
        if (!matchedFields.includes(p.label)) matchedFields.push(p.label);
      }
    }
  }

  // If height/weight changed but underbust wasn't specified while bust was, keep underbust consistent
  const nextBust = updated.bust ?? current.bust;
  if (updated.bust !== undefined && updated.underbust === undefined) {
    const gap = (updated.gender ?? current.gender) === 'female' ? 11.5 : 7.5;
    updated.underbust = clamp(round1(nextBust - gap), 58, nextBust - 4);
  }

  return { updated, matchedFields };
}
