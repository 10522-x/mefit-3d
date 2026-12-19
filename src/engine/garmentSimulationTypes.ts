import * as THREE from 'three';

export interface LiveClothPiece {
  id: string;
  role: 'primary' | 'companion';
  geometry: THREE.BufferGeometry;
  trimGeometry: THREE.BufferGeometry | null;
  colorHex: string;
  map?: THREE.Texture | null;
  normalMap?: THREE.Texture | null;
  aoMap?: THREE.Texture | null;
  stepPhysics: (dt: number, timeSec: number, breezeEnabled: boolean) => void;
  triggerDrop: () => void;
  setHeatmapEnabled: (enabled: boolean) => void;
  dispose: () => void;
}

export interface LiveOutfitSimulation {
  pieces: LiveClothPiece[];
  footwearGeometry: THREE.BufferGeometry;
  footwearMap?: THREE.Texture | null;
  stepAll: (dt: number, timeSec: number, breezeEnabled: boolean) => void;
  triggerDrop: () => void;
  setHeatmapEnabled: (enabled: boolean) => void;
  dispose: () => void;
}
