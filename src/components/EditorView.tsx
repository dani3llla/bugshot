import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  createDefaultScopeRegion,
  getAnnotationBounds,
  getOutputDimensions,
  hitTestAnnotation,
  LOUPE_RECTANGLE_ASPECT,
  nextStepNumber,
  normalizeRect,
  renderComposition,
  renderToDataUrl,
  STAMP_PRESETS,
  translateAnnotation,
} from '../shared/renderer2d';
import {
  DEFAULT_EVIDENCE_FOOTER,
  type Annotation,
  type AnnotationTool,
  type BugShotSettings,
  type CaptureDetail,
  type EvidenceFooter,
  type FrameStyle,
  type LoupeAnnotation,
  type LoupeShape,
  type Point,
  type Rect,
  type SpotlightAnnotation,
} from '../shared/types';
import {
  IconArrow,
  IconBack,
  IconBlur,
  IconCopy,
  IconCrop,
  IconDownload,
  IconEllipse,
  IconHighlight,
  IconLoupe,
  IconPen,
  IconRect,
  IconRedo,
  IconSelect,
  IconSpotlight,
  IconStamp,
  IconStep,
  IconText,
  IconUndo,
} from './Icons';
import { InspectorPanel, type ToolDefaults } from './InspectorPanel';

interface EditorSnapshot {
  annotations: Annotation[];
  crop: Rect | null;
}

interface EditorViewProps {
  capture: CaptureDetail;
  settings: BugShotSettings;
  closeRequestTick: number;
  onBack: () => void;
  onSaved: (updated: CaptureDetail) => void;
  onSavedAndClose: (updated: CaptureDetail) => void;
  onToast: (msg: string) => void;
}

type ResizeHandleId = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

interface HandlePoint {
  id: ResizeHandleId;
  x: number;
  y: number;
}

const makeId = () => `ann_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;

const TOOLS: { id: AnnotationTool; label: string; key: string; icon: React.ReactNode }[] = [
  { id: 'select', label: 'Selecionar', key: 'V', icon: <IconSelect /> },
  { id: 'arrow', label: 'Seta', key: 'A', icon: <IconArrow /> },
  { id: 'rectangle', label: 'Retângulo', key: 'R', icon: <IconRect /> },
  { id: 'ellipse', label: 'Elipse', key: 'O', icon: <IconEllipse /> },
  { id: 'highlight', label: 'Marca-texto', key: 'H', icon: <IconHighlight /> },
  { id: 'step', label: 'Passo Numerado', key: 'N', icon: <IconStep /> },
  { id: 'text', label: 'Texto', key: 'T', icon: <IconText /> },
  { id: 'blur', label: 'Censura (Pixelizar / Blur / Tarja)', key: 'B', icon: <IconBlur /> },
  { id: 'spotlight', label: 'Destaque de Foco (Spotlight)', key: 'S', icon: <IconSpotlight /> },
  { id: 'stamp', label: 'Carimbos QA (PASS / FAIL / BUG)', key: 'Q', icon: <IconStamp /> },
  { id: 'loupe', label: 'Lupa (Círculo / Retângulo / Quadrado / Livre)', key: 'L', icon: <IconLoupe /> },
  { id: 'freehand', label: 'Desenho Livre', key: 'P', icon: <IconPen /> },
  { id: 'crop', label: 'Recortar', key: 'C', icon: <IconCrop /> },
];

type DragMode =
  | { kind: 'create'; start: Point; draft: Annotation }
  | { kind: 'move'; id: string; start: Point; initial: Annotation; moveWholeSpotlight?: boolean }
  | { kind: 'move-multi'; start: Point; initials: Map<string, Annotation> }
  | {
      kind: 'marquee';
      start: Point;
      rect: Rect;
      additive: boolean;
      initialSelectedIds: string[];
    }
  | { kind: 'resize'; id: string; handle: ResizeHandleId; start: Point; initial: Annotation }
  | {
      kind: 'spotlight-scope-resize';
      id: string;
      handle: ResizeHandleId;
      start: Point;
      initial: SpotlightAnnotation;
      initialScope: Rect;
    }
  | { kind: 'arrow-start'; id: string; initial: Annotation }
  | { kind: 'arrow-end'; id: string; initial: Annotation }
  | { kind: 'loupe-pointer'; id: string; initial: LoupeAnnotation }
  | { kind: 'crop'; start: Point; rect: Rect };

function rectsIntersect(a: Rect, b: Rect): boolean {
  return (
    a.x <= b.x + b.width &&
    a.x + a.width >= b.x &&
    a.y <= b.y + b.height &&
    a.y + a.height >= b.y
  );
}

function annotationIntersectsRect(ann: Annotation, rect: Rect): boolean {
  if (rectsIntersect(rect, getAnnotationBounds(ann))) return true;
  if (ann.type === 'spotlight' && ann.scope === 'region' && ann.scopeRegion) {
    if (rectsIntersect(rect, ann.scopeRegion)) return true;
  }
  return false;
}

function defaultLoupeDimensions(shape: LoupeShape): { width: number; height: number } {
  switch (shape) {
    case 'circle':
    case 'square':
      return { width: 190, height: 190 };
    case 'rectangle':
      return { width: 256, height: 160 };
    case 'free':
      return { width: 230, height: 156 };
  }
}

function getRectEightHandles(r: Rect): HandlePoint[] {
  const mx = r.x + r.width / 2;
  const my = r.y + r.height / 2;
  return [
    { id: 'nw', x: r.x, y: r.y },
    { id: 'ne', x: r.x + r.width, y: r.y },
    { id: 'se', x: r.x + r.width, y: r.y + r.height },
    { id: 'sw', x: r.x, y: r.y + r.height },
    { id: 'n', x: mx, y: r.y },
    { id: 'e', x: r.x + r.width, y: my },
    { id: 's', x: mx, y: r.y + r.height },
    { id: 'w', x: r.x, y: my },
  ];
}

function isPointInRect(pt: Point, r: Rect, pad: number): boolean {
  return (
    pt.x >= r.x - pad &&
    pt.x <= r.x + r.width + pad &&
    pt.y >= r.y - pad &&
    pt.y <= r.y + r.height + pad
  );
}

function isPointInsideAdjustmentArea(ann: Annotation, pt: Point, pad: number): boolean {
  const bounds = getAnnotationBounds(ann);
  if (isPointInRect(pt, bounds, pad)) return true;
  if (ann.type === 'loupe' && ann.showPointer) {
    if (Math.hypot(pt.x - ann.pointerX, pt.y - ann.pointerY) <= pad + 4) return true;
  }
  if (ann.type === 'spotlight' && ann.scope === 'region' && ann.scopeRegion) {
    if (isPointInRect(pt, ann.scopeRegion, pad)) return true;
  }
  return false;
}

function getBoxResizeHandles(ann: Annotation): HandlePoint[] {
  if (
    ann.type !== 'rectangle' &&
    ann.type !== 'ellipse' &&
    ann.type !== 'highlight' &&
    ann.type !== 'blur' &&
    ann.type !== 'spotlight' &&
    ann.type !== 'loupe'
  ) {
    return [];
  }
  const b = getAnnotationBounds(ann);
  const mx = b.x + b.width / 2;
  const my = b.y + b.height / 2;
  const corners: HandlePoint[] = [
    { id: 'nw', x: b.x, y: b.y },
    { id: 'ne', x: b.x + b.width, y: b.y },
    { id: 'se', x: b.x + b.width, y: b.y + b.height },
    { id: 'sw', x: b.x, y: b.y + b.height },
  ];
  const allowEdges =
    ann.type !== 'loupe' || ann.shape === 'free';
  if (!allowEdges) return corners;
  return [
    ...corners,
    { id: 'n', x: mx, y: b.y },
    { id: 'e', x: b.x + b.width, y: my },
    { id: 's', x: mx, y: b.y + b.height },
    { id: 'w', x: b.x, y: my },
  ];
}

function computeResizedBox(
  initial: Rect,
  handle: ResizeHandleId,
  dx: number,
  dy: number,
  lockedAspect: number | null,
  minSize = 6,
): Rect {
  let left = initial.x;
  let right = initial.x + initial.width;
  let top = initial.y;
  let bottom = initial.y + initial.height;

  if (handle.includes('w')) left = Math.min(right - minSize, initial.x + dx);
  if (handle.includes('e')) right = Math.max(left + minSize, initial.x + initial.width + dx);
  if (handle.includes('n')) top = Math.min(bottom - minSize, initial.y + dy);
  if (handle.includes('s')) bottom = Math.max(top + minSize, initial.y + initial.height + dy);

  let width = right - left;
  let height = bottom - top;

  if (lockedAspect !== null) {
    // Keep anchor corner fixed while locking aspect ratio
    if (width / Math.max(1, height) > lockedAspect) {
      height = Math.max(minSize, width / lockedAspect);
    } else {
      width = Math.max(minSize, height * lockedAspect);
    }
    if (handle.includes('w')) left = right - width;
    if (handle.includes('n')) top = bottom - height;
  }

  return {
    x: Math.round(left),
    y: Math.round(top),
    width: Math.round(width),
    height: Math.round(height),
  };
}

export const EditorView: React.FC<EditorViewProps> = ({
  capture,
  settings,
  closeRequestTick,
  onBack,
  onSaved,
  onSavedAndClose,
  onToast,
}) => {
  const stageWrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const lastCloseTickRef = useRef<number>(closeRequestTick);
  const [sourceImage, setSourceImage] = useState<HTMLImageElement | null>(null);
  const [showCloseConfirm, setShowCloseConfirm] = useState(false);

  const [title, setTitle] = useState(capture.title);
  const [annotations, setAnnotations] = useState<Annotation[]>(capture.annotations);
  const [crop, setCrop] = useState<Rect | null>(capture.crop);
  const [frameStyle, setFrameStyle] = useState<FrameStyle>(capture.frameStyle);
  const [evidenceFooter, setEvidenceFooter] = useState<EvidenceFooter>(() => {
    const captureTs = new Date(capture.createdAt).toLocaleString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    return {
      ...DEFAULT_EVIDENCE_FOOTER,
      timestampText: captureTs,
      ...(capture.evidenceFooter ?? {}),
    };
  });

  const [past, setPast] = useState<EditorSnapshot[]>([]);
  const [future, setFuture] = useState<EditorSnapshot[]>([]);

  const [activeTool, setActiveTool] = useState<AnnotationTool>('arrow');
  const [rawSelectedIds, setSelectedIds] = useState<string[]>([]);
  const selectedIds = useMemo(() => {
    const existing = new Set(annotations.map((a) => a.id));
    return rawSelectedIds.filter((id) => existing.has(id));
  }, [rawSelectedIds, annotations]);
  const selectedId = selectedIds.length === 1 ? selectedIds[0] : null;
  const setSelectedId = useCallback((id: string | null) => {
    setSelectedIds(id ? [id] : []);
  }, []);
  const selectedIdSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const [zoom, setZoom] = useState<number>(1);
  const [dirty, setDirty] = useState(false);

  const [exportFormat, setExportFormat] = useState<'png' | 'jpeg'>(
    settings.defaultExportFormat,
  );
  const [exportQuality, setExportQuality] = useState<number>(
    settings.defaultJpegQuality,
  );

  const [defaults, setDefaults] = useState<ToolDefaults>({
    color: '#fb1c23',
    fillColor: '#ffea00',
    highlightColor: '#ffea00',
    highlightBlendMode: 'multiply',
    highlightOpacity: 1,
    strokeWidth: 2,
    fontSize: 20,
    blurMode: 'pixelate',
    blurStrength: 12,
    redactColor: '#09090b',
    spotlightEffect: 'blur',
    spotlightScope: 'whole',
    spotlightDimOpacity: 0.62,
    spotlightBlurStrength: 9,
    spotlightShowOuterBorder: true,
    spotlightBorderColor: '#fb1c23',
    spotlightOuterBorderColor: '#fb1c23',
    stampKind: 'fail',
    stampStyle: 'badge',
    stampScale: 1,
    stampRotation: -6,
    loupeShape: 'circle',
    loupeZoom: 2.5,
    loupeShowPointer: true,
    shadow: true,
    filled: false,
    fillBlendMode: 'multiply',
    fillOpacity: 0.9,
    textBg: true,
  });

  const [dragState, setDragState] = useState<DragMode | null>(null);
  const [pendingCrop, setPendingCrop] = useState<Rect | null>(null);

  useEffect(() => {
    setTitle(capture.title);
    setAnnotations(capture.annotations);
    setCrop(capture.crop);
    setFrameStyle(capture.frameStyle);
    const captureTs = new Date(capture.createdAt).toLocaleString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    const hasSavedFooter = Boolean(
      capture.evidenceFooter &&
        (capture.evidenceFooter.enabled ||
          capture.evidenceFooter.ticketId ||
          capture.evidenceFooter.customNote ||
          capture.evidenceFooter.status),
    );
    const nextFooter: EvidenceFooter = hasSavedFooter
      ? {
          ...DEFAULT_EVIDENCE_FOOTER,
          timestampText: captureTs,
          ...(capture.evidenceFooter ?? {}),
        }
      : {
          ...DEFAULT_EVIDENCE_FOOTER,
          enabled: settings.qaDefaults.enableFooterByDefault,
          environment: settings.qaDefaults.defaultEnvironment,
          ticketId: settings.qaDefaults.defaultTicketPrefix,
          theme: settings.qaDefaults.defaultFooterTheme,
          timestampText: captureTs,
        };
    if (!nextFooter.timestampText) nextFooter.timestampText = captureTs;
    setEvidenceFooter(nextFooter);
    setExportFormat(settings.defaultExportFormat);
    setExportQuality(settings.defaultJpegQuality);
    setPast([]);
    setFuture([]);
    setSelectedId(null);
    setPendingCrop(null);
    setShowCloseConfirm(false);
    setDirty(false);

    const img = new Image();
    img.onload = () => {
      setSourceImage(img);
      const wrap = stageWrapRef.current;
      if (wrap) {
        const dims = getOutputDimensions(
          img.width,
          img.height,
          capture.crop,
          capture.frameStyle,
          nextFooter,
        );
        const fitW = (wrap.clientWidth - 64) / Math.max(1, dims.width);
        const fitH = (wrap.clientHeight - 64) / Math.max(1, dims.height);
        setZoom(Math.min(1, Math.max(0.2, Math.min(fitW, fitH))));
      }
    };
    img.src = capture.originalDataUrl;
  }, [capture.id, capture.originalDataUrl]);

  const commitHistory = useCallback(
    (nextAnnotations: Annotation[], nextCrop: Rect | null) => {
      setPast((prev) => [...prev.slice(-49), { annotations, crop }]);
      setFuture([]);
      setAnnotations(nextAnnotations);
      setCrop(nextCrop);
      setDirty(true);
    },
    [annotations, crop],
  );

  const undo = useCallback(() => {
    setPast((prev) => {
      if (prev.length === 0) return prev;
      const previous = prev[prev.length - 1];
      setFuture((f) => [{ annotations, crop }, ...f]);
      setAnnotations(previous.annotations);
      setCrop(previous.crop);
      setDirty(true);
      return prev.slice(0, -1);
    });
  }, [annotations, crop]);

  const redo = useCallback(() => {
    setFuture((prev) => {
      if (prev.length === 0) return prev;
      const next = prev[0];
      setPast((p) => [...p, { annotations, crop }]);
      setAnnotations(next.annotations);
      setCrop(next.crop);
      setDirty(true);
      return prev.slice(1);
    });
  }, [annotations, crop]);

  const displayedAnnotations = useMemo(() => {
    if (dragState?.kind === 'create') {
      return [...annotations, dragState.draft];
    }
    return annotations;
  }, [annotations, dragState]);

  const selectedAnnotation = useMemo(
    () => annotations.find((a) => a.id === selectedId) ?? null,
    [annotations, selectedId],
  );

  const outputDims = useMemo(() => {
    if (!sourceImage)
      return {
        width: 1,
        height: 1,
        cropRect: { x: 0, y: 0, width: 1, height: 1 },
        pad: 0,
        footerHeight: 0,
      };
    return getOutputDimensions(
      sourceImage.width,
      sourceImage.height,
      crop,
      frameStyle,
      evidenceFooter,
    );
  }, [sourceImage, crop, frameStyle, evidenceFooter]);

  // Render Canvas 2D live composition + selection & pointer handles
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !sourceImage) return;
    canvas.width = outputDims.width;
    canvas.height = outputDims.height;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    renderComposition(ctx, sourceImage, crop, displayedAnnotations, frameStyle, evidenceFooter);

    const pad = outputDims.pad;
    if (selectedIds.length > 1 && activeTool !== 'crop') {
      ctx.save();
      ctx.translate(pad, pad);
      ctx.strokeStyle = '#818cf8';
      ctx.fillStyle = 'rgba(99, 102, 241, 0.08)';
      ctx.lineWidth = Math.max(1.5, 1.5 / zoom);
      ctx.setLineDash([5 / zoom, 4 / zoom]);
      for (const ann of displayedAnnotations) {
        if (!selectedIdSet.has(ann.id)) continue;
        const b = getAnnotationBounds(ann);
        ctx.fillRect(b.x - 4, b.y - 4, b.width + 8, b.height + 8);
        ctx.strokeRect(b.x - 4, b.y - 4, b.width + 8, b.height + 8);
      }
      ctx.setLineDash([]);
      ctx.restore();
    } else if (selectedAnnotation && activeTool !== 'crop') {
      ctx.save();
      ctx.translate(pad, pad);
      const b = getAnnotationBounds(selectedAnnotation);
      ctx.strokeStyle = '#818cf8';
      ctx.lineWidth = Math.max(1.5, 1.5 / zoom);
      ctx.setLineDash([5 / zoom, 4 / zoom]);
      ctx.strokeRect(b.x - 4, b.y - 4, b.width + 8, b.height + 8);
      ctx.setLineDash([]);

      const hs = Math.max(8, 9.5 / zoom);
      const drawHandle = (hx: number, hy: number, fill = '#ffffff', stroke = '#4f46e5') => {
        ctx.fillStyle = fill;
        ctx.strokeStyle = stroke;
        ctx.lineWidth = Math.max(1.5, 1.8 / zoom);
        ctx.beginPath();
        ctx.arc(hx, hy, hs / 2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      };

      if (selectedAnnotation.type === 'arrow') {
        drawHandle(selectedAnnotation.x1, selectedAnnotation.y1);
        drawHandle(selectedAnnotation.x2, selectedAnnotation.y2);
      } else {
        // For region-scoped Spotlight, also render cyan outer scope boundary + 8 resize handles
        if (
          selectedAnnotation.type === 'spotlight' &&
          selectedAnnotation.scope === 'region' &&
          selectedAnnotation.scopeRegion
        ) {
          const sr = selectedAnnotation.scopeRegion;
          ctx.strokeStyle = '#06b6d4';
          ctx.lineWidth = Math.max(1.5, 1.5 / zoom);
          ctx.setLineDash([6 / zoom, 4 / zoom]);
          ctx.strokeRect(sr.x - 4, sr.y - 4, sr.width + 8, sr.height + 8);
          ctx.setLineDash([]);
          for (const h of getRectEightHandles(sr)) {
            drawHandle(h.x, h.y, '#06b6d4', '#ffffff');
          }
        }
        for (const h of getBoxResizeHandles(selectedAnnotation)) {
          drawHandle(h.x, h.y);
        }
        // Highlighted draggable tip handle for Loupe pointer!
        if (selectedAnnotation.type === 'loupe' && selectedAnnotation.showPointer) {
          drawHandle(
            selectedAnnotation.pointerX,
            selectedAnnotation.pointerY,
            '#fb7185',
            '#ffffff',
          );
        }
      }
      ctx.restore();
    }

    if (dragState?.kind === 'marquee' && (dragState.rect.width > 1 || dragState.rect.height > 1)) {
      const m = dragState.rect;
      ctx.save();
      ctx.translate(pad, pad);
      ctx.fillStyle = 'rgba(99, 102, 241, 0.16)';
      ctx.fillRect(m.x, m.y, m.width, m.height);
      ctx.strokeStyle = '#818cf8';
      ctx.lineWidth = Math.max(1.25, 1.5 / zoom);
      ctx.strokeRect(m.x, m.y, m.width, m.height);
      ctx.restore();
    }

    const cropOverlay = dragState?.kind === 'crop' ? dragState.rect : pendingCrop;
    if (activeTool === 'crop' && cropOverlay && cropOverlay.width > 2 && cropOverlay.height > 2) {
      ctx.save();
      ctx.translate(pad, pad);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
      ctx.fillRect(0, 0, outputDims.cropRect.width, cropOverlay.y);
      ctx.fillRect(
        0,
        cropOverlay.y + cropOverlay.height,
        outputDims.cropRect.width,
        outputDims.cropRect.height - (cropOverlay.y + cropOverlay.height),
      );
      ctx.fillRect(0, cropOverlay.y, cropOverlay.x, cropOverlay.height);
      ctx.fillRect(
        cropOverlay.x + cropOverlay.width,
        cropOverlay.y,
        outputDims.cropRect.width - (cropOverlay.x + cropOverlay.width),
        cropOverlay.height,
      );
      ctx.strokeStyle = '#818cf8';
      ctx.lineWidth = Math.max(2, 2 / zoom);
      ctx.strokeRect(cropOverlay.x, cropOverlay.y, cropOverlay.width, cropOverlay.height);
      ctx.restore();
    }
  }, [
    sourceImage,
    outputDims,
    crop,
    displayedAnnotations,
    frameStyle,
    evidenceFooter,
    selectedAnnotation,
    selectedIds,
    selectedIdSet,
    activeTool,
    dragState,
    pendingCrop,
    zoom,
  ]);

  const toImagePoint = (e: React.MouseEvent<HTMLCanvasElement>): Point => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / Math.max(1, rect.width);
    const scaleY = canvas.height / Math.max(1, rect.height);
    return {
      x: (e.clientX - rect.left) * scaleX - outputDims.pad,
      y: (e.clientY - rect.top) * scaleY - outputDims.pad,
    };
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (e.button !== 0 || !sourceImage) return;
    const pt = toImagePoint(e);

    if (activeTool === 'crop') {
      const clamped: Point = {
        x: Math.max(0, Math.min(outputDims.cropRect.width, pt.x)),
        y: Math.max(0, Math.min(outputDims.cropRect.height, pt.y)),
      };
      setDragState({
        kind: 'crop',
        start: clamped,
        rect: { x: clamped.x, y: clamped.y, width: 0, height: 0 },
      });
      return;
    }

    if (activeTool === 'select') {
      if (selectedAnnotation) {
        const hitRadius = Math.max(11, 13 / zoom);
        if (selectedAnnotation.type === 'loupe' && selectedAnnotation.showPointer) {
          if (
            Math.hypot(
              pt.x - selectedAnnotation.pointerX,
              pt.y - selectedAnnotation.pointerY,
            ) <= hitRadius
          ) {
            setDragState({
              kind: 'loupe-pointer',
              id: selectedAnnotation.id,
              initial: selectedAnnotation,
            });
            return;
          }
        }
        if (selectedAnnotation.type === 'arrow') {
          if (Math.hypot(pt.x - selectedAnnotation.x1, pt.y - selectedAnnotation.y1) <= hitRadius) {
            setDragState({
              kind: 'arrow-start',
              id: selectedAnnotation.id,
              initial: selectedAnnotation,
            });
            return;
          }
          if (Math.hypot(pt.x - selectedAnnotation.x2, pt.y - selectedAnnotation.y2) <= hitRadius) {
            setDragState({
              kind: 'arrow-end',
              id: selectedAnnotation.id,
              initial: selectedAnnotation,
            });
            return;
          }
        } else {
          // Check outer scopeRegion handles for region-scoped Spotlight first
          if (
            selectedAnnotation.type === 'spotlight' &&
            selectedAnnotation.scope === 'region' &&
            selectedAnnotation.scopeRegion
          ) {
            const outerHandles = getRectEightHandles(selectedAnnotation.scopeRegion);
            const matchedOuter = outerHandles.find(
              (h) => Math.hypot(pt.x - h.x, pt.y - h.y) <= hitRadius,
            );
            if (matchedOuter) {
              setDragState({
                kind: 'spotlight-scope-resize',
                id: selectedAnnotation.id,
                handle: matchedOuter.id,
                start: pt,
                initial: selectedAnnotation,
                initialScope: { ...selectedAnnotation.scopeRegion },
              });
              return;
            }
          }

          const handles = getBoxResizeHandles(selectedAnnotation);
          const matchedHandle = handles.find(
            (h) => Math.hypot(pt.x - h.x, pt.y - h.y) <= hitRadius,
          );
          if (matchedHandle) {
            setDragState({
              kind: 'resize',
              id: selectedAnnotation.id,
              handle: matchedHandle.id,
              start: pt,
              initial: selectedAnnotation,
            });
            return;
          }
        }
      }

      const hit = hitTestAnnotation(annotations, pt, Math.max(10, 10 / zoom));
      const additive = e.shiftKey || e.ctrlKey || e.metaKey;
      if (hit) {
        if (additive) {
          setSelectedIds((prev) =>
            prev.includes(hit.id)
              ? prev.filter((id) => id !== hit.id)
              : [...prev, hit.id],
          );
          return;
        }

        // If user grabs an item that is already part of a multi-selection, drag the whole group
        if (selectedIds.length > 1 && selectedIdSet.has(hit.id)) {
          const initials = new Map<string, Annotation>();
          for (const ann of annotations) {
            if (selectedIdSet.has(ann.id)) initials.set(ann.id, ann);
          }
          setDragState({ kind: 'move-multi', start: pt, initials });
          return;
        }

        setSelectedId(hit.id);
        let moveWholeSpotlight = true;
        if (hit.type === 'spotlight' && hit.scope === 'region') {
          const insideInner =
            pt.x >= hit.x &&
            pt.x <= hit.x + hit.width &&
            pt.y >= hit.y &&
            pt.y <= hit.y + hit.height;
          moveWholeSpotlight = !insideInner;
        }
        setDragState({
          kind: 'move',
          id: hit.id,
          start: pt,
          initial: hit,
          moveWholeSpotlight,
        });
      } else {
        // Windows-style drag marquee selection box on empty canvas
        if (!additive) {
          setSelectedIds([]);
        }
        setDragState({
          kind: 'marquee',
          start: pt,
          rect: { x: pt.x, y: pt.y, width: 0, height: 0 },
          additive,
          initialSelectedIds: additive ? selectedIds : [],
        });
      }
      return;
    }

    // If an element is currently selected with its adjustment frame visible while a drawing tool is active:
    // - Clicking inside its adjustment area / handles adjusts it directly
    // - Clicking outside its adjustment area deselects it and returns to Cursor (V)
    if (selectedAnnotation) {
      const hitRadius = Math.max(11, 13 / zoom);
      if (isPointInsideAdjustmentArea(selectedAnnotation, pt, hitRadius)) {
        if (selectedAnnotation.type === 'loupe' && selectedAnnotation.showPointer) {
          if (
            Math.hypot(
              pt.x - selectedAnnotation.pointerX,
              pt.y - selectedAnnotation.pointerY,
            ) <= hitRadius
          ) {
            setDragState({
              kind: 'loupe-pointer',
              id: selectedAnnotation.id,
              initial: selectedAnnotation,
            });
            return;
          }
        }
        if (selectedAnnotation.type === 'arrow') {
          if (Math.hypot(pt.x - selectedAnnotation.x1, pt.y - selectedAnnotation.y1) <= hitRadius) {
            setDragState({
              kind: 'arrow-start',
              id: selectedAnnotation.id,
              initial: selectedAnnotation,
            });
            return;
          }
          if (Math.hypot(pt.x - selectedAnnotation.x2, pt.y - selectedAnnotation.y2) <= hitRadius) {
            setDragState({
              kind: 'arrow-end',
              id: selectedAnnotation.id,
              initial: selectedAnnotation,
            });
            return;
          }
        } else {
          if (
            selectedAnnotation.type === 'spotlight' &&
            selectedAnnotation.scope === 'region' &&
            selectedAnnotation.scopeRegion
          ) {
            const outerHandles = getRectEightHandles(selectedAnnotation.scopeRegion);
            const matchedOuter = outerHandles.find(
              (h) => Math.hypot(pt.x - h.x, pt.y - h.y) <= hitRadius,
            );
            if (matchedOuter) {
              setDragState({
                kind: 'spotlight-scope-resize',
                id: selectedAnnotation.id,
                handle: matchedOuter.id,
                start: pt,
                initial: selectedAnnotation,
                initialScope: { ...selectedAnnotation.scopeRegion },
              });
              return;
            }
          }
          const handles = getBoxResizeHandles(selectedAnnotation);
          const matchedHandle = handles.find(
            (h) => Math.hypot(pt.x - h.x, pt.y - h.y) <= hitRadius,
          );
          if (matchedHandle) {
            setDragState({
              kind: 'resize',
              id: selectedAnnotation.id,
              handle: matchedHandle.id,
              start: pt,
              initial: selectedAnnotation,
            });
            return;
          }
        }

        let moveWholeSpotlight = true;
        if (selectedAnnotation.type === 'spotlight' && selectedAnnotation.scope === 'region') {
          const insideInner =
            pt.x >= selectedAnnotation.x &&
            pt.x <= selectedAnnotation.x + selectedAnnotation.width &&
            pt.y >= selectedAnnotation.y &&
            pt.y <= selectedAnnotation.y + selectedAnnotation.height;
          moveWholeSpotlight = !insideInner;
        }
        setDragState({
          kind: 'move',
          id: selectedAnnotation.id,
          start: pt,
          initial: selectedAnnotation,
          moveWholeSpotlight,
        });
        return;
      }

      // Clicked outside the selected element's adjustment area:
      // deselect it and allow dragging to create another element;
      // if it turns out to be a click without drag ("clique em falso"),
      // handleMouseUp will switch back to Cursor (V).
      setSelectedId(null);
    }

    if (activeTool === 'stamp') {
      const preset =
        STAMP_PRESETS.find((p) => p.kind === defaults.stampKind) ?? STAMP_PRESETS[0];
      const newStamp: Annotation = {
        id: makeId(),
        type: 'stamp',
        x: pt.x,
        y: pt.y,
        kind: preset.kind,
        label: preset.label,
        scale: defaults.stampScale,
        rotation: defaults.stampRotation,
        style: defaults.stampStyle,
        color: preset.color,
        strokeWidth: 2,
        opacity: 1,
      };
      commitHistory([...annotations, newStamp], crop);
      setSelectedId(newStamp.id);
      return;
    }

    if (activeTool === 'step') {
      const newStep: Annotation = {
        id: makeId(),
        type: 'step',
        x: pt.x,
        y: pt.y,
        number: nextStepNumber(annotations),
        radius: 17,
        color: defaults.color,
        textColor: '#ffffff',
        strokeWidth: defaults.strokeWidth,
        opacity: 1,
      };
      commitHistory([...annotations, newStep], crop);
      setSelectedId(newStep.id);
      return;
    }

    if (activeTool === 'text') {
      const newText: Annotation = {
        id: makeId(),
        type: 'text',
        x: pt.x,
        y: pt.y,
        text: 'Anotação',
        fontSize: defaults.fontSize,
        color: defaults.color,
        backgroundColor: defaults.textBg ? defaults.color : null,
        textColor: defaults.textBg ? '#ffffff' : defaults.color,
        bold: true,
        strokeWidth: defaults.strokeWidth,
        opacity: 1,
      };
      commitHistory([...annotations, newText], crop);
      setSelectedId(newText.id);
      setActiveTool('select');
      return;
    }

    let draft: Annotation;
    const id = makeId();
    switch (activeTool) {
      case 'arrow':
        draft = {
          id,
          type: 'arrow',
          x1: pt.x,
          y1: pt.y,
          x2: pt.x,
          y2: pt.y,
          color: defaults.color,
          strokeWidth: defaults.strokeWidth,
          opacity: 1,
          shadow: defaults.shadow,
        };
        break;
      case 'rectangle':
        draft = {
          id,
          type: 'rectangle',
          x: pt.x,
          y: pt.y,
          width: 0,
          height: 0,
          color: defaults.color,
          strokeWidth: defaults.strokeWidth,
          opacity: 1,
          fillColor: defaults.filled ? defaults.fillColor : null,
          fillBlendMode: defaults.fillBlendMode,
          fillOpacity: defaults.fillOpacity,
          borderRadius: 6,
          shadow: defaults.shadow,
        };
        break;
      case 'ellipse':
        draft = {
          id,
          type: 'ellipse',
          x: pt.x,
          y: pt.y,
          width: 0,
          height: 0,
          color: defaults.color,
          strokeWidth: defaults.strokeWidth,
          opacity: 1,
          fillColor: defaults.filled ? defaults.fillColor : null,
          fillBlendMode: defaults.fillBlendMode,
          fillOpacity: defaults.fillOpacity,
          shadow: defaults.shadow,
        };
        break;
      case 'highlight':
        draft = {
          id,
          type: 'highlight',
          x: pt.x,
          y: pt.y,
          width: 0,
          height: 0,
          color: defaults.highlightColor,
          blendMode: defaults.highlightBlendMode,
          strokeWidth: 0,
          opacity: defaults.highlightOpacity,
        };
        break;
      case 'blur':
        draft = {
          id,
          type: 'blur',
          x: pt.x,
          y: pt.y,
          width: 0,
          height: 0,
          color: defaults.redactColor,
          strokeWidth: 0,
          opacity: 1,
          mode: defaults.blurMode,
          strength: defaults.blurStrength,
          borderRadius: 3,
        };
        break;
      case 'spotlight':
        draft = {
          id,
          type: 'spotlight',
          x: pt.x,
          y: pt.y,
          width: 0,
          height: 0,
          effect: defaults.spotlightEffect,
          scope: defaults.spotlightScope,
          showOuterBorder: defaults.spotlightShowOuterBorder,
          outerBorderColor: defaults.spotlightOuterBorderColor,
          dimOpacity: defaults.spotlightDimOpacity,
          blurStrength: defaults.spotlightBlurStrength,
          borderRadius: 6,
          color: defaults.spotlightBorderColor,
          strokeWidth: defaults.strokeWidth,
          opacity: 1,
        };
        break;
      case 'loupe': {
        const dims = defaultLoupeDimensions(defaults.loupeShape);
        if (defaults.loupeShowPointer) {
          // Click anchors the pointer tip right on the target; place lens neatly offset
          const offsetX = pt.x + dims.width * 0.75 < outputDims.cropRect.width ? 1 : -1;
          const offsetY = pt.y - dims.height * 0.65 > 0 ? -1 : 1;
          const lensCx = pt.x + offsetX * (dims.width * 0.62);
          const lensCy = pt.y + offsetY * (dims.height * 0.58);
          draft = {
            id,
            type: 'loupe',
            x: Math.round(lensCx - dims.width / 2),
            y: Math.round(lensCy - dims.height / 2),
            width: dims.width,
            height: dims.height,
            shape: defaults.loupeShape,
            zoom: defaults.loupeZoom,
            borderRadius: 12,
            color: defaults.color,
            strokeWidth: defaults.strokeWidth,
            opacity: 1,
            shadow: defaults.shadow,
            showPointer: true,
            pointerX: pt.x,
            pointerY: pt.y,
          };
        } else {
          draft = {
            id,
            type: 'loupe',
            x: pt.x,
            y: pt.y,
            width: 0,
            height: 0,
            shape: defaults.loupeShape,
            zoom: defaults.loupeZoom,
            borderRadius: 12,
            color: defaults.color,
            strokeWidth: defaults.strokeWidth,
            opacity: 1,
            shadow: defaults.shadow,
            showPointer: false,
            pointerX: pt.x,
            pointerY: pt.y,
          };
        }
        break;
      }
      case 'freehand':
        draft = {
          id,
          type: 'freehand',
          points: [pt],
          color: defaults.color,
          strokeWidth: defaults.strokeWidth,
          opacity: 1,
        };
        break;
    }

    setDragState({ kind: 'create', start: pt, draft });
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!dragState) return;
    const pt = toImagePoint(e);

    if (dragState.kind === 'crop') {
      const cx = Math.max(0, Math.min(outputDims.cropRect.width, pt.x));
      const cy = Math.max(0, Math.min(outputDims.cropRect.height, pt.y));
      setDragState({
        ...dragState,
        rect: normalizeRect(dragState.start.x, dragState.start.y, cx, cy),
      });
      return;
    }

    if (dragState.kind === 'loupe-pointer') {
      setAnnotations((prev) =>
        prev.map((a) =>
          a.id === dragState.id && a.type === 'loupe'
            ? { ...a, pointerX: pt.x, pointerY: pt.y }
            : a,
        ),
      );
      return;
    }

    if (dragState.kind === 'spotlight-scope-resize') {
      const dx = pt.x - dragState.start.x;
      const dy = pt.y - dragState.start.y;
      const nextScope = computeResizedBox(
        dragState.initialScope,
        dragState.handle,
        dx,
        dy,
        null,
      );
      setAnnotations((prev) =>
        prev.map((a) =>
          a.id === dragState.id && a.type === 'spotlight'
            ? { ...a, scopeRegion: nextScope }
            : a,
        ),
      );
      return;
    }

    if (dragState.kind === 'marquee') {
      const nextRect = normalizeRect(dragState.start.x, dragState.start.y, pt.x, pt.y);
      setDragState({ ...dragState, rect: nextRect });
      if (nextRect.width >= 3 || nextRect.height >= 3) {
        const matched = annotations
          .filter((ann) => annotationIntersectsRect(ann, nextRect))
          .map((ann) => ann.id);
        if (dragState.additive) {
          setSelectedIds(Array.from(new Set([...dragState.initialSelectedIds, ...matched])));
        } else {
          setSelectedIds(matched);
        }
      }
      return;
    }

    if (dragState.kind === 'move-multi') {
      const dx = pt.x - dragState.start.x;
      const dy = pt.y - dragState.start.y;
      setAnnotations((prev) =>
        prev.map((a) => {
          const orig = dragState.initials.get(a.id);
          return orig ? translateAnnotation(orig, dx, dy) : a;
        }),
      );
      return;
    }

    if (dragState.kind === 'move') {
      const dx = pt.x - dragState.start.x;
      const dy = pt.y - dragState.start.y;
      const init = dragState.initial;
      // For a callout loupe with pointer, dragging the lens repositions it around the fixed target
      // For a region-scoped spotlight, dragging inside the inner window moves only the inner window
      // (hold Shift in either case to move both together)
      const moved =
        init.type === 'loupe' && init.showPointer && !e.shiftKey
          ? { ...init, x: init.x + dx, y: init.y + dy }
          : init.type === 'spotlight' &&
              init.scope === 'region' &&
              !dragState.moveWholeSpotlight &&
              !e.shiftKey
            ? { ...init, x: init.x + dx, y: init.y + dy }
            : translateAnnotation(init, dx, dy);
      setAnnotations((prev) => prev.map((a) => (a.id === dragState.id ? moved : a)));
      return;
    }

    if (dragState.kind === 'arrow-start') {
      setAnnotations((prev) =>
        prev.map((a) =>
          a.id === dragState.id && a.type === 'arrow' ? { ...a, x1: pt.x, y1: pt.y } : a,
        ),
      );
      return;
    }

    if (dragState.kind === 'arrow-end') {
      setAnnotations((prev) =>
        prev.map((a) =>
          a.id === dragState.id && a.type === 'arrow' ? { ...a, x2: pt.x, y2: pt.y } : a,
        ),
      );
      return;
    }

    if (dragState.kind === 'resize') {
      const init = dragState.initial;
      if (
        init.type === 'rectangle' ||
        init.type === 'ellipse' ||
        init.type === 'highlight' ||
        init.type === 'blur' ||
        init.type === 'spotlight' ||
        init.type === 'loupe'
      ) {
        const dx = pt.x - dragState.start.x;
        const dy = pt.y - dragState.start.y;
        const lockedAspect =
          init.type === 'loupe'
            ? init.shape === 'circle' || init.shape === 'square'
              ? 1
              : init.shape === 'rectangle'
                ? LOUPE_RECTANGLE_ASPECT
                : null
            : null;
        const nextBox = computeResizedBox(
          { x: init.x, y: init.y, width: init.width, height: init.height },
          dragState.handle,
          dx,
          dy,
          lockedAspect,
          init.type === 'loupe' ? 16 : 6,
        );
        setAnnotations((prev) =>
          prev.map((a) => (a.id === dragState.id ? { ...a, ...nextBox } : a)),
        );
      }
      return;
    }

    if (dragState.kind === 'create') {
      const { start, draft } = dragState;
      let nextDraft: Annotation = draft;
      if (draft.type === 'arrow') {
        nextDraft = { ...draft, x2: pt.x, y2: pt.y };
      } else if (draft.type === 'loupe') {
        if (draft.showPointer) {
          // Pull the lens outward from the pinned target (start.x, start.y)
          const dist = Math.hypot(pt.x - start.x, pt.y - start.y);
          if (dist >= 16) {
            nextDraft = {
              ...draft,
              x: Math.round(pt.x - draft.width / 2),
              y: Math.round(pt.y - draft.height / 2),
              pointerX: start.x,
              pointerY: start.y,
            };
          }
        } else if (draft.shape === 'circle' || draft.shape === 'square') {
          const dx = pt.x - start.x;
          const dy = pt.y - start.y;
          const side = Math.max(Math.abs(dx), Math.abs(dy));
          const x = dx >= 0 ? start.x : start.x - side;
          const y = dy >= 0 ? start.y : start.y - side;
          nextDraft = {
            ...draft,
            x,
            y,
            width: side,
            height: side,
            pointerX: x + side / 2,
            pointerY: y + side / 2,
          };
        } else if (draft.shape === 'rectangle') {
          const dx = pt.x - start.x;
          const dy = pt.y - start.y;
          const width = Math.max(Math.abs(dx), Math.abs(dy) * LOUPE_RECTANGLE_ASPECT);
          const height = width / LOUPE_RECTANGLE_ASPECT;
          const x = dx >= 0 ? start.x : start.x - width;
          const y = dy >= 0 ? start.y : start.y - height;
          nextDraft = {
            ...draft,
            x: Math.round(x),
            y: Math.round(y),
            width: Math.round(width),
            height: Math.round(height),
            pointerX: x + width / 2,
            pointerY: y + height / 2,
          };
        } else {
          const r = normalizeRect(start.x, start.y, pt.x, pt.y);
          nextDraft = {
            ...draft,
            x: r.x,
            y: r.y,
            width: r.width,
            height: r.height,
            pointerX: r.x + r.width / 2,
            pointerY: r.y + r.height / 2,
          };
        }
      } else if (draft.type === 'spotlight') {
        const r = normalizeRect(start.x, start.y, pt.x, pt.y);
        nextDraft = {
          ...draft,
          x: r.x,
          y: r.y,
          width: r.width,
          height: r.height,
          scopeRegion:
            draft.scope === 'region' && r.width >= 6 && r.height >= 6
              ? createDefaultScopeRegion(r, outputDims.cropRect.width, outputDims.cropRect.height)
              : undefined,
        };
      } else if (
        draft.type === 'rectangle' ||
        draft.type === 'ellipse' ||
        draft.type === 'highlight' ||
        draft.type === 'blur'
      ) {
        const r = normalizeRect(start.x, start.y, pt.x, pt.y);
        nextDraft = { ...draft, x: r.x, y: r.y, width: r.width, height: r.height };
      } else if (draft.type === 'freehand') {
        const last = draft.points[draft.points.length - 1];
        if (!last || Math.hypot(pt.x - last.x, pt.y - last.y) >= 2.5) {
          nextDraft = { ...draft, points: [...draft.points, pt] };
        }
      }
      setDragState({ ...dragState, draft: nextDraft });
    }
  };

  const handleMouseUp = () => {
    if (!dragState) return;

    if (dragState.kind === 'crop') {
      if (dragState.rect.width >= 16 && dragState.rect.height >= 16) {
        setPendingCrop(dragState.rect);
      } else {
        setPendingCrop(null);
        setActiveTool('select');
      }
      setDragState(null);
      return;
    }

    if (dragState.kind === 'marquee') {
      if (dragState.rect.width < 3 && dragState.rect.height < 3 && !dragState.additive) {
        setSelectedIds([]);
      }
      setDragState(null);
      return;
    }

    if (dragState.kind === 'move-multi') {
      setPast((prev) => [
        ...prev.slice(-49),
        {
          annotations: annotations.map((a) => dragState.initials.get(a.id) ?? a),
          crop,
        },
      ]);
      setFuture([]);
      setDirty(true);
      setDragState(null);
      return;
    }

    if (dragState.kind === 'create') {
      const d = dragState.draft;
      const valid =
        (d.type === 'arrow' && Math.hypot(d.x2 - d.x1, d.y2 - d.y1) >= 8) ||
        (d.type === 'freehand' && d.points.length >= 2) ||
        (d.type === 'loupe' && (d.showPointer || (d.width >= 12 && d.height >= 12))) ||
        ((d.type === 'rectangle' ||
          d.type === 'ellipse' ||
          d.type === 'highlight' ||
          d.type === 'blur' ||
          d.type === 'spotlight') &&
          d.width >= 4 &&
          d.height >= 4);
      if (valid) {
        commitHistory([...annotations, d], crop);
        setSelectedId(d.id);
        // After placing a callout loupe or region-scoped spotlight, switch to Select so handles are immediately draggable
        if (d.type === 'loupe' || (d.type === 'spotlight' && d.scope === 'region')) {
          setActiveTool('select');
        }
      } else {
        // "Clique em falso" (click without dragging): deactivate tool and return to Cursor (V)
        const hit = hitTestAnnotation(annotations, dragState.start, Math.max(10, 10 / zoom));
        setSelectedId(hit?.id ?? null);
        setActiveTool('select');
      }
      setDragState(null);
      return;
    }

    setPast((prev) => [
      ...prev.slice(-49),
      {
        annotations: annotations.map((a) =>
          a.id === dragState.id ? dragState.initial : a,
        ),
        crop,
      },
    ]);
    setFuture([]);
    setDirty(true);
    setDragState(null);
  };

  const applyPendingCrop = () => {
    if (!pendingCrop || !sourceImage) return;
    const baseCrop = outputDims.cropRect;
    const nextCrop: Rect = {
      x: Math.round(baseCrop.x + pendingCrop.x),
      y: Math.round(baseCrop.y + pendingCrop.y),
      width: Math.round(pendingCrop.width),
      height: Math.round(pendingCrop.height),
    };
    const shifted = annotations.map((a) =>
      translateAnnotation(a, -pendingCrop.x, -pendingCrop.y),
    );
    commitHistory(shifted, nextCrop);
    setPendingCrop(null);
    setActiveTool('select');
    onToast('Recorte aplicado');
  };

  const resetCrop = () => {
    if (!crop) return;
    const shifted = annotations.map((a) => translateAnnotation(a, crop.x, crop.y));
    commitHistory(shifted, null);
    setPendingCrop(null);
    onToast('Recorte restaurado para imagem original');
  };

  const saveToWorkspace = useCallback(
    async (options?: { copyToClipboard?: boolean; closeAfterSave?: boolean }) => {
      if (!sourceImage) return;
      const renderedDataUrl = renderToDataUrl(
        sourceImage,
        crop,
        annotations,
        frameStyle,
        'png',
        1,
        evidenceFooter,
      );
      const updated = await window.bugshot.saveCaptureEdits({
        id: capture.id,
        title,
        tags: capture.tags,
        crop,
        annotations,
        frameStyle,
        evidenceFooter,
        renderedDataUrl,
      });
      if (options?.copyToClipboard) {
        await window.bugshot.copyImageDataUrl(renderedDataUrl);
      }
      if (updated) {
        setDirty(false);
        if (options?.closeAfterSave) {
          onSavedAndClose(updated);
        } else {
          onSaved(updated);
        }
      }
    },
    [
      sourceImage,
      crop,
      annotations,
      frameStyle,
      evidenceFooter,
      capture.id,
      capture.tags,
      title,
      onSaved,
      onSavedAndClose,
    ],
  );

  const handleCopy = useCallback(async () => {
    if (!sourceImage) return;
    const dataUrl = renderToDataUrl(
      sourceImage,
      crop,
      annotations,
      frameStyle,
      'png',
      1,
      evidenceFooter,
    );
    const ok = await window.bugshot.copyImageDataUrl(dataUrl);
    if (ok) onToast('Imagem copiada para a área de transferência');
    void saveToWorkspace();
  }, [sourceImage, crop, annotations, frameStyle, evidenceFooter, onToast, saveToWorkspace]);

  const handleExport = useCallback(async () => {
    if (!sourceImage) return;
    const dataUrl = renderToDataUrl(
      sourceImage,
      crop,
      annotations,
      frameStyle,
      exportFormat,
      exportQuality,
      evidenceFooter,
    );
    const res = await window.bugshot.exportImage({
      format: exportFormat,
      quality: exportQuality,
      dataUrl,
      suggestedName: title || 'bugshot',
    });
    if (res.saved) {
      onToast(`Exportado com sucesso (${exportFormat.toUpperCase()})`);
      void saveToWorkspace();
    }
  }, [
    sourceImage,
    crop,
    annotations,
    frameStyle,
    evidenceFooter,
    exportFormat,
    exportQuality,
    title,
    onToast,
    saveToWorkspace,
  ]);

  const deleteAnnotation = useCallback(
    (id: string) => {
      commitHistory(
        annotations.filter((a) => a.id !== id),
        crop,
      );
      setSelectedIds((prev) => prev.filter((itemId) => itemId !== id));
    },
    [annotations, crop, commitHistory],
  );

  const deleteSelectedAnnotations = useCallback(() => {
    if (selectedIds.length === 0) return;
    const toRemove = new Set(selectedIds);
    commitHistory(
      annotations.filter((a) => !toRemove.has(a.id)),
      crop,
    );
    setSelectedIds([]);
  }, [annotations, crop, selectedIds, commitHistory]);

  const duplicateAnnotation = useCallback(
    (id: string) => {
      const target = annotations.find((a) => a.id === id);
      if (!target) return;
      const copy = translateAnnotation({ ...target, id: makeId() }, 18, 18);
      if (copy.type === 'step') {
        copy.number = nextStepNumber(annotations);
      }
      commitHistory([...annotations, copy], crop);
      setSelectedId(copy.id);
    },
    [annotations, crop, commitHistory, setSelectedId],
  );

  const duplicateSelectedAnnotations = useCallback(() => {
    if (selectedIds.length === 0) return;
    const targets = annotations.filter((a) => selectedIdSet.has(a.id));
    if (targets.length === 0) return;
    let stepNum = nextStepNumber(annotations);
    const copies = targets.map((t) => {
      const copy = translateAnnotation({ ...t, id: makeId() }, 18, 18);
      if (copy.type === 'step') {
        copy.number = stepNum++;
      }
      return copy;
    });
    commitHistory([...annotations, ...copies], crop);
    setSelectedIds(copies.map((c) => c.id));
  }, [annotations, crop, selectedIds.length, selectedIdSet, commitHistory]);

  // Handle TitleBar X / close requests: confirm before discarding unsaved edits
  useEffect(() => {
    if (closeRequestTick === lastCloseTickRef.current) return;
    lastCloseTickRef.current = closeRequestTick;
    if (dirty) {
      setShowCloseConfirm(true);
    } else {
      onBack();
    }
  }, [closeRequestTick, dirty, onBack]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (showCloseConfirm) {
        if (e.key === 'Escape') {
          e.preventDefault();
          setShowCloseConfirm(false);
        }
        return;
      }

      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      const ctrl = e.ctrlKey || e.metaKey;
      if (ctrl && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
        return;
      }
      if (ctrl && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        redo();
        return;
      }
      if (ctrl && e.key.toLowerCase() === 'c') {
        e.preventDefault();
        void handleCopy();
        return;
      }
      if (ctrl && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void saveToWorkspace({
          copyToClipboard: settings.autoCopyOnSave,
          closeAfterSave: true,
        });
        return;
      }
      if (ctrl && e.key.toLowerCase() === 'a' && annotations.length > 0) {
        e.preventDefault();
        setActiveTool('select');
        setSelectedIds(annotations.map((a) => a.id));
        return;
      }
      if (ctrl && e.key.toLowerCase() === 'd' && selectedIds.length > 0) {
        e.preventDefault();
        duplicateSelectedAnnotations();
        return;
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedIds.length > 0) {
        e.preventDefault();
        deleteSelectedAnnotations();
        return;
      }
      if (e.key === 'Escape') {
        setSelectedIds([]);
        setPendingCrop(null);
        setActiveTool('select');
        return;
      }

      if (!ctrl && !e.altKey) {
        const match = TOOLS.find((t) => t.key.toLowerCase() === e.key.toLowerCase());
        if (match) {
          setActiveTool((current) => {
            if (match.id !== 'select' && current === match.id) {
              return 'select';
            }
            return match.id;
          });
          if (match.id !== 'select') {
            setSelectedId(null);
          }
          if (match.id !== 'crop') {
            setPendingCrop(null);
          }
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    showCloseConfirm,
    annotations,
    undo,
    redo,
    handleCopy,
    saveToWorkspace,
    onToast,
    selectedIds,
    deleteSelectedAnnotations,
    duplicateSelectedAnnotations,
    setSelectedId,
  ]);

  const handleBack = async () => {
    if (dirty) {
      await saveToWorkspace({ copyToClipboard: settings.autoCopyOnSave });
      onToast(
        settings.autoCopyOnSave
          ? 'Salvo no Workspace e copiado para a área de transferência'
          : 'Salvo no Workspace',
      );
    }
    onBack();
  };

  const fitZoom = () => {
    const wrap = stageWrapRef.current;
    if (!wrap) return;
    const fitW = (wrap.clientWidth - 64) / Math.max(1, outputDims.width);
    const fitH = (wrap.clientHeight - 64) / Math.max(1, outputDims.height);
    setZoom(Math.min(1, Math.max(0.2, Math.min(fitW, fitH))));
  };

  return (
    <div className="editor-layout">
      <div className="editor-topbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button type="button" className="btn btn-secondary" onClick={() => void handleBack()}>
            <IconBack />
            <span>Workspace</span>
          </button>
          <input
            type="text"
            className="editor-title-input"
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              setDirty(true);
            }}
            onBlur={() => void saveToWorkspace()}
            placeholder="Título da captura"
          />
        </div>

        <div className="tool-dock">
          {TOOLS.map((tool) => (
            <button
              key={tool.id}
              type="button"
              className={`btn-icon ${activeTool === tool.id ? 'active' : ''}`}
              onClick={() => {
                setActiveTool((current) =>
                  tool.id !== 'select' && current === tool.id ? 'select' : tool.id,
                );
                if (tool.id !== 'select') setSelectedId(null);
                if (tool.id !== 'crop') setPendingCrop(null);
              }}
              title={`${tool.label} (${tool.key})`}
            >
              {tool.icon}
            </button>
          ))}
          <span className="tool-sep" />
          <button
            type="button"
            className="btn-icon"
            disabled={past.length === 0}
            onClick={undo}
            title="Desfazer (Ctrl+Z)"
          >
            <IconUndo />
          </button>
          <button
            type="button"
            className="btn-icon"
            disabled={future.length === 0}
            onClick={redo}
            title="Refazer (Ctrl+Y)"
          >
            <IconRedo />
          </button>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() =>
              void saveToWorkspace({
                copyToClipboard: settings.autoCopyOnSave,
                closeAfterSave: true,
              })
            }
            title={
              settings.autoCopyOnSave
                ? 'Salvar, copiar para a área de transferência e voltar para a aba de prints (Ctrl+S)'
                : 'Salvar no Workspace e voltar para a aba de prints (Ctrl+S)'
            }
          >
            <span>{dirty ? 'Salvar*' : 'Salvar'}</span>
          </button>
          <button type="button" className="btn btn-secondary" onClick={() => void handleCopy()}>
            <IconCopy />
            <span>Copiar</span>
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => void handleExport()}
            title="Exportar arquivo"
          >
            <IconDownload />
          </button>
        </div>
      </div>

      <div className="editor-body">
        <div className="editor-stage-shell">
          {activeTool === 'crop' && (
            <div className="crop-action-bar">
              <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                Arraste sobre a imagem para definir o recorte
              </span>
              {pendingCrop && (
                <button
                  type="button"
                  className="btn btn-primary"
                  style={{ height: 28 }}
                  onClick={applyPendingCrop}
                >
                  Aplicar Recorte
                </button>
              )}
              {crop && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ height: 28 }}
                  onClick={resetCrop}
                >
                  Restaurar Original
                </button>
              )}
              <button
                type="button"
                className="btn btn-ghost"
                style={{ height: 28 }}
                onClick={() => {
                  setPendingCrop(null);
                  setActiveTool('select');
                }}
              >
                Cancelar
              </button>
            </div>
          )}

          <div
            ref={stageWrapRef}
            className="editor-stage-wrap"
            onMouseDown={(e) => {
              if (e.target === stageWrapRef.current && activeTool !== 'crop') {
                setSelectedId(null);
                setActiveTool('select');
              }
            }}
            onWheel={(e) => {
              if (e.ctrlKey) {
                e.preventDefault();
                setZoom((z) => Math.max(0.2, Math.min(3, z + (e.deltaY < 0 ? 0.1 : -0.1))));
              }
            }}
          >
            <div className="editor-canvas-frame">
              <canvas
                ref={canvasRef}
                className="editor-canvas"
                style={{
                  width: Math.round(outputDims.width * zoom),
                  height: Math.round(outputDims.height * zoom),
                  cursor:
                    activeTool === 'select'
                      ? 'default'
                      : activeTool === 'text'
                        ? 'text'
                        : 'crosshair',
                }}
                onMouseDown={handleMouseDown}
                onMouseMove={handleMouseMove}
                onMouseUp={handleMouseUp}
                onMouseLeave={handleMouseUp}
              />
            </div>
          </div>

          <div className="editor-floating-zoom">
            <button
              type="button"
              className="btn-icon"
              style={{ width: 24, height: 24 }}
              onClick={() => setZoom((z) => Math.max(0.2, +(z - 0.15).toFixed(2)))}
            >
              −
            </button>
            <span style={{ minWidth: 42, textAlign: 'center', fontWeight: 600 }}>
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              className="btn-icon"
              style={{ width: 24, height: 24 }}
              onClick={() => setZoom((z) => Math.min(3, +(z + 0.15).toFixed(2)))}
            >
              +
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              style={{ height: 24, padding: '0 8px', fontSize: 11 }}
              onClick={fitZoom}
            >
              Ajustar
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              style={{ height: 24, padding: '0 8px', fontSize: 11 }}
              onClick={() => setZoom(1)}
            >
              1:1
            </button>
            <span style={{ padding: '0 6px', color: 'var(--text-muted)', fontSize: 11 }}>
              {outputDims.width} × {outputDims.height}
            </span>
          </div>
        </div>

        <InspectorPanel
          activeTool={activeTool}
          defaults={defaults}
          onChangeDefaults={(patch) => setDefaults((d) => ({ ...d, ...patch }))}
          selectedAnnotation={selectedAnnotation}
          selectedCount={selectedIds.length}
          onUpdateAnnotation={(id, updater) => {
            commitHistory(
              annotations.map((a) => (a.id === id ? updater(a) : a)),
              crop,
            );
          }}
          onDeleteAnnotation={deleteAnnotation}
          onDuplicateAnnotation={duplicateAnnotation}
          onDeleteSelected={deleteSelectedAnnotations}
          onDuplicateSelected={duplicateSelectedAnnotations}
          evidenceFooter={evidenceFooter}
          onChangeEvidenceFooter={(patch) => {
            setEvidenceFooter((prev) => ({ ...prev, ...patch }));
            setDirty(true);
          }}
          imageWidth={outputDims.cropRect.width}
          imageHeight={outputDims.cropRect.height}
          frameStyle={frameStyle}
          onChangeFrameStyle={(patch) => {
            setFrameStyle((prev) => ({ ...prev, ...patch }));
            setDirty(true);
          }}
          exportFormat={exportFormat}
          exportQuality={exportQuality}
          onChangeExportFormat={setExportFormat}
          onChangeExportQuality={setExportQuality}
          onCopyImage={() => void handleCopy()}
          onExportImage={() => void handleExport()}
        />
      </div>

      {showCloseConfirm && (
        <div
          className="modal-backdrop"
          onClick={() => setShowCloseConfirm(false)}
        >
          <div
            className="modal-panel"
            style={{ width: 420, maxWidth: '92vw' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <div>
                <h2 style={{ fontSize: 15, fontWeight: 700 }}>Sair sem salvar?</h2>
                <p style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>
                  Você fez alterações nesta imagem que ainda não foram salvas.
                </p>
              </div>
            </div>
            <div style={{ padding: '14px 18px', fontSize: 12.5, color: 'var(--text-secondary)' }}>
              Tem certeza que deseja fechar e descartar as edições, ou prefere continuar editando?
            </div>
            <div
              style={{
                display: 'flex',
                justifyContent: 'flex-end',
                gap: 8,
                padding: '12px 18px 16px',
                borderTop: '1px solid var(--border-subtle)',
              }}
            >
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setShowCloseConfirm(false)}
              >
                Continuar editando
              </button>
              <button
                type="button"
                className="btn btn-danger"
                onClick={() => {
                  setShowCloseConfirm(false);
                  onBack();
                }}
              >
                Fechar sem salvar
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  setShowCloseConfirm(false);
                  void saveToWorkspace({
                    copyToClipboard: settings.autoCopyOnSave,
                    closeAfterSave: true,
                  });
                }}
              >
                Salvar e fechar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
