import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import bugshotLogo from '../assets/bugshot-logo.jpg';
import type { CaptureListItem, CaptureMode, ShortcutStatus } from '../shared/types';
import {
  IconCopy,
  IconDownload,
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
  onDeleteManyCaptures: (ids: string[]) => void;
  onExportManyCaptures: (ids: string[]) => void;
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
  onDeleteManyCaptures,
  onExportManyCaptures,
  onCaptureRegion,
  onCaptureFullscreen,
  onOpenWindowPicker,
  onImportDroppedFile,
}) => {
  const [query, setQuery] = useState('');
  const [modeFilter, setModeFilter] = useState<'all' | CaptureMode>('all');
  const [dragOver, setDragOver] = useState(false);
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const lastToggledIndexRef = useRef<number | null>(null);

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

  // Prune deleted IDs from selection automatically
  useEffect(() => {
    const validIds = new Set(captures.map((c) => c.id));
    setSelectedIds((prev) => {
      let changed = false;
      const next = new Set<string>();
      for (const id of prev) {
        if (validIds.has(id)) next.add(id);
        else changed = true;
      }
      return changed ? next : prev;
    });
    if (captures.length === 0) {
      setSelectionMode(false);
    }
  }, [captures]);

  const exitSelectionMode = useCallback(() => {
    setSelectionMode(false);
    setSelectedIds(new Set());
    lastToggledIndexRef.current = null;
  }, []);

  const toggleItemSelection = useCallback(
    (id: string, index: number, shiftKey: boolean) => {
      setSelectionMode(true);
      setSelectedIds((prev) => {
        const next = new Set(prev);
        if (shiftKey && lastToggledIndexRef.current !== null) {
          const from = Math.min(lastToggledIndexRef.current, index);
          const to = Math.max(lastToggledIndexRef.current, index);
          for (let i = from; i <= to; i++) {
            const target = filtered[i];
            if (target) next.add(target.id);
          }
        } else if (next.has(id)) {
          next.delete(id);
        } else {
          next.add(id);
        }
        return next;
      });
      lastToggledIndexRef.current = index;
    },
    [filtered],
  );

  const selectedArray = useMemo(() => Array.from(selectedIds), [selectedIds]);
  const allFilteredSelected =
    filtered.length > 0 && filtered.every((item) => selectedIds.has(item.id));

  const toggleSelectAllFiltered = useCallback(() => {
    if (allFilteredSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectionMode(true);
      setSelectedIds(new Set(filtered.map((item) => item.id)));
    }
  }, [allFilteredSelected, filtered]);

  const handleBulkDelete = useCallback(() => {
    if (selectedArray.length === 0) return;
    onDeleteManyCaptures(selectedArray);
    exitSelectionMode();
  }, [selectedArray, onDeleteManyCaptures, exitSelectionMode]);

  const handleBulkExport = useCallback(() => {
    if (selectedArray.length === 0) return;
    onExportManyCaptures(selectedArray);
  }, [selectedArray, onExportManyCaptures]);

  // Keyboard shortcuts for multi-selection (Ctrl+A, Delete, Esc)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      if (e.key === 'Escape' && selectionMode) {
        e.preventDefault();
        exitSelectionMode();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a' && filtered.length > 0) {
        e.preventDefault();
        setSelectionMode(true);
        setSelectedIds(new Set(filtered.map((item) => item.id)));
        return;
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectionMode && selectedArray.length > 0) {
        e.preventDefault();
        handleBulkDelete();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectionMode, filtered, selectedArray, exitSelectionMode, handleBulkDelete]);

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

          {captures.length > 0 && (
            <button
              type="button"
              className={`btn ${selectionMode ? 'btn-primary' : 'btn-secondary'}`}
              style={
                compact
                  ? { height: 28, padding: '0 9px', fontSize: 11.5 }
                  : undefined
              }
              onClick={() => {
                if (selectionMode) {
                  exitSelectionMode();
                } else {
                  setSelectionMode(true);
                }
              }}
              title="Selecionar múltiplos prints (ou use Ctrl+Clique / Shift+Clique)"
            >
              <span>{selectionMode ? 'Cancelar' : 'Selecionar'}</span>
            </button>
          )}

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

      {selectionMode && filtered.length > 0 && (
        <div className={`bulk-action-bar ${compact ? 'bulk-action-bar-compact' : ''}`}>
          <div className="bulk-action-left">
            <span className="bulk-action-count">
              {selectedArray.length === 0
                ? 'Clique para selecionar'
                : `${selectedArray.length} ${
                    selectedArray.length === 1 ? 'selecionado' : 'selecionados'
                  }`}
            </span>
            <button
              type="button"
              className="btn btn-ghost"
              style={{ height: 26, padding: '0 8px', fontSize: 11.5 }}
              onClick={toggleSelectAllFiltered}
            >
              {allFilteredSelected ? 'Limpar' : 'Todos'}
            </button>
          </div>

          <div className="bulk-action-right">
            {selectedArray.length === 1 && (
              <button
                type="button"
                className="btn btn-secondary"
                style={{ height: 26, padding: '0 8px', fontSize: 11.5 }}
                onClick={() => onCopyCapture(selectedArray[0])}
                title="Copiar captura selecionada"
              >
                <IconCopy size={12} />
                {!compact && <span>Copiar</span>}
              </button>
            )}
            <button
              type="button"
              className="btn btn-secondary"
              style={{ height: 26, padding: '0 8px', fontSize: 11.5 }}
              disabled={selectedArray.length === 0}
              onClick={handleBulkExport}
              title="Exportar prints selecionados para uma pasta"
            >
              <IconDownload size={12} />
              <span>Exportar</span>
            </button>
            <button
              type="button"
              className="btn btn-danger"
              style={{ height: 26, padding: '0 8px', fontSize: 11.5 }}
              disabled={selectedArray.length === 0}
              onClick={handleBulkDelete}
              title="Excluir todos os prints selecionados (Delete)"
            >
              <IconTrash size={12} />
              <span>Excluir{selectedArray.length > 0 ? ` (${selectedArray.length})` : ''}</span>
            </button>
          </div>
        </div>
      )}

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
          {filtered.map((item, idx) => {
            const isChecked = selectedIds.has(item.id);
            const isSelected = selectionMode ? isChecked : activeTargetId === item.id;
            return (
              <article
                key={item.id}
                className={`capture-card ${compact ? 'capture-card-compact' : ''} ${isSelected ? 'selected' : ''} ${isChecked ? 'multi-checked' : ''}`}
                onClick={(e) => {
                  if (selectionMode || e.ctrlKey || e.metaKey || e.shiftKey) {
                    e.preventDefault();
                    toggleItemSelection(item.id, idx, e.shiftKey);
                    return;
                  }
                  if (compact) {
                    onSelectCapture(item.id);
                  } else {
                    onOpenCapture(item.id);
                  }
                }}
                onDoubleClick={() => {
                  if (!selectionMode) {
                    onOpenCapture(item.id);
                  }
                }}
              >
                <div className={`capture-thumb-wrap ${compact ? 'capture-thumb-compact' : ''}`}>
                  <img src={item.thumbnailDataUrl} alt={item.title} className="capture-thumb" />
                  <button
                    type="button"
                    className={`capture-checkbox ${selectionMode ? 'visible' : ''} ${isChecked ? 'checked' : ''}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleItemSelection(item.id, idx, e.shiftKey);
                    }}
                    title={isChecked ? 'Desmarcar' : 'Selecionar print'}
                    aria-label={isChecked ? 'Desmarcar' : 'Selecionar print'}
                  >
                    {isChecked && (
                      <svg width="11" height="11" viewBox="0 0 12 12" fill="none">
                        <path
                          d="M2.5 6.2L5 8.7L9.5 3.5"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    )}
                  </button>
                  {!compact && !selectionMode && (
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
                  {!selectionMode && (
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
                  )}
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
