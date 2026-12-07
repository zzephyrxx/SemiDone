import { useEffect, useId, useRef, useState, type ClipboardEvent, type KeyboardEvent } from 'react';
import { formatLocalizedDateTime, useI18n } from '../../i18n';
import { Overlay } from '../../ui/Overlay';
import { GlassButton } from '../../ui/GlassButton';
import ConfirmDialog from '../ConfirmDialog';
import {
  ArrowLeft,
  Check,
  ChevronRight,
  Clipboard,
  Cloud,
  Edit3,
  QrCode,
  RefreshCw,
  RotateCcw,
  Search,
  X,
} from '../../ui/icons';
import { useSyncStore } from '../../store/syncStore';
import type { SyncConnectionState } from '../../types';

function formatCountdown(msRemaining: number): string {
  const totalSec = Math.max(0, Math.ceil(msRemaining / 1000));
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

function platformLabel(platform: string): string {
  if (platform === 'macos') return 'macOS';
  if (platform === 'windows') return 'Windows';
  if (platform === 'linux') return 'Linux';
  return 'Desktop';
}

function statusDotClass(state: SyncConnectionState): string {
  switch (state) {
    case 'online':
    case 'listening':
      return 'sync-status-dot--online';
    case 'syncing':
    case 'connecting':
      return 'sync-status-dot--busy';
    default:
      return 'sync-status-dot--offline';
  }
}

export default function SyncModal() {
  const { resolvedLanguage, t } = useI18n();
  const titleId = useId();
  const {
    status,
    discoveredPeers,
    busy,
    pairingBusy,
    isModalOpen,
    modalStep,
    inlineFeedback,
    closeModal,
    setModalStep,
    clearInlineFeedback,
    setMode,
    setDeviceName,
    startPairingHost,
    cancelPairingHost,
    startDiscovery,
    stopDiscovery,
    pairWithPeer,
    triggerManualSync,
    unpairPeer,
  } = useSyncStore();

  const [selectedAddr, setSelectedAddr] = useState('');
  const [manualAddr, setManualAddr] = useState('');
  const [pinDigits, setPinDigits] = useState<string[]>(['', '', '', '']);
  const pinRefs = useRef<Array<HTMLInputElement | null>>([]);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [copiedAddr, setCopiedAddr] = useState(false);
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState('');
  const [showUnpairConfirm, setShowUnpairConfirm] = useState(false);

  // Start/stop mDNS discovery strictly while on the connect-peer step
  useEffect(() => {
    if (isModalOpen && modalStep === 'connect-peer') {
      void startDiscovery();
      return () => {
        void stopDiscovery();
      };
    }
  }, [isModalOpen, modalStep, startDiscovery, stopDiscovery]);

  // Countdown tick strictly while showing an active pairing code
  useEffect(() => {
    if (!isModalOpen || modalStep !== 'show-pin' || !status.activePairingHost) {
      return;
    }
    setNowMs(Date.now());
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [isModalOpen, modalStep, status.activePairingHost]);

  // Reset transient inputs when modal opens or step changes
  useEffect(() => {
    if (!isModalOpen) {
      setPinDigits(['', '', '', '']);
      setSelectedAddr('');
      setManualAddr('');
      setEditingName(false);
      setShowUnpairConfirm(false);
    }
  }, [isModalOpen]);

  const activeAddr = manualAddr.trim() || selectedAddr;
  const fullPin = pinDigits.join('');
  const canSubmitPair = Boolean(activeAddr && fullPin.length === 4 && !pairingBusy);

  const handleDigitChange = (index: number, raw: string) => {
    if (inlineFeedback) clearInlineFeedback();
    const clean = raw.replace(/\D/g, '');
    if (!clean) {
      const next = [...pinDigits];
      next[index] = '';
      setPinDigits(next);
      return;
    }
    if (clean.length > 1) {
      const next = [...pinDigits];
      for (let i = 0; i < 4 && i < clean.length; i += 1) {
        next[i] = clean[i];
      }
      setPinDigits(next);
      pinRefs.current[Math.min(3, clean.length - 1)]?.focus();
      return;
    }
    const next = [...pinDigits];
    next[index] = clean;
    setPinDigits(next);
    if (index < 3) {
      pinRefs.current[index + 1]?.focus();
    }
  };

  const handleDigitKeyDown = (index: number, event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Backspace' && !pinDigits[index] && index > 0) {
      pinRefs.current[index - 1]?.focus();
    } else if (event.key === 'ArrowLeft' && index > 0) {
      pinRefs.current[index - 1]?.focus();
    } else if (event.key === 'ArrowRight' && index < 3) {
      pinRefs.current[index + 1]?.focus();
    } else if (event.key === 'Enter' && canSubmitPair) {
      void handlePairSubmit();
    }
  };

  const handleDigitPaste = (event: ClipboardEvent<HTMLInputElement>) => {
    const pasted = event.clipboardData.getData('text').replace(/\D/g, '').slice(0, 4);
    if (!pasted) return;
    event.preventDefault();
    const next = ['', '', '', ''];
    for (let i = 0; i < pasted.length; i += 1) {
      next[i] = pasted[i];
    }
    setPinDigits(next);
    pinRefs.current[Math.min(3, pasted.length - 1)]?.focus();
  };

  const handlePairSubmit = async () => {
    if (!canSubmitPair) return;
    const ok = await pairWithPeer(activeAddr, fullPin);
    if (!ok) {
      setPinDigits(['', '', '', '']);
      pinRefs.current[0]?.focus();
    }
  };

  const handleEnterHostStep = async () => {
    setModalStep('show-pin');
    await startPairingHost();
  };

  const handleBackFromHost = async () => {
    await cancelPairingHost();
    setModalStep('choose-role');
  };

  const handleCopyLocalAddr = async (addr: string) => {
    try {
      await navigator.clipboard.writeText(addr);
      setCopiedAddr(true);
      window.setTimeout(() => setCopiedAddr(false), 1800);
    } catch {
      // Clipboard unavailable; address remains selectable inline.
    }
  };

  const handleCopyCommand = async (command: string) => {
    try {
      await navigator.clipboard.writeText(command);
      setCopiedCmd(true);
      window.setTimeout(() => setCopiedCmd(false), 1800);
    } catch {
      // Clipboard unavailable; command remains selectable inline.
    }
  };

  const handleSaveDeviceName = async () => {
    const trimmed = nameDraft.trim();
    if (!trimmed) return;
    const ok = await setDeviceName(trimmed);
    if (ok) {
      setEditingName(false);
    }
  };

  const host = status.activePairingHost;
  const hostRemainingMs = host ? Math.max(0, host.expiresAtMs - nowMs) : 0;
  const hostExpired = Boolean(host && hostRemainingMs === 0);
  const primaryAddr = host?.addrs[0] ?? status.localAddrs[0] ?? '';

  const headerTitle =
    modalStep === 'connect-peer'
      ? t('sync.connect.title')
      : modalStep === 'show-pin'
        ? t('sync.host.title')
        : status.peer
          ? t('sync.modalTitle')
          : t('sync.step.chooseTitle');

  const showBack = modalStep === 'connect-peer' || modalStep === 'show-pin';
  const lastSyncFormatted = status.lastSyncAt
    ? t('sync.overview.lastSync', {
        time: formatLocalizedDateTime(new Date(status.lastSyncAt), resolvedLanguage),
      })
    : t('sync.overview.neverSynced');

  return (
    <>
      <Overlay
        open={isModalOpen}
        onClose={closeModal}
        ariaLabelledBy={titleId}
        dialogClassName="ui-overlay-dialog--sync"
      >
        <div className="sync-dialog">
          <div className="sync-dialog-header">
            {showBack && (
              <button
                type="button"
                className="sync-icon-btn"
                aria-label={t('common.back')}
                title={t('common.back')}
                onClick={() => {
                  if (modalStep === 'show-pin') {
                    void handleBackFromHost();
                  } else {
                    setModalStep('choose-role');
                  }
                }}
              >
                <ArrowLeft size={16} aria-hidden="true" />
              </button>
            )}
            <h2 id={titleId}>{headerTitle}</h2>
            {modalStep === 'connect-peer' && (
              <button
                type="button"
                className="sync-icon-btn"
                aria-label={t('sync.connect.refresh')}
                title={t('sync.connect.refresh')}
                onClick={() => void startDiscovery()}
              >
                <RefreshCw size={15} aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              className="sync-icon-btn"
              aria-label={t('common.close')}
              title={t('common.close')}
              onClick={closeModal}
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>

          {inlineFeedback && (
            <div
              role="status"
              aria-live="polite"
              className={`sync-inline-feedback sync-inline-feedback--${inlineFeedback.tone}`}
            >
              <p>{inlineFeedback.text}</p>
              {inlineFeedback.command && (
                <div className="sync-command-box">
                  <span className="sync-command-hint">{t('sync.connect.firewallCommandHint')}</span>
                  <div className="sync-command-row">
                    <code className="sync-command-code">{inlineFeedback.command}</code>
                    <button
                      type="button"
                      className="sync-icon-btn sync-command-copy"
                      aria-label={copiedCmd ? t('sync.connect.commandCopied') : t('sync.connect.copyCommandAria')}
                      title={copiedCmd ? t('sync.connect.commandCopied') : t('sync.connect.copyCommandAria')}
                      onClick={() => void handleCopyCommand(inlineFeedback.command!)}
                    >
                      {copiedCmd ? <Check size={14} className="text-emerald-500" /> : <Clipboard size={14} />}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Step 1: Choose pairing role (when unpaired) */}
          {!status.peer && modalStep === 'choose-role' && (
            <div className="sync-step-body">
              <button
                type="button"
                className="sync-role-row"
                onClick={() => setModalStep('connect-peer')}
              >
                <span className="sync-role-icon text-sky-600 dark:text-sky-400">
                  <Search size={18} />
                </span>
                <span className="sync-role-text">
                  <strong>{t('sync.step.connectPeer')}</strong>
                  <span>{t('sync.step.connectPeerHint')}</span>
                </span>
                <ChevronRight size={16} className="text-muted-foreground" />
              </button>

              <button
                type="button"
                className="sync-role-row"
                onClick={() => void handleEnterHostStep()}
              >
                <span className="sync-role-icon text-emerald-600 dark:text-emerald-400">
                  <QrCode size={18} />
                </span>
                <span className="sync-role-text">
                  <strong>{t('sync.step.hostPeer')}</strong>
                  <span>{t('sync.step.hostPeerHint')}</span>
                </span>
                <ChevronRight size={16} className="text-muted-foreground" />
              </button>

              <div className="sync-footer-meta">
                <span>{t('sync.overview.deviceNameLabel')}</span>
                <strong>{status.deviceName || platformLabel(status.platform)}</strong>
              </div>
            </div>
          )}

          {/* Step 2A: Initiator discovers peer & enters 4-digit PIN */}
          {!status.peer && modalStep === 'connect-peer' && (
            <div className="sync-step-body">
              <div className="sync-peer-list" role="listbox" aria-label={t('sync.connect.title')}>
                {discoveredPeers.length === 0 ? (
                  <div className="sync-peer-empty">
                    <span>{t('sync.connect.empty')}</span>
                    <small>{t('sync.connect.scanning')}</small>
                  </div>
                ) : (
                  discoveredPeers.map((peer) => {
                    const addr = `${peer.addr}:${peer.port}`;
                    const selected = !manualAddr.trim() && selectedAddr === addr;
                    return (
                      <button
                        key={peer.deviceId}
                        type="button"
                        role="option"
                        aria-selected={selected}
                        className={`sync-peer-option ${selected ? 'is-selected' : ''}`}
                        onClick={() => {
                          setManualAddr('');
                          setSelectedAddr(addr);
                          pinRefs.current[0]?.focus();
                        }}
                      >
                        <span className="sync-peer-option-main">
                          <strong>{peer.deviceName}</strong>
                          <small>
                            {platformLabel(peer.platform)} · {peer.addr}
                          </small>
                        </span>
                        {selected && <Check size={15} className="text-primary" />}
                      </button>
                    );
                  })
                )}
              </div>

              <div className="sync-pin-section">
                <label className="sync-section-label">{t('sync.connect.pinLabel')}</label>
                <div className="sync-pin-inputs" role="group" aria-label={t('sync.connect.pinAria')}>
                  {pinDigits.map((digit, index) => (
                    <input
                      key={index}
                      ref={(el) => {
                        pinRefs.current[index] = el;
                      }}
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={4}
                      value={digit}
                      aria-label={`${t('sync.connect.pinLabel')} ${index + 1}`}
                      className="sync-pin-box"
                      onChange={(e) => handleDigitChange(index, e.target.value)}
                      onKeyDown={(e) => handleDigitKeyDown(index, e)}
                      onPaste={handleDigitPaste}
                    />
                  ))}
                </div>
              </div>

              <details className="sync-manual-fallback">
                <summary>{t('sync.connect.manualToggle')}</summary>
                <div className="sync-manual-fallback-body">
                  <input
                    type="text"
                    value={manualAddr}
                    onChange={(e) => setManualAddr(e.target.value)}
                    placeholder={t('sync.connect.manualPlaceholder')}
                    className="sync-text-input"
                  />
                  <p className="sync-manual-hint">{t('sync.connect.manualHint')}</p>
                </div>
              </details>

              <div className="sync-actions-row">
                <button
                  type="button"
                  disabled={!canSubmitPair}
                  onClick={() => void handlePairSubmit()}
                  className="sync-primary-btn"
                >
                  {pairingBusy ? t('sync.connect.pairing') : t('sync.connect.submit')}
                </button>
              </div>
            </div>
          )}

          {/* Step 2B: Responder displays 4-digit PIN + 3-minute countdown */}
          {!status.peer && modalStep === 'show-pin' && (
            <div className="sync-step-body sync-host-body">
              <div className="sync-pin-display" aria-live="polite">
                {(host?.pin ?? '----').split('').map((char, idx) => (
                  <span key={idx} className={`sync-pin-digit ${hostExpired ? 'is-expired' : ''}`}>
                    {char}
                  </span>
                ))}
              </div>

              <div className="sync-host-meta">
                <span>
                  {!host || hostExpired
                    ? t('sync.host.expired')
                    : t('sync.host.expiresIn', { time: formatCountdown(hostRemainingMs) })}
                </span>
                {host && !hostExpired && host.remainingAttempts < 3 && (
                  <span className="text-amber-600 dark:text-amber-400">
                    {t('sync.host.attemptsLeft', { count: host.remainingAttempts })}
                  </span>
                )}
              </div>

              {primaryAddr && (
                <div className="sync-local-addr-row">
                  <span>{t('sync.host.localAddr')}</span>
                  <code>{primaryAddr}</code>
                  <button
                    type="button"
                    className="sync-icon-btn"
                    aria-label={t('sync.host.copyAria')}
                    title={t('sync.host.copyAria')}
                    onClick={() => void handleCopyLocalAddr(primaryAddr)}
                  >
                    {copiedAddr ? <Check size={14} className="text-emerald-500" /> : <Clipboard size={14} />}
                  </button>
                </div>
              )}

              <div className="sync-actions-row">
                <GlassButton
                  type="button"
                  disabled={pairingBusy}
                  onClick={() => void startPairingHost()}
                  className="inline-flex items-center justify-center gap-1.5 font-medium text-primary"
                >
                  <RotateCcw size={14} />
                  <span>{t('sync.host.regenerate')}</span>
                </GlassButton>
              </div>
            </div>
          )}

          {/* Paired Management Overview (1-to-1 clean flat layout) */}
          {status.peer && (
            <div className="sync-step-body">
              <div className="sync-paired-header">
                <div className="sync-paired-identity">
                  <span className="sync-paired-icon text-sky-600 dark:text-sky-400">
                    <Cloud size={18} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <strong className="truncate">{status.peer.deviceName}</strong>
                      <span className="sync-platform-pill">{platformLabel(status.peer.platform)}</span>
                    </div>
                    <div className="sync-paired-sub">
                      <span className={`sync-status-dot ${statusDotClass(status.connectionState)}`} />
                      <span>{t(`sync.status.${status.connectionState}`)}</span>
                      <span>·</span>
                      <span>{lastSyncFormatted}</span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="sync-setting-row">
                <span className="sync-setting-label">{t('sync.overview.modeLabel')}</span>
                <div className="sync-mode-segmented" role="radiogroup" aria-label={t('sync.overview.modeLabel')}>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={status.mode === 'auto'}
                    disabled={busy}
                    className={status.mode === 'auto' ? 'is-active' : ''}
                    onClick={() => void setMode('auto')}
                  >
                    {t('sync.overview.modeAuto')}
                  </button>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={status.mode === 'manual'}
                    disabled={busy}
                    className={status.mode === 'manual' ? 'is-active' : ''}
                    onClick={() => void setMode('manual')}
                  >
                    {t('sync.overview.modeManual')}
                  </button>
                </div>
              </div>

              <div className="sync-setting-row">
                <span className="sync-setting-label">{t('sync.overview.deviceNameLabel')}</span>
                {editingName ? (
                  <div className="sync-name-editor">
                    <input
                      type="text"
                      value={nameDraft}
                      maxLength={40}
                      onChange={(e) => setNameDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') void handleSaveDeviceName();
                        if (e.key === 'Escape') setEditingName(false);
                      }}
                      className="sync-text-input sync-text-input--compact"
                      autoFocus
                    />
                    <button
                      type="button"
                      onClick={() => void handleSaveDeviceName()}
                      className="sync-inline-link text-primary"
                    >
                      {t('sync.overview.deviceNameSave')}
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="sync-name-display"
                    onClick={() => {
                      setNameDraft(status.deviceName);
                      setEditingName(true);
                    }}
                  >
                    <span>{status.deviceName}</span>
                    <Edit3 size={13} className="text-muted-foreground" />
                  </button>
                )}
              </div>

              <div className="sync-overview-actions">
                <button
                  type="button"
                  disabled={status.isSyncing}
                  onClick={() => void triggerManualSync()}
                  className="sync-primary-btn"
                >
                  <RefreshCw size={14} className={status.isSyncing ? 'animate-spin' : ''} />
                  <span>{status.isSyncing ? t('sync.overview.syncing') : t('sync.overview.syncNow')}</span>
                </button>
                <GlassButton
                  type="button"
                  disabled={busy}
                  onClick={() => setShowUnpairConfirm(true)}
                  className="inline-flex items-center justify-center font-medium text-destructive hover:text-destructive/80"
                >
                  {t('sync.overview.unpair')}
                </GlassButton>
              </div>
            </div>
          )}
        </div>
      </Overlay>

      <ConfirmDialog
        isOpen={showUnpairConfirm && Boolean(status.peer)}
        title={t('sync.overview.unpairConfirmTitle')}
        description={t('sync.overview.unpairConfirmMessage', {
          device: status.peer?.deviceName ?? '',
        })}
        onClose={() => setShowUnpairConfirm(false)}
        actions={[
          {
            label: t('common.cancel'),
            variant: 'secondary',
            onClick: () => setShowUnpairConfirm(false),
          },
          {
            label: t('sync.overview.unpair'),
            variant: 'danger',
            onClick: () => {
              setShowUnpairConfirm(false);
              if (status.peer) {
                void unpairPeer(status.peer.deviceId);
              }
            },
          },
        ]}
      />
    </>
  );
}
