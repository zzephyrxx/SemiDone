import { invoke, isTauri } from '@tauri-apps/api/core';
import { windowAppearance } from '../platform/windowAppearance';
import type { CollapseMode } from '../types';

const wait = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));
const frame = () => new Promise<void>(resolve => {
  let done = false;
  let frameId: number | undefined;
  const finish = () => {
    if (done) return;
    done = true;
    clearTimeout(fallback);
    if (frameId !== undefined && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(frameId);
    resolve();
  };
  // A window hidden during expansion must still release the native opacity guard.
  const fallback = setTimeout(finish, typeof requestAnimationFrame === 'function' ? 50 : 16);
  if (typeof requestAnimationFrame === 'function') frameId = requestAnimationFrame(finish);
});

const isNativeWindow = () => typeof isTauri === 'function' && isTauri();
let nativePrepared = false;

export const canAnimateWindow = (enabled: boolean) => enabled
  && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

async function nativeExpansion(phase: 'prepare' | 'reveal' | 'reset' | 'collapse' | 'logo-reveal', durationMs = 0) {
  if (!isNativeWindow()) return;
  if (phase === 'prepare') nativePrepared = true;
  try {
    await invoke('set_window_expansion_phase', { phase, durationMs });
  } finally {
    if (phase === 'reset') nativePrepared = false;
  }
}

/** Play a light GPU leave fade before entering the hidden resize mask for collapse. */
export async function leaveWindowMode(enabled: boolean, destination: CollapseMode = 'bar'): Promise<boolean> {
  if (!canAnimateWindow(enabled)) return false;
  const root = document.documentElement;
  root.dataset.windowCollapse = destination;
  const outDuration = destination === 'floating' ? windowAppearance.floatingCollapseMs : windowAppearance.fadeOutMs;
  const inDuration = destination === 'floating' ? windowAppearance.floatingEnterMs : windowAppearance.fadeInMs;
  root.style.setProperty('--window-mode-out', `${outDuration}ms`);
  root.style.setProperty('--window-mode-in', `${inDuration}ms`);
  root.dataset.windowTransition = 'leaving';
  await wait(outDuration);
  root.dataset.windowTransition = 'switching';
  await nativeExpansion('prepare');
  return true;
}

/** Hide the native backing immediately without animation (used for opaque Store windows when motion is off). */
export async function prepareWindowCollapse(destination: CollapseMode = 'bar') {
  const root = document.documentElement;
  root.dataset.windowCollapse = destination;
  root.dataset.windowTransition = 'switching';
  await nativeExpansion('prepare');
}

/** Play a short leave fade when animated, then enter the hidden native mask before resizing to expanded. */
export async function prepareWindowExpansion(source: CollapseMode, animated = false) {
  const root = document.documentElement;
  root.dataset.windowExpansion = source;
  if (canAnimateWindow(animated)) {
    const outDuration = windowAppearance.fadeOutMs;
    root.style.setProperty('--window-mode-out', `${outDuration}ms`);
    root.dataset.windowTransition = 'leaving';
    await wait(outDuration);
  }
  root.dataset.windowTransition = 'switching';
  // Hide the native backing before resizing; prevents white/black frame flashes on both Store and desktop builds.
  await nativeExpansion('prepare');
}

export async function waitForWindowLayout() {
  await frame();
}

export async function enterWindowMode(source: CollapseMode = 'expanded', animated = true) {
  await waitForWindowLayout();
  const root = document.documentElement;
  const duration = !animated
    ? 0
    : source === 'floating'
      ? windowAppearance.floatingExpandMs
      : source === 'bar'
        ? windowAppearance.barExpandMs
        : root.dataset.windowCollapse === 'floating'
          ? windowAppearance.floatingEnterMs
          : windowAppearance.fadeInMs;
  root.style.setProperty('--window-mode-in', `${duration}ms`);
  root.dataset.windowTransition = animated ? 'entering' : 'ready';
  if (nativePrepared || source !== 'expanded' || Boolean(root.dataset.windowCollapse)) {
    await nativeExpansion('reveal', duration);
  }
  if (duration) await wait(duration);
}

export async function finishWindowTransition() {
  const root = document.documentElement;
  try {
    if (nativePrepared || root.dataset.windowExpansion || root.dataset.windowCollapse) {
      await nativeExpansion('reset');
    }
  } finally {
    nativePrepared = false;
    delete root.dataset.windowTransition;
    delete root.dataset.windowExpansion;
    delete root.dataset.windowCollapse;
    root.style.removeProperty('--window-mode-out');
    root.style.removeProperty('--window-mode-in');
  }
}
