import React, { useMemo, useState } from 'react';
import bugshotLogo from '../assets/bugshot-logo.jpg';
import type { CaptureListItem, CaptureMode, ShortcutStatus } from '../shared/types';
import {
  IconCopy,
  IconEdit,
  IconFolder,
  IconFullscreen,
  IconRegion,
  IconSearch,
  IconTrash,
  IconWindow,
} from './Icons';

interface WorkspaceViewProps {
  compact: boolean;
  captures: CaptureListItem[];
  selectedId: string | null;
  shortcuts: ShortcutStatus | null;
  onSelectCapture: (id: string) => void;
  onOpenCapture: (id: string) => void;
  onCopyCapture: (id: string) => void;
  onDeleteCapture: (id: string) => void;
  onCaptureRegion: () => void;
  onCaptureFullscreen: () => void;
  onOpenWindowPicker: () => void;
  onImportDroppedFile: (dataUrl: string, name: string) => void;
}

const MODE_LABELS: Record<CaptureMode, string> = {
  region: 'Região',
  fullscreen: 'Tela',
  window: 'Janela',
  imported: 'Importada',
};

function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export const WorkspaceView: React.FC<WorkspaceViewProps> = ({
  compact,
  captures,
  selectedId,
  shortcuts,
  onSelectCapture,
  onOpenCapture,
  onCopyCapture,
  onDeleteCapture,
  onCaptureRegion,
  onCaptureFullscreen,
  onOpenWindowPicker,
  onImportDroppedFile,
}) => {
  const [query, setQuery] = useState('');
  const [modeFilter, setModeFilter] = useState<'all' | CaptureMode>('all');
  const [dragOver, setDragOver] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return captures.filter((item) => {
      if (modeFilter !== 'all' && item.mode !== modeFilter) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.tags.some((t) => t.toLowerCase().includes(q)) ||
        MODE_LABELS[item.mode].toLowerCase().includes(q)
      );
    });
  }, [captures, query, modeFilter]);

  const activeTargetId = useMemo(() => {
    if (selectedId && filtered.some((c) => c.id === selectedId)) return selectedId;
    return filtered[0]?.id ?? null;
  }, [selectedId, filtered]);

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (!file || !file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onImportDroppedFile(reader.result, file.name.replace(/\.[^.]+$/, ''));
      }
    };
    reader.readAsDataURL(file);
  };

  return (
    <section
      className={`workspace ${compact ? 'workspace-compact' : ''} ${dragOver ? 'drag-over' : ''}`}
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={handleDrop}
    >
      <div className="workspace-header">
        <div className="workspace-title-group">
          <h1 className="workspace-title">{compact ? 'Capturas' : 'Workspace'}</h1>
          <span className="workspace-count">
            {filtered.length} {filtered.length === 1 ? 'print' : 'prints'}
          </span>
        </div>

        <div className="workspace-controls">
          <div className="search-box">
            <IconSearch />
            <input
              type="text"
              className={`search-input ${compact ? 'search-input-compact' : ''}`}
              placeholder="Buscar..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>

          {!compact && (
            <>
              <div className="filter-pills">
                {(['all', 'region', 'fullscreen', 'window', 'imported'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    className={`filter-pill ${modeFilter === m ? 'active' : ''}`}
                    onClick={() => setModeFilter(m)}
                  >
                    {m === 'all' ? 'Todas' : MODE_LABELS[m]}
                  </button>
                ))}
              </div>

              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => void window.bugshot.openCapturesFolder()}
                title="Abrir pasta local no Explorer"
              >
                <IconFolder />
                <span>Pasta</span>
              </button>
            </>
          )}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className={`empty-state ${compact ? 'empty-state-compact' : ''}`}>
          <img
            src={bugshotLogo}
            alt="BugShot"
            className={compact ? 'empty-logo-img-compact' : 'empty-logo-img'}
          />
          <h2 className="empty-title" style={{ fontSize: compact ? 15 : 18 }}>
            {captures.length === 0
              ? 'Pronto para capturar no BugShot'
              : 'Nenhuma captura encontrada'}
          </h2>
          {!compact && (
            <p className="empty-desc">
              {captures.length === 0
                ? 'Capture uma região, janela ou tela inteira — ou arraste uma imagem PNG/JPG aqui para anotar com setas, lupa, passos numerados e moldura moderna.'
                : 'Tente limpar a busca ou selecionar outro filtro de tipo.'}
            </p>
          )}
          {captures.length === 0 && (
            <>
              <button type="button" className="btn btn-primary" onClick={onCaptureRegion}>
                <IconRegion />
                <span>Capturar Região</span>
              </button>
              <div className="shortcut-grid">
                <div className="shortcut-item">
                  <span>Região</span>
                  <kbd>{shortcuts?.region.accelerator ?? 'Ctrl+Shift+S'}</kbd>
                </div>
                <div className="shortcut-item">
                  <span>Tela</span>
                  <kbd>{shortcuts?.fullscreen.accelerator ?? 'Ctrl+Shift+F'}</kbd>
                </div>
              </div>
            </>
          )}
        </div>
      ) : (
        <div className={`capture-grid ${compact ? 'capture-grid-compact' : ''}`}>
          {filtered.map((item) => {
            const isSelected = activeTargetId === item.id;
            return (
              <article
                key={item.id}
                className={`capture-card ${compact ? 'capture-card-compact' : ''} ${isSelected ? 'selected' : ''}`}
                onClick={() => {
                  if (compact) {
                    onSelectCapture(item.id);
                  } else {
                    onOpenCapture(item.id);
                  }
                }}
                onDoubleClick={() => onOpenCapture(item.id)}
              >
                <div className={`capture-thumb-wrap ${compact ? 'capture-thumb-compact' : ''}`}>
                  <img src={item.thumbnailDataUrl} alt={item.title} className="capture-thumb" />
                  {!compact && (
                    <span className="capture-badge">{MODE_LABELS[item.mode]}</span>
                  )}
                  {item.annotations.length > 0 && (
                    <span className="capture-ann-badge">
                      {compact
                        ? item.annotations.length
                        : `${item.annotations.length} ${
                            item.annotations.length === 1 ? 'anotação' : 'anotações'
                          }`}
                    </span>
                  )}
                  <div
                    className="capture-hover-actions"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      className="btn btn-primary"
                      style={{
                        height: compact ? 24 : 28,
                        padding: compact ? '0 7px' : '0 10px',
                        fontSize: 11.5,
                      }}
                      onClick={() => onOpenCapture(item.id)}
                      title="Editar captura"
                    >
                      <IconEdit size={12} />
                      {!compact && <span>Editar</span>}
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      style={{
                        height: compact ? 24 : 28,
                        padding: compact ? '0 7px' : '0 9px',
                        fontSize: 11.5,
                      }}
                      onClick={() => onCopyCapture(item.id)}
                      title="Copiar imagem"
                    >
                      <IconCopy size={12} />
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger"
                      style={{
                        height: compact ? 24 : 28,
                        padding: compact ? '0 7px' : '0 9px',
                        fontSize: 11.5,
                      }}
                      onClick={() => onDeleteCapture(item.id)}
                      title="Excluir captura"
                    >
                      <IconTrash size={12} />
                    </button>
                  </div>
                </div>
                <div className={`capture-meta ${compact ? 'capture-meta-compact' : ''}`}>
                  <div className="capture-title" title={item.title}>
                    {item.title}
                  </div>
                  {!compact && (
                    <div className="capture-sub">
                      <span>
                        {item.width} × {item.height}
                      </span>
                      <span>{formatDate(item.createdAt)}</span>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Screenpresso-style Compact Bottom Action Bar */}
      {compact && (
        <div className="compact-dock">
          <button
            type="button"
            className="compact-dock-btn primary"
            onClick={onCaptureRegion}
            title="Capturar Região (Ctrl+Shift+S)"
          >
            <span className="compact-dock-icon">
              <IconRegion size={16} />
            </span>
            <span>Região</span>
          </button>
          <button
            type="button"
            className="compact-dock-btn"
            onClick={onCaptureFullscreen}
            title="Capturar Tela Inteira (Ctrl+Shift+F)"
          >
            <span className="compact-dock-icon">
              <IconFullscreen size={16} />
            </span>
            <span>Tela</span>
          </button>
          <button
            type="button"
            className="compact-dock-btn"
            onClick={onOpenWindowPicker}
            title="Capturar Janela (Ctrl+Shift+W)"
          >
            <span className="compact-dock-icon">
              <IconWindow size={16} />
            </span>
            <span>Janela</span>
          </button>
          <button
            type="button"
            className="compact-dock-btn accent"
            disabled={!activeTargetId}
            onClick={() => activeTargetId && onOpenCapture(activeTargetId)}
            title="Abrir print selecionado no Editor (ou clique duplo)"
          >
            <span className="compact-dock-icon">
              <IconEdit size={16} />
            </span>
            <span>Editar</span>
          </button>
          <button
            type="button"
            className="compact-dock-btn"
            disabled={!activeTargetId}
            onClick={() => activeTargetId && onCopyCapture(activeTargetId)}
            title="Copiar print selecionado"
          >
            <span className="compact-dock-icon">
              <IconCopy size={16} />
            </span>
            <span>Copiar</span>
          </button>
        </div>
      )}
    </section>
  );
};
