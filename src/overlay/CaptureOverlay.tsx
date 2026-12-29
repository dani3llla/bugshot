import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import bugshotLogo from '../assets/bugshot-logo.jpg';
import { normalizeRect } from '../shared/renderer2d';
import type {
  OverlayDisplaySnapshot,
  OverlaySessionData,
  Point,
  Rect,
} from '../shared/types';

function rgbToHex(r: number, g: number, b: number): string {
  return (
    '#' +
    [r, g, b]
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

interface ViewportPlacement {
  x: number;
  y: number;
  width: number;
  height: number;
}

function computePlacement(
  vw: number,
  vh: number,
  imgW: number,
  imgH: number,
  isOwnDisplay: boolean,
): ViewportPlacement {
  if (isOwnDisplay) {
    return { x: 0, y: 0, width: vw, height: vh };
  }
  const scale = Math.min(vw / Math.max(1, imgW), vh / Math.max(1, imgH));
  const width = Math.round(imgW * scale);
  const height = Math.round(imgH * scale);
  return {
    x: Math.round((vw - width) / 2),
    y: Math.round((vh - height) / 2),
    width,
    height,
  };
}

async function decodeJpegBytes(bytes: Uint8Array): Promise<ImageBitmap> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy], { type: 'image/jpeg' });
  return await createImageBitmap(blob);
}

interface SuggestedCandidate {
  rect: Rect;
  label: string;
}

function pointInRect(x: number, y: number, r: Rect): boolean {
  return x >= r.x && x <= r.x + r.width && y >= r.y && y <= r.y + r.height;
}

function rectsSimilar(a: Rect, b: Rect, tol = 14): boolean {
  return (
    Math.abs(a.x - b.x) <= tol &&
    Math.abs(a.y - b.y) <= tol &&
    Math.abs(a.width - b.width) <= tol &&
    Math.abs(a.height - b.height) <= tol
  );
}

function resolveSuggestedCandidates(
  display: OverlayDisplaySnapshot,
  imgX: number,
  imgY: number,
): { candidates: SuggestedCandidate[]; windowKey: string } {
  const candidates: SuggestedCandidate[] = [];
  const pushUnique = (rect: Rect | undefined, label: string) => {
    if (!rect || rect.width < 12 || rect.height < 12) return;
    if (candidates.some((c) => rectsSimilar(c.rect, rect, 14))) return;
    candidates.push({ rect, label });
  };

  let windowKey = 'desktop';
  const windows = display.suggestedWindows ?? [];
  for (let i = 0; i < windows.length; i++) {
    const win = windows[i];
    if (!pointInRect(imgX, imgY, win.bounds)) continue;
    windowKey = `win_${i}`;

    // Frontmost window under cursor: prefer large content pane (already filtered >= 220x140), then full window
    const matchingPanes = (win.panes ?? []).filter((p) => pointInRect(imgX, imgY, p));
    for (const pane of matchingPanes) {
      pushUnique(pane, 'Área');
    }
    pushUnique(win.bounds, 'Janela');
    break;
  }

  if (display.workArea && pointInRect(imgX, imgY, display.workArea)) {
    pushUnique(display.workArea, 'Área de trabalho');
  }
  pushUnique(
    { x: 0, y: 0, width: display.imageWidth, height: display.imageHeight },
    'Tela inteira',
  );

  return { candidates, windowKey };
}

export const CaptureOverlay: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const bitmapsRef = useRef<Map<number, ImageBitmap>>(new Map());
  const pixelProbeCtxRef = useRef<CanvasRenderingContext2D | null>(null);
  const activeSessionIdRef = useRef<number>(0);
  const paintedSessionIdRef = useRef<number>(0);
  const clickedSuggestedRef = useRef<Rect | null>(null);
  const lastWindowKeyRef = useRef<string>('');

  const [session, setSession] = useState<OverlaySessionData | null>(null);
  const [viewedDisplayId, setViewedDisplayId] = useState<number | null>(null);
  const [imageReadyTick, setImageReadyTick] = useState(0);
  const [viewportTick, setViewportTick] = useState(0);
  const [pointerInside, setPointerInside] = useState(false);
  const [cursor, setCursor] = useState<Point>({ x: -100, y: -100 });
  const [dragStart, setDragStart] = useState<Point | null>(null);
  const [selection, setSelection] = useState<Rect | null>(null);
  const [autoSuggestEnabled, setAutoSuggestEnabled] = useState(true);
  const [suggestDepth, setSuggestDepth] = useState(0);

  const activeDisplay: OverlayDisplaySnapshot | null = useMemo(() => {
    if (!session || session.displays.length === 0) return null;
    const id = viewedDisplayId ?? session.ownDisplayId;
    return session.displays.find((d) => d.displayId === id) ?? session.displays[0];
  }, [session, viewedDisplayId]);

  const isOwnDisplay = Boolean(
    session && activeDisplay && activeDisplay.displayId === session.ownDisplayId,
  );

  const clearAllBitmaps = useCallback(() => {
    for (const bmp of bitmapsRef.current.values()) {
      bmp.close();
    }
    bitmapsRef.current.clear();
  }, []);

  // Receive multi-monitor session data and handle pooled window reset
  useEffect(() => {
    let mounted = true;

    const resetOverlay = () => {
      if (!mounted) return;
      activeSessionIdRef.current = 0;
      paintedSessionIdRef.current = 0;
      clearAllBitmaps();
      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        ctx?.clearRect(0, 0, canvas.width, canvas.height);
      }
      setSession(null);
      setViewedDisplayId(null);
      setDragStart(null);
      setSelection(null);
      setPointerInside(false);
      setCursor({ x: -100, y: -100 });
      setSuggestDepth(0);
      clickedSuggestedRef.current = null;
      lastWindowKeyRef.current = '';
    };

    const applySession = async (data: OverlaySessionData | null) => {
      if (!mounted || !data || data.displays.length === 0) return;
      if (data.sessionId === activeSessionIdRef.current) return;

      activeSessionIdRef.current = data.sessionId;
      paintedSessionIdRef.current = 0;
      clearAllBitmaps();
      setDragStart(null);
      setSelection(null);
      setPointerInside(false);
      setCursor({ x: -100, y: -100 });
      setSuggestDepth(0);
      clickedSuggestedRef.current = null;
      lastWindowKeyRef.current = '';
      setViewedDisplayId(data.ownDisplayId);

      try {
        const bitmap = await decodeJpegBytes(data.ownImageBytes);
        if (!mounted || activeSessionIdRef.current !== data.sessionId) {
          bitmap.close();
          return;
        }
        bitmapsRef.current.set(data.ownDisplayId, bitmap);
        setSession(data);
        setImageReadyTick((n) => n + 1);
      } catch (err) {
        console.error('Failed to decode overlay preview:', err);
      }
    };

    const unsubscribeSession = window.bugshot.onOverlaySessionReady((data) => {
      void applySession(data);
    });
    const unsubscribeReset = window.bugshot.onOverlayReset(resetOverlay);

    // Notify main process that this pooled overlay window is warm and listening
    window.bugshot.notifyOverlayRendererReady();

    // Pull active session in case one started while mounting
    void window.bugshot.getOverlaySession().then((data) => {
      if (data) void applySession(data);
    });

    const onResize = () => setViewportTick((n) => n + 1);
    window.addEventListener('resize', onResize);

    return () => {
      mounted = false;
      unsubscribeSession();
      unsubscribeReset();
      window.removeEventListener('resize', onResize);
      clearAllBitmaps();
    };
  }, [clearAllBitmaps]);

  // Lazy-load another monitor's preview only when switched via HUD (Tela 1 / Tela 2 / Tab)
  useEffect(() => {
    if (!session || !activeDisplay) return;
    if (bitmapsRef.current.has(activeDisplay.displayId)) return;

    let cancelled = false;
    const targetSessionId = session.sessionId;
    const targetDisplayId = activeDisplay.displayId;

    void window.bugshot.getOverlayDisplayImage(targetDisplayId).then(async (bytes) => {
      if (cancelled || !bytes || activeSessionIdRef.current !== targetSessionId) return;
      try {
        const bitmap = await decodeJpegBytes(bytes);
        if (cancelled || activeSessionIdRef.current !== targetSessionId) {
          bitmap.close();
          return;
        }
        bitmapsRef.current.set(targetDisplayId, bitmap);
        setImageReadyTick((n) => n + 1);
      } catch (err) {
        console.error('Failed to decode switched display preview:', err);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [session, activeDisplay]);

  const switchDisplay = useCallback((displayId: number) => {
    setViewedDisplayId(displayId);
    setDragStart(null);
    setSelection(null);
    setSuggestDepth(0);
    clickedSuggestedRef.current = null;
  }, []);

  // Compute current hovered suggested area (in image coords & viewport coords)
  const hoveredSuggestion = useMemo(() => {
    if (!autoSuggestEnabled || !pointerInside || !activeDisplay || selection || dragStart) {
      return null;
    }
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const p = computePlacement(
      vw,
      vh,
      activeDisplay.imageWidth,
      activeDisplay.imageHeight,
      isOwnDisplay,
    );
    if (
      cursor.x < p.x ||
      cursor.y < p.y ||
      cursor.x > p.x + p.width ||
      cursor.y > p.y + p.height
    ) {
      return null;
    }
    const scaleX = activeDisplay.imageWidth / Math.max(1, p.width);
    const scaleY = activeDisplay.imageHeight / Math.max(1, p.height);
    const imgX = (cursor.x - p.x) * scaleX;
    const imgY = (cursor.y - p.y) * scaleY;

    const { candidates, windowKey } = resolveSuggestedCandidates(activeDisplay, imgX, imgY);
    if (candidates.length === 0) return null;

    const effectiveDepth =
      windowKey === lastWindowKeyRef.current ? suggestDepth % candidates.length : 0;
    const chosen = candidates[effectiveDepth];
    const vpRect: Rect = {
      x: p.x + chosen.rect.x / scaleX,
      y: p.y + chosen.rect.y / scaleY,
      width: chosen.rect.width / scaleX,
      height: chosen.rect.height / scaleY,
    };

    return {
      imgRect: chosen.rect,
      vpRect,
      label: chosen.label,
      candidateCount: candidates.length,
      windowKey,
    };
  }, [
    autoSuggestEnabled,
    pointerInside,
    activeDisplay,
    isOwnDisplay,
    selection,
    dragStart,
    cursor,
    suggestDepth,
    viewportTick,
  ]);

  useEffect(() => {
    if (hoveredSuggestion && hoveredSuggestion.windowKey !== lastWindowKeyRef.current) {
      lastWindowKeyRef.current = hoveredSuggestion.windowKey;
      setSuggestDepth(0);
    }
  }, [hoveredSuggestion]);

  const viewportToImageRect = useCallback(
    (vpRect: Rect): Rect | null => {
      if (!activeDisplay) return null;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const p = computePlacement(
        vw,
        vh,
        activeDisplay.imageWidth,
        activeDisplay.imageHeight,
        isOwnDisplay,
      );
      const x1 = Math.max(p.x, Math.min(p.x + p.width, vpRect.x));
      const y1 = Math.max(p.y, Math.min(p.y + p.height, vpRect.y));
      const x2 = Math.max(p.x, Math.min(p.x + p.width, vpRect.x + vpRect.width));
      const y2 = Math.max(p.y, Math.min(p.y + p.height, vpRect.y + vpRect.height));
      const w = x2 - x1;
      const h = y2 - y1;
      if (w < 2 || h < 2) return null;

      const scaleX = activeDisplay.imageWidth / Math.max(1, p.width);
      const scaleY = activeDisplay.imageHeight / Math.max(1, p.height);
      return {
        x: Math.round((x1 - p.x) * scaleX),
        y: Math.round((y1 - p.y) * scaleY),
        width: Math.round(w * scaleX),
        height: Math.round(h * scaleY),
      };
    },
    [activeDisplay, isOwnDisplay],
  );

  // Keyboard shortcuts: Esc cancel, Enter confirm, Tab / 1-9 switch displays
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        void window.bugshot.cancelRegionSelection();
        return;
      }
      if (e.key === ' ' && hoveredSuggestion && hoveredSuggestion.candidateCount > 1) {
        e.preventDefault();
        setSuggestDepth((d) => d + 1);
        return;
      }
      if (e.key === 'Enter' && selection && activeDisplay) {
        e.preventDefault();
        const imgRect = viewportToImageRect(selection);
        if (imgRect) {
          void window.bugshot.completeRegionSelection({
            displayId: activeDisplay.displayId,
            rect: imgRect,
          });
        }
        return;
      }
      if (session && session.displays.length > 1) {
        if (e.key === 'Tab') {
          e.preventDefault();
          const idx = session.displays.findIndex(
            (d) => d.displayId === activeDisplay?.displayId,
          );
          const next = session.displays[(idx + 1) % session.displays.length];
          switchDisplay(next.displayId);
          return;
        }
        const num = Number(e.key);
        if (num >= 1 && num <= session.displays.length) {
          e.preventDefault();
          switchDisplay(session.displays[num - 1].displayId);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selection, activeDisplay, session, hoveredSuggestion, switchDisplay, viewportToImageRect]);

  // Draw frozen screen, scrim, crosshair, selection, and pixel loupe
  useEffect(() => {
    const canvas = canvasRef.current;
    const bitmap = activeDisplay
      ? bitmapsRef.current.get(activeDisplay.displayId) ?? null
      : null;
    if (!canvas || !bitmap || !activeDisplay) return;

    const dpr = window.devicePixelRatio || 1;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    if (canvas.width !== Math.round(vw * dpr) || canvas.height !== Math.round(vh * dpr)) {
      canvas.width = Math.round(vw * dpr);
      canvas.height = Math.round(vh * dpr);
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const p = computePlacement(
      vw,
      vh,
      activeDisplay.imageWidth,
      activeDisplay.imageHeight,
      isOwnDisplay,
    );

    ctx.save();
    ctx.scale(dpr, dpr);

    // 1. Backdrop + frozen desktop image
    ctx.fillStyle = '#07090f';
    ctx.fillRect(0, 0, vw, vh);
    ctx.drawImage(bitmap, p.x, p.y, p.width, p.height);

    // 2. Dimmed overlay scrim
    ctx.fillStyle = 'rgba(7, 10, 18, 0.52)';
    ctx.fillRect(0, 0, vw, vh);

    // 3. Smart suggested window/content area highlight (when hovering without dragging)
    if (hoveredSuggestion && !selection) {
      const { x, y, width, height } = hoveredSuggestion.vpRect;
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y, width, height);
      ctx.clip();
      ctx.drawImage(bitmap, p.x, p.y, p.width, p.height);
      ctx.restore();

      ctx.strokeStyle = '#fb1c23';
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 1, y + 1, Math.max(1, width - 2), Math.max(1, height - 2));

      const dimLabel = `${hoveredSuggestion.imgRect.width} × ${hoveredSuggestion.imgRect.height} px · ${hoveredSuggestion.label} · Clique para capturar`;
      ctx.font = '600 11.5px "Inter", "Segoe UI", system-ui, sans-serif';
      const tw = ctx.measureText(dimLabel).width;
      const pillW = tw + 18;
      const pillH = 25;
      const pillX = Math.max(8, Math.min(vw - pillW - 8, x + 8));
      const pillY =
        y >= pillH + 64
          ? y - pillH - 6
          : Math.min(vh - pillH - 10, Math.max(62, y + 8));

      ctx.fillStyle = 'rgba(15, 18, 28, 0.92)';
      ctx.beginPath();
      ctx.roundRect(pillX, pillY, pillW, pillH, 7);
      ctx.fill();
      ctx.strokeStyle = 'rgba(251, 28, 35, 0.65)';
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = '#f8fafc';
      ctx.textBaseline = 'middle';
      ctx.fillText(dimLabel, pillX + 9, pillY + pillH / 2 + 0.5);
    }

    // 4. Crosshair guide lines when pointer is on this monitor
    if (pointerInside && !selection && cursor.x >= 0 && cursor.y >= 0) {
      ctx.strokeStyle = hoveredSuggestion
        ? 'rgba(255, 255, 255, 0.58)'
        : 'rgba(129, 140, 248, 0.45)';
      ctx.lineWidth = 1;
      ctx.setLineDash(hoveredSuggestion ? [] : [4, 4]);
      ctx.beginPath();
      ctx.moveTo(cursor.x + 0.5, 0);
      ctx.lineTo(cursor.x + 0.5, vh);
      ctx.moveTo(0, cursor.y + 0.5);
      ctx.lineTo(vw, cursor.y + 0.5);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // 5. Crystal-clear freeform selection cutout
    if (selection && selection.width > 1 && selection.height > 1) {
      const { x, y, width, height } = selection;
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y, width, height);
      ctx.clip();
      ctx.drawImage(bitmap, p.x, p.y, p.width, p.height);
      ctx.restore();

      ctx.strokeStyle = '#818cf8';
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 0.5, y + 0.5, width - 1, height - 1);

      const handleSize = 7;
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#4f46e5';
      ctx.lineWidth = 1.5;
      const corners = [
        [x, y],
        [x + width, y],
        [x, y + height],
        [x + width, y + height],
      ];
      for (const [cx, cy] of corners) {
        ctx.fillRect(cx - handleSize / 2, cy - handleSize / 2, handleSize, handleSize);
        ctx.strokeRect(cx - handleSize / 2, cy - handleSize / 2, handleSize, handleSize);
      }

      const physW = Math.round((width / Math.max(1, p.width)) * activeDisplay.imageWidth);
      const physH = Math.round((height / Math.max(1, p.height)) * activeDisplay.imageHeight);
      const label = `${physW} × ${physH} px`;
      ctx.font = '600 12px "Inter", "Segoe UI", system-ui, sans-serif';
      const tw = ctx.measureText(label).width;
      const pillW = tw + 18;
      const pillH = 26;
      const pillX = Math.max(8, Math.min(vw - pillW - 8, x));
      const pillY = y >= pillH + 10 ? y - pillH - 8 : Math.min(vh - pillH - 8, y + height + 8);

      ctx.fillStyle = 'rgba(15, 18, 28, 0.92)';
      ctx.beginPath();
      ctx.roundRect(pillX, pillY, pillW, pillH, 7);
      ctx.fill();
      ctx.strokeStyle = 'rgba(129, 140, 248, 0.55)';
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = '#f8fafc';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, pillX + 9, pillY + pillH / 2 + 0.5);
    }

    // 5. Pixel Magnifier Loupe following cursor (only when pointer is inside this overlay)
    if (
      pointerInside &&
      cursor.x >= p.x &&
      cursor.y >= p.y &&
      cursor.x <= p.x + p.width &&
      cursor.y <= p.y + p.height
    ) {
      const loupeSize = 128;
      const zoom = 8;
      const sampleCount = loupeSize / zoom;
      const ratioX = activeDisplay.imageWidth / Math.max(1, p.width);
      const ratioY = activeDisplay.imageHeight / Math.max(1, p.height);
      const srcX = Math.floor((cursor.x - p.x) * ratioX);
      const srcY = Math.floor((cursor.y - p.y) * ratioY);

      const offset = 22;
      let lx = cursor.x + offset;
      let ly = cursor.y + offset;
      if (lx + loupeSize + 12 > vw) lx = cursor.x - loupeSize - offset;
      if (ly + loupeSize + 52 > vh) ly = cursor.y - loupeSize - 52 - offset;
      lx = Math.max(10, lx);
      ly = Math.max(68, ly);

      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.55)';
      ctx.shadowBlur = 20;
      ctx.fillStyle = 'rgba(13, 16, 25, 0.96)';
      ctx.beginPath();
      ctx.roundRect(lx - 4, ly - 4, loupeSize + 8, loupeSize + 44, 12);
      ctx.fill();
      ctx.shadowColor = 'transparent';
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.save();
      ctx.beginPath();
      ctx.roundRect(lx, ly, loupeSize, loupeSize, 8);
      ctx.clip();
      ctx.fillStyle = '#09090b';
      ctx.fillRect(lx, ly, loupeSize, loupeSize);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(
        bitmap,
        srcX - sampleCount / 2,
        srcY - sampleCount / 2,
        sampleCount,
        sampleCount,
        lx,
        ly,
        loupeSize,
        loupeSize,
      );

      ctx.strokeStyle = 'rgba(255,255,255,0.08)';
      ctx.lineWidth = 1;
      for (let g = 1; g < sampleCount; g++) {
        const pos = g * zoom;
        ctx.beginPath();
        ctx.moveTo(lx + pos, ly);
        ctx.lineTo(lx + pos, ly + loupeSize);
        ctx.moveTo(lx, ly + pos);
        ctx.lineTo(lx + loupeSize, ly + pos);
        ctx.stroke();
      }

      const mid = Math.floor(sampleCount / 2) * zoom;
      ctx.strokeStyle = '#fb7185';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(lx + mid, ly + mid, zoom, zoom);
      ctx.restore();

      let hex = '#000000';
      if (srcX >= 0 && srcY >= 0 && srcX < bitmap.width && srcY < bitmap.height) {
        if (!pixelProbeCtxRef.current) {
          const probe = document.createElement('canvas');
          probe.width = 1;
          probe.height = 1;
          pixelProbeCtxRef.current = probe.getContext('2d', { willReadFrequently: true });
        }
        const pctx = pixelProbeCtxRef.current;
        if (pctx) {
          pctx.drawImage(bitmap, srcX, srcY, 1, 1, 0, 0, 1, 1);
          const px = pctx.getImageData(0, 0, 1, 1).data;
          hex = rgbToHex(px[0], px[1], px[2]);
        }
      }

      ctx.fillStyle = hex;
      ctx.beginPath();
      ctx.roundRect(lx + 4, ly + loupeSize + 10, 18, 18, 4);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.stroke();

      ctx.font = '600 11px "JetBrains Mono", "Consolas", monospace';
      ctx.fillStyle = '#e2e8f0';
      ctx.textBaseline = 'top';
      ctx.fillText(hex, lx + 28, ly + loupeSize + 8);
      ctx.fillStyle = '#94a3b8';
      ctx.font = '500 10px "JetBrains Mono", "Consolas", monospace';
      ctx.fillText(`${srcX}, ${srcY}`, lx + 28, ly + loupeSize + 21);
      ctx.restore();
    }

    ctx.restore();

    // Signal main process right after first painted frame of this session (zero black flash)
    if (session && paintedSessionIdRef.current !== session.sessionId) {
      const targetSessionId = session.sessionId;
      paintedSessionIdRef.current = targetSessionId;
      requestAnimationFrame(() => {
        if (activeSessionIdRef.current === targetSessionId) {
          window.bugshot.notifyOverlayPainted(targetSessionId);
        }
      });
    }
  }, [
    session,
    activeDisplay,
    isOwnDisplay,
    imageReadyTick,
    viewportTick,
    pointerInside,
    cursor,
    selection,
    hoveredSuggestion,
  ]);

  const handleMouseDown = (e: React.MouseEvent) => {
    if (e.button === 2) {
      void window.bugshot.cancelRegionSelection();
      return;
    }
    if (e.button !== 0) return;
    if (session) {
      void window.bugshot.focusOverlayDisplay(session.ownDisplayId);
    }
    const pt = { x: e.clientX, y: e.clientY };
    clickedSuggestedRef.current = hoveredSuggestion ? hoveredSuggestion.imgRect : null;
    setPointerInside(true);
    setDragStart(pt);
    setSelection(null);
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    const pt = { x: e.clientX, y: e.clientY };
    setPointerInside(true);
    setCursor(pt);
    if (dragStart) {
      if (Math.hypot(pt.x - dragStart.x, pt.y - dragStart.y) >= 6) {
        setSelection(normalizeRect(dragStart.x, dragStart.y, pt.x, pt.y));
      }
    }
  };

  const handleMouseUp = (e: React.MouseEvent) => {
    if (!dragStart || e.button !== 0 || !activeDisplay) return;
    const dist = Math.hypot(e.clientX - dragStart.x, e.clientY - dragStart.y);
    const finalRect = normalizeRect(dragStart.x, dragStart.y, e.clientX, e.clientY);
    const suggested = clickedSuggestedRef.current;
    clickedSuggestedRef.current = null;
    setDragStart(null);

    // Single click without dragging -> capture the highlighted suggested area immediately!
    if (dist < 6 && suggested && suggested.width >= 6 && suggested.height >= 6) {
      void window.bugshot.completeRegionSelection({
        displayId: activeDisplay.displayId,
        rect: suggested,
      });
      return;
    }

    const imgRect = viewportToImageRect(finalRect);
    if (imgRect && imgRect.width >= 6 && imgRect.height >= 6) {
      void window.bugshot.completeRegionSelection({
        displayId: activeDisplay.displayId,
        rect: imgRect,
      });
    } else {
      setSelection(null);
    }
  };

  const displays = session?.displays ?? [];

  return (
    <div
      className="overlay-root"
      onMouseEnter={() => {
        setPointerInside(true);
        if (session) {
          void window.bugshot.focusOverlayDisplay(session.ownDisplayId);
        }
      }}
      onMouseLeave={() => {
        if (!dragStart) {
          setPointerInside(false);
        }
      }}
      onWheel={(e) => {
        if (hoveredSuggestion && hoveredSuggestion.candidateCount > 1 && !dragStart) {
          setSuggestDepth((d) =>
            e.deltaY > 0
              ? d + 1
              : (d - 1 + hoveredSuggestion.candidateCount) % hoveredSuggestion.candidateCount,
          );
        }
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        void window.bugshot.cancelRegionSelection();
      }}
    >
      <canvas
        ref={canvasRef}
        className="overlay-canvas"
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
      />

      <div
        className="overlay-hud"
        onMouseDown={(e) => e.stopPropagation()}
        onMouseUp={(e) => e.stopPropagation()}
      >
        <span className="overlay-brand">
          <img src={bugshotLogo} alt="BugShot" className="overlay-logo-img" />
          BugShot
        </span>

        {displays.length > 1 && (
          <div className="overlay-display-switcher" title="Alternar tela (Tab ou teclas 1-9)">
            {displays.map((d) => {
              const isSelected = activeDisplay?.displayId === d.displayId;
              return (
                <button
                  key={d.displayId}
                  type="button"
                  className={`overlay-display-pill ${isSelected ? 'active' : ''}`}
                  onClick={() => switchDisplay(d.displayId)}
                >
                  {d.label}
                </button>
              );
            })}
          </div>
        )}

        <span className="overlay-hint">
          {autoSuggestEnabled ? (
            <>
              Clique na área destacada ou arraste · <kbd>Scroll</kbd> alternar · <kbd>Esc</kbd> cancelar
            </>
          ) : displays.length > 1 ? (
            <>
              Arraste ou mova entre telas · <kbd>Tab</kbd> alternar · <kbd>Esc</kbd> cancelar
            </>
          ) : (
            <>
              Arraste para capturar região · <kbd>Esc</kbd> cancelar
            </>
          )}
        </span>

        <button
          type="button"
          className={`overlay-btn ${autoSuggestEnabled ? 'overlay-btn-active' : ''}`}
          onClick={() => setAutoSuggestEnabled((v) => !v)}
          title="Ativar ou desativar sugestão automática de áreas ao passar o mouse"
        >
          Auto-área: {autoSuggestEnabled ? 'ON' : 'OFF'}
        </button>

        <button
          type="button"
          className="overlay-btn"
          onClick={() => {
            if (activeDisplay) {
              void window.bugshot.triggerFullscreenFromOverlay(activeDisplay.displayId);
            }
          }}
        >
          Tela Inteira
        </button>
        <button
          type="button"
          className="overlay-btn overlay-btn-danger"
          onClick={() => void window.bugshot.cancelRegionSelection()}
        >
          Cancelar
        </button>
      </div>
    </div>
  );
};
