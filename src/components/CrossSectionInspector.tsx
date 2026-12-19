import React, { useState } from 'react';
import { CrossSectionSlice, StudioTheme } from '../types/body';

interface CrossSectionInspectorProps {
  theme: StudioTheme;
  slices: CrossSectionSlice[];
}

export const CrossSectionInspector: React.FC<CrossSectionInspectorProps> = ({ theme, slices }) => {
  const [activeId, setActiveId] = useState<'all' | 'bust' | 'waist' | 'hip'>('all');
  const isLight = theme === 'atelier';

  const viewW = 260;
  const viewH = 186;
  const cx = viewW / 2;
  const cy = viewH / 2 + 4;
  const scale = 4.55;

  const toSvg = (xCm: number, zCm: number): [number, number] => [cx + xCm * scale, cy - zCm * scale];

  const makePath = (pts: [number, number][]) => {
    if (pts.length === 0) return '';
    return (
      pts
        .map(([x, z], idx) => {
          const [sx, sy] = toSvg(x, z);
          return `${idx === 0 ? 'M' : 'L'} ${sx.toFixed(1)} ${sy.toFixed(1)}`;
        })
        .join(' ') + ' Z'
    );
  };

  // Curated architectural palette for Bust / Waist / Hip slices
  const sliceColor = (id: 'bust' | 'waist' | 'hip') => {
    if (id === 'bust') return isLight ? '#2563eb' : '#38bdf8';
    if (id === 'waist') return isLight ? '#059669' : '#34d399';
    return isLight ? '#b45309' : '#f59e0b';
  };

  const visibleSlices = activeId === 'all' ? slices : slices.filter((s) => s.id === activeId);

  return (
    <div className="atelier-card rounded-xl p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <div>
          <div className="font-mono-tabular text-[9px] uppercase tracking-[0.14em] text-[var(--text-muted)]">
            Cross-Section Anatomy
          </div>
          <h3 className="text-xs font-semibold text-[var(--text-primary)]">实时解剖横截面切片</h3>
        </div>
        <div className="flex rounded-full border border-[var(--border-hairline)] bg-[var(--surface-subtle)] p-0.5 text-[10px]">
          {(
            [
              ['all', '叠加'],
              ['bust', '胸'],
              ['waist', '腰'],
              ['hip', '臀'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              onClick={() => setActiveId(id)}
              className={`rounded-full px-2 py-0.5 transition ${
                activeId === id
                  ? 'bg-[var(--accent)] font-medium text-[var(--accent-contrast)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div
        className="relative overflow-hidden rounded-lg border border-[var(--border-hairline)]"
        style={{ background: isLight ? '#faf7f1' : '#0c0d11' }}
      >
        <svg viewBox={`0 0 ${viewW} ${viewH}`} className="block h-auto w-full">
          {[-20, -15, -10, -5, 0, 5, 10, 15, 20].map((cm) => {
            const x = cx + cm * scale;
            const y = cy - cm * scale;
            const axisStroke = isLight ? 'rgba(166,130,76,0.34)' : 'rgba(201,167,110,0.28)';
            const gridStroke = isLight ? 'rgba(24,24,27,0.065)' : 'rgba(255,255,255,0.06)';
            return (
              <g key={cm}>
                <line
                  x1={x}
                  y1={8}
                  x2={x}
                  y2={viewH - 8}
                  stroke={cm === 0 ? axisStroke : gridStroke}
                  strokeWidth={cm === 0 ? 0.9 : 0.65}
                  strokeDasharray={cm === 0 ? '3 3' : undefined}
                />
                {y >= 8 && y <= viewH - 8 && (
                  <line
                    x1={10}
                    y1={y}
                    x2={viewW - 10}
                    y2={y}
                    stroke={cm === 0 ? axisStroke : gridStroke}
                    strokeWidth={cm === 0 ? 0.9 : 0.65}
                    strokeDasharray={cm === 0 ? '3 3' : undefined}
                  />
                )}
              </g>
            );
          })}

          <text
            x={cx}
            y={14}
            textAnchor="middle"
            fill={isLight ? '#8a857b' : '#6b6b76'}
            fontSize="8"
            fontFamily="JetBrains Mono, monospace"
          >
            FRONT (+Z)
          </text>
          <text
            x={cx}
            y={viewH - 5}
            textAnchor="middle"
            fill={isLight ? '#8a857b' : '#6b6b76'}
            fontSize="8"
            fontFamily="JetBrains Mono, monospace"
          >
            BACK (-Z)
          </text>

          {[...visibleSlices].reverse().map((sl) => {
            const col = sliceColor(sl.id);
            return (
              <g key={sl.id}>
                <path
                  d={makePath(sl.hull2D)}
                  fill="none"
                  stroke={col}
                  strokeOpacity={0.48}
                  strokeWidth={1}
                  strokeDasharray="2.8 2.2"
                />
                <path
                  d={makePath(sl.points2D)}
                  fill={col}
                  fillOpacity={activeId === 'all' ? 0.09 : 0.16}
                  stroke={col}
                  strokeWidth={1.6}
                />
              </g>
            );
          })}
        </svg>
      </div>

      <div className="mt-2 grid grid-cols-3 gap-1.5">
        {slices.map((sl) => {
          const col = sliceColor(sl.id);
          return (
            <button
              key={sl.id}
              onClick={() => setActiveId(activeId === sl.id ? 'all' : sl.id)}
              className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-subtle)] px-2 py-1.5 text-left transition hover:border-[var(--border-strong)]"
            >
              <div className="flex items-center gap-1">
                <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: col }} />
                <span className="text-[10px] text-[var(--text-secondary)]">
                  {sl.label.replace('截面', '')}
                </span>
              </div>
              <div className="font-mono-tabular mt-0.5 text-xs font-semibold text-[var(--text-primary)]">
                {sl.circumferenceCm.toFixed(1)}
                <span className="ml-0.5 text-[9px] font-normal text-[var(--text-muted)]">cm</span>
              </div>
              <div className="font-mono-tabular text-[9px] text-[var(--text-muted)]">
                {sl.widthCm} × {sl.depthCm}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};
