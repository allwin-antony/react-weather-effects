# Changelog

All notable changes to `react-weather-effects` are documented here. Earlier releases are described in the git history and GitHub Releases.

## Unreleased

### Added

- `settleOn` and `settleDepth` props on `Snow`. Falling snow lands on the top edge of the referenced elements, such as a chat box, and piles up. Without `settleOn`, `Snow` behaves as before.
- `collideWith` prop on `Rain`. Rain splashes off the referenced elements, runs around their edges, and drips from the bottom, without piling up. Without `collideWith`, `Rain` behaves as before.
- Demo playground: rebuilt around a list of ready-made examples. Every effect option can be changed, snow and rain land on a chat box or cards you can drag, scenes fade through `Weather`, and the matching code can be copied. Opens with the default white flakes.
- `Weather` component: renders a complete scene from a preset name or a custom scene object, and fades between scenes when `preset` changes.
- The package is marked `'use client'`, so its components can be rendered directly from Next.js App Router server components.

### Changed

- Rain and snow particle counts follow the canvas size. Scenes are unchanged at 1440×900, sparser on smaller canvases, and up to 1.5 times denser on larger ones. Adjust `intensity` to compensate.
- `Fog` looks like drifting, wispy fog that thickens near the ground, instead of separate soft patches. Its props are unchanged, but the same `density` now covers the whole canvas; lower it for a lighter haze.
- `Lightning` bolts are jagged, fork repeatedly, and reach the ground. Each strike flickers two or three times and lights the sky around it. Flicker is limited to three pulses a second per canvas, and reduced motion replaces it with a single fade.
- The default `Lightning` `color` is a bluer `'rgba(150, 180, 255, 0.95)'`. The bolt's core stays white.
- With `transitionDuration` set, particle counts that change because the canvas resized also fade.

### Fixed

- Drips left under an element by `Rain`'s `collideWith` shrink away within seconds of losing their water, instead of hanging for a minute or more.

## 0.4.0 — 2026-11-27

### Added

- `layer` prop on `Rain`, `Snow`, `Fog`, and `Lightning`, matching the existing `Heat` prop. Lower values draw first. Defaults: `Fog` and `Heat` `0`, `Rain` and `Snow` `100`, `Lightning` `200`.
- Changing `layer` on a mounted effect reorders it without resetting particles, textures, or transitions. Previously, `Heat` ignored `layer` changes after mount.
- `WeatherCanvas` `dpr` accepts a number: the maximum device pixel ratio (default `2`), combined with the quality cap. Nonpositive or non-finite values use the default.
- `DPRCap` type export.

### Deprecated

- String values for `dpr`. `'light'` and `'normal'` map to `2`, and `'heavy'` maps to `1.5`, exactly as before. They log a development warning; replace them with the matching number.
- The `DPRWeight` type. Use `DPRCap` or a number.

### Changed

- Core bundle size: 3.28 kB to 3.42 kB minified and gzipped, under the 5 kB budget.

### Tooling

- CI workflow runs typecheck, tests, build, bundle size checks, and the demo build on pull requests and non-`main` pushes.
- The publish workflow skips `npm publish` when the package version already exists on npm.
- pnpm is pinned through `packageManager` (`pnpm@12.21.0`) for local development and CI.
- Demo playground: Max DPR control and a per-effect Layer control.
