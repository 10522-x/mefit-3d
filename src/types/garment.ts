export type GarmentCategory = 'tshirt' | 'sweatshirt' | 'dress' | 'trousers';
export type StandardSize = 'XS' | 'S' | 'M' | 'L' | 'XL' | 'XXL';
export type FabricType = 'cotton' | 'knit' | 'denim' | 'silk';

export interface GarmentMeasurements {
  category: GarmentCategory;
  sizeLabel: string;
  // Upper / Dress measurements (cm)
  length: number;        // 衣长 / 裙长 / 裤长
  chest: number;         // 衣服胸围 (整圈平铺*2)
  waist: number;         // 衣服腰围 (整圈)
  hip: number;           // 衣服臀围 / 下摆围 (整圈)
  shoulderWidth: number; // 衣服肩宽
  sleeveLength: number;  // 袖长
  cuff: number;          // 袖口围
  neckWidth: number;     // 领口宽
  // Trousers specific
  thigh: number;         // 裤大腿围
  hemWidth: number;      // 裤脚围 / 下摆围
  rise: number;          // 前立裆深
}

export interface PatternPoint2D {
  x: number; // cm
  y: number; // cm
}

export interface SeamSegment2D {
  seamId: string;
  label: string;
  color: string;
  points: PatternPoint2D[];
}

export interface DimensionAnnotation2D {
  label: string;
  valueCm: number;
  from: PatternPoint2D;
  to: PatternPoint2D;
  offset?: number;
}

export interface PatternPiece2D {
  id: string;
  name: string;
  shortName: string;
  role: 'front' | 'back' | 'sleeveL' | 'sleeveR' | 'legFL' | 'legFR' | 'legBL' | 'legBR';
  /** Closed outline polygon in cm (piece local coords) */
  outline: PatternPoint2D[];
  /** Placement offset on 2D CAD board in cm */
  boardOffset: PatternPoint2D;
  /** Color-coded seam edges along this piece */
  seams: SeamSegment2D[];
  /** Grainline arrow start/end in local cm */
  grainline: [PatternPoint2D, PatternPoint2D];
  /** Fold / dart / pleat helper lines */
  internalLines?: [PatternPoint2D, PatternPoint2D][];
  /** Key dimension annotations */
  annotations: DimensionAnnotation2D[];
  widthCm: number;
  heightCm: number;
}

export interface PatternBlueprint {
  category: GarmentCategory;
  pieces: PatternPiece2D[];
  boardWidthCm: number;
  boardHeightCm: number;
  seamLegend: { id: string; label: string; color: string }[];
  totalFabricAreaSqM: number;
}

export type FitZoneStatus = 'tight' | 'snug' | 'ideal' | 'relaxed' | 'loose';

export interface FitZoneReport {
  id: string;
  label: string;
  bodyCm: number;
  garmentCm: number;
  easeCm: number;
  idealRange: [number, number];
  status: FitZoneStatus;
  verdict: string;
}

export interface FitAnalysisReport {
  overallScore: number; // 0 - 100
  summaryVerdict: string;
  recommendedSize: StandardSize;
  zones: FitZoneReport[];
  lengthNote: string;
  shoulderNote: string;
}
