import React, { useEffect, useRef, useState } from 'react';
import { COLOR_PALETTE } from '../shared/renderer2d';

interface Hsv {
  h: number; // 0..360
  s: number; // 0..1
  v: number; // 0..1
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function normalizeHex(input: string): string | null {
  const cleaned = input.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
    const expanded = cleaned
      .split('')
      .map((c) => c + c)
      .join('');
    return `#${expanded.toLowerCase()}`;
  }
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    return `#${cleaned.toLowerCase()}`;
  }
  return null;
}

export function hexToHsv(hex: string): Hsv {
  const norm = normalizeHex(hex) ?? '#fb1c23';
  const r = parseInt(norm.slice(1, 3), 16) / 255;
  const g = parseInt(norm.slice(3, 5), 16) / 255;
  const b = parseInt(norm.slice(5, 7), 16) / 255;

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;

  let h = 0;
  if (d !== 0) {
    if (max === r) h = 60 * (((g - b) / d) % 6);
    else if (max === g) h = 60 * ((b - r) / d + 2);
    else h = 60 * ((r - g) / d + 4);
  }
  if (h < 0) h += 360;

  const s = max === 0 ? 0 : d / max;
  return { h, s, v: max };
}

export function hsvToHex({ h, s, v }: Hsv): string {
  const hh = ((h % 360) + 360) % 360;
  const c = v * s;
  const x = c * (1 - Math.abs(((hh / 60) % 2) - 1));
  const m = v - c;

  let r = 0;
  let g = 0;
  let b = 0;
  if (hh < 60) [r, g, b] = [c, x, 0];
  else if (hh < 120) [r, g, b] = [x, c, 0];
  else if (hh < 180) [r, g, b] = [0, c, x];
  else if (hh < 240) [r, g, b] = [0, x, c];
  else if (hh < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];

  const toByte = (n: number) =>
    Math.round(clamp((n + m) * 255, 0, 255))
      .toString(16)
      .padStart(2, '0');
  return `#${toByte(r)}${toByte(g)}${toByte(b)}`;
}

interface ColorPickerProps {
  label?: string;
  value: string;
  onChange: (hex: string) => void;
}

const WHEEL_SIZE = 156;

export const ColorPicker: React.FC<ColorPickerProps> = ({
  label = 'Cor',
  value,
  onChange,
}) => {
  const [wheelOpen, setWheelOpen] = useState(false);
  const [hsv, setHsv] = useState<Hsv>(() => hexToHsv(value));
  const [hexDraft, setHexDraft] = useState(value.toUpperCase());
  const wheelCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const draggingRef = useRef(false);

  useEffect(() => {
    const parsed = hexToHsv(value);
    setHsv(parsed);
    setHexDraft(value.toUpperCase());
  }, [value]);

  // Paint the interactive HSV color wheel when open or brightness changes
  useEffect(() => {
    if (!wheelOpen) return;
    const canvas = wheelCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const size = WHEEL_SIZE;
    const radius = size / 2;
    const img = ctx.createImageData(size, size);
    const data = img.data;

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const dx = x - radius;
        const dy = y - radius;
        const dist = Math.hypot(dx, dy);
        const idx = (y * size + x) * 4;
        if (dist > radius) {
          data[idx + 3] = 0;
          continue;
        }
        const sat = Math.min(1, dist / radius);
        let hue = (Math.atan2(dy, dx) * 180) / Math.PI;
        if (hue < 0) hue += 360;

        const c = hsv.v * sat;
        const xVal = c * (1 - Math.abs(((hue / 60) % 2) - 1));
        const m = hsv.v - c;

        let r = 0;
        let g = 0;
        let b = 0;
        if (hue < 60) [r, g, b] = [c, xVal, 0];
        else if (hue < 120) [r, g, b] = [xVal, c, 0];
        else if (hue < 180) [r, g, b] = [0, c, xVal];
        else if (hue < 240) [r, g, b] = [0, xVal, c];
        else if (hue < 300) [r, g, b] = [xVal, 0, c];
        else [r, g, b] = [c, 0, xVal];

        const edgeAlpha = dist > radius - 1.2 ? clamp((radius - dist) / 1.2, 0, 1) : 1;
        data[idx] = Math.round((r + m) * 255);
        data[idx + 1] = Math.round((g + m) * 255);
        data[idx + 2] = Math.round((b + m) * 255);
        data[idx + 3] = Math.round(edgeAlpha * 255);
      }
    }

    ctx.putImageData(img, 0, 0);

    // Draw indicator dot at current (h, s)
    const angleRad = (hsv.h * Math.PI) / 180;
    const px = radius + Math.cos(angleRad) * hsv.s * (radius - 3);
    const py = radius + Math.sin(angleRad) * hsv.s * (radius - 3);

    ctx.save();
    ctx.beginPath();
    ctx.arc(px, py, 6.5, 0, Math.PI * 2);
    ctx.fillStyle = hsvToHex(hsv);
    ctx.fill();
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(px, py, 8, 0, Math.PI * 2);
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(0,0,0,0.55)';
    ctx.stroke();
    ctx.restore();
  }, [wheelOpen, hsv]);

  const pickFromClientPoint = (clientX: number, clientY: number) => {
    const canvas = wheelCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const radius = rect.width / 2;
    const dx = clientX - (rect.left + radius);
    const dy = clientY - (rect.top + radius);
    const dist = Math.hypot(dx, dy);
    const s = clamp(dist / radius, 0, 1);
    let h = (Math.atan2(dy, dx) * 180) / Math.PI;
    if (h < 0) h += 360;
    const next = { h, s, v: hsv.v };
    setHsv(next);
    const hex = hsvToHex(next);
    setHexDraft(hex.toUpperCase());
    onChange(hex);
  };

  const fullBrightnessColor = hsvToHex({ h: hsv.h, s: hsv.s, v: 1 });

  return (
    <div className="field-col">
      <div className="field-row">
        <span>{label}</span>
        <button
          type="button"
          className={`wheel-toggle-pill ${wheelOpen ? 'active' : ''}`}
          onClick={() => setWheelOpen((o) => !o)}
          title="Abrir roda de cores personalizada"
        >
          <span className="wheel-mini-ring" />
          <span>{wheelOpen ? 'Fechar roda' : 'Roda de cores'}</span>
        </button>
      </div>

      <div className="color-swatches-extended">
        {COLOR_PALETTE.map((c) => (
          <button
            key={c}
            type="button"
            className={`color-swatch ${value.toLowerCase() === c.toLowerCase() ? 'active' : ''}`}
            style={{ background: c }}
            onClick={() => onChange(c)}
            title={c}
          />
        ))}
        <button
          type="button"
          className={`color-swatch color-swatch-custom ${wheelOpen ? 'active' : ''}`}
          style={{ background: value }}
          onClick={() => setWheelOpen((o) => !o)}
          title={`Cor atual: ${value.toUpperCase()} (clique para abrir a roda de cores)`}
        />
      </div>

      {wheelOpen && (
        <div className="color-wheel-popover">
          <div className="color-wheel-canvas-wrap">
            <canvas
              ref={wheelCanvasRef}
              width={WHEEL_SIZE}
              height={WHEEL_SIZE}
              className="color-wheel-canvas"
              onMouseDown={(e) => {
                draggingRef.current = true;
                pickFromClientPoint(e.clientX, e.clientY);
              }}
              onMouseMove={(e) => {
                if (draggingRef.current) pickFromClientPoint(e.clientX, e.clientY);
              }}
              onMouseUp={() => {
                draggingRef.current = false;
              }}
              onMouseLeave={() => {
                draggingRef.current = false;
              }}
            />
          </div>

          <div className="field-col" style={{ gap: 4 }}>
            <div className="field-row" style={{ fontSize: 11 }}>
              <span>Brilho</span>
              <span>{Math.round(hsv.v * 100)}%</span>
            </div>
            <input
              type="range"
              min={0.05}
              max={1}
              step={0.01}
              className="color-value-slider"
              style={{
                background: `linear-gradient(90deg, #000000 0%, ${fullBrightnessColor} 100%)`,
              }}
              value={hsv.v}
              onChange={(e) => {
                const next = { ...hsv, v: Number(e.target.value) };
                setHsv(next);
                const hex = hsvToHex(next);
                setHexDraft(hex.toUpperCase());
                onChange(hex);
              }}
            />
          </div>

          <div className="color-hex-row">
            <span className="color-hex-preview" style={{ background: value }} />
            <input
              type="text"
              className="text-input color-hex-input"
              value={hexDraft}
              maxLength={7}
              spellCheck={false}
              onChange={(e) => {
                const raw = e.target.value;
                setHexDraft(raw);
                const parsed = normalizeHex(raw);
                if (parsed) {
                  setHsv(hexToHsv(parsed));
                  onChange(parsed);
                }
              }}
              onBlur={() => setHexDraft(value.toUpperCase())}
              aria-label="Código hexadecimal da cor"
            />
          </div>
        </div>
      )}
    </div>
  );
};
