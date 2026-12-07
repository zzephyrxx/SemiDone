import { formatLocalizedDateTime, useI18n } from '../i18n';
import { Cloud, RefreshCw } from '../ui/icons';
import { useSyncStore } from '../store/syncStore';

type SyncDotKind = 'pending' | 'error' | null;

export default function OverviewSyncButton() {
  const { resolvedLanguage, t } = useI18n();
  const syncStatus = useSyncStore((state) => state.status);
  const cloudPillFeedback = useSyncStore((state) => state.cloudPillFeedback);
  const hasStickyIssue = useSyncStore((state) => state.hasStickyIssue);
  const triggerManualSync = useSyncStore((state) => state.triggerManualSync);

  if (!syncStatus.enabled || !syncStatus.peer) {
    return null;
  }

  const syncing = syncStatus.isSyncing || syncStatus.connectionState === 'syncing';
  const hasIssue =
    syncStatus.connectionState === 'offline' ||
    Boolean(syncStatus.lastError) ||
    hasStickyIssue;

  let label = '';
  let dot: SyncDotKind = null;
  let stateClass = 'overview-sync-cloud--idle';
  let ariaStatus = '';

  if (syncing) {
    label = t('sync.pill.syncing');
    ariaStatus = label;
    stateClass = 'overview-sync-cloud--syncing';
  } else if (cloudPillFeedback) {
    label = cloudPillFeedback.text;
    ariaStatus = label;
    stateClass = `overview-sync-cloud--${cloudPillFeedback.tone}`;
    dot = cloudPillFeedback.tone === 'success' ? null : 'error';
  } else if (hasIssue) {
    dot = 'error';
    ariaStatus =
      syncStatus.connectionState === 'offline'
        ? t('sync.pill.offline')
        : t('sync.pill.failed');
    stateClass = 'overview-sync-cloud--issue';
  } else if (syncStatus.hasPendingChanges) {
    dot = 'pending';
    ariaStatus = t('sync.pill.pending');
    stateClass = 'overview-sync-cloud--pending';
  }

  const expanded = Boolean(label);
  const tooltip = t('sync.quickTriggerTooltip', {
    device: syncStatus.peer.deviceName,
    status: t(`sync.status.${syncStatus.connectionState}`),
    lastSync: syncStatus.lastSyncAt
      ? formatLocalizedDateTime(new Date(syncStatus.lastSyncAt), resolvedLanguage)
      : t('sync.overview.neverSynced'),
  });

  return (
    <button
      type="button"
      onClick={() => void triggerManualSync()}
      disabled={syncing}
      data-expanded={expanded}
      data-dot={dot ?? 'none'}
      className={`overview-sync-cloud ${stateClass}`}
      aria-label={ariaStatus ? `${t('sync.quickTriggerAria')} (${ariaStatus})` : t('sync.quickTriggerAria')}
      title={tooltip}
    >
      <span className="overview-sync-icon-wrap">
        {syncing ? <RefreshCw size={14} className="animate-spin" /> : <Cloud size={15} />}
        {dot && <i className={`overview-sync-dot overview-sync-dot--${dot}`} aria-hidden="true" />}
      </span>
      <span className="overview-sync-label-clip" data-expanded={expanded} aria-hidden={!expanded}>
        <span className="overview-sync-label">{label}</span>
      </span>
    </button>
  );
}
