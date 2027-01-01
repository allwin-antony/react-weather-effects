import React, { useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode, type Ref } from 'react';
import type { EffectId } from './examples';

type IconName = EffectId | 'cloud' | 'pause' | 'play' | 'controls' | 'expand' | 'close' | 'reset' | 'grip';

const ICON_PATHS: Record<IconName, string> = {
  cloud: 'M6 17a4 4 0 0 1-.5-8A6 6 0 0 1 17 7a5 5 0 0 1 1 10H6Z',
  rain: 'M5 13a3.5 3.5 0 0 1 0-7A5 5 0 0 1 14.5 4a4.5 4.5 0 0 1 3 9M7 16l-1 4m7-4-1 4m7-4-1 4',
  snow: 'M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9M9 5l3 3 3-3M9 19l3-3 3 3M5 11l4-1-1-4m11 7-4 1 1 4M8 18l1-4-4-1m11-7-1 4 4 1',
  fog: 'M5 6h14M3 10h12m3 0h3M5 14h16M3 18h12m3 0h1',
  lightning: 'M13 2 4 14h7l-1 8 10-13h-7l0-7Z',
  heat: 'M5 20c-4-5 4-7 0-12m7 12c-4-5 4-7 0-12m7 12c-4-5 4-7 0-12M4 3h16',
  pause: 'M9 5v14M15 5v14',
  play: 'm8 5 11 7-11 7V5Z',
  controls: 'M4 7h4m4 0h8M4 17h8m4 0h4M8 4v6m4-6v6m0 4v6m4-6v6',
  expand: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
  close: 'm6 6 12 12M18 6 6 18',
  reset: 'M4 5v5h5M4.5 10a8 8 0 1 1-.5 4',
  grip: 'M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01',
};

export function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={name === 'grip' ? 2.6 : 1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d={ICON_PATHS[name]} />
    </svg>
  );
}

export function Slider(props: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  format?: (v: number) => string;
  onChange: (v: number) => void;
}) {
  const display = props.format ? props.format(props.value) : String(props.value);
  return (
    <label className="control slider-control">
      <span className="control-label">
        <span>{props.label}</span>
        <span className="control-value" aria-hidden="true">{display}</span>
      </span>
      <input type="range" min={props.min} max={props.max} step={props.step} value={props.value} aria-valuetext={display} onChange={(e) => props.onChange(parseFloat(e.target.value))} />
    </label>
  );
}

export function Toggle(props: { label: string; checked: boolean; onChange: (v: boolean) => void; compact?: boolean }) {
  return (
    <label className={`toggle${props.compact ? ' toggle--compact' : ''}`}>
      <span className={props.compact ? 'sr-only' : 'toggle-label'}>{props.label}</span>
      <input type="checkbox" role="switch" checked={props.checked} onChange={(e) => props.onChange(e.target.checked)} />
      <span className="toggle-track" aria-hidden="true" />
    </label>
  );
}

export function Select<T extends string | number>(props: {
  label: string;
  value: T;
  options: readonly (readonly [T, string])[];
  onChange: (v: T) => void;
}) {
  return (
    <label className="control">
      <span className="control-label">{props.label}</span>
      <select value={props.value} onChange={(e) => props.onChange(props.options[e.target.selectedIndex]![0])}>
        {props.options.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select>
    </label>
  );
}

/** Picks the color and keeps the alpha, which the native color input cannot edit. */
export function ColorControl(props: { label: string; value: string; onChange: (v: string) => void }) {
  const [r = 255, g = 255, b = 255, alpha = 1] = (props.value.match(/[\d.]+/g) ?? []).map(Number);
  const hex = `#${[r, g, b].map((channel) => channel.toString(16).padStart(2, '0')).join('')}`;
  return (
    <label className="control color-control">
      <span className="control-label">{props.label}</span>
      <input type="color" value={hex} onChange={(e) => {
        const channels = [1, 3, 5].map((i) => parseInt(e.target.value.slice(i, i + 2), 16));
        props.onChange(`rgba(${channels.join(', ')}, ${alpha})`);
      }} />
    </label>
  );
}

export function Section(props: { title: string; children: ReactNode }) {
  return (
    <fieldset className="control-group">
      <legend>{props.title}</legend>
      <div className="control-stack">{props.children}</div>
    </fieldset>
  );
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** An element on the stage that can be dragged, or moved with the arrow keys, to show that weather follows it. */
export function Movable({ ref, label, className, children }: { ref: Ref<HTMLDivElement>; label: string; className: string; children: ReactNode }) {
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const drag = useRef<{ x: number; y: number } | null>(null);

  const moveBy = (handle: HTMLElement, dx: number, dy: number) => {
    const box = handle.parentElement!.getBoundingClientRect();
    const stage = handle.closest('.preview-stage')!.getBoundingClientRect();
    const x = clamp(dx, stage.left - box.left, stage.right - box.right);
    const y = clamp(dy, stage.top - box.top, stage.bottom - box.bottom);
    setOffset((prev) => ({ x: prev.x + x, y: prev.y + y }));
    return { x, y };
  };
  const onPointerMove = (e: PointerEvent<HTMLButtonElement>) => {
    if (!drag.current) return;
    const moved = moveBy(e.currentTarget, e.clientX - drag.current.x, e.clientY - drag.current.y);
    drag.current = { x: drag.current.x + moved.x, y: drag.current.y + moved.y };
  };
  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    const step = { ArrowLeft: [-12, 0], ArrowRight: [12, 0], ArrowUp: [0, -12], ArrowDown: [0, 12] }[e.key];
    if (!step) return;
    e.preventDefault();
    moveBy(e.currentTarget, step[0]!, step[1]!);
  };

  return (
    <div ref={ref} className={className} style={{ translate: `${offset.x}px ${offset.y}px` }}>
      {children}
      <button
        type="button"
        className="grip"
        aria-label={`Move ${label}. Drag, or use the arrow keys.`}
        title="Drag to move"
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); drag.current = { x: e.clientX, y: e.clientY }; }}
        onPointerMove={onPointerMove}
        onLostPointerCapture={() => { drag.current = null; }}
        onKeyDown={onKeyDown}
      >
        <Icon name="grip" size={16} />
      </button>
    </div>
  );
}
