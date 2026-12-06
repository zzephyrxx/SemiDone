import { describe, expect, it } from 'vitest';
import {
  DEFAULT_FONT_CONFIG,
  EN_FONT_OPTIONS,
  ZH_FONT_OPTIONS,
  buildMixedFontFamily,
  cloneDefaultFontConfig,
  isDefaultFontConfig,
  normalizeFontConfig,
  resolveFontCssVariables,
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
  it('exposes 5 Chinese font options without Songti or Fangsong and 7 English font options', () => {
    expect(ZH_FONT_OPTIONS.map((item) => item.id)).toEqual([
      'system',
      'lxgw-wenkai',
      'heiti',
      'kaiti',
      'rounded',
    ]);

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

  it('migrates four legacy scenes without losing preferences and honors explicit new choices', () => {
    const legacy = {
      ui: { zh: 'lxgw-wenkai', en: 'system' },
      task: { zh: 'heiti', en: 'lora' },
      zen: { zh: 'kaiti', en: 'inter' },
      numeric: { zh: 'rounded', en: 'jetbrains-mono' },
    } as const;
    const migrated = {
      zh: 'lxgw-wenkai',
      en: 'lora',
      numeric: 'jetbrains-mono',
      legacyScenes: legacy,
    } as const;
    expect(normalizeFontConfig(JSON.parse(JSON.stringify(legacy)))).toEqual(migrated);
    expect(normalizeFontConfig(migrated)).toEqual(migrated);
    expect(normalizeFontConfig({ ...migrated, en: 'system' }).en).toBe('system');
    expect(normalizeFontConfig({ numeric: legacy.numeric }))
      .toMatchObject({ zh: 'system', en: 'system', numeric: 'jetbrains-mono' });
  });

  it('normalizes missing, partial and unknown choices safely', () => {
    expect(normalizeFontConfig()).toEqual(DEFAULT_FONT_CONFIG);
    expect(normalizeFontConfig(null)).toEqual(DEFAULT_FONT_CONFIG);
    expect(normalizeFontConfig({
      ui: { zh: 'songti' as ZhFontId, en: 'unknown' as EnFontId },
      zen: { zh: 'kaiti' },
      numeric: { en: 'unknown' as EnFontId },
    })).toMatchObject({ zh: 'kaiti', en: 'system', numeric: 'system' });

    const cloned = cloneDefaultFontConfig();
    cloned.zh = 'lxgw-wenkai';
    expect(DEFAULT_FONT_CONFIG.zh).toBe('system');
    expect(isDefaultFontConfig(DEFAULT_FONT_CONFIG)).toBe(true);
    expect(isDefaultFontConfig(cloned)).toBe(false);
  });
});

describe('mixed English + Chinese font stack ordering', () => {
  it('prevents system English stack from swallowing LXGW WenKai Lite for Chinese glyphs', () => {
    const stack = buildMixedFontFamily({ en: 'system', zh: 'lxgw-wenkai' });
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
        const stack = buildMixedFontFamily({ en: enOption.id, zh: zhOption.id });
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
    const uiStack = buildMixedFontFamily({ en: 'inter', zh: 'lxgw-wenkai' });
    expect(uiStack).toBe("'Inter', 'LXGW WenKai Lite', 'Kaiti SC', 'KaiTi', serif, sans-serif");

    const numericStack = buildMixedFontFamily({ en: 'jetbrains-mono', zh: 'system' });
    expect(numericStack).toBe("'JetBrains Mono', 'PingFang SC', 'Microsoft YaHei UI', monospace");

    const defaultStack = buildMixedFontFamily({ en: 'system', zh: 'system' });
    expect(defaultStack).toContain('-apple-system');
    expect(defaultStack).toContain("'PingFang SC'");
    expect(defaultStack).toContain("'Microsoft YaHei UI'");
  });

  it('resolves one shared mixed stack and an independent numeric stack', () => {
    const vars = resolveFontCssVariables({ zh: 'lxgw-wenkai', en: 'inter', numeric: 'jetbrains-mono' });

    expect(vars['--font-ui']).toContain("'Inter', 'LXGW WenKai Lite'");
    expect(vars['--font-task']).toBe(vars['--font-ui']);
    expect(vars['--font-zen']).toBe(vars['--font-ui']);
    expect(vars['--font-numeric']).toContain("'JetBrains Mono'");
  });
});
