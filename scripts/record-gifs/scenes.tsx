import { useRef, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { Fog, Heat, Lightning, Rain, Snow, WeatherCanvas, presets } from 'react-weather-effects';
import type { SceneName } from './scenes.config.mjs';

const name = new URLSearchParams(location.search).get('scene') as SceneName;

function ChatScene({ children }: { children: (box: React.RefObject<HTMLDivElement | null>) => ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  return (
    <main className="chat">
      <WeatherCanvas seed="readme" quality="high">{children(box)}</WeatherCanvas>
      <div className="box" ref={box}>
        <p>Type a message…</p>
        <div className="row"><span>+</span><b>↑</b></div>
      </div>
    </main>
  );
}

function Tile({ label, wind, children }: { label: string; wind?: { x: number; y: number }; children: ReactNode }) {
  return (
    <main className={`tile ${name}`}>
      {name !== 'heat' && (
        <svg viewBox="0 0 480 270" preserveAspectRatio="none" aria-hidden="true">
          <path className="far" d="M0 190 70 140 120 168 190 104 250 160 310 126 380 172 430 142 480 170V270H0Z" />
          <path className="near" d="M0 232 90 200 180 226 270 196 370 230 480 204V270H0Z" />
        </svg>
      )}
      <WeatherCanvas seed="readme" quality="high" wind={wind}>{children}</WeatherCanvas>
      <h1>{label}</h1>
    </main>
  );
}

const views: Record<SceneName, () => ReactNode> = {
  'snow-settle': () => <ChatScene>{(box) => <Snow intensity={0.5} settleOn={box} />}</ChatScene>,
  'rain-splash': () => <ChatScene>{(box) => <Rain intensity={0.5} collideWith={box} />}</ChatScene>,
  snow: () => <Tile label="Snow" wind={presets.snowfall.wind}><Snow {...presets.snowfall.snow} /></Tile>,
  rain: () => <Tile label="Rain" wind={{ x: 0.3, y: 0 }}><Rain intensity={0.5} splashes /></Tile>,
  lightning: () => (
    <Tile label="Lightning" wind={presets.thunderstorm.wind}>
      <Rain {...presets.thunderstorm.rain} intensity={0.4} />
      <Lightning frequency="frequent" />
    </Tile>
  ),
  fog: () => <Tile label="Fog" wind={{ x: 0.6, y: 0 }}><Fog density={0.8} speed={2} layers={4} /></Tile>,
  blizzard: () => (
    <Tile label="Blizzard" wind={presets.blizzard.wind}>
      <Snow {...presets.blizzard.snow} />
      <Fog {...presets.blizzard.fog} />
    </Tile>
  ),
  heat: () => <Tile label="Heat"><Heat {...presets.heatwave.heat} intensity={1} backgroundImage="/desert-road.svg" /></Tile>,
};

createRoot(document.getElementById('root')!).render(views[name]());
