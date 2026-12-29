import {
  app,
  BrowserWindow,
  clipboard,
  dialog,
  globalShortcut,
  ipcMain,
  Menu,
  nativeImage,
  screen,
  shell,
  Tray,
} from 'electron';
import { copyFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { basename, extname, join } from 'node:path';
import type {
  BugShotSettings,
  CaptureDetail,
  ExportOptions,
  OverlayDisplaySnapshot,
  OverlaySessionData,
  Rect,
  SettingsStateResponse,
  ShortcutStatus,
  WindowLayoutMode,
} from '../src/shared/types';
import {
  captureActiveDisplay,
  captureAllDisplays,
  captureWindowById,
  cropCapturedDisplay,
  listCapturableWindows,
  type CapturedDisplay,
} from './capture';
import { WindowsNativeHotkeyManager } from './nativeHotkey';
import { fetchRawRegionsSnapshot, resolveRegionsForDisplays } from './regions';
import { loadSettingsSync, resetAllSettings, saveSettings } from './settings';
import {
  createCaptureRecord,
  dataUrlToPngBuffer,
  deleteCaptureRecord,
  ensureCapturesDir,
  getCaptureRecord,
  getCapturesRootDir,
  listCaptureRecords,
  updateCaptureRecord,
} from './storage';
import { createBugShotIcon } from './trayIcon';
import {
  checkForUpdatesNow,
  getUpdateState,
  initAutoUpdater,
  installUpdateNow,
} from './updater';

const DEV_SERVER_URL = process.env.VITE_DEV_SERVER_URL;
const PRELOAD_PATH = join(__dirname, 'preload.cjs');
const DIST_DIR = join(__dirname, '..', 'dist');

interface OverlayPoolEntry {
  displayId: number;
  win: BrowserWindow;
  webContentsId: number;
  ready: boolean;
  readyPromise: Promise<void>;
  resolveReady: () => void;
}

let mainWindow: BrowserWindow | null = null;
const overlayPool = new Map<number, OverlayPoolEntry>();
const overlayDisplayByWebContents = new Map<number, number>();
let tray: Tray | null = null;
let isQuitting = false;
let isRebuildingOverlayPool = false;
let isRegionCaptureActive = false;
let isPreparingRegionCapture = false;
let activeSessionId = 0;
let activeCapturedDisplays = new Map<number, CapturedDisplay>();
let activeOverlaySnapshots: OverlayDisplaySnapshot[] = [];
const activeOverlayPreviewCache = new Map<number, Uint8Array>();
const pendingOverlayShowCallbacks = new Map<number, () => void>();
let displaySyncTimer: NodeJS.Timeout | null = null;
let wasMainWindowVisibleBeforeCapture = false;

const shortcutStatus: ShortcutStatus = {
  region: { accelerator: 'Ctrl+Shift+S', active: false, viaNativeHook: false },
  fullscreen: { accelerator: 'Ctrl+Shift+F', active: false, viaNativeHook: false },
  window: { accelerator: 'Ctrl+Shift+W', active: false, viaNativeHook: false },
  printScreen: { accelerator: 'PrintScreen', active: false, viaNativeHook: false },
};

const nativeHotkeyManager = new WindowsNativeHotkeyManager({
  onTrigger: (id) => {
    if (id === 'region' || id === 'printScreen') {
      void beginRegionCapture();
    } else if (id === 'fullscreen') {
      void runFullscreenCapture();
    } else if (id === 'window') {
      showAndFocusMainWindow();
      mainWindow?.webContents.send('bugshot:open-window-picker');
    }
  },
  onRecorded: (accelerator) => {
    mainWindow?.webContents.send('bugshot:native-shortcut-recorded', { accelerator });
  },
  onRecordCancel: () => {
    mainWindow?.webContents.send('bugshot:native-shortcut-recorded', {
      accelerator: null,
      cancelled: true,
    });
  },
});

const delay = (ms: number) => new Promise((res) => setTimeout(res, ms));

function formatAcceleratorLabel(acc: string): string {
  return acc
    .replace(/CommandOrControl/g, 'Ctrl')
    .replace(/Control/g, 'Ctrl')
    .replace(/Super/g, 'Win')
    .trim();
}

const COMPACT_WIDTH = 540;
const COMPACT_HEIGHT = 480;
const COMPACT_MARGIN = 12;

function getCompactBounds(): { x: number; y: number; width: number; height: number } {
  const primary = screen.getPrimaryDisplay();
  const wa = primary.workArea;
  const width = Math.min(COMPACT_WIDTH, wa.width - COMPACT_MARGIN * 2);
  const height = Math.min(COMPACT_HEIGHT, wa.height - COMPACT_MARGIN * 2);
  return {
    x: wa.x + wa.width - width - COMPACT_MARGIN,
    y: wa.y + wa.height - height - COMPACT_MARGIN,
    width,
    height,
  };
}

function applyWindowMode(mode: WindowLayoutMode): WindowLayoutMode {
  if (!mainWindow || mainWindow.isDestroyed()) return mode;

  if (mode === 'compact') {
    if (mainWindow.isMaximized()) mainWindow.unmaximize();
    mainWindow.setMinimumSize(440, 380);
    mainWindow.setBounds(getCompactBounds(), false);
    mainWindow.setAlwaysOnTop(false);
    return mode;
  }

  if (mode === 'workspace-full') {
    mainWindow.setMinimumSize(440, 380);
    mainWindow.setAlwaysOnTop(false);
    mainWindow.maximize();
    return mode;
  }

  mainWindow.setAlwaysOnTop(false);
  mainWindow.setMinimumSize(920, 620);
  const primary = screen.getPrimaryDisplay();
  const wa = primary.workArea;
  const targetW = Math.min(1340, wa.width - 48);
  const targetH = Math.min(860, wa.height - 48);
  if (mainWindow.isMaximized()) mainWindow.unmaximize();
  mainWindow.setBounds(
    {
      x: Math.round(wa.x + (wa.width - targetW) / 2),
      y: Math.round(wa.y + (wa.height - targetH) / 2),
      width: targetW,
      height: targetH,
    },
    false,
  );
  return mode;
}

function showAndFocusMainWindow(targetMode?: WindowLayoutMode) {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createMainWindow(false);
  }
  if (!mainWindow) return;
  if (targetMode) {
    applyWindowMode(targetMode);
  }
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function createMainWindow(startHidden = false): BrowserWindow {
  const icon = createBugShotIcon(256);
  const compact = getCompactBounds();
  const win = new BrowserWindow({
    x: compact.x,
    y: compact.y,
    width: compact.width,
    height: compact.height,
    minWidth: 440,
    minHeight: 380,
    frame: false,
    backgroundColor: '#0b0d12',
    icon,
    title: 'BugShot',
    show: false,
    webPreferences: {
      preload: PRELOAD_PATH,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  win.once('ready-to-show', () => {
    if (!startHidden) {
      win.show();
    }
  });

  win.on('close', (event) => {
    const settings = loadSettingsSync();
    if (!isQuitting && settings.closeToTray) {
      event.preventDefault();
      win.hide();
    } else {
      isQuitting = true;
      destroyAllOverlayWindows();
    }
  });

  if (DEV_SERVER_URL) {
    void win.loadURL(DEV_SERVER_URL);
  } else {
    void win.loadFile(join(DIST_DIR, 'index.html'));
  }

  mainWindow = win;
  return win;
}

function createPooledOverlayWindow(display: Electron.Display): OverlayPoolEntry {
  const overlay = new BrowserWindow({
    x: display.bounds.x,
    y: display.bounds.y,
    width: display.bounds.width,
    height: display.bounds.height,
    title: 'BugShot — Captura',
    frame: false,
    transparent: false,
    backgroundColor: '#000000',
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    enableLargerThanScreen: true,
    show: false,
    webPreferences: {
      preload: PRELOAD_PATH,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  overlay.setAlwaysOnTop(true, 'screen-saver');
  overlay.setBounds(display.bounds);

  const wcId = overlay.webContents.id;
  let resolveReady!: () => void;
  const readyPromise = new Promise<void>((resolve) => {
    resolveReady = resolve;
  });

  const entry: OverlayPoolEntry = {
    displayId: display.id,
    win: overlay,
    webContentsId: wcId,
    ready: false,
    readyPromise,
    resolveReady: () => {
      if (!entry.ready) {
        entry.ready = true;
        resolveReady();
      }
    },
  };

  overlay.on('close', (event) => {
    if (!isQuitting && !isRebuildingOverlayPool) {
      event.preventDefault();
      hideAllOverlayWindows();
    }
  });

  overlay.on('closed', () => {
    if (overlayPool.get(display.id) === entry) {
      overlayPool.delete(display.id);
    }
    overlayDisplayByWebContents.delete(wcId);
    entry.resolveReady();
  });

  // Fallback in case renderer-ready fires before or doesn't fire during load failure
  overlay.webContents.once('did-finish-load', () => {
    setTimeout(() => entry.resolveReady(), 250);
  });

  overlayPool.set(display.id, entry);
  overlayDisplayByWebContents.set(wcId, display.id);

  if (DEV_SERVER_URL) {
    void overlay.loadURL(`${DEV_SERVER_URL}/overlay.html`);
  } else {
    void overlay.loadFile(join(DIST_DIR, 'overlay.html'));
  }

  return entry;
}

function ensureOverlayPool(targetDisplays?: Electron.Display[]): OverlayPoolEntry[] {
  const displays = targetDisplays ?? screen.getAllDisplays();
  const activeIds = new Set(displays.map((d) => d.id));

  // Remove stale pooled windows for disconnected monitors
  isRebuildingOverlayPool = true;
  try {
    for (const [displayId, entry] of overlayPool.entries()) {
      if (!activeIds.has(displayId) || entry.win.isDestroyed()) {
        if (!entry.win.isDestroyed()) {
          entry.win.destroy();
        }
        overlayPool.delete(displayId);
        overlayDisplayByWebContents.delete(entry.webContentsId);
      }
    }
  } finally {
    isRebuildingOverlayPool = false;
  }

  const entries: OverlayPoolEntry[] = [];
  for (const display of displays) {
    let entry = overlayPool.get(display.id);
    if (!entry || entry.win.isDestroyed()) {
      entry = createPooledOverlayWindow(display);
    } else {
      entry.win.setBounds(display.bounds);
    }
    entries.push(entry);
  }
  return entries;
}

function scheduleOverlayPoolSync() {
  if (isQuitting) return;
  if (displaySyncTimer) clearTimeout(displaySyncTimer);
  displaySyncTimer = setTimeout(() => {
    displaySyncTimer = null;
    if (isQuitting) return;
    if (isRegionCaptureActive) {
      hideAllOverlayWindows();
      if (wasMainWindowVisibleBeforeCapture) {
        showAndFocusMainWindow();
      }
    }
    ensureOverlayPool();
  }, 250);
}

function hideAllOverlayWindows() {
  isRegionCaptureActive = false;
  pendingOverlayShowCallbacks.clear();

  for (const entry of overlayPool.values()) {
    if (!entry.win.isDestroyed()) {
      if (entry.win.isVisible()) {
        entry.win.hide();
      }
      if (entry.ready) {
        entry.win.webContents.send('overlay:reset');
      }
    }
  }

  activeCapturedDisplays.clear();
  activeOverlayPreviewCache.clear();
  activeOverlaySnapshots = [];
}

function destroyAllOverlayWindows() {
  isRebuildingOverlayPool = true;
  isRegionCaptureActive = false;
  pendingOverlayShowCallbacks.clear();
  try {
    for (const entry of overlayPool.values()) {
      if (!entry.win.isDestroyed()) {
        entry.win.destroy();
      }
    }
    overlayPool.clear();
    overlayDisplayByWebContents.clear();
  } finally {
    isRebuildingOverlayPool = false;
  }
  activeCapturedDisplays.clear();
  activeOverlayPreviewCache.clear();
  activeOverlaySnapshots = [];
}

function getPreviewJpegBytes(displayId: number): Uint8Array | null {
  const cached = activeOverlayPreviewCache.get(displayId);
  if (cached) return cached;
  const captured = activeCapturedDisplays.get(displayId);
  if (!captured) return null;
  const buf = captured.image.toJPEG(94);
  const bytes = new Uint8Array(buf);
  activeOverlayPreviewCache.set(displayId, bytes);
  return bytes;
}

async function finalizeCapturedImage(
  image: Electron.NativeImage,
  mode: 'region' | 'fullscreen' | 'window',
  customTitle?: string,
): Promise<CaptureDetail> {
  const settings = loadSettingsSync();
  const record = await createCaptureRecord(image, mode, customTitle);
  if (settings.autoCopyOnCapture) {
    clipboard.writeImage(image);
  }

  const action = settings.afterCaptureAction;
  if (action === 'editor') {
    showAndFocusMainWindow('editor');
  } else if (action === 'compact') {
    showAndFocusMainWindow('compact');
  } else if (action === 'tray-copy' && tray) {
    tray.displayBalloon({
      title: 'BugShot',
      content: settings.autoCopyOnCapture
        ? 'Captura salva e copiada para a área de transferência.'
        : 'Captura salva no Workspace do BugShot.',
    });
  }

  mainWindow?.webContents.send('bugshot:capture-created', {
    capture: record,
    action,
  });
  return record;
}

async function beginRegionCapture() {
  if (isPreparingRegionCapture) return;
  if (isRegionCaptureActive) {
    const cursor = screen.getCursorScreenPoint();
    const activeDisplay = screen.getDisplayNearestPoint(cursor);
    const entry =
      overlayPool.get(activeDisplay.id) ?? overlayPool.values().next().value;
    if (entry && !entry.win.isDestroyed()) {
      entry.win.show();
      entry.win.focus();
    }
    return;
  }

  isPreparingRegionCapture = true;
  const settings = loadSettingsSync();
  wasMainWindowVisibleBeforeCapture = Boolean(
    mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible(),
  );
  if (wasMainWindowVisibleBeforeCapture && mainWindow) {
    mainWindow.hide();
    await delay(60);
  }

  if (settings.captureDelaySeconds > 0) {
    await delay(settings.captureDelaySeconds * 1000);
  }

  try {
    const cursor = screen.getCursorScreenPoint();
    const activeDisplay = screen.getDisplayNearestPoint(cursor);
    // Run Windows region detection in parallel with screen capture (zero extra latency!)
    const rawRegionsPromise = fetchRawRegionsSnapshot();
    const capturedList = await captureAllDisplays();

    const poolEntries = ensureOverlayPool(capturedList.map((c) => c.display));
    const [regionHintsMap] = await Promise.all([
      resolveRegionsForDisplays(rawRegionsPromise, capturedList),
      ...poolEntries.map((entry) => entry.readyPromise),
    ]);

    const sessionId = ++activeSessionId;
    activeCapturedDisplays = new Map(capturedList.map((c) => [c.display.id, c]));
    activeOverlayPreviewCache.clear();
    activeOverlaySnapshots = capturedList.map((c) => {
      const hints = regionHintsMap.get(c.display.id);
      return {
        displayId: c.display.id,
        index: c.index,
        label: c.label,
        isPrimary: c.isPrimary,
        displayWidth: c.display.bounds.width,
        displayHeight: c.display.bounds.height,
        scaleFactor: c.display.scaleFactor,
        imageWidth: c.imageWidth,
        imageHeight: c.imageHeight,
        workArea: hints?.workArea,
        suggestedWindows: hints?.suggestedWindows ?? [],
      };
    });

    isRegionCaptureActive = true;
    pendingOverlayShowCallbacks.clear();

    // Prioritize the monitor where the cursor currently is so it appears first
    const orderedCaptures = [...capturedList].sort((a, b) => {
      if (a.display.id === activeDisplay.id) return -1;
      if (b.display.id === activeDisplay.id) return 1;
      return a.index - b.index;
    });

    for (const captured of orderedCaptures) {
      const { display } = captured;
      const entry = overlayPool.get(display.id);
      if (!entry || entry.win.isDestroyed()) continue;

      const ownImageBytes = getPreviewJpegBytes(display.id);
      if (!ownImageBytes) continue;

      const overlay = entry.win;
      const wcId = entry.webContentsId;
      const isActiveMonitor = display.id === activeDisplay.id;

      let shown = false;
      const revealWindow = () => {
        if (shown || !isRegionCaptureActive || activeSessionId !== sessionId) return;
        if (overlay.isDestroyed()) return;
        shown = true;
        pendingOverlayShowCallbacks.delete(wcId);
        overlay.setAlwaysOnTop(true, 'screen-saver');
        overlay.setBounds(display.bounds);
        if (isActiveMonitor) {
          overlay.show();
          overlay.focus();
        } else {
          overlay.showInactive();
        }
      };

      pendingOverlayShowCallbacks.set(wcId, revealWindow);
      // Safety fallback in case paint ACK is delayed
      setTimeout(revealWindow, 120);

      const sessionPayload: OverlaySessionData = {
        sessionId,
        ownDisplayId: display.id,
        ownImageBytes,
        displays: activeOverlaySnapshots,
      };
      overlay.webContents.send('overlay:session-ready', sessionPayload);
    }
  } catch (err) {
    console.error('Failed to start region capture:', err);
    hideAllOverlayWindows();
    if (wasMainWindowVisibleBeforeCapture) {
      showAndFocusMainWindow();
    }
  } finally {
    isPreparingRegionCapture = false;
  }
}

async function runFullscreenCapture(skipHide = false): Promise<CaptureDetail | null> {
  const settings = loadSettingsSync();
  const wasVisible =
    !skipHide &&
    Boolean(mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible());

  if (wasVisible && mainWindow) {
    mainWindow.hide();
    await delay(60);
  }

  if (!skipHide && settings.captureDelaySeconds > 0) {
    await delay(settings.captureDelaySeconds * 1000);
  }

  try {
    const captured = await captureActiveDisplay();
    return await finalizeCapturedImage(captured.image, 'fullscreen');
  } catch (err) {
    console.error('Failed fullscreen capture:', err);
    if (wasVisible) showAndFocusMainWindow();
    return null;
  }
}

function registerShortcuts() {
  globalShortcut.unregisterAll();
  const { shortcuts } = loadSettingsSync();
  const useHook = Boolean(shortcuts.enableWindowsHook);

  const tryRegisterStandard = (accelerator: string, handler: () => void): boolean => {
    const trimmed = accelerator.trim();
    if (!trimmed) return false;
    try {
      return globalShortcut.register(trimmed, handler);
    } catch {
      return false;
    }
  };

  const usesWinModifier = (acc: string) =>
    /(^|\+)(super|meta|win)(\+|$)/i.test(acc.trim());

  const nativeEntries: Record<string, string> = {};

  const registerOne = (
    id: keyof ShortcutStatus,
    accelerator: string,
    handler: () => void,
  ) => {
    const trimmed = accelerator.trim();
    if (!trimmed) {
      shortcutStatus[id] = { accelerator: '', active: false, viaNativeHook: false };
      return;
    }

    // If Windows hook is enabled and shortcut uses Win key, route straight to native hook
    if (useHook && usesWinModifier(trimmed)) {
      nativeEntries[id] = trimmed;
      shortcutStatus[id] = {
        accelerator: formatAcceleratorLabel(trimmed),
        active: false,
        viaNativeHook: false,
      };
      return;
    }

    const stdOk = tryRegisterStandard(trimmed, handler);
    if (stdOk) {
      shortcutStatus[id] = {
        accelerator: formatAcceleratorLabel(trimmed),
        active: true,
        viaNativeHook: false,
      };
      return;
    }

    // Fallback to native hook if enabled (e.g., PrintScreen reserved by Windows 11)
    if (useHook) {
      nativeEntries[id] = trimmed;
    }
    shortcutStatus[id] = {
      accelerator: formatAcceleratorLabel(trimmed),
      active: false,
      viaNativeHook: false,
    };
  };

  registerOne('region', shortcuts.region, () => void beginRegionCapture());
  registerOne('fullscreen', shortcuts.fullscreen, () => void runFullscreenCapture());
  registerOne('window', shortcuts.window, () => {
    showAndFocusMainWindow();
    mainWindow?.webContents.send('bugshot:open-window-picker');
  });

  if (shortcuts.enablePrintScreen) {
    registerOne('printScreen', 'PrintScreen', () => void beginRegionCapture());
  } else {
    shortcutStatus.printScreen = {
      accelerator: 'PrintScreen',
      active: false,
      viaNativeHook: false,
    };
  }

  const hookRegistered = nativeHotkeyManager.syncHotkeys(nativeEntries, useHook);
  for (const id of hookRegistered) {
    const key = id as keyof ShortcutStatus;
    if (shortcutStatus[key]) {
      shortcutStatus[key].active = true;
      shortcutStatus[key].viaNativeHook = true;
    }
  }
}

function refreshTrayMenu() {
  if (!tray) return;
  const settings = loadSettingsSync();
  const loginSettings = app.isPackaged
    ? app.getLoginItemSettings()
    : { openAtLogin: settings.launchAtStartup };

  const menu = Menu.buildFromTemplate([
    {
      label: `Capturar Região (${shortcutStatus.region.accelerator || 'Sem atalho'})`,
      click: () => void beginRegionCapture(),
    },
    {
      label: `Capturar Tela Inteira (${shortcutStatus.fullscreen.accelerator || 'Sem atalho'})`,
      click: () => void runFullscreenCapture(),
    },
    {
      label: `Capturar Janela (${shortcutStatus.window.accelerator || 'Sem atalho'})`,
      click: () => {
        showAndFocusMainWindow();
        mainWindow?.webContents.send('bugshot:open-window-picker');
      },
    },
    { type: 'separator' },
    {
      label: 'Abrir Workspace BugShot',
      click: () => showAndFocusMainWindow(),
    },
    {
      label: 'Configurações...',
      click: () => {
        showAndFocusMainWindow();
        mainWindow?.webContents.send('bugshot:open-settings');
      },
    },
    {
      label: 'Verificar atualizações',
      click: () => {
        showAndFocusMainWindow();
        mainWindow?.webContents.send('bugshot:open-settings');
        void checkForUpdatesNow();
      },
    },
    {
      label: 'Abrir Pasta de Capturas',
      click: async () => {
        const dir = await ensureCapturesDir();
        await shell.openPath(dir);
      },
    },
    ...(app.isPackaged
      ? [
          { type: 'separator' as const },
          {
            label: 'Iniciar com o Windows',
            type: 'checkbox' as const,
            checked: loginSettings.openAtLogin,
            click: async (item: Electron.MenuItem) => {
              app.setLoginItemSettings({ openAtLogin: item.checked });
              await saveSettings({ launchAtStartup: item.checked });
              refreshTrayMenu();
            },
          },
        ]
      : []),
    { type: 'separator' },
    {
      label: 'Sair do BugShot',
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);

  tray.setContextMenu(menu);
}

function setupTray() {
  const trayIcon = createBugShotIcon(32);
  tray = new Tray(trayIcon);
  tray.setToolTip('BugShot — Captura & Anotações');
  refreshTrayMenu();
  tray.on('double-click', () => showAndFocusMainWindow());
}

async function applySettingsLive(settings: BugShotSettings): Promise<SettingsStateResponse> {
  if (app.isPackaged) {
    try {
      app.setLoginItemSettings({ openAtLogin: settings.launchAtStartup });
    } catch {
      // Ignore login item errors on restricted policies
    }
  }
  await ensureCapturesDir();
  registerShortcuts();
  refreshTrayMenu();
  return {
    settings,
    shortcuts: { ...shortcutStatus },
    effectiveCapturesFolder: getCapturesRootDir(),
    isPackaged: app.isPackaged,
    appVersion: app.getVersion(),
    windowsHookStatus: nativeHotkeyManager.getStatus(),
    windowsHookAvailable: nativeHotkeyManager.isAvailable(),
  };
}

function buildSettingsResponse(): SettingsStateResponse {
  return {
    settings: loadSettingsSync(),
    shortcuts: { ...shortcutStatus },
    effectiveCapturesFolder: getCapturesRootDir(),
    isPackaged: app.isPackaged,
    appVersion: app.getVersion(),
    windowsHookStatus: nativeHotkeyManager.getStatus(),
    windowsHookAvailable: nativeHotkeyManager.isAvailable(),
  };
}

function registerIpcHandlers() {
  ipcMain.handle('capture:start-region', async () => {
    await beginRegionCapture();
  });

  ipcMain.handle('capture:fullscreen', async () => {
    return await runFullscreenCapture();
  });

  ipcMain.handle('capture:list-windows', async () => {
    return await listCapturableWindows();
  });

  ipcMain.handle(
    'capture:window',
    async (_e, payload: { sourceId: string; windowName: string }) => {
      const img = await captureWindowById(payload.sourceId);
      if (!img) return null;
      const cleanName = payload.windowName.trim().slice(0, 64);
      return await finalizeCapturedImage(img, 'window', cleanName || undefined);
    },
  );

  ipcMain.handle('capture:import-disk', async () => {
    if (!mainWindow) return null;
    const res = await dialog.showOpenDialog(mainWindow, {
      title: 'Importar imagem para o BugShot',
      properties: ['openFile'],
      filters: [{ name: 'Imagens', extensions: ['png', 'jpg', 'jpeg', 'webp', 'bmp'] }],
    });
    if (res.canceled || res.filePaths.length === 0) return null;
    const filePath = res.filePaths[0];
    const img = nativeImage.createFromPath(filePath);
    if (img.isEmpty()) return null;
    const title = basename(filePath, extname(filePath));
    const record = await createCaptureRecord(img, 'imported', title);
    const action = loadSettingsSync().afterCaptureAction;
    mainWindow.webContents.send('bugshot:capture-created', {
      capture: record,
      action: action === 'tray-copy' ? 'compact' : action,
    });
    return record;
  });

  ipcMain.handle(
    'capture:import-data-url',
    async (_e, payload: { dataUrl: string; title: string }) => {
      const img = nativeImage.createFromDataURL(payload.dataUrl);
      if (img.isEmpty()) return null;
      const record = await createCaptureRecord(img, 'imported', payload.title);
      const action = loadSettingsSync().afterCaptureAction;
      mainWindow?.webContents.send('bugshot:capture-created', {
        capture: record,
        action: action === 'tray-copy' ? 'compact' : action,
      });
      return record;
    },
  );

  ipcMain.handle('workspace:list', async () => listCaptureRecords());
  ipcMain.handle('workspace:get', async (_e, id: string) => getCaptureRecord(id));
  ipcMain.handle('workspace:save-edits', async (_e, payload) =>
    updateCaptureRecord(payload),
  );
  ipcMain.handle('workspace:delete', async (_e, id: string) => deleteCaptureRecord(id));
  ipcMain.handle('workspace:delete-many', async (_e, ids: string[]) => {
    let deleted = 0;
    for (const id of ids) {
      if (await deleteCaptureRecord(id)) {
        deleted += 1;
      }
    }
    return deleted;
  });
  ipcMain.handle('workspace:export-batch', async (_e, ids: string[]) => {
    if (!mainWindow || ids.length === 0) return { exported: 0 };
    const res = await dialog.showOpenDialog(mainWindow, {
      title: `Exportar ${ids.length} ${ids.length === 1 ? 'captura' : 'capturas'} para pasta`,
      properties: ['openDirectory', 'createDirectory'],
    });
    if (res.canceled || res.filePaths.length === 0) return { exported: 0 };

    const targetDir = res.filePaths[0];
    let exported = 0;
    for (const id of ids) {
      const detail = await getCaptureRecord(id);
      if (!detail || !existsSync(detail.renderedPath)) continue;
      const baseName =
        detail.title.replace(/[<>:"/\\|?*]+/g, '_').trim().slice(0, 72) || `bugshot_${id}`;
      let dest = join(targetDir, `${baseName}.png`);
      let suffix = 2;
      while (existsSync(dest)) {
        dest = join(targetDir, `${baseName}_${suffix}.png`);
        suffix += 1;
      }
      await copyFile(detail.renderedPath, dest);
      exported += 1;
    }
    return { exported, folderPath: targetDir };
  });
  ipcMain.handle('workspace:open-folder', async () => {
    const dir = await ensureCapturesDir();
    await shell.openPath(dir);
  });

  ipcMain.handle('clipboard:copy-image', async (_e, dataUrl: string) => {
    const img = nativeImage.createFromDataURL(dataUrl);
    if (img.isEmpty()) return false;
    clipboard.writeImage(img);
    return true;
  });

  ipcMain.handle('export:save-image', async (_e, options: ExportOptions) => {
    if (!mainWindow) return { saved: false };
    const ext = options.format === 'jpeg' ? 'jpg' : 'png';
    const safeName =
      options.suggestedName.replace(/[<>:"/\\|?*]+/g, '_').slice(0, 80) || 'bugshot';
    const res = await dialog.showSaveDialog(mainWindow, {
      title: 'Exportar imagem — BugShot',
      defaultPath: `${safeName}.${ext}`,
      filters:
        options.format === 'jpeg'
          ? [{ name: 'JPEG Image', extensions: ['jpg', 'jpeg'] }]
          : [{ name: 'PNG Image', extensions: ['png'] }],
    });

    if (res.canceled || !res.filePath) return { saved: false };
    const buf = dataUrlToPngBuffer(options.dataUrl);
    await writeFile(res.filePath, buf);
    return { saved: true, filePath: res.filePath };
  });

  // Settings IPC
  ipcMain.handle('settings:get', async () => buildSettingsResponse());
  ipcMain.handle('settings:update', async (_e, patch: Partial<BugShotSettings>) => {
    const updated = await saveSettings(patch);
    return await applySettingsLive(updated);
  });
  ipcMain.handle('settings:reset', async () => {
    const reset = await resetAllSettings();
    return await applySettingsLive(reset);
  });
  ipcMain.handle('settings:pick-folder', async () => {
    if (!mainWindow) return null;
    const res = await dialog.showOpenDialog(mainWindow, {
      title: 'Escolher pasta de capturas do BugShot',
      defaultPath: getCapturesRootDir(),
      properties: ['openDirectory', 'createDirectory'],
    });
    if (res.canceled || res.filePaths.length === 0) return null;
    return res.filePaths[0];
  });
  ipcMain.handle('settings:set-shortcut-recording', async (_e, active: boolean) => {
    const settings = loadSettingsSync();
    return nativeHotkeyManager.setRecording(active, Boolean(settings.shortcuts.enableWindowsHook));
  });

  ipcMain.handle('updates:get-state', async () => getUpdateState());
  ipcMain.handle('updates:check', async () => checkForUpdatesNow());
  ipcMain.handle('updates:install', async () => {
    isQuitting = true;
    installUpdateNow();
  });

  ipcMain.handle('app:get-shortcuts', async () => shortcutStatus);
  ipcMain.handle('window:set-mode', (_e, mode: WindowLayoutMode) => applyWindowMode(mode));
  ipcMain.handle('window:minimize', () => mainWindow?.minimize());
  ipcMain.handle('window:maximize-toggle', () => {
    if (!mainWindow) return false;
    if (mainWindow.isMaximized()) {
      mainWindow.unmaximize();
      return false;
    }
    mainWindow.maximize();
    return true;
  });
  ipcMain.handle('window:close', () => {
    const settings = loadSettingsSync();
    if (settings.closeToTray) {
      mainWindow?.hide();
    } else {
      isQuitting = true;
      app.quit();
    }
  });
  ipcMain.handle('app:quit', () => {
    isQuitting = true;
    app.quit();
  });

  // Overlay lifecycle & IPC handlers
  ipcMain.on('overlay:renderer-ready', (event) => {
    const displayId = overlayDisplayByWebContents.get(event.sender.id);
    if (displayId === undefined) return;
    overlayPool.get(displayId)?.resolveReady();
  });

  ipcMain.on('overlay:painted', (event, sessionId: number) => {
    if (sessionId !== activeSessionId) return;
    const reveal = pendingOverlayShowCallbacks.get(event.sender.id);
    if (reveal) {
      reveal();
    }
  });

  ipcMain.handle('overlay:get-session', async (event): Promise<OverlaySessionData | null> => {
    if (!isRegionCaptureActive || activeOverlaySnapshots.length === 0) return null;
    const ownDisplayId =
      overlayDisplayByWebContents.get(event.sender.id) ?? activeOverlaySnapshots[0].displayId;
    const ownImageBytes = getPreviewJpegBytes(ownDisplayId);
    if (!ownImageBytes) return null;
    return {
      sessionId: activeSessionId,
      ownDisplayId,
      ownImageBytes,
      displays: activeOverlaySnapshots,
    };
  });

  ipcMain.handle('overlay:get-display-image', async (_event, displayId: number) => {
    if (!isRegionCaptureActive) return null;
    return getPreviewJpegBytes(displayId);
  });

  ipcMain.handle('overlay:focus-display', async (_e, displayId: number) => {
    if (!isRegionCaptureActive) return;
    const entry = overlayPool.get(displayId);
    if (entry && !entry.win.isDestroyed() && entry.win.isVisible()) {
      entry.win.focus();
    }
  });

  ipcMain.handle(
    'overlay:complete-region',
    async (_e, payload: { displayId: number; rect: Rect }) => {
      const captured =
        activeCapturedDisplays.get(payload.displayId) ??
        activeCapturedDisplays.values().next().value;
      hideAllOverlayWindows();
      if (!captured || payload.rect.width < 2 || payload.rect.height < 2) {
        if (wasMainWindowVisibleBeforeCapture) showAndFocusMainWindow();
        return;
      }
      const cropped = cropCapturedDisplay(captured, payload.rect);
      await finalizeCapturedImage(cropped, 'region');
    },
  );

  ipcMain.handle('overlay:capture-fullscreen', async (_e, displayId: number) => {
    const captured =
      activeCapturedDisplays.get(displayId) ??
      activeCapturedDisplays.values().next().value;
    hideAllOverlayWindows();
    if (!captured) {
      await runFullscreenCapture(true);
      return;
    }
    await finalizeCapturedImage(captured.image, 'fullscreen');
  });

  ipcMain.handle('overlay:cancel', async () => {
    hideAllOverlayWindows();
    if (wasMainWindowVisibleBeforeCapture) {
      showAndFocusMainWindow();
    }
  });
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    showAndFocusMainWindow();
  });

  app.whenReady().then(async () => {
    const settings = loadSettingsSync();
    await ensureCapturesDir();
    registerIpcHandlers();
    registerShortcuts();
    setupTray();
    const hasUnseenReleaseNotes = settings.lastSeenVersion !== app.getVersion();
    createMainWindow(settings.startMinimizedToTray && !hasUnseenReleaseNotes);
    initAutoUpdater(() => mainWindow);

    // Pre-warm hidden overlay windows shortly after startup so first print is instant
    setTimeout(() => {
      if (!isQuitting) {
        ensureOverlayPool();
      }
    }, 300);

    screen.on('display-added', scheduleOverlayPoolSync);
    screen.on('display-removed', scheduleOverlayPoolSync);
    screen.on('display-metrics-changed', scheduleOverlayPoolSync);
  });

  app.on('before-quit', () => {
    isQuitting = true;
    nativeHotkeyManager.stop();
    destroyAllOverlayWindows();
  });

  app.on('will-quit', () => {
    nativeHotkeyManager.stop();
    globalShortcut.unregisterAll();
  });

  app.on('window-all-closed', () => {
    if (isQuitting) {
      app.quit();
    }
  });
}
