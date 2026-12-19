import React, { useState } from 'react';
import { Maximize2, Download, X } from 'lucide-react';
import { StudioTheme } from '../types/body';
import { PatternBlueprint, PatternPiece2D, PatternPoint2D } from '../types/garment';

interface PatternBlueprint2DProps {
  theme: StudioTheme;
  blueprint: PatternBlueprint;
  highlightedPanelId: string | null;
  onHoverPanel: (id: string | null) => void;
  sizeLabel: string;
}

function ptsToPath(pts: PatternPoint2D[], closed = false): string {
  if (pts.length === 0) return '';
  const body = pts
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(2)} ${p.y.toFixed(2)}`)
    .join(' ');
  return closed ? `${body} Z` : body;
}

export const PatternBlueprint2D: React.FC<PatternBlueprint2DProps> = ({
  theme,
  blueprint,
  highlightedPanelId,
  onHoverPanel,
  sizeLabel,
}) => {
  const [expanded, setExpanded] = useState(false);
  const isLight = theme === 'atelier';

  const exportSVG = () => {
    const svgEl = document.getElementById('morphfit-pattern-svg');
    if (!svgEl) return;
    const serializer = new XMLSerializer();
    const source = serializer.serializeToString(svgEl);
    const blob = new Blob([source], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `morphfit-pattern-${blueprint.category}-${sizeLabel}.svg`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const renderSvgCanvas = (svgId?: string, large = false) => {
    const W = blueprint.boardWidthCm;
    const H = blueprint.boardHeightCm;

    const gridXs: number[] = [];
    for (let x = 0; x <= W; x += 10) gridXs.push(x);
    const gridYs: number[] = [];
    for (let y = 0; y <= H; y += 10) gridYs.push(y);

    // Drafting vellum (warm cream paper) in Atelier Light vs carbon blueprint in Obsidian Dark
    const bgFill = isLight ? '#faf7f0' : '#0c0d11';
    const gridCol = isLight ? 'rgba(130,115,92,0.14)' : 'rgba(255,255,255,0.065)';
    const pieceFill = isLight ? 'rgba(235,229,218,0.68)' : 'rgba(32,34,42,0.72)';
    const pieceHoverFill = isLight ? 'rgba(166,130,76,0.2)' : 'rgba(201,167,110,0.22)';
    const outlineCol = isLight ? '#27272a' : '#a1a1aa';
    const textCol = isLight ? '#18181b' : '#f4f1ea';
    const dimCol = isLight ? '#785d32' : '#c9a76e';

    const renderPiece = (piece: PatternPiece2D) => {
      const isHovered = highlightedPanelId === piece.id;
      const ox = piece.boardOffset.x;
      const oy = piece.boardOffset.y;

      return (
        <g
          key={piece.id}
          transform={`translate(${ox.toFixed(2)}, ${oy.toFixed(2)})`}
          onMouseEnter={() => onHoverPanel(piece.id)}
          onMouseLeave={() => onHoverPanel(null)}
          className="cursor-pointer transition-opacity"
        >
          {/* +1cm seam allowance dashed guide */}
          <path
            d={ptsToPath(piece.outline, true)}
            fill="none"
            stroke={isHovered ? '#a6824c' : outlineCol}
            strokeWidth={large ? 1.7 : 2.0}
            strokeDasharray="1.8 1.6"
            strokeOpacity={0.28}
          />

          {/* Cut pattern piece */}
          <path
            d={ptsToPath(piece.outline, true)}
            fill={isHovered ? pieceHoverFill : pieceFill}
            stroke={isHovered ? '#a6824c' : outlineCol}
            strokeWidth={0.55}
          />

          {piece.internalLines?.map(([a, b], idx) => (
            <line
              key={idx}
              x1={a.x}
              y1={a.y}
              x2={b.x}
              y2={b.y}
              stroke={outlineCol}
              strokeOpacity={0.35}
              strokeWidth={0.35}
              strokeDasharray="1.5 1.5"
            />
          ))}

          {/* Grainline arrow */}
          <g opacity={0.45}>
            <line
              x1={piece.grainline[0].x}
              y1={piece.grainline[0].y}
              x2={piece.grainline[1].x}
              y2={piece.grainline[1].y}
              stroke={outlineCol}
              strokeWidth={0.38}
            />
            <polygon
              points={`${piece.grainline[0].x},${piece.grainline[0].y - 1.2} ${piece.grainline[0].x - 0.8},${piece.grainline[0].y + 0.8} ${piece.grainline[0].x + 0.8},${piece.grainline[0].y + 0.8}`}
              fill={outlineCol}
            />
            <polygon
              points={`${piece.grainline[1].x},${piece.grainline[1].y + 1.2} ${piece.grainline[1].x - 0.8},${piece.grainline[1].y - 0.8} ${piece.grainline[1].x + 0.8},${piece.grainline[1].y - 0.8}`}
              fill={outlineCol}
            />
          </g>

          {/* Color-coded sewing seam lines */}
          {piece.seams.map((seam, idx) => (
            <g key={`${seam.seamId}-${idx}`}>
              <path
                d={ptsToPath(seam.points, false)}
                fill="none"
                stroke={seam.color}
                strokeWidth={isHovered ? 1.55 : 1.15}
                strokeLinecap="round"
              />
              {seam.points.length >= 2 && (() => {
                const mid = seam.points[Math.floor(seam.points.length / 2)];
                return <circle cx={mid.x} cy={mid.y} r={0.78} fill={seam.color} />;
              })()}
            </g>
          ))}

          <text
            x={piece.grainline[0].x}
            y={(piece.grainline[0].y + piece.grainline[1].y) * 0.48}
            textAnchor="middle"
            fill={textCol}
            fontSize={large ? 3.8 : 4.5}
            fontWeight="600"
          >
            {piece.shortName}
          </text>
          <text
            x={piece.grainline[0].x}
            y={(piece.grainline[0].y + piece.grainline[1].y) * 0.48 + 5.0}
            textAnchor="middle"
            fill={outlineCol}
            fillOpacity={0.65}
            fontSize={large ? 2.8 : 3.2}
            fontFamily="JetBrains Mono, monospace"
          >
            {sizeLabel}
          </text>

          {piece.annotations.map((ann, idx) => {
            const mx = (ann.from.x + ann.to.x) * 0.5;
            const my = (ann.from.y + ann.to.y) * 0.5;
            const isVert = Math.abs(ann.to.y - ann.from.y) > Math.abs(ann.to.x - ann.from.x);
            return (
              <g key={idx} opacity={0.92}>
                <line
                  x1={ann.from.x}
                  y1={ann.from.y}
                  x2={ann.to.x}
                  y2={ann.to.y}
                  stroke={dimCol}
                  strokeOpacity={0.45}
                  strokeWidth={0.38}
                />
                <text
                  x={mx + (isVert ? 1.6 : 0)}
                  y={my + (isVert ? 0 : -1.4)}
                  textAnchor={isVert ? 'start' : 'middle'}
                  fill={dimCol}
                  fontSize={large ? 3.1 : 3.6}
                  fontFamily="JetBrains Mono, monospace"
                >
                  {ann.valueCm}cm
                </text>
              </g>
            );
          })}
        </g>
      );
    };

    return (
      <svg
        id={svgId}
        xmlns="http://www.w3.org/2000/svg"
        viewBox={`0 0 ${W.toFixed(1)} ${H.toFixed(1)}`}
        className="block h-auto w-full select-none"
      >
        <rect x="0" y="0" width={W} height={H} fill={bgFill} />
        {gridXs.map((x) => (
          <line key={`gx-${x}`} x1={x} y1={0} x2={x} y2={H} stroke={gridCol} strokeWidth={0.35} />
        ))}
        {gridYs.map((y) => (
          <line key={`gy-${y}`} x1={0} y1={y} x2={W} y2={y} stroke={gridCol} strokeWidth={0.35} />
        ))}
        {blueprint.pieces.map(renderPiece)}
      </svg>
    );
  };

  return (
    <>
      <div className="atelier-card rounded-xl p-3">
        <div className="mb-2 flex items-center justify-between gap-2">
          <div>
            <div className="font-mono-tabular text-[9px] uppercase tracking-[0.14em] text-[var(--text-muted)]">
              2D Pattern Drafting · {blueprint.totalFabricAreaSqM} m²
            </div>
            <h3 className="text-xs font-semibold text-[var(--text-primary)]">服装打版裁片缝线图</h3>
          </div>
          <div className="flex items-center gap-1">
            <button
              onClick={exportSVG}
              title="导出矢量 SVG 纸样"
              className="flex h-7 w-7 items-center justify-center rounded-full border border-[var(--border-hairline)] bg-[var(--surface-subtle)] text-[var(--text-secondary)] transition hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
            >
              <Download className="h-3.5 w-3.5" />
            </button>
            <button
              onClick={() => setExpanded(true)}
              title="放大检视裁片蓝图"
              className="flex h-7 w-7 items-center justify-center rounded-full border border-[var(--border-hairline)] bg-[var(--surface-subtle)] text-[var(--text-secondary)] transition hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
            >
              <Maximize2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <div className="overflow-hidden rounded-lg border border-[var(--border-hairline)] p-1">
          {renderSvgCanvas('morphfit-pattern-svg', false)}
        </div>

        <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1">
          {blueprint.seamLegend.map((item) => (
            <div
              key={item.id}
              className="flex items-center gap-1.5 text-[10px] text-[var(--text-secondary)]"
            >
              <span className="h-1.5 w-3 rounded-full" style={{ backgroundColor: item.color }} />
              <span>{item.label}</span>
            </div>
          ))}
        </div>
      </div>

      {expanded && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-6 backdrop-blur-md"
          onClick={() => setExpanded(false)}
        >
          <div
            className="glass-panel flex max-h-[90vh] w-full max-w-4xl flex-col rounded-3xl p-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between">
              <div>
                <div className="font-mono-tabular text-[10px] uppercase tracking-[0.16em] text-[var(--accent-warm)]">
                  MeFit 3D Pattern Sheet · Size {sizeLabel}
                </div>
                <h2 className="text-base font-semibold text-[var(--text-primary)]">
                  2D 服装打版裁片与缝线对应图
                </h2>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={exportSVG}
                  className="flex items-center gap-1.5 rounded-full bg-[var(--accent)] px-3.5 py-1.5 text-xs font-medium text-[var(--accent-contrast)] transition hover:opacity-90"
                >
                  <Download className="h-3.5 w-3.5" />
                  导出 SVG
                </button>
                <button
                  onClick={() => setExpanded(false)}
                  className="flex h-8 w-8 items-center justify-center rounded-full border border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-auto rounded-2xl border border-[var(--border-hairline)] p-3">
              {renderSvgCanvas(undefined, true)}
            </div>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
              <div className="flex flex-wrap gap-4">
                {blueprint.seamLegend.map((item) => (
                  <div key={item.id} className="flex items-center gap-1.5">
                    <span className="h-1.5 w-4 rounded-full" style={{ backgroundColor: item.color }} />
                    <span>{item.label}</span>
                  </div>
                ))}
              </div>
              <span className="font-mono-tabular">
                网格 10cm × 10cm · 总净面积 {blueprint.totalFabricAreaSqM} m²
              </span>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
