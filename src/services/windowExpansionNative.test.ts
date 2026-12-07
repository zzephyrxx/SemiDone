// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
const native = vi.hoisted(() => ({ invoke: vi.fn(), tauri: true }));
vi.mock('@tauri-apps/api/core', () => ({ isTauri: () => native.tauri, invoke: native.invoke }));
import {
  enterWindowMode,
  finishWindowTransition,
  leaveWindowMode,
  prepareWindowCollapse,
  prepareWindowExpansion,
} from './windowModeTransition';
import { windowAppearance } from '../platform/windowAppearance';

beforeEach(() => {
  native.tauri = true;
  native.invoke.mockReset().mockResolvedValue(undefined);
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => { callback(0); return 1; });
});
afterEach(() => {
  delete document.documentElement.dataset.windowTransition;
  delete document.documentElement.dataset.windowExpansion;
  delete document.documentElement.dataset.windowCollapse;
  document.documentElement.style.removeProperty('--window-mode-out');
  document.documentElement.style.removeProperty('--window-mode-in');
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it.each(['floating', 'bar'] as const)(
  'plays leave fade then hides native backing before resizing to %s in desktop and store builds',
  async destination => {
    vi.useFakeTimers();
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => { callback(0); return 1; });
    const outDuration = destination === 'floating' ? windowAppearance.floatingCollapseMs : windowAppearance.fadeOutMs;
    const inDuration = destination === 'floating' ? windowAppearance.floatingEnterMs : windowAppearance.fadeInMs;

    const leave = leaveWindowMode(true, destination);
    expect(document.documentElement.dataset.windowCollapse).toBe(destination);
    expect(document.documentElement.dataset.windowTransition).toBe('leaving');
    expect(native.invoke).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(outDuration);
    expect(await leave).toBe(true);
    expect(document.documentElement.dataset.windowTransition).toBe('switching');
    expect(native.invoke).toHaveBeenCalledWith('set_window_expansion_phase', { phase: 'prepare', durationMs: 0 });

    const enter = enterWindowMode('expanded', true);
    await vi.advanceTimersByTimeAsync(0);
    expect(document.documentElement.dataset.windowTransition).toBe('entering');
    expect(native.invoke).toHaveBeenLastCalledWith('set_window_expansion_phase', { phase: 'reveal', durationMs: inDuration });
    await vi.advanceTimersByTimeAsync(inDuration);
    await enter;

    await finishWindowTransition();
    expect(native.invoke).toHaveBeenLastCalledWith('set_window_expansion_phase', { phase: 'reset', durationMs: 0 });
    expect(document.documentElement.dataset.windowCollapse).toBeUndefined();
    expect(document.documentElement.dataset.windowTransition).toBeUndefined();
  },
);

it('restores native visibility when a collapse prepare call fails', async () => {
  vi.useFakeTimers();
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  native.invoke.mockRejectedValueOnce(new Error('prepare failed'));
  const leave = leaveWindowMode(true, 'floating');
  const rejected = expect(leave).rejects.toThrow('prepare failed');
  await vi.advanceTimersByTimeAsync(windowAppearance.floatingCollapseMs);
  await rejected;
  await finishWindowTransition();
  expect(native.invoke).toHaveBeenLastCalledWith('set_window_expansion_phase', { phase: 'reset', durationMs: 0 });
  expect(document.documentElement.dataset.windowTransition).toBeUndefined();
  expect(document.documentElement.dataset.windowCollapse).toBeUndefined();
});

it.each(['floating', 'bar'] as const)(
  'plays short leave fade, prepares hidden backing, then reveals %s expansion with GPU duration',
  async source => {
    vi.useFakeTimers();
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => { callback(0); return 1; });

    const prepare = prepareWindowExpansion(source, true);
    expect(document.documentElement.dataset.windowExpansion).toBe(source);
    expect(document.documentElement.dataset.windowTransition).toBe('leaving');
    await vi.advanceTimersByTimeAsync(windowAppearance.fadeOutMs);
    await prepare;
    expect(document.documentElement.dataset.windowTransition).toBe('switching');
    expect(native.invoke).toHaveBeenLastCalledWith('set_window_expansion_phase', { phase: 'prepare', durationMs: 0 });

    const duration = source === 'floating' ? windowAppearance.floatingExpandMs : windowAppearance.barExpandMs;
    const enter = enterWindowMode(source, true);
    await vi.advanceTimersByTimeAsync(0);
    expect(document.documentElement.dataset.windowTransition).toBe('entering');
    expect(native.invoke).toHaveBeenLastCalledWith('set_window_expansion_phase', { phase: 'reveal', durationMs: duration });
    await vi.advanceTimersByTimeAsync(duration);
    await enter;

    await finishWindowTransition();
    expect(native.invoke).toHaveBeenLastCalledWith('set_window_expansion_phase', { phase: 'reset', durationMs: 0 });
    expect(document.documentElement.dataset.windowTransition).toBeUndefined();
    expect(document.documentElement.dataset.windowExpansion).toBeUndefined();
  },
);

it('still prepares the backing without animation delay when animation is disabled', async () => {
  await prepareWindowExpansion('bar', false);
  expect(document.documentElement.dataset.windowTransition).toBe('switching');
  await enterWindowMode('bar', false);
  expect(document.documentElement.dataset.windowTransition).toBe('ready');
  expect(native.invoke).toHaveBeenLastCalledWith('set_window_expansion_phase', { phase: 'reveal', durationMs: 0 });
  await finishWindowTransition();
  expect(native.invoke).toHaveBeenLastCalledWith('set_window_expansion_phase', { phase: 'reset', durationMs: 0 });

  await prepareWindowCollapse('floating');
  expect(native.invoke).toHaveBeenLastCalledWith('set_window_expansion_phase', { phase: 'prepare', durationMs: 0 });
  await enterWindowMode('expanded', false);
  expect(native.invoke).toHaveBeenLastCalledWith('set_window_expansion_phase', { phase: 'reveal', durationMs: 0 });
  await finishWindowTransition();
});

it('attempts to restore visibility and clears markers after a failed reveal', async () => {
  await prepareWindowExpansion('floating', false);
  native.invoke.mockRejectedValueOnce(new Error('failed reveal'));
  await expect(enterWindowMode('floating', false)).rejects.toThrow('failed reveal');
  await finishWindowTransition();
  expect(native.invoke).toHaveBeenLastCalledWith('set_window_expansion_phase', { phase: 'reset', durationMs: 0 });
  expect(document.documentElement.dataset.windowExpansion).toBeUndefined();
});
