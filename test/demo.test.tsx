import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { presets } from '../packages/effects/src/presets';
import { App } from '../apps/demo/src/App';
import { EXAMPLES } from '../apps/demo/src/examples';

const effect = (name: string) => screen.getByRole('button', { name: new RegExp(`^${name} ?,`) });
const example = (name: string) => screen.getByRole('button', { name: new RegExp(`^${name}`) });
const code = () => {
  fireEvent.click(screen.getByRole('tab', { name: 'Code' }));
  const text = document.querySelector('pre')!.textContent!;
  fireEvent.click(screen.getByRole('tab', { name: 'Effects' }));
  return text;
};

describe('Demo playground', () => {
  afterEach(() => { vi.restoreAllMocks(); });

  it('starts with snow on a chat box and only the selected effect controls', () => {
    const { container } = render(<App />);
    expect(container.querySelectorAll('canvas')).toHaveLength(1);
    expect(example('Snow on a chat box')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('heading', { name: 'Snow', level: 2 })).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'Show Snow' })).toBeChecked();
    expect(screen.getByRole('combobox', { name: 'Flake' })).toHaveValue('');
    expect(screen.queryByRole('slider', { name: 'Length' })).not.toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Demo chat message' })).toBeInTheDocument();
  });

  it('preserves effect parameters when changing effects or toggling one', () => {
    render(<App />);
    fireEvent.click(effect('Rain'));
    fireEvent.change(screen.getByRole('slider', { name: 'Intensity' }), { target: { value: '0.42' } });
    expect(screen.getByRole('switch', { name: 'Show Rain' })).not.toBeChecked();
    fireEvent.click(screen.getByRole('switch', { name: 'Show Rain' }));
    fireEvent.click(effect('Snow'));
    expect(screen.getByRole('slider', { name: 'Intensity' })).toHaveValue('0.6');
    fireEvent.click(effect('Rain'));
    expect(screen.getByRole('slider', { name: 'Intensity' })).toHaveValue('0.42');
    expect(screen.getByRole('slider', { name: 'Intensity' })).toHaveAttribute('aria-valuetext', '42%');
    expect(screen.getByRole('switch', { name: 'Show Rain' })).toBeChecked();
  });

  it('keeps the canvas and settings intact across fullscreen changes', () => {
    const { container } = render(<App />);
    const canvas = container.querySelector('canvas')!;
    fireEvent.change(screen.getByRole('slider', { name: 'Speed' }), { target: { value: '0.9' } });
    fireEvent.click(screen.getByRole('button', { name: 'Fullscreen' }));
    expect(container.querySelector('canvas')).toBe(canvas);
    expect(canvas.parentElement).toHaveStyle({ position: 'fixed' });
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(container.querySelector('canvas')).toBe(canvas);
    expect(canvas.parentElement).toHaveStyle({ position: 'absolute' });
    expect(screen.getByRole('slider', { name: 'Speed' })).toHaveValue('0.9');
  });

  it('applies an example, marks it as edited after a change, and resets it', () => {
    render(<App />);
    fireEvent.click(example('Thunderstorm'));
    expect(screen.getByRole('heading', { name: 'Lightning', level: 2 })).toBeInTheDocument();
    for (const name of ['Rain', 'Fog', 'Lightning']) expect(effect(name)).toHaveAccessibleName(expect.stringMatching(/on$/));
    expect(effect('Snow')).toHaveAccessibleName(expect.stringMatching(/off$/));
    expect(code()).toContain('<Weather preset="thunderstorm" mode="contained" />');
    fireEvent.click(effect('Fog'));
    fireEvent.click(screen.getByRole('switch', { name: 'Show Fog' }));
    expect(screen.getByText('Thunderstorm · edited')).toBeInTheDocument();
    expect(code()).not.toContain('fog');
    fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
    expect(screen.queryByText('Thunderstorm · edited')).not.toBeInTheDocument();
    expect(effect('Fog')).toHaveAccessibleName(expect.stringMatching(/on$/));
  });

  it('offers every bundled preset and keeps one canvas while switching examples', () => {
    const { container } = render(<App />);
    const canvas = container.querySelector('canvas');
    expect(EXAMPLES.flatMap((item) => item.preset ?? []).sort()).toEqual(Object.keys(presets).sort());
    for (const item of EXAMPLES) {
      fireEvent.click(example(item.label));
      expect(example(item.label)).toHaveAttribute('aria-pressed', 'true');
      expect(container.querySelector('canvas')).toBe(canvas);
    }
    fireEvent.click(example('Dendrite snow'));
    const flake = screen.getByRole('combobox', { name: 'Flake' });
    expect(flake).toHaveValue('/snowflake-sprite.png');
    fireEvent.change(flake, { target: { value: '/snowflake-sprite-2.png' } });
    expect(flake).toHaveValue('/snowflake-sprite-2.png');
  });

  it('connects snow and rain to the chosen elements in the scene code', () => {
    render(<App />);
    expect(code()).toContain('settleOn: chatBox');
    fireEvent.change(screen.getByRole('combobox', { name: 'Weather lands on' }), { target: { value: 'cards' } });
    expect(code()).toContain('settleOn: [card1, card2, card3]');
    fireEvent.click(screen.getByRole('switch', { name: 'Settle and pile up' }));
    expect(code()).not.toContain('settleOn');
    fireEvent.click(example('Rain off a chat box'));
    expect(code()).toContain('collideWith: chatBox');
  });

  it('keeps shared canvas settings separate and persistent', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('tab', { name: 'Canvas' }));
    fireEvent.change(screen.getByRole('combobox', { name: 'Quality' }), { target: { value: 'low' } });
    fireEvent.change(screen.getByRole('combobox', { name: 'Reduced motion' }), { target: { value: 'static' } });
    fireEvent.change(screen.getByRole('combobox', { name: 'Sharpness limit (DPR)' }), { target: { value: '1.5' } });
    fireEvent.change(screen.getByRole('slider', { name: 'Left to right' }), { target: { value: '-0.6' } });
    fireEvent.change(screen.getByRole('slider', { name: 'Fade time' }), { target: { value: '1200' } });
    expect(code()).toContain('quality="low" dpr={1.5} reducedMotion="static" transitionDuration={1200}');
    expect(screen.getByRole('slider', { name: 'Intensity' })).toHaveValue('0.6');
    fireEvent.click(screen.getByRole('tab', { name: 'Canvas' }));
    expect(screen.getByRole('combobox', { name: 'Quality' })).toHaveValue('low');
    expect(screen.getByRole('combobox', { name: 'Reduced motion' })).toHaveValue('static');
    expect(screen.getByRole('combobox', { name: 'Sharpness limit (DPR)' })).toHaveValue('1.5');
    expect(screen.getByRole('slider', { name: 'Left to right' })).toHaveValue('-0.6');
    expect(screen.getByRole('slider', { name: 'Fade time' })).toHaveAttribute('aria-valuetext', '1200 ms');
  });

  it('supports keyboard navigation between tabs and labels every input', () => {
    render(<App />);
    const effects = screen.getByRole('tab', { name: 'Effects' });
    effects.focus();
    fireEvent.keyDown(effects, { key: 'ArrowRight' });
    expect(screen.getByRole('tab', { name: 'Canvas' })).toHaveFocus();
    expect(screen.getByRole('tab', { name: 'Canvas' })).toHaveAttribute('aria-selected', 'true');
    for (const input of [...screen.getAllByRole('slider'), ...screen.getAllByRole('combobox'), ...screen.getAllByRole('textbox')]) expect(input).toHaveAccessibleName();
    fireEvent.keyDown(screen.getByRole('tab', { name: 'Canvas' }), { key: 'Home' });
    expect(effects).toHaveFocus();
    expect(effects).toHaveAttribute('aria-selected', 'true');
  });

  it('exposes the heat horizon and keeps its feature toggles independent', () => {
    render(<App />);
    fireEvent.click(example('Desert heat'));
    expect(screen.getByRole('combobox', { name: 'Backdrop' })).toHaveValue('desert');
    const horizon = screen.getByRole('slider', { name: 'Horizon height' });
    expect(horizon).toHaveValue('0.52');
    fireEvent.change(horizon, { target: { value: '0.63' } });
    fireEvent.click(screen.getByRole('switch', { name: 'Mirage at the horizon' }));
    expect(horizon).toHaveAttribute('aria-valuetext', '63%');
    expect(screen.getByRole('switch', { name: 'Mirage at the horizon' })).not.toBeChecked();
    expect(screen.getByRole('switch', { name: 'Rising shimmer' })).toBeChecked();
    expect(screen.getByRole('switch', { name: 'Fine turbulence' })).toBeChecked();
  });

  it('displays pause and empty-scene states without hiding the controls', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
    expect(screen.getByRole('button', { name: 'Resume' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('Paused')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('switch', { name: 'Show Snow' }));
    expect(screen.getByText('Clear skies')).toBeInTheDocument();
    expect(screen.getByRole('slider', { name: 'Intensity' })).toBeInTheDocument();
  });

  it('shows pixel units and uses matching default sizes when switching flakes', () => {
    render(<App />);
    expect(screen.getByRole('slider', { name: 'Min size' })).toHaveAttribute('aria-valuetext', '1.5 px');
    expect(screen.getByRole('slider', { name: 'Max size' })).toHaveAttribute('aria-valuetext', '4 px');
    fireEvent.change(screen.getByRole('combobox', { name: 'Flake' }), { target: { value: '/crystal-snowflake.svg' } });
    expect(screen.getByRole('slider', { name: 'Min size' })).toHaveAttribute('aria-valuetext', '6 px');
    expect(screen.getByRole('slider', { name: 'Max size' })).toHaveAttribute('aria-valuetext', '18 px');
  });

  it('keeps a separate draw layer per effect', () => {
    render(<App />);
    const layer = () => screen.getByRole('combobox', { name: 'Layer' });
    expect(layer()).toHaveValue('100');
    fireEvent.click(effect('Rain'));
    fireEvent.change(layer(), { target: { value: '300' } });
    fireEvent.click(effect('Snow'));
    expect(layer()).toHaveValue('100');
    fireEvent.click(effect('Heat'));
    expect(layer()).toHaveValue('-1');
    fireEvent.click(effect('Rain'));
    expect(layer()).toHaveValue('300');
  });
});
