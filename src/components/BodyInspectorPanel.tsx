import React from 'react';
import { CheckCircle2 } from 'lucide-react';
import { BodyMeasurements, BodyMetrics, StudioTheme } from '../types/body';
import { RealisticBody } from '../engine/realisticBodyEngine';
import { CrossSectionInspector } from './CrossSectionInspector';

interface BodyInspectorPanelProps {
  theme: StudioTheme;
  measurements: BodyMeasurements;
  metrics: BodyMetrics;
  body: RealisticBody;
}

export const BodyInspectorPanel: React.FC<BodyInspectorPanelProps> = ({
  theme,
  measurements,
  metrics,
  body,
}) => {
  const maxAbsErr = Math.max(...body.verifications.map((v) => Math.abs(v.errorCm)));

  return (
    <div className="flex h-full flex-col space-y-3 overflow-y-auto p-3.5">
      {/* Millimeter Precision Telemetry Table */}
      <div className="atelier-card rounded-xl p-3">
        <div className="mb-2.5 flex items-start justify-between gap-2">
          <div>
            <div className="font-mono-tabular text-[9px] uppercase tracking-[0.14em] text-[var(--text-muted)]">
              Precision Telemetry
            </div>
            <h3 className="text-xs font-semibold text-[var(--text-primary)]">三维网格精度校验</h3>
          </div>
          <span className="font-mono-tabular flex items-center gap-1 rounded-full border border-emerald-600/25 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-700 dark:text-emerald-400">
            <CheckCircle2 className="h-3 w-3" />±{Math.max(0.1, maxAbsErr).toFixed(1)} cm
          </span>
        </div>

        <div className="overflow-hidden rounded-lg border border-[var(--border-hairline)]">
          <table className="w-full text-left text-[11px]">
            <thead className="bg-[var(--surface-subtle)] text-[9.5px] uppercase tracking-wider text-[var(--text-muted)]">
              <tr>
                <th className="px-2.5 py-1.5 font-medium">部位</th>
                <th className="px-2 py-1.5 text-right font-medium">输入</th>
                <th className="px-2 py-1.5 text-right font-medium">3D 实测</th>
                <th className="px-2.5 py-1.5 text-right font-medium">误差</th>
              </tr>
            </thead>
            <tbody className="font-mono-tabular divide-y divide-[var(--border-hairline)]">
              <tr>
                <td className="flex items-center gap-1.5 px-2.5 py-1.5 font-sans text-[var(--text-primary)]">
                  <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent-warm)]" />
                  身高
                </td>
                <td className="px-2 py-1.5 text-right text-[var(--text-secondary)]">
                  {measurements.height.toFixed(1)}
                </td>
                <td className="px-2 py-1.5 text-right font-medium text-[var(--text-primary)]">
                  {(body.landmarks.height * 100).toFixed(1)}
                </td>
                <td className="px-2.5 py-1.5 text-right text-emerald-600 dark:text-emerald-400">
                  0.0
                </td>
              </tr>
              {body.verifications.map((v) => (
                <tr key={v.id}>
                  <td className="flex items-center gap-1.5 px-2.5 py-1.5 font-sans text-[var(--text-primary)]">
                    <span
                      className="h-1.5 w-1.5 rounded-full"
                      style={{ backgroundColor: v.color }}
                    />
                    {v.label}
                  </td>
                  <td className="px-2 py-1.5 text-right text-[var(--text-secondary)]">
                    {v.targetCm.toFixed(1)}
                  </td>
                  <td className="px-2 py-1.5 text-right font-medium text-[var(--text-primary)]">
                    {v.actualCm.toFixed(1)}
                  </td>
                  <td className="px-2.5 py-1.5 text-right text-emerald-600 dark:text-emerald-400">
                    {v.errorCm > 0 ? `+${v.errorCm.toFixed(1)}` : v.errorCm.toFixed(1)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Live Anatomical Cross-Section Inspector */}
      <CrossSectionInspector theme={theme} slices={body.crossSections} />

      {/* Anthropometric Shape Profile */}
      <div className="atelier-card rounded-xl p-3">
        <div className="mb-2">
          <div className="font-mono-tabular text-[9px] uppercase tracking-[0.14em] text-[var(--text-muted)]">
            Morphology Profile
          </div>
          <h3 className="text-xs font-semibold text-[var(--text-primary)]">体型学结构特征</h3>
        </div>

        <div className="mb-2.5 flex items-baseline justify-between rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-subtle)] px-3 py-2">
          <div>
            <div className="text-sm font-semibold text-[var(--text-primary)]">
              {metrics.bodyShape}
            </div>
            <div className="font-editorial text-xs italic text-[var(--accent-warm)]">
              {metrics.bodyShapeEn}
            </div>
          </div>
          <div className="text-right">
            <div className="font-mono-tabular text-xs font-semibold text-[var(--text-primary)]">
              BMI {metrics.bmi}
            </div>
            <div className="text-[10px] text-[var(--text-secondary)]">{metrics.bmiCategory}</div>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-1.5 text-center">
          <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-subtle)] py-1.5">
            <div className="text-[9.5px] text-[var(--text-muted)]">腰臀比</div>
            <div className="font-mono-tabular text-xs font-semibold text-[var(--text-primary)]">
              {metrics.whr}
            </div>
          </div>
          <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-subtle)] py-1.5">
            <div className="text-[9.5px] text-[var(--text-muted)]">胸腰差</div>
            <div className="font-mono-tabular text-xs font-semibold text-[var(--text-primary)]">
              {metrics.bustWaistDiff}
            </div>
          </div>
          <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-subtle)] py-1.5">
            <div className="text-[9.5px] text-[var(--text-muted)]">臀腰差</div>
            <div className="font-mono-tabular text-xs font-semibold text-[var(--text-primary)]">
              {metrics.hipWaistDiff}
            </div>
          </div>
        </div>

        <p className="mt-2.5 text-[11px] leading-relaxed text-[var(--text-secondary)]">
          {metrics.styleAdvice}
        </p>

        <div className="mt-2.5 flex items-center justify-between border-t border-[var(--border-hairline)] pt-2 font-mono-tabular text-[9.5px] text-[var(--text-muted)]">
          <span>ANATOMICAL REAL HUMAN MESH</span>
          <span>
            {body.vertexCount.toLocaleString()} V · {body.triangleCount.toLocaleString()} F
          </span>
        </div>
      </div>
    </div>
  );
};
