import React, { useEffect, useState } from 'react';
import {
  DEFAULT_SETTINGS,
  type AfterCaptureAction,
  type BugShotSettings,
  type QaEnvironment,
  type SettingsStateResponse,
  type UpdateState,
} from '../shared/types';
import { IconClose, IconFolder, IconSettings } from './Icons';

type SettingsTab = 'shortcuts' | 'system' | 'files-qa';
type ShortcutField = 'region' | 'fullscreen' | 'window';

const ENVIRONMENTS: QaEnvironment[] = ['', 'DEV', 'HML', 'QA', 'STG', 'PRD'];

function formatAccelerator(acc: string): string {
  if (!acc.trim()) return 'Desativado';
  return acc
    .replace(/CommandOrControl/g, 'Ctrl')
    .replace(/Control/g, 'Ctrl')
    .replace(/Super/g, 'Win');
}

function keyEventToElectronAccelerator(e: KeyboardEvent): string | null {
  const ignoredModifiers = ['Control', 'Shift', 'Alt', 'Meta', 'OS'];
  if (ignoredModifiers.includes(e.key)) return null;

  let mainKey: string | null = null;
  if (/^F([1-9]|1[0-2])$/i.test(e.key)) {
    mainKey = e.key.toUpperCase();
  } else if (e.key === 'PrintScreen' || e.code === 'PrintScreen') {
    mainKey = 'PrintScreen';
  } else if (e.code.startsWith('Key') && e.code.length === 4) {
    mainKey = e.code.slice(3).toUpperCase();
  } else if (e.code.startsWith('Digit') && e.code.length === 6) {
    mainKey = e.code.slice(5);
  } else if (
    ['Insert', 'Delete', 'Home', 'End', 'PageUp', 'PageDown', 'Space', 'Tab'].includes(e.key)
  ) {
    mainKey = e.key === ' ' ? 'Space' : e.key;
  } else if (e.key.length === 1 && /[a-zA-Z0-9]/.test(e.key)) {
    mainKey = e.key.toUpperCase();
  }

  if (!mainKey) return null;

  const parts: string[] = [];
  if (e.metaKey) parts.push('Super');
  if (e.ctrlKey) parts.push('CommandOrControl');
  if (e.altKey) parts.push('Alt');
  if (e.shiftKey) parts.push('Shift');

  // Require at least one modifier for regular keys so global typing is never hijacked
  const standaloneAllowed = mainKey === 'PrintScreen' || /^F([1-9]|1[0-2])$/.test(mainKey);
  if (parts.length === 0 && !standaloneAllowed) return null;

  parts.push(mainKey);
  return parts.join('+');
}

interface SettingsModalProps {
  state: SettingsStateResponse;
  updateState: UpdateState | null;
  onCheckUpdates: () => Promise<void>;
  onInstallUpdate: () => Promise<void>;
  onOpenReleaseNotes: () => void;
  onUpdate: (patch: Partial<BugShotSettings>) => Promise<void>;
  onReset: () => Promise<void>;
  onClose: () => void;
  onToast: (msg: string) => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  state,
  updateState,
  onCheckUpdates,
  onInstallUpdate,
  onOpenReleaseNotes,
  onUpdate,
  onReset,
  onClose,
  onToast,
}) => {
  const [tab, setTab] = useState<SettingsTab>('shortcuts');
  const [recordingField, setRecordingField] = useState<ShortcutField | null>(null);
  const {
    settings,
    shortcuts,
    effectiveCapturesFolder,
    isPackaged,
    windowsHookStatus,
    windowsHookAvailable,
  } = state;

  useEffect(() => {
    void window.bugshot.setShortcutRecording(Boolean(recordingField));
    return () => {
      void window.bugshot.setShortcutRecording(false);
    };
  }, [recordingField]);

  useEffect(() => {
    if (!recordingField) return;
    const unsubscribe = window.bugshot.onNativeShortcutRecorded(
      ({ accelerator, cancelled }) => {
        if (cancelled) {
          setRecordingField(null);
          return;
        }
        if (accelerator) {
          const nextShortcuts = { ...settings.shortcuts, [recordingField]: accelerator };
          setRecordingField(null);
          void onUpdate({ shortcuts: nextShortcuts }).then(() =>
            onToast(`Atalho atualizado: ${formatAccelerator(accelerator)}`),
          );
        }
      },
    );
    return unsubscribe;
  }, [recordingField, settings.shortcuts, onUpdate, onToast]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (recordingField) {
        e.preventDefault();
        e.stopPropagation();
        if (e.key === 'Escape') {
          setRecordingField(null);
          return;
        }
        // When native Windows hook is enabled & available, let it capture reserved combos too
        if (settings.shortcuts.enableWindowsHook && windowsHookAvailable) {
          return;
        }
        const acc = keyEventToElectronAccelerator(e);
        if (acc) {
          const nextShortcuts = { ...settings.shortcuts, [recordingField]: acc };
          setRecordingField(null);
          void onUpdate({ shortcuts: nextShortcuts }).then(() => {
            if (acc.startsWith('Super+')) {
              onToast(
                `Atalho ${formatAccelerator(acc)} salvo. Ative "Atalhos reservados do Windows" para usar a tecla Win.`,
              );
            } else {
              onToast(`Atalho atualizado: ${formatAccelerator(acc)}`);
            }
          });
        }
        return;
      }

      if (e.key === 'Escape') {
        onClose();
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [
    recordingField,
    settings.shortcuts,
    windowsHookAvailable,
    onUpdate,
    onClose,
    onToast,
  ]);

  const handlePickFolder = async () => {
    const folder = await window.bugshot.pickCapturesFolder();
    if (folder) {
      await onUpdate({ capturesFolder: folder });
      onToast('Pasta de capturas atualizada');
    }
  };

  const shortcutRows: {
    field: ShortcutField;
    title: string;
    desc: string;
    active: boolean;
    viaNativeHook?: boolean;
  }[] = [
    {
      field: 'region',
      title: 'Capturar Região',
      desc: 'Abre o overlay congelado com lupa e alternância de telas',
      active: shortcuts.region.active,
      viaNativeHook: shortcuts.region.viaNativeHook,
    },
    {
      field: 'fullscreen',
      title: 'Capturar Tela Inteira',
      desc: 'Captura imediatamente o monitor onde o cursor está',
      active: shortcuts.fullscreen.active,
      viaNativeHook: shortcuts.fullscreen.viaNativeHook,
    },
    {
      field: 'window',
      title: 'Capturar Janela',
      desc: 'Abre o seletor visual de janelas abertas',
      active: shortcuts.window.active,
      viaNativeHook: shortcuts.window.viaNativeHook,
    },
  ];

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel settings-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
            <IconSettings size={17} />
            <div>
              <h2 style={{ fontSize: 15, fontWeight: 700 }}>Configurações do BugShot</h2>
              <p style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                Alterações são salvas e aplicadas imediatamente
              </p>
            </div>
          </div>
          <button type="button" className="btn-icon" onClick={onClose} title="Fechar (Esc)">
            <IconClose />
          </button>
        </div>

        <div className="settings-tabs">
          {(
            [
              ['shortcuts', 'Atalhos'],
              ['system', 'Sistema & Captura'],
              ['files-qa', 'Arquivos & QA'],
            ] as [SettingsTab, string][]
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={`settings-tab-btn ${tab === id ? 'active' : ''}`}
              onClick={() => {
                setRecordingField(null);
                setTab(id);
              }}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="settings-body">
          {tab === 'shortcuts' && (
            <div className="settings-group">
              {shortcutRows.map((row) => {
                const isRecording = recordingField === row.field;
                const currentAcc = settings.shortcuts[row.field];
                return (
                  <div key={row.field} className="settings-row-card">
                    <div className="settings-row-info">
                      <div className="settings-row-title">
                        <span>{row.title}</span>
                        <span
                          className={`status-chip ${
                            !currentAcc
                              ? 'neutral'
                              : row.active
                                ? 'ok'
                                : 'conflict'
                          }`}
                        >
                          {!currentAcc
                            ? 'Desativado'
                            : row.active
                              ? row.viaNativeHook
                                ? 'Ativo (Nativo)'
                                : 'Ativo'
                              : 'Em conflito'}
                        </span>
                      </div>
                      <span className="settings-row-desc">{row.desc}</span>
                    </div>

                    <div className="settings-shortcut-actions">
                      <button
                        type="button"
                        className={`shortcut-recorder-btn ${isRecording ? 'recording' : ''}`}
                        onClick={() => setRecordingField(isRecording ? null : row.field)}
                        title="Clique e pressione a nova combinação de teclas"
                      >
                        {isRecording
                          ? 'Pressione as teclas...'
                          : formatAccelerator(currentAcc)}
                      </button>
                      {currentAcc && (
                        <button
                          type="button"
                          className="btn btn-ghost"
                          style={{ height: 28, padding: '0 8px', fontSize: 11 }}
                          onClick={() =>
                            void onUpdate({
                              shortcuts: { ...settings.shortcuts, [row.field]: '' },
                            })
                          }
                          title="Desativar atalho"
                        >
                          Limpar
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}

              <div className="settings-row-card">
                <div className="settings-row-info">
                  <div className="settings-row-title">
                    <span>Usar tecla PrintScreen para Região</span>
                    {settings.shortcuts.enablePrintScreen && (
                      <span
                        className={`status-chip ${shortcuts.printScreen.active ? 'ok' : 'conflict'}`}
                      >
                        {shortcuts.printScreen.active
                          ? shortcuts.printScreen.viaNativeHook
                            ? 'Ativo (Nativo)'
                            : 'Ativo'
                          : 'Ocupada pelo Windows'}
                      </span>
                    )}
                  </div>
                  <span className="settings-row-desc">
                    Se o Windows Snipping Tool estiver bloqueando o PrintScreen, desative em Configurações do Windows → Acessibilidade → Teclado.
                  </span>
                </div>
                <button
                  type="button"
                  className={`toggle-btn ${settings.shortcuts.enablePrintScreen ? 'on' : ''}`}
                  onClick={() =>
                    void onUpdate({
                      shortcuts: {
                        ...settings.shortcuts,
                        enablePrintScreen: !settings.shortcuts.enablePrintScreen,
                      },
                    })
                  }
                >
                  <span className="toggle-knob" />
                </button>
              </div>

              <div className="settings-row-card vertical">
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 12,
                    width: '100%',
                  }}
                >
                  <div className="settings-row-info">
                    <div className="settings-row-title">
                      <span>Atalhos reservados do Windows (Win+Shift+S / PrintScreen)</span>
                      <span
                        className={`status-chip ${
                          !settings.shortcuts.enableWindowsHook
                            ? 'neutral'
                            : windowsHookStatus === 'unavailable'
                              ? 'conflict'
                              : 'ok'
                        }`}
                      >
                        {!settings.shortcuts.enableWindowsHook
                          ? 'Desativado'
                          : windowsHookStatus === 'unavailable'
                            ? 'Indisponível'
                            : 'Ativo (Nativo)'}
                      </span>
                    </div>
                    <span className="settings-row-desc">
                      Intercepta nativamente <strong>Win + Shift + S</strong> e <strong>PrintScreen</strong> sem abrir a Ferramenta de Captura do Windows e sem precisar de PowerToys. Opcional (desativado por padrão para máxima compatibilidade em PCs corporativos).
                    </span>
                  </div>
                  <button
                    type="button"
                    className={`toggle-btn ${settings.shortcuts.enableWindowsHook ? 'on' : ''}`}
                    disabled={!windowsHookAvailable}
                    onClick={() =>
                      void onUpdate({
                        shortcuts: {
                          ...settings.shortcuts,
                          enableWindowsHook: !settings.shortcuts.enableWindowsHook,
                        },
                      }).then(() =>
                        onToast(
                          !settings.shortcuts.enableWindowsHook
                            ? 'Interceptador nativo do Windows ativado'
                            : 'Interceptador nativo do Windows desativado',
                        ),
                      )
                    }
                  >
                    <span className="toggle-knob" />
                  </button>
                </div>

                {windowsHookAvailable && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 4 }}>
                    {settings.shortcuts.enableWindowsHook &&
                    settings.shortcuts.region.toLowerCase() === 'super+shift+s' ? (
                      <span className="status-chip ok" style={{ padding: '4px 10px', fontSize: 11.5 }}>
                        ✓ Win + Shift + S ativo para Capturar Região
                      </span>
                    ) : (
                      <button
                        type="button"
                        className="btn btn-secondary"
                        style={{ height: 28, fontSize: 11.5 }}
                        onClick={() =>
                          void onUpdate({
                            shortcuts: {
                              ...settings.shortcuts,
                              enableWindowsHook: true,
                              region: 'Super+Shift+S',
                            },
                          }).then(() =>
                            onToast('Win + Shift + S configurado nativamente para Capturar Região!'),
                          )
                        }
                      >
                        Usar Win + Shift + S para Região (1 clique)
                      </button>
                    )}
                  </div>
                )}
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ height: 30, fontSize: 12 }}
                  onClick={() =>
                    void onUpdate({ shortcuts: { ...DEFAULT_SETTINGS.shortcuts } }).then(() =>
                      onToast('Atalhos padrão restaurados'),
                    )
                  }
                >
                  Restaurar atalhos padrão
                </button>
              </div>
            </div>
          )}

          {tab === 'system' && (
            <div className="settings-group">
              <div className="settings-row-card">
                <div className="settings-row-info">
                  <span className="settings-row-title">Iniciar junto com o Windows</span>
                  <span className="settings-row-desc">
                    {isPackaged
                      ? 'Abre o BugShot automaticamente ao fazer login no Windows.'
                      : 'Salvo nas preferências (efetivo automaticamente na versão instalada via Setup .exe).'}
                  </span>
                </div>
                <button
                  type="button"
                  className={`toggle-btn ${settings.launchAtStartup ? 'on' : ''}`}
                  onClick={() =>
                    void onUpdate({ launchAtStartup: !settings.launchAtStartup })
                  }
                >
                  <span className="toggle-knob" />
                </button>
              </div>

              <div className="settings-row-card">
                <div className="settings-row-info">
                  <span className="settings-row-title">Iniciar minimizado na bandeja</span>
                  <span className="settings-row-desc">
                    Ao abrir o app, fica pronto em segundo plano na bandeja sem abrir a janela.
                  </span>
                </div>
                <button
                  type="button"
                  className={`toggle-btn ${settings.startMinimizedToTray ? 'on' : ''}`}
                  onClick={() =>
                    void onUpdate({ startMinimizedToTray: !settings.startMinimizedToTray })
                  }
                >
                  <span className="toggle-knob" />
                </button>
              </div>

              <div className="settings-row-card">
                <div className="settings-row-info">
                  <span className="settings-row-title">Manter na bandeja ao fechar (X)</span>
                  <span className="settings-row-desc">
                    Mantém os atalhos globais ativos ao fechar a aba de prints (desativar encerra o app).
                  </span>
                </div>
                <button
                  type="button"
                  className={`toggle-btn ${settings.closeToTray ? 'on' : ''}`}
                  onClick={() => void onUpdate({ closeToTray: !settings.closeToTray })}
                >
                  <span className="toggle-knob" />
                </button>
              </div>

              <div className="settings-row-card vertical">
                <div className="settings-row-info">
                  <span className="settings-row-title">Ação após tirar um print</span>
                  <span className="settings-row-desc">
                    Escolha o que o BugShot faz assim que você finaliza a captura.
                  </span>
                </div>
                <div className="segmented" style={{ width: '100%' }}>
                  {(
                    [
                      ['compact', 'Aba compacta'],
                      ['editor', 'Abrir no Editor'],
                      ['tray-copy', 'Só copiar (silencioso)'],
                    ] as [AfterCaptureAction, string][]
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      className={`segmented-btn ${settings.afterCaptureAction === val ? 'active' : ''}`}
                      onClick={() => void onUpdate({ afterCaptureAction: val })}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="settings-row-card vertical">
                <div className="settings-row-info">
                  <span className="settings-row-title">Atraso da captura (Timer)</span>
                  <span className="settings-row-desc">
                    Ideal para capturar menus dropdown, tooltips e estados de hover.
                  </span>
                </div>
                <div className="segmented" style={{ width: '100%' }}>
                  {([0, 3, 5] as const).map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      className={`segmented-btn ${settings.captureDelaySeconds === sec ? 'active' : ''}`}
                      onClick={() => void onUpdate({ captureDelaySeconds: sec })}
                    >
                      {sec === 0 ? 'Imediato (0s)' : `${sec} segundos`}
                    </button>
                  ))}
                </div>
              </div>

              <div className="settings-row-card">
                <div className="settings-row-info">
                  <span className="settings-row-title">Copiar automaticamente ao capturar</span>
                  <span className="settings-row-desc">
                    Deixa o print pronto para Ctrl+V imediatamente após a captura.
                  </span>
                </div>
                <button
                  type="button"
                  className={`toggle-btn ${settings.autoCopyOnCapture ? 'on' : ''}`}
                  onClick={() =>
                    void onUpdate({ autoCopyOnCapture: !settings.autoCopyOnCapture })
                  }
                >
                  <span className="toggle-knob" />
                </button>
              </div>

              <div className="settings-row-card">
                <div className="settings-row-info">
                  <span className="settings-row-title">Copiar automaticamente ao salvar edição</span>
                  <span className="settings-row-desc">
                    Ao clicar em Salvar (Ctrl+S), copia a versão editada para a área de transferência.
                  </span>
                </div>
                <button
                  type="button"
                  className={`toggle-btn ${settings.autoCopyOnSave ? 'on' : ''}`}
                  onClick={() => void onUpdate({ autoCopyOnSave: !settings.autoCopyOnSave })}
                >
                  <span className="toggle-knob" />
                </button>
              </div>

              <div className="settings-row-card vertical">
                <div className="settings-row-info">
                  <div className="settings-row-title">
                    <span>Atualizações automáticas (GitHub Releases)</span>
                    <span className="status-chip neutral">
                      v{updateState?.currentVersion ?? '1.0.0'}
                    </span>
                  </div>
                  <span className="settings-row-desc">
                    {updateState?.message ??
                      'O BugShot instalado verifica novas versões automaticamente no GitHub.'}
                  </span>
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {updateState?.status === 'downloaded' ? (
                    <button
                      type="button"
                      className="btn btn-primary"
                      style={{ height: 28, fontSize: 12 }}
                      onClick={() => void onInstallUpdate()}
                    >
                      Reiniciar e instalar v{updateState.latestVersion}
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-secondary"
                      style={{ height: 28, fontSize: 12 }}
                      disabled={
                        updateState?.status === 'checking' ||
                        updateState?.status === 'downloading'
                      }
                      onClick={() => void onCheckUpdates()}
                    >
                      {updateState?.status === 'checking'
                        ? 'Verificando...'
                        : updateState?.status === 'downloading'
                          ? `Baixando (${updateState.percent ?? 0}%)...`
                          : 'Verificar atualizações'}
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-ghost"
                    style={{ height: 28, fontSize: 12 }}
                    onClick={onOpenReleaseNotes}
                  >
                    Ver novidades (v{state.appVersion})
                  </button>
                </div>
              </div>
            </div>
          )}

          {tab === 'files-qa' && (
            <div className="settings-group">
              <div className="settings-row-card vertical">
                <div className="settings-row-info">
                  <span className="settings-row-title">Pasta de capturas do Workspace</span>
                  <span className="settings-path-box" title={effectiveCapturesFolder}>
                    {effectiveCapturesFolder}
                  </span>
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn btn-primary"
                    style={{ height: 28, fontSize: 12 }}
                    onClick={() => void handlePickFolder()}
                  >
                    <IconFolder size={13} />
                    <span>Alterar pasta...</span>
                  </button>
                  {settings.capturesFolder && (
                    <button
                      type="button"
                      className="btn btn-secondary"
                      style={{ height: 28, fontSize: 12 }}
                      onClick={() =>
                        void onUpdate({ capturesFolder: '' }).then(() =>
                          onToast('Pasta padrão restaurada'),
                        )
                      }
                    >
                      Usar padrão
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ height: 28, fontSize: 12 }}
                    onClick={() => void window.bugshot.openCapturesFolder()}
                  >
                    Abrir no Explorer
                  </button>
                </div>
              </div>

              <div className="settings-row-card vertical">
                <div className="settings-row-info">
                  <span className="settings-row-title">Formato padrão de exportação</span>
                </div>
                <div className="segmented" style={{ width: '100%' }}>
                  <button
                    type="button"
                    className={`segmented-btn ${settings.defaultExportFormat === 'png' ? 'active' : ''}`}
                    onClick={() => void onUpdate({ defaultExportFormat: 'png' })}
                  >
                    PNG (Sem perdas)
                  </button>
                  <button
                    type="button"
                    className={`segmented-btn ${settings.defaultExportFormat === 'jpeg' ? 'active' : ''}`}
                    onClick={() => void onUpdate({ defaultExportFormat: 'jpeg' })}
                  >
                    JPG
                  </button>
                </div>
                {settings.defaultExportFormat === 'jpeg' && (
                  <div className="field-col" style={{ width: '100%' }}>
                    <div className="field-row">
                      <span>Qualidade JPG padrão</span>
                      <span>{Math.round(settings.defaultJpegQuality * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0.5}
                      max={1}
                      step={0.02}
                      className="range-input"
                      value={settings.defaultJpegQuality}
                      onChange={(e) =>
                        void onUpdate({ defaultJpegQuality: Number(e.target.value) })
                      }
                    />
                  </div>
                )}
              </div>

              <div className="settings-row-card">
                <div className="settings-row-info">
                  <span className="settings-row-title">
                    Ativar Rodapé de Evidência QA por padrão
                  </span>
                  <span className="settings-row-desc">
                    Já abre novos prints no Editor com a faixa de auditoria habilitada.
                  </span>
                </div>
                <button
                  type="button"
                  className={`toggle-btn ${settings.qaDefaults.enableFooterByDefault ? 'on' : ''}`}
                  onClick={() =>
                    void onUpdate({
                      qaDefaults: {
                        ...settings.qaDefaults,
                        enableFooterByDefault: !settings.qaDefaults.enableFooterByDefault,
                      },
                    })
                  }
                >
                  <span className="toggle-knob" />
                </button>
              </div>

              <div className="settings-row-card vertical">
                <div className="settings-row-info">
                  <span className="settings-row-title">Padrões do Rodapé de Evidência</span>
                </div>
                <div className="field-col" style={{ width: '100%' }}>
                  <span>Ambiente padrão</span>
                  <div className="env-pill-grid">
                    {ENVIRONMENTS.map((env) => (
                      <button
                        key={env || 'none'}
                        type="button"
                        className={`segmented-btn ${settings.qaDefaults.defaultEnvironment === env ? 'active' : ''}`}
                        onClick={() =>
                          void onUpdate({
                            qaDefaults: { ...settings.qaDefaults, defaultEnvironment: env },
                          })
                        }
                      >
                        {env || '—'}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="field-col" style={{ width: '100%' }}>
                  <span>Prefixo / Ticket padrão</span>
                  <input
                    type="text"
                    className="text-input"
                    placeholder="Ex.: CT- ou BUG-"
                    value={settings.qaDefaults.defaultTicketPrefix}
                    onChange={(e) =>
                      void onUpdate({
                        qaDefaults: {
                          ...settings.qaDefaults,
                          defaultTicketPrefix: e.target.value,
                        },
                      })
                    }
                  />
                </div>

                <div className="field-col" style={{ width: '100%' }}>
                  <span>Tema padrão do rodapé</span>
                  <div className="segmented">
                    <button
                      type="button"
                      className={`segmented-btn ${settings.qaDefaults.defaultFooterTheme === 'dark' ? 'active' : ''}`}
                      onClick={() =>
                        void onUpdate({
                          qaDefaults: { ...settings.qaDefaults, defaultFooterTheme: 'dark' },
                        })
                      }
                    >
                      Escuro
                    </button>
                    <button
                      type="button"
                      className={`segmented-btn ${settings.qaDefaults.defaultFooterTheme === 'light' ? 'active' : ''}`}
                      onClick={() =>
                        void onUpdate({
                          qaDefaults: { ...settings.qaDefaults, defaultFooterTheme: 'light' },
                        })
                      }
                    >
                      Claro
                    </button>
                  </div>
                </div>
              </div>

              <div className="settings-row-card vertical">
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 12,
                    width: '100%',
                  }}
                >
                  <div className="settings-row-info">
                    <div className="settings-row-title">
                      <span>Atalhos reservados do Windows (Win+Shift+S / PrintScreen)</span>
                      <span
                        className={`status-chip ${
                          !settings.shortcuts.enableWindowsHook
                            ? 'neutral'
                            : windowsHookStatus === 'unavailable'
                              ? 'conflict'
                              : 'ok'
                        }`}
                      >
                        {!settings.shortcuts.enableWindowsHook
                          ? 'Desativado'
                          : windowsHookStatus === 'unavailable'
                            ? 'Indisponível'
                            : 'Ativo (Nativo)'}
                      </span>
                    </div>
                    <span className="settings-row-desc">
                      Intercepta nativamente <strong>Win + Shift + S</strong> e <strong>PrintScreen</strong> sem abrir a Ferramenta de Captura do Windows e sem precisar de PowerToys. Opcional (desativado por padrão para máxima compatibilidade em PCs corporativos).
                    </span>
                  </div>
                  <button
                    type="button"
                    className={`toggle-btn ${settings.shortcuts.enableWindowsHook ? 'on' : ''}`}
                    disabled={!windowsHookAvailable}
                    onClick={() =>
                      void onUpdate({
                        shortcuts: {
                          ...settings.shortcuts,
                          enableWindowsHook: !settings.shortcuts.enableWindowsHook,
                        },
                      }).then(() =>
                        onToast(
                          !settings.shortcuts.enableWindowsHook
                            ? 'Interceptador nativo do Windows ativado'
                            : 'Interceptador nativo do Windows desativado',
                        ),
                      )
                    }
                  >
                    <span className="toggle-knob" />
                  </button>
                </div>

                {windowsHookAvailable && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 4 }}>
                    {settings.shortcuts.enableWindowsHook &&
                    settings.shortcuts.region.toLowerCase() === 'super+shift+s' ? (
                      <span className="status-chip ok" style={{ padding: '4px 10px', fontSize: 11.5 }}>
                        ✓ Win + Shift + S ativo para Capturar Região
                      </span>
                    ) : (
                      <button
                        type="button"
                        className="btn btn-secondary"
                        style={{ height: 28, fontSize: 11.5 }}
                        onClick={() =>
                          void onUpdate({
                            shortcuts: {
                              ...settings.shortcuts,
                              enableWindowsHook: true,
                              region: 'Super+Shift+S',
                            },
                          }).then(() =>
                            onToast('Win + Shift + S configurado nativamente para Capturar Região!'),
                          )
                        }
                      >
                        Usar Win + Shift + S para Região (1 clique)
                      </button>
                    )}
                  </div>
                )}
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  className="btn btn-danger"
                  style={{ height: 30, fontSize: 12 }}
                  onClick={() =>
                    void onReset().then(() =>
                      onToast('Todas as configurações padrão foram restauradas'),
                    )
                  }
                >
                  Restaurar todas as configurações
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
