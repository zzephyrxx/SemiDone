// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ZenModeAppearance from './ZenModeAppearance';
import { DEFAULT_ZEN_MODE_SETTINGS } from '../../utils/zenModeSettings';

const zenCss = readFileSync(resolve('src/styles/zenMode.css'), 'utf8');
const macosRefreshCss = readFileSync(resolve('src/styles/macosRefresh.css'), 'utf8');

afterEach(() => {
  cleanup();
  document.getElementById('zen-appearance-layout-css')?.remove();
});

describe('ZenModeAppearance responsive layout, reset copy, and flicker-free glass rules', () => {
  it('keeps 3-column horizontal grids with compact inputs and swatches instead of stacking to single column', () => {
    expect(zenCss).toMatch(/\.zen-number-grid\s*\{[^}]*grid-template-columns:\s*repeat\(3,\s*minmax\(0,\s*1fr\)\)/s);
    expect(zenCss).toMatch(/\.zen-color-grid\s*\{[^}]*grid-template-columns:\s*repeat\(3,\s*minmax\(0,\s*1fr\)\)/s);
    expect(zenCss).not.toMatch(/@container\s+zen-appearance\s*\(max-width:\s*320px\)/);
    expect(zenCss).not.toMatch(/@container\s+zen-appearance\s*\(max-width:\s*280px\)/);
    expect(zenCss).toMatch(/\.zen-color-trigger\s*\{[^}]*width:\s*min\(100%,\s*64px\)/s);
    expect(zenCss).toMatch(/\.zen-stepper-value\s*\{[^}]*width:\s*calc\(52px \* var\(--ui-font-scale, 1\)\)/s);
  });

  it('hides liquid-glass double highlight spans and inner .glass border on Zen settings and popup panels and shrinks exit Zen icon to 20px', () => {
    expect(macosRefreshCss).toMatch(/\.zen-settings-panel[\s\S]*\.zen-appearance-panel[\s\S]*>\s*\.rdev-glass-layer\s*>\s*span\s*\{\s*display:\s*none;\s*\}/);
    expect(macosRefreshCss).toMatch(/\.zen-settings-panel[\s\S]*\.zen-appearance-panel[\s\S]*>\s*\.rdev-glass-layer\s+\.glass\s*\{\s*border:\s*0;\s*\}/);
    expect(macosRefreshCss).toMatch(/\.zen-toolbar-actions\s+\.zen-icon\s*\{\s*width:\s*20px\s*!important;\s*height:\s*20px\s*!important;\s*\}/);
    // Main titlebar enter-Zen icon remains unchanged at 24px
    expect(macosRefreshCss).toMatch(/\.titlebar\s*>\s*div:last-child\s*>\s*button\s+\.zen-icon\s*\{\s*width:\s*24px\s*!important;\s*height:\s*24px\s*!important;\s*\}/);
  });

  it('uses flex-flow unit suffix, scalable control min-height, compact width, and 重置 button while preserving 92% default row transparency', () => {
    const style = document.createElement('style');
    style.id = 'zen-appearance-layout-css';
    style.textContent = zenCss.replace(
      /calc\((\d+(?:\.\d+)?)px \* var\(--ui-font-scale(?:, 1)?\)\)/g,
      (_, px) => `${Math.round(Number(px) * 1.3 * 10) / 10}px`,
    );
    document.head.append(style);

    const onChange = vi.fn();
    const view = render(
      <div className="zen-mode zen-mode--configuration">
        <div className="zen-appearance-panel ui-surface">
          <ZenModeAppearance
            settings={{
              ...DEFAULT_ZEN_MODE_SETTINGS,
              fontSize: 28,
              backgroundOpacity: 0,
              rowOpacity: 0,
            }}
            onChange={onChange}
          />
        </div>
      </div>,
    );

    const control = view.container.querySelector('.zen-stepper-control')!;
    const label = view.container.querySelector('.zen-stepper-label')!;
    const valueBox = view.container.querySelector('.zen-stepper-value')!;
    const input = view.container.querySelector<HTMLInputElement>('.zen-stepper-input')!;
    const suffix = view.container.querySelector<HTMLSpanElement>('.zen-stepper-suffix')!;

    expect(getComputedStyle(control).height).toBe('auto');
    expect(parseFloat(getComputedStyle(control).minHeight)).toBeGreaterThanOrEqual(44);
    expect(getComputedStyle(label).whiteSpace).not.toBe('nowrap');
    expect(getComputedStyle(label).overflowWrap).toBe('anywhere');

    expect(getComputedStyle(valueBox).display).toBe('flex');
    expect(getComputedStyle(suffix).position).not.toBe('absolute');
    expect(getComputedStyle(suffix).flexShrink).toBe('0');
    expect(getComputedStyle(input).paddingRight).toBe('0px');

    expect(screen.getByRole('spinbutton', { name: '字体大小' })).toHaveValue('28');
    expect(screen.getByRole('spinbutton', { name: '面板透明度' })).toHaveValue('100');
    expect(screen.getByRole('spinbutton', { name: '行底色透明度' })).toHaveValue('100');
    expect(suffix).toHaveTextContent('px');

    const resetButton = screen.getByRole('button', { name: '重置' });
    expect(screen.queryByRole('button', { name: '恢复默认' })).not.toBeInTheDocument();
    fireEvent.click(resetButton);
    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({
        rowOpacity: 8, // 92% transparency preserved
      }),
    );

    fireEvent.mouseDown(valueBox);
    expect(input).toHaveFocus();
  });
});
