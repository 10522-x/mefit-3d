import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownToLine,
  ArrowRight,
  Camera,
  Download,
  Eye,
  EyeOff,
  Flame,
  Layers,
  Loader2,
  Maximize2,
  Minimize2,
  Moon,
  RotateCw,
  Ruler,
  Sun,
  Wind,
} from 'lucide-react';
import {
  BodyMaterialMode,
  BodyMeasurements,
  BodyPose,
  CameraPreset,
  HairStyle,
  SkinTone,
  StudioTheme,
} from './types/body';
import { FabricType, GarmentMeasurements, StandardSize } from './types/garment';
import { analyzeBodyMetrics, BODY_PRESETS } from './engine/anthropometry';
import { loadMBLabPack, MBLabPack } from './engine/mblabPackLoader';
import { buildRealisticBody } from './engine/realisticBodyEngine';
import { buildCC0LiveOutfit, CC0AssetPack, loadCC0Pack } from './engine/cc0GarmentEngine';
import {
  analyzeGarmentFit,
  FABRIC_SWATCHES,
  FABRIC_TYPES,
  getDefaultGarment,
  getSizeChart,
  STANDARD_SIZES,
} from './engine/garmentPresets';
import { generateSewingPattern } from './engine/patternEngine';
import {
  CC0_FOOTWEAR_PRESETS,
  CC0_GARMENT_PRESETS,
  getDefaultCC0GarmentPreset,
} from './engine/cc0GarmentCatalog';
import { SKIN_TONE_PALETTE } from './engine/skinTextureComposer';
import {
  exportBodyProfileJSON,
  exportMeshAsGLB,
  exportMeshAsOBJ,
} from './engine/modelExporter';
import { Viewport3D } from './components/Viewport3D';
import { BodyControlPanel } from './components/BodyControlPanel';
import { GarmentControlPanel } from './components/GarmentControlPanel';
import { BodyInspectorPanel } from './components/BodyInspectorPanel';
import { TryOnInspectorPanel } from './components/TryOnInspectorPanel';
import {
  addGarmentPhoto,
  listGarmentPhotos,
  removeGarmentPhoto,
  StoredGarmentPhoto,
} from './engine/garmentPhotoLibrary';

type WorkspaceTab = 'body' | 'tryon';

interface GarmentPhotoOption extends StoredGarmentPhoto {
  url: string;
}

export function App() {
  const [pack, setPack] = useState<MBLabPack | null>(null);
  const [cc0Pack, setCC0Pack] = useState<CC0AssetPack | null>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);

  const [theme, setTheme] = useState<StudioTheme>('atelier');
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('body');
  const [zenMode, setZenMode] = useState<boolean>(false);

  const [measurements, setMeasurements] = useState<BodyMeasurements>(() => ({
    ...BODY_PRESETS[0].measurements,
  }));
  const [hairStyle] = useState<HairStyle>('none');
  const [bodyPose, setBodyPose] = useState<BodyPose>('natural');

  const [garment, setGarment] = useState<GarmentMeasurements>(() =>
    getDefaultGarment('tshirt', BODY_PRESETS[0].measurements.gender, 'M')
  );
  const [activeGarmentPresetId, setActiveGarmentPresetId] = useState(
    () => getDefaultCC0GarmentPreset(BODY_PRESETS[0].measurements.gender, 'tshirt').id
  );
  const [activeFootwearId, setActiveFootwearId] = useState('shoes_sneaker');
  const [garmentPhotos, setGarmentPhotos] = useState<GarmentPhotoOption[]>([]);
  const [selectedGarmentPhotoId, setSelectedGarmentPhotoId] = useState<string | null>(null);
  const [removePhotoBackground, setRemovePhotoBackground] = useState(true);
  const [photoBackgroundTolerance, setPhotoBackgroundTolerance] = useState(42);
  const [fabricColor, setFabricColor] = useState<string>('#ffffff');
  const [fabricType, setFabricType] = useState<FabricType>('cotton');

  // Default directly to lifelike real human skin!
  const [materialMode, setMaterialMode] = useState<BodyMaterialMode>('skin');
  const [skinTone, setSkinTone] = useState<SkinTone>('natural');
  const [showTapeRings, setShowTapeRings] = useState<boolean>(true);
  const [showRuler, setShowRuler] = useState<boolean>(true);
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('threeQuarter');
  const [cameraTrigger, setCameraTrigger] = useState<number>(0);
  const [autoRotate, setAutoRotate] = useState<boolean>(false);
  const [snapshotTrigger, setSnapshotTrigger] = useState<number>(0);

  // Live physical cloth controls
  const [breezeEnabled, setBreezeEnabled] = useState<boolean>(true);
  const [showHeatmap, setShowHeatmap] = useState<boolean>(false);
  const [hideOutfitTemp, setHideOutfitTemp] = useState<boolean>(false);
  const [showExportMenu, setShowExportMenu] = useState<boolean>(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const prevGenderRef = useRef(measurements.gender);

  // Load local offline MB-Lab high-detail East-Asian binary packs + MakeHuman CC0 3D garment/hair/sneaker pack once!
  useEffect(() => {
    Promise.all([loadMBLabPack(), loadCC0Pack()])
      .then(([p, c]) => {
        setPack(p);
        setCC0Pack(c);
      })
      .catch((err) => setLoadErr(err instanceof Error ? err.message : String(err)));
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  useEffect(() => {
    let disposed = false;
    let urls: string[] = [];
    listGarmentPhotos()
      .then((records) => {
        if (disposed) return;
        urls = records.map((record) => URL.createObjectURL(record.image));
        setGarmentPhotos(records.map((record, index) => ({ ...record, url: urls[index] })));
      })
      .catch(() => {
        if (!disposed) setToastMsg('本地衣橱暂时无法读取');
      });
    return () => {
      disposed = true;
      urls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, []);

  useEffect(() => {
    if (prevGenderRef.current !== measurements.gender) {
      prevGenderRef.current = measurements.gender;
      const nextCat =
        measurements.gender === 'male' && garment.category === 'dress'
          ? 'tshirt'
          : garment.category;
      const nextPreset = getDefaultCC0GarmentPreset(measurements.gender, nextCat);
      setActiveGarmentPresetId(nextPreset.id);
      setActiveFootwearId(nextPreset.footwearId);
      setGarment((prev) => {
        const category =
          measurements.gender === 'male' && prev.category === 'dress' ? 'tshirt' : prev.category;
        return getDefaultGarment(category, measurements.gender, 'M');
      });
    }
  }, [measurements.gender, garment.category]);

  // Real MB-Lab Parametric Body + Millimeter Anthropometric Calibration + 71-Bone LBS Pose
  const body = useMemo(() => {
    if (!pack) return null;
    return buildRealisticBody(pack, measurements, hairStyle, bodyPose);
  }, [pack, measurements, hairStyle, bodyPose]);

  useEffect(() => {
    return () => {
      body?.dispose();
    };
  }, [body]);

  const bodyMetrics = useMemo(() => analyzeBodyMetrics(measurements), [measurements]);
  const patternBlueprint = useMemo(() => generateSewingPattern(garment), [garment]);
  const fitReport = useMemo(
    () => analyzeGarmentFit(measurements, garment),
    [measurements, garment]
  );

  const showOutfitInViewport = activeTab === 'tryon' && !hideOutfitTemp;
  const drapeFactor = useMemo(
    () => FABRIC_TYPES.find((f) => f.id === fabricType)?.drapeFactor ?? 0.55,
    [fabricType]
  );

  const activeGarmentPreset =
    CC0_GARMENT_PRESETS.find((preset) => preset.id === activeGarmentPresetId) ??
    getDefaultCC0GarmentPreset(measurements.gender, garment.category);

  const outfit = useMemo(() => {
    if (!cc0Pack || !body || activeTab !== 'tryon') return null;
    return buildCC0LiveOutfit(
      cc0Pack,
      body,
      measurements.gender,
      garment,
      fabricColor,
      drapeFactor,
      measurements.height,
      measurements.waist,
      measurements.hip,
      measurements.bust,
      measurements.thigh,
      measurements.shoulderWidth,
      activeGarmentPreset,
      activeFootwearId
    );
  }, [
    cc0Pack,
    body,
    activeTab,
    measurements,
    garment,
    fabricColor,
    drapeFactor,
    activeGarmentPreset,
    activeFootwearId,
  ]);

  useEffect(() => {
    return () => {
      outfit?.dispose();
    };
  }, [outfit]);

  const notify = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg((cur) => (cur === msg ? null : cur)), 2800);
  };

  const handleSelectCamera = (preset: CameraPreset) => {
    setCameraPreset(preset);
    setCameraTrigger((n) => n + 1);
  };

  const handleSelectSize = (sz: StandardSize) => {
    const chart = getSizeChart(garment.category, measurements.gender);
    setGarment({ ...chart[sz] });
  };

  const handleSelectGarmentPreset = (id: string) => {
    const preset = CC0_GARMENT_PRESETS.find(
      (entry) => entry.id === id && entry.gender === measurements.gender
    );
    if (!preset) return;
    setActiveGarmentPresetId(preset.id);
    setActiveFootwearId(preset.footwearId);
  };

  const handleUploadGarmentPhoto = async (file: File) => {
    try {
      const garmentPhoto = await addGarmentPhoto(file, garment.category);
      const option = { ...garmentPhoto, url: URL.createObjectURL(garmentPhoto.image) };
      setGarmentPhotos((previous) => [option, ...previous]);
      setSelectedGarmentPhotoId(option.id);
      notify(`已保存“${option.name}”，现在映射到 3D 衣片`);
    } catch (error) {
      notify(error instanceof Error ? error.message : '衣服上传失败');
    }
  };

  const handleDeleteGarmentPhoto = async (id: string) => {
    const target = garmentPhotos.find((photo) => photo.id === id);
    if (!target) return;
    await removeGarmentPhoto(id);
    URL.revokeObjectURL(target.url);
    setGarmentPhotos((previous) => previous.filter((photo) => photo.id !== id));
    if (selectedGarmentPhotoId === id) setSelectedGarmentPhotoId(null);
  };

  const handleSelectGarmentPhoto = (id: string | null) => {
    if (!id) {
      setSelectedGarmentPhotoId(null);
      return;
    }
    const photo = garmentPhotos.find((item) => item.id === id);
    if (!photo) return;

    if (photo.category !== garment.category) {
      setGarment(getDefaultGarment(photo.category, measurements.gender, 'M'));
      const preset = getDefaultCC0GarmentPreset(measurements.gender, photo.category);
      setActiveGarmentPresetId(preset.id);
      setActiveFootwearId(preset.footwearId);
    }
    setSelectedGarmentPhotoId(id);
  };

  const handleExportOBJ = () => {
    if (!body) return;
    setShowExportMenu(false);
    const gGeos = showOutfitInViewport && outfit ? outfit.pieces.map((p) => p.geometry) : null;
    exportMeshAsOBJ(body.geometry, gGeos, `mefit-3d-${measurements.gender}-${measurements.height}cm`);
    notify('已导出 .OBJ 高精度真人三维网格（兼容 Blender / CLO3D）');
  };

  const handleExportGLB = async () => {
    if (!body) return;
    setShowExportMenu(false);
    const gGeos = showOutfitInViewport && outfit ? outfit.pieces.map((p) => p.geometry) : null;
    const bodyHex = SKIN_TONE_PALETTE[skinTone].baseHex;
    await exportMeshAsGLB(
      body.geometry,
      gGeos,
      bodyHex,
      fabricColor,
      `mefit-3d-${measurements.gender}-${measurements.height}cm`
    );
    notify('已导出 .GLB 二进制三维模型资产');
  };

  const handleSwitchTab = (tab: WorkspaceTab) => {
    setActiveTab(tab);
    if (tab === 'tryon') {
      setShowTapeRings(false);
      setHideOutfitTemp(false);
    } else {
      setShowTapeRings(true);
    }
  };

  if (loadErr) {
    return (
      <div className="flex h-screen w-screen items-center justify-center bg-[var(--bg-stage)] p-6 text-center">
        <div className="glass-panel max-w-md rounded-2xl p-6">
          <h2 className="text-base font-semibold text-rose-600">三维人体网格加载失败</h2>
          <p className="mt-2 text-xs text-[var(--text-secondary)]">{loadErr}</p>
        </div>
      </div>
    );
  }

  if (!body) {
    return (
      <div className="flex h-screen w-screen flex-col items-center justify-center gap-3 bg-[var(--bg-stage)] text-[var(--text-primary)]">
        <Loader2 className="h-6 w-6 animate-spin text-[var(--accent-warm)]" />
        <div className="font-editorial text-xl tracking-wide">MeFit 3D</div>
        <div className="font-mono-tabular text-[11px] text-[var(--text-muted)]">
          正在初始化 MB-Lab 解剖级东亚真人网格、71 根骨骼与 114 组形态变形靶…
        </div>
      </div>
    );
  }

  return (
    <div
      data-theme={theme}
      className="relative h-screen w-screen overflow-hidden bg-[var(--bg-stage)] text-[var(--text-primary)] transition-colors duration-300"
    >
      {/* 100% Full-Bleed Architectural 3D Studio Stage */}
      <div className="absolute inset-0 z-0">
        <Viewport3D
          theme={theme}
          gender={measurements.gender}
          hairStyle={hairStyle}
          cc0Pack={cc0Pack}
          body={body}
          outfit={outfit}
          showOutfit={showOutfitInViewport}
          breezeEnabled={breezeEnabled}
          showHeatmap={showHeatmap}
          showTapeRings={showTapeRings}
          showRuler={showRuler}
          materialMode={materialMode}
          skinTone={skinTone}
          fabricColor={fabricColor}
          fabricType={fabricType}
          garmentPhotoUrl={
            garmentPhotos.find((photo) => photo.id === selectedGarmentPhotoId)?.url ?? null
          }
          removePhotoBackground={removePhotoBackground}
          photoBackgroundTolerance={photoBackgroundTolerance}
          cameraPreset={cameraPreset}
          cameraTrigger={cameraTrigger}
          autoRotate={autoRotate}
          zenMode={zenMode}
          snapshotTrigger={snapshotTrigger}
        />
      </div>

      {/* Floating Minimalist Editorial Top Navigation Bar */}
      <header className="pointer-events-none absolute inset-x-4 top-3.5 z-30 flex items-center justify-between gap-3">
        <div className="glass-pill pointer-events-auto flex h-11 items-center gap-3 rounded-full px-4">
          <div className="flex items-baseline gap-1.5">
            <span className="font-editorial text-[21px] font-semibold tracking-tight text-[var(--text-primary)]">
              MeFit 3D
            </span>
          </div>
          <span className="h-3.5 w-px bg-[var(--border-strong)]" />
          <div className="flex flex-col leading-none">
            <span className="text-[11px] font-medium tracking-wide text-[var(--text-primary)]">
              真人体型与服装试穿
            </span>
            <span className="mt-0.5 font-mono-tabular text-[8.5px] uppercase tracking-[0.14em] text-[var(--text-muted)]">
              Real-Time Morph & Cloth Sim
            </span>
          </div>
        </div>

        <nav className="glass-pill pointer-events-auto flex h-11 items-center gap-1 rounded-full p-1">
          <button
            onClick={() => handleSwitchTab('body')}
            className={`flex h-full items-center gap-2 rounded-full px-4 text-xs font-medium transition-all duration-200 ${
              activeTab === 'body'
                ? 'bg-[var(--accent)] text-[var(--accent-contrast)] shadow-sm'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <span className="font-mono-tabular text-[10px] opacity-65">01</span>
            真人身材建模
          </button>
          <button
            onClick={() => handleSwitchTab('tryon')}
            className={`flex h-full items-center gap-2 rounded-full px-4 text-xs font-medium transition-all duration-200 ${
              activeTab === 'tryon'
                ? 'bg-[var(--accent)] text-[var(--accent-contrast)] shadow-sm'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <span className="font-mono-tabular text-[10px] opacity-65">02</span>
            实时物理试衣
          </button>
        </nav>

        <div className="pointer-events-auto flex items-center gap-2">
          <div className="glass-pill flex h-11 items-center gap-0.5 rounded-full p-1">
            <button
              onClick={() => setTheme((t) => (t === 'atelier' ? 'obsidian' : 'atelier'))}
              title={theme === 'atelier' ? '切换碳黑高定暗室' : '切换展厅柔光模式'}
              className="flex h-9 items-center gap-1.5 rounded-full px-3 text-[11px] font-medium text-[var(--text-secondary)] transition hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
            >
              {theme === 'atelier' ? (
                <>
                  <Moon className="h-3.5 w-3.5" />
                  <span className="hidden xl:inline">暗室</span>
                </>
              ) : (
                <>
                  <Sun className="h-3.5 w-3.5 text-[var(--accent-warm)]" />
                  <span className="hidden xl:inline">柔光</span>
                </>
              )}
            </button>

            <button
              onClick={() => {
                setSnapshotTrigger((n) => n + 1);
                notify('已保存高清棚拍快照 PNG');
              }}
              title="保存当前 3D 棚拍高清快照"
              className="flex h-9 w-9 items-center justify-center rounded-full text-[var(--text-secondary)] transition hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
            >
              <Camera className="h-3.5 w-3.5" />
            </button>

            <button
              onClick={() => setZenMode((z) => !z)}
              title={zenMode ? '展开左右参数面板' : '专注画廊全屏展示'}
              className={`flex h-9 items-center gap-1.5 rounded-full px-3 text-[11px] font-medium transition ${
                zenMode
                  ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]'
              }`}
            >
              {zenMode ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
              <span className="hidden xl:inline">{zenMode ? '展开' : '画廊'}</span>
            </button>
          </div>

          <div className="relative">
            <button
              onClick={() => setShowExportMenu((v) => !v)}
              className="flex h-11 items-center gap-1.5 rounded-full bg-[var(--accent)] px-4 text-xs font-medium text-[var(--accent-contrast)] shadow-lg transition hover:opacity-90"
            >
              <Download className="h-3.5 w-3.5" />
              导出资产
            </button>
            {showExportMenu && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setShowExportMenu(false)} />
                <div className="glass-panel absolute right-0 top-13 z-50 w-52 rounded-2xl p-1.5">
                  <div className="px-2.5 py-1.5 font-mono-tabular text-[9px] uppercase tracking-[0.14em] text-[var(--text-muted)]">
                    Export 3D & Data
                  </div>
                  <button
                    onClick={handleExportGLB}
                    className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left text-xs text-[var(--text-primary)] transition hover:bg-[var(--surface-hover)]"
                  >
                    <span>三维模型 (.GLB)</span>
                    <span className="font-mono-tabular text-[10px] text-[var(--accent-warm)]">推荐</span>
                  </button>
                  <button
                    onClick={handleExportOBJ}
                    className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left text-xs text-[var(--text-primary)] transition hover:bg-[var(--surface-hover)]"
                  >
                    <span>通用网格 (.OBJ)</span>
                    <span className="font-mono-tabular text-[10px] text-[var(--text-muted)]">CAD</span>
                  </button>
                  <div className="my-1 h-px bg-[var(--border-hairline)]" />
                  <button
                    onClick={() => {
                      setShowExportMenu(false);
                      exportBodyProfileJSON(measurements);
                      notify('已导出量体尺寸档案 JSON');
                    }}
                    className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left text-xs text-[var(--text-secondary)] transition hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
                  >
                    <span>人体尺寸档案 (.JSON)</span>
                    <span className="font-mono-tabular text-[10px] text-[var(--text-muted)]">DATA</span>
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Center Compact Studio Controls Bar (Camera + Appearance + Hair + Overlays) */}
      <div className="pointer-events-none absolute inset-x-0 top-[64px] z-20 flex justify-center px-4">
        <div className="glass-pill pointer-events-auto flex flex-wrap items-center justify-center gap-1.5 rounded-full px-2.5 py-1">
          <div className="flex items-center gap-0.5">
            {(
              [
                ['threeQuarter', '3/4'],
                ['front', '正'],
                ['side', '侧'],
                ['back', '背'],
                ['bust', '特写'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                onClick={() => handleSelectCamera(id)}
                className={`rounded-full px-2 py-1 text-[11px] font-medium transition ${
                  cameraPreset === id
                    ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]'
                }`}
              >
                {label}
              </button>
            ))}
            <button
              onClick={() => setAutoRotate((v) => !v)}
              title="360° 展台匀速旋转"
              className={`ml-0.5 flex h-6 w-6 items-center justify-center rounded-full transition ${
                autoRotate
                  ? 'bg-[var(--accent-warm)] text-white'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]'
              }`}
            >
              <RotateCw className={`h-3 w-3 ${autoRotate ? 'animate-spin' : ''}`} />
            </button>
          </div>

          <span className="h-3.5 w-px bg-[var(--border-strong)]" />

          {/* Quick Posture Toggle (Closed-Leg Natural vs Lookbook Standing vs Measuring A-Pose) */}
          <div className="flex items-center gap-0.5">
            {(
              [
                ['natural', '并腿'],
                ['standing', '展厅'],
                ['apose', '展姿'],
              ] as const
            ).map(([pId, label]) => (
              <button
                key={pId}
                onClick={() => setBodyPose(pId)}
                title={
                  pId === 'natural'
                    ? '自然并腿立姿（双腿合拢、双臂自然下垂）'
                    : pId === 'standing'
                      ? '时尚展厅立姿（MB-Lab 放松自然站姿）'
                      : '标准量体展姿（A-Pose 便于检视腋下与腿围）'
                }
                className={`rounded-full px-2 py-1 text-[11px] font-medium transition ${
                  bodyPose === pId
                    ? 'bg-[var(--surface-hover)] font-semibold text-[var(--text-primary)] ring-1 ring-[var(--border-strong)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <span className="h-3.5 w-px bg-[var(--border-strong)]" />

          {/* Appearance Mode */}
          <div className="flex items-center gap-0.5">
            {(
              [
                ['skin', '真人'],
                ['clay', '雕塑'],
                ['linen', '人台'],
                ['wireframe', '网格'],
              ] as const
            ).map(([mode, label]) => (
              <button
                key={mode}
                onClick={() => setMaterialMode(mode)}
                className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition ${
                  materialMode === mode
                    ? 'bg-[var(--surface-hover)] font-semibold text-[var(--text-primary)] ring-1 ring-[var(--border-strong)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <span className="h-3.5 w-px bg-[var(--border-strong)]" />

          <div className="flex items-center gap-0.5">
            <button
              onClick={() => setShowTapeRings((v) => !v)}
              className={`flex items-center gap-1 rounded-full px-2 py-1 text-[11px] font-medium transition ${
                showTapeRings
                  ? 'bg-[var(--surface-hover)] text-[var(--text-primary)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Ruler className="h-3 w-3" />
              软尺
            </button>
            <button
              onClick={() => setShowRuler((v) => !v)}
              className={`flex items-center gap-1 rounded-full px-2 py-1 text-[11px] font-medium transition ${
                showRuler
                  ? 'bg-[var(--surface-hover)] text-[var(--text-primary)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Layers className="h-3 w-3" />
              标尺
            </button>
          </div>
        </div>
      </div>

      {/* Left Floating Frosted-Glass Drawer */}
      <aside
        className={`glass-panel absolute bottom-4 left-4 top-[72px] z-20 w-[296px] overflow-hidden rounded-2xl transition-all duration-300 ease-out ${
          zenMode ? '-translate-x-[330px] opacity-0 pointer-events-none' : 'translate-x-0 opacity-100'
        }`}
      >
        {activeTab === 'body' ? (
          <BodyControlPanel
            measurements={measurements}
            skinTone={skinTone}
            bodyPose={bodyPose}
            onChange={setMeasurements}
            onChangeSkinTone={setSkinTone}
            onChangeBodyPose={setBodyPose}
          />
        ) : (
          <GarmentControlPanel
            gender={measurements.gender}
            garment={garment}
            recommendedSize={fitReport.recommendedSize}
            fabricColor={fabricColor}
            fabricType={fabricType}
            garmentPresets={CC0_GARMENT_PRESETS.filter(
              (preset) => preset.gender === measurements.gender
            )}
            activeGarmentPresetId={activeGarmentPresetId}
            footwearPresets={CC0_FOOTWEAR_PRESETS}
            activeFootwearId={activeFootwearId}
            garmentPhotos={garmentPhotos}
            selectedGarmentPhotoId={selectedGarmentPhotoId}
            removePhotoBackground={removePhotoBackground}
            photoBackgroundTolerance={photoBackgroundTolerance}
            onChangeGarment={setGarment}
            onChangeColor={setFabricColor}
            onChangeFabricType={setFabricType}
            onSelectGarmentPreset={handleSelectGarmentPreset}
            onSelectFootwear={setActiveFootwearId}
            onSelectGarmentPhoto={handleSelectGarmentPhoto}
            onUploadGarmentPhoto={handleUploadGarmentPhoto}
            onDeleteGarmentPhoto={handleDeleteGarmentPhoto}
            onChangeRemovePhotoBackground={setRemovePhotoBackground}
            onChangePhotoBackgroundTolerance={setPhotoBackgroundTolerance}
          />
        )}
      </aside>

      {/* Right Floating Frosted-Glass Telemetry & Fit Diagnostics Drawer */}
      <aside
        className={`glass-panel absolute bottom-4 right-4 top-[72px] z-20 w-[332px] overflow-hidden rounded-2xl transition-all duration-300 ease-out ${
          zenMode ? 'translate-x-[360px] opacity-0 pointer-events-none' : 'translate-x-0 opacity-100'
        }`}
      >
        {activeTab === 'body' ? (
          <BodyInspectorPanel
            theme={theme}
            measurements={measurements}
            metrics={bodyMetrics}
            body={body}
          />
        ) : (
          <TryOnInspectorPanel
            theme={theme}
            blueprint={patternBlueprint}
            fitReport={fitReport}
            sizeLabel={garment.sizeLabel}
            onApplyRecommendedSize={handleSelectSize}
          />
        )}
      </aside>

      {/* Bottom-Center Floating Contextual Studio Dock (optically centered between drawers!) */}
      {activeTab === 'body' ? (
        <div
          style={{ left: zenMode ? '50%' : 'calc(50% - 18px)' }}
          className="glass-pill pointer-events-auto absolute bottom-4 z-20 flex -translate-x-1/2 items-center gap-3 rounded-full py-1.5 pl-4 pr-1.5 transition-all duration-300"
        >
          <div className="flex flex-nowrap items-center gap-2.5 whitespace-nowrap font-mono-tabular text-[11px]">
            <span className="text-[var(--text-secondary)]">
              H <strong className="text-[var(--text-primary)]">{measurements.height}</strong>
            </span>
            <span className="h-3 w-px bg-[var(--border-strong)]" />
            <span className="text-[var(--text-secondary)]">
              胸 <strong className="text-[var(--text-primary)]">{measurements.bust}</strong>
            </span>
            <span className="text-[var(--text-secondary)]">
              腰 <strong className="text-[var(--text-primary)]">{measurements.waist}</strong>
            </span>
            <span className="text-[var(--text-secondary)]">
              臀 <strong className="text-[var(--text-primary)]">{measurements.hip}</strong>
            </span>
            <span className="h-3 w-px bg-[var(--border-strong)]" />
            <span className="text-[var(--text-secondary)]">
              肩 <strong className="text-[var(--text-primary)]">{measurements.shoulderWidth}</strong>
            </span>
          </div>
          <button
            onClick={() => handleSwitchTab('tryon')}
            className="flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-[var(--accent)] px-3.5 py-1.5 text-xs font-medium text-[var(--accent-contrast)] transition hover:opacity-90"
          >
            实时物理试衣
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : (
        <div
          style={{ left: zenMode ? '50%' : 'calc(50% - 18px)' }}
          className="glass-pill pointer-events-auto absolute bottom-4 z-20 flex -translate-x-1/2 flex-col gap-2 rounded-2xl px-4 py-2 transition-all duration-300"
        >
          {showHeatmap && (
            <div className="flex items-center justify-between gap-3 border-b border-[var(--border-hairline)] pb-1.5 text-[10px]">
              <span className="font-medium text-[var(--text-secondary)]">实穿松紧应力分布</span>
              <div className="flex flex-1 items-center gap-2">
                <span className="text-sky-600 dark:text-sky-400">宽松</span>
                <div className="h-1.5 flex-1 rounded-full bg-gradient-to-r from-sky-500 via-emerald-500 via-60% to-rose-500" />
                <span className="text-rose-600 dark:text-rose-400">紧绷预警</span>
              </div>
            </div>
          )}

          <div className="flex flex-nowrap items-center gap-3 whitespace-nowrap">
            {/* Live Instant Size Switcher for effortless S/M/L/XL visual comparison! */}
            <div className="flex items-center gap-1">
              <span className="mr-1 text-[10.5px] font-medium text-[var(--text-muted)]">尺码对比</span>
              {STANDARD_SIZES.map((sz) => {
                const active = garment.sizeLabel === sz;
                const isRec = fitReport.recommendedSize === sz;
                return (
                  <button
                    key={sz}
                    onClick={() => handleSelectSize(sz)}
                    className={`font-mono-tabular relative rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                      active
                        ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                        : 'bg-[var(--surface-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {sz}
                    {isRec && (
                      <span className="absolute -right-0.5 -top-0.5 h-1.5 w-1.5 rounded-full bg-emerald-500" />
                    )}
                  </button>
                );
              })}
            </div>

            <span className="h-4 w-px bg-[var(--border-strong)]" />

            <div className="flex items-center gap-1">
              <button
                onClick={() => setBreezeEnabled((v) => !v)}
                title="开启/关闭实时微风布料垂坠模拟"
                className={`flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium transition ${
                  breezeEnabled
                    ? 'bg-[var(--surface-hover)] text-[var(--text-primary)] ring-1 ring-[var(--border-strong)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Wind className="h-3.5 w-3.5 text-[var(--accent-warm)]" />
                微风动态
              </button>
              <button
                onClick={() => {
                  outfit?.triggerDrop();
                  notify('已释放布料重力垂落演示');
                }}
                title="提起并释放布料，实时观察重力自然下垂与褶皱成型"
                className="flex items-center gap-1 rounded-full bg-[var(--surface-subtle)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-secondary)] transition hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
              >
                <ArrowDownToLine className="h-3.5 w-3.5 text-[var(--accent-warm)]" />
                重力重垂
              </button>
              <button
                onClick={() => setShowHeatmap((v) => !v)}
                className={`flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium transition ${
                  showHeatmap
                    ? 'bg-[var(--accent-terracotta)] text-white'
                    : 'bg-[var(--surface-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Flame className="h-3.5 w-3.5" />
                热力图
              </button>
              <button
                onClick={() => setHideOutfitTemp((v) => !v)}
                title="隐藏/显示衣服以对比素体"
                className={`flex h-7 w-7 items-center justify-center rounded-full transition ${
                  hideOutfitTemp
                    ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]'
                }`}
              >
                {hideOutfitTemp ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              </button>
            </div>
          </div>
        </div>
      )}

      {toastMsg && (
        <div className="glass-pill pointer-events-none absolute left-1/2 top-[116px] z-40 -translate-x-1/2 rounded-full px-4 py-1.5 text-xs font-medium text-[var(--text-primary)]">
          {toastMsg}
        </div>
      )}
    </div>
  );
}

export default App;
