import { app, nativeImage, type NativeImage } from 'electron';
import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { copyFile, mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  DEFAULT_EVIDENCE_FOOTER,
  DEFAULT_FRAME_STYLE,
  type Annotation,
  type CaptureDetail,
  type CaptureListItem,
  type CaptureMetadata,
  type CaptureMode,
  type EvidenceFooter,
  type FrameStyle,
  type Rect,
} from '../src/shared/types';
import { loadSettingsSync } from './settings';

const SAFE_ID_RE = /^[a-zA-Z0-9_-]{4,64}$/;
const META_DIR_NAME = '.bugshot';
const DEFAULT_TITLE_RE =
  /^(Região|Tela Inteira|Janela|Imagem)\s+(\d{2}\/\d{2}\/\d{4}\s+)?\d{2}:\d{2}:\d{2}$/;

export function getCapturesRootDir(): string {
  const settings = loadSettingsSync();
  const custom = settings.capturesFolder?.trim();
  return custom ? custom : join(app.getPath('userData'), 'captures');
}

function getMetaDir(root: string): string {
  return join(root, META_DIR_NAME);
}

function markHiddenOnWindows(dirPath: string) {
  if (process.platform !== 'win32') return;
  try {
    execFile('attrib', ['+h', dirPath], { windowsHide: true }, () => {
      // Best-effort hidden attribute on Windows Explorer
    });
  } catch {
    // Ignore
  }
}

export async function ensureCapturesDir(): Promise<string> {
  const dir = getCapturesRootDir();
  const metaDir = getMetaDir(dir);
  const metaExisted = existsSync(metaDir);
  await mkdir(metaDir, { recursive: true });
  if (!metaExisted) {
    markHiddenOnWindows(metaDir);
  }
  return dir;
}

function assertSafeId(id: string): string {
  if (!SAFE_ID_RE.test(id)) {
    throw new Error(`Invalid capture id: ${id}`);
  }
  return id;
}

function generateCaptureId(): string {
  const now = new Date();
  const stamp = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
    '_',
    String(now.getHours()).padStart(2, '0'),
    String(now.getMinutes()).padStart(2, '0'),
    String(now.getSeconds()).padStart(2, '0'),
  ].join('');
  return `bs_${stamp}_${randomBytes(3).toString('hex')}`;
}

function modeLabel(mode: CaptureMode): string {
  return mode === 'region'
    ? 'Região'
    : mode === 'fullscreen'
      ? 'Tela Inteira'
      : mode === 'window'
        ? 'Janela'
        : 'Imagem';
}

function defaultTitle(mode: CaptureMode, dateObj = new Date()): string {
  const date = dateObj.toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
  const time = dateObj.toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  return `${modeLabel(mode)} ${date} ${time}`;
}

function formatDateStampForFile(isoOrDate: string | Date): string {
  const d = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
  if (Number.isNaN(d.getTime())) return 'bugshot';
  return [
    d.getFullYear(),
    '-',
    String(d.getMonth() + 1).padStart(2, '0'),
    '-',
    String(d.getDate()).padStart(2, '0'),
    '_',
    String(d.getHours()).padStart(2, '0'),
    '-',
    String(d.getMinutes()).padStart(2, '0'),
    '-',
    String(d.getSeconds()).padStart(2, '0'),
  ].join('');
}

function sanitizeFileBase(raw: string): string {
  const cleaned = raw
    .replace(/[<>:"/\\|?*\x00-\x1f]+/g, '-')
    .replace(/\s+/g, ' ')
    .replace(/[. ]+$/g, '')
    .trim()
    .slice(0, 80);
  return cleaned || 'BugShot';
}

function allocateUniquePngFileName(
  root: string,
  title: string,
  createdAt: string,
  mode: CaptureMode,
  keepIfSameAs?: string,
): string {
  const base = DEFAULT_TITLE_RE.test(title.trim())
    ? `${formatDateStampForFile(createdAt)}_${modeLabel(mode)}`
    : sanitizeFileBase(title);

  const firstCandidate = `${base}.png`;
  if (
    keepIfSameAs &&
    keepIfSameAs.toLowerCase() === firstCandidate.toLowerCase()
  ) {
    return keepIfSameAs;
  }

  let candidate = firstCandidate;
  let suffix = 2;
  while (existsSync(join(root, candidate))) {
    if (keepIfSameAs && keepIfSameAs.toLowerCase() === candidate.toLowerCase()) {
      return keepIfSameAs;
    }
    candidate = `${base} (${suffix}).png`;
    suffix += 1;
  }
  return candidate;
}

function metaFilePath(root: string, id: string): string {
  return join(getMetaDir(root), `${id}.meta.json`);
}

function originalFilePath(root: string, id: string): string {
  return join(getMetaDir(root), `${id}.orig.png`);
}

export function dataUrlToPngBuffer(dataUrl: string): Buffer {
  const commaIndex = dataUrl.indexOf(',');
  if (commaIndex === -1) {
    throw new Error('Malformed data URL');
  }
  return Buffer.from(dataUrl.slice(commaIndex + 1), 'base64');
}

function pngBufferToDataUrl(buf: Buffer): string {
  return `data:image/png;base64,${buf.toString('base64')}`;
}

function createThumbnailDataUrl(img: NativeImage): string {
  const size = img.getSize();
  const maxW = 480;
  const thumb =
    size.width > maxW
      ? img.resize({ width: maxW, quality: 'good' })
      : img;
  return thumb.toDataURL();
}

/**
 * Safely migrates legacy per-capture folders (`captures/bs_.../`) into the
 * clean flat-folder layout (`captures/<file>.png` + hidden `captures/.bugshot/`).
 */
async function migrateLegacyCaptureFolders(root: string): Promise<void> {
  const entries = await readdir(root, { withFileTypes: true });
  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name === META_DIR_NAME || !SAFE_ID_RE.test(entry.name)) {
      continue;
    }

    const legacyDir = join(root, entry.name);
    const legacyMetaPath = join(legacyDir, 'meta.json');
    const legacyOriginalPath = join(legacyDir, 'original.png');
    const legacyRenderedPath = join(legacyDir, 'rendered.png');

    if (!existsSync(legacyMetaPath) || !existsSync(legacyOriginalPath)) {
      continue;
    }

    try {
      const parsed = JSON.parse(await readFile(legacyMetaPath, 'utf8')) as CaptureMetadata;
      const id = SAFE_ID_RE.test(parsed.id) ? parsed.id : entry.name;
      const fileName = allocateUniquePngFileName(
        root,
        parsed.title || defaultTitle(parsed.mode || 'region', new Date(parsed.createdAt)),
        parsed.createdAt || new Date().toISOString(),
        parsed.mode || 'region',
      );

      const newRenderedPath = join(root, fileName);
      const newOriginalPath = originalFilePath(root, id);
      const newMetaPath = metaFilePath(root, id);

      const sourceRendered = existsSync(legacyRenderedPath)
        ? legacyRenderedPath
        : legacyOriginalPath;

      await copyFile(sourceRendered, newRenderedPath);
      await copyFile(legacyOriginalPath, newOriginalPath);
      await writeFile(
        newMetaPath,
        JSON.stringify({ ...parsed, id, fileName }, null, 2),
        'utf8',
      );

      // Remove old folder only after all 3 new files are verified on disk
      if (existsSync(newRenderedPath) && existsSync(newOriginalPath) && existsSync(newMetaPath)) {
        await rm(legacyDir, { recursive: true, force: true });
      }
    } catch {
      // Keep legacy folder intact if anything fails
    }
  }
}

export async function createCaptureRecord(
  image: NativeImage,
  mode: CaptureMode,
  customTitle?: string,
): Promise<CaptureDetail> {
  const root = await ensureCapturesDir();
  const id = generateCaptureId();
  const pngBuffer = image.toPNG();
  const { width, height } = image.getSize();
  const now = new Date();
  const nowIso = now.toISOString();
  const title = customTitle?.trim() || defaultTitle(mode, now);
  const fileName = allocateUniquePngFileName(root, title, nowIso, mode);

  const meta: CaptureMetadata = {
    id,
    title,
    fileName,
    mode,
    createdAt: nowIso,
    updatedAt: nowIso,
    width,
    height,
    tags: [],
    crop: null,
    annotations: [],
    frameStyle: { ...DEFAULT_FRAME_STYLE },
    evidenceFooter: { ...DEFAULT_EVIDENCE_FOOTER },
  };

  const renderedPath = join(root, fileName);
  const originalPath = originalFilePath(root, id);
  const metaPath = metaFilePath(root, id);

  await Promise.all([
    writeFile(renderedPath, pngBuffer),
    writeFile(originalPath, pngBuffer),
    writeFile(metaPath, JSON.stringify(meta, null, 2), 'utf8'),
  ]);

  const dataUrl = pngBufferToDataUrl(pngBuffer);
  return {
    ...meta,
    originalDataUrl: dataUrl,
    renderedDataUrl: dataUrl,
    originalPath,
    renderedPath,
  };
}

export async function listCaptureRecords(): Promise<CaptureListItem[]> {
  const root = await ensureCapturesDir();
  await migrateLegacyCaptureFolders(root);

  const metaDir = getMetaDir(root);
  const metaEntries = await readdir(metaDir, { withFileTypes: true });
  const items: CaptureListItem[] = [];

  for (const entry of metaEntries) {
    if (!entry.isFile() || !entry.name.endsWith('.meta.json')) continue;
    const id = entry.name.slice(0, -'.meta.json'.length);
    if (!SAFE_ID_RE.test(id)) continue;

    const metaPath = join(metaDir, entry.name);
    const origPath = originalFilePath(root, id);
    if (!existsSync(origPath)) continue;

    try {
      const parsed = JSON.parse(await readFile(metaPath, 'utf8')) as CaptureMetadata;
      const renderedPath = parsed.fileName ? join(root, parsed.fileName) : '';
      // If user deleted the visible PNG in Explorer, hide the entry from the tray
      if (!renderedPath || !existsSync(renderedPath)) continue;

      const previewImg = nativeImage.createFromPath(renderedPath);
      if (previewImg.isEmpty()) continue;

      items.push({
        ...parsed,
        frameStyle: { ...DEFAULT_FRAME_STYLE, ...(parsed.frameStyle ?? {}) },
        evidenceFooter: { ...DEFAULT_EVIDENCE_FOOTER, ...(parsed.evidenceFooter ?? {}) },
        annotations: Array.isArray(parsed.annotations) ? parsed.annotations : [],
        tags: Array.isArray(parsed.tags) ? parsed.tags : [],
        thumbnailDataUrl: createThumbnailDataUrl(previewImg),
        originalPath: origPath,
        renderedPath,
      });
    } catch {
      // Skip unreadable metadata without crashing the workspace
    }
  }

  items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return items;
}

export async function getCaptureRecord(id: string): Promise<CaptureDetail | null> {
  const safeId = assertSafeId(id);
  const root = await ensureCapturesDir();
  const metaPath = metaFilePath(root, safeId);
  const origPath = originalFilePath(root, safeId);

  if (!existsSync(metaPath) || !existsSync(origPath)) return null;

  const parsed = JSON.parse(await readFile(metaPath, 'utf8')) as CaptureMetadata;
  const renderedPath =
    parsed.fileName && existsSync(join(root, parsed.fileName))
      ? join(root, parsed.fileName)
      : origPath;

  const origBuf = await readFile(origPath);
  const rendBuf = renderedPath !== origPath ? await readFile(renderedPath) : origBuf;

  return {
    ...parsed,
    frameStyle: { ...DEFAULT_FRAME_STYLE, ...(parsed.frameStyle ?? {}) },
    evidenceFooter: { ...DEFAULT_EVIDENCE_FOOTER, ...(parsed.evidenceFooter ?? {}) },
    annotations: Array.isArray(parsed.annotations) ? parsed.annotations : [],
    tags: Array.isArray(parsed.tags) ? parsed.tags : [],
    originalDataUrl: pngBufferToDataUrl(origBuf),
    renderedDataUrl: pngBufferToDataUrl(rendBuf),
    originalPath: origPath,
    renderedPath,
  };
}

export async function updateCaptureRecord(payload: {
  id: string;
  title: string;
  tags: string[];
  crop: Rect | null;
  annotations: Annotation[];
  frameStyle: FrameStyle;
  evidenceFooter?: EvidenceFooter;
  renderedDataUrl: string;
}): Promise<CaptureDetail | null> {
  const safeId = assertSafeId(payload.id);
  const root = await ensureCapturesDir();
  const metaPath = metaFilePath(root, safeId);
  const origPath = originalFilePath(root, safeId);

  if (!existsSync(metaPath) || !existsSync(origPath)) return null;

  const existing = JSON.parse(await readFile(metaPath, 'utf8')) as CaptureMetadata;
  const nextTitle = payload.title.trim() || existing.title;
  let fileName =
    existing.fileName ||
    allocateUniquePngFileName(root, nextTitle, existing.createdAt, existing.mode);

  // If the user renamed the capture title, rename the visible PNG to match cleanly
  if (nextTitle !== existing.title) {
    const desiredName = allocateUniquePngFileName(
      root,
      nextTitle,
      existing.createdAt,
      existing.mode,
      fileName,
    );
    if (desiredName !== fileName) {
      const oldPath = join(root, fileName);
      const newPath = join(root, desiredName);
      try {
        if (existsSync(oldPath)) {
          await rename(oldPath, newPath);
        }
        fileName = desiredName;
      } catch {
        // Keep existing filename if locked by another program
      }
    }
  }

  const updated: CaptureMetadata = {
    ...existing,
    title: nextTitle,
    fileName,
    tags: payload.tags,
    crop: payload.crop,
    annotations: payload.annotations,
    frameStyle: payload.frameStyle,
    evidenceFooter:
      payload.evidenceFooter ?? existing.evidenceFooter ?? { ...DEFAULT_EVIDENCE_FOOTER },
    updatedAt: new Date().toISOString(),
  };

  const renderedPath = join(root, fileName);
  const renderedBuf = dataUrlToPngBuffer(payload.renderedDataUrl);
  await Promise.all([
    writeFile(metaPath, JSON.stringify(updated, null, 2), 'utf8'),
    writeFile(renderedPath, renderedBuf),
  ]);

  const origBuf = await readFile(origPath);
  return {
    ...updated,
    originalDataUrl: pngBufferToDataUrl(origBuf),
    renderedDataUrl: payload.renderedDataUrl,
    originalPath: origPath,
    renderedPath,
  };
}

export async function deleteCaptureRecord(id: string): Promise<boolean> {
  const safeId = assertSafeId(id);
  const root = await ensureCapturesDir();
  const metaPath = metaFilePath(root, safeId);
  const origPath = originalFilePath(root, safeId);

  let removedAny = false;
  if (existsSync(metaPath)) {
    try {
      const parsed = JSON.parse(await readFile(metaPath, 'utf8')) as CaptureMetadata;
      if (parsed.fileName) {
        const renderedPath = join(root, parsed.fileName);
        if (existsSync(renderedPath)) {
          await rm(renderedPath, { force: true });
          removedAny = true;
        }
      }
    } catch {
      // Continue deleting metadata/original even if JSON was corrupted
    }
    await rm(metaPath, { force: true });
    removedAny = true;
  }

  if (existsSync(origPath)) {
    await rm(origPath, { force: true });
    removedAny = true;
  }

  // Also clean up legacy folder if present
  const legacyFolder = join(root, safeId);
  if (existsSync(legacyFolder)) {
    await rm(legacyFolder, { recursive: true, force: true });
    removedAny = true;
  }

  return removedAny;
}
