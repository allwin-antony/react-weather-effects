import { WeatherCanvas, type WeatherCanvasProps } from '@react-weather-effects/core';
import { Fog } from './Fog';
import { Heat } from './Heat';
import { Lightning } from './Lightning';
import { type PresetName, presets, type ScenePreset } from './presets';
import { Rain } from './Rain';
import { Snow } from './Snow';

export interface WeatherProps extends WeatherCanvasProps {
  /** Name of a bundled preset, or a custom scene object. An empty object `{}` is clear weather. */
  preset: PresetName | ScenePreset;
  /** Fade duration in milliseconds when `preset` changes. Defaults to 800; 0 switches immediately. */
  transitionDuration?: number;
}

/** A complete weather scene: a `WeatherCanvas` with every effect the preset needs. */
export function Weather({
  preset,
  transitionDuration = 800,
  children,
  ...canvasProps
}: WeatherProps) {
  const scene: ScenePreset = typeof preset === 'string' ? presets[preset] : preset;

  // Effects missing from the scene stay mounted at zero so they can fade out.
  return (
    <WeatherCanvas wind={scene.wind} {...canvasProps}>
      <Heat intensity={0} transitionDuration={transitionDuration} layer={-1} {...scene.heat} />
      <Fog density={0} transitionDuration={transitionDuration} {...scene.fog} />
      <Rain intensity={0} transitionDuration={transitionDuration} {...scene.rain} />
      <Snow intensity={0} transitionDuration={transitionDuration} {...scene.snow} />
      {scene.lightning && <Lightning {...scene.lightning} />}
      {children}
    </WeatherCanvas>
  );
}
