import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, ChevronDown, ChevronRight, Sparkles } from 'lucide-react';
import { StudioTheme } from '../types/body';
import { FitAnalysisReport, FitZoneStatus, PatternBlueprint, StandardSize } from '../types/garment';
import { PatternBlueprint2D } from './PatternBlueprint2D';

interface TryOnInspectorPanelProps {
  theme: StudioTheme;
  blueprint: PatternBlueprint;
  fitReport: FitAnalysisReport;
  sizeLabel: string;
  onApplyRecommendedSize: (size: StandardSize) => void;
}

const STATUS_STYLE: Record<FitZoneStatus, { badge: string; bar: string; label: string }> = {
  tight: {
    badge: 'bg-rose-500/12 text-rose-700 dark:text-rose-300 border-rose-500/30',
    bar: 'bg-rose-500',
    label: '紧绷',
  },
  snug: {
    badge: 'bg-amber-500/12 text-amber-700 dark:text-amber-300 border-amber-500/30',
    bar: 'bg-amber-500',
    label: '修身',
  },
  ideal: {
    badge: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
    bar: 'bg-emerald-500',
    label: '合身',
  },
  relaxed: {
    badge: 'bg-sky-500/12 text-sky-700 dark:text-sky-300 border-sky-500/30',
    bar: 'bg-sky-500',
    label: '微宽',
  },
  loose: {
    badge: 'bg-indigo-500/12 text-indigo-700 dark:text-indigo-300 border-indigo-500/30',
    bar: 'bg-indigo-500',
    label: '宽松',
  },
};

export const TryOnInspectorPanel: React.FC<TryOnInspectorPanelProps> = ({
  theme,
  blueprint,
  fitReport,
  sizeLabel,
  onApplyRecommendedSize,
}) => {
  const [showPatternSpec, setShowPatternSpec] = useState(true);

  const scoreTone =
    fitReport.overallScore >= 85
      ? 'text-emerald-700 dark:text-emerald-400 border-emerald-500/30 bg-emerald-500/10'
      : fitReport.overallScore >= 68
        ? 'text-amber-700 dark:text-amber-300 border-amber-500/30 bg-amber-500/10'
        : 'text-rose-700 dark:text-rose-300 border-rose-500/30 bg-rose-500/10';

  return (
    <div className="flex h-full flex-col space-y-3 overflow-y-auto p-3.5">
      {/* Primary Focus: Real-Time True-Fit Diagnostics */}
      <div className="atelier-card rounded-xl p-3">
        <div className="mb-2.5 flex items-start justify-between gap-2">
          <div>
            <div className="font-mono-tabular text-[9px] uppercase tracking-[0.14em] text-[var(--text-muted)]">
              Real-Time Fit Analysis
            </div>
            <h3 className="text-xs font-semibold text-[var(--text-primary)]">实穿合身度与松量诊断</h3>
          </div>
          <div
            className={`font-mono-tabular rounded-full border px-2.5 py-0.5 text-xs font-semibold ${scoreTone}`}
          >
            {fitReport.overallScore} 分
          </div>
        </div>

        <div className="mb-3 flex items-start justify-between gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-subtle)] p-2.5">
          <div className="flex items-start gap-2">
            {fitReport.overallScore < 70 ? (
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-500" />
            ) : (
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" />
            )}
            <p className="text-[11px] leading-snug text-[var(--text-primary)]">
              {fitReport.summaryVerdict}
            </p>
          </div>
          {sizeLabel !== fitReport.recommendedSize && (
            <button
              onClick={() => onApplyRecommendedSize(fitReport.recommendedSize)}
              className="flex shrink-0 items-center gap-1 rounded-full bg-[var(--accent)] px-2.5 py-1 text-[10px] font-medium text-[var(--accent-contrast)] transition hover:opacity-90"
            >
              <Sparkles className="h-2.5 w-2.5" />
              切 {fitReport.recommendedSize}
            </button>
          )}
        </div>

        <div className="space-y-2.5">
          {fitReport.zones.map((z) => {
            const st = STATUS_STYLE[z.status];
            const barPct = Math.max(8, Math.min(100, ((z.easeCm + 6) / 34) * 100));
            return (
              <div key={z.id} className="space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-medium text-[var(--text-primary)]">{z.label}</span>
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono-tabular text-[10px] text-[var(--text-muted)]">
                      {z.bodyCm}→{z.garmentCm}
                    </span>
                    <span
                      className={`font-mono-tabular rounded-full border px-1.5 py-0.2 text-[9px] font-medium ${st.badge}`}
                    >
                      {z.easeCm >= 0 ? `+${z.easeCm}` : z.easeCm} · {st.label}
                    </span>
                  </div>
                </div>
                <div className="h-1 w-full overflow-hidden rounded-full bg-[var(--surface-hover)]">
                  <div
                    className={`h-full rounded-full transition-all duration-200 ${st.bar}`}
                    style={{ width: `${barPct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>

        <div className="mt-3 space-y-1 border-t border-[var(--border-hairline)] pt-2.5 text-[10.5px] leading-relaxed text-[var(--text-secondary)]">
          <div>• {fitReport.lengthNote}</div>
          <div>• {fitReport.shoulderNote}</div>
        </div>
      </div>

      {/* Collapsible Secondary Reference: Flat Pattern Dimensions Blueprint */}
      <div className="atelier-card rounded-xl p-2.5">
        <button
          onClick={() => setShowPatternSpec((v) => !v)}
          className="flex w-full items-center justify-between px-1 py-0.5 text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
        >
          <span>成衣平铺版型尺寸图 (2D Spec)</span>
          {showPatternSpec ? (
            <ChevronDown className="h-3.5 w-3.5" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5" />
          )}
        </button>
        {showPatternSpec && (
          <div className="mt-2">
            <PatternBlueprint2D
              theme={theme}
              blueprint={blueprint}
              highlightedPanelId={null}
              onHoverPanel={() => {}}
              sizeLabel={sizeLabel}
            />
          </div>
        )}
      </div>
    </div>
  );
};
