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
import { writeFile } from 'node:fs/promises';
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

let mainWindow: BrowserWindow | null = null;
const overlayWindows = new Map<number, BrowserWindow>();
const overlayDisplayByWebContents = new Map<number, number>();
let tray: Tray | null = null;
let isQuitting = false;
let activeCapturedDisplays = new Map<number, CapturedDisplay>();
let activeOverlaySnapshots: OverlayDisplaySnapshot[] = [];
let wasMainWindowVisibleBeforeCapture = false;

const shortcutStatus: ShortcutStatus = {
  region: { accelerator: 'Ctrl+Shift+S', active: false },
  fullscreen: { accelerator: 'Ctrl+Shift+F', active: false },
  window: { accelerator: 'Ctrl+Shift+W', active: false },
  printScreen: { accelerator: 'PrintScreen', active: false },
};

const delay = (ms: number) => new Promise((res) => setTimeout(res, ms));

function formatAcceleratorLabel(acc: string): string {
  return acc
    .replace(/CommandOrControl/g, 'Ctrl')
    .replace(/Control/g, 'Ctrl')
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

function closeAllOverlayWindows() {
  for (const win of overlayWindows.values()) {
    if (!win.isDestroyed()) {
      win.close();
    }
  }
  overlayWindows.clear();
  overlayDisplayByWebContents.clear();
  activeCapturedDisplays.clear();
  activeOverlaySnapshots = [];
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
  if (overlayWindows.size > 0) {
    const first = overlayWindows.values().next().value;
    first?.focus();
    return;
  }

  const settings = loadSettingsSync();
  wasMainWindowVisibleBeforeCapture = Boolean(
    mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible(),
  );
  if (wasMainWindowVisibleBeforeCapture && mainWindow) {
    mainWindow.hide();
    await delay(140);
  }

  if (settings.captureDelaySeconds > 0) {
    await delay(settings.captureDelaySeconds * 1000);
  }

  try {
    const cursor = screen.getCursorScreenPoint();
    const activeDisplay = screen.getDisplayNearestPoint(cursor);
    const capturedList = await captureAllDisplays();

    activeCapturedDisplays = new Map(capturedList.map((c) => [c.display.id, c]));
    activeOverlaySnapshots = capturedList.map((c) => ({
      displayId: c.display.id,
      index: c.index,
      label: c.label,
      isPrimary: c.isPrimary,
      imageDataUrl: c.image.toDataURL(),
      displayWidth: c.display.bounds.width,
      displayHeight: c.display.bounds.height,
      scaleFactor: c.display.scaleFactor,
      imageWidth: c.imageWidth,
      imageHeight: c.imageHeight,
    }));

    for (const captured of capturedList) {
      const { display } = captured;
      const overlay = new BrowserWindow({
        x: display.bounds.x,
        y: display.bounds.y,
        width: display.bounds.width,
        height: display.bounds.height,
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
      overlayWindows.set(display.id, overlay);
      overlayDisplayByWebContents.set(wcId, display.id);

      overlay.on('closed', () => {
        overlayWindows.delete(display.id);
        overlayDisplayByWebContents.delete(wcId);
      });

      const sessionPayload: OverlaySessionData = {
        ownDisplayId: display.id,
        displays: activeOverlaySnapshots,
      };

      overlay.once('ready-to-show', () => {
        overlay.show();
        if (display.id === activeDisplay.id) {
          overlay.focus();
        }
        overlay.webContents.send('overlay:session-ready', sessionPayload);
      });

      if (DEV_SERVER_URL) {
        void overlay.loadURL(`${DEV_SERVER_URL}/overlay.html`);
      } else {
        void overlay.loadFile(join(DIST_DIR, 'overlay.html'));
      }
    }
  } catch (err) {
    console.error('Failed to start region capture:', err);
    closeAllOverlayWindows();
    if (wasMainWindowVisibleBeforeCapture) {
      showAndFocusMainWindow();
    }
  }
}

async function runFullscreenCapture(skipHide = false): Promise<CaptureDetail | null> {
  const settings = loadSettingsSync();
  const wasVisible =
    !skipHide &&
    Boolean(mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible());

  if (wasVisible && mainWindow) {
    mainWindow.hide();
    await delay(140);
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

  const tryRegister = (accelerator: string, handler: () => void): boolean => {
    const trimmed = accelerator.trim();
    if (!trimmed) return false;
    try {
      return globalShortcut.register(trimmed, handler);
    } catch {
      return false;
    }
  };

  shortcutStatus.region = {
    accelerator: formatAcceleratorLabel(shortcuts.region),
    active: tryRegister(shortcuts.region, () => void beginRegionCapture()),
  };
  shortcutStatus.fullscreen = {
    accelerator: formatAcceleratorLabel(shortcuts.fullscreen),
    active: tryRegister(shortcuts.fullscreen, () => void runFullscreenCapture()),
  };
  shortcutStatus.window = {
    accelerator: formatAcceleratorLabel(shortcuts.window),
    active: tryRegister(shortcuts.window, () => {
      showAndFocusMainWindow();
      mainWindow?.webContents.send('bugshot:open-window-picker');
    }),
  };
  shortcutStatus.printScreen = {
    accelerator: 'PrintScreen',
    active: shortcuts.enablePrintScreen
      ? tryRegister('PrintScreen', () => void beginRegionCapture())
      : false,
  };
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
  };
}

function buildSettingsResponse(): SettingsStateResponse {
  return {
    settings: loadSettingsSync(),
    shortcuts: { ...shortcutStatus },
    effectiveCapturesFolder: getCapturesRootDir(),
    isPackaged: app.isPackaged,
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

  // Overlay handlers
  ipcMain.handle('overlay:get-session', async (event): Promise<OverlaySessionData | null> => {
    if (activeOverlaySnapshots.length === 0) return null;
    const ownDisplayId =
      overlayDisplayByWebContents.get(event.sender.id) ?? activeOverlaySnapshots[0].displayId;
    return {
      ownDisplayId,
      displays: activeOverlaySnapshots,
    };
  });

  ipcMain.handle('overlay:focus-display', async (_e, displayId: number) => {
    const target = overlayWindows.get(displayId);
    if (target && !target.isDestroyed()) {
      target.focus();
    }
  });

  ipcMain.handle(
    'overlay:complete-region',
    async (_e, payload: { displayId: number; rect: Rect }) => {
      const captured =
        activeCapturedDisplays.get(payload.displayId) ??
        activeCapturedDisplays.values().next().value;
      closeAllOverlayWindows();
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
    closeAllOverlayWindows();
    if (!captured) {
      await runFullscreenCapture(true);
      return;
    }
    await finalizeCapturedImage(captured.image, 'fullscreen');
  });

  ipcMain.handle('overlay:cancel', async () => {
    closeAllOverlayWindows();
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
    createMainWindow(settings.startMinimizedToTray);
    initAutoUpdater(() => mainWindow);
  });

  app.on('will-quit', () => {
    globalShortcut.unregisterAll();
  });

  app.on('window-all-closed', () => {
    if (isQuitting) {
      app.quit();
    }
  });
}
