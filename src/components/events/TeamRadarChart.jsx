import React, { useState } from 'react';

const CX = 170;
const CY = 138;
const RADIUS = 80;
const RINGS = [25, 50, 75, 100];

function polarPoint(angleRad, pct, clamp = true) {
  const safePct = clamp ? Math.max(0, Math.min(100, pct)) : Math.max(0, pct);
  const r = (safePct / 100) * RADIUS;
  return {
    x: CX + r * Math.cos(angleRad),
    y: CY + r * Math.sin(angleRad)
  };
}

function hexagonPoints(pct, count = 6) {
  return Array.from({ length: count }, (_, idx) => {
    const angle = -Math.PI / 2 + (idx * 2 * Math.PI) / count;
    const pt = polarPoint(angle, pct);
    return `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`;
  }).join(' ');
}

export default function TeamRadarChart({
  teamNumber = '',
  axes = [],
  subtitle = '',
  lang = 'en'
}) {
  const [hoveredIdx, setHoveredIdx] = useState(null);

  if (!Array.isArray(axes) || axes.length === 0) return null;

  const count = axes.length;
  const vertices = axes.map((axis, idx) => {
    const angle = -Math.PI / 2 + (idx * 2 * Math.PI) / count;
    const pt = polarPoint(angle, axis.percentile, true);
    const outer = polarPoint(angle, 100, true);
    const labelPt = polarPoint(angle, 126, false);
    let anchor = 'middle';
    if (Math.cos(angle) > 0.25) anchor = 'start';
    else if (Math.cos(angle) < -0.25) anchor = 'end';

    return { ...axis, angle, pt, outer, labelPt, anchor };
  });

  const dataPolygon = vertices
    .map((v) => `${v.pt.x.toFixed(1)},${v.pt.y.toFixed(1)}`)
    .join(' ');

  const hovered = hoveredIdx != null ? vertices[hoveredIdx] : null;
  const medianLabel = lang === 'vi' ? 'Trung vị giải' : 'Field median';
  const pctLabel = lang === 'vi' ? 'bách phân vị' : 'pct';

  return (
    <div className="space-y-2">
      <div className="relative">
        <svg
          viewBox="0 0 340 276"
          className="w-full max-w-[350px] mx-auto h-auto overflow-visible"
          role="img"
          aria-label={lang === 'vi' ? `Biểu đồ hồ sơ ${teamNumber}` : `${teamNumber} season percentiles`}
        >
          {/* Concentric rings (50% = Field median dashed) */}
          {RINGS.map((ring) => (
            <polygon
              key={ring}
              points={hexagonPoints(ring, count)}
              fill="none"
              stroke="currentColor"
              strokeWidth={ring === 50 ? '1.3' : '1'}
              strokeDasharray={ring === 50 ? '4 3' : undefined}
              className={ring === 50 ? 'text-warm-muted/70' : 'text-warm-border'}
            />
          ))}

          {/* Radial spokes */}
          {vertices.map((v) => (
            <line
              key={`spoke_${v.key}`}
              x1={CX}
              y1={CY}
              x2={v.outer.x}
              y2={v.outer.y}
              stroke="currentColor"
              strokeWidth="1"
              className="text-warm-border"
            />
          ))}

          {/* Team data polygon */}
          <polygon
            points={dataPolygon}
            fill="rgb(var(--accent-rgb) / 0.18)"
            stroke="rgb(var(--accent-rgb))"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />

          {/* Interactive vertices */}
          {vertices.map((v, idx) => {
            const isHovered = hoveredIdx === idx;
            return (
              <g
                key={`node_${v.key}`}
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                className="cursor-pointer"
              >
                <circle
                  cx={v.pt.x}
                  cy={v.pt.y}
                  r={isHovered ? 5.5 : 3.5}
                  className="fill-terra stroke-warm-surface"
                  strokeWidth="1.5"
                >
                  <title>{`${v.label}: ${v.valueDisplay} (${v.percentile} ${pctLabel})`}</title>
                </circle>
              </g>
            );
          })}

          {/* Axis labels + values */}
          {vertices.map((v) => {
            const dyBase =
              v.labelPt.y < CY - 60 ? -10 : v.labelPt.y > CY + 60 ? 6 : -3;
            return (
              <g key={`lbl_${v.key}`}>
                <text
                  x={v.labelPt.x}
                  y={v.labelPt.y + dyBase}
                  textAnchor={v.anchor}
                  className="fill-warm-muted text-[10px] font-medium"
                >
                  {v.label}
                </text>
                <text
                  x={v.labelPt.x}
                  y={v.labelPt.y + dyBase + 13}
                  textAnchor={v.anchor}
                  className="fill-warm-ink text-[11px] font-mono font-semibold"
                >
                  {v.valueDisplay}
                </text>
              </g>
            );
          })}
        </svg>

        {hovered && (
          <div className="mt-1 text-center text-xs font-mono tabular-nums text-terra-text font-medium">
            {hovered.label}: {hovered.valueDisplay} · {hovered.percentile} {pctLabel}
          </div>
        )}
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center justify-center gap-4 text-[11px] text-warm-muted">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-terra inline-block" aria-hidden="true" />
          <span className="font-mono font-semibold text-warm-ink">{teamNumber}</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm border border-dashed border-warm-muted inline-block" aria-hidden="true" />
          <span>{medianLabel}</span>
        </span>
      </div>

      {subtitle && (
        <p className="text-center text-[11px] text-warm-muted">{subtitle}</p>
      )}
    </div>
  );
}
