import React from 'react';
import { render } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { Snow } from 'react-weather-effects';
import {
  createSeededRandom,
  TickerCtx,
  type DrawFn,
  type FrameState,
  type TickerContext,
} from '@react-weather-effects/core';

const BOX = { left: 100, top: 300, width: 600, height: 80 };

function createHarness(box = { ...BOX }) {
  const ctx = document.createElement('canvas').getContext('2d')!;
  const element = document.createElement('div');
  element.getBoundingClientRect = () => box as DOMRect;
  const frame: FrameState = {
    ctx, random: createSeededRandom('settle'), dt: 0, isAnimating: true, timestamp: 0,
    width: 800, height: 600, dpr: 1,
    budget: { maxParticles: 300, quality: 'medium', dpr: 1 },
    wind: { x: 0, y: 0 }, pointer: null,
  };
  let callback: DrawFn | null = null;
  const ticker: TickerContext = {
    getBudget: () => frame.budget,
    invalidate: vi.fn(),
    trackAsset: () => () => {},
    register: (_layer, draw) => {
      callback = draw;
      return () => { callback = null; };
    },
  };
  // The drift outline is the only thing Snow draws with lineTo.
  const outline = vi.spyOn(ctx, 'lineTo');
  const draw = () => {
    outline.mockClear();
    callback!(frame);
    return outline.mock.calls.map(([x, y]) => ({ x, y }));
  };
  const run = (seconds: number) => {
    Object.assign(frame, { dt: 0.05 });
    for (let t = 0; t < seconds; t += 0.05) draw();
    Object.assign(frame, { dt: 0 });
    return draw();
  };
  const show = (props: React.ComponentProps<typeof Snow>) => (
    <TickerCtx.Provider value={ticker}><Snow intensity={1} {...props} /></TickerCtx.Provider>
  );
  return { box, element, frame, ticker, draw, run, show };
}

const peak = (points: { y: number }[], top = BOX.top) =>
  points.length ? top - Math.min(...points.map((p) => p.y)) : 0;

describe('Snow settleOn', () => {
  afterEach(() => { vi.restoreAllMocks(); });

  it('draws nothing extra without settleOn', () => {
    const h = createHarness();
    render(h.show({}));
    expect(h.run(5)).toHaveLength(0);
  });

  it('starts bare, then piles up on the top edge without exceeding settleDepth', () => {
    const h = createHarness();
    render(h.show({ settleOn: { current: h.element }, settleDepth: 10 }));
    expect(peak(h.draw())).toBe(0);
    const early = peak(h.run(3));
    const late = peak(h.run(60));
    expect(early).toBeGreaterThan(0);
    expect(late).toBeGreaterThan(early);
    expect(late).toBeLessThanOrEqual(10);
  });

  it('keeps the pile when the element moves and resizes', () => {
    const h = createHarness();
    render(h.show({ settleOn: [{ current: h.element }] }));
    const before = peak(h.run(20));
    h.box.top = 200;
    h.box.width = 640;
    const points = h.draw();
    expect(peak(points, 200)).toBeCloseTo(before, 3);
    expect(Math.max(...points.map((p) => p.x))).toBe(740);
  });

  it('leaves steep rounded corners bare', () => {
    const h = createHarness();
    h.element.style.borderTopLeftRadius = '40px';
    h.element.style.borderTopRightRadius = '40px';
    render(h.show({ settleOn: { current: h.element } }));
    const points = h.run(60);
    for (const { x, y } of points.filter((p) => p.x <= 108 || p.x >= 692)) {
      expect(y).toBeGreaterThan(BOX.top + 10);
    }
  });

  it('melts when intensity fades to zero and starts bare again', () => {
    const h = createHarness();
    const settleOn = { current: h.element };
    const { rerender } = render(h.show({ settleOn, transitionDuration: 1000 }));
    const full = peak(h.run(30));
    rerender(h.show({ settleOn, transitionDuration: 1000, intensity: 0 }));
    expect(peak(h.run(0.5))).toBeLessThan(full);
    expect(h.run(1)).toHaveLength(0);
    rerender(h.show({ settleOn, transitionDuration: 1000 }));
    expect(peak(h.draw())).toBe(0);
  });

  it('shows settled snow in a static scene and redraws it on scroll', () => {
    const h = createHarness();
    Object.assign(h.frame, { isAnimating: false });
    const { unmount } = render(h.show({ settleOn: { current: h.element } }));
    expect(peak(h.draw())).toBeGreaterThan(0);

    const invalidate = vi.mocked(h.ticker.invalidate);
    invalidate.mockClear();
    window.dispatchEvent(new Event('scroll'));
    expect(invalidate).toHaveBeenCalledTimes(1);
    unmount();
    invalidate.mockClear();
    window.dispatchEvent(new Event('scroll'));
    expect(invalidate).not.toHaveBeenCalled();
  });

  it('ignores unmounted and hidden elements', () => {
    const h = createHarness({ ...BOX, width: 0, height: 0 });
    render(h.show({ settleOn: [{ current: null }, { current: h.element }] }));
    expect(h.run(2)).toHaveLength(0);
  });
});
