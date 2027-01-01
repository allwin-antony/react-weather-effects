import { useContext, useEffect, useRef } from 'react';
import {
  createSeededRandom,
  type FrameState,
  LAYER,
  type TickerContext,
  TickerCtx,
} from '@react-weather-effects/core';
import { createTintedSurface, type Surface } from './surface';
import { useLayeredDraw } from './useLayeredDraw';

export type LightningFrequency = 'rare' | 'occasional' | 'frequent' | number;

export interface LightningProps {
  /**
   * Frequency of lightning strikes.
   * Can be a preset ('rare' | 'occasional' | 'frequent')
   * or a positive number (frequency <= 1 maps 0..1 to slow..fast; frequency > 1 represents strikes/minute).
   * Nonpositive or non-finite numeric values disable strikes.
   * Defaults to 'occasional'.
   */
  frequency?: LightningFrequency;

  /**
   * Glow color around the white bolt core (hex, rgb, rgba, or CSS color string).
   * Defaults to 'rgba(150, 180, 255, 0.95)'.
   */
  color?: string;

  /**
   * Brightness multiplier for the bolt, its sky glow (and screen flash if enabled).
   * Negative or non-finite values are treated as 0.
   * Defaults to 1.
   */
  brightness?: number;

  /**
   * Full-screen illumination flash intensity (0 to 1).
   * Clamped to 0..1; non-finite values are treated as 0.
   * Defaults to 0.3.
   * Note: Flashes only render when `flash` or `screenFlash` is explicitly enabled.
   */
  flashIntensity?: number;

  /**
   * Explicit opt-in for full-screen / canvas illumination flashes.
   * ACCESSIBILITY SAFEGUARD: Defaults to `false` (opt-in only) to protect photosensitive users.
   * When enabled, screen flashes are strictly rate-limited (minimum 2s cooldown per canvas,
   * shared across Lightning instances and effect remounts)
   * and automatically suppressed under reduced-motion mode.
   */
  flash?: boolean;

  /**
   * Alias for `flash`.
   */
  screenFlash?: boolean;

  /**
   * Optional PRNG seed (string or number) for reproducible strike timing and bolt geometry.
   * If omitted, uses the canvas's shared seeded PRNG (`state.random`).
   */
  seed?: string | number;

  /**
   * Reduced motion preference override ('auto' | boolean).
   * When true or when 'auto' matches OS prefers-reduced-motion, screen flashes and the sky glow are
   * suppressed, and each strike is a single fade instead of a flicker.
   * Defaults to 'auto'.
   */
  reducedMotion?: 'auto' | boolean;
  /**
   * Draw order within the canvas; lower values draw first (behind).
   * Defaults to LAYER.FOREGROUND (200).
   */
  layer?: number;
}

interface LightningSettings {
  frequency: LightningFrequency;
  color: string;
  brightness: number;
  flashIntensity: number;
  flash: boolean;
  screenFlash: boolean;
  reducedMotion: 'auto' | boolean;
}

interface PathPoint {
  x: number;
  y: number;
}

/** Polylines by generation: the main bolt, its branches, then their forks. */
type Bolt = PathPoint[][][];

interface ActiveBolt {
  paths: Bolt;
  strokes: number[]; // start times of the return strokes, in seconds
  elapsed: number; // in seconds
  /** False when another strike on this canvas already flickered recently. */
  flickers: boolean;
  hasFlash: boolean;
}

/** Minimum cooldown in seconds between screen-wide flashes for photosensitivity safety */
const MIN_FLASH_INTERVAL = 2.0;

// Simulation timestamps per canvas; weak keys retain cooldowns without retaining unmounted canvases.
const lastFlashTimes = /* @__PURE__ */ new WeakMap<TickerContext, number>();

/** How long a strike stays visible, in seconds. */
const STRIKE_DURATION = 0.45;

// Flickers share a cooldown per canvas too, so overlapping effects stay at three pulses a second.
const lastFlickerTimes = /* @__PURE__ */ new WeakMap<TickerContext, number>();

/** Minimum interval in seconds between any two consecutive lightning strikes */
const MIN_STRIKE_INTERVAL = 2.0;

function calculateNextInterval(
  frequency: LightningFrequency,
  random: () => number,
): number {
  if (typeof frequency === 'number') {
    if (frequency <= 0) return Infinity;
    if (frequency <= 1) {
      // 0..1 maps to 15s..2.5s
      const base = 2.5 + (1 - frequency) * 12.5;
      const jitter = (random() - 0.5) * 0.4 * base;
      return Math.max(MIN_STRIKE_INTERVAL, base + jitter);
    }
    // frequency > 1: strikes per minute
    const base = 60 / frequency;
    const jitter = (random() - 0.5) * 0.4 * base;
    return Math.max(MIN_STRIKE_INTERVAL, base + jitter);
  }

  let base = 6.0;
  if (frequency === 'rare') {
    base = 12.0;
  } else if (frequency === 'frequent') {
    base = 3.0;
  }
  const jitter = (random() - 0.5) * 0.4 * base;
  return Math.max(MIN_STRIKE_INTERVAL, base + jitter);
}

function subdivide(
  p1: PathPoint,
  p2: PathPoint,
  depth: number,
  displacementScale: number,
  random: () => number,
  pointsOut: PathPoint[],
): void {
  if (depth <= 0) {
    pointsOut.push(p2);
    return;
  }

  const midX = (p1.x + p2.x) / 2;
  const midY = (p1.y + p2.y) / 2;

  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  const length = Math.hypot(dx, dy);

  if (length < 1) {
    pointsOut.push(p2);
    return;
  }

  // Normal vector perpendicular to segment
  const nx = -dy / length;
  const ny = dx / length;

  // Midpoint displacement orthogonal to segment
  const offset = (random() - 0.5) * displacementScale * length;
  const displacedMid: PathPoint = {
    x: midX + nx * offset,
    y: midY + ny * offset,
  };

  subdivide(p1, displacedMid, depth - 1, displacementScale * 0.97, random, pointsOut);
  subdivide(displacedMid, p2, depth - 1, displacementScale * 0.97, random, pointsOut);
}

function generateBolt(
  width: number,
  height: number,
  random: () => number,
  quality: 'low' | 'medium' | 'high',
): Bolt {
  const safeWidth = Math.max(width, 1);
  const safeHeight = Math.max(height, 1);
  const depth = quality === 'low' ? 5 : quality === 'high' ? 8 : 7;
  const branches = quality === 'low' ? [3, 1] : quality === 'high' ? [9, 2] : [7, 2];
  const bolt: Bolt = [[], [], []];

  const grow = (from: PathPoint, to: PathPoint, generation: number) => {
    const points = [from];
    subdivide(from, to, depth - generation * 2, 0.42, random, points);
    bolt[generation].push(points);

    const length = Math.hypot(to.x - from.x, to.y - from.y);
    const angle = Math.atan2(to.y - from.y, to.x - from.x);
    for (let i = 0; i < (branches[generation] ?? 0); i++) {
      const origin = points[Math.floor((0.08 + random() * 0.75) * points.length)];
      const side = random() < 0.5 ? -1 : 1;
      const branchAngle = angle + side * (0.35 + random() * 0.6);
      const branchLength = length * (0.12 + random() * 0.26);
      grow(origin, {
        x: origin.x + Math.cos(branchAngle) * branchLength,
        y: Math.min(safeHeight, origin.y + Math.sin(branchAngle) * branchLength),
      }, generation + 1);
    }
  };

  // From the top of the canvas down to the ground.
  const startX = safeWidth * (0.2 + 0.6 * random());
  const endX = startX + (random() - 0.5) * (safeWidth * 0.4);
  grow({ x: startX, y: 0 }, { x: endX, y: safeHeight }, 0);
  return bolt;
}

/** Brightness of a strike: each return stroke relights the channel, then it fades. */
function strikeAlpha(elapsed: number, strokes: number[]): number {
  let alpha = 0;
  for (let i = 0; i < strokes.length; i++) {
    const age = elapsed - strokes[i];
    if (age < 0) break;
    const last = i === strokes.length - 1;
    alpha = Math.max(alpha, (i === 0 ? 1 : 0.85) * Math.exp(-age / (last ? 0.1 : 0.035)));
  }
  // Reach zero by the end instead of cutting off the tail.
  return alpha * Math.min(1, (STRIKE_DURATION - elapsed) / 0.1);
}

/** Line width and opacity of each glow pass, widest first; faint strokes replace slow shadow blurs. */
const GLOW_PASSES = [[26, 0.035], [14, 0.06], [7, 0.12], [3.2, 0.3]];
/** Width of each generation relative to the main bolt. */
const GENERATION_WIDTHS = [1, 0.36, 0.13];

function strokePaths(ctx: CanvasRenderingContext2D, paths: PathPoint[][]): void {
  ctx.beginPath();
  for (const points of paths) {
    ctx.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
  }
  ctx.stroke();
}

function drawBolt(
  ctx: CanvasRenderingContext2D,
  bolt: Bolt,
  skyGlow: Surface | null,
  color: string,
  alpha: number,
  height: number,
  quality: 'low' | 'medium' | 'high',
): void {
  if (alpha <= 0) return;

  const scale = Math.max(0.5, Math.min(1.3, height / 560));

  ctx.save();
  try {
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (skyGlow) {
      // Light the sky around the point where the bolt leaves the cloud.
      const { x } = bolt[0][0][0];
      const radius = height * 0.8;
      ctx.globalAlpha = alpha * 0.5;
      ctx.drawImage(skyGlow, x - radius, height * 0.07 - radius, radius * 2, radius * 2);
    }

    ctx.strokeStyle = color;
    for (let pass = quality === 'low' ? 2 : 0; pass < GLOW_PASSES.length; pass++) {
      const [width, opacity] = GLOW_PASSES[pass];
      bolt.forEach((paths, generation) => {
        const ratio = GENERATION_WIDTHS[generation];
        ctx.globalAlpha = alpha * opacity * Math.sqrt(ratio);
        ctx.lineWidth = (width * ratio + 0.3) * scale;
        strokePaths(ctx, paths);
      });
    }

    // Hot white core
    ctx.strokeStyle = '#ffffff';
    bolt.forEach((paths, generation) => {
      const ratio = GENERATION_WIDTHS[generation];
      ctx.globalAlpha = alpha * Math.min(1, ratio * 1.6);
      ctx.lineWidth = Math.max(0.5, 2.1 * ratio * scale);
      strokePaths(ctx, paths);
    });
  } finally {
    ctx.restore();
  }
}

function drawScreenFlash(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  flashElapsed: number,
  flashDuration: number,
  flashIntensity: number,
  brightness: number,
): void {
  const progress = flashElapsed / flashDuration;
  if (progress >= 1) return;

  // Sharp onset with smooth linear decay
  const decay = Math.max(0, 1 - progress);
  const alpha = Math.min(0.6, decay * flashIntensity * brightness);
  if (alpha <= 0) return;

  ctx.save();
  try {
    ctx.fillStyle = '#ffffff';
    ctx.globalAlpha = alpha;
    ctx.fillRect(0, 0, width, height);
  } finally {
    ctx.restore();
  }
}

export function Lightning({
  frequency = 'occasional',
  color = 'rgba(150, 180, 255, 0.95)',
  brightness = 1,
  flashIntensity = 0.3,
  flash = false,
  screenFlash = false,
  seed,
  reducedMotion = 'auto',
  layer = LAYER.FOREGROUND,
}: LightningProps) {
  const ticker = useContext(TickerCtx);

  if (!ticker) {
    throw new Error('<Lightning /> must be used inside <WeatherCanvas>');
  }

  const drawRef = useLayeredDraw(ticker, layer);

  const effectiveBrightness = Number.isFinite(brightness) ? Math.max(0, brightness) : 0;
  const effectiveFlashIntensity = Number.isFinite(flashIntensity)
    ? Math.max(0, Math.min(1, flashIntensity))
    : 0;

  const settingsRef = useRef<LightningSettings>({
    frequency,
    color,
    brightness: effectiveBrightness,
    flashIntensity: effectiveFlashIntensity,
    flash,
    screenFlash,
    reducedMotion,
  });

  const skyGlowRef = useRef<Surface | null>(null);
  useEffect(() => {
    skyGlowRef.current = createTintedSurface(128, 128, color, (ctx) => {
      const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
      gradient.addColorStop(0, '#fff');
      gradient.addColorStop(0.5, 'rgba(255, 255, 255, 0.4)');
      gradient.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, 128, 128);
    });
    ticker.invalidate();
  }, [ticker, color]);

  const seededRandomRef = useRef<(() => number) | null>(null);
  const osReducedMotionRef = useRef(true);

  useEffect(() => {
    settingsRef.current = {
      frequency,
      color,
      brightness: effectiveBrightness,
      flashIntensity: effectiveFlashIntensity,
      flash,
      screenFlash,
      reducedMotion,
    };
    ticker.invalidate();
  }, [
    ticker,
    frequency,
    color,
    effectiveBrightness,
    effectiveFlashIntensity,
    flash,
    screenFlash,
    reducedMotion,
  ]);

  useEffect(() => {
    seededRandomRef.current = seed !== undefined ? createSeededRandom(seed) : null;
    ticker.invalidate();
  }, [ticker, seed]);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => {
      osReducedMotionRef.current = media.matches;
      ticker.invalidate();
    };
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, [ticker]);

  useEffect(() => {
    let countdown = 0; // Trigger initial strike on first step
    let activeBolt: ActiveBolt | null = null;

    drawRef.current = (state: FrameState) => {
      const settings = settingsRef.current;
      const rnd = seededRandomRef.current ?? state.random;

      if (
        typeof settings.frequency === 'number'
        && (!Number.isFinite(settings.frequency) || settings.frequency <= 0)
      ) {
        activeBolt = null;
        return;
      }

      const reduced = settings.reducedMotion === true
        || (settings.reducedMotion === 'auto' && osReducedMotionRef.current);
      const canFlash = state.isAnimating && !reduced
        && (settings.flash || settings.screenFlash)
        && settings.brightness > 0 && settings.flashIntensity > 0;
      // Once cancelled, a flash must not reappear on a render-only update or resume.
      if (activeBolt && !canFlash) activeBolt.hasFlash = false;

      if (!activeBolt) {
        if (state.isAnimating) countdown -= state.dt;
        if (countdown <= 0) {
          const paths = generateBolt(
            state.width,
            state.height,
            rnd,
            state.budget.quality,
          );

          // Photosensitivity & reduced-motion safeguards
          const cooldownOk = state.timestamp - (lastFlashTimes.get(ticker) ?? -Infinity)
            >= MIN_FLASH_INTERVAL * 1000;
          const shouldFlash = canFlash && cooldownOk;

          if (shouldFlash) {
            lastFlashTimes.set(ticker, state.timestamp);
          }

          // Two or three strokes, 60 to 90 ms apart.
          const strokes = [0, 0.06 + rnd() * 0.03];
          const third = strokes[1] + 0.06 + rnd() * 0.03;
          if (rnd() < 0.5) strokes.push(third);

          const flickers = state.timestamp - (lastFlickerTimes.get(ticker) ?? -Infinity)
            >= MIN_STRIKE_INTERVAL * 1000;
          if (flickers) lastFlickerTimes.set(ticker, state.timestamp);

          activeBolt = { paths, strokes, elapsed: 0, flickers, hasFlash: shouldFlash };
        }
      }

      if (activeBolt) {
        if (state.isAnimating) activeBolt.elapsed += state.dt;

        if (activeBolt.elapsed >= STRIKE_DURATION) {
          activeBolt = null;
          countdown = calculateNextInterval(settings.frequency, rnd);
        } else {
          const steady = reduced || !activeBolt.flickers;
          const alpha = strikeAlpha(activeBolt.elapsed, steady ? [0] : activeBolt.strokes);

          drawBolt(
            state.ctx,
            activeBolt.paths,
            // A still picture cannot flash, so it keeps its glow under reduced motion.
            steady && state.isAnimating ? null : skyGlowRef.current,
            settings.color,
            Math.min(1, alpha * settings.brightness),
            state.height,
            state.budget.quality,
          );

          if (activeBolt.hasFlash) {
            drawScreenFlash(
              state.ctx,
              state.width,
              state.height,
              activeBolt.elapsed,
              0.12,
              settings.flashIntensity,
              settings.brightness,
            );
          }
        }
      }
    };

    return () => {
      drawRef.current = null;
    };
  }, [ticker, drawRef]);

  return null;
}
