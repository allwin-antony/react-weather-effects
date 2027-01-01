import { type FrameState, PARTICLE_STRIDE } from '@react-weather-effects/core';
import type { SettleTarget } from './settle';

/** Approximate distance between water samples along an outline, in CSS pixels. */
const STEP = 4;
const MAX_THICKNESS = 6;
const GRAVITY = 900;
/** Downhill push from uneven water on a level edge. Exaggerated so that ripples stay visible. */
const LEVELING = 30000;
/** Thin water clings and thick water runs: drag is VISCOSITY / thickness squared. */
const VISCOSITY = 32;
const MAX_FLOW = 400;
/** Keeps the fastest wave under one sample per step. */
const MAX_STEP = 1 / 300;
const EVAPORATION = 0.12;
const DRIPS_PER_SIDE = 3;
/** Seconds for a full drip to shrink away once water stops reaching it. */
const DRIP_DRYING = 3;
const MAX_DROPLETS = 256;

interface Drip {
  /** Distance from the side of the element. */
  inset: number;
  volume: number;
  /** Volume at which the drip lets go. */
  limit: number;
  /** Water received lately; fades within a second or so. */
  supply: number;
}

/** Water on the outline of one element, from the bottom left, over the top, to the bottom right. */
interface Surface {
  /** Canvas-space position, refreshed every frame. */
  left: number;
  top: number;
  width: number;
  height: number;
  /** Corner radii: top left, top right, bottom left, bottom right. */
  radii: number[];
  spacing: number;
  /** Per sample: position relative to the element, and outward normal. */
  x: Float32Array;
  y: Float32Array;
  nx: Float32Array;
  ny: Float32Array;
  thickness: Float32Array;
  /** Per boundary between samples: speed towards the bottom right. */
  flow: Float32Array;
  drips: [Drip[], Drip[]];
  simulated: boolean;
}

export interface Runoff {
  byElement: WeakMap<Element, Surface>;
  /** Surfaces whose element is currently rendered. */
  visible: Surface[];
  /** [x, y, vx, vy, radius, alpha, remaining life] per droplet. */
  droplets: Float32Array;
  head: number;
}

export function createRunoff(): Runoff {
  return {
    byElement: new WeakMap(),
    visible: [],
    droplets: new Float32Array(MAX_DROPLETS * PARTICLE_STRIDE),
    head: 0,
  };
}

function createSurface(): Surface {
  const empty = new Float32Array(0);
  const drips = () => Array.from({ length: DRIPS_PER_SIDE }, (_, i) => (
    { inset: 5 + i * 8, volume: 0, limit: 26 + i * 8, supply: 0 }
  ));
  return {
    left: 0, top: 0, width: 0, height: 0, radii: [0, 0, 0, 0], spacing: STEP,
    x: empty, y: empty, nx: empty, ny: empty, thickness: empty, flow: empty,
    drips: [drips(), drips()], simulated: false,
  };
}

function shapeSurface(surface: Surface, element: Element): void {
  const { width, height } = surface;
  const style = getComputedStyle(element);
  const [topLeft, topRight, bottomLeft, bottomRight] = surface.radii = [
    style.borderTopLeftRadius,
    style.borderTopRightRadius,
    style.borderBottomLeftRadius,
    style.borderBottomRightRadius,
  ].map((value) => {
    const size = parseFloat(value) || 0;
    return Math.min(value.includes('%') ? (size / 100) * width : size, width / 2, height / 2);
  });

  // Clockwise corner arcs, each followed by the straight edge that leaves it.
  const corners = [
    { r: bottomLeft, x: bottomLeft, y: height - bottomLeft, edge: height - bottomLeft - topLeft },
    { r: topLeft, x: topLeft, y: topLeft, edge: width - topLeft - topRight },
    { r: topRight, x: width - topRight, y: topRight, edge: height - topRight - bottomRight },
    { r: bottomRight, x: width - bottomRight, y: height - bottomRight, edge: 0 },
  ];
  const quarter = Math.PI / 2;
  const length = corners.reduce((sum, { r, edge }) => sum + r * quarter + edge, 0);
  const samples = Math.max(8, Math.round(length / STEP));
  const previous = surface.thickness;
  surface.spacing = length / samples;
  surface.x = new Float32Array(samples);
  surface.y = new Float32Array(samples);
  surface.nx = new Float32Array(samples);
  surface.ny = new Float32Array(samples);
  surface.thickness = new Float32Array(samples);
  surface.flow = new Float32Array(samples + 1);

  let corner = 0;
  let start = 0;
  for (let i = 0; i < samples; i++) {
    let along = (i + 0.5) * surface.spacing - start;
    while (corner < 3 && along > corners[corner].r * quarter + corners[corner].edge) {
      const passed = corners[corner].r * quarter + corners[corner].edge;
      start += passed;
      along -= passed;
      corner++;
    }
    const { r, x, y } = corners[corner];
    const turn = r > 0 ? Math.min(quarter, along / r) : quarter;
    const angle = (corner + 1) * quarter + turn;
    const straight = Math.max(0, along - r * quarter);
    const nx = Math.cos(angle);
    const ny = Math.sin(angle);
    surface.nx[i] = nx;
    surface.ny[i] = ny;
    surface.x[i] = x + nx * r - ny * straight;
    surface.y[i] = y + ny * r + nx * straight;
    // Keep the water in place while an element such as a text box grows.
    if (previous.length > 0) {
      surface.thickness[i] = previous[Math.floor((i / samples) * previous.length)];
    }
  }
}

/** Follow each target's current position and size, keeping the water it already holds. */
export function trackRunoff(
  runoff: Runoff,
  targets: readonly SettleTarget[],
  state: FrameState,
): void {
  runoff.visible.length = 0;
  if (targets.length === 0) return;

  const origin = state.ctx.canvas.getBoundingClientRect();
  for (const { current: element } of targets) {
    if (!element) continue;
    const { left, top, width, height } = element.getBoundingClientRect();
    if (width === 0 || height === 0) continue;

    let surface = runoff.byElement.get(element);
    if (!surface) {
      surface = createSurface();
      runoff.byElement.set(element, surface);
    }
    surface.left = left - origin.left;
    surface.top = top - origin.top;
    if (surface.width !== width || surface.height !== height) {
      surface.width = width;
      surface.height = height;
      shapeSurface(surface, element);
    }
    if (state.dt > 0) surface.simulated = true;
    runoff.visible.push(surface);
  }
}

/** Signed distance to a surface's rounded outline; negative inside. */
function distanceTo(surface: Surface, x: number, y: number): number {
  const fromX = x - surface.left - surface.width / 2;
  const fromY = y - surface.top - surface.height / 2;
  const r = surface.radii[(fromX > 0 ? 1 : 0) + (fromY > 0 ? 2 : 0)];
  const qx = Math.abs(fromX) - surface.width / 2 + r;
  const qy = Math.abs(fromY) - surface.height / 2 + r;
  return Math.min(Math.max(qx, qy), 0) + Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) - r;
}

export function isInsideTarget(runoff: Runoff, x: number, y: number): boolean {
  for (const surface of runoff.visible) if (distanceTo(surface, x, y) < 0) return true;
  return false;
}

/** Fraction of the path travelled before it meets the surface, or 2 if it never does. */
function findImpact(surface: Surface, x: number, y: number, dx: number, dy: number): number {
  const { left, top, width, height } = surface;
  if (
    Math.max(x, x + dx) < left || Math.min(x, x + dx) > left + width ||
    Math.max(y, y + dy) < top || Math.min(y, y + dy) > top + height
  ) return 2;

  // Stepping by the distance left to the outline cannot skip over thin elements.
  const length = Math.hypot(dx, dy);
  let travelled = 0;
  for (let i = 0; i < 32 && travelled <= length; i++) {
    const t = length > 0 ? travelled / length : 0;
    const distance = distanceTo(surface, x + dx * t, y + dy * t);
    if (distance < 0.05) return t;
    travelled += distance;
  }
  return 2;
}

function addDroplet(
  runoff: Runoff,
  x: number,
  y: number,
  vx: number,
  vy: number,
  radius: number,
  alpha: number,
  life: number,
): void {
  const { droplets } = runoff;
  const base = runoff.head * PARTICLE_STRIDE;
  // At capacity, skip new droplets rather than cutting a visible one short.
  if (droplets[base + 6] > 0) return;
  runoff.head = (runoff.head + 1) % MAX_DROPLETS;
  droplets[base] = x;
  droplets[base + 1] = y;
  droplets[base + 2] = vx;
  droplets[base + 3] = vy;
  droplets[base + 4] = radius;
  droplets[base + 5] = alpha;
  droplets[base + 6] = life;
}

/**
 * Stop water moving from (x, y) by (dx, dy) at the first target in its way. It wets the target and,
 * when `splash` is above 0, throws up droplets. Returns whether it hit.
 */
export function collide(
  runoff: Runoff,
  x: number,
  y: number,
  dx: number,
  dy: number,
  volume: number,
  splash: number,
  state: FrameState,
): boolean {
  let surface: Surface | null = null;
  let first = 2;
  for (const candidate of runoff.visible) {
    const t = findImpact(candidate, x, y, dx, dy);
    if (t < first) {
      first = t;
      surface = candidate;
    }
  }
  if (!surface) return false;
  // Already inside: the element appeared or moved over the drop, so there is no impact to show.
  if (distanceTo(surface, x, y) < 0) return true;

  const hitX = x + dx * first - surface.left;
  const hitY = y + dy * first - surface.top;
  const { thickness } = surface;
  let nearest = 0;
  let best = Infinity;
  for (let i = 0; i < thickness.length; i++) {
    const distance = (surface.x[i] - hitX) ** 2 + (surface.y[i] - hitY) ** 2;
    if (distance < best) {
      best = distance;
      nearest = i;
    }
  }
  for (let offset = -1; offset <= 1; offset++) {
    const i = nearest + offset;
    if (i < 0 || i >= thickness.length) continue;
    const share = offset === 0 ? 0.5 : 0.25;
    thickness[i] = Math.min(MAX_THICKNESS, thickness[i] + (volume * share) / surface.spacing);
  }

  if (splash > 0) {
    const nx = surface.nx[nearest];
    const ny = surface.ny[nearest];
    const lift = thickness[nearest] + 1;
    const slide = Math.max(-60, Math.min(60, (dx / state.dt) * 0.2));
    const count = 2 + Math.floor(state.random() * 3);
    for (let i = 0; i < count; i++) {
      const away = 70 + state.random() * 130;
      const along = (state.random() - 0.5) * 190;
      addDroplet(
        runoff,
        surface.left + hitX + nx * lift,
        surface.top + hitY + ny * lift,
        nx * away - ny * along + slide,
        ny * away + nx * along,
        (0.5 + state.random() * 0.7) * splash,
        0.5 + state.random() * 0.4,
        0.45 + state.random() * 0.35,
      );
    }
  }
  return true;
}

function flowWater(surface: Surface, dt: number, wind: number): void {
  const { thickness, flow, nx, ny, spacing } = surface;
  const last = thickness.length - 1;

  for (let i = 0; i <= last + 1; i++) {
    const before = Math.max(0, i - 1);
    const after = Math.min(last, i);
    // Going clockwise, the direction of travel is (-ny, nx), so nx is also the downhill slope.
    let slope = (nx[before] + nx[after]) / 2;
    const facing = (ny[before] + ny[after]) / 2;
    // Keep water moving under the curve of a bottom corner until it reaches the drips.
    if (facing > 0.5) slope = Math.sign(slope) * Math.max(0.5, Math.abs(slope));
    if (i === 0) slope = -1;
    if (i === last + 1) slope = 1;

    const push = slope * GRAVITY
      - facing * wind * 150
      - Math.max(0, -facing) * LEVELING * (thickness[after] - thickness[before]) / spacing;
    const depth = Math.max(0.05, (thickness[before] + thickness[after]) / 2);
    const speed = (flow[i] + push * dt) / (1 + (VISCOSITY / (depth * depth)) * dt);
    flow[i] = Math.max(-MAX_FLOW, Math.min(MAX_FLOW, speed));
  }

  // Move water across each boundary from its upstream side. A sample is only updated once both
  // of its boundaries are known, so nothing is lost or counted twice.
  let incoming = 0;
  for (let i = 0; i <= last + 1; i++) {
    const source = flow[i] > 0 ? i - 1 : i;
    const crossing = source < 0 || source > last ? 0 : flow[i] * thickness[source] * dt;
    if (i === 0) feedDrip(surface.drips[0], -crossing);
    else {
      const next = thickness[i - 1] + (incoming - crossing) / spacing - EVAPORATION * dt;
      thickness[i - 1] = Math.max(0, Math.min(MAX_THICKNESS, next));
    }
    if (i === last + 1) feedDrip(surface.drips[1], crossing);
    incoming = crossing;
  }
}

/** Water leaving a side gathers in the drip that is already closest to falling. */
function feedDrip(drips: Drip[], volume: number): void {
  let fullest = drips[0];
  for (const drip of drips) {
    if (drip.volume / drip.limit > fullest.volume / fullest.limit) fullest = drip;
  }
  fullest.volume += volume;
  fullest.supply += volume;
}

function dripX(surface: Surface, side: number, inset: number): number {
  const fromEdge = Math.min(surface.width / 2, surface.radii[2 + side] * 0.6 + inset);
  return surface.left + (side === 0 ? fromEdge : surface.width - fromEdge);
}

export function updateRunoff(runoff: Runoff, state: FrameState): void {
  const { droplets, visible } = runoff;
  const { dt, random, wind } = state;

  for (let i = 0; i < MAX_DROPLETS; i++) {
    const base = i * PARTICLE_STRIDE;
    if (droplets[base + 6] <= 0) continue;
    const x = droplets[base];
    const y = droplets[base + 1];
    const radius = droplets[base + 4];
    droplets[base + 2] += wind.x * 120 * dt;
    droplets[base + 3] += GRAVITY * dt;
    const dx = droplets[base + 2] * dt;
    const dy = droplets[base + 3] * dt;
    droplets[base] = x + dx;
    droplets[base + 1] = y + dy;
    droplets[base + 6] -= dt;
    // Free the slot first: a falling drip may need it for its own splash.
    const life = droplets[base + 6];
    droplets[base + 6] = 0;
    const volume = Math.PI * radius * radius;
    if (y > state.height + 20 || collide(runoff, x, y, dx, dy, volume, radius > 2 ? 1 : 0, state)) continue;
    droplets[base + 6] = life;
  }

  const steps = Math.ceil(dt / MAX_STEP);
  for (const surface of visible) {
    for (let step = 0; step < steps; step++) flowWater(surface, dt / steps, wind.x);

    surface.drips.forEach((drips, side) => {
      for (const drip of drips) {
        drip.supply *= Math.exp(-dt * 2);
        // The last trickle of a drying film is too little to keep a drip hanging.
        if (drip.supply < 1) drip.volume = Math.max(0, drip.volume - (drip.limit / DRIP_DRYING) * dt);
        if (drip.volume < drip.limit) continue;
        const radius = Math.sqrt(drip.limit / Math.PI) * 0.8;
        addDroplet(
          runoff, dripX(surface, side, drip.inset), surface.top + surface.height + radius * 2,
          0, 40, radius, 0.85, 10,
        );
        // A little water stays behind, and the next drip forms somewhere else.
        drip.volume = Math.min(drip.limit * 0.9, drip.volume - drip.limit * 0.85);
        drip.inset = 4 + random() * 24;
        drip.limit = 22 + random() * 24;
      }
    });
  }
}

export function drawRunoff(runoff: Runoff, state: FrameState, color: string, raining: boolean): void {
  const { ctx } = state;
  const { droplets, visible } = runoff;
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (const surface of visible) {
    const { left, top, x, y, nx, ny, thickness, simulated } = surface;
    // A static scene never animates its rain, so show the element already wet.
    const still = raining && !simulated && !state.isAnimating;
    // Taper both ends so the water meets the bottom edge instead of stopping short.
    const depthAt = (i: number) => Math.min(1, (i + 0.5) / 5, (thickness.length - i - 0.5) / 5)
      * (still ? 1.1 + Math.sin(i * 0.31) * 0.5 + Math.sin(i * 0.13) * 0.4 : thickness[i]);

    for (let start = 0; start < thickness.length; start++) {
      if (depthAt(start) < 0.15) continue;
      let end = start;
      while (end + 1 < thickness.length && depthAt(end + 1) >= 0.15) end++;

      ctx.beginPath();
      for (let i = start; i <= end; i++) {
        ctx.lineTo(left + x[i] + nx[i] * depthAt(i), top + y[i] + ny[i] * depthAt(i));
      }
      // A bright waterline over a translucent body.
      ctx.globalAlpha = 0.7;
      ctx.lineWidth = 0.8;
      ctx.stroke();
      for (let i = end; i >= start; i--) ctx.lineTo(left + x[i], top + y[i]);
      ctx.globalAlpha = 0.35;
      ctx.fill();
      start = end;
    }

    ctx.globalAlpha = 0.8;
    surface.drips.forEach((drips, side) => {
      for (const { inset, volume, limit } of drips) {
        const fullness = still ? 0.5 : Math.min(1, volume / limit);
        if (fullness < 0.05) continue;
        const r = Math.sqrt((fullness * limit) / Math.PI);
        const dropX = dripX(surface, side, inset);
        const dropY = top + surface.height;
        const length = r * (1 + fullness * 1.4);
        ctx.beginPath();
        ctx.moveTo(dropX - r * 0.6, dropY);
        ctx.bezierCurveTo(dropX - r * 0.5, dropY + length * 0.4, dropX - r * 1.5, dropY + length, dropX, dropY + length);
        ctx.bezierCurveTo(dropX + r * 1.5, dropY + length, dropX + r * 0.5, dropY + length * 0.4, dropX + r * 0.6, dropY);
        ctx.fill();
      }
    });
  }

  for (let base = 0; base < droplets.length; base += PARTICLE_STRIDE) {
    const life = droplets[base + 6];
    if (life <= 0) continue;
    const x = droplets[base];
    const y = droplets[base + 1];
    ctx.globalAlpha = droplets[base + 5] * Math.min(1, life * 5);
    ctx.lineWidth = droplets[base + 4] * 2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x - droplets[base + 2] * 0.012, y - droplets[base + 3] * 0.012);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}
