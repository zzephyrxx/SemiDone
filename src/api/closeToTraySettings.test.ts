// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { dataApi, settingsApi, usageApi } from './localStorage';

beforeEach(() => localStorage.clear());

describe('close-to-tray settings compatibility', () => {
  it('enables the option for a new profile and an older saved profile', async () => {
    expect((await settingsApi.getSettings()).data?.closeToTray).toBe(true);
    localStorage.setItem('windows-todo-settings', JSON.stringify({ theme: 'dark', username: '保留用户资料' }));
    const { data } = await settingsApi.getSettings();
    expect(data?.closeToTray).toBe(true);
    expect(data?.theme).toBe('dark');
    expect(data?.username).toBe('保留用户资料');
  });

  it('retains an explicit disabled setting across saves and reloads', async () => {
    const { data } = await settingsApi.getSettings();
    await settingsApi.updateSettings({ ...data!, closeToTray: false });
    expect((await settingsApi.getSettings()).data?.closeToTray).toBe(false);
    await settingsApi.updateSettings({ ...data!, closeToTray: true });
    expect((await settingsApi.getSettings()).data?.closeToTray).toBe(true);
  });
});

it('drops retired window transparency from browser imports and exports while retaining Zen transparency', async () => {
  const settings = { transparentEnabled: true, transparentLevel: 50, zenMode: { backgroundOpacity: 22 } };
  localStorage.setItem('windows-todo-settings', JSON.stringify(settings));
  expect((await settingsApi.getSettings()).data).not.toHaveProperty('transparentEnabled');
  expect(JSON.parse((await dataApi.exportData()).data!).settings).not.toHaveProperty('transparentLevel');

  await dataApi.importData(JSON.stringify({ settings }));
  expect(JSON.parse(localStorage.getItem('windows-todo-settings')!)).toEqual({ zenMode: { backgroundOpacity: 22 } });
});

it('reports malformed saved usage as a failed read rather than an empty profile', async () => {
  localStorage.setItem('semidone-usage-data', '{"weeklyUsage":');
  expect((await usageApi.getUsageData()).success).toBe(false);
});

it('preserves browser usage history on a Pomodoro-only save', async () => {
  const weeklyUsage = { '2026/7/20': 42 };
  localStorage.setItem('semidone-usage-data', JSON.stringify({ weeklyUsage }));
  const existing = (await usageApi.getUsageData()).data!;
  const pomodoro = { ...existing.pomodoro, timeLeft: 1200 };
  await usageApi.saveUsageData({ ...existing, weeklyUsage: {}, pomodoro }, true);
  expect((await usageApi.getUsageData()).data).toEqual({ weeklyUsage, pomodoro });
});
