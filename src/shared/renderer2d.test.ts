import { describe, expect, it } from 'vitest';
import {
  clampCropRect,
  createDefaultScopeRegion,
  EVIDENCE_FOOTER_HEIGHT,
  getAnnotationBounds,
  getOutputDimensions,
  hitTestAnnotation,
  nextStepNumber,
  normalizeRect,
  reshapeLoupe,
  translateAnnotation,
} from './renderer2d';
import { DEFAULT_EVIDENCE_FOOTER, DEFAULT_FRAME_STYLE, type Annotation } from './types';

describe('BugShot renderer2d geometry & hit-testing', () => {
  it('normalizes inverted drag rectangles', () => {
    expect(normalizeRect(200, 150, 80, 30)).toEqual({
      x: 80,
      y: 30,
      width: 120,
      height: 120,
    });
  });

  it('clamps crop rectangles safely within image bounds', () => {
    expect(clampCropRect(null, 1920, 1080)).toEqual({
      x: 0,
      y: 0,
      width: 1920,
      height: 1080,
    });
    expect(clampCropRect({ x: -50, y: 100, width: 2500, height: 1200 }, 1920, 1080)).toEqual({
      x: 0,
      y: 100,
      width: 1920,
      height: 980,
    });
  });

  it('auto-increments numbered step annotations', () => {
    const anns: Annotation[] = [
      {
        id: 's1',
        type: 'step',
        x: 50,
        y: 50,
        number: 1,
        radius: 16,
        color: '#f43f5e',
        textColor: '#fff',
        strokeWidth: 3,
        opacity: 1,
      },
      {
        id: 's2',
        type: 'step',
        x: 120,
        y: 90,
        number: 3,
        radius: 16,
        color: '#f43f5e',
        textColor: '#fff',
        strokeWidth: 3,
        opacity: 1,
      },
    ];
    expect(nextStepNumber(anns)).toBe(4);
    expect(nextStepNumber([])).toBe(1);
  });

  it('hit-tests top-most overlapping annotations and arrows accurately', () => {
    const rect: Annotation = {
      id: 'r1',
      type: 'rectangle',
      x: 20,
      y: 20,
      width: 100,
      height: 80,
      color: '#6366f1',
      strokeWidth: 4,
      opacity: 1,
      fillColor: null,
      borderRadius: 6,
      shadow: true,
    };
    const arrow: Annotation = {
      id: 'a1',
      type: 'arrow',
      x1: 0,
      y1: 0,
      x2: 100,
      y2: 100,
      color: '#f43f5e',
      strokeWidth: 4,
      opacity: 1,
      shadow: true,
    };
    expect(hitTestAnnotation([rect, arrow], { x: 50, y: 50 })?.id).toBe('a1');
    expect(hitTestAnnotation([rect, arrow], { x: 105, y: 30 })?.id).toBe('r1');
    expect(hitTestAnnotation([rect, arrow], { x: 300, y: 300 })).toBeNull();
  });

  it('translates annotations cleanly and preserves bounds', () => {
    const arrow: Annotation = {
      id: 'a1',
      type: 'arrow',
      x1: 10,
      y1: 20,
      x2: 60,
      y2: 70,
      color: '#f43f5e',
      strokeWidth: 4,
      opacity: 1,
      shadow: true,
    };
    const moved = translateAnnotation(arrow, 15, -5);
    expect(getAnnotationBounds(moved)).toEqual({ x: 25, y: 15, width: 50, height: 50 });
  });

  it('computes output dimensions with and without frame padding', () => {
    const noFrame = getOutputDimensions(800, 600, { x: 100, y: 50, width: 400, height: 300 }, {
      ...DEFAULT_FRAME_STYLE,
      enabled: false,
      padding: 40,
    });
    expect(noFrame.width).toBe(400);
    expect(noFrame.height).toBe(300);

    const withFrame = getOutputDimensions(800, 600, { x: 100, y: 50, width: 400, height: 300 }, {
      ...DEFAULT_FRAME_STYLE,
      enabled: true,
      padding: 40,
    });
    expect(withFrame.width).toBe(480);
    expect(withFrame.height).toBe(380);
  });

  it('hit-tests circular, rectangular, square, and pointer loupe annotations accurately', () => {
    const circleLoupe: Annotation = {
      id: 'l1',
      type: 'loupe',
      x: 100,
      y: 100,
      width: 100,
      height: 100,
      shape: 'circle',
      zoom: 2.5,
      borderRadius: 12,
      shadow: true,
      showPointer: true,
      pointerX: 40,
      pointerY: 220,
      color: '#6366f1',
      strokeWidth: 3,
      opacity: 1,
    };
    const rectLoupe: Annotation = {
      id: 'l2',
      type: 'loupe',
      x: 260,
      y: 100,
      width: 160,
      height: 100,
      shape: 'rectangle',
      zoom: 2,
      borderRadius: 12,
      shadow: true,
      showPointer: false,
      pointerX: 340,
      pointerY: 150,
      color: '#f43f5e',
      strokeWidth: 3,
      opacity: 1,
    };
    // Center of circle hits; pointer tip hits; unrelated top-left corner misses
    expect(hitTestAnnotation([circleLoupe, rectLoupe], { x: 150, y: 150 })?.id).toBe('l1');
    expect(hitTestAnnotation([circleLoupe, rectLoupe], { x: 40, y: 220 })?.id).toBe('l1');
    expect(hitTestAnnotation([circleLoupe, rectLoupe], { x: 102, y: 102 })).toBeNull();
    // Corner inside rectangular loupe hits
    expect(hitTestAnnotation([circleLoupe, rectLoupe], { x: 264, y: 104 })?.id).toBe('l2');
    // Reshaping circle -> rectangle produces genuine 16:10 rectangle (not a square!)
    const reshaped = reshapeLoupe(circleLoupe, 'rectangle');
    expect(reshaped.width).toBeGreaterThan(reshaped.height);
    // Translation moves both lens and pointer cleanly
    const moved = translateAnnotation(circleLoupe, 20, -10);
    expect(getAnnotationBounds(moved)).toEqual({ x: 120, y: 90, width: 100, height: 100 });
    expect(moved.type === 'loupe' ? { x: moved.pointerX, y: moved.pointerY } : null).toEqual({
      x: 60,
      y: 210,
    });
  });

  it('supports spotlight, QA stamp hit-testing, and audit footer output height', () => {
    const spotlight: Annotation = {
      id: 'sp1',
      type: 'spotlight',
      x: 40,
      y: 60,
      width: 180,
      height: 110,
      dimOpacity: 0.65,
      borderRadius: 8,
      color: '#ffffff',
      strokeWidth: 2,
      opacity: 1,
    };
    const stamp: Annotation = {
      id: 'st1',
      type: 'stamp',
      x: 350,
      y: 120,
      kind: 'fail',
      label: 'FAIL',
      scale: 1,
      rotation: -6,
      style: 'badge',
      color: '#fb1c23',
      strokeWidth: 2,
      opacity: 1,
    };
    expect(hitTestAnnotation([spotlight, stamp], { x: 100, y: 100 })?.id).toBe('sp1');
    expect(hitTestAnnotation([spotlight, stamp], { x: 350, y: 120 })?.id).toBe('st1');

    const withFooter = getOutputDimensions(800, 600, null, DEFAULT_FRAME_STYLE, {
      ...DEFAULT_EVIDENCE_FOOTER,
      enabled: true,
      ticketId: 'CT-042',
    });
    expect(withFooter.footerHeight).toBe(EVIDENCE_FOOTER_HEIGHT);
    expect(withFooter.height).toBe(600 + EVIDENCE_FOOTER_HEIGHT);
  });

  it('supports region-scoped spotlight hit-testing and translation of both inner and outer bounds', () => {
    const focus = { x: 120, y: 200, width: 220, height: 60 };
    const scopeRegion = createDefaultScopeRegion(focus, 800, 600, 50);
    expect(scopeRegion).toEqual({ x: 70, y: 150, width: 320, height: 160 });

    const regionSpotlight: Annotation = {
      id: 'sp-reg',
      type: 'spotlight',
      ...focus,
      effect: 'blur',
      scope: 'region',
      scopeRegion,
      showOuterBorder: true,
      dimOpacity: 0.55,
      blurStrength: 10,
      borderRadius: 6,
      color: '#fb1c23',
      strokeWidth: 2,
      opacity: 1,
    };

    // Clicking inside outer blurred ring selects the region spotlight
    expect(hitTestAnnotation([regionSpotlight], { x: 80, y: 160 })?.id).toBe('sp-reg');
    // Clicking outside outer scopeRegion misses
    expect(hitTestAnnotation([regionSpotlight], { x: 20, y: 20 })).toBeNull();

    const moved = translateAnnotation(regionSpotlight, 10, 20);
    expect(moved.type === 'spotlight' ? moved.scopeRegion : null).toEqual({
      x: 80,
      y: 170,
      width: 320,
      height: 160,
    });
  });
});
