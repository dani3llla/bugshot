import React from 'react';
import bugshotLogo from '../assets/bugshot-logo.jpg';
import type { WindowLayoutMode } from '../shared/types';
import {
  IconClose,
  IconCollapse,
  IconExpand,
  IconFolder,
  IconFullscreen,
  IconImport,
  IconMaximize,
  IconMinimize,
  IconRegion,
  IconSettings,
  IconWindow,
} from './Icons';

interface TitleBarProps {
  windowMode: WindowLayoutMode;
  appVersion: string;
  onGoHome: () => void;
  onToggleWorkspaceExpand: () => void;
  onOpenSettings: () => void;
  onCloseButton: () => void;
  onCaptureRegion: () => void;
  onCaptureFullscreen: () => void;
  onOpenWindowPicker: () => void;
  onImportImage: () => void;
}

export const TitleBar: React.FC<TitleBarProps> = ({
  windowMode,
  appVersion,
  onGoHome,
  onToggleWorkspaceExpand,
  onOpenSettings,
  onCloseButton,
  onCaptureRegion,
  onCaptureFullscreen,
  onOpenWindowPicker,
  onImportImage,
}) => {
  const isCompact = windowMode === 'compact';
  const isFullWorkspace = windowMode === 'workspace-full';

  return (
    <header className={`titlebar ${isCompact ? 'titlebar-compact' : ''}`}>
      <div className="titlebar-left">
        <button type="button" className="brand-chip" onClick={onGoHome} title="BugShot Workspace">
          <img src={bugshotLogo} alt="BugShot" className="brand-logo-img" />
          <span className="brand-name">BugShot</span>
          {!isCompact && <span className="brand-pill">v{appVersion}</span>}
        </button>
      </div>

      {!isCompact && (
        <div className="titlebar-center">
          <button
            type="button"
            className="btn btn-primary"
            onClick={onCaptureRegion}
            title="Capturar Região (Ctrl+Shift+S)"
          >
            <IconRegion />
            <span>Região</span>
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={onCaptureFullscreen}
            title="Capturar Tela Inteira (Ctrl+Shift+F)"
          >
            <IconFullscreen />
            <span>Tela Inteira</span>
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={onOpenWindowPicker}
            title="Capturar Janela (Ctrl+Shift+W)"
          >
            <IconWindow />
            <span>Janela</span>
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={onImportImage}
            title="Importar imagem do disco"
          >
            <IconImport />
            <span>Importar</span>
          </button>
        </div>
      )}

      <div className="titlebar-right">
        {isCompact && (
          <>
            <button
              type="button"
              className="btn-icon no-drag"
              style={{ width: 28, height: 28 }}
              onClick={onImportImage}
              title="Importar imagem do disco"
            >
              <IconImport size={14} />
            </button>
            <button
              type="button"
              className="btn-icon no-drag"
              style={{ width: 28, height: 28 }}
              onClick={() => void window.bugshot.openCapturesFolder()}
              title="Abrir pasta de capturas"
            >
              <IconFolder size={14} />
            </button>
          </>
        )}

        <button
          type="button"
          className="btn-icon no-drag"
          style={{ width: 28, height: 28 }}
          onClick={onOpenSettings}
          title="Configurações (Ctrl+,)"
        >
          <IconSettings size={15} />
        </button>

        {windowMode !== 'editor' && (
          <button
            type="button"
            className="btn btn-secondary no-drag"
            style={{ height: 28, padding: '0 9px', fontSize: 11.5 }}
            onClick={onToggleWorkspaceExpand}
            title={
              isFullWorkspace
                ? 'Voltar para janela compacta no canto direito'
                : 'Expandir Workspace em tela cheia'
            }
          >
            {isFullWorkspace ? <IconCollapse size={13} /> : <IconExpand size={13} />}
            <span>{isFullWorkspace ? 'Compacto' : 'Tela cheia'}</span>
          </button>
        )}

        <div className="win-controls no-drag">
          <button
            type="button"
            className="win-btn"
            onClick={() => void window.bugshot.windowMinimize()}
            title="Minimizar"
          >
            <IconMinimize />
          </button>
          {windowMode === 'editor' && (
            <button
              type="button"
              className="win-btn"
              onClick={() => void window.bugshot.windowMaximizeToggle()}
              title="Maximizar / Restaurar"
            >
              <IconMaximize />
            </button>
          )}
          <button
            type="button"
            className="win-btn win-btn-close"
            onClick={onCloseButton}
            title={
              windowMode === 'editor'
                ? 'Fechar editor e voltar para a aba de prints'
                : 'Ocultar para a bandeja do sistema'
            }
          >
            <IconClose />
          </button>
        </div>
      </div>
    </header>
  );
};
