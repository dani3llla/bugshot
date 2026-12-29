export type CaptureMode = 'region' | 'fullscreen' | 'window' | 'imported';

export type AnnotationTool =
  | 'select'
  | 'arrow'
  | 'rectangle'
  | 'ellipse'
  | 'highlight'
  | 'step'
  | 'text'
  | 'blur'
  | 'spotlight'
  | 'stamp'
  | 'loupe'
  | 'freehand'
  | 'crop';

export type BlurMode = 'pixelate' | 'blur' | 'redact';

export type StampKind = 'pass' | 'fail' | 'bug' | 'blocked' | 'warning';

export type StampStyle = 'badge' | 'outline';

export type SpotlightEffect = 'dim' | 'blur' | 'dim-blur';

export type SpotlightScope = 'whole' | 'region';

export type QaEnvironment = '' | 'DEV' | 'HML' | 'QA' | 'STG' | 'PRD';

export type LoupeShape = 'circle' | 'rectangle' | 'square' | 'free';

export type BlendMode =
  | 'multiply'
  | 'screen'
  | 'overlay'
  | 'color'
  | 'soft-light'
  | 'difference'
  | 'source-over';

export interface Point {
  x: number;
  y: number;
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface AnnotationBase {
  id: string;
  color: string;
  strokeWidth: number;
  opacity: number;
}

export interface ArrowAnnotation extends AnnotationBase {
  type: 'arrow';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  shadow: boolean;
}

export interface RectangleAnnotation extends AnnotationBase {
  type: 'rectangle';
  x: number;
  y: number;
  width: number;
  height: number;
  fillColor: string | null;
  fillBlendMode?: BlendMode;
  fillOpacity?: number;
  borderRadius: number;
  shadow: boolean;
}

export interface EllipseAnnotation extends AnnotationBase {
  type: 'ellipse';
  x: number;
  y: number;
  width: number;
  height: number;
  fillColor: string | null;
  fillBlendMode?: BlendMode;
  fillOpacity?: number;
  shadow: boolean;
}

export interface HighlightAnnotation extends AnnotationBase {
  type: 'highlight';
  x: number;
  y: number;
  width: number;
  height: number;
  blendMode?: BlendMode;
}

export interface StepAnnotation extends AnnotationBase {
  type: 'step';
  x: number;
  y: number;
  number: number;
  radius: number;
  textColor: string;
  tailX?: number;
  tailY?: number;
}

export interface TextAnnotation extends AnnotationBase {
  type: 'text';
  x: number;
  y: number;
  text: string;
  fontSize: number;
  backgroundColor: string | null;
  textColor: string;
  bold: boolean;
}

export interface BlurAnnotation extends AnnotationBase {
  type: 'blur';
  x: number;
  y: number;
  width: number;
  height: number;
  mode: BlurMode;
  strength: number;
  borderRadius?: number;
}

export interface SpotlightAnnotation extends AnnotationBase {
  type: 'spotlight';
  x: number;
  y: number;
  width: number;
  height: number;
  effect?: SpotlightEffect;
  scope?: SpotlightScope;
  scopeRegion?: Rect;
  showOuterBorder?: boolean;
  outerBorderColor?: string;
  dimOpacity: number;
  blurStrength?: number;
  borderRadius: number;
}

export interface StampAnnotation extends AnnotationBase {
  type: 'stamp';
  x: number;
  y: number;
  kind: StampKind;
  label: string;
  scale: number;
  rotation: number;
  style: StampStyle;
}

export interface LoupeAnnotation extends AnnotationBase {
  type: 'loupe';
  x: number;
  y: number;
  width: number;
  height: number;
  shape: LoupeShape;
  zoom: number;
  borderRadius: number;
  shadow: boolean;
  showPointer: boolean;
  pointerX: number;
  pointerY: number;
}

export interface FreehandAnnotation extends AnnotationBase {
  type: 'freehand';
  points: Point[];
}

export type Annotation =
  | ArrowAnnotation
  | RectangleAnnotation
  | EllipseAnnotation
  | HighlightAnnotation
  | StepAnnotation
  | TextAnnotation
  | BlurAnnotation
  | SpotlightAnnotation
  | StampAnnotation
  | LoupeAnnotation
  | FreehandAnnotation;

export type FrameBackgroundKind = 'none' | 'solid' | 'gradient';

export type FrameShadowKind = 'none' | 'soft' | 'deep';

export interface FrameStyle {
  enabled: boolean;
  padding: number;
  borderRadius: number;
  shadow: FrameShadowKind;
  borderColor: string | null;
  backgroundKind: FrameBackgroundKind;
  backgroundColor: string;
  gradientId: string;
}

export const DEFAULT_FRAME_STYLE: FrameStyle = {
  enabled: false,
  padding: 40,
  borderRadius: 14,
  shadow: 'deep',
  borderColor: 'rgba(255,255,255,0.14)',
  backgroundKind: 'gradient',
  backgroundColor: '#18181b',
  gradientId: 'midnight-indigo',
};

export interface EvidenceFooter {
  enabled: boolean;
  ticketId: string;
  environment: QaEnvironment;
  status: StampKind | '';
  showTimestamp: boolean;
  timestampText: string;
  customNote: string;
  theme: 'dark' | 'light';
}

export const DEFAULT_EVIDENCE_FOOTER: EvidenceFooter = {
  enabled: false,
  ticketId: '',
  environment: 'HML',
  status: '',
  showTimestamp: true,
  timestampText: '',
  customNote: '',
  theme: 'dark',
};

export interface CaptureMetadata {
  id: string;
  title: string;
  fileName?: string;
  mode: CaptureMode;
  createdAt: string;
  updatedAt: string;
  width: number;
  height: number;
  tags: string[];
  crop: Rect | null;
  annotations: Annotation[];
  frameStyle: FrameStyle;
  evidenceFooter?: EvidenceFooter;
}

export interface CaptureListItem extends CaptureMetadata {
  thumbnailDataUrl: string;
  originalPath: string;
  renderedPath: string;
}

export interface CaptureDetail extends CaptureMetadata {
  originalDataUrl: string;
  renderedDataUrl: string;
  originalPath: string;
  renderedPath: string;
}

export interface WindowSourceInfo {
  id: string;
  name: string;
  thumbnailDataUrl: string;
  appIconDataUrl: string | null;
}

export interface OverlaySuggestedWindow {
  bounds: Rect;
  panes: Rect[];
}

export interface OverlayDisplaySnapshot {
  displayId: number;
  index: number;
  label: string;
  isPrimary: boolean;
  displayWidth: number;
  displayHeight: number;
  scaleFactor: number;
  imageWidth: number;
  imageHeight: number;
  workArea?: Rect;
  suggestedWindows?: OverlaySuggestedWindow[];
}

export interface OverlaySessionData {
  sessionId: number;
  ownDisplayId: number;
  ownImageBytes: Uint8Array;
  displays: OverlayDisplaySnapshot[];
}

export interface ShortcutEntryStatus {
  accelerator: string;
  active: boolean;
  viaNativeHook?: boolean;
}

export interface ShortcutStatus {
  region: ShortcutEntryStatus;
  fullscreen: ShortcutEntryStatus;
  window: ShortcutEntryStatus;
  printScreen: ShortcutEntryStatus;
}

export type NativeHookStatus = 'inactive' | 'active' | 'unavailable';

export interface ExportOptions {
  format: 'png' | 'jpeg';
  quality: number;
  dataUrl: string;
  suggestedName: string;
}

export type WindowLayoutMode = 'compact' | 'workspace-full' | 'editor';

export type AfterCaptureAction = 'compact' | 'editor' | 'tray-copy';

export interface BugShotSettings {
  shortcuts: {
    region: string;
    fullscreen: string;
    window: string;
    enablePrintScreen: boolean;
    enableWindowsHook: boolean;
  };
  launchAtStartup: boolean;
  startMinimizedToTray: boolean;
  closeToTray: boolean;
  afterCaptureAction: AfterCaptureAction;
  autoCopyOnCapture: boolean;
  autoCopyOnSave: boolean;
  captureDelaySeconds: 0 | 3 | 5;
  capturesFolder: string;
  defaultExportFormat: 'png' | 'jpeg';
  defaultJpegQuality: number;
  lastSeenVersion: string;
  qaDefaults: {
    enableFooterByDefault: boolean;
    defaultEnvironment: QaEnvironment;
    defaultTicketPrefix: string;
    defaultFooterTheme: 'dark' | 'light';
  };
}

export const DEFAULT_SETTINGS: BugShotSettings = {
  shortcuts: {
    region: 'CommandOrControl+Shift+S',
    fullscreen: 'CommandOrControl+Shift+F',
    window: 'CommandOrControl+Shift+W',
    enablePrintScreen: true,
    enableWindowsHook: false,
  },
  launchAtStartup: false,
  startMinimizedToTray: false,
  closeToTray: true,
  afterCaptureAction: 'compact',
  autoCopyOnCapture: true,
  autoCopyOnSave: true,
  captureDelaySeconds: 0,
  capturesFolder: '',
  defaultExportFormat: 'png',
  defaultJpegQuality: 0.92,
  lastSeenVersion: '',
  qaDefaults: {
    enableFooterByDefault: false,
    defaultEnvironment: 'HML',
    defaultTicketPrefix: '',
    defaultFooterTheme: 'dark',
  },
};

export type UpdateStatus =
  | 'idle'
  | 'checking'
  | 'available'
  | 'downloading'
  | 'downloaded'
  | 'up-to-date'
  | 'error'
  | 'dev';

export interface UpdateState {
  status: UpdateStatus;
  currentVersion: string;
  latestVersion?: string;
  percent?: number;
  message?: string;
}

export interface SettingsStateResponse {
  settings: BugShotSettings;
  shortcuts: ShortcutStatus;
  effectiveCapturesFolder: string;
  isPackaged: boolean;
  appVersion: string;
  windowsHookStatus: NativeHookStatus;
  windowsHookAvailable: boolean;
}

export interface BugShotApi {
  // Captures
  startRegionCapture: () => Promise<void>;
  captureFullscreen: () => Promise<CaptureDetail | null>;
  listWindows: () => Promise<WindowSourceInfo[]>;
  captureWindow: (sourceId: string, windowName: string) => Promise<CaptureDetail | null>;
  importImageFromDisk: () => Promise<CaptureDetail | null>;
  importImageDataUrl: (dataUrl: string, title: string) => Promise<CaptureDetail | null>;

  // Workspace storage
  listCaptures: () => Promise<CaptureListItem[]>;
  getCapture: (id: string) => Promise<CaptureDetail | null>;
  saveCaptureEdits: (payload: {
    id: string;
    title: string;
    tags: string[];
    crop: Rect | null;
    annotations: Annotation[];
    frameStyle: FrameStyle;
    evidenceFooter?: EvidenceFooter;
    renderedDataUrl: string;
  }) => Promise<CaptureDetail | null>;
  deleteCapture: (id: string) => Promise<boolean>;
  deleteCaptures: (ids: string[]) => Promise<number>;
  exportCapturesToFolder: (ids: string[]) => Promise<{ exported: number; folderPath?: string }>;
  openCapturesFolder: () => Promise<void>;

  // Clipboard & Export
  copyImageDataUrl: (dataUrl: string) => Promise<boolean>;
  exportImage: (options: ExportOptions) => Promise<{ saved: boolean; filePath?: string }>;

  // Settings
  getSettingsState: () => Promise<SettingsStateResponse>;
  updateSettings: (patch: Partial<BugShotSettings>) => Promise<SettingsStateResponse>;
  resetSettings: () => Promise<SettingsStateResponse>;
  pickCapturesFolder: () => Promise<string | null>;
  setShortcutRecording: (active: boolean) => Promise<boolean>;

  // Updates
  getUpdateState: () => Promise<UpdateState>;
  checkForUpdates: () => Promise<UpdateState>;
  installUpdateNow: () => Promise<void>;

  // Window & App info
  getShortcuts: () => Promise<ShortcutStatus>;
  setWindowMode: (mode: WindowLayoutMode) => Promise<WindowLayoutMode>;
  windowMinimize: () => Promise<void>;
  windowMaximizeToggle: () => Promise<boolean>;
  windowClose: () => Promise<void>;
  quitApp: () => Promise<void>;

  // Overlay IPC
  getOverlaySession: () => Promise<OverlaySessionData | null>;
  getOverlayDisplayImage: (displayId: number) => Promise<Uint8Array | null>;
  notifyOverlayRendererReady: () => void;
  notifyOverlayPainted: (sessionId: number) => void;
  completeRegionSelection: (payload: { displayId: number; rect: Rect }) => Promise<void>;
  triggerFullscreenFromOverlay: (displayId: number) => Promise<void>;
  focusOverlayDisplay: (displayId: number) => Promise<void>;
  cancelRegionSelection: () => Promise<void>;

  // Push events from main -> renderer
  onCaptureCreated: (
    cb: (payload: { capture: CaptureDetail; action: AfterCaptureAction }) => void,
  ) => () => void;
  onOpenWindowPicker: (cb: () => void) => () => void;
  onOpenSettings: (cb: () => void) => () => void;
  onUpdateState: (cb: (state: UpdateState) => void) => () => void;
  onOverlaySessionReady: (cb: (session: OverlaySessionData) => void) => () => void;
  onOverlayReset: (cb: () => void) => () => void;
  onNativeShortcutRecorded: (
    cb: (payload: { accelerator: string | null; cancelled?: boolean }) => void,
  ) => () => void;
}

declare global {
  interface Window {
    bugshot: BugShotApi;
  }
}
