"use client";

import { useRef } from "react";
import { RotateCcw } from "lucide-react";

interface StudioSliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  defaultValue: number;
  formatValue: (v: number) => string;
  onChange: (v: number) => void;
}

export function StudioSlider({
  label,
  value,
  min,
  max,
  step,
  defaultValue,
  formatValue,
  onChange,
}: StudioSliderProps) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const pct = Math.max(0, Math.min(100, ((value - min) / (max - min)) * 100));
  const isChanged = Math.abs(value - defaultValue) > 0.0001;

  const updateFromPointer = (clientX: number) => {
    const el = trackRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const raw = min + ratio * (max - min);
    const snapped = Math.round(raw / step) * step;
    const clamped = Math.max(min, Math.min(max, Number(snapped.toFixed(4))));
    onChange(clamped);
  };

  return (
    <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
      <div
        ref={trackRef}
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value}
        onDoubleClick={() => onChange(defaultValue)}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          updateFromPointer(e.clientX);
        }}
        onPointerMove={(e) => {
          if (e.buttons === 1) {
            updateFromPointer(e.clientX);
          }
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowRight" || e.key === "ArrowUp") {
            e.preventDefault();
            onChange(Math.min(max, Number((value + step).toFixed(4))));
          } else if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
            e.preventDefault();
            onChange(Math.max(min, Number((value - step).toFixed(4))));
          } else if (e.key === "Home") {
            e.preventDefault();
            onChange(defaultValue);
          }
        }}
        title="Drag to adjust, double-click to reset"
        style={{
          position: "relative",
          flex: 1,
          height: "36px",
          borderRadius: "var(--r-sm)",
          background: "#eae6f2",
          overflow: "hidden",
          cursor: "ew-resize",
          userSelect: "none",
          touchAction: "none",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "0 12px",
        }}
      >
        <div
          aria-hidden="true"
          style={{
            position: "absolute",
            inset: 0,
            width: `${pct}%`,
            background: "#d6d0e3",
            pointerEvents: "none",
          }}
        />
        <span
          style={{
            position: "relative",
            zIndex: 1,
            fontSize: "13px",
            fontWeight: 500,
            color: "var(--ink)",
          }}
        >
          {label}
        </span>
        <span
          style={{
            position: "relative",
            zIndex: 1,
            fontSize: "12px",
            fontWeight: 500,
            letterSpacing: "0.01em",
            color: "var(--ink)",
            fontVariantNumeric: "tabular-nums",
          }}
        >
          {formatValue(value)}
        </span>
      </div>

      {isChanged && (
        <button
          type="button"
          onClick={() => onChange(defaultValue)}
          aria-label={`Reset ${label}`}
          title={`Reset ${label}`}
          style={{
            width: "28px",
            height: "36px",
            borderRadius: "var(--r-sm)",
            background: "#eae6f2",
            color: "var(--muted)",
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
          }}
        >
          <RotateCcw size={12} />
        </button>
      )}
    </div>
  );
}
