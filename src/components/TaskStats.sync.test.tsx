// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi, beforeEach } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import TaskStats from './TaskStats';
import OverviewSyncButton from './OverviewSyncButton';
import { DEFAULT_SYNC_STATUS, useSyncStore } from '../store/syncStore';

afterEach(() => {
  cleanup();
});

describe('OverviewSyncButton & Windows liquid glass refinement', () => {
  beforeEach(() => {
    useSyncStore.setState({
      status: { ...DEFAULT_SYNC_STATUS },
      cloudPillFeedback: null,
      hasStickyIssue: false,
    });
  });

  it('hides cloud sync button when sync is disabled or unpaired and keeps TaskStats heading clean', () => {
    render(
      <>
        <TaskStats />
        <OverviewSyncButton />
      </>,
    );
    expect(screen.queryByRole('button', { name: /立即局域网同步/ })).toBeNull();
  });

  it('renders clean dot/spinner cloud states without capsule fills and persists red dot on issues', () => {
    const syncSpy = vi.fn().mockResolvedValue(true);
    const pairedBase = {
      ...DEFAULT_SYNC_STATUS,
      enabled: true,
      connectionState: 'online' as const,
      peer: {
        deviceId: 'peer-1',
        deviceName: 'Work PC',
        platform: 'windows',
        pairedAt: '2026-12-07T08:00:00Z',
      },
    };
    useSyncStore.setState({
      triggerManualSync: syncSpy,
      status: pairedBase,
      cloudPillFeedback: null,
      hasStickyIssue: false,
    });

    const { rerender } = render(
      <>
        <TaskStats />
        <OverviewSyncButton />
      </>,
    );

    // Idle & synced -> Cloud icon, no dot, no text
    const idleBtn = screen.getByRole('button', { name: '立即局域网同步' });
    expect(idleBtn).toHaveAttribute('data-expanded', 'false');
    expect(idleBtn).toHaveAttribute('data-dot', 'none');
    expect(idleBtn).toHaveClass('overview-sync-cloud--idle');
    expect(idleBtn.querySelector('[data-animated-icon="cloud"]')).toBeInTheDocument();
    expect(idleBtn.querySelector('.overview-sync-dot')).toBeNull();
    fireEvent.click(idleBtn);
    expect(syncSpy).toHaveBeenCalledTimes(1);

    // Pending local changes -> Cloud icon + yellow dot, NO expanded text
    useSyncStore.setState({ status: { ...pairedBase, hasPendingChanges: true } });
    rerender(<OverviewSyncButton />);
    const pendingBtn = screen.getByRole('button', { name: /待同步/ });
    expect(pendingBtn).toHaveAttribute('data-expanded', 'false');
    expect(pendingBtn).toHaveAttribute('data-dot', 'pending');
    expect(pendingBtn.querySelector('[data-animated-icon="cloud"]')).toBeInTheDocument();
    expect(pendingBtn.querySelector('.overview-sync-dot--pending')).toBeInTheDocument();

    // Syncing -> spinning RefreshCw icon, NO dot, expanded "同步中"
    useSyncStore.setState({ status: { ...pairedBase, isSyncing: true, hasPendingChanges: true } });
    rerender(<OverviewSyncButton />);
    const syncingBtn = screen.getByRole('button', { name: /同步中/ });
    expect(syncingBtn).toHaveAttribute('data-expanded', 'true');
    expect(syncingBtn).toHaveAttribute('data-dot', 'none');
    expect(syncingBtn).toHaveClass('overview-sync-cloud--syncing');
    expect(syncingBtn.querySelector('[data-animated-icon="refresh-cw"]')).toBeInTheDocument();
    expect(syncingBtn.querySelector('.overview-sync-dot')).toBeNull();
    expect(screen.getByText('同步中')).toBeVisible();

    // Just synced -> Cloud icon, NO dot, expanded "已同步"
    useSyncStore.setState({
      status: { ...pairedBase, isSyncing: false, hasPendingChanges: false },
      cloudPillFeedback: { text: '已同步', tone: 'success' },
      hasStickyIssue: false,
    });
    rerender(<OverviewSyncButton />);
    const syncedBtn = screen.getByRole('button', { name: /已同步/ });
    expect(syncedBtn).toHaveAttribute('data-expanded', 'true');
    expect(syncedBtn).toHaveAttribute('data-dot', 'none');
    expect(syncedBtn).toHaveClass('overview-sync-cloud--success');
    expect(syncedBtn.querySelector('[data-animated-icon="cloud"]')).toBeInTheDocument();
    expect(syncedBtn.querySelector('.overview-sync-dot')).toBeNull();
    expect(screen.getByText('已同步')).toBeVisible();

    // Peer offline transient feedback -> Cloud + red dot + expanded "对方离线"
    useSyncStore.setState({
      status: { ...pairedBase, connectionState: 'offline' },
      cloudPillFeedback: { text: '对方离线', tone: 'error' },
      hasStickyIssue: true,
    });
    rerender(<OverviewSyncButton />);
    const offlineTextBtn = screen.getByRole('button', { name: /对方离线/ });
    expect(offlineTextBtn).toHaveAttribute('data-expanded', 'true');
    expect(offlineTextBtn).toHaveAttribute('data-dot', 'error');
    expect(offlineTextBtn.querySelector('.overview-sync-dot--error')).toBeInTheDocument();
    expect(screen.getByText('对方离线')).toBeVisible();

    // After transient text disappears -> text collapses, RED dot persists!
    useSyncStore.setState({
      status: { ...pairedBase, connectionState: 'offline' },
      cloudPillFeedback: null,
      hasStickyIssue: true,
    });
    rerender(<OverviewSyncButton />);
    const persistentIssueBtn = screen.getByRole('button', { name: /对方离线/ });
    expect(persistentIssueBtn).toHaveAttribute('data-expanded', 'false');
    expect(persistentIssueBtn).toHaveAttribute('data-dot', 'error');
    expect(persistentIssueBtn.querySelector('.overview-sync-dot--error')).toBeInTheDocument();
  });

  it('ensures zero sonner toast calls remain in syncStore or SyncModal', () => {
    const storeSrc = readFileSync(resolve('src/store/syncStore.ts'), 'utf8');
    const modalSrc = readFileSync(resolve('src/components/settings/SyncModal.tsx'), 'utf8');
    expect(storeSrc).not.toContain('sonner');
    expect(modalSrc).not.toContain('sonner');
  });

  it('applies real GPU blur, distinct Standard/Extreme presets, and hides rdev layer on Windows without altering macOS', () => {
    const surfacesCss = readFileSync(resolve('src/styles/liquidGlassSurfaces.css'), 'utf8');
    const dialogsCss = readFileSync(resolve('src/styles/liquidGlassDialogs.css'), 'utf8');
    const workspaceCss = readFileSync(resolve('src/styles/workspace.css'), 'utf8');

    // macOS base presets remain untouched
    expect(surfacesCss).toContain(".ui-surface[data-glass-preset='standard'] { --glass-fill-top: .58; --glass-fill-bottom: .22; --glass-highlight: .58; }");
    expect(surfacesCss).toContain(".ui-surface[data-glass-preset='extreme'] { --glass-fill-top: .32; --glass-fill-bottom: .08; --glass-highlight: .28; }");

    // Windows hides rdev SVG layer (prevents 90-degree corner bleed & isolation backdrop-root block)
    expect(surfacesCss).toContain("html[data-platform='windows'] .ui-surface[data-glass-renderer='rdev'] > .rdev-glass-layer");
    expect(surfacesCss).toContain('display: none !important;');

    // Windows Standard vs Extreme have distinct blur & translucency
    expect(surfacesCss).toContain('--win-glass-blur: 26px;');
    expect(surfacesCss).toContain('--win-glass-blur: 10px;');
    expect(surfacesCss).toContain('background-clip: padding-box;');
    expect(dialogsCss).toContain("html[data-platform='windows'][data-liquid-glass-dialogs='true'] .liquid-glass-modal-surface");

    // Overview sync icon uses transparent background (no filled capsule) and corner dots
    expect(workspaceCss).toContain('.overview-sync-dot--pending { background: #f59e0b; }');
    expect(workspaceCss).toContain('.overview-sync-dot--error { background: #ef4444; }');
  });
});
