import { useMemo, type PointerEvent } from "react";
import { line, curveMonotoneX } from "d3-shape";
import { useDashboardStore } from "../store/dashboardStore";
import { MoneyAmount } from "./MoneyAmount";

export interface ChartPoint {
  key: string;
  label: string;
  value: number;
}

interface AnalyticsChartProps {
  points: ChartPoint[];
}

const WIDTH = 360;
const HEIGHT = 222;
const LEFT = 14;
const RIGHT = WIDTH - 14;
const TOP = 35;
const BOTTOM = 175;

export function AnalyticsChart({ points }: AnalyticsChartProps) {
  const activePointIndex = useDashboardStore((state) => state.activePointIndex);
  const setActivePointIndex = useDashboardStore((state) => state.setActivePointIndex);
  const safePoints = points.length ? points : [{ key: "empty", label: "—", value: 0 }];
  const maximumIndex = safePoints.reduce(
    (bestIndex, point, index) => point.value > safePoints[bestIndex].value ? index : bestIndex,
    0,
  );
  const defaultIndex = safePoints[maximumIndex].value > 0 ? maximumIndex : safePoints.length - 1;
  const selectedIndex = Math.max(0, Math.min(activePointIndex ?? defaultIndex, safePoints.length - 1));
  const selected = safePoints[selectedIndex];
  const highest = Math.max(1, ...safePoints.map((point) => point.value));
  const coordinates = safePoints.map((point, index) => ({
    x: safePoints.length === 1 ? WIDTH / 2 : LEFT + (index * (RIGHT - LEFT)) / (safePoints.length - 1),
    y: BOTTOM - (point.value / highest) * (BOTTOM - TOP) * 0.78,
  }));
  const path = useMemo(() => {
    const generator = line<{ x: number; y: number }>()
      .x((point) => point.x)
      .y((point) => point.y)
      .curve(curveMonotoneX);
    return generator(coordinates) || "";
  }, [coordinates]);
  const active = coordinates[selectedIndex];
  const tooltipX = Math.max(14, Math.min(82, (active.x / WIDTH) * 100));
  const tooltipY = Math.max(7, active.y - 42);

  function selectPoint(event: PointerEvent<SVGSVGElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || safePoints.length <= 1) return;
    const ratio = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    setActivePointIndex(Math.round(ratio * (safePoints.length - 1)));
  }

  const labelIndexes = Array.from(new Set([
    0,
    Math.round((safePoints.length - 1) / 3),
    Math.round(((safePoints.length - 1) * 2) / 3),
    safePoints.length - 1,
  ]));

  return (
    <section className="analytics-chart-wrap" aria-label="Spending over time">
      <div className="chart-tooltip" style={{ left: `${tooltipX}%`, top: `${tooltipY}px` }}>
        <MoneyAmount value={selected.value} sign="negative" className="chart-tooltip-amount" />
      </div>
      <svg
        className="analytics-chart"
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        role="img"
        aria-label={`Spending trend. Selected date ${selected.label}.`}
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture?.(event.pointerId);
          selectPoint(event);
        }}
        onPointerMove={(event) => {
          if (event.buttons !== 0 || event.pointerType === "touch") selectPoint(event);
        }}
      >
        <defs>
          <linearGradient id="active-beam" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="#D35E36" stopOpacity="0.5" />
            <stop offset="100%" stopColor="#D35E36" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={path} className="chart-line" />
        <line x1={active.x} x2={active.x} y1={active.y + 7} y2={BOTTOM + 7} className="chart-active-beam" />
        {coordinates.map((point, index) => (
          <circle
            key={safePoints[index].key}
            cx={point.x}
            cy={point.y}
            r={index === selectedIndex ? 5 : 2}
            className={index === selectedIndex ? "chart-point chart-point-active" : "chart-point"}
          />
        ))}
        {labelIndexes.map((index) => (
          <text key={safePoints[index].key} x={coordinates[index].x} y={HEIGHT - 8} className="chart-axis-label" textAnchor="middle">
            {safePoints[index].label}
          </text>
        ))}
      </svg>
    </section>
  );
}
