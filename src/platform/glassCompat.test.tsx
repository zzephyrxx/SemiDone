// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import {
  resetMacosLegacyGlassForTests,
  shouldUseMacosLegacyGlass,
} from './glassCompat';
import { Surface } from '../ui/Surface';
import LiquidGlassRuntime from '../components/LiquidGlassRuntime';
import { useSettingsStore } from '../store/settingsStore';

beforeEach(() => {
  resetMacosLegacyGlassForTests(false);
  useSettingsStore.setState((state) => ({
    settings: {
      ...state.settings,
      liquidGlass: {
        ...state.settings.liquidGlass!,
        enabled: true,
        preset: 'standard',
      },
    },
  }));
});

afterEach(() => {
  cleanup();
  resetMacosLegacyGlassForTests(false);
  delete document.documentElement.dataset.glassCompat;
});

describe('macOS 15 / Intel liquid glass compatibility', () => {
  it('activates fallback strictly for macOS < 26 or Intel macOS', () => {
    expect(shouldUseMacosLegacyGlass({ os: 'macos', arch: 'aarch64', macosMajorVersion: 26 })).toBe(false);
    expect(shouldUseMacosLegacyGlass({ os: 'macos', arch: 'aarch64', macosMajorVersion: 27 })).toBe(false);
    expect(shouldUseMacosLegacyGlass({ os: 'macos', arch: 'aarch64', macosMajorVersion: 15 })).toBe(true);
    expect(shouldUseMacosLegacyGlass({ os: 'macos', arch: 'x86_64', macosMajorVersion: 26 })).toBe(true);
    expect(shouldUseMacosLegacyGlass({ os: 'macos', arch: 'x86_64', macosMajorVersion: 15 })).toBe(true);
    expect(shouldUseMacosLegacyGlass({ os: 'windows', arch: 'x86_64', macosMajorVersion: null })).toBe(false);
  });

  it('skips mounting rdev SVG layer on Surface and sets data-glass-compat when fallback is active', () => {
    const normal = render(
      <>
        <LiquidGlassRuntime />
        <Surface>正常玻璃</Surface>
      </>,
    );
    expect(document.documentElement.dataset.glassCompat).toBeUndefined();
    expect(normal.container.querySelector('.rdev-glass-layer')).toBeInTheDocument();
    expect(normal.container.querySelector('.ui-surface')).toHaveAttribute('data-glass-renderer', 'rdev');
    normal.unmount();

    resetMacosLegacyGlassForTests(true);
    const compat = render(
      <>
        <LiquidGlassRuntime />
        <Surface>兼容磨砂</Surface>
      </>,
    );
    expect(document.documentElement.dataset.glassCompat).toBe('macos-legacy');
    expect(compat.container.querySelector('.rdev-glass-layer')).toBeNull();
    expect(compat.container.querySelector('.ui-surface')).not.toHaveAttribute('data-glass-renderer');
    expect(compat.container.querySelector('.ui-surface')).toHaveAttribute('data-material', 'glass');
    expect(compat.container.querySelector('.ui-surface')).toHaveAttribute('data-glass-preset', 'standard');
  });

  it('targets macOS 15.0 minimumSystemVersion and isolates macOS legacy glass CSS from macOS 26+ and Windows', () => {
    const macConf = JSON.parse(
      readFileSync(resolve('src-tauri/tauri.macos.conf.json'), 'utf8'),
    );
    expect(macConf.bundle.macOS.minimumSystemVersion).toBe('15.0');

    const surfacesCss = readFileSync(resolve('src/styles/liquidGlassSurfaces.css'), 'utf8');
    const dialogsCss = readFileSync(resolve('src/styles/liquidGlassDialogs.css'), 'utf8');

    expect(surfacesCss).toContain("html[data-glass-compat='macos-legacy'] .ui-surface[data-glass-preset='standard']");
    expect(surfacesCss).toContain('--compat-glass-blur: 24px;');
    expect(surfacesCss).toContain('--compat-glass-blur: 10px;');
    expect(dialogsCss).toContain("html[data-glass-compat='macos-legacy'][data-liquid-glass-dialogs='true'] .liquid-glass-modal-surface");
  });
});
