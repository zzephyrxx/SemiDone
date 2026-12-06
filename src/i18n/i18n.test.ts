// @vitest-environment jsdom
import { globSync, readFileSync } from 'node:fs';
import ts from 'typescript';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useSettingsStore } from '../store/settingsStore';
import { enUSMessages, getResolvedLanguage, resolveLanguage, t, zhCNMessages } from './index';
import { formatPickerYearMonth, getCalendarWeekdayHeaders } from './dateLocale';
import { tAppError } from './runtime';
import { getQuotesByTheme } from '../data/quotes';
import { getTaskDueStatus } from '../utils/dueDate';
import { formatRecurrenceText } from '../utils/recurrence';

afterEach(() => {
  vi.restoreAllMocks();
  useSettingsStore.setState(state => ({ settings: { ...state.settings, language: 'system' } }));
  window.dispatchEvent(new Event('languagechange'));
});

describe('SemiDone localization', () => {
  it('keeps Chinese UI strings in localized sources', () => {
    const localized = new Set(['src/i18n/zh-CN.ts', 'src/data/quotes.ts']);
    const files = globSync(['src/**/*.ts', 'src/**/*.tsx']);
    const violations: string[] = [];
    for (const file of files) {
      const path = file.replaceAll('\\', '/');
      if (path.includes('.test.') || localized.has(path)) continue;
      const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest);
      const scan = (node: ts.Node) => {
        if ((ts.isStringLiteralLike(node) || ts.isJsxText(node) || ts.isTemplateLiteralToken(node)) &&
            /\p{Script=Han}/u.test(node.text)) {
          const { line } = source.getLineAndCharacterOfPosition(node.getStart(source));
          violations.push(`${path}:${line + 1}`);
        }
        ts.forEachChild(node, scan);
      };
      scan(source);
    }
    expect(files.length).toBeGreaterThan(0);
    expect(violations).toEqual([]);
  });

  it('has a non-empty translation with the same named parameters for every message', () => {
    expect(Object.keys(enUSMessages).sort()).toEqual(Object.keys(zhCNMessages).sort());
    const params = (message: string) =>
      [...new Set(Array.from(message.matchAll(/(?<!\b(?:zero|one|other)\s*)\{(\w+)(?:\}|,\s*plural,)/g), match => match[1]))].sort();

    for (const key of Object.keys(zhCNMessages) as (keyof typeof zhCNMessages)[]) {
      expect(zhCNMessages[key].trim(), key).not.toBe('');
      expect(enUSMessages[key].trim(), key).not.toBe('');
      expect(enUSMessages[key], key).not.toMatch(/\p{Script=Han}/u);
      expect(params(enUSMessages[key]), key).toEqual(params(zhCNMessages[key]));
    }
  });

  it.each(['light', 'dark', 'pink'])('provides distinct, compact English quotes for %s', theme => {
    const quotes = getQuotesByTheme(theme, 'en-US');
    expect(quotes.length).toBeGreaterThanOrEqual(10);
    expect(new Set(quotes).size).toBe(quotes.length);
    for (const quote of quotes) {
      expect(quote).toMatch(/^.{25,72}$/u);
      expect(quote).not.toMatch(/\p{Script=Han}/u);
    }
    expect(getQuotesByTheme(theme, 'zh-CN')[0]).toMatch(/\p{Script=Han}/u);
  });

  it('localizes errors from native commands and preserves the installed-build hint', () => {
    useSettingsStore.setState(state => ({ settings: { ...state.settings, language: 'en-US' } }));
    expect(tAppError('打开文件失败', 'attachments.openFileFailed')).toBe('Failed to open file.');
    expect(tAppError('AUTOSTART_REQUIRES_INSTALLED_BUILD', 'settingsStore.autoStartFailed'))
      .toBe('Launch at login is available in the installed version.');
    useSettingsStore.setState(state => ({ settings: { ...state.settings, language: 'zh-CN' } }));
    expect(tAppError('打开文件失败', 'attachments.openFileFailed')).toBe('打开文件失败');
  });

  it('interpolates named parameters and chooses English singular and plural forms', () => {
    expect(t('subtasks.popoverLabel', { title: 'Plan' }, 'en-US')).toBe('Subtasks for Plan');
    expect(t('subtasks.popoverLabel', { title: '计划' }, 'zh-CN')).toBe('计划 子任务');
    expect(t('taskFilter.countSummary', { label: 'All', count: 1 }, 'en-US')).toBe('All · 1 task');
    expect(t('taskFilter.countSummary', { label: 'All', count: 0 }, 'en-US')).toBe('All · 0 tasks');
    expect(t('taskFilter.countSummary', { label: 'All', count: 2 }, 'en-US')).toBe('All · 2 tasks');
  });

  it('follows navigator.language in system mode and honors explicit overrides', () => {
    const browserLanguage = vi.spyOn(navigator, 'language', 'get').mockReturnValue('zh-HK');
    expect(resolveLanguage('system')).toBe('zh-CN');
    expect(resolveLanguage('en-US')).toBe('en-US');

    browserLanguage.mockReturnValue('fr-FR');
    window.dispatchEvent(new Event('languagechange'));
    expect(getResolvedLanguage()).toBe('en-US');
    expect(document.title).toBe('SemiDone');
    expect(resolveLanguage('zh-CN')).toBe('zh-CN');
  });

  it('keeps the document language, title, and module-level messages in sync', () => {
    useSettingsStore.setState(state => ({ settings: { ...state.settings, language: 'en-US' } }));
    expect(document.documentElement.lang).toBe('en-US');
    expect(document.title).toBe('SemiDone');
    expect(t('nav.settings')).toBe('Settings');

    useSettingsStore.setState(state => ({ settings: { ...state.settings, language: 'zh-CN' } }));
    expect(document.documentElement.lang).toBe('zh-CN');
    expect(document.title).toBe('事半·SemiDone');
    expect(t('nav.settings')).toBe('设置');
  });

  it('formats picker headings, due status, and recurrence for the selected language', () => {
    const date = new Date(2028, 0, 1, 12);
    expect(formatPickerYearMonth(date, 'en-US')).toBe('January 2028');
    expect(formatPickerYearMonth(date, 'zh-CN')).toBe('2028年1月');
    expect(getCalendarWeekdayHeaders('en-US')).toEqual(['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su']);
    expect(getCalendarWeekdayHeaders('zh-CN')).toEqual(['一', '二', '三', '四', '五', '六', '日']);

    useSettingsStore.setState(state => ({ settings: { ...state.settings, language: 'en-US' } }));
    expect(getTaskDueStatus('2028-01-01T10:00', date).label).toBe('Overdue today');
    expect(formatRecurrenceText({ type: 'week', interval: 2, daysOfWeek: [1, 3] })).toBe('Every 2 weeks on Mon, Wed');
  });
});
