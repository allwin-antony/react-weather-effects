import React from 'react';
import { render } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { Rain } from 'react-weather-effects';
import {
  createSeededRandom,
  type FrameState,
  PARTICLE_STRIDE,
  TickerCtx,
  type DrawFn,
  type TickerContext,
} from '@react-weather-effects/core';
import { collide, createRunoff, trackRunoff, updateRunoff } from '../packages/effects/src/runoff';

const BOX = { left: 100, top: 300, width: 600, height: 80 };

function createFrame(): FrameState {
  return {
    ctx: document.createElement('canvas').getContext('2d')!,
    random: createSeededRandom('runoff'), dt: 1 / 60, isAnimating: true, timestamp: 0,
    width: 800, height: 600, dpr: 1,
    budget: { maxParticles: 300, quality: 'medium', dpr: 1 },
    wind: { x: 0, y: 0 }, pointer: null,
  };
}

function createTarget(box: typeof BOX, radius = 0) {
  const element = document.createElement('div');
  for (const corner of ['TopLeft', 'TopRight', 'BottomLeft', 'BottomRight'] as const) {
    element.style[`border${corner}Radius`] = `${radius}px`;
  }
  element.getBoundingClientRect = () => box as DOMRect;
  return { current: element };
}

function setup(radius = 0, box = { ...BOX }) {
  const frame = createFrame();
  const runoff = createRunoff();
  const targets = [createTarget(box, radius)];
  trackRunoff(runoff, targets, frame);
  const surface = runoff.visible[0];
  const droplets = () => {
    const live = [];
    for (let base = 0; base < runoff.droplets.length; base += PARTICLE_STRIDE) {
      const [x, y, vx, vy, radius, , life] = runoff.droplets.subarray(base, base + PARTICLE_STRIDE);
      if (life > 0) live.push({ x, y, vx, vy, radius });
    }
    return live;
  };
  const water = () => surface.thickness.reduce((sum, h) => sum + h * surface.spacing, 0);
  return { frame, runoff, targets, box, surface, droplets, water };
}

describe('rain runoff', () => {
  it('outlines the element with unit normals that face outward', () => {
    const { surface } = setup(20);
    for (let i = 0; i < surface.x.length; i++) {
      expect(Math.hypot(surface.nx[i], surface.ny[i])).toBeCloseTo(1);
      const outward = (surface.x[i] - 300) * surface.nx[i] + (surface.y[i] - 40) * surface.ny[i];
      expect(outward).toBeGreaterThan(0);
      expect(surface.x[i]).toBeGreaterThanOrEqual(-0.01);
      expect(surface.x[i]).toBeLessThanOrEqual(600.01);
      expect(surface.y[i]).toBeGreaterThanOrEqual(-0.01);
      expect(surface.y[i]).toBeLessThanOrEqual(80.01);
    }
  });

  it('splashes up from the top, and sideways from a side', () => {
    const top = setup();
    expect(collide(top.runoff, 400, 290, 0, 20, 4, 1, top.frame)).toBe(true);
    expect(top.droplets().length).toBeGreaterThanOrEqual(2);
    for (const drop of top.droplets()) {
      expect(drop.vy).toBeLessThan(0);
      expect(drop.y).toBeLessThan(300);
    }
    expect(top.water()).toBeCloseTo(4, 3);

    const side = setup();
    expect(collide(side.runoff, 90, 330, 20, 10, 4, 1, side.frame)).toBe(true);
    for (const drop of side.droplets()) expect(drop.x).toBeLessThan(100);
  });

  it('catches drops that would cross a thin element in one frame, and misses rounded-off corners', () => {
    const thin = setup(0, { ...BOX, height: 2 });
    expect(collide(thin.runoff, 400, 250, 0, 120, 4, 1, thin.frame)).toBe(true);
    const round = setup(40);
    expect(collide(round.runoff, 101, 290, 0, 20, 4, 1, round.frame)).toBe(false);
  });

  it('removes drops already inside the element without a splash', () => {
    const { runoff, frame, droplets, water } = setup();
    expect(collide(runoff, 400, 340, 0, 20, 4, 1, frame)).toBe(true);
    expect(droplets()).toHaveLength(0);
    expect(water()).toBe(0);
  });

  it.each([0, 20])('runs water off both sides and drips it from the bottom (radius %s)', (radius) => {
    const { runoff, frame, surface, droplets, water } = setup(radius);
    const falling = { left: 0, right: 0 };
    let deepest = 0;
    for (let i = 0; i < 1200; i++) {
      collide(runoff, 110 + frame.random() * 580, 290, 0, 20, 8, 0, frame);
      updateRunoff(runoff, frame);
      deepest = Math.max(deepest, ...surface.thickness);
      for (const drop of droplets()) {
        expect(drop.y).toBeGreaterThan(380);
        falling[drop.x < 400 ? 'left' : 'right']++;
      }
    }
    expect(falling.left).toBeGreaterThan(0);
    expect(falling.right).toBeGreaterThan(0);
    expect(deepest).toBeLessThanOrEqual(6);
    // 9,600 square pixels landed; only a thin film may remain.
    expect(water()).toBeLessThan(3000);

    for (let i = 0; i < 60 * 40; i++) updateRunoff(runoff, frame);
    expect(water()).toBeLessThan(1);
    expect(droplets()).toHaveLength(0);
  });

  it.each([0, 20])('dries every hanging drip soon after the rain stops (radius %s)', (radius) => {
    const { runoff, frame, surface } = setup(radius);
    for (let i = 0; i < 60 * 10; i++) {
      collide(runoff, 110 + frame.random() * 580, 290, 0, 20, 8, 0, frame);
      updateRunoff(runoff, frame);
    }
    const drips = surface.drips.flat();
    expect(drips.some((drip) => drip.volume > 0)).toBe(true);
    let seconds = 0;
    while (drips.some((drip) => drip.volume > 0) && seconds < 60) {
      updateRunoff(runoff, frame);
      seconds += frame.dt;
    }
    expect(seconds).toBeLessThan(15);
  });

  it('dries drips that get no water while rain keeps falling from the others', () => {
    const { runoff, frame, surface, droplets } = setup(20);
    const rain = (seconds: number) => {
      let falling = 0;
      for (let i = 0; i < 60 * seconds; i++) {
        collide(runoff, 110 + frame.random() * 580, 290, 0, 20, 8, 0, frame);
        updateRunoff(runoff, frame);
        falling += droplets().length;
      }
      return falling;
    };
    rain(8);
    const unfed = surface.drips.flatMap((drips) => {
      const [, ...others] = [...drips].sort((a, b) => b.volume / b.limit - a.volume / a.limit);
      for (const drip of others) drip.volume = drip.limit * 0.1;
      return others;
    });
    expect(rain(4)).toBeGreaterThan(0);
    for (const drip of unfed) expect(drip.volume).toBe(0);
  });

  it('pushes water downwind', () => {
    const { runoff, frame, surface } = setup();
    frame.wind = { x: 2, y: 0 };
    for (let i = 0; i < 120; i++) {
      collide(runoff, 400, 290, 0, 20, 8, 0, frame);
      updateRunoff(runoff, frame);
    }
    const middle = surface.thickness.length / 2;
    const sum = (from: number, to: number) => surface.thickness.slice(from, to).reduce((a, b) => a + b, 0);
    expect(sum(middle, middle * 2)).toBeGreaterThan(sum(0, middle) * 1.1);
  });

  it('keeps its water when the element grows', () => {
    const { runoff, frame, targets, box, water, surface } = setup();
    for (let x = 110; x < 690; x += 4) collide(runoff, x, 290, 0, 20, 8, 0, frame);
    const before = water();
    box.height = 120;
    trackRunoff(runoff, targets, frame);
    expect(surface.height).toBe(120);
    expect(water()).toBeGreaterThan(before * 0.8);
  });
});

describe('Rain collideWith', () => {
  afterEach(() => { vi.restoreAllMocks(); });

  function mount(props: React.ComponentProps<typeof Rain>) {
    const frame = createFrame();
    let callback: DrawFn | null = null;
    const ticker: TickerContext = {
      getBudget: () => frame.budget, invalidate: vi.fn(), trackAsset: () => () => {},
      register: (_layer, draw) => { callback = draw; return () => { callback = null; }; },
    };
    render(<TickerCtx.Provider value={ticker}><Rain intensity={1} angle={0} {...props} /></TickerCtx.Provider>);
    const moves = vi.spyOn(frame.ctx, 'moveTo');
    const fills = vi.spyOn(frame.ctx, 'fill');
    const draw = (dt: number) => {
      moves.mockClear();
      fills.mockClear();
      callback!({ ...frame, dt });
      const inside = moves.mock.calls.filter(([x, y]) => x > 101 && x < 699 && y > 301 && y < 379).length;
      return { inside, fills: fills.mock.calls.length };
    };
    return { frame, draw };
  }

  it('keeps rain out of the element and wets it', () => {
    const { draw } = mount({ collideWith: createTarget({ ...BOX }) });
    let wet = 0;
    for (let i = 0; i < 120; i++) {
      const drawn = draw(1 / 60);
      expect(drawn.inside).toBe(0);
      wet += drawn.fills;
    }
    expect(wet).toBeGreaterThan(0);
  });

  it('falls straight through without collideWith', () => {
    const { draw } = mount({});
    let inside = 0;
    for (let i = 0; i < 60; i++) {
      const drawn = draw(1 / 60);
      inside += drawn.inside;
      expect(drawn.fills).toBe(0);
    }
    expect(inside).toBeGreaterThan(0);
  });

  it('shows a wet element in a static scene', () => {
    const { frame, draw } = mount({ collideWith: [createTarget({ ...BOX }), { current: null }] });
    frame.isAnimating = false;
    const drawn = draw(0);
    expect(drawn.inside).toBe(0);
    expect(drawn.fills).toBeGreaterThan(0);
  });

  it('leaves the element dry in a static scene without rain', () => {
    const { frame, draw } = mount({ intensity: 0, collideWith: createTarget({ ...BOX }) });
    frame.isAnimating = false;
    expect(draw(0).fills).toBe(0);
  });
});
