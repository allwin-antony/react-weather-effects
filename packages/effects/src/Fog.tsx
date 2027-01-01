import { useContext, useEffect, useRef } from 'react';
import {
  createSeededRandom,
  type FrameState,
  LAYER,
  TickerCtx,
} from '@react-weather-effects/core';
import { useLayeredDraw } from './useLayeredDraw';
import { createTintedSurface, type Surface } from './surface';
import { createTransition, stepTransition } from './transition';

export interface FogProps {
  density?: number;
  /** Density fade duration in milliseconds; 0 (default) applies changes immediately. */
  transitionDuration?: number;
  speed?: number;
  color?: string;
  layers?: number;
  /**
   * Draw order within the canvas; lower values draw first (behind).
   * Defaults to LAYER.BACKGROUND (0). Not to be confused with `layers`, the number of fog layers.
   */
  layer?: number;
}

interface FogSettings {
  density: number;
  transitionDuration: number;
  speed: number;
  color: string;
  layers: number;
}

interface FogSheet {
  /** Texture offsets, as fractions of one tile. */
  x: number;
  y: number;
  phase: number;
}

/** Copies of the tile in the cached texture, so a sheet's moving window never crosses an edge. */
const TILES_X = 2;
const TILES_Y = 3;

// Noise masks by size. They do not depend on color, so every Fog shares them.
const masks: Record<number, ImageData> = {};

/** Seamless cloud noise, bent by a second noise so it forms wisps rather than blobs. */
function paintNoise(mask: ImageData, size: number): void {
  const random = createSeededRandom('fog');
  const noise = (octaves: number) => {
    const grids = Array.from({ length: octaves }, (_, i) =>
      Float32Array.from({ length: (4 << i) ** 2 }, random));
    return (u: number, v: number) => {
      let sum = 0;
      for (let i = 0; i < octaves; i++) {
        const period = 4 << i;
        const wrap = period - 1;
        const x = u * period;
        const y = v * period;
        const x0 = Math.floor(x);
        const y0 = Math.floor(y);
        const fx = x - x0;
        const fy = y - y0;
        const sx = fx * fx * (3 - 2 * fx);
        const sy = fy * fy * (3 - 2 * fy);
        const grid = grids[i];
        const row0 = (y0 & wrap) * period;
        const row1 = ((y0 + 1) & wrap) * period;
        const left = x0 & wrap;
        const right = (x0 + 1) & wrap;
        const top = grid[row0 + left] + (grid[row0 + right] - grid[row0 + left]) * sx;
        const bottom = grid[row1 + left] + (grid[row1 + right] - grid[row1 + left]) * sx;
        sum += (top + (bottom - top) * sy) / (2 << i);
      }
      return sum;
    };
  };
  const warpX = noise(3);
  const warpY = noise(3);
  const cloud = noise(5);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const value = cloud(u + (warpX(u, v) - 0.45) * 0.45, v + (warpY(u, v) - 0.45) * 0.45);
      const level = Math.max(0, Math.min(1, (value - 0.3) / 0.42));
      mask.data[(y * size + x) * 4 + 3] = level * level * (3 - 2 * level) * 255;
    }
  }
}

function createFogTexture(size: number, color: string) {
  return createTintedSurface(size * TILES_X, size * TILES_Y, color, (ctx, surface) => {
    let mask = masks[size];
    if (!mask) {
      mask = ctx.createImageData(size, size);
      paintNoise(mask, size);
      masks[size] = mask;
    }
    ctx.putImageData(mask, 0, 0);
    for (let x = 1; x < TILES_X; x++) ctx.drawImage(surface, 0, 0, size, size, x * size, 0, size, size);
    const row = size * TILES_X;
    for (let y = 1; y < TILES_Y; y++) ctx.drawImage(surface, 0, 0, row, size, 0, y * size, row, size);
  });
}

/** Haze that thickens towards the bottom of the canvas. */
function createGroundTexture(color: string) {
  return createTintedSurface(1, 64, color, (ctx) => {
    const gradient = ctx.createLinearGradient(0, 0, 0, 64);
    gradient.addColorStop(0, 'rgba(255, 255, 255, 0)');
    gradient.addColorStop(1, '#fff');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 1, 64);
  });
}

export function Fog({
  density = 0.4,
  transitionDuration = 0,
  speed = 1,
  color = 'rgba(220, 225, 235, 0.35)',
  layers = 3,
  layer = LAYER.BACKGROUND,
}: FogProps) {
  const ticker = useContext(TickerCtx);

  if (!ticker) {
    throw new Error('<Fog /> must be used inside <WeatherCanvas>');
  }

  const drawRef = useLayeredDraw(ticker, layer);

  const settingsRef = useRef<FogSettings>({ density, transitionDuration, speed, color, layers });

  useEffect(() => {
    settingsRef.current = { density, transitionDuration, speed, color, layers };
    ticker.invalidate();
  }, [ticker, density, transitionDuration, speed, color, layers]);

  // Cached texture
  const textureRef = useRef<CanvasImageSource | null>(null);
  const imageBitmapRef = useRef<ImageBitmap | null>(null);
  const groundRef = useRef<CanvasImageSource | null>(null);

  // Regenerate texture whenever ticker or color changes
  useEffect(() => {
    let isMounted = true;
    const budget = ticker.getBudget();
    const surface = createFogTexture(budget.quality === 'low' ? 128 : 256, color);
    if (!surface) return;

    textureRef.current = surface;
    groundRef.current = createGroundTexture(color);
    ticker.invalidate();

    // Optional ImageBitmap conversion with asset tracking
    if (typeof createImageBitmap === 'function') {
      const assetTask = (async () => {
        try {
          const bitmap = await createImageBitmap(surface);
          if (!isMounted) {
            bitmap.close();
            return;
          }
          if (imageBitmapRef.current) {
            imageBitmapRef.current.close();
          }
          imageBitmapRef.current = bitmap;
          textureRef.current = bitmap;
          ticker.invalidate();
        } catch {
          // Graceful fallback: retain usable offscreen canvas surface
        }
      })();

      const releaseTask = ticker.trackAsset(assetTask);

      return () => {
        isMounted = false;
        releaseTask();
        if (imageBitmapRef.current) {
          imageBitmapRef.current.close();
          imageBitmapRef.current = null;
        }
        textureRef.current = null;
      };
    }

    return () => {
      isMounted = false;
      textureRef.current = null;
    };
  }, [ticker, color]);

  useEffect(() => {
    const sheets: FogSheet[] = [];
    let currentDensity = Math.max(0, Math.min(1, settingsRef.current.density));
    const transition = createTransition(currentDensity, settingsRef.current.transitionDuration);
    drawRef.current = (state: FrameState) => {
      const texture = textureRef.current;
      if (!texture) return;

      const settings = settingsRef.current;
      const numLayers = Math.round(Math.max(1, Math.min(6, settings.layers)));
      const targetDensity = Math.max(0, Math.min(1, settings.density));
      const step = stepTransition(transition, targetDensity, settings.transitionDuration, state);
      currentDensity = step === 1 ? targetDensity : currentDensity + (targetDensity - currentDensity) * step;
      const baseAlpha = currentDensity;
      if (baseAlpha === 0) return;

      // Normalized offsets resize with the canvas; new layers retain existing sheets.
      while (sheets.length < numLayers) {
        sheets.push({ x: state.random(), y: state.random(), phase: state.random() * Math.PI * 2 });
      }

      const { ctx, dt, width, height } = state;
      // Wide, flat wisps at any aspect ratio; a tile is always wider than the canvas.
      const tileWidth = Math.max(width * 1.2, height * 2);
      const tileHeight = Math.max(height * 0.75, tileWidth / 4);
      const size = (texture as Surface | ImageBitmap).width / TILES_X;

      for (let i = 0; i < numLayers; i++) {
        const sheet = sheets[i];
        // Larger wisps look nearer, so they drift faster.
        const scale = 1 + (i * 0.5) % 0.9;
        if (dt > 0) {
          const drift = (12 + (scale - 1) * 30) * settings.speed + state.wind.x * 35 * scale;
          const x = sheet.x - (drift * dt) / (tileWidth * scale);
          sheet.x = x - Math.floor(x);
          sheet.phase += dt * 0.12 * settings.speed;
        }
        const y = sheet.y + Math.sin(sheet.phase) * 0.02;
        ctx.globalAlpha = baseAlpha * (0.9 + Math.sin(sheet.phase * 0.7) * 0.1);
        ctx.drawImage(
          texture,
          sheet.x * size,
          (y - Math.floor(y)) * size,
          (width / (tileWidth * scale)) * size,
          (height / (tileHeight * scale)) * size,
          0, 0, width, height,
        );
      }

      if (groundRef.current) {
        ctx.globalAlpha = baseAlpha;
        ctx.drawImage(groundRef.current, 0, 0, width, height);
      }

      ctx.globalAlpha = 1.0;
    };

    return () => {
      drawRef.current = null;
    };
  }, [ticker, drawRef]);

  return null;
}
