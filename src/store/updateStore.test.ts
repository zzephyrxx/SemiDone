// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { UpdateCheckResult } from '../services/githubUpdateService';
import { useUpdateStore } from './updateStore';

const availableResult: UpdateCheckResult = {
  status: 'available',
  currentVersion: '7.0.0',
  latestVersion: '7.1.0',
  releaseName: 'SemiDone 7.1.0',
  notes: '',
  releaseUrl: 'https://github.com/zzephyrxx/SemiDone/releases/tag/v7.1.0',
  publishedAt: null,
};

const currentResult: UpdateCheckResult = {
  status: 'current',
  currentVersion: '7.0.0',
  latestVersion: '7.0.0',
  releaseName: 'SemiDone 7.0.0',
  notes: '',
  releaseUrl: 'https://github.com/zzephyrxx/SemiDone/releases/tag/v7.0.0',
  publishedAt: null,
};

describe('updateStore daily check & manual refresh', () => {
  beforeEach(() => {
    localStorage.clear();
    useUpdateStore.getState().reset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('checks network once per local calendar day on startup and reads cache on subsequent runs', async () => {
    const dayOne = new Date(2026, 11, 6, 10, 0, 0);
    const dayOneNight = new Date(2026, 11, 6, 22, 0, 0);
    const dayTwo = new Date(2026, 11, 7, 8, 0, 0);
    const checker = vi
      .fn()
      .mockResolvedValueOnce(availableResult)
      .mockResolvedValueOnce(currentResult);

    await useUpdateStore.getState().checkOnStartup('7.0.0', checker, dayOne);
    expect(checker).toHaveBeenCalledTimes(1);
    expect(useUpdateStore.getState().hasUpdate).toBe(true);
    expect(useUpdateStore.getState().lastCheckedDate).toBe('2026-12-06');

    // Simulate app restart on same local day: reset memory store, keep localStorage
    useUpdateStore.getState().reset();
    await useUpdateStore.getState().checkOnStartup('7.0.0', checker, dayOneNight);
    expect(checker).toHaveBeenCalledTimes(1);
    expect(useUpdateStore.getState().hasUpdate).toBe(true);
    expect(useUpdateStore.getState().result?.latestVersion).toBe('7.1.0');

    // Next local day: triggers network again
    useUpdateStore.getState().reset();
    await useUpdateStore.getState().checkOnStartup('7.0.0', checker, dayTwo);
    expect(checker).toHaveBeenCalledTimes(2);
    expect(useUpdateStore.getState().hasUpdate).toBe(false);
    expect(useUpdateStore.getState().lastCheckedDate).toBe('2026-12-07');
  });

  it('always bypasses daily cache on manual checkNow and updates hasUpdate', async () => {
    const today = new Date(2026, 11, 6, 12, 0, 0);
    const checker = vi
      .fn()
      .mockResolvedValueOnce(currentResult)
      .mockResolvedValueOnce(availableResult);

    await useUpdateStore.getState().checkOnStartup('7.0.0', checker, today);
    expect(useUpdateStore.getState().hasUpdate).toBe(false);

    await useUpdateStore.getState().checkNow('7.0.0', checker, today);
    expect(checker).toHaveBeenCalledTimes(2);
    expect(useUpdateStore.getState().hasUpdate).toBe(true);
    expect(useUpdateStore.getState().result?.latestVersion).toBe('7.1.0');
  });

  it('coalesces startup checks and keeps an older response from overwriting a manual result', async () => {
    const now = new Date(2026, 11, 6, 10);
    let finishStartup!: (result: UpdateCheckResult) => void;
    const checker = vi.fn(() => new Promise<UpdateCheckResult>(resolve => {
      finishStartup = resolve;
    }));
    const startup = useUpdateStore.getState().checkOnStartup('7.0.0', checker, now);
    const concurrent = useUpdateStore.getState().checkOnStartup('7.0.0', checker, now);
    await useUpdateStore.getState().checkNow('7.0.0', async () => availableResult, now);
    expect(checker).toHaveBeenCalledTimes(1);

    finishStartup(currentResult);
    await Promise.all([startup, concurrent]);
    expect(useUpdateStore.getState().hasUpdate).toBe(true);
    useUpdateStore.getState().reset();
    await expect(useUpdateStore.getState().checkOnStartup('7.0.0', checker, now)).resolves.toEqual(availableResult);
  });

  it('keeps a known update visible after a failed refresh', async () => {
    const store = useUpdateStore.getState();
    await store.checkNow('7.0.0', async () => availableResult);
    await expect(store.checkNow('7.0.0', async () => { throw new Error('Offline'); })).rejects.toThrow('Offline');
    expect(useUpdateStore.getState()).toMatchObject({ hasUpdate: true, isChecking: false, result: availableResult });
  });
});
