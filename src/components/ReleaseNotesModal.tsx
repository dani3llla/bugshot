import React, { useEffect } from 'react';
import bugshotLogo from '../assets/bugshot-logo.jpg';
import { getReleaseNotesForVersion } from '../shared/releaseNotes';
import { IconClose } from './Icons';

interface ReleaseNotesModalProps {
  version: string;
  onClose: () => void;
}

export const ReleaseNotesModal: React.FC<ReleaseNotesModalProps> = ({
  version,
  onClose,
}) => {
  const notes = getReleaseNotesForVersion(version);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Enter') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-panel release-notes-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header release-notes-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 11 }}>
            <img src={bugshotLogo} alt="BugShot" className="release-notes-logo" />
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <h2 style={{ fontSize: 15, fontWeight: 700 }}>
                  Novidades do BugShot
                </h2>
                <span className="release-version-pill">v{notes.version}</span>
              </div>
              <p style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 2 }}>
                {notes.headline}
              </p>
            </div>
          </div>
          <button
            type="button"
            className="btn-icon"
            onClick={onClose}
            title="Fechar (Esc)"
          >
            <IconClose />
          </button>
        </div>

        <div className="release-notes-body">
          {notes.sections.map((sec) => (
            <div key={sec.title} className="release-section">
              <h3 className="release-section-title">{sec.title}</h3>
              <ul className="release-list">
                {sec.items.map((item, idx) => (
                  <li key={idx} className="release-list-item">
                    <span className="release-bullet" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="release-notes-footer">
          <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
            Esta janela aparece apenas uma vez após cada atualização
          </span>
          <button
            type="button"
            className="btn btn-primary"
            style={{ height: 32, padding: '0 16px' }}
            onClick={onClose}
          >
            Entendi, vamos lá!
          </button>
        </div>
      </div>
    </div>
  );
};
