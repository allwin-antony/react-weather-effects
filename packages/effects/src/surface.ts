export type Surface = HTMLCanvasElement | OffscreenCanvas;
export type SurfaceContext = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/** Paint an alpha mask once, then tint it, so CSS colors never need parsing. */
export function createTintedSurface(
  width: number,
  height: number,
  color: string,
  paint: (ctx: SurfaceContext, surface: Surface) => void,
): Surface | null {
  let surface: Surface;
  if (typeof OffscreenCanvas !== 'undefined') {
    surface = new OffscreenCanvas(width, height);
  } else if (typeof document !== 'undefined') {
    surface = document.createElement('canvas');
    surface.width = width;
    surface.height = height;
  } else {
    return null;
  }
  const ctx = surface.getContext('2d') as SurfaceContext | null;
  if (!ctx) return null;
  paint(ctx, surface);
  ctx.globalCompositeOperation = 'source-in';
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, width, height);
  return surface;
}
