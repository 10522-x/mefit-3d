import React, { useState } from 'react';
import { Camera, ClipboardPaste, ImagePlus, Sparkles, X } from 'lucide-react';
import { Gender } from '../types/body';
import {
  FabricType,
  GarmentCategory,
  GarmentMeasurements,
  StandardSize,
} from '../types/garment';
import {
  FABRIC_SWATCHES,
  FABRIC_TYPES,
  GARMENT_CATEGORIES,
  getDefaultGarment,
  getSizeChart,
  parseGarmentSizeText,
  STANDARD_SIZES,
} from '../engine/garmentPresets';
import { CC0FootwearPreset, CC0GarmentPreset } from '../engine/cc0GarmentCatalog';
import { PrecisionSlider } from './PrecisionSlider';

interface GarmentPhotoOption {
  id: string;
  name: string;
  category: GarmentCategory;
  url: string;
}

interface GarmentControlPanelProps {
  gender: Gender;
  garment: GarmentMeasurements;
  recommendedSize: StandardSize;
  fabricColor: string;
  fabricType: FabricType;
  garmentPresets: CC0GarmentPreset[];
  activeGarmentPresetId: string;
  footwearPresets: CC0FootwearPreset[];
  activeFootwearId: string;
  garmentPhotos: GarmentPhotoOption[];
  selectedGarmentPhotoId: string | null;
  removePhotoBackground: boolean;
  photoBackgroundTolerance: number;
  onChangeGarment: (next: GarmentMeasurements) => void;
  onChangeColor: (hex: string) => void;
  onChangeFabricType: (t: FabricType) => void;
  onSelectGarmentPreset: (id: string) => void;
  onSelectFootwear: (id: string) => void;
  onSelectGarmentPhoto: (id: string | null) => void;
  onUploadGarmentPhoto: (file: File) => void;
  onDeleteGarmentPhoto: (id: string) => void;
  onChangeRemovePhotoBackground: (enabled: boolean) => void;
  onChangePhotoBackgroundTolerance: (value: number) => void;
}

export const GarmentControlPanel: React.FC<GarmentControlPanelProps> = ({
  gender,
  garment,
  recommendedSize,
  fabricColor,
  fabricType,
  garmentPresets,
  activeGarmentPresetId,
  footwearPresets,
  activeFootwearId,
  garmentPhotos,
  selectedGarmentPhotoId,
  removePhotoBackground,
  photoBackgroundTolerance,
  onChangeGarment,
  onChangeColor,
  onChangeFabricType,
  onSelectGarmentPreset,
  onSelectFootwear,
  onSelectGarmentPhoto,
  onUploadGarmentPhoto,
  onDeleteGarmentPhoto,
  onChangeRemovePhotoBackground,
  onChangePhotoBackgroundTolerance,
}) => {
  const [showPaste, setShowPaste] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [parseFeedback, setParseFeedback] = useState<string | null>(null);

  const handleSelectCategory = (cat: GarmentCategory) => {
    const size = STANDARD_SIZES.includes(garment.sizeLabel as StandardSize)
      ? (garment.sizeLabel as StandardSize)
      : 'M';
    const options = garmentPresets.filter((preset) =>
      cat === 'trousers'
        ? preset.bottomCategory === 'trousers'
        : cat === 'dress'
          ? preset.bottomCategory === 'dress'
          : preset.topCategory === cat
    );
    const nextPreset =
      options.find((preset) => preset.id === activeGarmentPresetId) ?? options[0];
    if (nextPreset) onSelectGarmentPreset(nextPreset.id);
    onChangeGarment(getDefaultGarment(cat, gender, size));
  };

  const handleSelectSize = (size: StandardSize) => {
    const chart = getSizeChart(garment.category, gender);
    onChangeGarment({ ...chart[size] });
  };

  type SilhouetteMode = 'slim' | 'relaxed' | 'oversize';
  const handleSelectSilhouette = (mode: SilhouetteMode) => {
    const baseSize: StandardSize = STANDARD_SIZES.includes(garment.sizeLabel as StandardSize)
      ? (garment.sizeLabel as StandardSize)
      : 'M';
    const base = getDefaultGarment(garment.category, gender, baseSize);

    if (garment.category === 'trousers') {
      if (mode === 'slim') {
        onChangeGarment({
          ...base,
          sizeLabel: `${baseSize}·修身`,
          hip: Math.max(84, base.hip - 4),
          thigh: Math.max(48, base.thigh - 5),
          hemWidth: Math.max(32, base.hemWidth - 10),
        });
      } else if (mode === 'relaxed') {
        onChangeGarment({ ...base, sizeLabel: baseSize });
      } else {
        onChangeGarment({
          ...base,
          sizeLabel: `${baseSize}·阔腿`,
          hip: Math.min(140, base.hip + 8),
          thigh: Math.min(82, base.thigh + 10),
          hemWidth: Math.min(64, base.hemWidth + 12),
        });
      }
      return;
    }

    if (garment.category === 'dress') {
      if (mode === 'slim') {
        onChangeGarment({
          ...base,
          sizeLabel: `${baseSize}·修身`,
          chest: Math.max(78, base.chest - 4),
          waist: Math.max(60, base.waist - 5),
          hemWidth: Math.max(118, base.hemWidth - 30),
        });
      } else if (mode === 'relaxed') {
        onChangeGarment({ ...base, sizeLabel: baseSize });
      } else {
        onChangeGarment({
          ...base,
          sizeLabel: `${baseSize}·廓形`,
          chest: Math.min(134, base.chest + 8),
          waist: Math.min(110, base.waist + 10),
          hemWidth: Math.min(196, base.hemWidth + 32),
        });
      }
      return;
    }

    // T-shirt & Sweatshirt
    if (mode === 'slim') {
      onChangeGarment({
        ...base,
        sizeLabel: `${baseSize}·修身`,
        chest: Math.max(82, base.chest - 10),
        waist: Math.max(76, base.waist - 12),
        hip: Math.max(82, base.hip - 10),
        hemWidth: Math.max(82, base.hemWidth - 10),
        shoulderWidth: Math.max(35, base.shoulderWidth - 3),
        cuff: Math.max(20, base.cuff - 4),
      });
    } else if (mode === 'relaxed') {
      onChangeGarment({ ...base, sizeLabel: baseSize });
    } else {
      onChangeGarment({
        ...base,
        sizeLabel: `${baseSize}·阔版`,
        length: Math.min(86, base.length + 5),
        chest: Math.min(140, base.chest + 14),
        waist: Math.min(138, base.waist + 14),
        hip: Math.min(140, base.hip + 14),
        hemWidth: Math.min(140, base.hemWidth + 14),
        shoulderWidth: Math.min(62, base.shoulderWidth + 5.5),
        sleeveLength: Math.min(66, base.sleeveLength + (garment.category === 'tshirt' ? 4 : 2)),
        cuff: Math.min(46, base.cuff + 5),
      });
    }
  };

  const updateNum = (key: keyof GarmentMeasurements, val: number) => {
    const next = { ...garment, [key]: val, sizeLabel: '自定义' };
    if ((garment.category === 'tshirt' || garment.category === 'sweatshirt') && key === 'chest') {
      next.waist = Math.round((val - 3) * 10) / 10;
      next.hip = val;
      next.hemWidth = val;
    }
    onChangeGarment(next);
  };

  const handleParse = () => {
    const { updated, matchedFields } = parseGarmentSizeText(pasteText, garment);
    if (matchedFields.length === 0) {
      setParseFeedback('未识别到衣物尺寸，示例：M码 衣长66 胸围104 肩宽45 袖长21');
      return;
    }
    onChangeGarment({ ...garment, ...updated });
    setParseFeedback(`已提取 ${matchedFields.length} 项：${matchedFields.join('、')}`);
  };

  const handleUploadReference = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) onUploadGarmentPhoto(file);
    e.target.value = '';
  };

  const garmentOptions = garmentPresets.filter((preset) =>
    garment.category === 'trousers'
      ? preset.bottomCategory === 'trousers'
      : garment.category === 'dress'
        ? preset.bottomCategory === 'dress'
        : preset.topCategory === garment.category
  );
  const isTrousers = garment.category === 'trousers';
  const isDress = garment.category === 'dress';

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <div className="shrink-0 space-y-2.5 border-b border-[var(--border-hairline)] p-3.5">
        <div>
          <div className="font-mono-tabular text-[9px] uppercase tracking-[0.16em] text-[var(--text-muted)]">
            Live Outfit Fitting
          </div>
          <h2 className="text-xs font-semibold text-[var(--text-primary)]">选择试穿单品与尺码</h2>
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          {GARMENT_CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              onClick={() => handleSelectCategory(cat.id)}
              className={`rounded-xl border px-2.5 py-2 text-left transition ${
                garment.category === cat.id
                  ? 'border-[var(--accent)] bg-[var(--surface-hover)] shadow-xs'
                  : 'border-[var(--border-hairline)] bg-[var(--surface-card)] hover:border-[var(--border-strong)]'
              }`}
            >
              <div className="text-[11.5px] font-semibold text-[var(--text-primary)]">
                {cat.label}
              </div>
              <div className="truncate text-[9.5px] text-[var(--text-muted)]">
                {cat.id === 'dress' ? '预设上衣搭配裙装' : cat.id === 'trousers' ? '预设下装搭配上衣' : '预设上衣搭配下装'}
              </div>
            </button>
          ))}
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between text-[10.5px]">
            <span className="text-[var(--text-secondary)]">实时尺码试穿切换</span>
            <button
              onClick={() => handleSelectSize(recommendedSize)}
              className="flex items-center gap-1 font-medium text-emerald-600 hover:underline dark:text-emerald-400"
            >
              <Sparkles className="h-3 w-3" />
              推荐 {recommendedSize}
            </button>
          </div>
          <div className="grid grid-cols-6 gap-1">
            {STANDARD_SIZES.map((sz) => {
              const active = garment.sizeLabel === sz;
              const isRec = recommendedSize === sz;
              return (
                <button
                  key={sz}
                  onClick={() => handleSelectSize(sz)}
                  className={`font-mono-tabular relative rounded-lg border py-1.5 text-[11px] font-semibold transition ${
                    active
                      ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-contrast)]'
                      : 'border-[var(--border-hairline)] bg-[var(--surface-card)] text-[var(--text-primary)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  {sz}
                  {isRec && (
                    <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-emerald-500 ring-2 ring-[var(--bg-stage)]" />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* 1-Click Tailoring Silhouette Cut (Slim / Relaxed Straight / Oversize Wide-Leg) */}
        <div className="grid grid-cols-3 gap-1">
          {(
            [
              {
                id: 'slim' as const,
                label: isTrousers ? '修身直筒' : '合体修身',
                match: garment.sizeLabel.includes('修身'),
              },
              {
                id: 'relaxed' as const,
                label: isTrousers ? '标准直筒' : isDress ? '优雅 A 字' : '宽松直筒',
                match: STANDARD_SIZES.includes(garment.sizeLabel as StandardSize),
              },
              {
                id: 'oversize' as const,
                label: isTrousers ? '阔腿廓形' : isDress ? '宽松伞裙' : 'Oversize',
                match: garment.sizeLabel.includes('阔') || garment.sizeLabel.includes('廓'),
              },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              onClick={() => handleSelectSilhouette(item.id)}
              className={`rounded-lg border py-1 text-[10.5px] font-medium transition ${
                item.match
                  ? 'border-[var(--accent-warm)] bg-[var(--surface-hover)] text-[var(--text-primary)]'
                  : 'border-[var(--border-hairline)] bg-[var(--surface-subtle)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <button
          onClick={() => setShowPaste((v) => !v)}
          className={`flex w-full items-center justify-center gap-1.5 rounded-xl border py-1.5 text-[11.5px] font-medium transition ${
            showPaste
              ? 'border-[var(--accent-warm)] bg-[var(--surface-hover)] text-[var(--text-primary)]'
              : 'border-[var(--border-hairline)] bg-[var(--surface-subtle)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
          }`}
        >
          <ClipboardPaste className="h-3.5 w-3.5 text-[var(--accent-warm)]" />
          粘贴网购商品尺码表文本
        </button>

        {showPaste && (
          <div className="space-y-2 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-card)] p-2.5">
            <div className="flex items-center justify-between text-[10px] text-[var(--text-muted)]">
              <span>支持淘宝 / 京东 / 优衣库尺码行</span>
              <button
                onClick={() =>
                  setPasteText(
                    isTrousers
                      ? 'M码 裤长101 腰围70 臀围98 大腿围59 裤脚围42'
                      : isDress
                        ? 'S码 裙长100 胸围86 腰围66 臀围98 肩宽37 袖长18 下摆144'
                        : 'L码 衣长71 胸围110 肩宽48 袖长23 袖口38'
                  )
                }
                className="font-medium text-[var(--accent-warm)] hover:underline"
              >
                填入示例
              </button>
            </div>
            <textarea
              rows={2}
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              placeholder="例如：L码 衣长70 胸围108 肩宽47 袖长22..."
              className="font-mono-tabular w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-subtle)] px-2 py-1.5 text-[11px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-warm)] focus:outline-none"
            />
            <button
              onClick={handleParse}
              className="w-full rounded-lg bg-[var(--accent)] py-1.5 text-xs font-medium text-[var(--accent-contrast)] transition hover:opacity-90"
            >
              解析并实时物理试穿
            </button>
            {parseFeedback && <p className="text-[10.5px] text-[var(--accent-warm)]">{parseFeedback}</p>}
          </div>
        )}
      </div>

      <div className="flex-1 space-y-3.5 overflow-y-auto p-3.5">
        <section className="space-y-2 rounded-lg border border-dashed border-[var(--border-strong)] bg-[var(--surface-subtle)] p-2">
          <div className="flex items-center gap-2">
            <div className="flex h-12 w-10 shrink-0 items-center justify-center rounded bg-[var(--surface-card)] text-[var(--text-muted)]">
              <Camera className="h-4 w-4" />
            </div>
            <div className="min-w-0 flex-1">
              <label
                htmlFor="garment-photo-upload"
                className="flex cursor-pointer items-center gap-1.5 text-[11px] font-medium text-[var(--text-primary)] hover:text-[var(--accent-warm)]"
              >
                <ImagePlus className="h-3.5 w-3.5" />
                拍照 / 上传一件衣服
              </label>
              <p id="garment-photo-help" className="mt-0.5 text-[9px] leading-3.5 text-[var(--text-muted)]">
                保存到本地衣橱，并映射到当前 3D 版型
              </p>
            </div>
          </div>
          <input
            id="garment-photo-upload"
            name="garment-photo-upload"
            type="file"
            accept="image/*"
            capture="environment"
            onChange={handleUploadReference}
            className="sr-only"
            aria-describedby="garment-photo-help"
          />
          <label className="flex cursor-pointer items-center gap-2 text-[10px] text-[var(--text-secondary)]">
            <input
              type="checkbox"
              checked={removePhotoBackground}
              onChange={(event) => onChangeRemovePhotoBackground(event.target.checked)}
              className="accent-[var(--accent)]"
            />
            自动清理纯色背景
          </label>
          {removePhotoBackground && (
            <PrecisionSlider
              label="背景清理强度"
              value={photoBackgroundTolerance}
              min={18}
              max={86}
              step={1}
              onChange={onChangePhotoBackgroundTolerance}
            />
          )}
        </section>

        {garmentPhotos.length > 0 && (
          <section className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-mono-tabular text-[9.5px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
                我的衣橱
              </span>
              <span className="text-[9px] text-[var(--text-muted)]">{garmentPhotos.length} 件</span>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {garmentPhotos.map((photo) => {
                const selected = photo.id === selectedGarmentPhotoId;
                return (
                  <div
                    key={photo.id}
                    className={`relative overflow-hidden rounded-lg border ${
                      selected
                        ? 'border-[var(--accent)] bg-[var(--surface-hover)]'
                        : 'border-[var(--border-hairline)] bg-[var(--surface-card)]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectGarmentPhoto(selected ? null : photo.id)}
                      className="block w-full text-left"
                    >
                      <img src={photo.url} alt={photo.name} className="aspect-square w-full object-contain" />
                      <span className="block truncate px-1 py-1 text-[9px] text-[var(--text-primary)]">
                        {photo.name}
                      </span>
                    </button>
                    <button
                      type="button"
                      title={`删除 ${photo.name}`}
                      aria-label={`删除 ${photo.name}`}
                      onClick={() => onDeleteGarmentPhoto(photo.id)}
                      className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-black/55 text-white hover:bg-rose-600"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                );
              })}
            </div>
            <p className="text-[9px] leading-3.5 text-[var(--text-muted)]">
              选中的照片会作为主衣片的颜色与图案，版型、尺寸和垂感由当前 3D 衣片控制。
            </p>
          </section>
        )}

        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="font-mono-tabular text-[9.5px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
              预设成衣
            </span>
            <span className="font-mono-tabular text-[9px] text-[var(--text-muted)]">
              CC0 · {garmentOptions.length} 款
            </span>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {garmentOptions.map((preset) => {
              const selected = preset.id === activeGarmentPresetId;
              return (
                <button
                  key={preset.id}
                  onClick={() => onSelectGarmentPreset(preset.id)}
                  className={`overflow-hidden rounded-lg border text-left transition ${
                    selected
                      ? 'border-[var(--accent)] bg-[var(--surface-hover)]'
                      : 'border-[var(--border-hairline)] bg-[var(--surface-card)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  <div className="flex aspect-[1.55/1] items-center justify-center bg-white">
                    <img
                      src={preset.thumbnail}
                      alt={preset.name}
                      className="h-full w-full object-contain"
                    />
                  </div>
                  <div className="px-1.5 py-1">
                    <div className="truncate text-[10px] font-semibold text-[var(--text-primary)]">
                      {preset.name}
                    </div>
                    <div className="truncate text-[8.5px] text-[var(--text-muted)]">
                      {preset.description}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Flat Garment Sliders */}
        <div className="atelier-card space-y-3 rounded-xl p-3">
          <div className="flex items-center justify-between">
            <span className="font-mono-tabular text-[9.5px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
              Garment Dimensions
            </span>
            <span className="font-mono-tabular text-[10px] font-medium text-[var(--accent-warm)]">
              SIZE {garment.sizeLabel}
            </span>
          </div>

          {!isTrousers ? (
            <>
              <PrecisionSlider
                label={isDress ? '裙长 Length' : '衣长 Length'}
                value={garment.length}
                min={isDress ? 72 : 44}
                max={isDress ? 132 : 88}
                step={0.5}
                onChange={(v) => updateNum('length', v)}
              />
              <PrecisionSlider
                label="成衣胸围 Chest"
                value={garment.chest}
                min={74}
                max={142}
                step={0.5}
                accentColor="#2563eb"
                onChange={(v) => updateNum('chest', v)}
              />
              {isDress && (
                <>
                  <PrecisionSlider
                    label="成衣腰围 Waist"
                    value={garment.waist}
                    min={56}
                    max={120}
                    step={0.5}
                    accentColor="#059669"
                    onChange={(v) => updateNum('waist', v)}
                  />
                  <PrecisionSlider
                    label="成衣臀围 Hip"
                    value={garment.hip}
                    min={80}
                    max={140}
                    step={0.5}
                    accentColor="#d97706"
                    onChange={(v) => updateNum('hip', v)}
                  />
                </>
              )}
              <PrecisionSlider
                label="成衣肩宽 Shoulder"
                value={garment.shoulderWidth}
                min={32}
                max={64}
                step={0.5}
                accentColor="#e11d48"
                onChange={(v) => updateNum('shoulderWidth', v)}
              />
              <PrecisionSlider
                label="袖长 Sleeve"
                value={garment.sleeveLength}
                min={14}
                max={68}
                step={0.5}
                accentColor="#7c3aed"
                onChange={(v) => updateNum('sleeveLength', v)}
              />
              <PrecisionSlider
                label="袖口围 Cuff"
                value={garment.cuff}
                min={16}
                max={48}
                step={0.5}
                onChange={(v) => updateNum('cuff', v)}
              />
              <PrecisionSlider
                label={isDress ? '裙摆围 Skirt Hem' : '下摆围 Hem'}
                value={garment.hemWidth}
                min={76}
                max={isDress ? 200 : 142}
                step={1}
                onChange={(v) => updateNum('hemWidth', v)}
              />
            </>
          ) : (
            <>
              <PrecisionSlider
                label="裤长 Outseam"
                value={garment.length}
                min={70}
                max={120}
                step={0.5}
                onChange={(v) => updateNum('length', v)}
              />
              <PrecisionSlider
                label="裤腰围 Waist"
                value={garment.waist}
                min={56}
                max={124}
                step={0.5}
                accentColor="#059669"
                onChange={(v) => updateNum('waist', v)}
              />
              <PrecisionSlider
                label="裤臀围 Hip"
                value={garment.hip}
                min={80}
                max={142}
                step={0.5}
                accentColor="#d97706"
                onChange={(v) => updateNum('hip', v)}
              />
              <PrecisionSlider
                label="大腿围 Thigh"
                value={garment.thigh}
                min={44}
                max={86}
                step={0.5}
                accentColor="#ea580c"
                onChange={(v) => updateNum('thigh', v)}
              />
              <PrecisionSlider
                label="裤脚围 Opening"
                value={garment.hemWidth}
                min={26}
                max={68}
                step={0.5}
                onChange={(v) => updateNum('hemWidth', v)}
              />
            </>
          )}
        </div>

        <section className="space-y-2">
          <div className="font-mono-tabular text-[9.5px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
            鞋履预设
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {footwearPresets.map((shoe) => {
              const selected = shoe.id === activeFootwearId;
              return (
                <button
                  key={shoe.id}
                  onClick={() => onSelectFootwear(shoe.id)}
                  className={`overflow-hidden rounded-lg border transition ${
                    selected
                      ? 'border-[var(--accent)] bg-[var(--surface-hover)]'
                      : 'border-[var(--border-hairline)] bg-[var(--surface-card)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  <div className="flex aspect-[1.35/1] items-center justify-center bg-white">
                    <img
                      src={shoe.thumbnail}
                      alt={shoe.name}
                      className="h-full w-full object-contain"
                    />
                  </div>
                  <span className="block truncate px-1 py-1 text-[9px] text-[var(--text-primary)]">
                    {shoe.name}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        <section className="space-y-2.5 border-t border-[var(--border-hairline)] pt-3">
          <div className="font-mono-tabular text-[9.5px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
            面料与松量
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {FABRIC_SWATCHES.map((sw) => {
              const selected = fabricColor === sw.hex;
              return (
                <button
                  key={sw.id}
                  onClick={() => onChangeColor(sw.hex)}
                  className={`flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-[11px] transition ${
                    selected
                      ? 'border-[var(--accent)] bg-[var(--surface-hover)] font-medium text-[var(--text-primary)]'
                      : 'border-[var(--border-hairline)] bg-[var(--surface-subtle)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  <span
                    className="h-3.5 w-3.5 shrink-0 rounded-full border border-black/20"
                    style={{ backgroundColor: sw.hex }}
                  />
                  <span className="truncate">{sw.name}</span>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            {FABRIC_TYPES.map((ft) => (
              <button
                key={ft.id}
                onClick={() => onChangeFabricType(ft.id)}
                className={`rounded-lg border py-1.5 text-[11px] font-medium transition ${
                  fabricType === ft.id
                    ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-contrast)]'
                    : 'border-[var(--border-hairline)] bg-[var(--surface-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {ft.label}
              </button>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
};
