export type Gender = 'female' | 'male';

export type StudioTheme = 'atelier' | 'obsidian';
export type BodyMaterialMode = 'skin' | 'linen' | 'clay' | 'wireframe' | 'contour';
export type SkinTone = 'porcelain' | 'natural' | 'warm' | 'bronze';
export type HairStyle = 'long' | 'bob' | 'short' | 'none';
export type BodyPose = 'natural' | 'standing' | 'apose';
export type CameraPreset = 'threeQuarter' | 'front' | 'side' | 'back' | 'bust';

export interface BodyMeasurements {
  gender: Gender;
  height: number;        // 身高 (cm)
  weight: number;        // 体重 (kg)
  bust: number;          // 胸围 (cm)
  underbust: number;     // 下胸围 (cm)
  waist: number;         // 腰围 (cm)
  hip: number;           // 臀围 (cm)
  shoulderWidth: number; // 肩宽 (cm)
  inseam: number;        // 腿内长/裆高 (cm)
  armLength: number;     // 臂长 (cm)
  neck: number;          // 颈围 (cm)
  thigh: number;         // 大腿围 (cm)
  calf: number;          // 小腿围 (cm)
  upperArm: number;      // 上臂围 (cm)
  headRatio: number;     // 头身比 (例如 7.4)
}

export interface BodyPreset {
  id: string;
  name: string;
  tag: string;
  description: string;
  measurements: BodyMeasurements;
}

export interface BodyMetrics {
  bmi: number;
  bmiCategory: string;
  whr: number;               // 腰臀比 Waist-to-Hip
  shr: number;               // 肩臀比 Shoulder-to-Hip
  bustWaistDiff: number;
  hipWaistDiff: number;
  bodyShape: string;
  bodyShapeEn: string;
  styleAdvice: string;
}

export interface MeasurementVerification {
  id: string;
  label: string;
  targetCm: number;
  actualCm: number;
  errorCm: number;
  color: string;
  yMeters: number;
  /** 3D points forming the convex-hull tape measure ring [x, y, z] in meters */
  ringPoints: [number, number, number][];
}

export interface CrossSectionSlice {
  id: 'bust' | 'waist' | 'hip';
  label: string;
  color: string;
  yMeters: number;
  circumferenceCm: number;
  widthCm: number;
  depthCm: number;
  /** 2D points [xCm, zCm] around slice */
  points2D: [number, number][];
  /** Convex hull tape outline [xCm, zCm] */
  hull2D: [number, number][];
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface ArmSkeleton {
  side: 1 | -1; // +1 = Left (+X), -1 = Right (-X)
  shoulder: Vec3;
  elbow: Vec3;
  wrist: Vec3;
  handEnd: Vec3;
  upperArmRadius: number;
  elbowRadius: number;
  forearmRadius: number;
  wristRadius: number;
}

export interface LegSkeleton {
  side: 1 | -1;
  crotchY: number;
  kneeY: number;
  ankleY: number;
  centerX: (y: number) => number;
  centerZ: (y: number) => number;
  radiusAtY: (y: number, theta: number) => number;
  circumferenceAtY: (y: number) => number;
}

export interface BodyLandmarks {
  height: number;
  yAnkle: number;
  yCalf: number;
  yKnee: number;
  yMidThigh: number;
  yCrotch: number;
  yGluteFold: number;
  yFullHip: number;
  yHighHip: number;
  yWaist: number;
  yUnderbust: number;
  yBust: number;
  yArmpit: number;
  yShoulder: number;
  yNeckBase: number;
  yNeckMid: number;
  yChin: number;
  yCrown: number;
  halfShoulderWidth: number;
  neckRadius: number;
  leftArm: ArmSkeleton;
  rightArm: ArmSkeleton;
  leftLeg: LegSkeleton;
  rightLeg: LegSkeleton;
}

export interface TorsoSliceSample {
  y: number;
  centerZ: number;
  halfWidth: number;
  frontDepth: number;
  backDepth: number;
  circumferenceMeters: number;
  /** Sample surface point (x, z) at angle theta (0=+X, PI/2=+Z front, PI=-X, 3PI/2=-Z back) */
  pointAt: (theta: number) => [number, number];
  /** Sample convex hull radial point (x, z) for taut cloth bridging across hollows */
  hullPointAt: (theta: number) => [number, number];
}
