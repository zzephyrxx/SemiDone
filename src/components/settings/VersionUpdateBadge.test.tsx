// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { UpdateCheckResult } from '../../services/githubUpdateService';
import { writeCachedUpdateCheck } from '../../services/githubUpdateService';
import { useUpdateStore } from '../../store/updateStore';

const toastMocks = vi.hoisted(() => ({
  success: vi.fn(),
  info: vi.fn(),
  error: vi.fn(),
}));
vi.mock('sonner', () => ({ toast: toastMocks }));

import { useSettingsStore } from '../../store/settingsStore';
import VersionUpdateBadge from './VersionUpdateBadge';

beforeEach(() => {
  localStorage.clear();
  useUpdateStore.getState().reset();
  vi.clearAllMocks();
});

afterEach(cleanup);

const currentResult: UpdateCheckResult = {
  status: 'current',
  currentVersion: '5.0.0',
  latestVersion: '5.0.0',
  releaseName: 'SemiDone 5.0.0',
  notes: '',
  releaseUrl: 'https://github.com/zzephyrxx/SemiDone/releases/tag/SemiDone-v5.0.0',
  publishedAt: '2026-07-17T08:00:00Z',
};

describe('VersionUpdateBadge', () => {
  it('shows that the installed version is current and keeps manual check button visible', async () => {
    const checkForUpdate = vi.fn().mockResolvedValue(currentResult);
    render(<VersionUpdateBadge appVersion="5.0.0" checkForUpdate={checkForUpdate} />);

    await waitFor(() => expect(checkForUpdate).toHaveBeenCalledWith('5.0.0'));
    expect(await screen.findByText('已是最新')).toBeVisible();
    expect(screen.getByRole('button', { name: '检查更新' })).toBeVisible();
  });

  it('uses same-day cached result without hitting network, while manual button forces a fresh check', async () => {
    writeCachedUpdateCheck('5.0.0', currentResult);
    const availableResult: UpdateCheckResult = {
      ...currentResult,
      status: 'available',
      latestVersion: '5.2.0',
    };
    const checkForUpdate = vi.fn().mockResolvedValue(availableResult);

    render(<VersionUpdateBadge appVersion="5.0.0" checkForUpdate={checkForUpdate} />);
    expect(await screen.findByText('已是最新')).toBeVisible();
    expect(checkForUpdate).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: '检查更新' }));
    await waitFor(() => expect(checkForUpdate).toHaveBeenCalledExactlyOnceWith('5.0.0'));
    expect(await screen.findByRole('button', { name: /发现新版本 5\.2\.0/ })).toBeVisible();
    expect(useUpdateStore.getState().hasUpdate).toBe(true);
    expect(toastMocks.info).toHaveBeenCalledWith('发现新版本 5.2.0');
  });

  it('opens GitHub from the available-update capsule', async () => {
    const availableResult = {
      ...currentResult,
      status: 'available',
      latestVersion: '5.1.0',
    } as UpdateCheckResult;
    const openRelease = vi.fn().mockResolvedValue(undefined);
    render(
      <VersionUpdateBadge
        appVersion="5.0.0"
        checkForUpdate={vi.fn().mockResolvedValue(availableResult)}
        openRelease={openRelease}
      />,
    );

    fireEvent.click(await screen.findByRole('button', { name: /发现新版本 5\.1\.0/ }));
    await waitFor(() => expect(openRelease).toHaveBeenCalledWith(availableResult.releaseUrl));
  });

  it('shows inline failure and allows retrying via the manual check button with toast feedback', async () => {
    const checkForUpdate = vi.fn()
      .mockRejectedValueOnce(new Error('网络不可用'))
      .mockResolvedValueOnce(currentResult);
    render(<VersionUpdateBadge appVersion="5.0.0" checkForUpdate={checkForUpdate} />);

    expect(await screen.findByText('检查失败')).toBeVisible();
    const changeLanguage = (language: 'en-US' | 'zh-CN') => act(() => {
      useSettingsStore.setState(state => ({ settings: { ...state.settings, language } }));
    });
    changeLanguage('en-US');
    expect(screen.getByText('Check failed')).toHaveAttribute('title', 'Update check failed');
    changeLanguage('zh-CN');
    fireEvent.click(screen.getByRole('button', { name: /检查更新/ }));
    await waitFor(() => expect(checkForUpdate).toHaveBeenCalledTimes(2));
    expect(await screen.findByText('已是最新')).toBeVisible();
    expect(toastMocks.info).toHaveBeenCalledWith('当前已是最新版本');
  });
});
