import { describe, expect, it, vi, beforeEach } from 'vitest';

const { invokeMock, listenMock } = vi.hoisted(() => ({
  invokeMock: vi.fn(),
  listenMock: vi.fn(),
}));

vi.mock('@tauri-apps/api/core', () => ({
  isTauri: () => true,
  invoke: invokeMock,
}));

vi.mock('@tauri-apps/api/event', () => ({
  listen: listenMock,
}));

import { DEFAULT_SYNC_STATUS, resetSyncStoreListenersForTests, useSyncStore } from './syncStore';
import { useTaskStore } from './taskStore';

describe('useSyncStore', () => {
  const eventHandlers: Record<string, (event: { payload: unknown }) => void> = {};

  beforeEach(() => {
    vi.clearAllMocks();
    resetSyncStoreListenersForTests();
    Object.keys(eventHandlers).forEach((k) => delete eventHandlers[k]);
    useSyncStore.setState({
      status: { ...DEFAULT_SYNC_STATUS },
      discoveredPeers: [],
      initialized: false,
      busy: false,
      pairingBusy: false,
      isModalOpen: false,
      modalStep: 'overview',
      inlineFeedback: null,
      cloudPillFeedback: null,
      hasStickyIssue: false,
      remoteTaskUpdates: {},
    });
    listenMock.mockImplementation(async (eventName: string, handler: (event: { payload: unknown }) => void) => {
      eventHandlers[eventName] = handler;
      return () => {};
    });
  });

  it('opens the role chooser modal automatically when enabling sync while unpaired', async () => {
    invokeMock.mockResolvedValueOnce({
      success: true,
      data: { ...DEFAULT_SYNC_STATUS, enabled: true, connectionState: 'unpaired', deviceName: 'MacBook' },
    });

    const ok = await useSyncStore.getState().setEnabled(true);
    expect(ok).toBe(true);
    expect(invokeMock).toHaveBeenCalledWith('set_sync_enabled', { enabled: true });
    expect(useSyncStore.getState().isModalOpen).toBe(true);
    expect(useSyncStore.getState().modalStep).toBe('choose-role');
  });

  it('uses camelCase Tauri invoke args for rename, pair, and unpair', async () => {
    invokeMock.mockResolvedValue({
      success: true,
      data: { ...DEFAULT_SYNC_STATUS, enabled: true, deviceName: 'Studio Mac' },
    });

    await useSyncStore.getState().setDeviceName('Studio Mac');
    expect(invokeMock).toHaveBeenCalledWith('set_sync_device_name', { deviceName: 'Studio Mac' });

    await useSyncStore.getState().pairWithPeer('192.168.1.9:47821', '4829');
    expect(invokeMock).toHaveBeenCalledWith('pair_with_peer', { addr: '192.168.1.9:47821', pin: '4829' });

    await useSyncStore.getState().unpairPeer('peer-123');
    expect(invokeMock).toHaveBeenCalledWith('unpair_peer', { deviceId: 'peer-123' });
  });

  it('routes sync notices and manual sync feedback into inline & cloud pill states without toasts', async () => {
    const loadTasksSpy = vi.spyOn(useTaskStore.getState(), 'loadTasks').mockResolvedValue();
    invokeMock.mockResolvedValueOnce({ success: true, data: { ...DEFAULT_SYNC_STATUS } });

    await useSyncStore.getState().init();

    eventHandlers['sync://tasks-merged']?.({
      payload: {
        updatedTaskIds: ['task-1'],
        deletedTaskIds: [],
        skippedLargeAttachments: [],
        manual: false,
      },
    });
    expect(loadTasksSpy).toHaveBeenCalled();
    expect(useSyncStore.getState().remoteTaskUpdates['task-1']).toBeTypeOf('number');
    expect(useSyncStore.getState().cloudPillFeedback).toBeNull();

    eventHandlers['sync://notice']?.({
      payload: { code: 'paired_success', level: 'success', deviceName: 'WinPC' },
    });
    expect(useSyncStore.getState().inlineFeedback?.tone).toBe('success');
    expect(useSyncStore.getState().cloudPillFeedback?.text).toBe('已配对');

    eventHandlers['sync://notice']?.({
      payload: { code: 'version_incompatible', level: 'error', detail: '9.0.0' },
    });
    expect(useSyncStore.getState().inlineFeedback?.tone).toBe('error');
    expect(useSyncStore.getState().cloudPillFeedback?.text).toBe('版本不兼容');

    eventHandlers['sync://notice']?.({
      payload: { code: 'attachments_skipped_too_large', level: 'warning', count: 2 },
    });
    expect(useSyncStore.getState().inlineFeedback?.tone).toBe('warning');
    expect(useSyncStore.getState().cloudPillFeedback?.text).toBe('大附件已跳过');

    // Manual sync offline feedback appears cleanly in cloud pill and keeps sticky error dot
    invokeMock.mockResolvedValueOnce({ success: false, error: '对方设备当前离线或不可达' });
    invokeMock.mockResolvedValueOnce({ success: true, data: { ...DEFAULT_SYNC_STATUS, enabled: true } });
    const synced = await useSyncStore.getState().triggerManualSync();
    expect(synced).toBe(false);
    expect(useSyncStore.getState().cloudPillFeedback?.text).toBe('对方离线');
    expect(useSyncStore.getState().hasStickyIssue).toBe(true);

    // Successful manual sync clears sticky issue
    invokeMock.mockResolvedValueOnce({
      success: true,
      data: { ...DEFAULT_SYNC_STATUS, enabled: true, connectionState: 'online' },
    });
    const syncedOk = await useSyncStore.getState().triggerManualSync();
    expect(syncedOk).toBe(true);
    expect(useSyncStore.getState().hasStickyIssue).toBe(false);
    expect(useSyncStore.getState().cloudPillFeedback?.text).toBe('已同步');

    // Pairing timeout attaches copyable Windows firewall command
    invokeMock.mockResolvedValueOnce({
      success: false,
      error: '连接超时：请确认对方已开启同步且在同一局域网；若对方为 Windows，请允许防火墙放行或改由 Windows 端发起连接',
    });
    const paired = await useSyncStore.getState().pairWithPeer('192.168.1.7:47821', '1234');
    expect(paired).toBe(false);
    expect(useSyncStore.getState().inlineFeedback?.command).toBe(
      'New-NetFirewallRule -DisplayName "SemiDone LAN Sync" -Direction Inbound -Protocol TCP -LocalPort 47821 -Action Allow',
    );

    loadTasksSpy.mockRestore();
  });
});
