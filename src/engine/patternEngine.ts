import {
  GarmentMeasurements,
  PatternBlueprint,
  PatternPiece2D,
  PatternPoint2D,
  SeamSegment2D,
} from '../types/garment';

const SEAM_COLORS = {
  shoulder: '#dc2626',  // Atelier Crimson - 肩缝
  side: '#0284c7',      // Drafting Cobalt - 侧缝
  armhole: '#059669',   // Forest Emerald - 袖窿缝
  underarm: '#7c3aed',  // Deep Violet - 袖底缝
  inseam: '#059669',    // Forest Emerald - 内裆缝
  crotch: '#dc2626',    // Atelier Crimson - 立裆缝
  waist: '#d97706',     // Ochre Amber - 腰头缝
};

function cubicBezierPts(
  p0: PatternPoint2D,
  p1: PatternPoint2D,
  p2: PatternPoint2D,
  p3: PatternPoint2D,
  steps = 12
): PatternPoint2D[] {
  const pts: PatternPoint2D[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const mt = 1 - t;
    const x =
      mt * mt * mt * p0.x +
      3 * mt * mt * t * p1.x +
      3 * mt * t * t * p2.x +
      t * t * t * p3.x;
    const y =
      mt * mt * mt * p0.y +
      3 * mt * mt * t * p1.y +
      3 * mt * t * t * p2.y +
      t * t * t * p3.y;
    pts.push({ x, y });
  }
  return pts;
}

function polygonAreaCm2(pts: PatternPoint2D[]): number {
  let area = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    area += a.x * b.y - b.x * a.y;
  }
  return Math.abs(area) * 0.5;
}

/**
 * Generates authentic 2D CAD sewing pattern pieces (in centimeters)
 * with color-coded seam correspondences, grainlines, and dimension annotations.
 */
export function generateSewingPattern(g: GarmentMeasurements): PatternBlueprint {
  if (g.category === 'trousers') {
    return generateTrousersPattern(g);
  }
  return generateUpperOrDressPattern(g);
}

function generateUpperOrDressPattern(g: GarmentMeasurements): PatternBlueprint {
  const isDress = g.category === 'dress';
  const len = g.length;
  const halfChest = g.chest / 2;
  const halfWaist = (isDress ? g.waist : g.waist) / 2;
  const halfHem = (isDress ? g.hemWidth : g.hemWidth) / 2;
  const shW = g.shoulderWidth;
  const neckW = Math.min(g.neckWidth, shW * 0.48);

  const shoulderDrop = 2.6;
  const frontNeckDrop = isDress ? 9.5 : 8.0;
  const backNeckDrop = 2.4;
  const armholeDepth = Math.min(len * 0.42, Math.max(18.5, g.chest * 0.215));
  const waistY = isDress ? Math.min(len * 0.46, 40) : len * 0.62;

  const buildBodicePiece = (isFront: boolean): PatternPiece2D => {
    const cx = Math.max(halfChest, halfHem, shW) / 2 + 4;
    const neckDrop = isFront ? frontNeckDrop : backNeckDrop;

    // Key points (y = 0 at top high-point-shoulder, y = len at bottom hem)
    const neckL: PatternPoint2D = { x: cx - neckW / 2, y: 0 };
    const neckR: PatternPoint2D = { x: cx + neckW / 2, y: 0 };
    const shL: PatternPoint2D = { x: cx - shW / 2, y: shoulderDrop };
    const shR: PatternPoint2D = { x: cx + shW / 2, y: shoulderDrop };

    const armL: PatternPoint2D = { x: cx - halfChest / 2, y: armholeDepth };
    const armR: PatternPoint2D = { x: cx + halfChest / 2, y: armholeDepth };

    const waistL: PatternPoint2D = { x: cx - halfWaist / 2, y: waistY };
    const waistR: PatternPoint2D = { x: cx + halfWaist / 2, y: waistY };

    const hemL: PatternPoint2D = { x: cx - halfHem / 2, y: len };
    const hemR: PatternPoint2D = { x: cx + halfHem / 2, y: len };

    // Curves
    const neckCurve = cubicBezierPts(
      neckL,
      { x: cx - neckW * 0.28, y: neckDrop },
      { x: cx + neckW * 0.28, y: neckDrop },
      neckR,
      14
    );

    const armholeR = cubicBezierPts(
      shR,
      { x: shR.x - (isFront ? 2.2 : 1.0), y: armholeDepth * 0.58 },
      { x: armR.x - 1.5, y: armholeDepth * 0.96 },
      armR,
      14
    );

    const sideR = isDress
      ? [
          ...cubicBezierPts(
            armR,
            { x: armR.x, y: (armholeDepth + waistY) * 0.52 },
            { x: waistR.x, y: waistY - 5 },
            waistR,
            8
          ),
          ...cubicBezierPts(
            waistR,
            { x: waistR.x + (halfHem - halfWaist) * 0.16, y: waistY + (len - waistY) * 0.35 },
            { x: hemR.x - (halfHem - halfWaist) * 0.05, y: len - 10 },
            hemR,
            10
          ).slice(1),
        ]
      : [armR, waistR, hemR];

    const hemCurve = cubicBezierPts(
      hemR,
      { x: cx + halfHem * 0.22, y: len + (isDress ? 2.0 : 0.6) },
      { x: cx - halfHem * 0.22, y: len + (isDress ? 2.0 : 0.6) },
      hemL,
      10
    );

    const sideL = sideR.map((p) => ({ x: 2 * cx - p.x, y: p.y })).reverse();
    const armholeL = armholeR.map((p) => ({ x: 2 * cx - p.x, y: p.y })).reverse();

    const outline: PatternPoint2D[] = [
      ...neckCurve,
      shR,
      ...armholeR.slice(1),
      ...sideR.slice(1),
      ...hemCurve.slice(1),
      ...sideL.slice(1),
      ...armholeL.slice(1),
      neckL,
    ];

    const seams: SeamSegment2D[] = [
      { seamId: 'shoulder-L', label: '左肩缝', color: SEAM_COLORS.shoulder, points: [shL, neckL] },
      { seamId: 'shoulder-R', label: '右肩缝', color: SEAM_COLORS.shoulder, points: [neckR, shR] },
      { seamId: 'armhole-R', label: '右袖窿', color: SEAM_COLORS.armhole, points: armholeR },
      { seamId: 'armhole-L', label: '左袖窿', color: SEAM_COLORS.armhole, points: armholeL },
      { seamId: 'side-R', label: '右侧缝', color: SEAM_COLORS.side, points: sideR },
      { seamId: 'side-L', label: '左侧缝', color: SEAM_COLORS.side, points: sideL },
    ];

    const internalLines: [PatternPoint2D, PatternPoint2D][] = [
      [{ x: armL.x + 2, y: armholeDepth }, { x: armR.x - 2, y: armholeDepth }],
    ];
    if (isDress) {
      internalLines.push([{ x: waistL.x + 1.5, y: waistY }, { x: waistR.x - 1.5, y: waistY }]);
    }

    const totalW = Math.max(halfChest, halfHem, shW) + 8;
    return {
      id: isFront ? 'front' : 'back',
      name: isFront ? '前片 Front' : '后片 Back',
      shortName: isFront ? '前片' : '后片',
      role: isFront ? 'front' : 'back',
      outline,
      boardOffset: { x: 0, y: 0 },
      seams,
      grainline: [
        { x: cx, y: neckDrop + 7 },
        { x: cx, y: len - 8 },
      ],
      internalLines,
      annotations: [
        {
          label: '半胸宽',
          valueCm: Math.round(halfChest * 10) / 10,
          from: armL,
          to: armR,
          offset: 0,
        },
        {
          label: isDress ? '裙长' : '衣长',
          valueCm: Math.round(len * 10) / 10,
          from: { x: cx + Math.max(halfChest, halfHem) / 2 + 2.5, y: 0 },
          to: { x: cx + Math.max(halfChest, halfHem) / 2 + 2.5, y: len },
        },
      ],
      widthCm: totalW,
      heightCm: len + 4,
    };
  };

  const buildSleevePiece = (isLeft: boolean): PatternPiece2D => {
    const slLen = Math.max(12, g.sleeveLength);
    const bicepW = Math.max(g.cuff + 4, g.chest * 0.365);
    const cuffW = g.cuff;
    const capH = Math.min(slLen * 0.58, Math.max(10.5, bicepW * 0.36));
    const cx = bicepW / 2 + 3;

    const topApex: PatternPoint2D = { x: cx, y: 0 };
    const capL: PatternPoint2D = { x: cx - bicepW / 2, y: capH };
    const capR: PatternPoint2D = { x: cx + bicepW / 2, y: capH };
    const cuffL: PatternPoint2D = { x: cx - cuffW / 2, y: slLen };
    const cuffR: PatternPoint2D = { x: cx + cuffW / 2, y: slLen };

    // Classic sinusoidal S-curve sleeve cap (袖山弧线)
    const capCurveL = cubicBezierPts(
      capL,
      { x: cx - bicepW * 0.34, y: capH * 0.86 },
      { x: cx - bicepW * 0.22, y: capH * 0.04 },
      topApex,
      14
    );
    const capCurveR = cubicBezierPts(
      topApex,
      { x: cx + bicepW * 0.22, y: capH * 0.04 },
      { x: cx + bicepW * 0.34, y: capH * 0.86 },
      capR,
      14
    );
    const fullCap = [...capCurveL, ...capCurveR.slice(1)];

    const outline: PatternPoint2D[] = [...fullCap, cuffR, cuffL, capL];
    const seams: SeamSegment2D[] = [
      {
        seamId: isLeft ? 'armhole-L' : 'armhole-R',
        label: '袖山 ↔ 袖窿',
        color: SEAM_COLORS.armhole,
        points: fullCap,
      },
      {
        seamId: isLeft ? 'underarm-L1' : 'underarm-R1',
        label: '袖底缝',
        color: SEAM_COLORS.underarm,
        points: [capR, cuffR],
      },
      {
        seamId: isLeft ? 'underarm-L2' : 'underarm-R2',
        label: '袖底缝',
        color: SEAM_COLORS.underarm,
        points: [cuffL, capL],
      },
    ];

    return {
      id: isLeft ? 'sleeveL' : 'sleeveR',
      name: isLeft ? '左袖片 Sleeve L' : '右袖片 Sleeve R',
      shortName: isLeft ? '左袖' : '右袖',
      role: isLeft ? 'sleeveL' : 'sleeveR',
      outline,
      boardOffset: { x: 0, y: 0 },
      seams,
      grainline: [
        { x: cx, y: capH * 0.45 },
        { x: cx, y: slLen - 3 },
      ],
      internalLines: [[capL, capR]],
      annotations: [
        {
          label: '袖长',
          valueCm: Math.round(slLen * 10) / 10,
          from: { x: cx + bicepW / 2 + 3.2, y: 0 },
          to: { x: cx + bicepW / 2 + 3.2, y: slLen },
        },
        {
          label: '袖口',
          valueCm: Math.round(cuffW * 10) / 10,
          from: { x: cuffL.x, y: slLen + 2.2 },
          to: { x: cuffR.x, y: slLen + 2.2 },
        },
      ],
      widthCm: bicepW + 14,
      heightCm: slLen + 7,
    };
  };

  const front = buildBodicePiece(true);
  const back = buildBodicePiece(false);
  const sleeveL = buildSleevePiece(true);
  const sleeveR = buildSleevePiece(false);

  // Arrange neatly on 2D CAD drafting board (Front & Back on top row, Sleeves below!)
  const gap = 8;
  front.boardOffset = { x: 4, y: 4 };
  back.boardOffset = { x: 4 + front.widthCm + gap, y: 4 };
  const row2Y = 4 + Math.max(front.heightCm, back.heightCm) + 10;
  sleeveL.boardOffset = { x: 6, y: row2Y };
  sleeveR.boardOffset = { x: 6 + sleeveL.widthCm + gap + 4, y: row2Y };

  const pieces = [front, back, sleeveL, sleeveR];
  const boardWidthCm = Math.max(
    back.boardOffset.x + back.widthCm + 15,
    sleeveR.boardOffset.x + sleeveR.widthCm + 12
  );
  const boardHeightCm = row2Y + Math.max(sleeveL.heightCm, sleeveR.heightCm) + 6;
  const totalFabricAreaSqM =
    Math.round(
      (pieces.reduce((acc, p) => acc + polygonAreaCm2(p.outline), 0) / 10000) * 100
    ) / 100;

  return {
    category: g.category,
    pieces,
    boardWidthCm,
    boardHeightCm,
    seamLegend: [
      { id: 'shoulder', label: '肩缝 (前↔后)', color: SEAM_COLORS.shoulder },
      { id: 'side', label: '侧缝 (前↔后)', color: SEAM_COLORS.side },
      { id: 'armhole', label: '袖窿缝 (身↔袖山)', color: SEAM_COLORS.armhole },
      { id: 'underarm', label: '袖底缝 (袖片合拢)', color: SEAM_COLORS.underarm },
    ],
    totalFabricAreaSqM,
  };
}

function generateTrousersPattern(g: GarmentMeasurements): PatternBlueprint {
  const len = g.length;
  const rise = Math.min(len * 0.36, Math.max(24, g.rise));
  const kneeY = rise + (len - rise) * 0.46;

  // Front leg gets ~47% of circumference, Back leg gets ~53% (authentic trouser drafting!)
  const makeLegPiece = (isFront: boolean, side: 'L' | 'R'): PatternPiece2D => {
    const share = isFront ? 0.47 : 0.53;
    const wWaist = (g.waist / 2) * share;
    const wHip = (g.hip / 2) * share;
    const wThigh = g.thigh * share;
    const wHem = g.hemWidth * share;
    const crotchExt = isFront ? wHip * 0.19 : wHip * 0.34;
    const backRiseLift = isFront ? 0 : 2.8;

    const totalW = wThigh + 6;
    const cx = totalW / 2;

    // Orient inseam to the RIGHT for 'L', mirror for 'R'
    const dir = side === 'L' ? 1 : -1;
    const xOutWaist = cx - dir * (wWaist * 0.52);
    const xInWaist = cx + dir * (wWaist * 0.48);
    const xOutHip = cx - dir * (wHip * 0.52);
    const xInHip = cx + dir * (wHip * 0.48);
    const xInCrotch = xInHip + dir * crotchExt;
    const xOutKnee = cx - dir * ((wThigh * 0.44 + wHem * 0.5) * 0.52);
    const xInKnee = cx + dir * ((wThigh * 0.44 + wHem * 0.5) * 0.48);
    const xOutHem = cx - dir * (wHem * 0.5);
    const xInHem = cx + dir * (wHem * 0.5);

    const pWaistOut: PatternPoint2D = { x: xOutWaist, y: 3 };
    const pWaistIn: PatternPoint2D = { x: xInWaist, y: 3 - backRiseLift };
    const pHipOut: PatternPoint2D = { x: xOutHip, y: rise * 0.68 };
    const pCrotchTip: PatternPoint2D = { x: xInCrotch, y: rise };
    const pKneeOut: PatternPoint2D = { x: xOutKnee, y: kneeY };
    const pKneeIn: PatternPoint2D = { x: xInKnee, y: kneeY };
    const pHemOut: PatternPoint2D = { x: xOutHem, y: len };
    const pHemIn: PatternPoint2D = { x: xInHem, y: len };

    // J-shaped crotch curve (立裆弧线)
    const crotchCurve = cubicBezierPts(
      pWaistIn,
      { x: xInHip - dir * 0.5, y: rise * 0.65 },
      { x: xInHip + dir * crotchExt * 0.32, y: rise * 0.98 },
      pCrotchTip,
      12
    );

    const inseamCurve = cubicBezierPts(
      pCrotchTip,
      { x: (xInCrotch + xInKnee) * 0.5 - dir * 1.2, y: (rise + kneeY) * 0.45 },
      pKneeIn,
      pHemIn,
      12
    );

    const outseamCurve = [
      ...cubicBezierPts(
        pHemOut,
        pKneeOut,
        { x: xOutHip - dir * 0.8, y: (rise + kneeY) * 0.45 },
        pHipOut,
        10
      ),
      ...cubicBezierPts(
        pHipOut,
        { x: xOutHip - dir * 0.6, y: rise * 0.35 },
        pWaistOut,
        pWaistOut,
        6
      ).slice(1),
    ];

    const outline: PatternPoint2D[] = [
      pWaistOut,
      pWaistIn,
      ...crotchCurve.slice(1),
      ...inseamCurve.slice(1),
      pHemOut,
      ...outseamCurve.slice(1),
    ];

    const seams: SeamSegment2D[] = [
      { seamId: 'waist', label: '腰头缝', color: SEAM_COLORS.waist, points: [pWaistOut, pWaistIn] },
      { seamId: isFront ? 'crotch-F' : 'crotch-B', label: '立裆缝', color: SEAM_COLORS.crotch, points: crotchCurve },
      { seamId: `inseam-${side}`, label: '内裆缝', color: SEAM_COLORS.inseam, points: inseamCurve },
      { seamId: `side-${side}`, label: '侧缝', color: SEAM_COLORS.side, points: outseamCurve },
    ];

    const role = isFront
      ? side === 'L'
        ? 'legFL'
        : 'legFR'
      : side === 'L'
        ? 'legBL'
        : 'legBR';

    return {
      id: role,
      name: `${isFront ? '前片' : '后片'} (${side === 'L' ? '左腿' : '右腿'})`,
      shortName: `${isFront ? '前' : '后'}${side === 'L' ? '左' : '右'}`,
      role,
      outline,
      boardOffset: { x: 0, y: 0 },
      seams,
      grainline: [
        { x: cx, y: rise * 0.5 },
        { x: cx, y: len - 8 },
      ],
      internalLines: [[pHipOut, { x: xInHip, y: rise * 0.68 }]],
      annotations: [
        {
          label: '裤长',
          valueCm: Math.round(len * 10) / 10,
          from: { x: cx + totalW * 0.48, y: 3 },
          to: { x: cx + totalW * 0.48, y: len },
        },
      ],
      widthCm: totalW + 4,
      heightCm: len + 6,
    };
  };

  const legFL = makeLegPiece(true, 'L');
  const legFR = makeLegPiece(true, 'R');
  const legBL = makeLegPiece(false, 'L');
  const legBR = makeLegPiece(false, 'R');

  const gap = 6;
  legFL.boardOffset = { x: 4, y: 4 };
  legFR.boardOffset = { x: 4 + legFL.widthCm + gap, y: 4 };
  legBL.boardOffset = { x: legFR.boardOffset.x + legFR.widthCm + gap + 2, y: 4 };
  legBR.boardOffset = { x: legBL.boardOffset.x + legBL.widthCm + gap, y: 4 };

  const pieces = [legFL, legFR, legBL, legBR];
  const boardWidthCm = legBR.boardOffset.x + legBR.widthCm + 14;
  const boardHeightCm = legBL.heightCm + 8;
  const totalFabricAreaSqM =
    Math.round(
      (pieces.reduce((acc, p) => acc + polygonAreaCm2(p.outline), 0) / 10000) * 100
    ) / 100;

  return {
    category: 'trousers',
    pieces,
    boardWidthCm,
    boardHeightCm,
    seamLegend: [
      { id: 'crotch', label: '立裆缝 (左↔右)', color: SEAM_COLORS.crotch },
      { id: 'side', label: '外侧缝 (前↔后)', color: SEAM_COLORS.side },
      { id: 'inseam', label: '内裆缝 (前↔后)', color: SEAM_COLORS.inseam },
      { id: 'waist', label: '腰头缝合线', color: SEAM_COLORS.waist },
    ],
    totalFabricAreaSqM,
  };
}
