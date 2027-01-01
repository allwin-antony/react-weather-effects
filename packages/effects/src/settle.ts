import type { FrameState } from '@react-weather-effects/core';

/** Any React ref to a DOM element. */
export interface SettleTarget {
  readonly current: Element | null;
}

/** Horizontal distance between height samples, in CSS pixels. */
const STEP = 4;

interface Drift {
  /** Canvas-space position of the element's top-left corner, refreshed every frame. */
  left: number;
  top: number;
  width: number;
  height: number;
  depth: number;
  /** Per column: drop from the element's top caused by its rounded corners. */
  edge: Float32Array;
  /** Per column: the most snow it can hold. */
  limit: Float32Array;
  snow: Float32Array;
  simulated: boolean;
}

export interface SnowDrifts {
  byElement: WeakMap<Element, Drift>;
  /** Drifts whose element is currently rendered. */
  visible: Drift[];
}

export function createSnowDrifts(): SnowDrifts {
  return { byElement: new WeakMap(), visible: [] };
}

function shapeDrift(drift: Drift, element: Element): void {
  const { width, height, depth } = drift;
  const style = getComputedStyle(element);
  const radius = (value: string) => {
    const size = parseFloat(value) || 0;
    return Math.min(value.includes('%') ? (size / 100) * width : size, width / 2, height / 2);
  };
  const leftRadius = radius(style.borderTopLeftRadius);
  const rightRadius = radius(style.borderTopRightRadius);
  const columns = Math.floor(width / STEP) + 1;
  const previous = drift.snow;
  drift.edge = new Float32Array(columns);
  drift.limit = new Float32Array(columns);
  drift.snow = new Float32Array(columns);

  for (let i = 0; i < columns; i++) {
    const x = i * STEP;
    const fromLeft = x < width / 2;
    const inset = fromLeft ? x : width - x;
    const r = fromLeft ? leftRadius : rightRadius;
    if (inset < r) drift.edge[i] = r - Math.sqrt(r * r - (r - inset) ** 2);

    // Snow slides off where a corner is steeper than 45 degrees, then tapers up to full depth.
    const taper = Math.max(0, Math.min(1, (inset - r * 0.29) / (depth * 2)));
    const lumps = 0.7 + Math.sin(i * 0.23 + 1) * 0.12 + Math.sin(i * 0.097) * 0.18;
    drift.limit[i] = depth * Math.sin(taper * Math.PI / 2) * lumps;
    drift.snow[i] = Math.min(previous[i] ?? 0, drift.limit[i]);
  }
}

/** Follow each target's current position and size, keeping the snow it already holds. */
export function trackSnowDrifts(
  drifts: SnowDrifts,
  targets: readonly SettleTarget[],
  depth: number,
  state: FrameState,
): void {
  drifts.visible.length = 0;
  if (targets.length === 0 || !(depth > 0)) return;

  const origin = state.ctx.canvas.getBoundingClientRect();
  for (const { current: element } of targets) {
    if (!element) continue;
    const { left, top, width, height } = element.getBoundingClientRect();
    if (width === 0 || height === 0) continue;

    let drift = drifts.byElement.get(element);
    if (!drift) {
      const empty = new Float32Array(0);
      drift = {
        left: 0, top: 0, width: 0, height: 0, depth: 0,
        edge: empty, limit: empty, snow: empty, simulated: false,
      };
      drifts.byElement.set(element, drift);
    }
    drift.left = left - origin.left;
    drift.top = top - origin.top;
    if (drift.width !== width || drift.height !== height || drift.depth !== depth) {
      drift.width = width;
      drift.height = height;
      drift.depth = depth;
      shapeDrift(drift, element);
    }
    if (state.dt > 0) drift.simulated = true;
    drifts.visible.push(drift);
  }
}

/** Land a flake that crossed a drift's surface this frame. Returns the surface y, or null. */
export function landSnowflake(
  drifts: SnowDrifts,
  x: number,
  previousY: number,
  y: number,
  radius: number,
  amount: number,
): number | null {
  for (const drift of drifts.visible) {
    const center = Math.round((x - drift.left) / STEP);
    if (center < 0 || center >= drift.snow.length) continue;
    const surface = drift.top + drift.edge[center] - drift.snow[center];
    if (previousY >= surface || y < surface) continue;

    // Spread each flake into a low mound; fuller columns accept less snow.
    const reach = Math.ceil(Math.max(8, radius * 2) / STEP);
    const from = Math.max(0, center - reach);
    const to = Math.min(drift.snow.length - 1, center + reach);
    for (let i = from; i <= to; i++) {
      const limit = drift.limit[i];
      if (limit === 0) continue;
      const mound = 0.75 * (1 + Math.cos(((i - center) / (reach + 1)) * Math.PI));
      drift.snow[i] = Math.min(limit, drift.snow[i] + mound * amount * (1 - drift.snow[i] / limit));
    }
    return surface;
  }
  return null;
}

/** Melt by a fraction of the full depth. */
export function meltSnowDrifts(drifts: SnowDrifts, fraction: number): void {
  for (const { snow, depth } of drifts.visible) {
    for (let i = 0; i < snow.length; i++) snow[i] = Math.max(0, snow[i] - depth * fraction);
  }
}

export function drawSnowDrifts(drifts: SnowDrifts, state: FrameState, color: string): void {
  const ctx = state.ctx;
  ctx.fillStyle = color;
  for (const { left, top, edge, limit, snow, simulated } of drifts.visible) {
    // A static scene never accumulates, so show it with snow already on the ground.
    const settled = !simulated && !state.isAnimating;
    const heightAt = (i: number) => (settled ? limit[i] * 0.7 : snow[i]);

    ctx.beginPath();
    ctx.moveTo(left, top + edge[0]);
    for (let i = 0; i < snow.length; i++) {
      ctx.lineTo(left + i * STEP, top + edge[i] - heightAt(i));
    }
    // Let the snow hang unevenly over the element's edge.
    for (let i = snow.length - 1; i >= 0; i--) {
      ctx.lineTo(left + i * STEP, top + edge[i] + Math.min(4, heightAt(i) * 0.35) * (0.6 + Math.sin(i * 0.41) * 0.4));
    }
    ctx.fill();
  }
}
