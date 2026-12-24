import React, { useCallback, useEffect, useState } from 'react';
import type { WindowSourceInfo } from '../shared/types';
import { IconClose, IconRefresh } from './Icons';

interface WindowPickerModalProps {
  onClose: () => void;
  onSelectWindow: (source: WindowSourceInfo) => void;
}

export const WindowPickerModal: React.FC<WindowPickerModalProps> = ({
  onClose,
  onSelectWindow,
}) => {
  const [windows, setWindows] = useState<WindowSourceInfo[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const list = await window.bugshot.listWindows();
      setWindows(list);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2 style={{ fontSize: 15, fontWeight: 700 }}>Capturar Janela</h2>
            <p style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
              Escolha qualquer janela aberta para capturar em alta resolução
            </p>
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            <button type="button" className="btn btn-secondary" onClick={() => void load()}>
              <IconRefresh />
              <span>Atualizar</span>
            </button>
            <button type="button" className="btn-icon" onClick={onClose} title="Fechar">
              <IconClose />
            </button>
          </div>
        </div>

        <div className="modal-body">
          {loading ? (
            <div style={{ gridColumn: '1 / -1', textAlign: 'center', padding: 36, color: 'var(--text-secondary)' }}>
              Carregando janelas abertas...
            </div>
          ) : windows.length === 0 ? (
            <div style={{ gridColumn: '1 / -1', textAlign: 'center', padding: 36, color: 'var(--text-secondary)' }}>
              Nenhuma janela capturável encontrada no momento.
            </div>
          ) : (
            windows.map((win) => (
              <button
                key={win.id}
                type="button"
                className="window-card"
                onClick={() => onSelectWindow(win)}
              >
                <img src={win.thumbnailDataUrl} alt={win.name} className="window-thumb" />
                <div className="window-card-footer">
                  {win.appIconDataUrl && (
                    <img src={win.appIconDataUrl} alt="" className="window-app-icon" />
                  )}
                  <span className="window-name" title={win.name}>
                    {win.name}
                  </span>
                </div>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
