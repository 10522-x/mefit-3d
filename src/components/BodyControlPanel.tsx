import React, { useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  FileUp,
  Link2,
  Link2Off,
  RotateCcw,
  Upload,
} from 'lucide-react';
import { BodyMeasurements, BodyPose, Gender, SkinTone } from '../types/body';
import {
  BODY_PRESETS,
  estimateBodyFromHeightWeight,
  parseBodyMeasurementText,
} from '../engine/anthropometry';
import { SKIN_TONE_PALETTE } from '../engine/skinTextureComposer';
import { PrecisionSlider } from './PrecisionSlider';

interface BodyControlPanelProps {
  measurements: BodyMeasurements;
  skinTone: SkinTone;
  bodyPose: BodyPose;
  onChange: (next: BodyMeasurements) => void;
  onChangeSkinTone: (tone: SkinTone) => void;
  onChangeBodyPose: (pose: BodyPose) => void;
}

export const BodyControlPanel: React.FC<BodyControlPanelProps> = ({
  measurements,
  skinTone,
  bodyPose,
  onChange,
  onChangeSkinTone,
  onChangeBodyPose,
}) => {
  const [autoLink, setAutoLink] = useState(true);
  const [showAdvanced, setShowAdvanced] = useState(true);
  const [showImport, setShowImport] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [importFeedback, setImportFeedback] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const updateField = <K extends keyof BodyMeasurements>(key: K, value: BodyMeasurements[K]) => {
    if (autoLink && (key === 'height' || key === 'weight')) {
      const nextH = key === 'height' ? (value as number) : measurements.height;
      const nextW = key === 'weight' ? (value as number) : measurements.weight;
      onChange(estimateBodyFromHeightWeight(measurements.gender, nextH, nextW));
      return;
    }
    const next = { ...measurements, [key]: value };
    if (key === 'bust' && next.underbust > (value as number) - 3) {
      next.underbust = Math.max(58, Math.round(((value as number) - 6) * 10) / 10);
    }
    if (key === 'underbust' && (value as number) > next.bust - 3) {
      next.bust = Math.min(135, Math.round(((value as number) + 4) * 10) / 10);
    }
    onChange(next);
  };

  const switchGender = (gender: Gender) => {
    if (gender === measurements.gender) return;
    const preset = BODY_PRESETS.find((p) => p.measurements.gender === gender)!;
    onChange({ ...preset.measurements });
  };

  const handleParseText = () => {
    const { updated, matchedFields } = parseBodyMeasurementText(pasteText, measurements);
    if (matchedFields.length === 0) {
      setImportFeedback('未识别到有效尺寸，示例：身高168 体重54 胸围88 腰围64 臀围92 肩宽39');
      return;
    }
    let base = { ...measurements };
    if (
      (updated.height !== undefined || updated.weight !== undefined) &&
      updated.bust === undefined &&
      updated.waist === undefined &&
      updated.hip === undefined
    ) {
      base = estimateBodyFromHeightWeight(
        updated.gender ?? measurements.gender,
        updated.height ?? measurements.height,
        updated.weight ?? measurements.weight
      );
    }
    onChange({ ...base, ...updated });
    setImportFeedback(`已精准重建 ${matchedFields.length} 项：${matchedFields.join('、')}`);
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result ?? '');
      setPasteText(content);
      const { updated, matchedFields } = parseBodyMeasurementText(content, measurements);
      if (matchedFields.length > 0) {
        onChange({ ...measurements, ...updated });
        setImportFeedback(`已从 ${file.name} 导入 ${matchedFields.length} 项尺寸`);
      } else {
        setImportFeedback(`未能从 ${file.name} 解析到尺寸字段`);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const genderPresets = BODY_PRESETS.filter((p) => p.measurements.gender === measurements.gender);

  return (
    <div className="flex h-full flex-col overflow-hidden">
      {/* Header & Gender Segment */}
      <div className="shrink-0 space-y-2.5 border-b border-[var(--border-hairline)] p-3.5">
        <div className="flex items-center justify-between">
          <div>
            <div className="font-mono-tabular text-[9px] uppercase tracking-[0.16em] text-[var(--text-muted)]">
              Anthropometry
            </div>
            <h2 className="text-xs font-semibold text-[var(--text-primary)]">量体参数定制</h2>
          </div>
          <div className="flex items-center gap-1">
            <button
              onClick={() => fileInputRef.current?.click()}
              title="上传 JSON / TXT / CSV 尺寸文件"
              className="flex h-7 w-7 items-center justify-center rounded-full border border-[var(--border-hairline)] bg-[var(--surface-subtle)] text-[var(--text-secondary)] transition hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
            >
              <FileUp className="h-3.5 w-3.5" />
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,.txt,.csv"
              onChange={handleFileUpload}
              className="hidden"
            />
            <button
              onClick={() => onChange({ ...genderPresets[0].measurements })}
              title="重置标准人台"
              className="flex h-7 w-7 items-center justify-center rounded-full border border-[var(--border-hairline)] bg-[var(--surface-subtle)] text-[var(--text-secondary)] transition hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-1 rounded-full border border-[var(--border-hairline)] bg-[var(--surface-subtle)] p-0.5">
          {(
            [
              ['female', '女性骨架'],
              ['male', '男性骨架'],
            ] as const
          ).map(([g, label]) => (
            <button
              key={g}
              onClick={() => switchGender(g)}
              className={`rounded-full py-1.5 text-[11.5px] font-medium transition ${
                measurements.gender === g
                  ? 'bg-[var(--accent)] text-[var(--accent-contrast)] shadow-sm'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <button
          onClick={() => setShowImport((v) => !v)}
          className={`flex w-full items-center justify-center gap-1.5 rounded-xl border py-1.5 text-[11.5px] font-medium transition ${
            showImport
              ? 'border-[var(--accent-warm)] bg-[var(--surface-hover)] text-[var(--text-primary)]'
              : 'border-[var(--border-hairline)] bg-[var(--surface-subtle)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
          }`}
        >
          <Upload className="h-3.5 w-3.5 text-[var(--accent-warm)]" />
          粘贴 / 导入量体文本
        </button>

        {showImport && (
          <div className="space-y-2 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-card)] p-2.5">
            <div className="flex items-center justify-between text-[10px] text-[var(--text-muted)]">
              <span>支持三围简写、文本或 JSON</span>
              <button
                onClick={() =>
                  setPasteText(
                    measurements.gender === 'female'
                      ? '女 身高168 体重54 三围 88/63/94 下胸围74 肩宽39 腿长79 大腿围53 小腿围34'
                      : '男 身高180 体重75 胸围102 腰围80 臀围97 肩宽47 腿长83 上臂围34 大腿围57'
                  )
                }
                className="font-medium text-[var(--accent-warm)] hover:underline"
              >
                填入示例
              </button>
            </div>
            <textarea
              rows={3}
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              placeholder="例如：身高168 体重54 胸围88 腰围64 臀围92 肩宽39..."
              className="font-mono-tabular w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-subtle)] px-2 py-1.5 text-[11px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-warm)] focus:outline-none"
            />
            <button
              onClick={handleParseText}
              className="w-full rounded-lg bg-[var(--accent)] py-1.5 text-xs font-medium text-[var(--accent-contrast)] transition hover:opacity-90"
            >
              解析并重建 3D 人体
            </button>
            {importFeedback && (
              <p className="text-[10.5px] leading-snug text-[var(--accent-warm)]">
                {importFeedback}
              </p>
            )}
          </div>
        )}
      </div>

      {/* Scrollable Parameter Sections */}
      <div className="flex-1 space-y-3.5 overflow-y-auto p-3.5">
        {/* Appearance: Skin Tone & Hairstyle */}
        <div className="atelier-card space-y-2 rounded-xl p-2.5">
          <div className="flex items-center justify-between">
            <span className="font-mono-tabular text-[9px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
              Appearance · 肤色与站姿
            </span>
            <div className="flex items-center gap-1.5">
              {(Object.keys(SKIN_TONE_PALETTE) as SkinTone[]).map((tone) => (
                <button
                  key={tone}
                  title={`肤色：${SKIN_TONE_PALETTE[tone].label}`}
                  onClick={() => onChangeSkinTone(tone)}
                  className={`h-4 w-4 rounded-full border transition ${
                    skinTone === tone
                      ? 'scale-115 border-[var(--accent)] ring-2 ring-[var(--accent-warm)]/40'
                      : 'border-black/20 hover:scale-105'
                  }`}
                  style={{ backgroundColor: SKIN_TONE_PALETTE[tone].baseHex }}
                />
              ))}
            </div>
          </div>
          <div className="grid grid-cols-3 gap-1 pt-0.5">
            {(
              [
                ['natural', '并腿立姿'],
                ['standing', '展厅立姿'],
                ['apose', '量体展姿'],
              ] as const
            ).map(([pId, label]) => (
              <button
                key={pId}
                onClick={() => onChangeBodyPose(pId)}
                className={`rounded-lg border py-1 text-[10.5px] font-medium transition ${
                  bodyPose === pId
                    ? 'border-[var(--accent-warm)] bg-[var(--surface-hover)] text-[var(--text-primary)]'
                    : 'border-[var(--border-hairline)] bg-[var(--surface-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Curated Mannequin Presets */}
        <div>
          <div className="mb-1.5 font-mono-tabular text-[9px] uppercase tracking-[0.14em] text-[var(--text-muted)]">
            Body Archetypes · 体型预设
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {genderPresets.map((preset) => {
              const isSelected =
                preset.measurements.height === measurements.height &&
                preset.measurements.bust === measurements.bust &&
                preset.measurements.waist === measurements.waist &&
                preset.measurements.hip === measurements.hip;
              return (
                <button
                  key={preset.id}
                  onClick={() => onChange({ ...preset.measurements })}
                  title={preset.description}
                  className={`rounded-xl border px-2.5 py-2 text-left transition ${
                    isSelected
                      ? 'border-[var(--accent)] bg-[var(--surface-hover)] shadow-xs'
                      : 'border-[var(--border-hairline)] bg-[var(--surface-card)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  <div className="truncate text-[11px] font-semibold text-[var(--text-primary)]">
                    {preset.name}
                  </div>
                  <div className="font-mono-tabular mt-0.5 text-[9.5px] text-[var(--text-muted)]">
                    {preset.tag}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Core Stature & Weight */}
        <div className="atelier-card space-y-3 rounded-xl p-3">
          <div className="flex items-center justify-between">
            <span className="font-mono-tabular text-[9.5px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
              Stature & Mass
            </span>
            <button
              onClick={() => setAutoLink((v) => !v)}
              title="开启后，调整身高体重将基于国标回归公式自动联动全身围度"
              className={`flex items-center gap-1 rounded-full border px-2 py-0.5 text-[9.5px] font-medium transition ${
                autoLink
                  ? 'border-[var(--accent-warm)]/40 bg-[var(--accent-warm)]/12 text-[var(--accent-warm)]'
                  : 'border-[var(--border-hairline)] bg-[var(--surface-subtle)] text-[var(--text-muted)]'
              }`}
            >
              {autoLink ? <Link2 className="h-2.5 w-2.5" /> : <Link2Off className="h-2.5 w-2.5" />}
              {autoLink ? '比例联动' : '独立精调'}
            </button>
          </div>
          <PrecisionSlider
            label="身高 Height"
            value={measurements.height}
            min={148}
            max={200}
            step={0.5}
            unit="cm"
            onChange={(v) => updateField('height', v)}
          />
          <PrecisionSlider
            label="体重 Weight"
            value={measurements.weight}
            min={38}
            max={120}
            step={0.5}
            unit="kg"
            onChange={(v) => updateField('weight', v)}
          />
        </div>

        {/* Core Three Circumferences */}
        <div className="atelier-card space-y-3 rounded-xl p-3">
          <div className="flex items-center justify-between">
            <span className="font-mono-tabular text-[9.5px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
              B / W / H Calibration
            </span>
            <span className="font-mono-tabular text-[9.5px] text-emerald-600 dark:text-emerald-400">
              ±0.1 cm
            </span>
          </div>
          <PrecisionSlider
            label="胸围 Bust"
            value={measurements.bust}
            min={70}
            max={132}
            step={0.5}
            accentColor="#2563eb"
            onChange={(v) => updateField('bust', v)}
          />
          <PrecisionSlider
            label="下胸围 Underbust"
            value={measurements.underbust}
            min={60}
            max={120}
            step={0.5}
            accentColor="#0ea5e9"
            onChange={(v) => updateField('underbust', v)}
          />
          <PrecisionSlider
            label="腰围 Waist"
            value={measurements.waist}
            min={52}
            max={120}
            step={0.5}
            accentColor="#059669"
            onChange={(v) => updateField('waist', v)}
          />
          <PrecisionSlider
            label="臀围 Hip"
            value={measurements.hip}
            min={76}
            max={136}
            step={0.5}
            accentColor="#d97706"
            onChange={(v) => updateField('hip', v)}
          />
        </div>

        {/* Skeletal & Limb Proportions */}
        <div className="atelier-card rounded-xl p-3">
          <button
            onClick={() => setShowAdvanced((v) => !v)}
            className="flex w-full items-center justify-between font-mono-tabular text-[9.5px] uppercase tracking-[0.12em] text-[var(--text-secondary)]"
          >
            <span>Skeletal & Limbs · 骨骼与四肢</span>
            {showAdvanced ? (
              <ChevronDown className="h-3.5 w-3.5 text-[var(--text-muted)]" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5 text-[var(--text-muted)]" />
            )}
          </button>
          {showAdvanced && (
            <div className="mt-3 space-y-3">
              <PrecisionSlider
                label="肩宽 Shoulder"
                value={measurements.shoulderWidth}
                min={33}
                max={56}
                step={0.5}
                accentColor="#db2777"
                onChange={(v) => updateField('shoulderWidth', v)}
              />
              <PrecisionSlider
                label="腿内长 Inseam"
                value={measurements.inseam}
                min={64}
                max={96}
                step={0.5}
                onChange={(v) => updateField('inseam', v)}
              />
              <PrecisionSlider
                label="臂长 Arm Length"
                value={measurements.armLength}
                min={46}
                max={72}
                step={0.5}
                onChange={(v) => updateField('armLength', v)}
              />
              <PrecisionSlider
                label="颈围 Neck"
                value={measurements.neck}
                min={28}
                max={46}
                step={0.5}
                accentColor="#7c3aed"
                onChange={(v) => updateField('neck', v)}
              />
              <PrecisionSlider
                label="大腿围 Thigh"
                value={measurements.thigh}
                min={42}
                max={76}
                step={0.5}
                accentColor="#ea580c"
                onChange={(v) => updateField('thigh', v)}
              />
              <PrecisionSlider
                label="小腿围 Calf"
                value={measurements.calf}
                min={27}
                max={48}
                step={0.5}
                onChange={(v) => updateField('calf', v)}
              />
              <PrecisionSlider
                label="上臂围 Upper Arm"
                value={measurements.upperArm}
                min={21}
                max={44}
                step={0.5}
                onChange={(v) => updateField('upperArm', v)}
              />
              <PrecisionSlider
                label="头身比 Head Ratio"
                value={measurements.headRatio}
                min={6.6}
                max={8.4}
                step={0.1}
                unit="头"
                onChange={(v) => updateField('headRatio', v)}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
