import { getResolvedLanguage, t as translate, useI18n } from '../../i18n';
import { useEffect } from 'react';
import { isTauri } from '@tauri-apps/api/core';
import { openUrl } from '@tauri-apps/plugin-opener';
import { toast } from 'sonner';
import { CheckCircle2, ChevronRight, LoaderCircle, RefreshCw, Rocket } from '../../ui/icons';
import { formatUpdateError, type UpdateCheckResult } from '../../services/githubUpdateService';
import { useUpdateStore } from '../../store/updateStore';

export type CheckForUpdate = (version: string) => Promise<UpdateCheckResult>;
export type OpenRelease = (url: string) => Promise<void>;

interface VersionUpdateBadgeProps {
  appVersion: string;
  checkForUpdate?: CheckForUpdate;
  openRelease?: OpenRelease;
}

async function openReleasePage(url: string): Promise<void> {
  if (isTauri()) {
    await openUrl(url);
    return;
  }
  window.open(url, '_blank', 'noopener,noreferrer');
}

export default function VersionUpdateBadge({
  appVersion,
  checkForUpdate,
  openRelease = openReleasePage,
}: VersionUpdateBadgeProps) {
  const { t, resolvedLanguage } = useI18n();
  const result = useUpdateStore(state => state.result);
  const failure = useUpdateStore(state => state.error);
  const error = failure ? formatUpdateError(failure.cause, resolvedLanguage) : '';
  const isChecking = useUpdateStore(state => state.isChecking);
  const checkOnStartup = useUpdateStore(state => state.checkOnStartup);
  const checkNow = useUpdateStore(state => state.checkNow);

  useEffect(() => {
    if (!appVersion || appVersion === 'N/A') return;
    void checkOnStartup(appVersion, checkForUpdate);
  }, [appVersion, checkForUpdate, checkOnStartup]);

  const handleManualCheck = async () => {
    if (!appVersion || appVersion === 'N/A' || isChecking) return;
    try {
      const next = await checkNow(appVersion, checkForUpdate);
      if (!next) return;
      if (next.status === 'available') {
        toast.info(translate('update.foundNewVersion', { version: next.latestVersion }));
      } else {
        toast.info(translate('update.alreadyLatestToast'));
      }
    } catch (checkError) {
      toast.error(formatUpdateError(checkError, getResolvedLanguage()));
    }
  };

  const disabled = isChecking || !appVersion || appVersion === 'N/A';

  return (
    <div className="inline-flex flex-wrap items-center justify-end gap-2">
      {isChecking ? (
        <span
          className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs text-muted-foreground"
          aria-label={t('update.checkingAria')}
        >
          <LoaderCircle className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" />
          {t('update.checking')}
        </span>
      ) : result?.status === 'available' ? (
        <button
          type="button"
          onClick={() => void openRelease(result.releaseUrl)}
          className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-blue-500/30 px-2.5 py-1 text-xs font-semibold text-blue-600 shadow-sm transition-colors hover:border-blue-500/60 hover:bg-blue-500/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 dark:text-blue-400"
          aria-label={t('update.availableAria', { version: result.latestVersion })}
          title={t('update.downloadTooltip')}
        >
          <Rocket className="h-3.5 w-3.5" />
          <span>{t('update.foundNewVersion', { version: result.latestVersion })}</span>
          <ChevronRight className="h-3.5 w-3.5" />
        </button>
      ) : result?.status === 'current' ? (
        <span
          className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-medium text-emerald-600 dark:text-emerald-400"
          aria-label={t('update.latestAria')}
        >
          <CheckCircle2 className="h-3.5 w-3.5" />
          {t('update.latest')}
        </span>
      ) : error ? (
        <span
          className="inline-flex items-center whitespace-nowrap text-xs text-destructive"
          title={error}
        >
          {t('update.failedShort')}
        </span>
      ) : null}

      <button
        type="button"
        disabled={disabled}
        onClick={() => void handleManualCheck()}
        className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-border px-2.5 py-1 text-xs font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:cursor-not-allowed disabled:opacity-50"
        aria-label={error ? t('update.checkBtnAriaFailed') : t('update.checkBtn')}
        title={error || t('update.manualCheckTooltip')}
      >
        <RefreshCw className={`h-3 w-3 ${isChecking ? 'animate-spin motion-reduce:animate-none' : ''}`} />
        <span>{t('update.checkBtn')}</span>
      </button>
    </div>
  );
}
