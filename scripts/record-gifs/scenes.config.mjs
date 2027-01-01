/**
 * What each GIF records. `start` skips ahead to a good moment; `seconds` is the loop length.
 * `fps` defaults to 20. Use 10 or 20: they divide 60 and fit GIF's whole-centisecond frame delays.
 * @typedef {{ width: number, height: number, start: number, seconds: number, fps?: number }} Scene
 */
const banner = { width: 800, height: 380 };
const tile = { width: 480, height: 270 };

export const scenes = {
  'snow-settle': { ...banner, start: 0, seconds: 10 },
  'rain-splash': { ...banner, start: 3, seconds: 4 },
  snow: { ...tile, start: 2, seconds: 5 },
  rain: { ...tile, start: 2, seconds: 3 },
  lightning: { ...tile, start: 2, seconds: 4 },
  fog: { ...tile, start: 2, seconds: 5, fps: 10 },
  blizzard: { ...tile, start: 2, seconds: 2.5 },
  heat: { ...tile, start: 2, seconds: 4 },
};

/** @typedef {keyof typeof scenes} SceneName */
