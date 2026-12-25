import { contextBridge, ipcRenderer } from 'electron';
import type {
  AfterCaptureAction,
  BugShotApi,
  BugShotSettings,
  CaptureDetail,
  ExportOptions,
  OverlaySessionData,
  Rect,
  UpdateState,
} from '../src/shared/types';

const api: BugShotApi = {
  startRegionCapture: () => ipcRenderer.invoke('capture:start-region'),
  captureFullscreen: () => ipcRenderer.invoke('capture:fullscreen'),
  listWindows: () => ipcRenderer.invoke('capture:list-windows'),
  captureWindow: (sourceId: string, windowName: string) =>
    ipcRenderer.invoke('capture:window', { sourceId, windowName }),
  importImageFromDisk: () => ipcRenderer.invoke('capture:import-disk'),
  importImageDataUrl: (dataUrl: string, title: string) =>
    ipcRenderer.invoke('capture:import-data-url', { dataUrl, title }),

  listCaptures: () => ipcRenderer.invoke('workspace:list'),
  getCapture: (id: string) => ipcRenderer.invoke('workspace:get', id),
  saveCaptureEdits: (payload) => ipcRenderer.invoke('workspace:save-edits', payload),
  deleteCapture: (id: string) => ipcRenderer.invoke('workspace:delete', id),
  deleteCaptures: (ids: string[]) => ipcRenderer.invoke('workspace:delete-many', ids),
  exportCapturesToFolder: (ids: string[]) =>
    ipcRenderer.invoke('workspace:export-batch', ids),
  openCapturesFolder: () => ipcRenderer.invoke('workspace:open-folder'),

  copyImageDataUrl: (dataUrl: string) => ipcRenderer.invoke('clipboard:copy-image', dataUrl),
  exportImage: (options: ExportOptions) => ipcRenderer.invoke('export:save-image', options),

  getSettingsState: () => ipcRenderer.invoke('settings:get'),
  updateSettings: (patch: Partial<BugShotSettings>) =>
    ipcRenderer.invoke('settings:update', patch),
  resetSettings: () => ipcRenderer.invoke('settings:reset'),
  pickCapturesFolder: () => ipcRenderer.invoke('settings:pick-folder'),
  setShortcutRecording: (active: boolean) =>
    ipcRenderer.invoke('settings:set-shortcut-recording', active),

  getUpdateState: () => ipcRenderer.invoke('updates:get-state'),
  checkForUpdates: () => ipcRenderer.invoke('updates:check'),
  installUpdateNow: () => ipcRenderer.invoke('updates:install'),

  getShortcuts: () => ipcRenderer.invoke('app:get-shortcuts'),
  setWindowMode: (mode) => ipcRenderer.invoke('window:set-mode', mode),
  windowMinimize: () => ipcRenderer.invoke('window:minimize'),
  windowMaximizeToggle: () => ipcRenderer.invoke('window:maximize-toggle'),
  windowClose: () => ipcRenderer.invoke('window:close'),
  quitApp: () => ipcRenderer.invoke('app:quit'),

  getOverlaySession: () => ipcRenderer.invoke('overlay:get-session'),
  getOverlayDisplayImage: (displayId: number) =>
    ipcRenderer.invoke('overlay:get-display-image', displayId),
  notifyOverlayRendererReady: () => ipcRenderer.send('overlay:renderer-ready'),
  notifyOverlayPainted: (sessionId: number) =>
    ipcRenderer.send('overlay:painted', sessionId),
  completeRegionSelection: (payload: { displayId: number; rect: Rect }) =>
    ipcRenderer.invoke('overlay:complete-region', payload),
  triggerFullscreenFromOverlay: (displayId: number) =>
    ipcRenderer.invoke('overlay:capture-fullscreen', displayId),
  focusOverlayDisplay: (displayId: number) =>
    ipcRenderer.invoke('overlay:focus-display', displayId),
  cancelRegionSelection: () => ipcRenderer.invoke('overlay:cancel'),

  onCaptureCreated: (
    cb: (payload: { capture: CaptureDetail; action: AfterCaptureAction }) => void,
  ) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      payload: { capture: CaptureDetail; action: AfterCaptureAction },
    ) => cb(payload);
    ipcRenderer.on('bugshot:capture-created', listener);
    return () => ipcRenderer.removeListener('bugshot:capture-created', listener);
  },
  onOpenWindowPicker: (cb: () => void) => {
    const listener = () => cb();
    ipcRenderer.on('bugshot:open-window-picker', listener);
    return () => ipcRenderer.removeListener('bugshot:open-window-picker', listener);
  },
  onOpenSettings: (cb: () => void) => {
    const listener = () => cb();
    ipcRenderer.on('bugshot:open-settings', listener);
    return () => ipcRenderer.removeListener('bugshot:open-settings', listener);
  },
  onUpdateState: (cb: (state: UpdateState) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, state: UpdateState) => cb(state);
    ipcRenderer.on('bugshot:update-state', listener);
    return () => ipcRenderer.removeListener('bugshot:update-state', listener);
  },
  onOverlaySessionReady: (cb: (session: OverlaySessionData) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, session: OverlaySessionData) =>
      cb(session);
    ipcRenderer.on('overlay:session-ready', listener);
    return () => ipcRenderer.removeListener('overlay:session-ready', listener);
  },
  onOverlayReset: (cb: () => void) => {
    const listener = () => cb();
    ipcRenderer.on('overlay:reset', listener);
    return () => ipcRenderer.removeListener('overlay:reset', listener);
  },
  onNativeShortcutRecorded: (
    cb: (payload: { accelerator: string | null; cancelled?: boolean }) => void,
  ) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      payload: { accelerator: string | null; cancelled?: boolean },
    ) => cb(payload);
    ipcRenderer.on('bugshot:native-shortcut-recorded', listener);
    return () => ipcRenderer.removeListener('bugshot:native-shortcut-recorded', listener);
  },
};

contextBridge.exposeInMainWorld('bugshot', api);
