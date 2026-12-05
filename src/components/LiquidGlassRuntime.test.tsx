// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { useSettingsStore } from '../store/settingsStore';
import LiquidGlassRuntime from './LiquidGlassRuntime';

beforeEach(() => {
  useSettingsStore.setState((state) => ({
    settings: {
      ...state.settings,
      liquidGlass: {
        enabled: true,
        blur: 6,
        refraction: 42, rimWidth: .55,
        dispersion: true,
      },
    },
  }));
});

afterEach(() => {
  cleanup();
});

describe('LiquidGlassRuntime', () => {
  it('publishes the level-based blur and expanded shared SVG filters', () => {
    const { container } = render(<LiquidGlassRuntime />);
    const root = document.documentElement;

    expect(root.dataset.liquidGlassDialogs).toBe('true');
    expect(root.dataset.liquidGlassDispersion).toBe('true');
    expect(root.style.getPropertyValue('--liquid-glass-dialog-blur')).toBe('11.11px');
    expect(container.querySelectorAll('#semidone-dialog-refraction')).toHaveLength(1);
    expect(container.querySelectorAll('#semidone-dialog-chromatic-refraction')).toHaveLength(1);

    const refractionDisplacement = container.querySelector(
      '#semidone-dialog-refraction feDisplacementMap',
    );
    const bendReach = Number(refractionDisplacement?.getAttribute('scale'));
    expect(bendReach).toBeGreaterThan(43); expect(bendReach).toBeLessThanOrEqual(43.2);

    const chromaticFilter = container.querySelector(
      '#semidone-dialog-chromatic-refraction',
    );
    expect(chromaticFilter).toHaveAttribute('x', '-50%');
    expect(chromaticFilter).toHaveAttribute('y', '-50%');
    expect(chromaticFilter).toHaveAttribute('width', '200%');
    expect(chromaticFilter).toHaveAttribute('height', '200%');
    expect(chromaticFilter).toHaveAttribute('color-interpolation-filters', 'sRGB');
    expect(chromaticFilter).toHaveAttribute('primitiveUnits', 'userSpaceOnUse');
    expect(chromaticFilter?.querySelector('feImage')).toHaveAttribute('width', '320');
    expect(chromaticFilter?.querySelector('feImage')).toHaveAttribute('height', '240');

    const chromaticDisplacements = chromaticFilter?.querySelectorAll('feDisplacementMap');
    expect(chromaticDisplacements).toHaveLength(3);
    expect(Number(chromaticDisplacements?.[0]?.getAttribute('scale'))).toBe(bendReach);
    expect(Number(chromaticDisplacements?.[1]?.getAttribute('scale'))).toBeCloseTo(bendReach * 1.16);
    expect(chromaticFilter?.querySelector('feComposite[in="rgb"]')).toHaveAttribute('in2', 'face');
    expect(chromaticFilter?.querySelector('feComposite[result="clearFace"]')).toHaveAttribute('operator', 'out');
    expect(chromaticFilter?.querySelector('feComposite[result="coloredRim"]')).toHaveAttribute('in2', 'rimMask');
    expect(chromaticFilter?.querySelector('feBlend, feFlood')).toBeNull();
  });

  it('updates the root switches without rebuilding dialog components', () => {
    render(<LiquidGlassRuntime />);

    act(() => {
      useSettingsStore.setState((state) => ({
        settings: {
          ...state.settings,
          liquidGlass: {
            enabled: false,
            blur: 1,
            refraction: 10,
            dispersion: false,
          },
        },
      }));
    });

    const root = document.documentElement;
    expect(root.dataset.liquidGlassDialogs).toBe('false');
    expect(root.dataset.liquidGlassDispersion).toBe('false');
    expect(root.style.getPropertyValue('--liquid-glass-dialog-blur')).toBe('0px');
  });
});

it('applies the accent in both themes and removes overrides on reset, independently of glass', () => {
  useSettingsStore.setState(state => ({ settings: { ...state.settings, theme: 'light', accentColor: '#8b5cf6', liquidGlass: { ...state.settings.liquidGlass, enabled: false } } }));
  render(<LiquidGlassRuntime />);
  const root = document.documentElement;
  const light = root.style.getPropertyValue('--primary');
  expect(light).not.toBe('');
  expect(root.style.getPropertyValue('--ring')).toBe(light);
  expect(root.style.getPropertyValue('--card')).toBe('');
  act(() => useSettingsStore.setState(state => ({ settings: { ...state.settings, theme: 'dark' } })));
  expect(root.style.getPropertyValue('--primary')).not.toBe(light);
  act(() => useSettingsStore.setState(state => ({ settings: { ...state.settings, accentColor: undefined } })));
  expect(root.style.getPropertyValue('--primary')).toBe('');
  expect(root.style.getPropertyValue('--accent')).toBe('');
});

it('injects and updates all 4 font CSS variables on documentElement and removes them on unmount', () => {
  useSettingsStore.setState(state => ({
    settings: {
      ...state.settings,
      fontConfig: {
        ui: { zh: 'lxgw-wenkai', en: 'system' },
        task: { zh: 'system', en: 'lora' },
        numeric: { zh: 'system', en: 'jetbrains-mono' },
        zen: { zh: 'heiti', en: 'inter' },
      },
    },
  }));
  const { unmount } = render(<LiquidGlassRuntime />);
  const root = document.documentElement;

  expect(root.style.getPropertyValue('--font-ui')).toBe(
    "'SF Pro Text', 'Segoe UI Variable', 'Segoe UI', 'LXGW WenKai Lite', 'Kaiti SC', 'KaiTi', serif, sans-serif",
  );
  expect(root.style.getPropertyValue('--font-task')).toBe(
    "'Lora', 'PingFang SC', 'Microsoft YaHei UI', serif",
  );
  expect(root.style.getPropertyValue('--font-numeric')).toBe(
    "'JetBrains Mono', 'PingFang SC', 'Microsoft YaHei UI', monospace",
  );
  expect(root.style.getPropertyValue('--font-zen')).toBe(
    "'Inter', 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei UI', 'Heiti SC', sans-serif",
  );

  act(() => {
    useSettingsStore.setState(state => ({
      settings: {
        ...state.settings,
        fontConfig: {
          ui: { zh: 'system', en: 'inter' },
          task: { zh: 'lxgw-wenkai', en: 'system' },
          numeric: { zh: 'system', en: 'system-mono' },
          zen: { zh: 'system', en: 'system' },
        },
      },
    }));
  });
  expect(root.style.getPropertyValue('--font-ui')).toContain("'Inter'");
  expect(root.style.getPropertyValue('--font-task')).toContain("'LXGW WenKai Lite'");
  expect(root.style.getPropertyValue('--font-numeric')).toContain("'SF Mono'");

  unmount();
  expect(root.style.getPropertyValue('--font-ui')).toBe('');
  expect(root.style.getPropertyValue('--font-task')).toBe('');
  expect(root.style.getPropertyValue('--font-numeric')).toBe('');
  expect(root.style.getPropertyValue('--font-zen')).toBe('');
});
