import React from 'react';
import {
  BLEND_MODES,
  createDefaultScopeRegion,
  GRADIENT_PRESETS,
  reshapeLoupe,
  STAMP_PRESETS,
} from '../shared/renderer2d';
import type {
  Annotation,
  AnnotationTool,
  BlendMode,
  BlurMode,
  EvidenceFooter,
  FrameBackgroundKind,
  FrameShadowKind,
  FrameStyle,
  LoupeShape,
  QaEnvironment,
  SpotlightEffect,
  SpotlightScope,
  StampKind,
  StampStyle,
} from '../shared/types';
import { ColorPicker } from './ColorPicker';
import { IconCopy, IconDownload, IconTrash } from './Icons';

export interface ToolDefaults {
  color: string;
  fillColor: string;
  highlightColor: string;
  highlightBlendMode: BlendMode;
  highlightOpacity: number;
  strokeWidth: number;
  fontSize: number;
  blurMode: BlurMode;
  blurStrength: number;
  redactColor: string;
  spotlightEffect: SpotlightEffect;
  spotlightScope: SpotlightScope;
  spotlightDimOpacity: number;
  spotlightBlurStrength: number;
  spotlightShowOuterBorder: boolean;
  spotlightBorderColor: string;
  spotlightOuterBorderColor: string;
  stampKind: StampKind;
  stampStyle: StampStyle;
  stampScale: number;
  stampRotation: number;
  loupeShape: LoupeShape;
  loupeZoom: number;
  loupeShowPointer: boolean;
  shadow: boolean;
  filled: boolean;
  fillBlendMode: BlendMode;
  fillOpacity: number;
  textBg: boolean;
}

interface InspectorPanelProps {
  activeTool: AnnotationTool;
  defaults: ToolDefaults;
  onChangeDefaults: (patch: Partial<ToolDefaults>) => void;
  selectedAnnotation: Annotation | null;
  selectedCount: number;
  onUpdateAnnotation: (id: string, updater: (ann: Annotation) => Annotation) => void;
  onDeleteAnnotation: (id: string) => void;
  onDuplicateAnnotation: (id: string) => void;
  onDeleteSelected: () => void;
  onDuplicateSelected: () => void;
  evidenceFooter: EvidenceFooter;
  onChangeEvidenceFooter: (patch: Partial<EvidenceFooter>) => void;
  imageWidth: number;
  imageHeight: number;
  frameStyle: FrameStyle;
  onChangeFrameStyle: (patch: Partial<FrameStyle>) => void;
  exportFormat: 'png' | 'jpeg';
  exportQuality: number;
  onChangeExportFormat: (fmt: 'png' | 'jpeg') => void;
  onChangeExportQuality: (q: number) => void;
  onCopyImage: () => void;
  onExportImage: () => void;
}

const LOUPE_SHAPES: [LoupeShape, string][] = [
  ['circle', 'Círculo'],
  ['rectangle', 'Retângulo'],
  ['square', 'Quadrado'],
  ['free', 'Livre'],
];

const ENVIRONMENTS: QaEnvironment[] = ['', 'DEV', 'HML', 'QA', 'STG', 'PRD'];

export const InspectorPanel: React.FC<InspectorPanelProps> = ({
  activeTool,
  defaults,
  onChangeDefaults,
  selectedAnnotation,
  selectedCount,
  onUpdateAnnotation,
  onDeleteAnnotation,
  onDuplicateAnnotation,
  onDeleteSelected,
  onDuplicateSelected,
  evidenceFooter,
  onChangeEvidenceFooter,
  imageWidth,
  imageHeight,
  frameStyle,
  onChangeFrameStyle,
  exportFormat,
  exportQuality,
  onChangeExportFormat,
  onChangeExportQuality,
  onCopyImage,
  onExportImage,
}) => {
  const isHighlightContext =
    selectedAnnotation?.type === 'highlight' ||
    (!selectedAnnotation && activeTool === 'highlight');
  const isBlurContext =
    selectedAnnotation?.type === 'blur' || (!selectedAnnotation && activeTool === 'blur');
  const isSpotlightContext =
    selectedAnnotation?.type === 'spotlight' ||
    (!selectedAnnotation && activeTool === 'spotlight');
  const isStampContext =
    selectedAnnotation?.type === 'stamp' || (!selectedAnnotation && activeTool === 'stamp');
  const isLoupeContext =
    selectedAnnotation?.type === 'loupe' || (!selectedAnnotation && activeTool === 'loupe');

  const currentBlurMode: BlurMode =
    selectedAnnotation?.type === 'blur' ? selectedAnnotation.mode : defaults.blurMode;

  const activeColor = selectedAnnotation
    ? selectedAnnotation.color
    : isHighlightContext
      ? defaults.highlightColor
      : isBlurContext && currentBlurMode === 'redact'
        ? defaults.redactColor
        : isSpotlightContext
          ? defaults.spotlightBorderColor
          : isStampContext
            ? (STAMP_PRESETS.find((p) => p.kind === defaults.stampKind)?.color ?? defaults.color)
            : defaults.color;

  const activeStroke = selectedAnnotation ? selectedAnnotation.strokeWidth : defaults.strokeWidth;

  const setColor = (color: string) => {
    if (isHighlightContext) {
      onChangeDefaults({ highlightColor: color });
    } else if (isBlurContext && currentBlurMode === 'redact') {
      onChangeDefaults({ redactColor: color });
    } else if (isSpotlightContext) {
      onChangeDefaults({ spotlightBorderColor: color });
    } else if (!isStampContext) {
      onChangeDefaults({ color });
    }
    if (selectedAnnotation) {
      onUpdateAnnotation(selectedAnnotation.id, (ann) => {
        if (ann.type === 'text') {
          return {
            ...ann,
            color,
            backgroundColor: ann.backgroundColor ? color : null,
            textColor: ann.backgroundColor ? '#ffffff' : color,
          };
        }
        if (ann.type === 'rectangle' || ann.type === 'ellipse') {
          return {
            ...ann,
            color,
          };
        }
        return { ...ann, color };
      });
    }
  };

  const isMultiSelected = selectedCount > 1;
  const isShapeWithFillContext =
    selectedAnnotation?.type === 'rectangle' ||
    selectedAnnotation?.type === 'ellipse' ||
    (!selectedAnnotation && (activeTool === 'rectangle' || activeTool === 'ellipse'));
  const currentSpotlightScope: SpotlightScope =
    selectedAnnotation?.type === 'spotlight'
      ? (selectedAnnotation.scope ?? 'whole')
      : defaults.spotlightScope;

  const setStroke = (strokeWidth: number) => {
    onChangeDefaults({ strokeWidth });
    if (selectedAnnotation) {
      onUpdateAnnotation(selectedAnnotation.id, (ann) => ({ ...ann, strokeWidth }));
    }
  };

  const currentLoupeShape: LoupeShape =
    selectedAnnotation?.type === 'loupe' ? selectedAnnotation.shape : defaults.loupeShape;
  const currentLoupePointer: boolean =
    selectedAnnotation?.type === 'loupe'
      ? Boolean(selectedAnnotation.showPointer)
      : defaults.loupeShowPointer;

  const currentStampKind: StampKind =
    selectedAnnotation?.type === 'stamp' ? selectedAnnotation.kind : defaults.stampKind;
  const currentStampStyle: StampStyle =
    selectedAnnotation?.type === 'stamp' ? selectedAnnotation.style : defaults.stampStyle;

  const showColorPicker =
    !isMultiSelected &&
    activeTool !== 'crop' &&
    (!isBlurContext || currentBlurMode === 'redact');

  return (
    <aside className="inspector">
      {/* Annotation / Tool Properties */}
      <div className="inspector-section">
        <div className="inspector-heading">
          <span>
            {isMultiSelected
              ? `Selecionados · ${selectedCount} itens`
              : selectedAnnotation
                ? `Selecionado · ${selectedAnnotation.type}`
                : `Ferramenta · ${activeTool}`}
          </span>
          {(selectedAnnotation || isMultiSelected) && (
            <div style={{ display: 'flex', gap: 4 }}>
              <button
                type="button"
                className="btn-icon"
                style={{ width: 24, height: 24 }}
                onClick={() =>
                  isMultiSelected
                    ? onDuplicateSelected()
                    : selectedAnnotation && onDuplicateAnnotation(selectedAnnotation.id)
                }
                title="Duplicar (Ctrl+D)"
              >
                <IconCopy size={13} />
              </button>
              <button
                type="button"
                className="btn-icon"
                style={{ width: 24, height: 24, color: '#fca5a5' }}
                onClick={() =>
                  isMultiSelected
                    ? onDeleteSelected()
                    : selectedAnnotation && onDeleteAnnotation(selectedAnnotation.id)
                }
                title="Excluir (Del)"
              >
                <IconTrash size={13} />
              </button>
            </div>
          )}
        </div>

        {isMultiSelected && (
          <div className="field-col" style={{ gap: 8 }}>
            <span className="field-hint">
              {selectedCount} elementos selecionados. Arraste qualquer um para mover o grupo ou use as ações abaixo.
            </span>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
              <button
                type="button"
                className="btn btn-secondary"
                style={{ height: 30, fontSize: 12 }}
                onClick={onDuplicateSelected}
              >
                <IconCopy size={13} />
                <span>Duplicar</span>
              </button>
              <button
                type="button"
                className="btn btn-danger"
                style={{ height: 30, fontSize: 12 }}
                onClick={onDeleteSelected}
              >
                <IconTrash size={13} />
                <span>Excluir ({selectedCount})</span>
              </button>
            </div>
          </div>
        )}

        {/* QA Stamp Controls */}
        {!isMultiSelected && isStampContext && (
          <>
            <div className="field-col">
              <span>Carimbo QA (1 clique no canvas)</span>
              <div className="stamp-preset-grid">
                {STAMP_PRESETS.map((preset) => (
                  <button
                    key={preset.kind}
                    type="button"
                    className={`stamp-preset-btn ${currentStampKind === preset.kind ? 'active' : ''}`}
                    style={{
                      borderColor:
                        currentStampKind === preset.kind ? preset.color : 'rgba(255,255,255,0.12)',
                      background:
                        currentStampKind === preset.kind
                          ? `${preset.color}30`
                          : 'rgba(255,255,255,0.04)',
                    }}
                    onClick={() => {
                      onChangeDefaults({ stampKind: preset.kind });
                      if (selectedAnnotation?.type === 'stamp') {
                        onUpdateAnnotation(selectedAnnotation.id, (ann) =>
                          ann.type === 'stamp'
                            ? {
                                ...ann,
                                kind: preset.kind,
                                label: preset.label,
                                color: preset.color,
                              }
                            : ann,
                        );
                      }
                    }}
                  >
                    <span className="stamp-dot" style={{ background: preset.color }} />
                    <span>{preset.label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="field-col">
              <span>Estilo do carimbo</span>
              <div className="segmented">
                {(
                  [
                    ['badge', 'Pílula'],
                    ['outline', 'Carimbo'],
                  ] as [StampStyle, string][]
                ).map(([st, label]) => (
                  <button
                    key={st}
                    type="button"
                    className={`segmented-btn ${currentStampStyle === st ? 'active' : ''}`}
                    onClick={() => {
                      onChangeDefaults({ stampStyle: st });
                      if (selectedAnnotation?.type === 'stamp') {
                        onUpdateAnnotation(selectedAnnotation.id, (ann) =>
                          ann.type === 'stamp' ? { ...ann, style: st } : ann,
                        );
                      }
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {selectedAnnotation?.type === 'stamp' && (
              <div className="field-col">
                <span>Texto do selo</span>
                <input
                  type="text"
                  className="text-input"
                  value={selectedAnnotation.label}
                  onChange={(e) =>
                    onUpdateAnnotation(selectedAnnotation.id, (ann) =>
                      ann.type === 'stamp' ? { ...ann, label: e.target.value } : ann,
                    )
                  }
                />
              </div>
            )}

            <div className="field-col">
              <div className="field-row">
                <span>Tamanho</span>
                <span>
                  {Math.round(
                    (selectedAnnotation?.type === 'stamp'
                      ? selectedAnnotation.scale
                      : defaults.stampScale) * 100,
                  )}
                  %
                </span>
              </div>
              <input
                type="range"
                min={0.65}
                max={2.2}
                step={0.05}
                className="range-input"
                value={
                  selectedAnnotation?.type === 'stamp'
                    ? selectedAnnotation.scale
                    : defaults.stampScale
                }
                onChange={(e) => {
                  const scale = Number(e.target.value);
                  onChangeDefaults({ stampScale: scale });
                  if (selectedAnnotation?.type === 'stamp') {
                    onUpdateAnnotation(selectedAnnotation.id, (ann) =>
                      ann.type === 'stamp' ? { ...ann, scale } : ann,
                    );
                  }
                }}
              />
            </div>

            <div className="field-col">
              <div className="field-row">
                <span>Inclinação</span>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span>
                    {selectedAnnotation?.type === 'stamp'
                      ? selectedAnnotation.rotation
                      : defaults.stampRotation}
                    °
                  </span>
                  <button
                    type="button"
                    className="btn-ghost"
                    style={{ fontSize: 10.5, padding: '1px 5px', borderRadius: 4 }}
                    onClick={() => {
                      onChangeDefaults({ stampRotation: 0 });
                      if (selectedAnnotation?.type === 'stamp') {
                        onUpdateAnnotation(selectedAnnotation.id, (ann) =>
                          ann.type === 'stamp' ? { ...ann, rotation: 0 } : ann,
                        );
                      }
                    }}
                  >
                    0°
                  </button>
                </div>
              </div>
              <input
                type="range"
                min={-25}
                max={25}
                step={1}
                className="range-input"
                value={
                  selectedAnnotation?.type === 'stamp'
                    ? selectedAnnotation.rotation
                    : defaults.stampRotation
                }
                onChange={(e) => {
                  const rotation = Number(e.target.value);
                  onChangeDefaults({ stampRotation: rotation });
                  if (selectedAnnotation?.type === 'stamp') {
                    onUpdateAnnotation(selectedAnnotation.id, (ann) =>
                      ann.type === 'stamp' ? { ...ann, rotation } : ann,
                    );
                  }
                }}
              />
            </div>
          </>
        )}

        {/* Spotlight Controls (Effect: Dim/Blur/Both + Scope: Whole/Region) */}
        {!isMultiSelected && isSpotlightContext && (() => {
          const curEffect: SpotlightEffect =
            selectedAnnotation?.type === 'spotlight'
              ? (selectedAnnotation.effect ?? 'dim')
              : defaults.spotlightEffect;
          const curScope: SpotlightScope =
            selectedAnnotation?.type === 'spotlight'
              ? (selectedAnnotation.scope ?? 'whole')
              : defaults.spotlightScope;
          const curDim =
            selectedAnnotation?.type === 'spotlight'
              ? selectedAnnotation.dimOpacity
              : defaults.spotlightDimOpacity;
          const curBlur =
            selectedAnnotation?.type === 'spotlight'
              ? (selectedAnnotation.blurStrength ?? 9)
              : defaults.spotlightBlurStrength;
          const curOuterBorder =
            selectedAnnotation?.type === 'spotlight'
              ? (selectedAnnotation.showOuterBorder ?? true)
              : defaults.spotlightShowOuterBorder;

          return (
            <>
              <div className="field-col">
                <span>Efeito de destaque</span>
                <div className="segmented">
                  {(
                    [
                      ['dim', 'Escurecer'],
                      ['blur', 'Blur'],
                      ['dim-blur', 'Ambos'],
                    ] as [SpotlightEffect, string][]
                  ).map(([eff, label]) => (
                    <button
                      key={eff}
                      type="button"
                      className={`segmented-btn ${curEffect === eff ? 'active' : ''}`}
                      onClick={() => {
                        onChangeDefaults({ spotlightEffect: eff });
                        if (selectedAnnotation?.type === 'spotlight') {
                          onUpdateAnnotation(selectedAnnotation.id, (ann) =>
                            ann.type === 'spotlight' ? { ...ann, effect: eff } : ann,
                          );
                        }
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="field-col">
                <span>Alcance do efeito</span>
                <div className="segmented">
                  {(
                    [
                      ['whole', 'Tela toda'],
                      ['region', 'Área delimitada'],
                    ] as [SpotlightScope, string][]
                  ).map(([sc, label]) => (
                    <button
                      key={sc}
                      type="button"
                      className={`segmented-btn ${curScope === sc ? 'active' : ''}`}
                      onClick={() => {
                        onChangeDefaults({ spotlightScope: sc });
                        if (selectedAnnotation?.type === 'spotlight') {
                          onUpdateAnnotation(selectedAnnotation.id, (ann) => {
                            if (ann.type !== 'spotlight') return ann;
                            if (sc === 'region') {
                              return {
                                ...ann,
                                scope: 'region',
                                showOuterBorder: ann.showOuterBorder ?? true,
                                outerBorderColor:
                                  ann.outerBorderColor ?? defaults.spotlightOuterBorderColor,
                                scopeRegion:
                                  ann.scopeRegion ??
                                  createDefaultScopeRegion(
                                    { x: ann.x, y: ann.y, width: ann.width, height: ann.height },
                                    imageWidth,
                                    imageHeight,
                                  ),
                              };
                            }
                            return { ...ann, scope: 'whole' };
                          });
                        }
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <span className="field-hint">
                  {curScope === 'region'
                    ? 'Alças ciano ajustam a área afetada (externa); alças brancas ajustam a janela nítida (interna).'
                    : 'Afeta toda a imagem fora das janelas de foco.'}
                </span>
              </div>

              {(curEffect === 'blur' || curEffect === 'dim-blur') && (
                <div className="field-col">
                  <div className="field-row">
                    <span>Intensidade do Blur</span>
                    <span>{curBlur}px</span>
                  </div>
                  <input
                    type="range"
                    min={3}
                    max={24}
                    step={1}
                    className="range-input"
                    value={curBlur}
                    onChange={(e) => {
                      const blurStrength = Number(e.target.value);
                      onChangeDefaults({ spotlightBlurStrength: blurStrength });
                      if (selectedAnnotation?.type === 'spotlight') {
                        onUpdateAnnotation(selectedAnnotation.id, (ann) =>
                          ann.type === 'spotlight' ? { ...ann, blurStrength } : ann,
                        );
                      }
                    }}
                  />
                </div>
              )}

              {(curEffect === 'dim' || curEffect === 'dim-blur') && (
                <div className="field-col">
                  <div className="field-row">
                    <span>Escurecimento</span>
                    <span>{Math.round(curDim * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0.2}
                    max={0.88}
                    step={0.03}
                    className="range-input"
                    value={curDim}
                    onChange={(e) => {
                      const dimOpacity = Number(e.target.value);
                      onChangeDefaults({ spotlightDimOpacity: dimOpacity });
                      if (selectedAnnotation?.type === 'spotlight') {
                        onUpdateAnnotation(selectedAnnotation.id, (ann) =>
                          ann.type === 'spotlight' ? { ...ann, dimOpacity } : ann,
                        );
                      }
                    }}
                  />
                </div>
              )}

              {curScope === 'region' && (
                <>
                  <div className="field-row">
                    <span>Borda na área externa</span>
                    <button
                      type="button"
                      className={`toggle-btn ${curOuterBorder ? 'on' : ''}`}
                      onClick={() => {
                        const next = !curOuterBorder;
                        onChangeDefaults({ spotlightShowOuterBorder: next });
                        if (selectedAnnotation?.type === 'spotlight') {
                          onUpdateAnnotation(selectedAnnotation.id, (ann) =>
                            ann.type === 'spotlight' ? { ...ann, showOuterBorder: next } : ann,
                          );
                        }
                      }}
                    >
                      <span className="toggle-knob" />
                    </button>
                  </div>

                  {curOuterBorder && (
                    <ColorPicker
                      label="Cor da borda externa"
                      value={
                        selectedAnnotation?.type === 'spotlight'
                          ? (selectedAnnotation.outerBorderColor ?? selectedAnnotation.color)
                          : defaults.spotlightOuterBorderColor
                      }
                      onChange={(outerBorderColor) => {
                        onChangeDefaults({ spotlightOuterBorderColor: outerBorderColor });
                        if (selectedAnnotation?.type === 'spotlight') {
                          onUpdateAnnotation(selectedAnnotation.id, (ann) =>
                            ann.type === 'spotlight' ? { ...ann, outerBorderColor } : ann,
                          );
                        }
                      }}
                    />
                  )}
                </>
              )}

              {selectedAnnotation?.type === 'spotlight' && (
                <div className="field-col">
                  <div className="field-row">
                    <span>Arredondamento</span>
                    <span>{selectedAnnotation.borderRadius}px</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={24}
                    className="range-input"
                    value={selectedAnnotation.borderRadius}
                    onChange={(e) => {
                      const borderRadius = Number(e.target.value);
                      onUpdateAnnotation(selectedAnnotation.id, (ann) =>
                        ann.type === 'spotlight' ? { ...ann, borderRadius } : ann,
                      );
                    }}
                  />
                </div>
              )}
            </>
          );
        })()}

        {/* Full Color Picker + HSV Color Wheel */}
        {showColorPicker && (
          <ColorPicker
            label={
              isLoupeContext
                ? 'Cor da borda e seta'
                : isBlurContext
                  ? 'Cor da tarja sólida'
                  : isSpotlightContext
                    ? currentSpotlightScope === 'region'
                      ? 'Cor da borda interna'
                      : 'Cor da borda de foco'
                    : isShapeWithFillContext
                      ? 'Cor da linha'
                      : 'Cor'
            }
            value={activeColor}
            onChange={setColor}
          />
        )}

        {/* Highlight Filter / Blend Mode controls */}
        {!isMultiSelected && isHighlightContext && (
          <>
            <div className="field-col">
              <span>Filtro do marca-texto</span>
              <div className="blend-mode-grid">
                {BLEND_MODES.map((m) => {
                  const cur: BlendMode =
                    selectedAnnotation?.type === 'highlight'
                      ? (selectedAnnotation.blendMode ?? 'multiply')
                      : defaults.highlightBlendMode;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      className={`segmented-btn ${cur === m.id ? 'active' : ''}`}
                      onClick={() => {
                        onChangeDefaults({ highlightBlendMode: m.id });
                        if (selectedAnnotation?.type === 'highlight') {
                          onUpdateAnnotation(selectedAnnotation.id, (ann) =>
                            ann.type === 'highlight' ? { ...ann, blendMode: m.id } : ann,
                          );
                        }
                      }}
                    >
                      {m.label}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="field-col">
              <div className="field-row">
                <span>Intensidade</span>
                <span>
                  {Math.round(
                    (selectedAnnotation?.type === 'highlight'
                      ? selectedAnnotation.opacity
                      : defaults.highlightOpacity) * 100,
                  )}
                  %
                </span>
              </div>
              <input
                type="range"
                min={0.15}
                max={1}
                step={0.05}
                className="range-input"
                value={
                  selectedAnnotation?.type === 'highlight'
                    ? selectedAnnotation.opacity
                    : defaults.highlightOpacity
                }
                onChange={(e) => {
                  const opacity = Number(e.target.value);
                  onChangeDefaults({ highlightOpacity: opacity });
                  if (selectedAnnotation?.type === 'highlight') {
                    onUpdateAnnotation(selectedAnnotation.id, (ann) =>
                      ann.type === 'highlight' ? { ...ann, opacity } : ann,
                    );
                  }
                }}
              />
            </div>
          </>
        )}

        {/* Loupe Controls (4 Shapes + Optional Pointer + Zoom + Corner Radius) */}
        {!isMultiSelected && isLoupeContext && (
          <>
            <div className="field-col">
              <span>Formato da lupa</span>
              <div className="segmented-grid-2">
                {LOUPE_SHAPES.map(([shape, label]) => (
                  <button
                    key={shape}
                    type="button"
                    className={`segmented-btn ${currentLoupeShape === shape ? 'active' : ''}`}
                    onClick={() => {
                      onChangeDefaults({ loupeShape: shape });
                      if (selectedAnnotation?.type === 'loupe') {
                        onUpdateAnnotation(selectedAnnotation.id, (ann) =>
                          ann.type === 'loupe' ? reshapeLoupe(ann, shape) : ann,
                        );
                      }
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {currentLoupeShape === 'free' && (
                <span className="field-hint">
                  Use as 8 alças (esquerda, direita, cima, baixo e cantos) para redimensionar livremente.
                </span>
              )}
            </div>

            <div className="field-col">
              <div className="field-row">
                <span>Seta apontadora</span>
                <button
                  type="button"
                  className={`toggle-btn ${currentLoupePointer ? 'on' : ''}`}
                  onClick={() => {
                    const nextVal = !currentLoupePointer;
                    onChangeDefaults({ loupeShowPointer: nextVal });
                    if (selectedAnnotation?.type === 'loupe') {
                      onUpdateAnnotation(selectedAnnotation.id, (ann) => {
                        if (ann.type !== 'loupe') return ann;
                        if (!nextVal) {
                          return { ...ann, showPointer: false };
                        }
                        const cx = ann.x + ann.width / 2;
                        const cy = ann.y + ann.height / 2;
                        const existingDist = Math.hypot(
                          (ann.pointerX ?? cx) - cx,
                          (ann.pointerY ?? cy) - cy,
                        );
                        return {
                          ...ann,
                          showPointer: true,
                          pointerX:
                            existingDist > 20 ? ann.pointerX : Math.max(12, ann.x - 48),
                          pointerY:
                            existingDist > 20 ? ann.pointerY : ann.y + ann.height + 36,
                        };
                      });
                    }
                  }}
                >
                  <span className="toggle-knob" />
                </button>
              </div>
              <span className="field-hint">
                {currentLoupePointer
                  ? 'A ponta da seta define o ponto ampliado; arraste a lupa para o lado sem cobrir o original.'
                  : 'Modo direto: posicione a lupa diretamente sobre o elemento a ampliar.'}
              </span>
            </div>

            <div className="field-col">
              <div className="field-row">
                <span>Ampliação (Zoom)</span>
                <span>
                  {(selectedAnnotation?.type === 'loupe'
                    ? selectedAnnotation.zoom
                    : defaults.loupeZoom
                  ).toFixed(1)}
                  ×
                </span>
              </div>
              <input
                type="range"
                min={1.5}
                max={5}
                step={0.25}
                className="range-input"
                value={
                  selectedAnnotation?.type === 'loupe'
                    ? selectedAnnotation.zoom
                    : defaults.loupeZoom
                }
                onChange={(e) => {
                  const zoom = Number(e.target.value);
                  onChangeDefaults({ loupeZoom: zoom });
                  if (selectedAnnotation?.type === 'loupe') {
                    onUpdateAnnotation(selectedAnnotation.id, (ann) =>
                      ann.type === 'loupe' ? { ...ann, zoom } : ann,
                    );
                  }
                }}
              />
            </div>

            {selectedAnnotation?.type === 'loupe' && selectedAnnotation.shape !== 'circle' && (
              <div className="field-col">
                <div className="field-row">
                  <span>Arredondamento</span>
                  <span>{selectedAnnotation.borderRadius}px</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={32}
                  className="range-input"
                  value={selectedAnnotation.borderRadius}
                  onChange={(e) => {
                    const borderRadius = Number(e.target.value);
                    onUpdateAnnotation(selectedAnnotation.id, (ann) =>
                      ann.type === 'loupe' ? { ...ann, borderRadius } : ann,
                    );
                  }}
                />
              </div>
            )}
          </>
        )}

        {/* Text content editor */}
        {selectedAnnotation?.type === 'text' && (
          <>
            <div className="field-col">
              <span>Texto</span>
              <textarea
                rows={2}
                className="text-input"
                value={selectedAnnotation.text}
                onChange={(e) =>
                  onUpdateAnnotation(selectedAnnotation.id, (ann) =>
                    ann.type === 'text' ? { ...ann, text: e.target.value } : ann,
                  )
                }
              />
            </div>
            <div className="field-col">
              <div className="field-row">
                <span>Tamanho da fonte</span>
                <span>{selectedAnnotation.fontSize}px</span>
              </div>
              <input
                type="range"
                min={12}
                max={64}
                className="range-input"
                value={selectedAnnotation.fontSize}
                onChange={(e) => {
                  const fontSize = Number(e.target.value);
                  onChangeDefaults({ fontSize });
                  onUpdateAnnotation(selectedAnnotation.id, (ann) =>
                    ann.type === 'text' ? { ...ann, fontSize } : ann,
                  );
                }}
              />
            </div>
            <div className="field-row">
              <span>Fundo em pílula</span>
              <button
                type="button"
                className={`toggle-btn ${selectedAnnotation.backgroundColor ? 'on' : ''}`}
                onClick={() =>
                  onUpdateAnnotation(selectedAnnotation.id, (ann) => {
                    if (ann.type !== 'text') return ann;
                    const nextBg = ann.backgroundColor ? null : ann.color;
                    return {
                      ...ann,
                      backgroundColor: nextBg,
                      textColor: nextBg ? '#ffffff' : ann.color,
                    };
                  })
                }
              >
                <span className="toggle-knob" />
              </button>
            </div>
          </>
        )}

        {/* Step badge options */}
        {selectedAnnotation?.type === 'step' && (
          <>
            <div className="field-row">
              <span>Número do passo</span>
              <input
                type="number"
                min={1}
                max={99}
                className="text-input"
                style={{ width: 68, padding: '4px 8px' }}
                value={selectedAnnotation.number}
                onChange={(e) =>
                  onUpdateAnnotation(selectedAnnotation.id, (ann) =>
                    ann.type === 'step'
                      ? { ...ann, number: Math.max(1, Number(e.target.value) || 1) }
                      : ann,
                  )
                }
              />
            </div>
            <div className="field-col">
              <div className="field-row">
                <span>Raio do marcador</span>
                <span>{selectedAnnotation.radius}px</span>
              </div>
              <input
                type="range"
                min={12}
                max={34}
                className="range-input"
                value={selectedAnnotation.radius}
                onChange={(e) =>
                  onUpdateAnnotation(selectedAnnotation.id, (ann) =>
                    ann.type === 'step' ? { ...ann, radius: Number(e.target.value) } : ann,
                  )
                }
              />
            </div>
          </>
        )}

        {/* Blur / Pixelate / Solid Redact options */}
        {!isMultiSelected && isBlurContext && (
          <>
            <div className="field-col">
              <span>Modo de censura</span>
              <div className="segmented">
                {(
                  [
                    ['pixelate', 'Pixelizar'],
                    ['blur', 'Desfoque'],
                    ['redact', 'Tarja'],
                  ] as [BlurMode, string][]
                ).map(([mode, label]) => (
                  <button
                    key={mode}
                    type="button"
                    className={`segmented-btn ${currentBlurMode === mode ? 'active' : ''}`}
                    onClick={() => {
                      onChangeDefaults({ blurMode: mode });
                      if (selectedAnnotation?.type === 'blur') {
                        onUpdateAnnotation(selectedAnnotation.id, (ann) =>
                          ann.type === 'blur'
                            ? {
                                ...ann,
                                mode,
                                color: mode === 'redact' ? defaults.redactColor : ann.color,
                              }
                            : ann,
                        );
                      }
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {currentBlurMode === 'redact' && (
                <span className="field-hint">
                  Tarja 100% opaca: remove irreversivelmente dados sensíveis (LGPD, tokens, senhas).
                </span>
              )}
            </div>

            {currentBlurMode !== 'redact' && (
              <div className="field-col">
                <div className="field-row">
                  <span>Intensidade</span>
                  <span>
                    {selectedAnnotation?.type === 'blur'
                      ? selectedAnnotation.strength
                      : defaults.blurStrength}
                  </span>
                </div>
                <input
                  type="range"
                  min={6}
                  max={26}
                  className="range-input"
                  value={
                    selectedAnnotation?.type === 'blur'
                      ? selectedAnnotation.strength
                      : defaults.blurStrength
                  }
                  onChange={(e) => {
                    const strength = Number(e.target.value);
                    onChangeDefaults({ blurStrength: strength });
                    if (selectedAnnotation?.type === 'blur') {
                      onUpdateAnnotation(selectedAnnotation.id, (ann) =>
                        ann.type === 'blur' ? { ...ann, strength } : ann,
                      );
                    }
                  }}
                />
              </div>
            )}
          </>
        )}

        {/* Stroke width */}
        {!isMultiSelected &&
          !isBlurContext &&
          !isHighlightContext &&
          !isStampContext &&
          selectedAnnotation?.type !== 'text' &&
          selectedAnnotation?.type !== 'step' &&
          activeTool !== 'text' &&
          activeTool !== 'step' &&
          activeTool !== 'crop' && (
            <div className="field-col">
              <div className="field-row">
                <span>
                  {isLoupeContext || isSpotlightContext ? 'Espessura da borda' : 'Espessura'}
                </span>
                <span>{activeStroke}px</span>
              </div>
              <input
                type="range"
                min={isSpotlightContext ? 0 : 1}
                max={isSpotlightContext ? 8 : 14}
                className="range-input"
                value={activeStroke}
                onChange={(e) => setStroke(Number(e.target.value))}
              />
            </div>
          )}

        {/* Fill toggle + independent Fill Color + Filter/Blend Mode options for Rect & Ellipse */}
        {!isMultiSelected && isShapeWithFillContext && (() => {
          const isFilled =
            selectedAnnotation &&
            (selectedAnnotation.type === 'rectangle' || selectedAnnotation.type === 'ellipse')
              ? Boolean(selectedAnnotation.fillColor)
              : defaults.filled;
          const currentFillColor =
            selectedAnnotation &&
            (selectedAnnotation.type === 'rectangle' || selectedAnnotation.type === 'ellipse') &&
            selectedAnnotation.fillColor
              ? selectedAnnotation.fillColor
              : defaults.fillColor;
          const currentFillBlend: BlendMode =
            selectedAnnotation &&
            (selectedAnnotation.type === 'rectangle' || selectedAnnotation.type === 'ellipse')
              ? (selectedAnnotation.fillBlendMode ?? 'multiply')
              : defaults.fillBlendMode;
          const currentFillOpacity =
            selectedAnnotation &&
            (selectedAnnotation.type === 'rectangle' || selectedAnnotation.type === 'ellipse')
              ? (selectedAnnotation.fillOpacity ?? 0.9)
              : defaults.fillOpacity;

          return (
            <>
              <div className="field-row">
                <span>Preenchimento</span>
                <button
                  type="button"
                  className={`toggle-btn ${isFilled ? 'on' : ''}`}
                  onClick={() => {
                    if (
                      selectedAnnotation &&
                      (selectedAnnotation.type === 'rectangle' ||
                        selectedAnnotation.type === 'ellipse')
                    ) {
                      onUpdateAnnotation(selectedAnnotation.id, (ann) => {
                        if (ann.type !== 'rectangle' && ann.type !== 'ellipse') return ann;
                        return {
                          ...ann,
                          fillColor: ann.fillColor ? null : defaults.fillColor,
                          fillBlendMode: ann.fillBlendMode ?? defaults.fillBlendMode,
                          fillOpacity: ann.fillOpacity ?? defaults.fillOpacity,
                        };
                      });
                    } else {
                      onChangeDefaults({ filled: !defaults.filled });
                    }
                  }}
                >
                  <span className="toggle-knob" />
                </button>
              </div>

              {isFilled && (
                <>
                  <ColorPicker
                    label="Cor do preenchimento"
                    value={currentFillColor}
                    onChange={(fillColor) => {
                      onChangeDefaults({ fillColor });
                      if (
                        selectedAnnotation &&
                        (selectedAnnotation.type === 'rectangle' ||
                          selectedAnnotation.type === 'ellipse')
                      ) {
                        onUpdateAnnotation(selectedAnnotation.id, (ann) =>
                          ann.type === 'rectangle' || ann.type === 'ellipse'
                            ? { ...ann, fillColor }
                            : ann,
                        );
                      }
                    }}
                  />
                  <div className="field-col">
                    <span>Filtro do preenchimento</span>
                    <div className="blend-mode-grid">
                      {BLEND_MODES.map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          className={`segmented-btn ${currentFillBlend === m.id ? 'active' : ''}`}
                          onClick={() => {
                            onChangeDefaults({ fillBlendMode: m.id });
                            if (
                              selectedAnnotation &&
                              (selectedAnnotation.type === 'rectangle' ||
                                selectedAnnotation.type === 'ellipse')
                            ) {
                              onUpdateAnnotation(selectedAnnotation.id, (ann) =>
                                ann.type === 'rectangle' || ann.type === 'ellipse'
                                  ? { ...ann, fillBlendMode: m.id }
                                  : ann,
                              );
                            }
                          }}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="field-col">
                    <div className="field-row">
                      <span>Intensidade do preenchimento</span>
                      <span>{Math.round(currentFillOpacity * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0.15}
                      max={1}
                      step={0.05}
                      className="range-input"
                      value={currentFillOpacity}
                      onChange={(e) => {
                        const fillOpacity = Number(e.target.value);
                        onChangeDefaults({ fillOpacity });
                        if (
                          selectedAnnotation &&
                          (selectedAnnotation.type === 'rectangle' ||
                            selectedAnnotation.type === 'ellipse')
                        ) {
                          onUpdateAnnotation(selectedAnnotation.id, (ann) =>
                            ann.type === 'rectangle' || ann.type === 'ellipse'
                              ? { ...ann, fillOpacity }
                              : ann,
                          );
                        }
                      }}
                    />
                  </div>
                </>
              )}
            </>
          );
        })()}
      </div>

      {/* QA Audit Footer / Evidence Bar */}
      <div className="inspector-section">
        <div className="inspector-heading">
          <span>Rodapé de Evidência</span>
          <button
            type="button"
            className={`toggle-btn ${evidenceFooter.enabled ? 'on' : ''}`}
            onClick={() => onChangeEvidenceFooter({ enabled: !evidenceFooter.enabled })}
            title="Adicionar faixa discreta com Data/Hora, Ticket e Ambiente na base da imagem"
          >
            <span className="toggle-knob" />
          </button>
        </div>

        {evidenceFooter.enabled && (
          <>
            <div className="field-col">
              <span>ID do Teste / Ticket</span>
              <input
                type="text"
                className="text-input"
                placeholder="Ex.: CT-042 · BUG-128"
                value={evidenceFooter.ticketId}
                onChange={(e) => onChangeEvidenceFooter({ ticketId: e.target.value })}
              />
            </div>

            <div className="field-col">
              <span>Ambiente</span>
              <div className="env-pill-grid">
                {ENVIRONMENTS.map((env) => (
                  <button
                    key={env || 'none'}
                    type="button"
                    className={`segmented-btn ${evidenceFooter.environment === env ? 'active' : ''}`}
                    onClick={() => onChangeEvidenceFooter({ environment: env })}
                  >
                    {env || '—'}
                  </button>
                ))}
              </div>
            </div>

            <div className="field-col">
              <span>Status no rodapé</span>
              <div className="stamp-preset-grid">
                <button
                  type="button"
                  className={`stamp-preset-btn ${evidenceFooter.status === '' ? 'active' : ''}`}
                  onClick={() => onChangeEvidenceFooter({ status: '' })}
                >
                  <span>Nenhum</span>
                </button>
                {STAMP_PRESETS.map((p) => (
                  <button
                    key={p.kind}
                    type="button"
                    className={`stamp-preset-btn ${evidenceFooter.status === p.kind ? 'active' : ''}`}
                    style={{
                      borderColor:
                        evidenceFooter.status === p.kind ? p.color : 'rgba(255,255,255,0.12)',
                      background:
                        evidenceFooter.status === p.kind
                          ? `${p.color}30`
                          : 'rgba(255,255,255,0.04)',
                    }}
                    onClick={() => onChangeEvidenceFooter({ status: p.kind })}
                  >
                    <span className="stamp-dot" style={{ background: p.color }} />
                    <span>{p.label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="field-col">
              <span>Nota / Build (opcional)</span>
              <input
                type="text"
                className="text-input"
                placeholder="Ex.: v2.4.1 · Chrome"
                value={evidenceFooter.customNote}
                onChange={(e) => onChangeEvidenceFooter({ customNote: e.target.value })}
              />
            </div>

            <div className="field-row">
              <span>Exibir Data/Hora</span>
              <button
                type="button"
                className={`toggle-btn ${evidenceFooter.showTimestamp ? 'on' : ''}`}
                onClick={() =>
                  onChangeEvidenceFooter({ showTimestamp: !evidenceFooter.showTimestamp })
                }
              >
                <span className="toggle-knob" />
              </button>
            </div>

            <div className="field-col">
              <span>Tema do rodapé</span>
              <div className="segmented">
                <button
                  type="button"
                  className={`segmented-btn ${evidenceFooter.theme === 'dark' ? 'active' : ''}`}
                  onClick={() => onChangeEvidenceFooter({ theme: 'dark' })}
                >
                  Escuro
                </button>
                <button
                  type="button"
                  className={`segmented-btn ${evidenceFooter.theme === 'light' ? 'active' : ''}`}
                  onClick={() => onChangeEvidenceFooter({ theme: 'light' })}
                >
                  Claro
                </button>
              </div>
            </div>
          </>
        )}
      </div>

      {/* Modern Frame / Background Beautifier */}
      <div className="inspector-section">
        <div className="inspector-heading">
          <span>Moldura & Fundo</span>
          <button
            type="button"
            className={`toggle-btn ${frameStyle.enabled ? 'on' : ''}`}
            onClick={() => onChangeFrameStyle({ enabled: !frameStyle.enabled })}
            title="Ativar fundo moderno, bordas arredondadas e sombra"
          >
            <span className="toggle-knob" />
          </button>
        </div>

        {frameStyle.enabled && (
          <>
            <div className="field-col">
              <div className="field-row">
                <span>Espaçamento</span>
                <span>{frameStyle.padding}px</span>
              </div>
              <input
                type="range"
                min={0}
                max={96}
                step={4}
                className="range-input"
                value={frameStyle.padding}
                onChange={(e) => onChangeFrameStyle({ padding: Number(e.target.value) })}
              />
            </div>

            <div className="field-col">
              <div className="field-row">
                <span>Cantos arredondados</span>
                <span>{frameStyle.borderRadius}px</span>
              </div>
              <input
                type="range"
                min={0}
                max={28}
                className="range-input"
                value={frameStyle.borderRadius}
                onChange={(e) => onChangeFrameStyle({ borderRadius: Number(e.target.value) })}
              />
            </div>

            <div className="field-col">
              <span>Sombra</span>
              <div className="segmented">
                {(
                  [
                    ['none', 'Sem'],
                    ['soft', 'Suave'],
                    ['deep', 'Profunda'],
                  ] as [FrameShadowKind, string][]
                ).map(([kind, label]) => (
                  <button
                    key={kind}
                    type="button"
                    className={`segmented-btn ${frameStyle.shadow === kind ? 'active' : ''}`}
                    onClick={() => onChangeFrameStyle({ shadow: kind })}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="field-col">
              <span>Fundo</span>
              <div className="segmented">
                {(
                  [
                    ['gradient', 'Gradiente'],
                    ['solid', 'Sólido'],
                    ['none', 'Transp.'],
                  ] as [FrameBackgroundKind, string][]
                ).map(([kind, label]) => (
                  <button
                    key={kind}
                    type="button"
                    className={`segmented-btn ${frameStyle.backgroundKind === kind ? 'active' : ''}`}
                    onClick={() => onChangeFrameStyle({ backgroundKind: kind })}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {frameStyle.backgroundKind === 'gradient' && (
              <div className="gradient-swatches">
                {GRADIENT_PRESETS.map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    className={`gradient-swatch ${frameStyle.gradientId === g.id ? 'active' : ''}`}
                    style={{
                      background: `linear-gradient(${g.angleDeg}deg, ${g.stops.filter(Boolean).join(', ')})`,
                    }}
                    title={g.name}
                    onClick={() => onChangeFrameStyle({ gradientId: g.id })}
                  />
                ))}
              </div>
            )}

            {frameStyle.backgroundKind === 'solid' && (
              <ColorPicker
                label="Cor do fundo"
                value={frameStyle.backgroundColor}
                onChange={(color) => onChangeFrameStyle({ backgroundColor: color })}
              />
            )}
          </>
        )}
      </div>

      {/* Export Controls */}
      <div className="inspector-section">
        <div className="inspector-heading">
          <span>Exportação</span>
        </div>

        <div className="segmented">
          <button
            type="button"
            className={`segmented-btn ${exportFormat === 'png' ? 'active' : ''}`}
            onClick={() => onChangeExportFormat('png')}
          >
            PNG (Sem perdas)
          </button>
          <button
            type="button"
            className={`segmented-btn ${exportFormat === 'jpeg' ? 'active' : ''}`}
            onClick={() => onChangeExportFormat('jpeg')}
          >
            JPG
          </button>
        </div>

        {exportFormat === 'jpeg' && (
          <div className="field-col">
            <div className="field-row">
              <span>Qualidade JPG</span>
              <span>{Math.round(exportQuality * 100)}%</span>
            </div>
            <input
              type="range"
              min={0.5}
              max={1}
              step={0.02}
              className="range-input"
              value={exportQuality}
              onChange={(e) => onChangeExportQuality(Number(e.target.value))}
            />
          </div>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 4 }}>
          <button type="button" className="btn btn-primary" onClick={onCopyImage}>
            <IconCopy />
            <span>Copiar Imagem (Ctrl+C)</span>
          </button>
          <button type="button" className="btn btn-secondary" onClick={onExportImage}>
            <IconDownload />
            <span>Salvar como {exportFormat.toUpperCase()}...</span>
          </button>
        </div>
      </div>
    </aside>
  );
};
