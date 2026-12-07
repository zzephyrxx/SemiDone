// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, describe, expect, it, vi, beforeEach } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import SyncModal from './SyncModal';
import { DEFAULT_SYNC_STATUS, useSyncStore } from '../../store/syncStore';

afterEach(() => {
  cleanup();
});

function renderModal() {
  return render(<SyncModal />);
}

describe('SyncModal', () => {
  beforeEach(() => {
    useSyncStore.setState({
      status: {
        ...DEFAULT_SYNC_STATUS,
        enabled: true,
        deviceId: 'dev-local',
        deviceName: 'My Mac',
        platform: 'macos',
        listenPort: 47821,
        localAddrs: ['192.168.1.25:47821'],
        connectionState: 'unpaired',
      },
      discoveredPeers: [],
      isModalOpen: true,
      modalStep: 'choose-role',
      busy: false,
      pairingBusy: false,
    });
  });

  it('renders the step-by-step role chooser when unpaired', () => {
    renderModal();
    expect(screen.getByText('连接其他设备')).toBeInTheDocument();
    expect(screen.getByText('让其他设备连接我')).toBeInTheDocument();
    expect(screen.getByText('My Mac')).toBeInTheDocument();
  });

  it('lets initiator select a discovered device, paste a 4-digit PIN, and submit pairing', async () => {
    const pairSpy = vi.fn().mockResolvedValue(true);
    const startDiscoverySpy = vi.fn().mockResolvedValue(undefined);
    const stopDiscoverySpy = vi.fn().mockResolvedValue(undefined);
    useSyncStore.setState({
      modalStep: 'connect-peer',
      discoveredPeers: [
        {
          deviceId: 'peer-win',
          deviceName: 'Office PC',
          platform: 'windows',
          appVersion: '8.0.0',
          addr: '192.168.1.88',
          port: 47821,
        },
      ],
      pairWithPeer: pairSpy,
      startDiscovery: startDiscoverySpy,
      stopDiscovery: stopDiscoverySpy,
    });

    renderModal();
    expect(startDiscoverySpy).toHaveBeenCalled();

    fireEvent.click(screen.getByRole('option', { name: /Office PC/ }));
    const inputs = screen.getAllByRole('textbox');
    fireEvent.paste(inputs[0], { clipboardData: { getData: () => '4829' } });
    fireEvent.click(screen.getByRole('button', { name: '开始配对' }));

    await waitFor(() => {
      expect(pairSpy).toHaveBeenCalledWith('192.168.1.88:47821', '4829');
    });
  });

  it('renders the 4-digit pairing code and local address for host step', () => {
    useSyncStore.setState({
      modalStep: 'show-pin',
      status: {
        ...useSyncStore.getState().status,
        activePairingHost: {
          pin: '7391',
          expiresAtMs: Date.now() + 120_000,
          remainingAttempts: 3,
          addrs: ['192.168.1.25:47821'],
        },
      },
    });

    renderModal();
    expect(screen.getByText('7')).toBeInTheDocument();
    expect(screen.getByText('3')).toBeInTheDocument();
    expect(screen.getByText('9')).toBeInTheDocument();
    expect(screen.getByText('1')).toBeInTheDocument();
    expect(screen.getByText('192.168.1.25:47821')).toBeInTheDocument();
  });

  it('renders paired overview with shared Auto/Manual mode toggle, Sync Now, and Unpair confirm', () => {
    const setModeSpy = vi.fn().mockResolvedValue(true);
    const syncSpy = vi.fn().mockResolvedValue(true);
    useSyncStore.setState({
      modalStep: 'overview',
      setMode: setModeSpy,
      triggerManualSync: syncSpy,
      status: {
        ...useSyncStore.getState().status,
        connectionState: 'online',
        mode: 'auto',
        peer: {
          deviceId: 'peer-win',
          deviceName: 'Office PC',
          platform: 'windows',
          pairedAt: '2026-12-07T08:00:00Z',
          lastSyncAt: '2026-12-07T09:00:00Z',
        },
        lastSyncAt: '2026-12-07T09:00:00Z',
      },
    });

    renderModal();
    expect(screen.getByText('Office PC')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('radio', { name: '手动同步' }));
    expect(setModeSpy).toHaveBeenCalledWith('manual');

    fireEvent.click(screen.getByRole('button', { name: '立即同步' }));
    expect(syncSpy).toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: '解除配对' }));
    expect(screen.getByText('解除设备配对？')).toBeInTheDocument();
  });

  it('shows copyable Windows firewall PowerShell command with copy icon on pairing timeout', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });

    const command =
      'New-NetFirewallRule -DisplayName "SemiDone LAN Sync" -Direction Inbound -Protocol TCP -LocalPort 47821 -Action Allow';
    useSyncStore.setState({
      modalStep: 'connect-peer',
      inlineFeedback: {
        text: '连接超时：请确认对方已开启同步且在同一局域网；若对方为 Windows，请允许防火墙放行或改由 Windows 端发起连接',
        tone: 'error',
        command,
      },
    });

    renderModal();
    expect(screen.getByText(command)).toBeInTheDocument();
    const copyBtn = screen.getByRole('button', { name: '点击复制放行命令' });
    expect(copyBtn).toHaveAttribute('title', '点击复制放行命令');
    fireEvent.click(copyBtn);

    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith(command);
      expect(screen.getByRole('button', { name: '已复制放行命令' })).toBeInTheDocument();
    });
  });
});
