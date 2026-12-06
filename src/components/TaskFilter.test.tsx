// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import TaskFilter from './TaskFilter';
import { useSettingsStore } from '../store/settingsStore';
import { DEFAULT_TASK_SORT, useTaskStore } from '../store/taskStore';

afterEach(() => {
  cleanup();
  useTaskStore.getState().setSortConfig(DEFAULT_TASK_SORT);
  useSettingsStore.setState(state => ({ settings: { ...state.settings, language: 'system' } }));
});

it.each([
  ['en-US', 'Sort', 'Reset to default sort', 'createdAt'],
  ['zh-CN', '排序', '重置为默认排序', 'priority'],
] as const)('resets the sort field and direction in %s and disables reset at the default', (language, sortLabel, resetLabel, field) => {
  useSettingsStore.setState(state => ({ settings: { ...state.settings, language } }));
  useTaskStore.getState().setSortConfig({ field, order: 'asc' });
  render(<TaskFilter />);
  const trigger = screen.getByRole('button', { name: new RegExp(`^${sortLabel}`) });
  fireEvent.click(trigger);
  const reset = screen.getByRole('button', { name: resetLabel });
  expect(reset).toHaveAttribute('title', resetLabel);
  expect(reset).toBeEnabled();
  fireEvent.click(reset);
  expect(useTaskStore.getState().sortConfig).toEqual({ field: 'createdAt', order: 'desc' });
  expect(trigger).toHaveFocus();
  fireEvent.click(trigger);
  expect(screen.getByRole('button', { name: resetLabel })).toBeDisabled();
});
