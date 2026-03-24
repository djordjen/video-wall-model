// ── Smooth transitions for parameter changes ────────────────────────────────
// Simple tween system using requestAnimationFrame.
// Animates numeric state values over a duration.

import { state } from './state.js';

const activeTweens = new Map();  // stateKey → { start, end, startTime, duration, raf }

/**
 * Smoothly transition a state value from its current value to `target`.
 * If there's already a tween running on that key, it cancels it first.
 */
export function tweenState(key, target, duration = 250) {
  const current = state.get(key);
  if (current === target) return;

  // Cancel existing tween on this key
  if (activeTweens.has(key)) {
    cancelAnimationFrame(activeTweens.get(key).raf);
    activeTweens.delete(key);
  }

  const startVal = current;
  const startTime = performance.now();

  function tick(now) {
    const elapsed = now - startTime;
    const t = Math.min(elapsed / duration, 1);
    // Ease-out cubic
    const ease = 1 - Math.pow(1 - t, 3);
    const val = startVal + (target - startVal) * ease;

    state.set(key, Math.round(val * 100) / 100);

    if (t < 1) {
      activeTweens.get(key).raf = requestAnimationFrame(tick);
    } else {
      state.set(key, target);
      activeTweens.delete(key);
    }
  }

  const raf = requestAnimationFrame(tick);
  activeTweens.set(key, { start: startVal, end: target, startTime, duration, raf });
}

/**
 * Smoothly transition multiple state values simultaneously.
 * `targets` is an object like { radius: 200, elevation: 110, ... }
 */
export function tweenMultiple(targets, duration = 300) {
  for (const [key, target] of Object.entries(targets)) {
    if (typeof target === 'number' && typeof state.get(key) === 'number') {
      tweenState(key, target, duration);
    } else {
      // Non-numeric values (like orientation) — set immediately
      state.set(key, target);
    }
  }
}

/**
 * Cancel all active tweens.
 */
export function cancelAllTweens() {
  for (const [, tween] of activeTweens) {
    cancelAnimationFrame(tween.raf);
  }
  activeTweens.clear();
}
