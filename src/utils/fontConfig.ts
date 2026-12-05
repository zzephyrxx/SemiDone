import type {
  AppLanguage,
  EnFontId,
  FontConfig,
  FontScene,
  SceneFontSelection,
  ZhFontId,
} from '../types';

export type FontCssVarName = '--font-ui' | '--font-task' | '--font-numeric' | '--font-zen';

export interface FontSceneMeta {
  id: FontScene;
  cssVar: FontCssVarName;
  label: string;
  description: string;
  previewZh: string;
  previewEn: string;
  tabularNums?: boolean;
}

export interface ZhFontOption {
  id: ZhFontId;
  label: string;
  badge: 'builtin' | 'system';
  /** Concrete CJK font family tokens without generic fallback, safe to append after Latin families. */
  cjkFamilies: readonly string[];
  generic: 'sans-serif' | 'serif';
  /** Standalone font-family stack for option preview rendering. */
  previewFontFamily: string;
}

export interface EnFontOption {
  id: EnFontId;
  label: string;
  badge: 'builtin' | 'system';
  /** Pure Latin family tokens (no CJK fallback / no system-ui / no generic family) so following CJK fonts are never swallowed. */
  latinFamilies: readonly string[];
  generic: 'sans-serif' | 'serif' | 'monospace';
  /** Standalone font-family stack for option preview rendering. */
  previewFontFamily: string;
}

export const FONT_SCENE_ORDER: readonly FontScene[] = ['ui', 'task', 'numeric', 'zen'] as const;

export const FONT_SCENES: readonly FontSceneMeta[] = [
  {
    id: 'ui',
    cssVar: '--font-ui',
    label: '界面字体',
    description: '导航栏、按钮、设置与 SemiDone 品牌字',
    previewZh: 'SemiDone · 今日专注与设置',
    previewEn: 'SemiDone · Navigation & Settings',
  },
  {
    id: 'task',
    cssVar: '--font-task',
    label: '待办字体',
    description: '待办标题、描述、子任务与输入框',
    previewZh: '整理季度复盘清单 (Release v8.0)',
    previewEn: 'Review quarterly roadmap (v8.0)',
  },
  {
    id: 'numeric',
    cssVar: '--font-numeric',
    label: '数字字体',
    description: '番茄钟计时器、统计大数与日历日期',
    previewZh: '25:00 · 12.5 小时 · 18 项',
    previewEn: '25:00 · 12.5h · 18 tasks',
    tabularNums: true,
  },
  {
    id: 'zen',
    cssVar: '--font-zen',
    label: 'Zen 专注字体',
    description: 'Zen 模式任务列表与外观预览',
    previewZh: '专注眼前的一件事 · Stay Calm',
    previewEn: 'Focus on one thing at a time',
  },
] as const;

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
    label: '系统默认',
    badge: 'system',
    cjkFamilies: ["'PingFang SC'", "'Microsoft YaHei UI'"],
    generic: 'sans-serif',
    previewFontFamily:
      "-apple-system, BlinkMacSystemFont, 'PingFang SC', 'Microsoft YaHei UI', sans-serif",
  },
  {
    id: 'lxgw-wenkai',
    label: '霞鹜文楷',
    badge: 'builtin',
    cjkFamilies: ["'LXGW WenKai Lite'", "'Kaiti SC'", "'KaiTi'"],
    generic: 'serif',
    previewFontFamily: "'LXGW WenKai Lite', 'Kaiti SC', 'KaiTi', serif",
  },
  {
    id: 'heiti',
    label: '现代黑体',
    badge: 'system',
    cjkFamilies: ["'PingFang SC'", "'Hiragino Sans GB'", "'Microsoft YaHei UI'", "'Heiti SC'"],
    generic: 'sans-serif',
    previewFontFamily: "'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei UI', 'Heiti SC', sans-serif",
  },
  {
    id: 'kaiti',
    label: '楷体',
    badge: 'system',
    cjkFamilies: ["'Kaiti SC'", "'STKaiti'", "'KaiTi'", "'BiauKai'"],
    generic: 'serif',
    previewFontFamily: "'Kaiti SC', 'STKaiti', 'KaiTi', 'BiauKai', serif",
  },
  {
    id: 'rounded',
    label: '圆体 / 等线',
    badge: 'system',
    cjkFamilies: ["'Yuanti SC'", "'PingFang SC'", "'DengXian'", "'Microsoft YaHei UI'"],
    generic: 'sans-serif',
    previewFontFamily: "'Yuanti SC', 'PingFang SC', 'DengXian', 'Microsoft YaHei UI', sans-serif",
  },
] as const;

export const EN_FONT_OPTIONS: readonly EnFontOption[] = [
  {
    id: 'system',
    label: '系统默认',
    badge: 'system',
    latinFamilies: PURE_LATIN_SYSTEM_FAMILIES,
    generic: 'sans-serif',
    previewFontFamily:
      "-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Segoe UI Variable', 'Segoe UI', sans-serif",
  },
  {
    id: 'inter',
    label: 'Inter',
    badge: 'builtin',
    latinFamilies: ["'Inter'"],
    generic: 'sans-serif',
    previewFontFamily: "'Inter', sans-serif",
  },
  {
    id: 'lora',
    label: 'Lora',
    badge: 'builtin',
    latinFamilies: ["'Lora'"],
    generic: 'serif',
    previewFontFamily: "'Lora', serif",
  },
  {
    id: 'jetbrains-mono',
    label: 'JetBrains Mono',
    badge: 'builtin',
    latinFamilies: ["'JetBrains Mono'"],
    generic: 'monospace',
    previewFontFamily: "'JetBrains Mono', monospace",
  },
  {
    id: 'system-classic',
    label: '经典无衬线',
    badge: 'system',
    latinFamilies: ["'Helvetica Neue'", 'Helvetica', 'Arial'],
    generic: 'sans-serif',
    previewFontFamily: "'Helvetica Neue', Helvetica, Arial, sans-serif",
  },
  {
    id: 'system-serif',
    label: '经典衬线',
    badge: 'system',
    latinFamilies: ['Georgia', "'Times New Roman'"],
    generic: 'serif',
    previewFontFamily: "Georgia, 'Times New Roman', serif",
  },
  {
    id: 'system-mono',
    label: '系统等宽',
    badge: 'system',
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

export const DEFAULT_SCENE_FONT_SELECTION: Readonly<SceneFontSelection> = Object.freeze({
  zh: 'system',
  en: 'system',
});

export const DEFAULT_FONT_CONFIG: Readonly<FontConfig> = Object.freeze({
  ui: DEFAULT_SCENE_FONT_SELECTION,
  task: DEFAULT_SCENE_FONT_SELECTION,
  numeric: DEFAULT_SCENE_FONT_SELECTION,
  zen: DEFAULT_SCENE_FONT_SELECTION,
});

export function cloneDefaultFontConfig(): FontConfig {
  return {
    ui: { ...DEFAULT_SCENE_FONT_SELECTION },
    task: { ...DEFAULT_SCENE_FONT_SELECTION },
    numeric: { ...DEFAULT_SCENE_FONT_SELECTION },
    zen: { ...DEFAULT_SCENE_FONT_SELECTION },
  };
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

export function normalizeSceneFontSelection(
  raw?: Partial<SceneFontSelection> | null,
): SceneFontSelection {
  return {
    zh: isZhFontId(raw?.zh) ? raw.zh : 'system',
    en: isEnFontId(raw?.en) ? raw.en : 'system',
  };
}

export function normalizeFontConfig(
  raw?: Partial<Record<FontScene, Partial<SceneFontSelection> | null | undefined>> | null,
): FontConfig {
  return {
    ui: normalizeSceneFontSelection(raw?.ui),
    task: normalizeSceneFontSelection(raw?.task),
    numeric: normalizeSceneFontSelection(raw?.numeric),
    zen: normalizeSceneFontSelection(raw?.zen),
  };
}

export function isDefaultFontConfig(config?: FontConfig | null): boolean {
  const normalized = normalizeFontConfig(config);
  return FONT_SCENE_ORDER.every(
    (scene) => normalized[scene].zh === 'system' && normalized[scene].en === 'system',
  );
}

export function resolveFontLanguage(language?: unknown): AppLanguage {
  return language === 'en' ? 'en' : 'zh';
}

function appendUnique(target: string[], tokens: readonly string[]) {
  for (const token of tokens) {
    if (!target.includes(token)) {
      target.push(token);
    }
  }
}

/**
 * Build a mixed English + Chinese CSS `font-family` stack for a single scene.
 *
 * Ordering guarantees:
 * 1. Selected English (Latin) families always come first so Latin glyphs and digits
 *    pick the chosen English typeface.
 * 2. When a non-system Chinese font is selected, NO generic family (`sans-serif`, `serif`,
 *    `monospace`) or OS cascade alias (`-apple-system`, `BlinkMacSystemFont`, `system-ui`)
 *    is ever placed before the Chinese font — preventing macOS CoreText / Windows DirectWrite
 *    from swallowing CJK characters before reaching the chosen Chinese font (e.g., LXGW WenKai Lite).
 */
export function buildSceneFontFamily(selection?: Partial<SceneFontSelection> | null): string {
  const { zh, en } = normalizeSceneFontSelection(selection);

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
  return {
    '--font-ui': buildSceneFontFamily(normalized.ui),
    '--font-task': buildSceneFontFamily(normalized.task),
    '--font-numeric': buildSceneFontFamily(normalized.numeric),
    '--font-zen': buildSceneFontFamily(normalized.zen),
  };
}
