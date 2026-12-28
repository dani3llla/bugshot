import type {
  Annotation,
  ArrowAnnotation,
  BlendMode,
  BlurAnnotation,
  EllipseAnnotation,
  EvidenceFooter,
  FrameStyle,
  FreehandAnnotation,
  HighlightAnnotation,
  LoupeAnnotation,
  Point,
  QaEnvironment,
  Rect,
  RectangleAnnotation,
  SpotlightAnnotation,
  StampAnnotation,
  StampKind,
  StepAnnotation,
  TextAnnotation,
} from './types';

export interface GradientPreset {
  id: string;
  name: string;
  stops: [string, string, string?];
  angleDeg: number;
}

export const GRADIENT_PRESETS: GradientPreset[] = [
  {
    id: 'midnight-indigo',
    name: 'Indigo Night',
    stops: ['#1e1b4b', '#4338ca', '#7c3aed'],
    angleDeg: 135,
  },
  {
    id: 'sunset-coral',
    name: 'Sunset Coral',
    stops: ['#f97316', '#ec4899', '#6366f1'],
    angleDeg: 135,
  },
  {
    id: 'ocean-glass',
    name: 'Ocean Glass',
    stops: ['#0369a1', '#2563eb', '#4f46e5'],
    angleDeg: 130,
  },
  {
    id: 'emerald-slate',
    name: 'Emerald Slate',
    stops: ['#0f766e', '#10b981', '#0f172a'],
    angleDeg: 140,
  },
  {
    id: 'obsidian-glow',
    name: 'Obsidian',
    stops: ['#18181b', '#27272a', '#09090b'],
    angleDeg: 145,
  },
  {
    id: 'clean-alabaster',
    name: 'Studio Light',
    stops: ['#f8fafc', '#e2e8f0', '#cbd5e1'],
    angleDeg: 145,
  },
];

export const COLOR_PALETTE = [
  '#fb1c23', // True Red
  '#f97316', // Orange
  '#ffea00', // Highlighter Yellow
  '#22c55e', // Green
  '#06b6d4', // Cyan
  '#6366f1', // Indigo
  '#a855f7', // Purple
  '#ffffff', // White
  '#09090b', // Obsidian
];

export const BLEND_MODES: { id: BlendMode; label: string }[] = [
  { id: 'multiply', label: 'Multiply' },
  { id: 'screen', label: 'Screen' },
  { id: 'overlay', label: 'Overlay' },
  { id: 'color', label: 'Color' },
  { id: 'soft-light', label: 'Soft Light' },
  { id: 'difference', label: 'Difference' },
  { id: 'source-over', label: 'Normal' },
];

export interface StampPreset {
  kind: StampKind;
  label: string;
  color: string;
}

export const STAMP_PRESETS: StampPreset[] = [
  { kind: 'pass', label: 'PASS', color: '#16a34a' },
  { kind: 'fail', label: 'FAIL', color: '#fb1c23' },
  { kind: 'bug', label: 'BUG', color: '#e11d48' },
  { kind: 'blocked', label: 'BLOCKED', color: '#7c3aed' },
  { kind: 'warning', label: 'ATENÇÃO', color: '#d97706' },
];

export const ENV_COLORS: Record<Exclude<QaEnvironment, ''>, string> = {
  DEV: '#2563eb',
  HML: '#d97706',
  QA: '#6366f1',
  STG: '#9333ea',
  PRD: '#dc2626',
};

export const EVIDENCE_FOOTER_HEIGHT = 38;

export function getStampDimensions(ann: StampAnnotation): { width: number; height: number } {
  const scale = Math.max(0.5, Math.min(2.6, ann.scale || 1));
  const textLen = Math.max(3, (ann.label || 'PASS').length);
  const width = Math.round((46 + textLen * 13.5) * scale);
  const height = Math.round(42 * scale);
  return { width, height };
}

function stripHexAlpha(color: string): string {
  return /^#[0-9a-fA-F]{8}$/.test(color) ? color.slice(0, 7) : color;
}

function effectiveBlendAlpha(blend: BlendMode, intensity: number): number {
  const clamped = Math.max(0.05, Math.min(1, intensity));
  return blend === 'source-over' ? clamped * 0.4 : clamped;
}

export function normalizeRect(x1: number, y1: number, x2: number, y2: number): Rect {
  const x = Math.min(x1, x2);
  const y = Math.min(y1, y2);
  return {
    x,
    y,
    width: Math.abs(x2 - x1),
    height: Math.abs(y2 - y1),
  };
}

export function clampCropRect(crop: Rect | null, imgWidth: number, imgHeight: number): Rect {
  if (!crop) {
    return { x: 0, y: 0, width: imgWidth, height: imgHeight };
  }
  const x = Math.max(0, Math.min(imgWidth - 1, Math.round(crop.x)));
  const y = Math.max(0, Math.min(imgHeight - 1, Math.round(crop.y)));
  const width = Math.max(8, Math.min(imgWidth - x, Math.round(crop.width)));
  const height = Math.max(8, Math.min(imgHeight - y, Math.round(crop.height)));
  return { x, y, width, height };
}

export function nextStepNumber(annotations: Annotation[]): number {
  let max = 0;
  for (const ann of annotations) {
    if (ann.type === 'step' && ann.number > max) {
      max = ann.number;
    }
  }
  return max + 1;
}

export function getTextDimensions(ann: TextAnnotation): { width: number; height: number } {
  const lines = (ann.text || 'Texto').split('\n');
  const maxChars = Math.max(1, ...lines.map((l) => l.length));
  const width = Math.max(48, maxChars * ann.fontSize * 0.62 + 20);
  const height = Math.max(ann.fontSize + 14, lines.length * ann.fontSize * 1.3 + 12);
  return { width, height };
}

export function getAnnotationBounds(ann: Annotation): Rect {
  switch (ann.type) {
    case 'arrow':
      return normalizeRect(ann.x1, ann.y1, ann.x2, ann.y2);
    case 'rectangle':
    case 'ellipse':
    case 'highlight':
    case 'blur':
    case 'spotlight':
    case 'loupe':
      return { x: ann.x, y: ann.y, width: ann.width, height: ann.height };
    case 'stamp': {
      const { width, height } = getStampDimensions(ann);
      return { x: ann.x - width / 2, y: ann.y - height / 2, width, height };
    }
    case 'step':
      return {
        x: ann.x - ann.radius,
        y: ann.y - ann.radius,
        width: ann.radius * 2,
        height: ann.radius * 2,
      };
    case 'text': {
      const { width, height } = getTextDimensions(ann);
      return { x: ann.x, y: ann.y, width, height };
    }
    case 'freehand': {
      if (ann.points.length === 0) return { x: 0, y: 0, width: 0, height: 0 };
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const p of ann.points) {
        if (p.x < minX) minX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.x > maxX) maxX = p.x;
        if (p.y > maxY) maxY = p.y;
      }
      return {
        x: minX,
        y: minY,
        width: Math.max(4, maxX - minX),
        height: Math.max(4, maxY - minY),
      };
    }
  }
}

function distanceToSegment(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

export function hitTestAnnotation(annotations: Annotation[], point: Point, tolerance = 10): Annotation | null {
  for (let i = annotations.length - 1; i >= 0; i--) {
    const ann = annotations[i];
    switch (ann.type) {
      case 'arrow': {
        const hit = distanceToSegment(point.x, point.y, ann.x1, ann.y1, ann.x2, ann.y2);
        if (hit <= Math.max(tolerance, ann.strokeWidth * 2)) return ann;
        break;
      }
      case 'step': {
        if (Math.hypot(point.x - ann.x, point.y - ann.y) <= ann.radius + 6) return ann;
        break;
      }
      case 'freehand': {
        for (let j = 1; j < ann.points.length; j++) {
          const d = distanceToSegment(
            point.x,
            point.y,
            ann.points[j - 1].x,
            ann.points[j - 1].y,
            ann.points[j].x,
            ann.points[j].y,
          );
          if (d <= Math.max(tolerance, ann.strokeWidth * 1.8)) return ann;
        }
        break;
      }
      case 'loupe': {
        if (ann.showPointer) {
          const cx = ann.x + ann.width / 2;
          const cy = ann.y + ann.height / 2;
          if (Math.hypot(point.x - ann.pointerX, point.y - ann.pointerY) <= tolerance + 6) {
            return ann;
          }
          if (distanceToSegment(point.x, point.y, cx, cy, ann.pointerX, ann.pointerY) <= 14) {
            return ann;
          }
        }
        if (ann.shape === 'circle') {
          const cx = ann.x + ann.width / 2;
          const cy = ann.y + ann.height / 2;
          const r = Math.max(8, Math.min(ann.width, ann.height) / 2);
          if (Math.hypot(point.x - cx, point.y - cy) <= r + 6) return ann;
        } else {
          const b = getAnnotationBounds(ann);
          if (
            point.x >= b.x - 6 &&
            point.x <= b.x + b.width + 6 &&
            point.y >= b.y - 6 &&
            point.y <= b.y + b.height + 6
          ) {
            return ann;
          }
        }
        break;
      }
      case 'spotlight': {
        const b = getAnnotationBounds(ann);
        if (
          point.x >= b.x - 6 &&
          point.x <= b.x + b.width + 6 &&
          point.y >= b.y - 6 &&
          point.y <= b.y + b.height + 6
        ) {
          return ann;
        }
        if (ann.scope === 'region' && ann.scopeRegion) {
          const r = ann.scopeRegion;
          if (
            point.x >= r.x - 6 &&
            point.x <= r.x + r.width + 6 &&
            point.y >= r.y - 6 &&
            point.y <= r.y + r.height + 6
          ) {
            return ann;
          }
        }
        break;
      }
      case 'rectangle':
      case 'ellipse':
      case 'highlight':
      case 'blur':
      case 'stamp':
      case 'text': {
        const b = getAnnotationBounds(ann);
        if (
          point.x >= b.x - 6 &&
          point.x <= b.x + b.width + 6 &&
          point.y >= b.y - 6 &&
          point.y <= b.y + b.height + 6
        ) {
          return ann;
        }
        break;
      }
    }
  }
  return null;
}

export function translateAnnotation(ann: Annotation, dx: number, dy: number): Annotation {
  switch (ann.type) {
    case 'arrow':
      return { ...ann, x1: ann.x1 + dx, y1: ann.y1 + dy, x2: ann.x2 + dx, y2: ann.y2 + dy };
    case 'loupe':
      return {
        ...ann,
        x: ann.x + dx,
        y: ann.y + dy,
        pointerX: (ann.pointerX ?? ann.x + ann.width / 2) + dx,
        pointerY: (ann.pointerY ?? ann.y + ann.height / 2) + dy,
      };
    case 'spotlight':
      return {
        ...ann,
        x: ann.x + dx,
        y: ann.y + dy,
        scopeRegion: ann.scopeRegion
          ? {
              ...ann.scopeRegion,
              x: ann.scopeRegion.x + dx,
              y: ann.scopeRegion.y + dy,
            }
          : undefined,
      };
    case 'rectangle':
    case 'ellipse':
    case 'highlight':
    case 'blur':
    case 'stamp':
    case 'text':
      return { ...ann, x: ann.x + dx, y: ann.y + dy };
    case 'step':
      return {
        ...ann,
        x: ann.x + dx,
        y: ann.y + dy,
        tailX: ann.tailX !== undefined ? ann.tailX + dx : undefined,
        tailY: ann.tailY !== undefined ? ann.tailY + dy : undefined,
      };
    case 'freehand':
      return {
        ...ann,
        points: ann.points.map((p) => ({ x: p.x + dx, y: p.y + dy })),
      };
  }
}

export function getOutputDimensions(
  imgWidth: number,
  imgHeight: number,
  crop: Rect | null,
  frameStyle: FrameStyle,
  evidenceFooter?: EvidenceFooter,
): { width: number; height: number; cropRect: Rect; pad: number; footerHeight: number } {
  const cropRect = clampCropRect(crop, imgWidth, imgHeight);
  const pad = frameStyle.enabled ? Math.max(0, Math.round(frameStyle.padding)) : 0;
  const footerHeight = evidenceFooter?.enabled ? EVIDENCE_FOOTER_HEIGHT : 0;
  return {
    width: cropRect.width + pad * 2,
    height: cropRect.height + footerHeight + pad * 2,
    cropRect,
    pad,
    footerHeight,
  };
}

function roundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawFrameBackground(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  frameStyle: FrameStyle,
) {
  if (!frameStyle.enabled || frameStyle.backgroundKind === 'none') return;
  if (frameStyle.backgroundKind === 'solid') {
    ctx.fillStyle = frameStyle.backgroundColor;
    ctx.fillRect(0, 0, width, height);
    return;
  }

  const preset =
    GRADIENT_PRESETS.find((g) => g.id === frameStyle.gradientId) ?? GRADIENT_PRESETS[0];
  const rad = (preset.angleDeg * Math.PI) / 180;
  const cx = width / 2;
  const cy = height / 2;
  const halfLen = Math.hypot(width, height) / 2;
  const grad = ctx.createLinearGradient(
    cx - Math.cos(rad) * halfLen,
    cy - Math.sin(rad) * halfLen,
    cx + Math.cos(rad) * halfLen,
    cy + Math.sin(rad) * halfLen,
  );
  grad.addColorStop(0, preset.stops[0]);
  if (preset.stops[2]) {
    grad.addColorStop(0.5, preset.stops[1]);
    grad.addColorStop(1, preset.stops[2]);
  } else {
    grad.addColorStop(1, preset.stops[1]);
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);
}

function drawBlurAnnotation(
  ctx: CanvasRenderingContext2D,
  sourceImage: HTMLImageElement | HTMLCanvasElement,
  ann: BlurAnnotation,
  cropRect: Rect,
) {
  const bx = Math.round(ann.x);
  const by = Math.round(ann.y);
  const bw = Math.round(ann.width);
  const bh = Math.round(ann.height);
  if (bw < 2 || bh < 2) return;

  if (ann.mode === 'redact') {
    ctx.save();
    ctx.globalAlpha = 1;
    ctx.fillStyle = ann.color || '#09090b';
    roundedRectPath(ctx, bx, by, bw, bh, ann.borderRadius ?? 3);
    ctx.fill();
    ctx.restore();
    return;
  }

  const sx = Math.max(0, Math.min(sourceImage.width - 1, cropRect.x + bx));
  const sy = Math.max(0, Math.min(sourceImage.height - 1, cropRect.y + by));
  const sw = Math.max(1, Math.min(sourceImage.width - sx, bw));
  const sh = Math.max(1, Math.min(sourceImage.height - sy, bh));

  ctx.save();
  ctx.beginPath();
  ctx.rect(bx, by, bw, bh);
  ctx.clip();

  if (ann.mode === 'pixelate') {
    const blockSize = Math.max(4, Math.min(36, Math.round(ann.strength)));
    const smallW = Math.max(1, Math.ceil(sw / blockSize));
    const smallH = Math.max(1, Math.ceil(sh / blockSize));
    const tmp = document.createElement('canvas');
    tmp.width = smallW;
    tmp.height = smallH;
    const tctx = tmp.getContext('2d');
    if (tctx) {
      tctx.imageSmoothingEnabled = true;
      tctx.drawImage(sourceImage, sx, sy, sw, sh, 0, 0, smallW, smallH);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(tmp, 0, 0, smallW, smallH, bx, by, bw, bh);
    }
  } else {
    const blurPx = Math.max(3, Math.min(28, ann.strength));
    ctx.filter = `blur(${blurPx}px)`;
    // Draw slightly expanded source region to avoid dark edge halo inside the clip
    const pad = blurPx * 2;
    const ex = Math.max(0, sx - pad);
    const ey = Math.max(0, sy - pad);
    const ew = Math.min(sourceImage.width - ex, sw + pad * 2);
    const eh = Math.min(sourceImage.height - ey, sh + pad * 2);
    const dx = bx - (sx - ex);
    const dy = by - (sy - ey);
    ctx.drawImage(sourceImage, ex, ey, ew, eh, dx, dy, ew, eh);
  }

  ctx.restore();
}

function drawArrow(ctx: CanvasRenderingContext2D, ann: ArrowAnnotation) {
  const dx = ann.x2 - ann.x1;
  const dy = ann.y2 - ann.y1;
  const length = Math.hypot(dx, dy);
  if (length < 2) return;

  const angle = Math.atan2(dy, dx);
  const headLength = Math.max(14, ann.strokeWidth * 4.2);
  const headWidth = Math.max(11, ann.strokeWidth * 3.1);

  ctx.save();
  ctx.globalAlpha = ann.opacity;
  if (ann.shadow) {
    ctx.shadowColor = 'rgba(0,0,0,0.45)';
    ctx.shadowBlur = 10;
    ctx.shadowOffsetY = 3;
  }

  // Tapered shaft stops cleanly inside arrowhead base
  const shaftEndX = ann.x2 - Math.cos(angle) * (headLength * 0.72);
  const shaftEndY = ann.y2 - Math.sin(angle) * (headLength * 0.72);

  ctx.strokeStyle = ann.color;
  ctx.lineWidth = ann.strokeWidth;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(ann.x1, ann.y1);
  ctx.lineTo(shaftEndX, shaftEndY);
  ctx.stroke();

  // Crisp filled vector arrowhead
  ctx.fillStyle = ann.color;
  ctx.beginPath();
  ctx.moveTo(ann.x2, ann.y2);
  ctx.lineTo(
    ann.x2 - headLength * Math.cos(angle) + (headWidth / 2) * Math.sin(angle),
    ann.y2 - headLength * Math.sin(angle) - (headWidth / 2) * Math.cos(angle),
  );
  ctx.lineTo(
    ann.x2 - headLength * 0.82 * Math.cos(angle),
    ann.y2 - headLength * 0.82 * Math.sin(angle),
  );
  ctx.lineTo(
    ann.x2 - headLength * Math.cos(angle) - (headWidth / 2) * Math.sin(angle),
    ann.y2 - headLength * Math.sin(angle) + (headWidth / 2) * Math.cos(angle),
  );
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawRectangle(ctx: CanvasRenderingContext2D, ann: RectangleAnnotation) {
  if (ann.fillColor) {
    const blend: BlendMode = ann.fillBlendMode ?? 'multiply';
    const intensity = ann.fillOpacity ?? 0.9;
    ctx.save();
    ctx.globalCompositeOperation = blend;
    ctx.globalAlpha = effectiveBlendAlpha(blend, intensity * ann.opacity);
    roundedRectPath(ctx, ann.x, ann.y, ann.width, ann.height, ann.borderRadius);
    ctx.fillStyle = stripHexAlpha(ann.fillColor);
    ctx.fill();
    ctx.restore();
  }

  if (ann.strokeWidth > 0) {
    ctx.save();
    ctx.globalAlpha = ann.opacity;
    if (ann.shadow) {
      ctx.shadowColor = 'rgba(0,0,0,0.38)';
      ctx.shadowBlur = 10;
      ctx.shadowOffsetY = 3;
    }
    roundedRectPath(ctx, ann.x, ann.y, ann.width, ann.height, ann.borderRadius);
    ctx.strokeStyle = ann.color;
    ctx.lineWidth = ann.strokeWidth;
    ctx.stroke();
    ctx.restore();
  }
}

function drawEllipse(ctx: CanvasRenderingContext2D, ann: EllipseAnnotation) {
  const trace = () => {
    ctx.beginPath();
    ctx.ellipse(
      ann.x + ann.width / 2,
      ann.y + ann.height / 2,
      Math.max(1, ann.width / 2),
      Math.max(1, ann.height / 2),
      0,
      0,
      Math.PI * 2,
    );
  };

  if (ann.fillColor) {
    const blend: BlendMode = ann.fillBlendMode ?? 'multiply';
    const intensity = ann.fillOpacity ?? 0.9;
    ctx.save();
    ctx.globalCompositeOperation = blend;
    ctx.globalAlpha = effectiveBlendAlpha(blend, intensity * ann.opacity);
    trace();
    ctx.fillStyle = stripHexAlpha(ann.fillColor);
    ctx.fill();
    ctx.restore();
  }

  if (ann.strokeWidth > 0) {
    ctx.save();
    ctx.globalAlpha = ann.opacity;
    if (ann.shadow) {
      ctx.shadowColor = 'rgba(0,0,0,0.38)';
      ctx.shadowBlur = 10;
      ctx.shadowOffsetY = 3;
    }
    trace();
    ctx.strokeStyle = ann.color;
    ctx.lineWidth = ann.strokeWidth;
    ctx.stroke();
    ctx.restore();
  }
}

function drawHighlight(ctx: CanvasRenderingContext2D, ann: HighlightAnnotation) {
  const blend: BlendMode = ann.blendMode ?? 'multiply';
  ctx.save();
  ctx.globalCompositeOperation = blend;
  ctx.globalAlpha = effectiveBlendAlpha(blend, ann.opacity);
  ctx.fillStyle = ann.color;
  roundedRectPath(ctx, ann.x, ann.y, ann.width, ann.height, 4);
  ctx.fill();
  ctx.restore();
}

function drawStep(ctx: CanvasRenderingContext2D, ann: StepAnnotation) {
  ctx.save();
  ctx.globalAlpha = ann.opacity;
  ctx.shadowColor = 'rgba(0,0,0,0.42)';
  ctx.shadowBlur = 12;
  ctx.shadowOffsetY = 3;

  // Outer white halo ring
  ctx.beginPath();
  ctx.arc(ann.x, ann.y, ann.radius + 2.5, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();

  // Main colored badge
  ctx.shadowColor = 'transparent';
  ctx.beginPath();
  ctx.arc(ann.x, ann.y, ann.radius, 0, Math.PI * 2);
  ctx.fillStyle = ann.color;
  ctx.fill();

  // Crisp centered step number
  ctx.fillStyle = ann.textColor || '#ffffff';
  ctx.font = `700 ${Math.round(ann.radius * 1.05)}px "Inter", "Segoe UI", system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(ann.number), ann.x, ann.y + 1);
  ctx.restore();
}

function drawText(ctx: CanvasRenderingContext2D, ann: TextAnnotation) {
  const lines = (ann.text || 'Texto').split('\n');
  ctx.save();
  ctx.globalAlpha = ann.opacity;
  const weight = ann.bold ? '700' : '500';
  ctx.font = `${weight} ${ann.fontSize}px "Inter", "Segoe UI", system-ui, sans-serif`;
  const lineHeight = ann.fontSize * 1.3;
  const padX = 10;
  const padY = 6;
  const maxWidth = Math.max(...lines.map((l) => ctx.measureText(l).width), 28);
  const boxW = maxWidth + padX * 2;
  const boxH = lines.length * lineHeight + padY * 2;

  if (ann.backgroundColor) {
    ctx.shadowColor = 'rgba(0,0,0,0.35)';
    ctx.shadowBlur = 10;
    ctx.shadowOffsetY = 3;
    ctx.fillStyle = ann.backgroundColor;
    roundedRectPath(ctx, ann.x, ann.y, boxW, boxH, 8);
    ctx.fill();
    ctx.shadowColor = 'transparent';
  } else {
    ctx.shadowColor = 'rgba(0,0,0,0.75)';
    ctx.shadowBlur = 6;
    ctx.shadowOffsetY = 1;
  }

  ctx.fillStyle = ann.textColor;
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  lines.forEach((line, i) => {
    ctx.fillText(line, ann.x + padX, ann.y + padY + i * lineHeight);
  });
  ctx.restore();
}

export const LOUPE_RECTANGLE_ASPECT = 1.6;

export function reshapeLoupe(
  ann: LoupeAnnotation,
  shape: LoupeAnnotation['shape'],
): LoupeAnnotation {
  const cx = ann.x + ann.width / 2;
  const cy = ann.y + ann.height / 2;
  let width = ann.width;
  let height = ann.height;

  if (shape === 'circle' || shape === 'square') {
    const side = Math.max(80, Math.round((ann.width + ann.height) / 2));
    width = side;
    height = side;
  } else if (shape === 'rectangle') {
    height = Math.max(72, Math.round(Math.min(ann.width, ann.height)));
    width = Math.round(height * LOUPE_RECTANGLE_ASPECT);
  }

  return {
    ...ann,
    shape,
    x: Math.round(cx - width / 2),
    y: Math.round(cy - height / 2),
    width,
    height,
  };
}

function drawLoupe(
  ctx: CanvasRenderingContext2D,
  sourceImage: HTMLImageElement | HTMLCanvasElement,
  ann: LoupeAnnotation,
  cropRect: Rect,
) {
  if (ann.width < 12 || ann.height < 12) return;
  const zoom = Math.max(1.25, Math.min(6, ann.zoom || 2.5));
  const cx = ann.x + ann.width / 2;
  const cy = ann.y + ann.height / 2;
  const radius = Math.max(8, Math.min(ann.width, ann.height) / 2);

  const drawX = ann.shape === 'circle' ? cx - radius : ann.x;
  const drawY = ann.shape === 'circle' ? cy - radius : ann.y;
  const drawW = ann.shape === 'circle' ? radius * 2 : ann.width;
  const drawH = ann.shape === 'circle' ? radius * 2 : ann.height;

  const hasPointer = Boolean(ann.showPointer);
  const pointerX = hasPointer ? (ann.pointerX ?? cx) : cx;
  const pointerY = hasPointer ? (ann.pointerY ?? cy) : cy;

  const traceShape = () => {
    if (ann.shape === 'circle') {
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.closePath();
    } else {
      roundedRectPath(ctx, drawX, drawY, drawW, drawH, ann.borderRadius ?? 12);
    }
  };

  // 1. Optional Screenpresso-style callout pointer triangle (drawn cleanly behind the lens)
  const pdx = pointerX - cx;
  const pdy = pointerY - cy;
  const pDist = Math.hypot(pdx, pdy);
  if (hasPointer && pDist > 12) {
    const ux = pdx / pDist;
    const uy = pdy / pDist;
    const perpX = -uy;
    const perpY = ux;
    const baseHalf = Math.min(40, Math.max(16, Math.min(drawW, drawH) * 0.22));
    // Anchor base slightly inside the lens so there is never a seam on any shape
    const anchorOffset = Math.min(drawW, drawH) * 0.12;
    const baseX = cx + ux * anchorOffset;
    const baseY = cy + uy * anchorOffset;

    ctx.save();
    ctx.globalAlpha = ann.opacity;
    if (ann.shadow) {
      ctx.shadowColor = 'rgba(0, 0, 0, 0.48)';
      ctx.shadowBlur = 18;
      ctx.shadowOffsetY = 5;
    }
    ctx.fillStyle = ann.color;
    ctx.beginPath();
    ctx.moveTo(baseX + perpX * baseHalf, baseY + perpY * baseHalf);
    ctx.lineTo(pointerX, pointerY);
    ctx.lineTo(baseX - perpX * baseHalf, baseY - perpY * baseHalf);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // 2. Elevated drop shadow behind the loupe lens
  ctx.save();
  ctx.globalAlpha = ann.opacity;
  if (ann.shadow) {
    ctx.shadowColor = 'rgba(0, 0, 0, 0.52)';
    ctx.shadowBlur = 22;
    ctx.shadowOffsetY = 6;
    ctx.fillStyle = '#0b0d12';
    traceShape();
    ctx.fill();
  }
  ctx.restore();

  // 3. Clipped magnified image viewport centered on (pointerX, pointerY) when pointer active, or (cx, cy) in-place
  ctx.save();
  ctx.globalAlpha = ann.opacity;
  traceShape();
  ctx.clip();

  ctx.fillStyle = '#0b0d12';
  ctx.fillRect(drawX, drawY, drawW, drawH);

  const sampleW = drawW / zoom;
  const sampleH = drawH / zoom;
  const srcX = cropRect.x + pointerX - sampleW / 2;
  const srcY = cropRect.y + pointerY - sampleH / 2;

  const clippedSx = Math.max(0, srcX);
  const clippedSy = Math.max(0, srcY);
  const clippedEx = Math.min(sourceImage.width, srcX + sampleW);
  const clippedEy = Math.min(sourceImage.height, srcY + sampleH);
  const validSw = clippedEx - clippedSx;
  const validSh = clippedEy - clippedSy;

  if (validSw > 0 && validSh > 0) {
    const destX = drawX + (clippedSx - srcX) * zoom;
    const destY = drawY + (clippedSy - srcY) * zoom;
    const destW = validSw * zoom;
    const destH = validSh * zoom;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(sourceImage, clippedSx, clippedSy, validSw, validSh, destX, destY, destW, destH);
  }

  // Subtle inner glass highlight rim
  traceShape();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.32)';
  ctx.lineWidth = Math.max(2, ann.strokeWidth + 1.5);
  ctx.stroke();
  ctx.restore();

  // 4. Outer colored lens border
  ctx.save();
  ctx.globalAlpha = ann.opacity;
  traceShape();
  ctx.strokeStyle = ann.color;
  ctx.lineWidth = Math.max(2, ann.strokeWidth);
  ctx.stroke();
  ctx.restore();
}

function drawFreehand(ctx: CanvasRenderingContext2D, ann: FreehandAnnotation) {
  if (ann.points.length < 2) return;
  ctx.save();
  ctx.globalAlpha = ann.opacity;
  ctx.strokeStyle = ann.color;
  ctx.lineWidth = ann.strokeWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(ann.points[0].x, ann.points[0].y);
  for (let i = 1; i < ann.points.length - 1; i++) {
    const midX = (ann.points[i].x + ann.points[i + 1].x) / 2;
    const midY = (ann.points[i].y + ann.points[i + 1].y) / 2;
    ctx.quadraticCurveTo(ann.points[i].x, ann.points[i].y, midX, midY);
  }
  const last = ann.points[ann.points.length - 1];
  ctx.lineTo(last.x, last.y);
  ctx.stroke();
  ctx.restore();
}

function addRoundedRectSubpath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

export function createDefaultScopeRegion(
  focus: Rect,
  maxWidth: number,
  maxHeight: number,
  padding = 68,
): Rect {
  const x = Math.max(0, Math.round(focus.x - padding));
  const y = Math.max(0, Math.round(focus.y - padding));
  const right = Math.min(maxWidth, Math.round(focus.x + focus.width + padding));
  const bottom = Math.min(maxHeight, Math.round(focus.y + focus.height + padding));
  return {
    x,
    y,
    width: Math.max(focus.width + 16, right - x),
    height: Math.max(focus.height + 16, bottom - y),
  };
}

function drawBlurredBackdropInCurrentClip(
  ctx: CanvasRenderingContext2D,
  sourceImage: HTMLImageElement | HTMLCanvasElement,
  cropRect: Rect,
  area: Rect,
  blurPx: number,
) {
  const clampedBlur = Math.max(2, Math.min(28, blurPx));
  const sx = Math.max(0, Math.min(sourceImage.width - 1, cropRect.x + area.x));
  const sy = Math.max(0, Math.min(sourceImage.height - 1, cropRect.y + area.y));
  const sw = Math.max(1, Math.min(sourceImage.width - sx, area.width));
  const sh = Math.max(1, Math.min(sourceImage.height - sy, area.height));

  const expand = Math.ceil(clampedBlur * 2.2);
  const ex = Math.max(0, sx - expand);
  const ey = Math.max(0, sy - expand);
  const ew = Math.min(sourceImage.width - ex, sw + expand * 2);
  const eh = Math.min(sourceImage.height - ey, sh + expand * 2);
  const dx = area.x - (sx - ex);
  const dy = area.y - (sy - ey);

  ctx.save();
  ctx.filter = `blur(${clampedBlur}px)`;
  ctx.drawImage(sourceImage, ex, ey, ew, eh, dx, dy, ew, eh);
  ctx.restore();
}

function drawSpotlights(
  ctx: CanvasRenderingContext2D,
  sourceImage: HTMLImageElement | HTMLCanvasElement,
  spotlights: SpotlightAnnotation[],
  cropRect: Rect,
) {
  if (spotlights.length === 0) return;

  const wholeSpotlights = spotlights.filter((s) => (s.scope ?? 'whole') === 'whole');
  const regionSpotlights = spotlights.filter((s) => s.scope === 'region');

  // 1. Whole-image spotlights (single unified evenodd cutout across all whole-scope spotlights)
  if (wholeSpotlights.length > 0) {
    const wantsBlur = wholeSpotlights.some(
      (s) => s.effect === 'blur' || s.effect === 'dim-blur',
    );
    const wantsDim = wholeSpotlights.some(
      (s) => (s.effect ?? 'dim') === 'dim' || s.effect === 'dim-blur',
    );
    const maxBlur = Math.max(...wholeSpotlights.map((s) => s.blurStrength ?? 9));
    const maxDim = Math.max(...wholeSpotlights.map((s) => s.dimOpacity ?? 0.62));

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, cropRect.width, cropRect.height);
    for (const s of wholeSpotlights) {
      if (s.width < 2 || s.height < 2) continue;
      addRoundedRectSubpath(ctx, s.x, s.y, s.width, s.height, s.borderRadius ?? 8);
    }
    ctx.clip('evenodd');

    if (wantsBlur) {
      drawBlurredBackdropInCurrentClip(
        ctx,
        sourceImage,
        cropRect,
        { x: 0, y: 0, width: cropRect.width, height: cropRect.height },
        maxBlur,
      );
    }
    if (wantsDim) {
      ctx.fillStyle = `rgba(5, 8, 15, ${Math.max(0.12, Math.min(0.92, maxDim))})`;
      ctx.fillRect(0, 0, cropRect.width, cropRect.height);
    }
    ctx.restore();

    for (const s of wholeSpotlights) {
      if (s.width < 2 || s.height < 2 || s.strokeWidth <= 0) continue;
      ctx.save();
      ctx.globalAlpha = s.opacity;
      ctx.shadowColor = 'rgba(0, 0, 0, 0.35)';
      ctx.shadowBlur = 10;
      roundedRectPath(ctx, s.x, s.y, s.width, s.height, s.borderRadius ?? 8);
      ctx.strokeStyle = s.color;
      ctx.lineWidth = s.strokeWidth;
      ctx.stroke();
      ctx.restore();
    }
  }

  // 2. Region-scoped spotlights: blur and/or dim ONLY inside scopeRegion minus the crisp inner focus window
  for (const s of regionSpotlights) {
    if (s.width < 2 || s.height < 2) continue;
    const outer =
      s.scopeRegion ??
      createDefaultScopeRegion(
        { x: s.x, y: s.y, width: s.width, height: s.height },
        cropRect.width,
        cropRect.height,
      );
    if (outer.width < 4 || outer.height < 4) continue;

    const eff = s.effect ?? 'blur';
    const wantsBlur = eff === 'blur' || eff === 'dim-blur';
    const wantsDim = eff === 'dim' || eff === 'dim-blur';
    const blurPx = s.blurStrength ?? 9;
    const dimOp = Math.max(0.12, Math.min(0.92, s.dimOpacity ?? 0.58));

    ctx.save();
    ctx.beginPath();
    addRoundedRectSubpath(ctx, outer.x, outer.y, outer.width, outer.height, s.borderRadius ?? 8);
    addRoundedRectSubpath(ctx, s.x, s.y, s.width, s.height, s.borderRadius ?? 8);
    ctx.clip('evenodd');

    if (wantsBlur) {
      drawBlurredBackdropInCurrentClip(ctx, sourceImage, cropRect, outer, blurPx);
    }
    if (wantsDim) {
      ctx.fillStyle = `rgba(5, 8, 15, ${dimOp})`;
      ctx.fillRect(outer.x, outer.y, outer.width, outer.height);
    }
    ctx.restore();

    // Outer boundary border (optional — enabled by default in region scope, with independent color!)
    if ((s.showOuterBorder ?? true) && s.strokeWidth > 0) {
      ctx.save();
      ctx.globalAlpha = s.opacity;
      ctx.shadowColor = 'rgba(0, 0, 0, 0.32)';
      ctx.shadowBlur = 8;
      roundedRectPath(ctx, outer.x, outer.y, outer.width, outer.height, s.borderRadius ?? 8);
      ctx.strokeStyle = s.outerBorderColor ?? s.color;
      ctx.lineWidth = s.strokeWidth;
      ctx.stroke();
      ctx.restore();
    }

    // Inner focus window border
    if (s.strokeWidth > 0) {
      ctx.save();
      ctx.globalAlpha = s.opacity;
      ctx.shadowColor = 'rgba(0, 0, 0, 0.35)';
      ctx.shadowBlur = 10;
      roundedRectPath(ctx, s.x, s.y, s.width, s.height, s.borderRadius ?? 8);
      ctx.strokeStyle = s.color;
      ctx.lineWidth = s.strokeWidth;
      ctx.stroke();
      ctx.restore();
    }
  }
}

function drawStampIcon(
  ctx: CanvasRenderingContext2D,
  kind: StampKind,
  cx: number,
  cy: number,
  r: number,
  color: string,
) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = Math.max(2, r * 0.28);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  switch (kind) {
    case 'pass': {
      ctx.beginPath();
      ctx.moveTo(cx - r * 0.62, cy + r * 0.04);
      ctx.lineTo(cx - r * 0.14, cy + r * 0.52);
      ctx.lineTo(cx + r * 0.68, cy - r * 0.45);
      ctx.stroke();
      break;
    }
    case 'fail': {
      const d = r * 0.52;
      ctx.beginPath();
      ctx.moveTo(cx - d, cy - d);
      ctx.lineTo(cx + d, cy + d);
      ctx.moveTo(cx + d, cy - d);
      ctx.lineTo(cx - d, cy + d);
      ctx.stroke();
      break;
    }
    case 'blocked': {
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.68, 0, Math.PI * 2);
      ctx.stroke();
      const d = r * 0.46;
      ctx.beginPath();
      ctx.moveTo(cx - d, cy + d);
      ctx.lineTo(cx + d, cy - d);
      ctx.stroke();
      break;
    }
    case 'warning': {
      ctx.beginPath();
      ctx.moveTo(cx, cy - r * 0.7);
      ctx.lineTo(cx + r * 0.74, cy + r * 0.62);
      ctx.lineTo(cx - r * 0.74, cy + r * 0.62);
      ctx.closePath();
      ctx.stroke();
      ctx.lineWidth = Math.max(1.8, r * 0.22);
      ctx.beginPath();
      ctx.moveTo(cx, cy - r * 0.2);
      ctx.lineTo(cx, cy + r * 0.2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy + r * 0.42, Math.max(1.2, r * 0.12), 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'bug': {
      // Crisp stylized bug silhouette
      ctx.beginPath();
      ctx.ellipse(cx, cy + r * 0.1, r * 0.42, r * 0.54, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(cx, cy - r * 0.44, r * 0.24, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = Math.max(1.5, r * 0.18);
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(cx + side * r * 0.36, cy - r * 0.14);
        ctx.lineTo(cx + side * r * 0.74, cy - r * 0.32);
        ctx.moveTo(cx + side * r * 0.42, cy + r * 0.12);
        ctx.lineTo(cx + side * r * 0.78, cy + r * 0.12);
        ctx.moveTo(cx + side * r * 0.36, cy + r * 0.38);
        ctx.lineTo(cx + side * r * 0.72, cy + r * 0.56);
        ctx.stroke();
      }
      break;
    }
  }
  ctx.restore();
}

function drawStamp(ctx: CanvasRenderingContext2D, ann: StampAnnotation) {
  const scale = Math.max(0.5, Math.min(2.6, ann.scale || 1));
  const label = (ann.label || 'PASS').toUpperCase();
  const fontSize = Math.round(18 * scale);

  ctx.save();
  ctx.globalAlpha = ann.opacity;
  ctx.translate(ann.x, ann.y);
  ctx.rotate(((ann.rotation || 0) * Math.PI) / 180);

  ctx.font = `800 ${fontSize}px "Inter", "Segoe UI", system-ui, sans-serif`;
  const textW = ctx.measureText(label).width;
  const iconR = 10 * scale;
  const padX = 14 * scale;
  const gap = 9 * scale;
  const boxW = Math.round(padX * 2 + iconR * 2 + gap + textW);
  const boxH = Math.round(40 * scale);
  const x = -boxW / 2;
  const y = -boxH / 2;
  const radius = ann.style === 'outline' ? 8 * scale : 10 * scale;

  if (ann.style === 'outline') {
    // Classic translucent rubber-stamp look with bold double-feel border
    ctx.shadowColor = 'rgba(0, 0, 0, 0.35)';
    ctx.shadowBlur = 10;
    ctx.shadowOffsetY = 2;
    ctx.fillStyle = 'rgba(9, 11, 16, 0.72)';
    roundedRectPath(ctx, x, y, boxW, boxH, radius);
    ctx.fill();
    ctx.shadowColor = 'transparent';

    ctx.strokeStyle = ann.color;
    ctx.lineWidth = Math.max(2.5, 3 * scale);
    roundedRectPath(ctx, x, y, boxW, boxH, radius);
    ctx.stroke();

    drawStampIcon(ctx, ann.kind, x + padX + iconR, 0, iconR, ann.color);
    ctx.fillStyle = ann.color;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillText(label, x + padX + iconR * 2 + gap, 1 * scale);
  } else {
    // Crisp modern solid badge with elevated shadow
    ctx.shadowColor = 'rgba(0, 0, 0, 0.46)';
    ctx.shadowBlur = 16;
    ctx.shadowOffsetY = 4;
    ctx.fillStyle = ann.color;
    roundedRectPath(ctx, x, y, boxW, boxH, radius);
    ctx.fill();
    ctx.shadowColor = 'transparent';

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
    ctx.lineWidth = Math.max(1.2, 1.5 * scale);
    roundedRectPath(ctx, x + 0.75, y + 0.75, boxW - 1.5, boxH - 1.5, radius);
    ctx.stroke();

    drawStampIcon(ctx, ann.kind, x + padX + iconR, 0, iconR, '#ffffff');
    ctx.fillStyle = '#ffffff';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillText(label, x + padX + iconR * 2 + gap, 1 * scale);
  }

  ctx.restore();
}

function drawEvidenceFooter(
  ctx: CanvasRenderingContext2D,
  width: number,
  yOffset: number,
  footer: EvidenceFooter,
) {
  const h = EVIDENCE_FOOTER_HEIGHT;
  const isLight = footer.theme === 'light';

  ctx.save();
  ctx.fillStyle = isLight ? '#f1f5f9' : '#0f131d';
  ctx.fillRect(0, yOffset, width, h);

  // Subtle top divider
  ctx.fillStyle = isLight ? 'rgba(15, 23, 42, 0.12)' : 'rgba(255, 255, 255, 0.10)';
  ctx.fillRect(0, yOffset, width, 1);

  const midY = yOffset + h / 2;
  let cursorX = 12;

  const drawPill = (text: string, bg: string, fg: string) => {
    ctx.font = '700 11px "Inter", "Segoe UI", system-ui, sans-serif';
    const tw = ctx.measureText(text).width;
    const pw = tw + 14;
    const ph = 22;
    ctx.fillStyle = bg;
    roundedRectPath(ctx, cursorX, midY - ph / 2, pw, ph, 6);
    ctx.fill();
    ctx.fillStyle = fg;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillText(text, cursorX + 7, midY + 0.5);
    cursorX += pw + 8;
  };

  // Brand dot
  ctx.fillStyle = '#6366f1';
  ctx.beginPath();
  ctx.arc(cursorX + 4, midY, 4, 0, Math.PI * 2);
  ctx.fill();
  cursorX += 14;

  // Optional status pill
  if (footer.status) {
    const preset = STAMP_PRESETS.find((p) => p.kind === footer.status);
    if (preset) {
      drawPill(preset.label, preset.color, '#ffffff');
    }
  }

  // Optional environment pill
  if (footer.environment) {
    const envBg = ENV_COLORS[footer.environment] ?? '#475569';
    drawPill(footer.environment, envBg, '#ffffff');
  }

  // Optional ticket / test case ID
  if (footer.ticketId.trim()) {
    drawPill(
      footer.ticketId.trim(),
      isLight ? 'rgba(15, 23, 42, 0.10)' : 'rgba(255, 255, 255, 0.11)',
      isLight ? '#0f172a' : '#f8fafc',
    );
  }

  // Right-aligned timestamp (measured first so customNote clips cleanly before it)
  let rightLimit = width - 12;
  if (footer.showTimestamp) {
    const ts =
      footer.timestampText.trim() ||
      new Date().toLocaleString('pt-BR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });
    ctx.font = '600 11px "Cascadia Code", "Consolas", monospace';
    const tsW = ctx.measureText(ts).width;
    ctx.fillStyle = isLight ? '#475569' : '#94a3b8';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'right';
    ctx.fillText(ts, width - 12, midY + 0.5);
    rightLimit = width - 12 - tsW - 14;
  }

  // Optional custom note in remaining middle space
  if (footer.customNote.trim() && rightLimit - cursorX > 40) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(cursorX, yOffset, Math.max(0, rightLimit - cursorX), h);
    ctx.clip();
    ctx.font = '500 11.5px "Inter", "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = isLight ? '#334155' : '#cbd5e1';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillText(footer.customNote.trim(), cursorX, midY + 0.5);
    ctx.restore();
  }

  ctx.restore();
}

export function renderComposition(
  ctx: CanvasRenderingContext2D,
  sourceImage: HTMLImageElement | HTMLCanvasElement,
  crop: Rect | null,
  annotations: Annotation[],
  frameStyle: FrameStyle,
  evidenceFooter?: EvidenceFooter,
) {
  const { width, height, cropRect, pad, footerHeight } = getOutputDimensions(
    sourceImage.width,
    sourceImage.height,
    crop,
    frameStyle,
    evidenceFooter,
  );
  const cardHeight = cropRect.height + footerHeight;

  ctx.clearRect(0, 0, width, height);
  drawFrameBackground(ctx, width, height, frameStyle);

  const radius = frameStyle.enabled ? frameStyle.borderRadius : 0;

  // Draw card shadow if frame enabled
  if (frameStyle.enabled && frameStyle.shadow !== 'none') {
    ctx.save();
    ctx.shadowColor =
      frameStyle.shadow === 'deep' ? 'rgba(0, 0, 0, 0.58)' : 'rgba(0, 0, 0, 0.30)';
    ctx.shadowBlur = frameStyle.shadow === 'deep' ? 44 : 20;
    ctx.shadowOffsetY = frameStyle.shadow === 'deep' ? 20 : 8;
    ctx.fillStyle = '#09090b';
    roundedRectPath(ctx, pad, pad, cropRect.width, cardHeight, radius);
    ctx.fill();
    ctx.restore();
  }

  // Draw clipped screenshot + blur/redact + spotlight dimmer + optional audit footer
  ctx.save();
  roundedRectPath(ctx, pad, pad, cropRect.width, cardHeight, radius);
  ctx.clip();
  ctx.translate(pad, pad);
  ctx.drawImage(
    sourceImage,
    cropRect.x,
    cropRect.y,
    cropRect.width,
    cropRect.height,
    0,
    0,
    cropRect.width,
    cropRect.height,
  );

  // Apply blur / pixelate / solid redact strictly on top of the screenshot
  for (const ann of annotations) {
    if (ann.type === 'blur') {
      drawBlurAnnotation(ctx, sourceImage, ann, cropRect);
    }
  }

  // Apply spotlight dimmer cutouts on top of screenshot (before arrows/stamps/loupes)
  const spotlights = annotations.filter(
    (a): a is SpotlightAnnotation => a.type === 'spotlight',
  );
  if (spotlights.length > 0) {
    drawSpotlights(ctx, sourceImage, spotlights, cropRect);
  }

  // Draw optional QA Audit Footer neatly beneath the screenshot
  if (evidenceFooter?.enabled && footerHeight > 0) {
    drawEvidenceFooter(ctx, cropRect.width, cropRect.height, evidenceFooter);
  }
  ctx.restore();

  // Optional crisp border around screenshot card
  if (frameStyle.enabled && frameStyle.borderColor) {
    ctx.save();
    roundedRectPath(ctx, pad + 0.5, pad + 0.5, cropRect.width - 1, cardHeight - 1, radius);
    ctx.strokeStyle = frameStyle.borderColor;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
  }

  // Draw vector annotations on top (coordinates relative to the cropped image origin)
  ctx.save();
  ctx.translate(pad, pad);
  for (const ann of annotations) {
    switch (ann.type) {
      case 'highlight':
        drawHighlight(ctx, ann);
        break;
      case 'rectangle':
        drawRectangle(ctx, ann);
        break;
      case 'ellipse':
        drawEllipse(ctx, ann);
        break;
      case 'freehand':
        drawFreehand(ctx, ann);
        break;
      case 'arrow':
        drawArrow(ctx, ann);
        break;
      case 'text':
        drawText(ctx, ann);
        break;
      case 'step':
        drawStep(ctx, ann);
        break;
      case 'loupe':
        drawLoupe(ctx, sourceImage, ann, cropRect);
        break;
      case 'stamp':
        drawStamp(ctx, ann);
        break;
      case 'blur':
      case 'spotlight':
        break;
    }
  }
  ctx.restore();
}

export function renderToDataUrl(
  sourceImage: HTMLImageElement | HTMLCanvasElement,
  crop: Rect | null,
  annotations: Annotation[],
  frameStyle: FrameStyle,
  format: 'png' | 'jpeg' = 'png',
  quality = 0.94,
  evidenceFooter?: EvidenceFooter,
): string {
  const { width, height } = getOutputDimensions(
    sourceImage.width,
    sourceImage.height,
    crop,
    frameStyle,
    evidenceFooter,
  );
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, width);
  canvas.height = Math.max(1, height);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not acquire 2D rendering context');

  if (format === 'jpeg') {
    ctx.fillStyle = '#0b0d12';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  renderComposition(ctx, sourceImage, crop, annotations, frameStyle, evidenceFooter);
  return format === 'jpeg'
    ? canvas.toDataURL('image/jpeg', quality)
    : canvas.toDataURL('image/png');
}
