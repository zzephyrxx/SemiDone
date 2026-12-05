// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ZenModeAppearance from './ZenModeAppearance';
import { DEFAULT_ZEN_MODE_SETTINGS } from '../../utils/zenModeSettings';

const zenCss = readFileSync(resolve('src/styles/zenMode.css'), 'utf8');

afterEach(() => {
  cleanup();
  document.getElementById('zen-appearance-layout-css')?.remove();
});

describe('ZenModeAppearance responsive layout and font-scale regression', () => {
  it('enables container queries on .zen-appearance and collapses narrow grids cleanly', () => {
    expect(zenCss).toMatch(/\.zen-appearance\s*\{[^}]*container-type:\s*inline-size/s);
    expect(zenCss).toMatch(
      /@container\s+zen-appearance\s*\(max-width:\s*320px\)\s*\{[\s\S]*?\.zen-number-grid\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)/s,
    );
    expect(zenCss).toMatch(
      /@container\s+zen-appearance\s*\(max-width:\s*280px\)\s*\{[\s\S]*?\.zen-color-grid\s*\{[^}]*grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/s,
    );
  });

  it('uses flex-flow unit suffix, scalable control min-height, and wrappable stepper labels', () => {
    const style = document.createElement('style');
    style.id = 'zen-appearance-layout-css';
    style.textContent = zenCss.replace(
      /calc\((\d+(?:\.\d+)?)px \* var\(--ui-font-scale(?:, 1)?\)\)/g,
      (_, px) => `${Math.round(Number(px) * 1.3 * 10) / 10}px`,
    );
    document.head.append(style);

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
            onChange={vi.fn()}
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

    // Verify 2-3 digit values and suffixes stay distinct sibling items and clicking value box focuses input.
    expect(screen.getByRole('spinbutton', { name: '字体大小' })).toHaveValue('28');
    expect(screen.getByRole('spinbutton', { name: '面板透明度' })).toHaveValue('100');
    expect(screen.getByRole('spinbutton', { name: '行底色透明度' })).toHaveValue('100');
    expect(suffix).toHaveTextContent('px');

    fireEvent.mouseDown(valueBox);
    expect(input).toHaveFocus();
  });
});
