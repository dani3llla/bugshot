import { app, nativeImage, type NativeImage } from 'electron';
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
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

export function getCapturesRootDir(): string {
  const settings = loadSettingsSync();
  const custom = settings.capturesFolder?.trim();
  return custom ? custom : join(app.getPath('userData'), 'captures');
}

export async function ensureCapturesDir(): Promise<string> {
  const dir = getCapturesRootDir();
  await mkdir(dir, { recursive: true });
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

function defaultTitle(mode: CaptureMode): string {
  const now = new Date();
  const time = now.toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  const prefix =
    mode === 'region'
      ? 'Região'
      : mode === 'fullscreen'
        ? 'Tela Inteira'
        : mode === 'window'
          ? 'Janela'
          : 'Imagem';
  return `${prefix} ${time}`;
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

export async function createCaptureRecord(
  image: NativeImage,
  mode: CaptureMode,
  customTitle?: string,
): Promise<CaptureDetail> {
  const root = await ensureCapturesDir();
  const id = generateCaptureId();
  const folder = join(root, id);
  await mkdir(folder, { recursive: true });

  const pngBuffer = image.toPNG();
  const { width, height } = image.getSize();
  const nowIso = new Date().toISOString();

  const meta: CaptureMetadata = {
    id,
    title: customTitle?.trim() || defaultTitle(mode),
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

  const originalPath = join(folder, 'original.png');
  const renderedPath = join(folder, 'rendered.png');
  const metaPath = join(folder, 'meta.json');

  await Promise.all([
    writeFile(originalPath, pngBuffer),
    writeFile(renderedPath, pngBuffer),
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
  const entries = await readdir(root, { withFileTypes: true });
  const items: CaptureListItem[] = [];

  for (const entry of entries) {
    if (!entry.isDirectory() || !SAFE_ID_RE.test(entry.name)) continue;
    const folder = join(root, entry.name);
    const metaPath = join(folder, 'meta.json');
    const originalPath = join(folder, 'original.png');
    const renderedPath = join(folder, 'rendered.png');

    if (!existsSync(metaPath) || !existsSync(originalPath)) continue;

    try {
      const rawMeta = await readFile(metaPath, 'utf8');
      const parsed = JSON.parse(rawMeta) as CaptureMetadata;
      const previewPath = existsSync(renderedPath) ? renderedPath : originalPath;
      const previewImg = nativeImage.createFromPath(previewPath);
      items.push({
        ...parsed,
        frameStyle: { ...DEFAULT_FRAME_STYLE, ...(parsed.frameStyle ?? {}) },
        evidenceFooter: { ...DEFAULT_EVIDENCE_FOOTER, ...(parsed.evidenceFooter ?? {}) },
        annotations: Array.isArray(parsed.annotations) ? parsed.annotations : [],
        tags: Array.isArray(parsed.tags) ? parsed.tags : [],
        thumbnailDataUrl: createThumbnailDataUrl(previewImg),
        originalPath,
        renderedPath: previewPath,
      });
    } catch {
      // Skip unreadable capture folders without crashing the workspace
    }
  }

  items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return items;
}

export async function getCaptureRecord(id: string): Promise<CaptureDetail | null> {
  const safeId = assertSafeId(id);
  const folder = join(await ensureCapturesDir(), safeId);
  const metaPath = join(folder, 'meta.json');
  const originalPath = join(folder, 'original.png');
  const renderedPath = join(folder, 'rendered.png');

  if (!existsSync(metaPath) || !existsSync(originalPath)) return null;

  const rawMeta = await readFile(metaPath, 'utf8');
  const parsed = JSON.parse(rawMeta) as CaptureMetadata;
  const origBuf = await readFile(originalPath);
  const rendBuf = existsSync(renderedPath) ? await readFile(renderedPath) : origBuf;

  return {
    ...parsed,
    frameStyle: { ...DEFAULT_FRAME_STYLE, ...(parsed.frameStyle ?? {}) },
    evidenceFooter: { ...DEFAULT_EVIDENCE_FOOTER, ...(parsed.evidenceFooter ?? {}) },
    annotations: Array.isArray(parsed.annotations) ? parsed.annotations : [],
    tags: Array.isArray(parsed.tags) ? parsed.tags : [],
    originalDataUrl: pngBufferToDataUrl(origBuf),
    renderedDataUrl: pngBufferToDataUrl(rendBuf),
    originalPath,
    renderedPath: existsSync(renderedPath) ? renderedPath : originalPath,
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
  const folder = join(await ensureCapturesDir(), safeId);
  const metaPath = join(folder, 'meta.json');
  const originalPath = join(folder, 'original.png');
  const renderedPath = join(folder, 'rendered.png');

  if (!existsSync(metaPath) || !existsSync(originalPath)) return null;

  const existing = JSON.parse(await readFile(metaPath, 'utf8')) as CaptureMetadata;
  const updated: CaptureMetadata = {
    ...existing,
    title: payload.title.trim() || existing.title,
    tags: payload.tags,
    crop: payload.crop,
    annotations: payload.annotations,
    frameStyle: payload.frameStyle,
    evidenceFooter: payload.evidenceFooter ?? existing.evidenceFooter ?? { ...DEFAULT_EVIDENCE_FOOTER },
    updatedAt: new Date().toISOString(),
  };

  const renderedBuf = dataUrlToPngBuffer(payload.renderedDataUrl);
  await Promise.all([
    writeFile(metaPath, JSON.stringify(updated, null, 2), 'utf8'),
    writeFile(renderedPath, renderedBuf),
  ]);

  const origBuf = await readFile(originalPath);
  return {
    ...updated,
    originalDataUrl: pngBufferToDataUrl(origBuf),
    renderedDataUrl: payload.renderedDataUrl,
    originalPath,
    renderedPath,
  };
}

export async function deleteCaptureRecord(id: string): Promise<boolean> {
  const safeId = assertSafeId(id);
  const folder = join(await ensureCapturesDir(), safeId);
  if (!existsSync(folder)) return false;
  await rm(folder, { recursive: true, force: true });
  return true;
}
