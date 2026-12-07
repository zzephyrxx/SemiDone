// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { enterWindowMode, finishWindowTransition, leaveWindowMode } from './windowModeTransition';
import { windowAppearance } from '../platform/windowAppearance';

afterEach(() => {
  delete document.documentElement.dataset.windowTransition;
  delete document.documentElement.dataset.windowCollapse;
  delete document.documentElement.dataset.windowExpansion;
  document.documentElement.style.removeProperty('--window-mode-out');
  document.documentElement.style.removeProperty('--window-mode-in');
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('skips transitions when disabled or reduced motion is requested', async () => {
  expect(await leaveWindowMode(false)).toBe(false);
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  expect(await leaveWindowMode(true)).toBe(false);
  expect(document.documentElement.dataset.windowTransition).toBeUndefined();
});

it('hides the old content before resize and reveals the new mode briefly', async () => {
  vi.useFakeTimers();
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => { callback(0); return 1; });
  const leaving = leaveWindowMode(true, 'bar');
  expect(document.documentElement.dataset.windowTransition).toBe('leaving');
  await vi.advanceTimersByTimeAsync(windowAppearance.fadeOutMs);
  expect(await leaving).toBe(true);
  expect(document.documentElement.dataset.windowTransition).toBe('switching');
  const entering = enterWindowMode('expanded', true);
  await vi.advanceTimersByTimeAsync(0);
  expect(document.documentElement.dataset.windowTransition).toBe('entering');
  await vi.advanceTimersByTimeAsync(windowAppearance.fadeInMs);
  await entering;
  await finishWindowTransition();
  expect(document.documentElement.dataset.windowTransition).toBeUndefined();
  expect(document.documentElement.dataset.windowCollapse).toBeUndefined();
});

it('uses GPU-composited transform and opacity only for window mode transition keyframes', () => {
  const css = readFileSync(resolve('src/styles/windowAppearance.css'), 'utf8');
  expect(css).not.toMatch(/filter:\s*blur\(/i);
  const expandBlock = css.slice(css.indexOf('@keyframes window-mode-leave'));
  expect(expandBlock).not.toMatch(/clip-path:/i);
  expect(expandBlock).toContain('cubic-bezier(0.22, 1, 0.36, 1)');
  expect(expandBlock).toContain('@keyframes window-floating-expand');
  expect(expandBlock).toContain('@keyframes window-bar-expand');
  expect(expandBlock).toContain('@keyframes window-floating-enter');
  expect(expandBlock).toContain('@keyframes window-bar-enter');
});
