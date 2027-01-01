import React, { useEffect, useRef, useState } from 'react';
import {
  Weather,
  type FogProps,
  type HeatProps,
  type LightningProps,
  type Quality,
  type RainProps,
  type ReducedMotionProp,
  type ScenePreset,
  type SnowProps,
} from 'react-weather-effects';
import { ColorControl, Icon, Movable, Section, Select, Slider, Toggle } from './controls';
import { BACKDROPS, DESERT_IMAGE, EXAMPLE_GROUPS, EXAMPLES, type Backdrop, type EffectId, type Example, type Target } from './examples';

interface Settings {
  rain: RainProps;
  snow: SnowProps;
  fog: FogProps;
  lightning: LightningProps;
  heat: HeatProps;
}
type PreviewWidth = 'fill' | 'tablet' | 'phone';
type InspectorTab = 'effects' | 'canvas' | 'code';

const EFFECTS: { id: EffectId; label: string; description: string }[] = [
  { id: 'snow', label: 'Snow', description: 'White flakes or your own artwork. Can pile up on elements.' },
  { id: 'rain', label: 'Rain', description: 'Wind-driven streaks. Can splash and run off elements.' },
  { id: 'fog', label: 'Fog', description: 'Layered, drifting haze.' },
  { id: 'lightning', label: 'Lightning', description: 'Branching bolts with an optional flash.' },
  { id: 'heat', label: 'Heat', description: 'Hot-air refraction and a horizon mirage.' },
];

// Heat sits below the other effects so its sampled background never covers them.
const DEFAULT_LAYERS: Record<EffectId, number> = { heat: -1, fog: 0, rain: 100, snow: 100, lightning: 200 };

const TARGETS: readonly (readonly [Target, string])[] = [['chat', 'Chat box'], ['cards', 'Three cards'], ['none', 'Nothing']];
const SPRITES = [
  ['', 'White flakes · built-in'],
  ['/crystal-snowflake.svg', 'Crystal · SVG'],
  ['/snowflake-sprite.png', 'Dendrite · PNG'],
  ['/snowflake-sprite-2.png', 'Teal dendrite · PNG'],
] as const;

const pct = (v: number) => `${Math.round(v * 100)}%`;
const times = (v: number) => `${v.toFixed(2)}×`;
const deg = (v: number) => `${v}°`;
const fixed2 = (v: number) => v.toFixed(2);
const pixels = (v: number) => `${v} px`;

const indent = (text: string) => text.replace(/\n/g, '\n  ');

/** Prints a scene value as source code. Refs print as the variable names used in the snippet. */
function toSource(value: unknown, refNames: Map<unknown, string>): string {
  const name = refNames.get(value);
  if (name) return name;
  if (typeof value === 'string') return `'${value}'`;
  if (typeof value !== 'object' || value === null) return String(value);
  const entries = Object.entries(value)
    .filter(([, entry]) => entry !== undefined)
    .map(([key, entry]) => `${key}: ${toSource(entry, refNames)}`);
  const inline = `{ ${entries.join(', ')} }`;
  return inline.length <= 44 && !inline.includes('\n') ? inline : `{\n${entries.map((entry) => `  ${indent(entry)},\n`).join('')}}`;
}

export function App() {
  const first = EXAMPLES[0]!;
  const [example, setExample] = useState<Example>(first);
  const [edited, setEdited] = useState(false);
  const [resets, setResets] = useState(0);

  // --- Scene ---
  const [settings, setSettings] = useState<Settings>({ rain: {}, fog: {}, lightning: {}, heat: {}, snow: first.scene.snow! });
  const [enabled, setEnabled] = useState<Record<EffectId, boolean>>({ rain: false, snow: true, fog: false, lightning: false, heat: false });
  const [wind, setWind] = useState(first.scene.wind ?? { x: 0, y: 0 });
  const [backdrop, setBackdrop] = useState<Backdrop>(first.backdrop);
  const [target, setTarget] = useState<Target>(first.target);
  const [settles, setSettles] = useState(true);
  const [collides, setCollides] = useState(true);

  // --- Canvas ---
  const [fullscreen, setFullscreen] = useState(false);
  const [previewWidth, setPreviewWidth] = useState<PreviewWidth>('fill');
  const [quality, setQuality] = useState<Quality>('medium');
  const [maxDpr, setMaxDpr] = useState(2);
  const [motion, setMotion] = useState<ReducedMotionProp>('auto');
  const [paused, setPaused] = useState(false);
  const [fade, setFade] = useState(800);
  const [seed, setSeed] = useState('');

  // --- Interface ---
  const [selected, setSelected] = useState<EffectId>('snow');
  const [tab, setTab] = useState<InspectorTab>('effects');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [copyLabel, setCopyLabel] = useState('Copy code');

  const chatRef = useRef<HTMLDivElement>(null);
  const card1 = useRef<HTMLDivElement>(null);
  const card2 = useRef<HTMLDivElement>(null);
  const card3 = useRef<HTMLDivElement>(null);
  const [cardRefs] = useState([card1, card2, card3]);
  const targetRefs = target === 'chat' ? chatRef : target === 'cards' ? cardRefs : undefined;

  const stageRef = useRef<HTMLDivElement>(null);
  const [stageSize, setStageSize] = useState('');
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setStageSize(`${Math.round(entry.contentRect.width)} × ${Math.round(entry.contentRect.height)}`);
    });
    observer.observe(stageRef.current!);
    return () => observer.disconnect();
  }, []);

  const [prefersStill, setPrefersStill] = useState(false);
  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setPrefersStill(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    if (!fullscreen) return;
    const onKeyDown = (e: KeyboardEvent) => { if (e.key === 'Escape') setFullscreen(false); };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [fullscreen]);

  const applyExample = (next: Example) => {
    const { scene } = next;
    setExample(next);
    setEdited(false);
    setResets((count) => count + 1);
    // Effects missing from the new scene keep their settings, so they fade out without changing look.
    setSettings((prev) => ({
      rain: scene.rain ?? prev.rain,
      snow: scene.snow ?? prev.snow,
      fog: scene.fog ?? prev.fog,
      lightning: scene.lightning ?? prev.lightning,
      heat: scene.heat ?? prev.heat,
    }));
    setEnabled({ rain: !!scene.rain, snow: !!scene.snow, fog: !!scene.fog, lightning: !!scene.lightning, heat: !!scene.heat });
    setWind(scene.wind ?? { x: 0, y: 0 });
    setBackdrop(next.backdrop);
    setTarget(next.target);
    setSettles(true);
    setCollides(true);
    setSelected(next.icon);
  };

  /** Wraps a scene setter so the scene is marked as changed from its example. */
  const edit = <T,>(setter: (value: T) => void) => (value: T) => { setter(value); setEdited(true); };
  const set = <K extends EffectId>(id: K, patch: Settings[K]) => {
    setSettings((prev) => ({ ...prev, [id]: { ...prev[id], ...patch } }));
    setEdited(true);
  };
  const toggleEffect = (id: EffectId, on: boolean) => {
    setEnabled((prev) => ({ ...prev, [id]: on }));
    setEdited(true);
  };

  const { rain, snow, fog, lightning, heat } = settings;
  const fullRain: RainProps = { ...rain, collideWith: collides ? targetRefs : undefined };
  const fullSnow: SnowProps = { ...snow, settleOn: settles ? targetRefs : undefined };
  // The ground in the desert image starts at 52% of its height.
  const horizon = heat.horizon ?? (backdrop === 'desert' ? 0.52 : undefined);
  const fullHeat: HeatProps = { ...heat, horizon, backgroundImage: backdrop === 'desert' ? DESERT_IMAGE : undefined };

  // Rendered scene: switched-off effects stay at zero so they fade with their current look.
  const scene: ScenePreset = {
    wind,
    rain: enabled.rain ? fullRain : { ...fullRain, intensity: 0 },
    snow: enabled.snow ? fullSnow : { ...fullSnow, intensity: 0 },
    fog: enabled.fog ? fog : { ...fog, density: 0 },
    lightning: enabled.lightning ? lightning : undefined,
    heat: enabled.heat ? fullHeat : { ...fullHeat, intensity: 0 },
  };

  const mode = fullscreen ? 'fullscreen' : 'contained';
  const still = motion === 'static' || (motion === 'auto' && prefersStill);
  const activeEffects = EFFECTS.filter((effect) => enabled[effect.id]);
  const title = `${example.label}${edited ? ' · edited' : ''}`;
  const status = motion === 'off' ? 'Rendering off' : still ? 'Still' : paused ? 'Paused' : 'Animated';

  // --- Code for the current scene ---
  const isBundled = !!example.preset && !edited && backdrop !== 'desert';
  const usesTargets = !!targetRefs && ((enabled.snow && settles) || (enabled.rain && collides));
  const refNames = new Map<unknown, string>([[chatRef, 'chatBox'], [cardRefs, '[card1, card2, card3]']]);
  const names = !usesTargets ? [] : target === 'chat' ? ['chatBox'] : ['card1', 'card2', 'card3'];
  const props = [
    `mode="${mode}"`,
    quality !== 'medium' && `quality="${quality}"`,
    maxDpr !== 2 && `dpr={${maxDpr}}`,
    motion !== 'auto' && `reducedMotion="${motion}"`,
    paused && 'paused',
    fade !== 800 && `transitionDuration={${fade}}`,
    seed && `seed={${JSON.stringify(seed)}}`,
  ].filter(Boolean).join(' ');
  const visibleScene: ScenePreset = {
    wind,
    rain: enabled.rain ? fullRain : undefined,
    snow: enabled.snow ? fullSnow : undefined,
    fog: enabled.fog ? fog : undefined,
    lightning: enabled.lightning ? lightning : undefined,
    heat: enabled.heat ? fullHeat : undefined,
  };
  const code = [
    usesTargets && "import { useRef } from 'react';",
    "import { Weather } from 'react-weather-effects';",
    '',
    'export function Scene() {',
    ...names.map((name) => `  const ${name} = useRef(null);`),
    !isBundled && `  const scene = ${indent(toSource(visibleScene, refNames))};\n`,
    '  return (',
    // A contained canvas fills its nearest positioned ancestor.
    fullscreen ? '    <>' : "    <div style={{ position: 'relative', height: 480 }}>",
    `      <Weather preset=${isBundled ? `"${example.preset}"` : '{scene}'} ${props} />`,
    ...names.map((name) => `      <div ref={${name}}>…</div>`),
    fullscreen ? '    </>' : '    </div>',
    '  );',
    '}',
  ].filter((line) => line !== false).join('\n');

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopyLabel('Copied');
    } catch {
      setCopyLabel('Select the code to copy it');
    }
    setTimeout(() => setCopyLabel('Copy code'), 1600);
  };

  const exampleSelect = (
    <select aria-label="Example" value={example.id} onChange={(e) => applyExample(EXAMPLES.find((item) => item.id === e.target.value)!)}>
      {EXAMPLE_GROUPS.map((group) => (
        <optgroup key={group.title} label={group.title}>
          {group.examples.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
        </optgroup>
      ))}
    </select>
  );
  const pauseButton = (
    <button type="button" className="button" aria-pressed={paused} onClick={() => setPaused((value) => !value)}>
      <Icon name={paused ? 'play' : 'pause'} size={16} />{paused ? 'Resume' : 'Pause'}
    </button>
  );
  const resetButton = (
    <button type="button" className="button" onClick={() => applyExample(example)}><Icon name="reset" size={16} />Reset</button>
  );

  const frequency = lightning.frequency ?? 'occasional';
  const selectedEffect = EFFECTS.find((effect) => effect.id === selected)!;
  const tabs: [InspectorTab, string][] = [['effects', 'Effects'], ['canvas', 'Canvas'], ['code', 'Code']];

  return (
    <div className={`studio${fullscreen ? ' studio--fullscreen' : ''}`}>
      <header className="site-header">
        <div className="header-inner">
          <div className="brand">
            <span className="brand-mark"><Icon name="cloud" size={24} /></span>
            <div><p className="brand-name">react-weather-effects</p><p className="brand-detail">An open-source React library</p></div>
          </div>
          <nav className="site-links" aria-label="Project links">
            <a href="https://github.com/allwin-antony/react-weather-effects#readme" target="_blank" rel="noopener noreferrer">Docs</a>
            <a href="https://www.npmjs.com/package/react-weather-effects" target="_blank" rel="noopener noreferrer">npm</a>
            <a href="https://github.com/allwin-antony/react-weather-effects" target="_blank" rel="noopener noreferrer">GitHub</a>
            <a href="https://github.com/sponsors/allwin-antony" target="_blank" rel="noopener noreferrer">Sponsor <span aria-hidden="true">↗</span></a>
          </nav>
        </div>
      </header>

      <main className="workspace">
        <div className="workspace-heading">
          <div><h1>Weather playground</h1><p>Pick an example, change anything about it, then copy the code.</p></div>
          <div className="workspace-actions">
            {pauseButton}
            {resetButton}
            <button type="button" className="button button--primary" onClick={() => { setDrawerOpen(false); setFullscreen(true); }}><Icon name="expand" size={16} />Fullscreen</button>
          </div>
        </div>

        <div className="workspace-grid">
          <nav className="examples" aria-label="Examples">
            {EXAMPLE_GROUPS.map((group) => (
              <section className="example-group" key={group.title}>
                <h2>{group.title}{group.isNew && <span className="badge">New</span>}</h2>
                <ul>
                  {group.examples.map((item) => (
                    <li key={item.id}>
                      <button type="button" aria-pressed={example.id === item.id} onClick={() => applyExample(item)}>
                        <Icon name={item.icon} />
                        <span><strong>{item.label}</strong><small>{item.hint}</small></span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </nav>

          <section className="preview-panel" aria-label="Scene preview">
            <div className="preview-toolbar">
              <label className="toolbar-field">
                <span>Weather lands on</span>
                <select value={target} onChange={(e) => edit(setTarget)(e.target.value as Target)}>
                  {TARGETS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </label>
              <label className="toolbar-field">
                <span>Backdrop</span>
                <select value={backdrop} onChange={(e) => edit(setBackdrop)(e.target.value as Backdrop)}>
                  {Object.entries(BACKDROPS).map(([value, { label }]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </label>
            </div>
            <div className="preview-area">
              <div className={`preview-stage preview-stage--${previewWidth}`} ref={stageRef} style={{ background: BACKDROPS[backdrop].background }}>
                {/* A new seed only affects new particles, so restart the scene when it changes. */}
                <Weather
                  key={seed}
                  preset={scene}
                  mode={mode}
                  quality={quality}
                  dpr={maxDpr}
                  reducedMotion={motion}
                  paused={paused}
                  transitionDuration={fade}
                  seed={seed || undefined}
                />
                {target === 'chat' && (
                  <Movable key={`${resets}-${mode}-${previewWidth}`} ref={chatRef} label="chat box" className="demo-chat">
                    <textarea aria-label="Demo chat message" placeholder="Type here, or drag me by the dots…" rows={2} />
                  </Movable>
                )}
                {target === 'cards' && (
                  <div className="demo-cards">
                    {cardRefs.map((ref, index) => (
                      <Movable key={`${index}-${resets}-${mode}-${previewWidth}`} ref={ref} label={`card ${index + 1}`} className="demo-card">
                        <strong>{['Square', 'Rounded', 'Pill'][index]}</strong><span>Drag me</span>
                      </Movable>
                    ))}
                  </div>
                )}
                {(activeEffects.length === 0 || motion === 'off') && (
                  <div className="preview-note preview-note--center" data-light={backdrop === 'light' || backdrop === 'desert'}>
                    <p>{motion === 'off' ? 'Rendering is turned off' : 'Clear skies'}</p>
                    <span>{motion === 'off' ? 'Change Motion in the Canvas tab to show the effects.' : 'Turn on an effect, or pick an example.'}</span>
                  </div>
                )}
                {motion === 'auto' && prefersStill && (
                  <div className="still-notice">
                    Your device asks for reduced motion, so the scene is still.
                    <button type="button" onClick={() => setMotion('animated')}>Animate anyway</button>
                  </div>
                )}
              </div>
            </div>
            <div className="preview-footer">
              <div className="scene-summary"><strong>{title}</strong><span>{activeEffects.map((effect) => effect.label).join(', ') || 'No effects'}</span></div>
              <span className="motion-status" data-paused={status !== 'Animated'}><span aria-hidden="true" />{status}</span>
              <span className="size-label">{stageSize} px</span>
            </div>
          </section>

          {fullscreen && (
            <div className="fullscreen-bar" role="toolbar" aria-label="Fullscreen controls">
              {exampleSelect}
              {pauseButton}
              {resetButton}
              <button type="button" className="button" aria-expanded={drawerOpen} aria-controls="inspector" onClick={() => setDrawerOpen((open) => !open)}><Icon name="controls" size={16} />Controls</button>
              <button type="button" className="button button--primary" onClick={() => setFullscreen(false)}><Icon name="close" size={16} />Exit</button>
            </div>
          )}

          <aside className="inspector" id="inspector" aria-label="Scene controls" hidden={fullscreen && !drawerOpen}>
            <div className="inspector-tabs" role="tablist" aria-label="Controls" onKeyDown={(e) => {
              const index = tabs.findIndex(([id]) => id === tab);
              const next = { ArrowLeft: (index + 2) % 3, ArrowRight: (index + 1) % 3, Home: 0, End: 2 }[e.key];
              if (next === undefined) return;
              e.preventDefault();
              setTab(tabs[next]![0]);
              document.getElementById(`tab-${tabs[next]![0]}`)?.focus();
            }}>
              {tabs.map(([id, label]) => (
                <button type="button" key={id} role="tab" id={`tab-${id}`} aria-controls="tab-panel" aria-selected={tab === id} tabIndex={tab === id ? 0 : -1} onClick={() => setTab(id)}>{label}</button>
              ))}
            </div>

            <div className="inspector-body" role="tabpanel" id="tab-panel" aria-labelledby={`tab-${tab}`} key={tab}>
              {tab === 'effects' && (
                <>
                  <div className="effect-picker" role="group" aria-label="Effect to adjust">
                    {EFFECTS.map((effect) => (
                      <button type="button" key={effect.id} aria-pressed={selected === effect.id} data-on={enabled[effect.id]} onClick={() => setSelected(effect.id)}>
                        <Icon name={effect.id} size={20} /><span>{effect.label}</span>
                        <span className="sr-only">{enabled[effect.id] ? ', on' : ', off'}</span>
                      </button>
                    ))}
                  </div>
                  <section className="effect-controls" aria-labelledby="effect-heading">
                    <div className="effect-heading">
                      <div><h2 id="effect-heading">{selectedEffect.label}</h2><p>{selectedEffect.description}</p></div>
                      <Toggle label={`Show ${selectedEffect.label}`} checked={enabled[selected]} onChange={(on) => toggleEffect(selected, on)} compact />
                    </div>
                    {!enabled[selected] && (
                      <p className="control-note">{selectedEffect.label} is off. <button type="button" onClick={() => toggleEffect(selected, true)}>Turn it on</button></p>
                    )}

                    {selected === 'snow' && (
                      <>
                        <Section title="Landing on elements">
                          <Toggle label="Settle and pile up" checked={settles} onChange={edit(setSettles)} />
                          {settles && target === 'none' && <p className="control-note">There is nothing to land on. <button type="button" onClick={() => edit(setTarget)('chat')}>Add a chat box</button></p>}
                          {settles && <Slider label="Deepest pile" value={snow.settleDepth ?? 14} min={2} max={40} step={1} format={pixels} onChange={(settleDepth) => set('snow', { settleDepth })} />}
                        </Section>
                        <Section title="Amount and speed">
                          <Slider label="Intensity" value={snow.intensity ?? 0.5} min={0} max={1} step={0.01} format={pct} onChange={(intensity) => set('snow', { intensity })} />
                          <Slider label="Speed" value={snow.speed ?? 1} min={0} max={2.5} step={0.05} format={times} onChange={(speed) => set('snow', { speed })} />
                        </Section>
                        <Section title="Look">
                          <Select label="Flake" value={snow.sprite ?? ''} options={SPRITES} onChange={(sprite) => set('snow', { sprite: sprite || undefined, minSize: undefined, maxSize: undefined })} />
                          {!snow.sprite && <ColorControl label="Color" value={snow.color ?? 'rgba(255, 255, 255, 0.85)'} onChange={(color) => set('snow', { color })} />}
                          <div className="control-grid">
                            <Slider label="Min size" value={snow.minSize ?? (snow.sprite ? 6 : 1.5)} min={0.5} max={30} step={0.5} format={pixels} onChange={(minSize) => set('snow', { minSize })} />
                            <Slider label="Max size" value={snow.maxSize ?? (snow.sprite ? 18 : 4)} min={1} max={40} step={0.5} format={pixels} onChange={(maxSize) => set('snow', { maxSize })} />
                          </div>
                        </Section>
                        <Section title="Movement">
                          <Toggle label="Sway from side to side" checked={snow.wobble ?? true} onChange={(wobble) => set('snow', { wobble })} />
                          {snow.sprite ? (
                            <>
                              <Toggle label="Spin" checked={snow.rotation ?? snow.wobble ?? true} onChange={(rotation) => set('snow', { rotation })} />
                              <Slider label="Spin speed" value={snow.rotationSpeed ?? 1} min={0} max={3} step={0.1} format={times} onChange={(rotationSpeed) => set('snow', { rotationSpeed })} />
                            </>
                          ) : <p className="control-note">Choose crystal or dendrite flakes to adjust their spin.</p>}
                        </Section>
                      </>
                    )}

                    {selected === 'rain' && (
                      <>
                        <Section title="Landing on elements">
                          <Toggle label="Splash and run off" checked={collides} onChange={edit(setCollides)} />
                          {collides && target === 'none' && <p className="control-note">There is nothing to land on. <button type="button" onClick={() => edit(setTarget)('chat')}>Add a chat box</button></p>}
                          <Toggle label="Splash on the ground" checked={rain.splashes ?? false} onChange={(splashes) => set('rain', { splashes })} />
                        </Section>
                        <Section title="Amount and speed">
                          <Slider label="Intensity" value={rain.intensity ?? 0.7} min={0} max={1} step={0.01} format={pct} onChange={(intensity) => set('rain', { intensity })} />
                          <Slider label="Speed" value={rain.speed ?? 1} min={0} max={2.5} step={0.05} format={times} onChange={(speed) => set('rain', { speed })} />
                          <Slider label="Angle" value={rain.angle ?? 10} min={-45} max={45} step={1} format={deg} onChange={(angle) => set('rain', { angle })} />
                        </Section>
                        <Section title="Look">
                          <ColorControl label="Color" value={rain.color ?? 'rgba(190, 215, 245, 0.8)'} onChange={(color) => set('rain', { color })} />
                          <div className="control-grid">
                            <Slider label="Length" value={rain.dropLength ?? 1} min={0.2} max={3} step={0.1} format={times} onChange={(dropLength) => set('rain', { dropLength })} />
                            <Slider label="Thickness" value={rain.dropThickness ?? 1} min={0.4} max={3} step={0.1} format={times} onChange={(dropThickness) => set('rain', { dropThickness })} />
                          </div>
                        </Section>
                      </>
                    )}

                    {selected === 'fog' && (
                      <Section title="Atmosphere">
                        <Slider label="Density" value={fog.density ?? 0.4} min={0} max={1} step={0.01} format={pct} onChange={(density) => set('fog', { density })} />
                        <Slider label="Speed" value={fog.speed ?? 1} min={0} max={2.5} step={0.05} format={times} onChange={(speed) => set('fog', { speed })} />
                        <Slider label="Fog layers" value={fog.layers ?? 3} min={1} max={6} step={1} onChange={(layers) => set('fog', { layers })} />
                        <ColorControl label="Color" value={fog.color ?? 'rgba(220, 225, 235, 0.35)'} onChange={(color) => set('fog', { color })} />
                      </Section>
                    )}

                    {selected === 'lightning' && (
                      <>
                        <Section title="Timing">
                          <Select
                            label="How often"
                            value={typeof frequency === 'number' ? 'custom' : frequency}
                            options={[['rare', 'Rare · about every 12 s'], ['occasional', 'Occasional · about every 6 s'], ['frequent', 'Frequent · about every 3 s'], ['custom', 'Custom strikes per minute']] as const}
                            onChange={(value) => set('lightning', { frequency: value === 'custom' ? 15 : value })}
                          />
                          {typeof frequency === 'number' && <Slider label="Strikes per minute" value={frequency} min={2} max={30} step={1} onChange={(value) => set('lightning', { frequency: value })} />}
                        </Section>
                        <Section title="Look">
                          <Slider label="Brightness" value={lightning.brightness ?? 1} min={0} max={2} step={0.1} format={times} onChange={(brightness) => set('lightning', { brightness })} />
                          <ColorControl label="Bolt color" value={lightning.color ?? 'rgba(150, 180, 255, 0.95)'} onChange={(color) => set('lightning', { color })} />
                        </Section>
                        <Section title="Screen flash">
                          <Toggle label="Light up the whole scene" checked={lightning.flash ?? false} onChange={(flash) => set('lightning', { flash })} />
                          {lightning.flash && <Slider label="Flash strength" value={lightning.flashIntensity ?? 0.3} min={0} max={1} step={0.05} format={pct} onChange={(flashIntensity) => set('lightning', { flashIntensity })} />}
                          <p className="control-note">Off by default for photosensitive viewers, at most one flash every 2 seconds, and never with reduced motion.</p>
                        </Section>
                      </>
                    )}

                    {selected === 'heat' && (
                      <>
                        {backdrop !== 'desert' && <p className="control-note">Heat bends an image, so this backdrop shows only a light haze. <button type="button" onClick={() => edit(setBackdrop)('desert')}>Use the desert road</button></p>}
                        <Section title="Distortion">
                          <Slider label="Intensity" value={heat.intensity ?? 0.5} min={0} max={1} step={0.01} format={pct} onChange={(intensity) => set('heat', { intensity })} />
                          <Slider label="Speed" value={heat.speed ?? 1} min={0} max={3} step={0.1} format={times} onChange={(speed) => set('heat', { speed })} />
                          <Slider label="Horizon height" value={horizon ?? 0.55} min={0.1} max={0.9} step={0.01} format={pct} onChange={(value) => set('heat', { horizon: value })} />
                        </Section>
                        <Section title="Layers of heat">
                          <Toggle label="Mirage at the horizon" checked={heat.mirage ?? true} onChange={(mirage) => set('heat', { mirage })} />
                          <Toggle label="Rising shimmer" checked={heat.shimmer ?? true} onChange={(shimmer) => set('heat', { shimmer })} />
                          <Toggle label="Fine turbulence" checked={heat.wisps ?? true} onChange={(wisps) => set('heat', { wisps })} />
                          <ColorControl label="Haze color" value={heat.color ?? 'rgba(255, 225, 180, 0.08)'} onChange={(color) => set('heat', { color })} />
                        </Section>
                      </>
                    )}

                    <Section title="Draw order">
                      <Select
                        label="Layer"
                        value={settings[selected].layer ?? DEFAULT_LAYERS[selected]}
                        options={[[-1, 'Back · -1'], [0, 'Background · 0'], [100, 'Midground · 100'], [200, 'Foreground · 200'], [300, 'Front · 300']]}
                        onChange={(layer) => set(selected, { layer })}
                      />
                    </Section>
                  </section>
                </>
              )}

              {tab === 'canvas' && (
                <div className="tab-content">
                  <Section title="Wind">
                    <Slider label="Left to right" value={wind.x} min={-2} max={2} step={0.05} format={fixed2} onChange={(x) => edit(setWind)({ ...wind, x })} />
                    <Slider label="Up and down" value={wind.y} min={-1} max={1} step={0.05} format={fixed2} onChange={(y) => edit(setWind)({ ...wind, y })} />
                  </Section>
                  <Section title="Changing scenes">
                    <Slider label="Fade time" value={fade} min={0} max={3000} step={100} format={(value) => `${value} ms`} onChange={setFade} />
                    <p className="control-note">Pick another example to see one scene fade into the next.</p>
                  </Section>
                  <Section title="Size">
                    <Select label="Preview width" value={previewWidth} options={[['fill', 'Fill the space'], ['tablet', 'Tablet · 600 px'], ['phone', 'Phone · 340 px']] as const} onChange={setPreviewWidth} />
                    <p className="control-note">Rain and snow draw fewer particles on a small canvas and more on a large one. Try Phone, then Fullscreen.</p>
                  </Section>
                  <Section title="Performance">
                    <Select label="Quality" value={quality} options={[['low', 'Low · fewest particles'], ['medium', 'Medium · default'], ['high', 'High · most particles']] as const} onChange={setQuality} />
                    <Select label="Sharpness limit (DPR)" value={maxDpr} options={[[1, '1× · fastest'], [1.5, '1.5×'], [2, '2× · default']]} onChange={setMaxDpr} />
                  </Section>
                  <Section title="Motion">
                    <Select label="Reduced motion" value={motion} options={[['auto', 'Auto · follow the device'], ['animated', 'Always animate'], ['static', 'Still picture'], ['off', 'Off']] as const} onChange={setMotion} />
                  </Section>
                  <Section title="Repeatable scenes">
                    <label className="control"><span className="control-label">Seed</span><input type="text" value={seed} placeholder="Random" onChange={(e) => setSeed(e.target.value)} /></label>
                    <p className="control-note">The same seed gives the same starting particles. Changing it restarts the scene.</p>
                  </Section>
                </div>
              )}

              {tab === 'code' && (
                <div className="tab-content">
                  <div className="code-heading">
                    <p>Code for the scene you see now. Refs go on your own elements.</p>
                    <button type="button" className="button" aria-live="polite" onClick={copyCode}>{copyLabel}</button>
                  </div>
                  <pre className="code" tabIndex={0}><code>{code}</code></pre>
                </div>
              )}
            </div>
          </aside>
        </div>
      </main>
      <footer className="site-footer"><span>Five effects. One 2D canvas.</span><span>Open source · <a href="https://github.com/allwin-antony/react-weather-effects/blob/main/LICENSE" target="_blank" rel="noopener noreferrer">MIT license</a></span></footer>
    </div>
  );
}
