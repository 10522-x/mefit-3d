import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  BodyMaterialMode,
  CameraPreset,
  Gender,
  SkinTone,
  StudioTheme,
} from '../types/body';
import { FabricType } from '../types/garment';
import { RealisticBody } from '../engine/realisticBodyEngine';
import { LiveOutfitSimulation } from '../engine/garmentSimulationTypes';
import { FABRIC_TYPES } from '../engine/garmentPresets';
import {
  getMBLabTextureSet,
  MBLabTextureSet,
  SKIN_TONE_PALETTE,
} from '../engine/skinTextureComposer';
import {
  getHairTextures,
  getProceduralFabricTextures,
} from '../engine/fabricTextures';
import { loadGarmentPhotoTexture } from '../engine/garmentPhotoTexture';
import {
  buildCC0HairGeometry,
  CC0AssetPack,
} from '../engine/cc0GarmentEngine';
import { HairStyle } from '../types/body';

interface ProjectedTag {
  id: string;
  label: string;
  value: string;
  color: string;
  x: number;
  y: number;
  visible: boolean;
}

interface Viewport3DProps {
  theme: StudioTheme;
  gender: Gender;
  hairStyle: HairStyle;
  cc0Pack: CC0AssetPack | null;
  body: RealisticBody;
  outfit: LiveOutfitSimulation | null;
  showOutfit: boolean;
  breezeEnabled: boolean;
  showHeatmap: boolean;
  showTapeRings: boolean;
  showRuler: boolean;
  materialMode: BodyMaterialMode;
  skinTone: SkinTone;
  fabricColor: string;
  fabricType: FabricType;
  garmentPhotoUrl: string | null;
  removePhotoBackground: boolean;
  photoBackgroundTolerance: number;
  cameraPreset: CameraPreset;
  cameraTrigger: number;
  autoRotate: boolean;
  zenMode: boolean;
  snapshotTrigger: number;
}

function createAtelierLinenTexture(): THREE.CanvasTexture {
  const w = 512;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#dfd5c3';
  ctx.fillRect(0, 0, w, h);
  for (let y = 0; y < h; y += 2) {
    ctx.fillStyle = y % 4 === 0 ? 'rgba(130,115,92,0.065)' : 'rgba(255,252,244,0.05)';
    ctx.fillRect(0, y, w, 1);
  }
  for (let x = 0; x < w; x += 3) {
    ctx.fillStyle = x % 6 === 0 ? 'rgba(120,104,82,0.055)' : 'rgba(255,252,244,0.04)';
    ctx.fillRect(x, 0, 1, h);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  return tex;
}

function createContourTexture(isLight: boolean): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = isLight ? '#ece7de' : '#23262e';
  ctx.fillRect(0, 0, 64, 512);
  for (let y = 0; y < 512; y += 8) {
    const major = y % 32 === 0;
    ctx.fillStyle = major
      ? isLight
        ? '#a6824c'
        : '#c9a76e'
      : isLight
        ? 'rgba(24,24,27,0.22)'
        : 'rgba(244,241,234,0.18)';
    ctx.fillRect(0, y, 64, major ? 2 : 1);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function makeRulerSprite(
  text: string,
  textColor: string,
  borderColor: string,
  bgColor: string
): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = bgColor;
  ctx.beginPath();
  ctx.roundRect(10, 10, 236, 44, 22);
  ctx.fill();
  ctx.strokeStyle = borderColor;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = textColor;
  ctx.font = '600 24px "JetBrains Mono", ui-monospace, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 128, 33);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(0.22, 0.055, 1);
  return sprite;
}

function disposeGroupChildren(group: THREE.Group, disposeGeo = false): void {
  while (group.children.length > 0) {
    const child = group.children[0] as THREE.Mesh | THREE.Line;
    group.remove(child);
    if (disposeGeo && child.geometry) child.geometry.dispose();
    if (child.material) {
      if (Array.isArray(child.material)) child.material.forEach((m) => m.dispose());
      else child.material.dispose();
    }
  }
}

export const Viewport3D: React.FC<Viewport3DProps> = ({
  theme,
  gender,
  hairStyle,
  cc0Pack,
  body,
  outfit,
  showOutfit,
  breezeEnabled,
  showHeatmap,
  showTapeRings,
  showRuler,
  materialMode,
  skinTone,
  fabricColor,
  fabricType,
  garmentPhotoUrl,
  removePhotoBackground,
  photoBackgroundTolerance,
  cameraPreset,
  cameraTrigger,
  autoRotate,
  zenMode,
  snapshotTrigger,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [projectedTags, setProjectedTags] = useState<ProjectedTag[]>([]);
  const [mbTexSet, setMbTexSet] = useState<MBLabTextureSet | null>(null);
  const [garmentPhotoTexture, setGarmentPhotoTexture] = useState<THREE.CanvasTexture | null>(null);

  // Load & color-grade MB-Lab PBR texture suite asynchronously when tone or gender changes
  useEffect(() => {
    let active = true;
    if (!garmentPhotoUrl) {
      setGarmentPhotoTexture((previous) => {
        previous?.dispose();
        return null;
      });
      return () => {
        active = false;
      };
    }

    loadGarmentPhotoTexture(
      garmentPhotoUrl,
      removePhotoBackground,
      photoBackgroundTolerance
    )
      .then((texture) => {
        if (!active) {
          texture.dispose();
          return;
        }
        setGarmentPhotoTexture((previous) => {
          previous?.dispose();
          return texture;
        });
      })
      .catch(() => {
        if (active) setGarmentPhotoTexture(null);
      });

    return () => {
      active = false;
    };
  }, [garmentPhotoUrl, removePhotoBackground, photoBackgroundTolerance]);

  useEffect(() => {
    return () => {
      garmentPhotoTexture?.dispose();
    };
  }, [garmentPhotoTexture]);

  useEffect(() => {
    let active = true;
    getMBLabTextureSet(skinTone, gender).then((tex) => {
      if (active) setMbTexSet(tex);
    });
    return () => {
      active = false;
    };
  }, [skinTone, gender]);

  const sceneRef = useRef<{
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    renderer: THREE.WebGLRenderer;
    controls: OrbitControls;
    hemi: THREE.HemisphereLight;
    keyLight: THREE.DirectionalLight;
    fillLight: THREE.DirectionalLight;
    rimLight: THREE.DirectionalLight;
    floorMesh: THREE.Mesh;
    stageMesh: THREE.Mesh;
    stageRing: THREE.Mesh;
    floorGrid: THREE.GridHelper;
    bodyGroup: THREE.Group;
    featuresGroup: THREE.Group; // eyes, lashes, hair, basewear
    tapeGroup: THREE.Group;
    rulerGroup: THREE.Group;
    outfitGroup: THREE.Group;
    linenTex: THREE.CanvasTexture;
    contourLightTex: THREE.CanvasTexture;
    contourDarkTex: THREE.CanvasTexture;
    targetCamPos: THREE.Vector3 | null;
    targetLookAt: THREE.Vector3 | null;
    autoRotate: boolean;
    bodyRef: RealisticBody;
    outfitRef: LiveOutfitSimulation | null;
    showOutfitRef: boolean;
    breezeRef: boolean;
    showTapeRingsRef: boolean;
    zenModeRef: boolean;
  } | null>(null);

  // Initialize Full-Bleed Architectural Gallery Studio
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#eae6df');
    scene.fog = new THREE.Fog('#eae6df', 6.5, 15);

    const camera = new THREE.PerspectiveCamera(
      34,
      el.clientWidth / Math.max(1, el.clientHeight),
      0.04,
      30
    );
    camera.position.set(1.32, 1.05, 3.45);

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(el.clientWidth, el.clientHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    el.appendChild(renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    scene.environmentIntensity = 0.44;
    pmrem.dispose();

    const hemi = new THREE.HemisphereLight('#ffffff', '#d8d0c5', 0.9);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight('#fffaf2', 1.48);
    keyLight.position.set(2.3, 3.7, 2.8);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 10;
    const d = 1.4;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = 2.3;
    keyLight.shadow.camera.bottom = -0.3;
    keyLight.shadow.bias = -0.00035;
    keyLight.shadow.radius = 4;
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight('#e8eff8', 0.6);
    fillLight.position.set(-2.6, 1.9, 1.7);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight('#f8e8d0', 0.72);
    rimLight.position.set(-0.9, 2.5, -2.8);
    scene.add(rimLight);

    const floorMesh = new THREE.Mesh(
      new THREE.CircleGeometry(10, 72),
      new THREE.MeshStandardMaterial({ color: '#eae6df', roughness: 0.94, metalness: 0 })
    );
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.position.y = -0.002;
    floorMesh.receiveShadow = true;
    scene.add(floorMesh);

    const stageMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.62, 0.65, 0.012, 72),
      new THREE.MeshStandardMaterial({ color: '#f4f1eb', roughness: 0.76, metalness: 0.03 })
    );
    stageMesh.position.y = -0.006;
    stageMesh.receiveShadow = true;
    scene.add(stageMesh);

    const stageRing = new THREE.Mesh(
      new THREE.RingGeometry(0.619, 0.624, 72),
      new THREE.MeshBasicMaterial({
        color: '#b4925a',
        transparent: true,
        opacity: 0.65,
        side: THREE.DoubleSide,
      })
    );
    stageRing.rotation.x = -Math.PI / 2;
    stageRing.position.y = 0.0012;
    scene.add(stageRing);

    const floorGrid = new THREE.GridHelper(6.0, 24, '#cbc3b6', '#ded8ce');
    floorGrid.position.y = -0.001;
    (floorGrid.material as THREE.Material).transparent = true;
    (floorGrid.material as THREE.Material).opacity = 0.44;
    scene.add(floorGrid);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.065;
    controls.target.set(0, 0.94, 0);
    controls.minDistance = 0.55;
    controls.maxDistance = 6.2;
    controls.maxPolarAngle = Math.PI * 0.51;
    controls.autoRotateSpeed = 1.2;

    const bodyGroup = new THREE.Group();
    const featuresGroup = new THREE.Group();
    const tapeGroup = new THREE.Group();
    const rulerGroup = new THREE.Group();
    const outfitGroup = new THREE.Group();
    scene.add(bodyGroup, featuresGroup, tapeGroup, rulerGroup, outfitGroup);

    const linenTex = createAtelierLinenTexture();
    const contourLightTex = createContourTexture(true);
    const contourDarkTex = createContourTexture(false);

    const state = {
      scene,
      camera,
      renderer,
      controls,
      hemi,
      keyLight,
      fillLight,
      rimLight,
      floorMesh,
      stageMesh,
      stageRing,
      floorGrid,
      bodyGroup,
      featuresGroup,
      tapeGroup,
      rulerGroup,
      outfitGroup,
      linenTex,
      contourLightTex,
      contourDarkTex,
      targetCamPos: null as THREE.Vector3 | null,
      targetLookAt: null as THREE.Vector3 | null,
      autoRotate,
      bodyRef: body,
      outfitRef: outfit,
      showOutfitRef: showOutfit,
      breezeRef: breezeEnabled,
      showTapeRingsRef: showTapeRings,
      zenModeRef: zenMode,
    };
    sceneRef.current = state;

    const onControlStart = () => {
      state.targetCamPos = null;
      state.targetLookAt = null;
    };
    controls.addEventListener('start', onControlStart);

    const ro = new ResizeObserver(() => {
      if (!el) return;
      const w = el.clientWidth;
      const h = Math.max(1, el.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(el);

    let rafId = 0;
    let frameCounter = 0;
    let lastTime = performance.now();
    const startTime = lastTime;
    const tmpV = new THREE.Vector3();

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const now = performance.now();
      const dt = Math.min(0.025, (now - lastTime) / 1000);
      lastTime = now;
      const elapsedSec = (now - startTime) / 1000;

      // LIVE 60fps XPBD Cloth Physics Simulation!
      if (state.showOutfitRef && state.outfitRef) {
        state.outfitRef.stepAll(dt, elapsedSec, state.breezeRef);
      }

      if (state.targetCamPos && state.targetLookAt) {
        camera.position.lerp(state.targetCamPos, 0.1);
        controls.target.lerp(state.targetLookAt, 0.1);
        if (
          camera.position.distanceTo(state.targetCamPos) < 0.008 &&
          controls.target.distanceTo(state.targetLookAt) < 0.008
        ) {
          state.targetCamPos = null;
          state.targetLookAt = null;
        }
      }
      controls.autoRotate = state.autoRotate;
      controls.update();

      const camYaw = Math.atan2(camera.position.x, camera.position.z);
      state.rulerGroup.rotation.y = camYaw;

      renderer.render(scene, camera);

      frameCounter++;
      if (frameCounter % 2 === 0) {
        if (!state.showTapeRingsRef) {
          setProjectedTags((prev) => (prev.length === 0 ? prev : []));
        } else {
          const w = el.clientWidth;
          const h = el.clientHeight;
          const rightGuard = state.zenModeRef ? 24 : 360;
          const leftGuard = state.zenModeRef ? 24 : 330;
          const targetIds = new Set(['bust', 'waist', 'hip', 'shoulder', 'thigh']);
          const rightDir = new THREE.Vector3(Math.cos(camYaw), 0, -Math.sin(camYaw));
          const nextTags: ProjectedTag[] = [];
          for (const v of state.bodyRef.verifications) {
            if (!targetIds.has(v.id)) continue;
            let bestDot = -999;
            let anchorX = 0, anchorZ = 0;
            for (const p of v.ringPoints) {
              const dDot = p[0] * rightDir.x + p[2] * rightDir.z;
              if (dDot > bestDot) {
                bestDot = dDot;
                anchorX = p[0];
                anchorZ = p[2];
              }
            }
            tmpV.set(anchorX + rightDir.x * 0.085, v.yMeters, anchorZ + rightDir.z * 0.085);
            tmpV.project(camera);
            const sx = (tmpV.x * 0.5 + 0.5) * w;
            const sy = (-tmpV.y * 0.5 + 0.5) * h;
            nextTags.push({
              id: v.id,
              label: v.label,
              value: `${v.actualCm.toFixed(1)} cm`,
              color: v.color,
              x: sx,
              y: sy,
              visible: tmpV.z < 1 && sx > leftGuard && sx < w - rightGuard && sy > 72 && sy < h - 86,
            });
          }
          setProjectedTags(nextTags);
        }
      }
    };
    animate();

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      controls.removeEventListener('start', onControlStart);
      controls.dispose();
      envTex.dispose();
      linenTex.dispose();
      contourLightTex.dispose();
      contourDarkTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === el) el.removeChild(renderer.domElement);
      sceneRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync Studio Cyclorama Theme
  useEffect(() => {
    const st = sceneRef.current;
    if (!st) return;
    const isLight = theme === 'atelier';
    const bgHex = isLight ? '#eae6df' : '#0a0a0c';
    st.scene.background = new THREE.Color(bgHex);
    st.scene.fog = new THREE.Fog(bgHex, 6.5, 15);
    st.scene.environmentIntensity = isLight ? 0.44 : 0.52;

    st.hemi.color.set(isLight ? '#fffdf9' : '#e4e0d8');
    st.hemi.groundColor.set(isLight ? '#cec4b5' : '#18181d');
    st.hemi.intensity = isLight ? 0.64 : 0.48;
    st.keyLight.intensity = isLight ? 1.72 : 1.85;
    st.fillLight.intensity = isLight ? 0.46 : 0.44;
    st.rimLight.color.set(isLight ? '#f8e6cb' : '#d6b47a');
    st.rimLight.intensity = isLight ? 0.88 : 1.12;

    (st.floorMesh.material as THREE.MeshStandardMaterial).color.set(bgHex);
    (st.stageMesh.material as THREE.MeshStandardMaterial).color.set(isLight ? '#f4f1eb' : '#131317');
    (st.stageRing.material as THREE.MeshBasicMaterial).color.set(isLight ? '#b4925a' : '#c9a76e');

    st.scene.remove(st.floorGrid);
    st.floorGrid.geometry.dispose();
    const newGrid = new THREE.GridHelper(
      6.0,
      24,
      isLight ? '#cbc3b6' : '#24242b',
      isLight ? '#ded8ce' : '#16161b'
    );
    newGrid.position.y = -0.001;
    (newGrid.material as THREE.Material).transparent = true;
    (newGrid.material as THREE.Material).opacity = isLight ? 0.44 : 0.55;
    st.scene.add(newGrid);
    st.floorGrid = newGrid;
  }, [theme]);

  // High-res PNG Snapshot Exporter
  useEffect(() => {
    if (snapshotTrigger === 0 || !sceneRef.current) return;
    const { renderer, scene, camera } = sceneRef.current;
    renderer.render(scene, camera);
    const dataUrl = renderer.domElement.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `mefit-3d-${Math.round(body.landmarks.height * 100)}cm.png`;
    a.click();
  }, [snapshotTrigger, body.landmarks.height]);

  useEffect(() => {
    if (sceneRef.current) {
      sceneRef.current.autoRotate = autoRotate;
      sceneRef.current.showTapeRingsRef = showTapeRings;
      sceneRef.current.zenModeRef = zenMode;
      sceneRef.current.breezeRef = breezeEnabled;
      sceneRef.current.showOutfitRef = showOutfit;
      sceneRef.current.outfitRef = outfit;
      sceneRef.current.tapeGroup.visible = showTapeRings;
      sceneRef.current.rulerGroup.visible = showRuler;
    }
  }, [autoRotate, showTapeRings, showRuler, zenMode, breezeEnabled, showOutfit, outfit]);

  // Mount Real Human Mesh + Eyes + Eyelashes + Hair + Studio Basewear + Tape Rings + Ruler
  useEffect(() => {
    const st = sceneRef.current;
    if (!st) return;
    st.bodyRef = body;
    const isLight = theme === 'atelier';

    disposeGroupChildren(st.bodyGroup, false);
    disposeGroupChildren(st.featuresGroup, true);

    const pal = SKIN_TONE_PALETTE[skinTone];
    let bodyMat: THREE.Material;
    if (materialMode === 'skin') {
      bodyMat = new THREE.MeshPhysicalMaterial({
        map: mbTexSet?.albedo ?? undefined,
        color: mbTexSet ? new THREE.Color('#ffffff') : new THREE.Color(pal.baseHex),
        bumpMap: mbTexSet?.bump ?? undefined,
        bumpScale: 0.0018,
        roughnessMap: mbTexSet?.roughness ?? undefined,
        roughness: mbTexSet ? 0.64 : 0.52,
        metalness: 0.0,
        sheen: 0.45,
        sheenRoughness: 0.62,
        sheenColor: new THREE.Color(pal.sheenHex),
        clearcoat: 0.09,
        clearcoatRoughness: 0.46,
      });
    } else if (materialMode === 'linen') {
      bodyMat = new THREE.MeshPhysicalMaterial({
        map: st.linenTex,
        roughness: 0.86,
        metalness: 0.0,
        sheen: 0.3,
        sheenColor: new THREE.Color('#f6efe3'),
      });
    } else if (materialMode === 'clay') {
      bodyMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(isLight ? '#d8d3ca' : '#d8dce3'),
        roughness: 0.64,
        metalness: 0.02,
      });
    } else if (materialMode === 'contour') {
      bodyMat = new THREE.MeshStandardMaterial({
        map: isLight ? st.contourLightTex : st.contourDarkTex,
        roughness: 0.58,
        metalness: 0.05,
      });
    } else {
      bodyMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(isLight ? '#e4dfd7' : '#1d1f26'),
        roughness: 0.72,
        metalness: 0.08,
        polygonOffset: true,
        polygonOffsetFactor: 1,
        polygonOffsetUnits: 1,
      });
    }

    const bodyMesh = new THREE.Mesh(body.geometry, bodyMat);
    bodyMesh.castShadow = true;
    bodyMesh.receiveShadow = true;
    st.bodyGroup.add(bodyMesh);

    if (materialMode === 'wireframe') {
      st.bodyGroup.add(
        new THREE.Mesh(
          body.geometry,
          new THREE.MeshBasicMaterial({
            color: isLight ? '#2c2c34' : '#c9a76e',
            wireframe: true,
            transparent: true,
            opacity: isLight ? 0.3 : 0.36,
          })
        )
      );
    }

    // Photorealistic MB-Lab 3D Eyeballs (sclera + iris + pupil + clearcoat cornea) + Alpha Eyelashes + Mouth
    const isLifelike = materialMode === 'skin';
    if (isLifelike) {
      const scleraMesh = new THREE.Mesh(
        body.scleraGeometry.clone(),
        new THREE.MeshPhysicalMaterial({
          map: mbTexSet?.sclera ?? undefined,
          color: new THREE.Color('#fff9f5'),
          roughness: 0.16,
          metalness: 0.0,
        })
      );
      const irisMesh = new THREE.Mesh(
        body.irisGeometry.clone(),
        new THREE.MeshStandardMaterial({
          map: mbTexSet?.iris ?? undefined,
          color: new THREE.Color('#ffffff'),
          roughness: 0.24,
          metalness: 0.0,
        })
      );
      const pupilMesh = new THREE.Mesh(
        body.pupilGeometry.clone(),
        new THREE.MeshBasicMaterial({ color: '#050404' })
      );
      const corneaMesh = new THREE.Mesh(
        body.corneaGeometry.clone(),
        new THREE.MeshPhysicalMaterial({
          color: new THREE.Color('#ffffff'),
          transparent: true,
          opacity: 0.15,
          roughness: 0.02,
          metalness: 0.0,
          clearcoat: 1.0,
          clearcoatRoughness: 0.02,
          envMapIntensity: 2.2,
          depthWrite: false,
        })
      );
      const mouthMesh = new THREE.Mesh(
        body.mouthGeometry.clone(),
        new THREE.MeshStandardMaterial({
          color: new THREE.Color('#b6736c'),
          roughness: 0.55,
        })
      );
      st.featuresGroup.add(scleraMesh, irisMesh, pupilMesh, corneaMesh, mouthMesh);

      if (mbTexSet?.eyelash) {
        const lashMesh = new THREE.Mesh(
          body.lashesGeometry.clone(),
          new THREE.MeshStandardMaterial({
            map: mbTexSet.eyelash,
            color: new THREE.Color('#ffffff'),
            transparent: true,
            alphaTest: 0.12,
            roughness: 0.72,
            depthWrite: false,
            side: THREE.DoubleSide,
          })
        );
        st.featuresGroup.add(lashMesh);
      }
    } else if (materialMode !== 'wireframe') {
      // Keep sculpted eye spheres filled cleanly in clay/linen/contour modes
      const eyeFillMat = bodyMat.clone();
      st.featuresGroup.add(
        new THREE.Mesh(body.scleraGeometry.clone(), eyeFillMat),
        new THREE.Mesh(body.irisGeometry.clone(), eyeFillMat.clone()),
        new THREE.Mesh(body.pupilGeometry.clone(), eyeFillMat.clone())
      );
    }

    // Real Artist-Sculpted CC0 3D Alpha-Card Hair (MakeHuman Official CC0 Hair Pack!)
    const cc0Hair =
      cc0Pack && (materialMode === 'skin' || materialMode === 'clay')
        ? buildCC0HairGeometry(cc0Pack, body, gender, hairStyle)
        : null;
    if (cc0Hair) {
      const hairMat =
        materialMode === 'skin'
          ? new THREE.MeshPhysicalMaterial({
              map: cc0Hair.map,
              color: new THREE.Color('#ffffff'),
              alphaTest: 0.28,
              transparent: false,
              roughness: 0.52,
              metalness: 0.0,
              sheen: 0.42,
              sheenRoughness: 0.52,
              sheenColor: new THREE.Color('#6b5040'),
              side: THREE.DoubleSide,
            })
          : new THREE.MeshStandardMaterial({
              map: cc0Hair.map,
              color: new THREE.Color('#cfc8be'),
              alphaTest: 0.35,
              roughness: 0.72,
              side: THREE.DoubleSide,
            });
      const hairMesh = new THREE.Mesh(cc0Hair.geometry, hairMat);
      hairMesh.castShadow = true;
      hairMesh.receiveShadow = true;
      st.featuresGroup.add(hairMesh);
    } else if (body.hairGeometry && (materialMode === 'skin' || materialMode === 'clay')) {
      const hairTex = getHairTextures();
      const hairMat =
        materialMode === 'skin'
          ? new THREE.MeshPhysicalMaterial({
              map: hairTex.map,
              bumpMap: hairTex.bump,
              bumpScale: 0.0028,
              color: new THREE.Color('#201916'),
              roughness: 0.74,
              metalness: 0.0,
              sheen: 0.28,
              sheenRoughness: 0.68,
              sheenColor: new THREE.Color('#5a483e'),
              side: THREE.DoubleSide,
            })
          : new THREE.MeshStandardMaterial({
              color: '#c8c2b8',
              roughness: 0.7,
              side: THREE.DoubleSide,
            });
      const hairMesh = new THREE.Mesh(body.hairGeometry.clone(), hairMat);
      hairMesh.castShadow = true;
      st.featuresGroup.add(hairMesh);
    }

    // Tasteful seamless studio activewear base layer (shown when NOT wearing full street outfit!)
    if (!showOutfit && materialMode !== 'wireframe') {
      const baseMat = new THREE.MeshPhysicalMaterial({
        color: new THREE.Color(materialMode === 'skin' ? '#2c2f36' : '#8f897f'),
        roughness: 0.85,
        metalness: 0.0,
        sheen: 0.25,
        sheenColor: new THREE.Color('#64748b'),
        side: THREE.DoubleSide,
      });
      const baseMesh = new THREE.Mesh(body.basewearGeometry.clone(), baseMat);
      baseMesh.castShadow = true;
      baseMesh.receiveShadow = true;
      st.featuresGroup.add(baseMesh);
    }

    // Rebuild 3D Tailor's Tape Measure Rings
    disposeGroupChildren(st.tapeGroup, true);
    for (const v of body.verifications) {
      if (v.ringPoints.length < 2) continue;
      const pts = v.ringPoints.map((p) => new THREE.Vector3(p[0], p[1], p[2]));
      if (v.id !== 'shoulder') pts.push(pts[0].clone());
      st.tapeGroup.add(
        new THREE.Line(
          new THREE.BufferGeometry().setFromPoints(pts),
          new THREE.LineBasicMaterial({
            color: v.color,
            transparent: true,
            opacity: isLight ? 0.88 : 0.92,
          })
        )
      );
    }
    st.tapeGroup.visible = showTapeRings;

    // Rebuild Architectural Elevation Ruler
    while (st.rulerGroup.children.length > 0) {
      const c = st.rulerGroup.children[0];
      st.rulerGroup.remove(c);
      if ((c as THREE.Line).geometry) (c as THREE.Line).geometry.dispose();
      if ((c as THREE.Line).material) {
        const mat = (c as THREE.Line).material as THREE.Material & { map?: THREE.Texture };
        mat.map?.dispose();
        mat.dispose();
      }
    }

    const H = body.landmarks.height;
    const rx = -Math.max(0.58, body.landmarks.halfShoulderWidth + 0.36);
    const maxRulerY = Math.ceil((H + 0.1) * 10) / 10;

    const rulerVerts: number[] = [rx, 0, 0, rx, maxRulerY, 0];
    for (let cm = 0; cm <= Math.round(maxRulerY * 100); cm += 10) {
      const y = cm / 100;
      const tickLen = cm % 50 === 0 ? 0.042 : 0.02;
      rulerVerts.push(rx, y, 0, rx + tickLen, y, 0);
    }
    const rulerGeo = new THREE.BufferGeometry();
    rulerGeo.setAttribute('position', new THREE.Float32BufferAttribute(rulerVerts, 3));
    st.rulerGroup.add(
      new THREE.LineSegments(
        rulerGeo,
        new THREE.LineBasicMaterial({
          color: isLight ? '#a69d8e' : '#3a3a44',
          transparent: true,
          opacity: 0.85,
        })
      )
    );

    const tickTextCol = isLight ? '#27272a' : '#d4d4d8';
    const tickBorderCol = isLight ? 'rgba(24,24,27,0.22)' : 'rgba(255,255,255,0.22)';
    const tickBgCol = isLight ? 'rgba(255,253,249,0.92)' : 'rgba(20,20,25,0.88)';

    for (let cm = 50; cm < Math.round(H * 100) - 8; cm += 50) {
      const sp = makeRulerSprite(`${cm} cm`, tickTextCol, tickBorderCol, tickBgCol);
      sp.position.set(rx - 0.105, cm / 100, 0);
      sp.scale.set(0.155, 0.04, 1);
      st.rulerGroup.add(sp);
    }

    const accentHex = isLight ? '#a6824c' : '#c9a76e';
    st.rulerGroup.add(
      new THREE.Line(
        new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(rx, H, 0),
          new THREE.Vector3(0.05, H, 0),
        ]),
        new THREE.LineBasicMaterial({ color: accentHex, transparent: true, opacity: 0.85 })
      )
    );

    const heightBadge = makeRulerSprite(
      `H ${(H * 100).toFixed(1)} cm`,
      isLight ? '#faf8f5' : '#0c0c0e',
      accentHex,
      isLight ? '#18181b' : '#f4f1ea'
    );
    heightBadge.position.set(rx - 0.12, H, 0);
    st.rulerGroup.add(heightBadge);
    st.rulerGroup.visible = showRuler;
  }, [body, cc0Pack, gender, hairStyle, materialMode, skinTone, mbTexSet, showOutfit, showTapeRings, showRuler, theme]);

  // Mount Live XPBD Cloth Outfit Pieces + 3D Collar/Waist Trims + Studio Footwear
  useEffect(() => {
    const st = sceneRef.current;
    if (!st) return;

    disposeGroupChildren(st.outfitGroup, false);
    if (!outfit || !showOutfit) return;

    outfit.setHeatmapEnabled(showHeatmap);

    const fMeta = FABRIC_TYPES.find((f) => f.id === fabricType) ?? FABRIC_TYPES[0];
    const procedural = getProceduralFabricTextures(fabricColor, fabricType, 'solid');

    for (const piece of outfit.pieces) {
      const isPrimary = piece.role === 'primary';
      const useGarmentPhoto = isPrimary && garmentPhotoTexture;
      const useHeatmap = showHeatmap && isPrimary;
      const isBottom = piece.id.includes('pants') || piece.id.includes('skirt');

      let mat: THREE.MeshPhysicalMaterial;
      if (useHeatmap) {
        mat = new THREE.MeshPhysicalMaterial({
          vertexColors: true,
          roughness: 0.72,
          metalness: 0.02,
          side: THREE.DoubleSide,
        });
      } else {
        mat = new THREE.MeshPhysicalMaterial({
          map: piece.map ?? procedural.map,
          color: new THREE.Color(piece.colorHex),
          normalMap: piece.normalMap ?? undefined,
          normalScale: piece.normalMap
            ? new THREE.Vector2(isBottom ? 0.78 : 0.48, isBottom ? 0.78 : 0.48)
            : undefined,
          aoMap: piece.aoMap ?? undefined,
          aoMapIntensity: piece.aoMap ? (isBottom ? 0.76 : 0.5) : 0,
          bumpMap: piece.normalMap ? undefined : procedural.bump,
          bumpScale: 0.0018,
          vertexColors: true,
          roughness: fMeta.roughness,
          metalness: 0.0,
          sheen: fabricType === 'silk' ? 0.6 : 0.3,
          sheenRoughness: fabricType === 'silk' ? 0.38 : 0.82,
          sheenColor: new THREE.Color('#ffffff'),
          side: THREE.DoubleSide,
        });
        if (useGarmentPhoto) {
          mat.onBeforeCompile = (shader) => {
            shader.uniforms.garmentPhotoMap = { value: garmentPhotoTexture };
            shader.vertexShader = shader.vertexShader
              .replace(
                '#include <common>',
                '#include <common>\nattribute vec2 photoUv;\nattribute float photoMask;\nvarying vec2 vGarmentPhotoUv;\nvarying float vGarmentPhotoMask;'
              )
              .replace(
                '#include <uv_vertex>',
                '#include <uv_vertex>\nvGarmentPhotoUv = photoUv;\nvGarmentPhotoMask = photoMask;'
              );
            shader.fragmentShader = shader.fragmentShader
              .replace(
                '#include <common>',
                '#include <common>\nuniform sampler2D garmentPhotoMap;\nvarying vec2 vGarmentPhotoUv;\nvarying float vGarmentPhotoMask;'
              )
              .replace(
                '#include <map_fragment>',
                '#include <map_fragment>\nvec4 garmentPhoto = texture2D(garmentPhotoMap, vGarmentPhotoUv);\ndiffuseColor.rgb = mix(diffuseColor.rgb, garmentPhoto.rgb, garmentPhoto.a * vGarmentPhotoMask);'
              );
          };
          mat.customProgramCacheKey = () => 'mefit-photo-front-blend-v2';
        }
      }

      const mesh = new THREE.Mesh(piece.geometry, mat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      st.outfitGroup.add(mesh);

      // 3D Solidified Collar Rib Band / Double-Layer Hem & Cuff Lips / Waistband Trim (if present)
      if (piece.trimGeometry) {
        const trimMat = new THREE.MeshStandardMaterial({
          color: useHeatmap
            ? new THREE.Color('#475569')
            : new THREE.Color(isPrimary ? fabricColor : piece.colorHex).multiplyScalar(0.88),
          roughness: 0.88,
          metalness: 0.0,
        });
        const trimMesh = new THREE.Mesh(piece.trimGeometry, trimMat);
        trimMesh.castShadow = true;
        trimMesh.receiveShadow = true;
        st.outfitGroup.add(trimMesh);
      }
    }

    // Real Artist-Sculpted CC0 3D Lace-Up Studio Sneakers!
    const shoeMat = new THREE.MeshPhysicalMaterial({
      map: outfit.footwearMap ?? undefined,
      color: new THREE.Color(outfit.footwearMap ? '#ffffff' : '#ece8e0'),
      roughness: 0.48,
      metalness: 0.02,
      clearcoat: 0.12,
      side: THREE.DoubleSide,
    });
    const shoeMesh = new THREE.Mesh(outfit.footwearGeometry, shoeMat);
    shoeMesh.castShadow = true;
    shoeMesh.receiveShadow = true;
    st.outfitGroup.add(shoeMesh);
  }, [
    outfit,
    showOutfit,
    showHeatmap,
    fabricColor,
    fabricType,
    garmentPhotoTexture,
  ]);

  // Smooth Camera Preset Transitions
  useEffect(() => {
    const st = sceneRef.current;
    if (!st) return;
    const H = body.landmarks.height;
    const midY = H * 0.56;
    const dist = H * 2.22;

    const presets: Record<CameraPreset, { pos: THREE.Vector3; look: THREE.Vector3 }> = {
      threeQuarter: {
        pos: new THREE.Vector3(dist * 0.37, midY + 0.12, dist * 0.94),
        look: new THREE.Vector3(0, midY, 0),
      },
      front: {
        pos: new THREE.Vector3(0, midY + 0.04, dist * 1.02),
        look: new THREE.Vector3(0, midY, 0),
      },
      side: {
        pos: new THREE.Vector3(dist * 1.02, midY + 0.04, 0),
        look: new THREE.Vector3(0, midY, 0),
      },
      back: {
        pos: new THREE.Vector3(0, midY + 0.04, -dist * 1.02),
        look: new THREE.Vector3(0, midY, 0),
      },
      bust: {
        pos: new THREE.Vector3(0.30, body.landmarks.yChin + 0.05, 1.12),
        look: new THREE.Vector3(0, body.landmarks.yChin + 0.02, 0),
      },
    };
    const p = presets[cameraPreset];
    st.targetCamPos = p.pos;
    st.targetLookAt = p.look;
  }, [cameraPreset, cameraTrigger, body.landmarks.height, body.landmarks.yBust]);

  return (
    <div ref={containerRef} className="relative h-full w-full overflow-hidden">
      {showTapeRings &&
        projectedTags.map(
          (tag) =>
            tag.visible && (
              <div
                key={tag.id}
                style={{ transform: `translate(${tag.x}px, ${tag.y - 12}px)` }}
                className="glass-pill pointer-events-none absolute left-0 top-0 z-10 flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[10.5px] font-medium"
              >
                <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: tag.color }} />
                <span className="text-[var(--text-secondary)]">{tag.label}</span>
                <span className="font-mono-tabular font-semibold text-[var(--text-primary)]">
                  {tag.value}
                </span>
              </div>
            )
        )}
    </div>
  );
};
