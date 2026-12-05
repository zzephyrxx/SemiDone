import { describe, expect, it } from 'vitest';
import {
  DEFAULT_FONT_CONFIG,
  EN_FONT_OPTIONS,
  FONT_SCENES,
  ZH_FONT_OPTIONS,
  buildSceneFontFamily,
  cloneDefaultFontConfig,
  isDefaultFontConfig,
  normalizeFontConfig,
  resolveFontCssVariables,
  resolveFontLanguage,
} from './fontConfig';
import type { EnFontId, ZhFontId } from '../types';

const SWALLOWING_TOKENS = new Set([
  '-apple-system',
  'BlinkMacSystemFont',
  'system-ui',
  'sans-serif',
  'serif',
  'monospace',
]);

function splitFontStack(stack: string): string[] {
  return stack.split(',').map((token) => token.trim());
}

describe('fontConfig catalog and normalization', () => {
  it('exposes the 4 scenes mapped to the 4 global CSS variables', () => {
    expect(FONT_SCENES.map((scene) => [scene.id, scene.cssVar])).toEqual([
      ['ui', '--font-ui'],
      ['task', '--font-task'],
      ['numeric', '--font-numeric'],
      ['zen', '--font-zen'],
    ]);
  });

  it('exposes 5 Chinese font options without Songti or Fangsong and 7 English font options', () => {
    expect(ZH_FONT_OPTIONS.map((item) => item.id)).toEqual([
      'system',
      'lxgw-wenkai',
      'heiti',
      'kaiti',
      'rounded',
    ]);
    expect(ZH_FONT_OPTIONS.some((item) => /宋|仿宋/i.test(item.label))).toBe(false);

    expect(EN_FONT_OPTIONS.map((item) => item.id)).toEqual([
      'system',
      'inter',
      'lora',
      'jetbrains-mono',
      'system-classic',
      'system-serif',
      'system-mono',
    ]);
  });

  it('normalizes missing, partial, and unknown fontConfig inputs safely', () => {
    expect(normalizeFontConfig(undefined)).toEqual(DEFAULT_FONT_CONFIG);
    expect(normalizeFontConfig(null)).toEqual(DEFAULT_FONT_CONFIG);
    expect(
      normalizeFontConfig({
        ui: { zh: 'lxgw-wenkai', en: 'unknown-en' as EnFontId },
        task: { zh: 'songti' as ZhFontId, en: 'lora' },
        numeric: { en: 'jetbrains-mono' },
        zen: null,
      }),
    ).toEqual({
      ui: { zh: 'lxgw-wenkai', en: 'system' },
      task: { zh: 'system', en: 'lora' },
      numeric: { zh: 'system', en: 'jetbrains-mono' },
      zen: { zh: 'system', en: 'system' },
    });

    const cloned = cloneDefaultFontConfig();
    cloned.ui.zh = 'lxgw-wenkai';
    expect(DEFAULT_FONT_CONFIG.ui.zh).toBe('system');
    expect(isDefaultFontConfig(DEFAULT_FONT_CONFIG)).toBe(true);
    expect(isDefaultFontConfig(cloned)).toBe(false);
  });

  it('defaults absent or unknown language to zh and honors en', () => {
    expect(resolveFontLanguage(undefined)).toBe('zh');
    expect(resolveFontLanguage('zh')).toBe('zh');
    expect(resolveFontLanguage('fr')).toBe('zh');
    expect(resolveFontLanguage('en')).toBe('en');
  });
});

describe('mixed English + Chinese font stack ordering', () => {
  it('prevents system English stack from swallowing LXGW WenKai Lite for Chinese glyphs', () => {
    const stack = buildSceneFontFamily({ en: 'system', zh: 'lxgw-wenkai' });
    const tokens = splitFontStack(stack);
    const lxgwIndex = tokens.indexOf("'LXGW WenKai Lite'");

    expect(lxgwIndex).toBeGreaterThan(0);
    // Pure Latin system fonts precede LXGW WenKai Lite
    expect(tokens.slice(0, lxgwIndex)).toEqual([
      "'SF Pro Text'",
      "'Segoe UI Variable'",
      "'Segoe UI'",
    ]);
    // No CJK-cascading alias or generic family may appear before LXGW WenKai Lite
    for (const token of tokens.slice(0, lxgwIndex)) {
      expect(SWALLOWING_TOKENS.has(token)).toBe(false);
    }
    // Generic fallback appears only after Chinese fonts
    expect(tokens.indexOf('serif')).toBeGreaterThan(lxgwIndex);
  });

  it('places English font before Chinese font and never puts a swallowing token before any non-system Chinese font', () => {
    const nonSystemZh = ZH_FONT_OPTIONS.filter((item) => item.id !== 'system');

    for (const enOption of EN_FONT_OPTIONS) {
      for (const zhOption of nonSystemZh) {
        const stack = buildSceneFontFamily({ en: enOption.id, zh: zhOption.id });
        const tokens = splitFontStack(stack);
        const firstLatin = enOption.latinFamilies[0];
        const firstCjk = zhOption.cjkFamilies[0];
        const latinIdx = tokens.indexOf(firstLatin);
        const cjkIdx = tokens.indexOf(firstCjk);

        expect(latinIdx).toBe(0);
        expect(cjkIdx).toBeGreaterThan(latinIdx);

        for (const precedingToken of tokens.slice(0, cjkIdx)) {
          expect(
            SWALLOWING_TOKENS.has(precedingToken),
            `Unexpected swallowing token "${precedingToken}" before ${firstCjk} in (${enOption.id} + ${zhOption.id}): ${stack}`,
          ).toBe(false);
        }
      }
    }
  });

  it('builds Inter + LXGW WenKai Lite and JetBrains Mono + system stacks cleanly', () => {
    const uiStack = buildSceneFontFamily({ en: 'inter', zh: 'lxgw-wenkai' });
    expect(uiStack).toBe("'Inter', 'LXGW WenKai Lite', 'Kaiti SC', 'KaiTi', serif, sans-serif");

    const numericStack = buildSceneFontFamily({ en: 'jetbrains-mono', zh: 'system' });
    expect(numericStack).toBe("'JetBrains Mono', 'PingFang SC', 'Microsoft YaHei UI', monospace");

    const defaultStack = buildSceneFontFamily({ en: 'system', zh: 'system' });
    expect(defaultStack).toContain('-apple-system');
    expect(defaultStack).toContain("'PingFang SC'");
    expect(defaultStack).toContain("'Microsoft YaHei UI'");
  });

  it('resolves all 4 CSS custom properties for runtime injection', () => {
    const vars = resolveFontCssVariables({
      ui: { zh: 'lxgw-wenkai', en: 'inter' },
      task: { zh: 'kaiti', en: 'lora' },
      numeric: { zh: 'system', en: 'jetbrains-mono' },
      zen: { zh: 'rounded', en: 'system' },
    });

    expect(vars['--font-ui']).toContain("'Inter', 'LXGW WenKai Lite'");
    expect(vars['--font-task']).toContain("'Lora', 'Kaiti SC'");
    expect(vars['--font-numeric']).toContain("'JetBrains Mono'");
    expect(vars['--font-zen']).toContain("'SF Pro Text', 'Segoe UI Variable', 'Segoe UI', 'Yuanti SC'");
  });
});
