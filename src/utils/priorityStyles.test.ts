import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  getPriorityBadgeClass,
  getPriorityLabel,
  getPrioritySurfaceClass,
  getPriorityTextClass,
} from './priorityStyles';

describe('priorityStyles', () => {
  it('provides consistent translucent light and dark surfaces with high-contrast text across all three levels', () => {
    for (const priority of ['high', 'medium', 'low'] as const) {
      const surface = getPrioritySurfaceClass(priority);
      const text = getPriorityTextClass(priority);
      const badge = getPriorityBadgeClass(priority);

      expect(surface).toMatch(/bg-\w+-500\/10/);
      expect(surface).toMatch(/border-\w+-500\/25/);
      expect(surface).toMatch(/dark:bg-\w+-400\/15/);
      expect(surface).toMatch(/dark:border-\w+-400\/30/);
      expect(text).toMatch(/text-\w+-700/);
      expect(text).toMatch(/dark:text-\w+-300/);
      expect(badge).toContain(surface);
      expect(badge).toContain(text);
    }

    // Medium priority specifically uses translucent amber scheme
    expect(getPriorityBadgeClass('medium')).toContain('bg-amber-500/10');
    expect(getPriorityBadgeClass('medium')).toContain('dark:bg-amber-400/15');
    expect(getPriorityLabel('medium', 'short')).toBe('中');
    expect(getPriorityLabel('medium', 'full')).toBe('中优先级');
  });

  it('includes dark-mode amber/yellow translucent fallback overrides in index.css', () => {
    const css = readFileSync(resolve('src/index.css'), 'utf8');
    expect(css).toMatch(/\.dark\s+\.bg-yellow-50,\s*\.dark\s+\.bg-amber-50\s*\{[^}]*rgba\(245,\s*158,\s*11/s);
    expect(css).toMatch(/\.dark\s+\.border-yellow-200,\s*\.dark\s+\.border-amber-200\s*\{[^}]*rgba\(245,\s*158,\s*11/s);
    expect(css).toMatch(/\.dark\s+\.text-yellow-700,\s*\.dark\s+\.text-amber-700\s*\{/s);
  });
});
