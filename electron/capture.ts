import {
  desktopCapturer,
  screen,
  type Display,
  type NativeImage,
} from 'electron';
import type { Rect, WindowSourceInfo } from '../src/shared/types';

export interface CapturedDisplay {
  display: Display;
  index: number;
  label: string;
  isPrimary: boolean;
  image: NativeImage;
  imageWidth: number;
  imageHeight: number;
}

export async function captureAllDisplays(): Promise<CapturedDisplay[]> {
  const displays = screen.getAllDisplays();
  if (displays.length === 0) {
    throw new Error('Nenhuma tela disponível para captura.');
  }

  const primary = screen.getPrimaryDisplay();
  // Sort deterministically: primary first, then left-to-right, top-to-bottom
  const sorted = [...displays].sort((a, b) => {
    if (a.id === primary.id) return -1;
    if (b.id === primary.id) return 1;
    if (a.bounds.x !== b.bounds.x) return a.bounds.x - b.bounds.x;
    return a.bounds.y - b.bounds.y;
  });

  const maxWidth = Math.max(
    1,
    ...sorted.map((d) => Math.round(d.bounds.width * d.scaleFactor)),
  );
  const maxHeight = Math.max(
    1,
    ...sorted.map((d) => Math.round(d.bounds.height * d.scaleFactor)),
  );

  const sources = await desktopCapturer.getSources({
    types: ['screen'],
    thumbnailSize: { width: maxWidth, height: maxHeight },
  });

  if (sources.length === 0) {
    throw new Error('Nenhuma fonte de tela retornada pelo sistema.');
  }

  const usedSourceIds = new Set<string>();
  return sorted.map((display, idx) => {
    let matched = sources.find(
      (s) => s.display_id && s.display_id === String(display.id),
    );
    if (!matched) {
      matched =
        sources.find((s) => !usedSourceIds.has(s.id)) ??
        sources[Math.min(idx, sources.length - 1)];
    }
    usedSourceIds.add(matched.id);

    const image = matched.thumbnail;
    const size = image.getSize();
    const isPrimary = display.id === primary.id;
    return {
      display,
      index: idx + 1,
      label: `Tela ${idx + 1}`,
      isPrimary,
      image,
      imageWidth: size.width,
      imageHeight: size.height,
    };
  });
}

export async function captureActiveDisplay(): Promise<CapturedDisplay> {
  const cursor = screen.getCursorScreenPoint();
  const active = screen.getDisplayNearestPoint(cursor);
  const all = await captureAllDisplays();
  return all.find((c) => c.display.id === active.id) ?? all[0];
}

export function cropCapturedDisplay(
  captured: CapturedDisplay,
  normalizedImageRect: Rect,
): NativeImage {
  const { image, imageWidth, imageHeight } = captured;
  const x = Math.max(0, Math.min(imageWidth - 1, Math.round(normalizedImageRect.x)));
  const y = Math.max(0, Math.min(imageHeight - 1, Math.round(normalizedImageRect.y)));
  const width = Math.max(1, Math.min(imageWidth - x, Math.round(normalizedImageRect.width)));
  const height = Math.max(1, Math.min(imageHeight - y, Math.round(normalizedImageRect.height)));
  return image.crop({ x, y, width, height });
}

export async function listCapturableWindows(): Promise<WindowSourceInfo[]> {
  const sources = await desktopCapturer.getSources({
    types: ['window'],
    thumbnailSize: { width: 520, height: 340 },
    fetchWindowIcons: true,
  });

  return sources
    .filter((src) => {
      const name = src.name.trim();
      if (!name || name === 'BugShot' || name === 'BugShot — Captura') return false;
      const size = src.thumbnail.getSize();
      return size.width > 16 && size.height > 16;
    })
    .map((src) => ({
      id: src.id,
      name: src.name,
      thumbnailDataUrl: src.thumbnail.toDataURL(),
      appIconDataUrl:
        src.appIcon && !src.appIcon.isEmpty() ? src.appIcon.toDataURL() : null,
    }));
}

export async function captureWindowById(sourceId: string): Promise<NativeImage | null> {
  const sources = await desktopCapturer.getSources({
    types: ['window'],
    thumbnailSize: { width: 2560, height: 1600 },
  });
  const match = sources.find((s) => s.id === sourceId);
  if (!match || match.thumbnail.isEmpty()) return null;
  return match.thumbnail;
}
