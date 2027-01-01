import { presets, type PresetName, type ScenePreset } from 'react-weather-effects';

export type EffectId = 'rain' | 'snow' | 'fog' | 'lightning' | 'heat';
export type Target = 'none' | 'chat' | 'cards';
export type Backdrop = 'night' | 'sunset' | 'dark' | 'mountains' | 'desert' | 'light';

export interface Example {
  id: string;
  label: string;
  hint: string;
  icon: EffectId;
  scene: ScenePreset;
  backdrop: Backdrop;
  target: Target;
  /** Set when the scene is exactly a bundled preset. */
  preset?: PresetName;
}

export const DESERT_IMAGE = '/desert-road.svg';

export const BACKDROPS: Record<Backdrop, { label: string; background: string }> = {
  night: { label: 'Night sky', background: 'radial-gradient(ellipse at bottom, #1B2735 0%, #090A0F 100%)' },
  dark: { label: 'Dark', background: 'linear-gradient(180deg, #090d16 0%, #111827 100%)' },
  mountains: { label: 'Mountains', background: 'linear-gradient(135deg, #0f2027 0%, #203a43 50%, #2c5364 100%)' },
  sunset: { label: 'Sunset', background: 'linear-gradient(to bottom, #2b1055, #7597de)' },
  light: { label: 'Light page', background: '#f3f5f8' },
  desert: { label: 'Desert road', background: `#c6b79b url("${DESERT_IMAGE}") center / cover no-repeat` },
};

const bundled = (
  preset: PresetName,
  label: string,
  hint: string,
  icon: EffectId,
  backdrop: Backdrop,
): Example => ({ id: preset, label, hint, icon, backdrop, preset, scene: presets[preset], target: 'none' });

export const EXAMPLE_GROUPS: { title: string; isNew?: boolean; examples: Example[] }[] = [
  {
    title: 'Lands on your page',
    isNew: true,
    examples: [
      { id: 'snow-chat', label: 'Snow on a chat box', hint: 'Piles up on the top edge', icon: 'snow', backdrop: 'night', target: 'chat', scene: { wind: { x: 0.2, y: 0 }, snow: { intensity: 0.6, speed: 0.85 } } },
      { id: 'rain-chat', label: 'Rain off a chat box', hint: 'Splashes, runs off, drips', icon: 'rain', backdrop: 'dark', target: 'chat', scene: { wind: { x: 0.2, y: 0 }, rain: { intensity: 0.7, angle: 8 } } },
      { id: 'snow-cards', label: 'Deep snow on cards', hint: 'Three elements at once', icon: 'snow', backdrop: 'mountains', target: 'cards', scene: { wind: { x: 0.3, y: 0 }, snow: { intensity: 0.95, speed: 1.2, settleDepth: 32 } } },
      { id: 'storm-cards', label: 'Storm over cards', hint: 'Rain, fog and lightning', icon: 'lightning', backdrop: 'dark', target: 'cards', scene: presets.thunderstorm },
    ],
  },
  {
    title: 'Weather presets',
    examples: [
      bundled('drizzle', 'Drizzle', 'Fine, slow droplets', 'rain', 'dark'),
      bundled('rainstorm', 'Rainstorm', 'Wind and ground splashes', 'rain', 'dark'),
      bundled('thunderstorm', 'Thunderstorm', 'Downpour with bolts', 'lightning', 'dark'),
      bundled('snowfall', 'Snowfall', 'Calm white flakes', 'snow', 'night'),
      bundled('blizzard', 'Blizzard', 'Fast snow in thick fog', 'snow', 'night'),
      bundled('mist', 'Mist', 'Dense drifting haze', 'fog', 'sunset'),
      bundled('heatwave', 'Desert heat', 'Shimmer and mirage', 'heat', 'desert'),
    ],
  },
  {
    title: 'Custom looks',
    examples: [
      { id: 'crystal', label: 'Crystal snow', hint: 'SVG flake artwork', icon: 'snow', backdrop: 'night', target: 'none', scene: { wind: { x: 0.25, y: 0 }, snow: { intensity: 0.55, speed: 0.8, sprite: '/crystal-snowflake.svg', minSize: 8, maxSize: 22 } } },
      { id: 'dendrite', label: 'Dendrite snow', hint: 'PNG flake artwork', icon: 'snow', backdrop: 'mountains', target: 'none', scene: { wind: { x: -0.15, y: 0 }, snow: { intensity: 0.45, speed: 0.7, sprite: '/snowflake-sprite.png', minSize: 8, maxSize: 22 } } },
      { id: 'sleet', label: 'Sleet', hint: 'Rain and snow together', icon: 'rain', backdrop: 'dark', target: 'chat', scene: { wind: { x: 0.5, y: 0 }, rain: { intensity: 0.45, dropLength: 0.7 }, snow: { intensity: 0.5, speed: 1.4 }, fog: { density: 0.25 } } },
      { id: 'violet', label: 'Violet storm', hint: 'Colored rain and bolts', icon: 'lightning', backdrop: 'sunset', target: 'none', scene: { wind: { x: 0.4, y: 0 }, rain: { intensity: 0.6, color: 'rgba(216, 180, 254, 0.8)' }, lightning: { frequency: 'frequent', color: 'rgba(216, 180, 254, 0.95)' } } },
      { id: 'light-rain', label: 'Rain on a light page', hint: 'Darker drops for contrast', icon: 'rain', backdrop: 'light', target: 'chat', scene: { rain: { intensity: 0.6, color: 'rgba(63, 98, 140, 0.8)' } } },
    ],
  },
];

export const EXAMPLES = EXAMPLE_GROUPS.flatMap((group) => group.examples);
