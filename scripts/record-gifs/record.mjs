/**
 * Records the README GIFs into docs/gifs from the library source.
 *
 *   pnpm gifs              record every scene
 *   pnpm gifs fog heat     record only these
 *
 * Needs ffmpeg on PATH and Playwright with Chromium (`npm install -g playwright && playwright install chromium`).
 * Animation time is stepped by hand, so a slow machine records the same smooth GIF as a fast one.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { scenes } from './scenes.config.mjs';

const here = import.meta.dirname;
const root = path.resolve(here, '../..');
const out = path.join(root, 'docs/gifs');
const require = createRequire(import.meta.url);
const globalRequire = createRequire(path.join(execFileSync('npm', ['root', '-g'], { encoding: 'utf8', shell: process.platform === 'win32' }).trim(), 'x.js'));
const { chromium } = globalRequire('playwright');
// esbuild comes with tsup, which builds the packages.
const esbuild = createRequire(require.resolve('tsup'))('esbuild');

const FADE = 0.6; // Seconds of crossfade that hide the loop point.

const names = process.argv.slice(2);
const unknown = names.filter((name) => !(name in scenes));
if (unknown.length) throw new Error(`Unknown scene: ${unknown.join(', ')}. Use: ${Object.keys(scenes).join(', ')}`);

const bundle = await esbuild.build({
  entryPoints: [path.join(here, 'scenes.tsx')],
  bundle: true,
  write: false,
  jsx: 'automatic',
  define: { 'process.env.NODE_ENV': '"production"' },
  alias: {
    '@react-weather-effects/core': path.join(root, 'packages/core/src'),
    '@react-weather-effects/effects': path.join(root, 'packages/effects/src'),
    'react-weather-effects': path.join(root, 'packages/react-weather-effects/src'),
  },
});
const files = {
  '/': ['text/html', readFileSync(path.join(here, 'index.html'))],
  '/scenes.js': ['text/javascript', bundle.outputFiles[0].text],
  '/desert-road.svg': ['image/svg+xml', readFileSync(path.join(root, 'apps/demo/public/desert-road.svg'))],
};

mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
try {
  for (const name of names.length ? names : Object.keys(scenes)) await record(name, scenes[name]);
} finally {
  await browser.close();
}

async function record(name, { width, height, start, seconds, fps = 20 }) {
  const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'no-preference' });
  page.on('pageerror', (error) => { throw error; });
  await page.route('**/*', (route) => {
    const file = files[new URL(route.request().url()).pathname];
    return file ? route.fulfill({ contentType: file[0], body: file[1] }) : route.fulfill({ status: 404 });
  });
  await page.addInitScript(() => {
    let now = 0;
    let id = 0;
    let queue = new Map();
    window.requestAnimationFrame = (callback) => { queue.set(++id, callback); return id; };
    window.cancelAnimationFrame = (handle) => { queue.delete(handle); };
    window.advance = (frames) => {
      for (let i = 0; i < frames; i++) {
        const callbacks = queue;
        queue = new Map();
        now += 1000 / 60;
        for (const callback of callbacks.values()) callback(now);
      }
    };
  });
  await page.goto(`http://gifs.localhost/?scene=${name}`, { waitUntil: 'networkidle' });
  await page.evaluate((frames) => window.advance(frames), Math.round(start * 60) + 1);

  const frames = mkdtempSync(path.join(tmpdir(), `gif-${name}-`));
  try {
    const total = Math.round((seconds + FADE) * fps);
    for (let i = 0; i < total; i++) {
      await page.evaluate((steps) => window.advance(steps), 60 / fps);
      await page.screenshot({ path: path.join(frames, `${String(i).padStart(4, '0')}.png`) });
    }
    const gif = path.join(out, `${name}.gif`);
    // Fade the extra tail into the head, then build one palette for the whole loop.
    const filter = [
      '[0]split[a][b]',
      `[a]trim=start=${seconds},setpts=PTS-STARTPTS[tail]`,
      `[b]trim=end=${seconds},setpts=PTS-STARTPTS[head]`,
      `[tail][head]xfade=transition=fade:duration=${FADE}:offset=0,split[c][d]`,
      '[c]palettegen=max_colors=64[palette]',
      '[d][palette]paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle',
    ].join(';');
    execFileSync('ffmpeg', [
      '-v', 'error', '-y', '-framerate', String(fps), '-i', path.join(frames, '%04d.png'),
      '-filter_complex', filter, '-loop', '0', gif,
    ], { stdio: 'inherit' });
    console.log(`${name}.gif  ${(statSync(gif).size / 1e6).toFixed(2)} MB`);
  } finally {
    rmSync(frames, { recursive: true, force: true });
    await page.close();
  }
}
