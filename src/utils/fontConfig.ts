import type {
  EnFontId,
  FontConfig,
  LegacyFontScenes,
  SceneFontSelection,
  ZhFontId,
} from '../types';

export type FontCssVarName = '--font-ui' | '--font-task' | '--font-numeric' | '--font-zen';

export interface ZhFontOption {
  id: ZhFontId;
  /** Concrete CJK font family tokens without generic fallback, safe to append after Latin families. */
  cjkFamilies: readonly string[];
  generic: 'sans-serif' | 'serif';
  /** Standalone font-family stack for option preview rendering. */
  previewFontFamily: string;
}

export interface EnFontOption {
  id: EnFontId;
  /** Pure Latin family tokens (no CJK fallback / no system-ui / no generic family) so following CJK fonts are never swallowed. */
  latinFamilies: readonly string[];
  generic: 'sans-serif' | 'serif' | 'monospace';
  /** Standalone font-family stack for option preview rendering. */
  previewFontFamily: string;
}

/**
 * Pure Latin system fonts that do NOT carry an implicit CJK cascade (unlike
 * `-apple-system` / `BlinkMacSystemFont` / `system-ui` on macOS or generic `sans-serif` on Windows).
 */
const PURE_LATIN_SYSTEM_FAMILIES = [
  "'SF Pro Text'",
  "'Segoe UI Variable'",
  "'Segoe UI'",
] as const;

const SYSTEM_DEFAULT_COMBINED_STACK =
  "-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Segoe UI Variable', 'Segoe UI', 'PingFang SC', 'Microsoft YaHei UI', sans-serif";

export const ZH_FONT_OPTIONS: readonly ZhFontOption[] = [
  {
    id: 'system',
    cjkFamilies: ["'PingFang SC'", "'Microsoft YaHei UI'"],
    generic: 'sans-serif',
    previewFontFamily:
      "-apple-system, BlinkMacSystemFont, 'PingFang SC', 'Microsoft YaHei UI', sans-serif",
  },
  {
    id: 'lxgw-wenkai',
    cjkFamilies: ["'LXGW WenKai Lite'", "'Kaiti SC'", "'KaiTi'"],
    generic: 'serif',
    previewFontFamily: "'LXGW WenKai Lite', 'Kaiti SC', 'KaiTi', serif",
  },
  {
    id: 'heiti',
    cjkFamilies: ["'PingFang SC'", "'Hiragino Sans GB'", "'Microsoft YaHei UI'", "'Heiti SC'"],
    generic: 'sans-serif',
    previewFontFamily: "'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei UI', 'Heiti SC', sans-serif",
  },
  {
    id: 'kaiti',
    cjkFamilies: ["'Kaiti SC'", "'STKaiti'", "'KaiTi'", "'BiauKai'"],
    generic: 'serif',
    previewFontFamily: "'Kaiti SC', 'STKaiti', 'KaiTi', 'BiauKai', serif",
  },
  {
    id: 'rounded',
    cjkFamilies: ["'Yuanti SC'", "'PingFang SC'", "'DengXian'", "'Microsoft YaHei UI'"],
    generic: 'sans-serif',
    previewFontFamily: "'Yuanti SC', 'PingFang SC', 'DengXian', 'Microsoft YaHei UI', sans-serif",
  },
] as const;

export const EN_FONT_OPTIONS: readonly EnFontOption[] = [
  {
    id: 'system',
    latinFamilies: PURE_LATIN_SYSTEM_FAMILIES,
    generic: 'sans-serif',
    previewFontFamily:
      "-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Segoe UI Variable', 'Segoe UI', sans-serif",
  },
  {
    id: 'inter',
    latinFamilies: ["'Inter'"],
    generic: 'sans-serif',
    previewFontFamily: "'Inter', sans-serif",
  },
  {
    id: 'lora',
    latinFamilies: ["'Lora'"],
    generic: 'serif',
    previewFontFamily: "'Lora', serif",
  },
  {
    id: 'jetbrains-mono',
    latinFamilies: ["'JetBrains Mono'"],
    generic: 'monospace',
    previewFontFamily: "'JetBrains Mono', monospace",
  },
  {
    id: 'system-classic',
    latinFamilies: ["'Helvetica Neue'", 'Helvetica', 'Arial'],
    generic: 'sans-serif',
    previewFontFamily: "'Helvetica Neue', Helvetica, Arial, sans-serif",
  },
  {
    id: 'system-serif',
    latinFamilies: ['Georgia', "'Times New Roman'"],
    generic: 'serif',
    previewFontFamily: "Georgia, 'Times New Roman', serif",
  },
  {
    id: 'system-mono',
    latinFamilies: ["'SF Mono'", "'Cascadia Code'", 'Consolas', 'Menlo'],
    generic: 'monospace',
    previewFontFamily: "'SF Mono', 'Cascadia Code', Consolas, Menlo, monospace",
  },
] as const;

const ZH_OPTION_MAP = new Map<ZhFontId, ZhFontOption>(
  ZH_FONT_OPTIONS.map((option) => [option.id, option]),
);

const EN_OPTION_MAP = new Map<EnFontId, EnFontOption>(
  EN_FONT_OPTIONS.map((option) => [option.id, option]),
);

export const DEFAULT_FONT_CONFIG: Readonly<FontConfig> = Object.freeze({
  zh: 'system',
  en: 'system',
  numeric: 'system',
});

export function cloneDefaultFontConfig(): FontConfig {
  return { ...DEFAULT_FONT_CONFIG };
}

export function isZhFontId(value: unknown): value is ZhFontId {
  return typeof value === 'string' && ZH_OPTION_MAP.has(value as ZhFontId);
}

export function isEnFontId(value: unknown): value is EnFontId {
  return typeof value === 'string' && EN_OPTION_MAP.has(value as EnFontId);
}

export function getZhFontOption(id: ZhFontId): ZhFontOption {
  return ZH_OPTION_MAP.get(id) ?? ZH_FONT_OPTIONS[0];
}

export function getEnFontOption(id: EnFontId): EnFontOption {
  return EN_OPTION_MAP.get(id) ?? EN_FONT_OPTIONS[0];
}

type FontConfigInput = Partial<Omit<FontConfig, 'numeric'>> & {
  [Scene in Exclude<keyof LegacyFontScenes, 'numeric'>]?: LegacyFontScenes[Scene] | null;
} & {
  numeric?: EnFontId | Partial<SceneFontSelection> | null;
};

const LEGACY_TEXT_SCENES = ['ui', 'task', 'zen'] as const;

export function normalizeFontConfig(raw?: FontConfigInput | null): FontConfig {
  const legacyScenes: LegacyFontScenes = {};
  for (const scene of [...LEGACY_TEXT_SCENES, 'numeric'] as const) {
    const original = raw?.legacyScenes?.[scene] ?? raw?.[scene];
    if (!original || typeof original !== 'object') continue;
    const { zh, en } = original;
    legacyScenes[scene] = {
      ...(isZhFontId(zh) ? { zh } : {}),
      ...(isEnFontId(en) ? { en } : {}),
    };
  }

  // Prefer the UI choice, then fall back to a customized task or Zen choice.
  const legacyChoices = LEGACY_TEXT_SCENES.map(scene => legacyScenes[scene]);
  return {
    zh: isZhFontId(raw?.zh) ? raw.zh : legacyChoices.find(scene => scene?.zh && scene.zh !== 'system')?.zh ?? 'system',
    en: isEnFontId(raw?.en) ? raw.en : legacyChoices.find(scene => scene?.en && scene.en !== 'system')?.en ?? 'system',
    numeric: isEnFontId(raw?.numeric) ? raw.numeric : legacyScenes.numeric?.en ?? 'system',
    ...(Object.keys(legacyScenes).length ? { legacyScenes } : {}),
  };
}

export function isDefaultFontConfig({ zh, en, numeric }: FontConfig): boolean {
  return zh === 'system' && en === 'system' && numeric === 'system';
}

function appendUnique(target: string[], tokens: readonly string[]) {
  for (const token of tokens) {
    if (!target.includes(token)) {
      target.push(token);
    }
  }
}

/**
 * Build a mixed English + Chinese CSS `font-family` stack.
 *
 * Ordering guarantees:
 * 1. Selected English (Latin) families always come first so Latin glyphs and digits
 *    pick the chosen English typeface.
 * 2. When a non-system Chinese font is selected, NO generic family (`sans-serif`, `serif`,
 *    `monospace`) or OS cascade alias (`-apple-system`, `BlinkMacSystemFont`, `system-ui`)
 *    is ever placed before the Chinese font — preventing macOS CoreText / Windows DirectWrite
 *    from swallowing CJK characters before reaching the chosen Chinese font (e.g., LXGW WenKai Lite).
 */
export function buildMixedFontFamily({ zh, en }: SceneFontSelection): string {

  if (en === 'system' && zh === 'system') {
    return SYSTEM_DEFAULT_COMBINED_STACK;
  }

  const enOption = getEnFontOption(en);
  const zhOption = getZhFontOption(zh);
  const stack: string[] = [];

  appendUnique(stack, enOption.latinFamilies);
  appendUnique(stack, zhOption.cjkFamilies);

  if (zh === 'system') {
    appendUnique(stack, [enOption.generic]);
  } else {
    appendUnique(stack, [zhOption.generic]);
    if (enOption.generic !== zhOption.generic) {
      appendUnique(stack, [enOption.generic]);
    }
  }

  return stack.join(', ');
}

export function resolveFontCssVariables(
  config?: FontConfig | null,
): Record<FontCssVarName, string> {
  const normalized = normalizeFontConfig(config);
  const mixed = buildMixedFontFamily(normalized);
  return {
    '--font-ui': mixed,
    '--font-task': mixed,
    '--font-numeric': buildMixedFontFamily({ zh: normalized.zh, en: normalized.numeric }),
    '--font-zen': mixed,
  };
}
