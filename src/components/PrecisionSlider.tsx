import React from 'react';

interface PrecisionSliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  accentColor?: string;
  onChange: (value: number) => void;
}

export const PrecisionSlider: React.FC<PrecisionSliderProps> = ({
  label,
  value,
  min,
  max,
  step = 0.5,
  unit = 'cm',
  accentColor,
  onChange,
}) => {
  const pct = Math.max(0, Math.min(100, ((value - min) / Math.max(0.001, max - min)) * 100));
  const fillCol = accentColor ?? 'var(--accent)';

  return (
    <div className="group space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          {accentColor && (
            <span
              className="h-1.5 w-1.5 shrink-0 rounded-full"
              style={{ backgroundColor: accentColor }}
            />
          )}
          <span className="truncate text-[11.5px] font-medium text-[var(--text-primary)]">
            {label}
          </span>
        </div>
        <div className="flex shrink-0 items-baseline gap-1">
          <input
            type="number"
            value={value}
            min={min}
            max={max}
            step={step}
            onChange={(e) => {
              const v = parseFloat(e.target.value);
              if (Number.isFinite(v)) {
                onChange(Math.max(min, Math.min(max, Math.round(v * 10) / 10)));
              }
            }}
            className="font-mono-tabular w-14 rounded-md border border-transparent bg-[var(--surface-subtle)] px-1.5 py-0.5 text-right text-[11.5px] font-medium text-[var(--text-primary)] transition hover:border-[var(--border-strong)] focus:border-[var(--accent-warm)] focus:bg-transparent focus:outline-none"
          />
          <span className="font-mono-tabular w-5 text-[9.5px] text-[var(--text-muted)]">{unit}</span>
        </div>
      </div>
      <div className="relative flex items-center py-0.5">
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(e) => onChange(parseFloat(e.target.value))}
          style={{
            background: `linear-gradient(to right, ${fillCol} ${pct}%, var(--slider-track) ${pct}%)`,
          }}
          className="atelier-slider w-full cursor-pointer"
        />
      </div>
    </div>
  );
};
