// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
const open = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
vi.mock('../../utils/openExternalUrl', () => ({ openExternalUrl: open }));
import AboutSettingsSection from './AboutSettingsSection';
import { useUpdateStore } from '../../store/updateStore';

beforeEach(() => {
  localStorage.clear();
  useUpdateStore.getState().reset();
  open.mockClear();
});

afterEach(cleanup);

it('connects the official website link to external navigation and removes the legacy blog row', () => {
  render(
    <AboutSettingsSection
      appVersion="7.0.0"
      checkForUpdate={vi.fn().mockResolvedValue({
        status: 'current',
        currentVersion: '7.0.0',
        latestVersion: '7.0.0',
        releaseName: 'SemiDone 7.0.0',
        notes: '',
        releaseUrl: 'https://github.com/zzephyrxx/SemiDone/releases/latest',
        publishedAt: null,
      })}
    />,
  );
  expect(screen.queryByText('博客')).not.toBeInTheDocument();
  expect(screen.getByText('官网')).toBeVisible();
  fireEvent.click(screen.getByRole('link', { name: /semidone\.zephyrxx\.top/ }));
  expect(open).toHaveBeenCalledWith('https://semidone.zephyrxx.top');
});
