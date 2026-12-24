import { app, type BrowserWindow } from 'electron';
import { autoUpdater } from 'electron-updater';
import type { UpdateState } from '../src/shared/types';

let currentState: UpdateState = {
  status: app.isPackaged ? 'idle' : 'dev',
  currentVersion: app.getVersion(),
};

let targetWindowGetter: () => BrowserWindow | null = () => null;
let initialized = false;

function broadcast(next: UpdateState) {
  currentState = next;
  const win = targetWindowGetter();
  if (win && !win.isDestroyed()) {
    win.webContents.send('bugshot:update-state', currentState);
  }
}

export function getUpdateState(): UpdateState {
  return currentState;
}

export function initAutoUpdater(getWindow: () => BrowserWindow | null) {
  targetWindowGetter = getWindow;
  if (initialized) return;
  initialized = true;

  if (!app.isPackaged) {
    currentState = {
      status: 'dev',
      currentVersion: app.getVersion(),
      message: 'Atualizações automáticas ficam ativas na versão instalada via Setup .exe.',
    };
    return;
  }

  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;

  autoUpdater.on('checking-for-update', () => {
    broadcast({
      status: 'checking',
      currentVersion: app.getVersion(),
      message: 'Verificando atualizações no GitHub...',
    });
  });

  autoUpdater.on('update-available', (info) => {
    broadcast({
      status: 'available',
      currentVersion: app.getVersion(),
      latestVersion: info.version,
      message: `Versão ${info.version} encontrada. Baixando em segundo plano...`,
    });
  });

  autoUpdater.on('download-progress', (progress) => {
    broadcast({
      status: 'downloading',
      currentVersion: app.getVersion(),
      latestVersion: currentState.latestVersion,
      percent: Math.round(progress.percent),
      message: `Baixando atualização (${Math.round(progress.percent)}%)...`,
    });
  });

  autoUpdater.on('update-downloaded', (info) => {
    broadcast({
      status: 'downloaded',
      currentVersion: app.getVersion(),
      latestVersion: info.version,
      percent: 100,
      message: `BugShot ${info.version} pronto para instalar!`,
    });
  });

  autoUpdater.on('update-not-available', () => {
    broadcast({
      status: 'up-to-date',
      currentVersion: app.getVersion(),
      message: `Você já está na versão mais recente (${app.getVersion()}).`,
    });
  });

  autoUpdater.on('error', (err) => {
    broadcast({
      status: 'error',
      currentVersion: app.getVersion(),
      message: err?.message || 'Não foi possível verificar atualizações agora.',
    });
  });

  // Silent background check 6 seconds after startup
  setTimeout(() => {
    void autoUpdater.checkForUpdates().catch(() => {
      // Ignore silent startup check failures (e.g., offline or repo not yet published)
    });
  }, 6000);
}

export async function checkForUpdatesNow(): Promise<UpdateState> {
  if (!app.isPackaged) {
    return currentState;
  }
  try {
    broadcast({
      status: 'checking',
      currentVersion: app.getVersion(),
      message: 'Verificando atualizações no GitHub...',
    });
    await autoUpdater.checkForUpdates();
  } catch (err) {
    broadcast({
      status: 'error',
      currentVersion: app.getVersion(),
      message:
        err instanceof Error
          ? err.message
          : 'Erro ao consultar atualizações no GitHub.',
    });
  }
  return currentState;
}

export function installUpdateNow(): void {
  if (!app.isPackaged) return;
  autoUpdater.quitAndInstall(false, true);
}
