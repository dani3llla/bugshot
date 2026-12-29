import { app } from 'electron';
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { OverlaySuggestedWindow, Rect } from '../src/shared/types';
import type { CapturedDisplay } from './capture';

interface RawMonitorRegions {
  isPrimary: boolean;
  width: number;
  height: number;
  work: Rect;
  windows: { b: Rect; p: Rect[] }[];
}

interface RawRegionsOutput {
  monitors: RawMonitorRegions[];
}

export interface DisplayRegionHints {
  workArea: Rect;
  suggestedWindows: OverlaySuggestedWindow[];
}

function resolveRegionsHelperPath(): string | null {
  const candidates = [
    join(process.resourcesPath, 'bin', 'bugshot-regions.exe'),
    join(__dirname, 'bugshot-regions.exe'),
    join(app.getAppPath(), 'dist-electron', 'bugshot-regions.exe'),
  ];
  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate;
  }
  return null;
}

function scaleRect(rect: Rect, sx: number, sy: number, maxW: number, maxH: number): Rect {
  const x = Math.max(0, Math.min(maxW - 1, Math.round(rect.x * sx)));
  const y = Math.max(0, Math.min(maxH - 1, Math.round(rect.y * sy)));
  const right = Math.max(x + 1, Math.min(maxW, Math.round((rect.x + rect.width) * sx)));
  const bottom = Math.max(y + 1, Math.min(maxH, Math.round((rect.y + rect.height) * sy)));
  return { x, y, width: right - x, height: bottom - y };
}

function fallbackHintsForDisplay(captured: CapturedDisplay): DisplayRegionHints {
  const { display, imageWidth, imageHeight } = captured;
  const sx = imageWidth / Math.max(1, display.bounds.width);
  const sy = imageHeight / Math.max(1, display.bounds.height);
  const workArea = scaleRect(
    {
      x: display.workArea.x - display.bounds.x,
      y: display.workArea.y - display.bounds.y,
      width: display.workArea.width,
      height: display.workArea.height,
    },
    sx,
    sy,
    imageWidth,
    imageHeight,
  );
  return { workArea, suggestedWindows: [] };
}

export function fetchRawRegionsSnapshot(): Promise<RawRegionsOutput | null> {
  if (process.platform !== 'win32') return Promise.resolve(null);
  const helperPath = resolveRegionsHelperPath();
  if (!helperPath) return Promise.resolve(null);

  return new Promise<RawRegionsOutput | null>((resolve) => {
    execFile(
      helperPath,
      [String(process.pid)],
      { windowsHide: true, timeout: 420, maxBuffer: 1024 * 1024 },
      (err, stdout) => {
        if (err || !stdout) {
          resolve(null);
          return;
        }
        try {
          resolve(JSON.parse(stdout) as RawRegionsOutput);
        } catch {
          resolve(null);
        }
      },
    );
  });
}

export async function resolveRegionsForDisplays(
  rawPromise: Promise<RawRegionsOutput | null>,
  capturedList: CapturedDisplay[],
): Promise<Map<number, DisplayRegionHints>> {
  const result = new Map<number, DisplayRegionHints>();
  for (const c of capturedList) {
    result.set(c.display.id, fallbackHintsForDisplay(c));
  }

  const raw = await rawPromise;
  if (!raw || !Array.isArray(raw.monitors) || raw.monitors.length === 0) {
    return result;
  }

  const usedIndices = new Set<number>();
  for (let idx = 0; idx < capturedList.length; idx++) {
    const captured = capturedList[idx];
    const physW = Math.round(captured.display.bounds.width * captured.display.scaleFactor);
    const physH = Math.round(captured.display.bounds.height * captured.display.scaleFactor);

    // Match primary first, then closest physical size, then deterministic sorted index
    let matchedIdx = raw.monitors.findIndex(
      (m, mi) =>
        !usedIndices.has(mi) &&
        m.isPrimary === captured.isPrimary &&
        Math.abs(m.width - physW) <= 4 &&
        Math.abs(m.height - physH) <= 4,
    );
    if (matchedIdx === -1) {
      matchedIdx = raw.monitors.findIndex(
        (m, mi) => !usedIndices.has(mi) && m.isPrimary === captured.isPrimary,
      );
    }
    if (matchedIdx === -1 && idx < raw.monitors.length && !usedIndices.has(idx)) {
      matchedIdx = idx;
    }
    if (matchedIdx === -1) continue;

    usedIndices.add(matchedIdx);
    const mon = raw.monitors[matchedIdx];
    const sx = captured.imageWidth / Math.max(1, mon.width);
    const sy = captured.imageHeight / Math.max(1, mon.height);

    const workArea = scaleRect(mon.work, sx, sy, captured.imageWidth, captured.imageHeight);
    const suggestedWindows: OverlaySuggestedWindow[] = (mon.windows ?? [])
      .map((w) => ({
        bounds: scaleRect(w.b, sx, sy, captured.imageWidth, captured.imageHeight),
        panes: (w.p ?? []).map((p) =>
          scaleRect(p, sx, sy, captured.imageWidth, captured.imageHeight),
        ),
      }))
      .filter((w) => w.bounds.width >= 100 && w.bounds.height >= 70);

    result.set(captured.display.id, { workArea, suggestedWindows });
  }

  return result;
}
