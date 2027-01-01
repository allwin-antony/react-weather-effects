import { useEffect, useRef, type MutableRefObject } from 'react';
import type { TickerContext } from '@react-weather-effects/core';
import type { SettleTarget } from './settle';

const NO_TARGETS: readonly SettleTarget[] = [];

/** Normalizes one ref, several, or none, and redraws still scenes when those elements may have moved. */
export function useTargets(
  ticker: TickerContext,
  refs: SettleTarget | readonly SettleTarget[] | undefined,
): MutableRefObject<readonly SettleTarget[]> {
  const targetsRef = useRef(NO_TARGETS);

  useEffect(() => {
    const targets = !refs ? NO_TARGETS : 'current' in refs ? [refs] : refs;
    targetsRef.current = targets;
    ticker.invalidate();
    if (targets.length === 0) return;

    // Animated scenes re-measure every frame; paused and static ones need a nudge.
    const { invalidate } = ticker;
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(invalidate);
    for (const { current } of targets) if (current) observer?.observe(current);
    window.addEventListener('scroll', invalidate, { capture: true, passive: true });
    window.addEventListener('resize', invalidate);
    return () => {
      observer?.disconnect();
      window.removeEventListener('scroll', invalidate, { capture: true });
      window.removeEventListener('resize', invalidate);
    };
  }, [ticker, refs]);

  return targetsRef;
}
