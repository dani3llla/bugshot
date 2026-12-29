import React, { useCallback, useEffect, useRef, useState } from 'react';
import { EditorView } from './components/EditorView';
import { ReleaseNotesModal } from './components/ReleaseNotesModal';
import { SettingsModal } from './components/SettingsModal';
import { TitleBar } from './components/TitleBar';
import { WindowPickerModal } from './components/WindowPickerModal';
import { WorkspaceView } from './components/WorkspaceView';
import {
  DEFAULT_SETTINGS,
  type BugShotSettings,
  type CaptureDetail,
  type CaptureListItem,
  type SettingsStateResponse,
  type UpdateState,
  type WindowLayoutMode,
  type WindowSourceInfo,
} from './shared/types';

export const App: React.FC = () => {
  const [captures, setCaptures] = useState<CaptureListItem[]>([]);
  const [selectedCaptureId, setSelectedCaptureId] = useState<string | null>(null);
  const [activeCapture, setActiveCapture] = useState<CaptureDetail | null>(null);
  const [editorCloseRequestTick, setEditorCloseRequestTick] = useState(0);
  const [windowMode, setWindowMode] = useState<WindowLayoutMode>('compact');
  const [showWindowPicker, setShowWindowPicker] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showReleaseNotes, setShowReleaseNotes] = useState(false);
  const checkedReleaseNotesRef = useRef(false);
  const [settingsState, setSettingsState] = useState<SettingsStateResponse | null>(null);
  const [updateState, setUpdateState] = useState<UpdateState | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const settings = settingsState?.settings ?? DEFAULT_SETTINGS;
  const shortcuts = settingsState?.shortcuts ?? null;

  const showToast = useCallback((message: string) => {
    setToast(message);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(timer);
  }, [toast]);

  const refreshCaptures = useCallback(async () => {
    const list = await window.bugshot.listCaptures();
    setCaptures(list);
  }, []);

  const refreshSettings = useCallback(async () => {
    const state = await window.bugshot.getSettingsState();
    setSettingsState(state);
  }, []);

  const switchWindowMode = useCallback(async (mode: WindowLayoutMode) => {
    setWindowMode(mode);
    await window.bugshot.setWindowMode(mode);
  }, []);

  useEffect(() => {
    void refreshCaptures();
    void refreshSettings();
    void window.bugshot.getUpdateState().then(setUpdateState);

    const offUpdateState = window.bugshot.onUpdateState((next) => {
      setUpdateState(next);
      if (next.status === 'downloaded' && next.latestVersion) {
        showToast(`BugShot v${next.latestVersion} pronto para instalar!`);
      }
    });

    const offCreated = window.bugshot.onCaptureCreated(({ capture: detail, action }) => {
      setSelectedCaptureId(detail.id);
      void refreshCaptures();
      if (action === 'editor') {
        setActiveCapture(detail);
        setWindowMode('editor');
        showToast('Captura aberta no Editor');
      } else if (action === 'compact') {
        setActiveCapture(null);
        setWindowMode('compact');
        showToast('Print salvo! Clique duplo ou em Editar para anotar');
      }
    });

    const offWindowPicker = window.bugshot.onOpenWindowPicker(() => {
      setShowWindowPicker(true);
    });

    const offOpenSettings = window.bugshot.onOpenSettings(() => {
      void refreshSettings();
      setShowSettings(true);
    });

    const onGlobalKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === ',') {
        e.preventDefault();
        void refreshSettings();
        setShowSettings((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onGlobalKey);

    return () => {
      offUpdateState();
      offCreated();
      offWindowPicker();
      offOpenSettings();
      window.removeEventListener('keydown', onGlobalKey);
    };
  }, [refreshCaptures, refreshSettings, showToast]);

  const handleUpdateSettings = useCallback(
    async (patch: Partial<BugShotSettings>) => {
      const nextState = await window.bugshot.updateSettings(patch);
      setSettingsState(nextState);
      if (patch.capturesFolder !== undefined) {
        await refreshCaptures();
      }
    },
    [refreshCaptures],
  );

  // Show Release Notes automatically once after updating to a new version
  useEffect(() => {
    if (checkedReleaseNotesRef.current || !settingsState) return;
    checkedReleaseNotesRef.current = true;
    const currentVer = settingsState.appVersion;
    if (currentVer && settingsState.settings.lastSeenVersion !== currentVer) {
      setShowReleaseNotes(true);
    }
  }, [settingsState]);

  const handleCloseReleaseNotes = useCallback(() => {
    setShowReleaseNotes(false);
    const currentVer = settingsState?.appVersion;
    if (currentVer && settingsState?.settings.lastSeenVersion !== currentVer) {
      void handleUpdateSettings({ lastSeenVersion: currentVer });
    }
  }, [settingsState, handleUpdateSettings]);

  const handleResetSettings = useCallback(async () => {
    const nextState = await window.bugshot.resetSettings();
    setSettingsState(nextState);
    await refreshCaptures();
  }, [refreshCaptures]);

  const handleOpenCapture = async (id: string) => {
    const detail = await window.bugshot.getCapture(id);
    if (detail) {
      setSelectedCaptureId(detail.id);
      setActiveCapture(detail);
      await switchWindowMode('editor');
    }
  };

  const handleReturnToCompactWorkspace = useCallback(
    async (highlightId?: string, toastMsg?: string) => {
      setActiveCapture(null);
      if (highlightId) setSelectedCaptureId(highlightId);
      await switchWindowMode('compact');
      await refreshCaptures();
      if (toastMsg) showToast(toastMsg);
    },
    [refreshCaptures, showToast, switchWindowMode],
  );

  const handleToggleWorkspaceExpand = async () => {
    const next: WindowLayoutMode = windowMode === 'workspace-full' ? 'compact' : 'workspace-full';
    await switchWindowMode(next);
  };

  const handleCopyCapture = async (id: string) => {
    const detail = await window.bugshot.getCapture(id);
    if (!detail) return;
    const ok = await window.bugshot.copyImageDataUrl(detail.renderedDataUrl);
    if (ok) showToast('Captura copiada para a área de transferência');
  };

  const handleDeleteCapture = async (id: string) => {
    const ok = await window.bugshot.deleteCapture(id);
    if (ok) {
      if (activeCapture?.id === id) {
        await handleReturnToCompactWorkspace();
      } else {
        if (selectedCaptureId === id) setSelectedCaptureId(null);
        await refreshCaptures();
      }
      showToast('Captura removida do Workspace');
    }
  };

  const handleDeleteManyCaptures = async (ids: string[]) => {
    if (ids.length === 0) return;
    const count = await window.bugshot.deleteCaptures(ids);
    if (count > 0) {
      if (selectedCaptureId && ids.includes(selectedCaptureId)) {
        setSelectedCaptureId(null);
      }
      await refreshCaptures();
      showToast(
        count === 1
          ? '1 captura removida do Workspace'
          : `${count} capturas removidas do Workspace`,
      );
    }
  };

  const handleExportManyCaptures = async (ids: string[]) => {
    if (ids.length === 0) return;
    const res = await window.bugshot.exportCapturesToFolder(ids);
    if (res.exported > 0) {
      showToast(
        res.exported === 1
          ? '1 captura exportada com sucesso'
          : `${res.exported} capturas exportadas com sucesso`,
      );
    }
  };

  const handleSelectWindow = async (source: WindowSourceInfo) => {
    setShowWindowPicker(false);
    await window.bugshot.captureWindow(source.id, source.name);
  };

  const handleImportDropped = async (dataUrl: string, name: string) => {
    await window.bugshot.importImageDataUrl(dataUrl, name);
  };

  return (
    <div className="app-shell">
      <TitleBar
        windowMode={windowMode}
        appVersion={settingsState?.appVersion ?? '1.0.3'}
        onGoHome={() => {
          if (activeCapture) {
            setEditorCloseRequestTick((n) => n + 1);
          } else {
            void refreshCaptures();
          }
        }}
        onToggleWorkspaceExpand={() => void handleToggleWorkspaceExpand()}
        onOpenSettings={() => {
          void refreshSettings();
          setShowSettings(true);
        }}
        onCloseButton={() => {
          if (activeCapture) {
            setEditorCloseRequestTick((n) => n + 1);
          } else {
            void window.bugshot.windowClose();
          }
        }}
        onCaptureRegion={() => void window.bugshot.startRegionCapture()}
        onCaptureFullscreen={() => void window.bugshot.captureFullscreen()}
        onOpenWindowPicker={() => setShowWindowPicker(true)}
        onImportImage={() => void window.bugshot.importImageFromDisk()}
      />

      {updateState?.status === 'downloaded' && (
        <div className="update-banner">
          <span>
            Nova versão <strong>v{updateState.latestVersion}</strong> baixada e pronta para instalar.
          </span>
          <button
            type="button"
            className="btn btn-primary"
            style={{ height: 26, fontSize: 11.5 }}
            onClick={() => void window.bugshot.installUpdateNow()}
          >
            Reiniciar e atualizar
          </button>
        </div>
      )}

      <main className="app-main">
        {activeCapture ? (
          <EditorView
            capture={activeCapture}
            settings={settings}
            closeRequestTick={editorCloseRequestTick}
            onBack={() => void handleReturnToCompactWorkspace(activeCapture.id)}
            onSaved={(updated) => {
              setActiveCapture(updated);
              void refreshCaptures();
            }}
            onSavedAndClose={(updated) => {
              void handleReturnToCompactWorkspace(
                updated.id,
                settings.autoCopyOnSave
                  ? 'Salvo no Workspace e copiado para a área de transferência'
                  : 'Salvo no Workspace',
              );
            }}
            onToast={showToast}
          />
        ) : (
          <WorkspaceView
            compact={windowMode === 'compact'}
            captures={captures}
            selectedId={selectedCaptureId}
            shortcuts={shortcuts}
            onSelectCapture={setSelectedCaptureId}
            onOpenCapture={(id) => void handleOpenCapture(id)}
            onCopyCapture={(id) => void handleCopyCapture(id)}
            onDeleteCapture={(id) => void handleDeleteCapture(id)}
            onDeleteManyCaptures={(ids) => void handleDeleteManyCaptures(ids)}
            onExportManyCaptures={(ids) => void handleExportManyCaptures(ids)}
            onCaptureRegion={() => void window.bugshot.startRegionCapture()}
            onCaptureFullscreen={() => void window.bugshot.captureFullscreen()}
            onOpenWindowPicker={() => setShowWindowPicker(true)}
            onImportDroppedFile={(dataUrl, name) => void handleImportDropped(dataUrl, name)}
          />
        )}
      </main>

      {showWindowPicker && (
        <WindowPickerModal
          onClose={() => setShowWindowPicker(false)}
          onSelectWindow={(src) => void handleSelectWindow(src)}
        />
      )}

      {showSettings && settingsState && (
        <SettingsModal
          state={settingsState}
          updateState={updateState}
          onCheckUpdates={async () => {
            const next = await window.bugshot.checkForUpdates();
            setUpdateState(next);
            if (next.message) showToast(next.message);
          }}
          onInstallUpdate={async () => {
            await window.bugshot.installUpdateNow();
          }}
          onOpenReleaseNotes={() => {
            setShowSettings(false);
            setShowReleaseNotes(true);
          }}
          onUpdate={handleUpdateSettings}
          onReset={handleResetSettings}
          onClose={() => setShowSettings(false)}
          onToast={showToast}
        />
      )}

      {showReleaseNotes && (
        <ReleaseNotesModal
          version={settingsState?.appVersion ?? '1.0.3'}
          onClose={handleCloseReleaseNotes}
        />
      )}

      {toast && (
        <div className="toast" role="status">
          <span className="toast-dot" />
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
};
