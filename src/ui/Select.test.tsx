// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { readFileSync } from 'node:fs';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import GeneralSettingsSection from '../components/settings/GeneralSettingsSection';
import { useSettingsStore } from '../store/settingsStore';
import { Select } from './Select';

const originalSettings = useSettingsStore.getState().settings;

afterEach(() => {
  cleanup();
  useSettingsStore.setState({ settings: originalSettings });
});

it('anchors the portaled listbox, navigates without changing the value, and confirms by keyboard', () => {
  const onChange = vi.fn();
  const view = render(<Select label="Font" value="inter" onChange={onChange} options={[
    { value: 'system', label: 'System' },
    { value: 'inter', label: 'Inter' },
    { value: 'lora', label: 'Lora', fontFamily: 'Lora' },
  ]} />);
  const trigger = screen.getByRole('combobox', { name: 'Font' });
  fireEvent.keyDown(trigger, { key: ' ' });

  const list = screen.getByRole('listbox', { name: 'Font' });
  expect(view.container).not.toContainElement(list);
  expect(list.parentElement).toHaveAttribute('data-placement', 'bottom');
  expect(trigger).toHaveFocus();
  expect(trigger).toHaveAttribute('aria-controls', list.id);
  const inter = within(list).getByRole('option', { name: 'Inter', selected: true });
  expect(inter.querySelector('svg')).toBeInTheDocument();
  expect(trigger).toHaveAttribute('aria-activedescendant', inter.id);

  fireEvent.keyDown(trigger, { key: 'ArrowDown' });
  const lora = within(list).getByRole('option', { name: 'Lora' });
  expect(lora.querySelector('span')?.style.fontFamily).toBe('Lora');
  expect(trigger).toHaveAttribute('aria-activedescendant', lora.id);
  expect(onChange).not.toHaveBeenCalled();
  fireEvent.keyDown(trigger, { key: 'ArrowUp' });
  expect(trigger).toHaveAttribute('aria-activedescendant', inter.id);
  fireEvent.keyDown(trigger, { key: 'ArrowUp' });
  fireEvent.keyDown(trigger, { key: 'Enter' });
  expect(onChange).toHaveBeenCalledExactlyOnceWith('system');
  expect(trigger).toHaveAttribute('aria-expanded', 'false');
  expect(trigger).toHaveFocus();
});

it('dismisses the dropdown on Escape, outside pointer, or wheel without selecting', () => {
  const onChange = vi.fn();
  render(<Select label="Language" value="system" onChange={onChange} options={[
    { value: 'system', label: 'Follow System' },
    { value: 'en-US', label: 'English' },
  ]} />);
  const trigger = screen.getByRole('combobox');
  for (const dismiss of [
    () => fireEvent.keyDown(trigger, { key: 'Escape' }),
    () => fireEvent.pointerDown(document.body),
    () => fireEvent.wheel(document.body),
  ]) {
    fireEvent.click(trigger);
    const listbox = screen.getByRole('listbox');
    expect(listbox).toBeVisible();
    fireEvent.wheel(listbox);
    expect(screen.getByRole('listbox')).toBeVisible();
    dismiss();
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  }
  expect(onChange).not.toHaveBeenCalled();
});

it('switches the interface language and uses the same scalable, content-sized trigger in both locales', () => {
  useSettingsStore.setState({ settings: { ...originalSettings, language: 'zh-CN' } });
  function Harness() {
    const settings = useSettingsStore(state => state.settings);
    return <GeneralSettingsSection settings={settings}
      onLanguageChange={language => useSettingsStore.setState({ settings: { ...settings, language } })}
      onToggleAutoStart={vi.fn()} onToggleCapsuleMode={vi.fn()} />;
  }

  render(<Harness />);
  const chinese = screen.getByRole('combobox', { name: '界面语言' });
  expect(chinese).toHaveTextContent('简体中文');
  expect(chinese).toHaveClass('ui-select-trigger', 'settings-language-select');
  fireEvent.click(chinese);
  expect(screen.getByRole('option', { name: '跟随系统' })).toBeVisible();
  fireEvent.click(screen.getByRole('option', { name: 'English' }));

  const english = screen.getByRole('combobox', { name: 'Language' });
  expect(english).toHaveTextContent('English');
  expect(english).toHaveClass('ui-select-trigger', 'settings-language-select');
  fireEvent.click(english);
  expect(screen.getByRole('option', { name: 'Follow System' })).toBeVisible();

  const uiCss = readFileSync('src/styles/ui.css', 'utf8');
  expect(uiCss).toMatch(/\.ui-select-trigger\s*\{[^}]*min-width: 8\.6em;[^}]*font-size: calc\(13px \* var\(--ui-font-scale, 1\)\);[^}]*white-space: nowrap;/);
  expect(readFileSync('src/styles/macosRefresh.css', 'utf8')).toContain('.settings-language-select { width: max-content; }');
});
