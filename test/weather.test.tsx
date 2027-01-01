import React from 'react';
import { act, render } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { presets, Rain, Weather, WeatherCanvas } from 'react-weather-effects';
import { type FrameScheduler, SchedulerCtx } from '@react-weather-effects/core';
import { scaleParticleLimit } from '../packages/core/src/budget';

let queue: Array<(timestamp: number) => void>;
const scheduler: FrameScheduler = {
  request: (callback) => queue.push(callback),
  cancel: () => { queue = []; },
};

beforeEach(() => {
  queue = [];
});

afterEach(() => vi.unstubAllGlobals());

function renderScene(scene: React.ReactElement) {
  const wrap = (node: React.ReactElement) => (
    <SchedulerCtx.Provider value={scheduler}>{node}</SchedulerCtx.Provider>
  );
  const view = render(wrap(scene));
  const ctx = view.container.querySelector('canvas')!.getContext('2d')!;
  let time = 0;
  /** Advance one frame and count what it drew: three strokes per raindrop, one image per flake. */
  const step = (ms: number) => {
    const stroke = ctx.stroke as unknown as { mock: { calls: unknown[] } };
    const drawImage = ctx.drawImage as unknown as { mock: { calls: unknown[] } };
    stroke.mock.calls.length = drawImage.mock.calls.length = 0;
    time += ms;
    act(() => { for (const callback of queue.splice(0)) callback(time); });
    return { drops: stroke.mock.calls.length / 3, flakes: drawImage.mock.calls.length };
  };
  return { step, rerender: (node: React.ReactElement) => view.rerender(wrap(node)) };
}

describe('Weather', () => {
  it('renders a named preset, or a custom scene, in one component', () => {
    expect(renderScene(<Weather preset="drizzle" />).step(16).drops).toBeGreaterThan(0);
    queue = [];
    expect(renderScene(<Weather preset={{ rain: { intensity: 1 } }} />).step(16).drops).toBeGreaterThan(0);
    queue = [];
    expect(renderScene(<Weather preset={{}} />).step(16)).toEqual({ drops: 0, flakes: 0 });
  });

  it('fades between presets, and switches immediately with transitionDuration={0}', () => {
    const { step, rerender } = renderScene(<Weather preset="drizzle" />);
    step(16);
    rerender(<Weather preset="snowfall" />);
    const midFade = step(50);
    expect(midFade.drops).toBeGreaterThan(0);
    expect(midFade.flakes).toBeGreaterThan(0);
    for (let i = 0; i < 9; i++) step(100);
    expect(step(16).drops).toBe(0);

    rerender(<Weather preset="drizzle" transitionDuration={0} />);
    const switched = step(16);
    expect(switched.drops).toBeGreaterThan(0);
    expect(switched.flakes).toBe(0);
  });

  it('draws extra effects passed as children', () => {
    const { step } = renderScene(<Weather preset={{}}><Rain intensity={0.5} /></Weather>);
    expect(step(16).drops).toBeGreaterThan(0);
  });

  it('server-renders every preset', () => {
    for (const name of Object.keys(presets) as (keyof typeof presets)[]) {
      expect(renderToString(<Weather preset={name} />)).toContain('<canvas');
    }
  });
});

describe('particle counts follow canvas size', () => {
  it('scales the limit with size, within bounds', () => {
    expect(scaleParticleLimit(300, 1440, 900)).toBe(300);
    expect(scaleParticleLimit(300, 390, 844)).toBe(150);
    expect(scaleParticleLimit(300, 390, 788)).toBe(150); // mobile address bar showing
    expect(scaleParticleLimit(300, 3840, 2160)).toBe(450);
    expect(scaleParticleLimit(150, 20, 20)).toBe(25);
  });

  it('starts at the scaled count instead of fading down to it', () => {
    vi.stubGlobal('innerWidth', 390);
    vi.stubGlobal('innerHeight', 844);
    const { step } = renderScene(
      <WeatherCanvas><Rain intensity={1} transitionDuration={800} /></WeatherCanvas>,
    );
    step(16);
    expect(step(16).drops).toBe(150);
  });
});
