import { useEffect } from 'react';
import { isTauri } from '@tauri-apps/api/core';
import { openUrl } from '@tauri-apps/plugin-opener';
import { toast } from 'sonner';
import { CheckCircle2, ChevronRight, LoaderCircle, RefreshCw, Rocket } from '../../ui/icons';
import type { UpdateCheckResult } from '../../services/githubUpdateService';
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
  const result = useUpdateStore(state => state.result);
  const error = useUpdateStore(state => state.error);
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
        toast.info(`发现新版本 ${next.latestVersion}`);
      } else {
        toast.info('当前已是最新版本');
      }
    } catch (checkError) {
      const message = checkError instanceof Error ? checkError.message : '检查更新失败';
      toast.error(message);
    }
  };

  const disabled = isChecking || !appVersion || appVersion === 'N/A';

  return (
    <div className="inline-flex flex-wrap items-center justify-end gap-2">
      {isChecking ? (
        <span
          className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs text-muted-foreground"
          aria-label="正在检查更新"
        >
          <LoaderCircle className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" />
          检查中
        </span>
      ) : result?.status === 'available' ? (
        <button
          type="button"
          onClick={() => void openRelease(result.releaseUrl)}
          className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-blue-500/30 px-2.5 py-1 text-xs font-semibold text-blue-600 shadow-sm transition-colors hover:border-blue-500/60 hover:bg-blue-500/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 dark:text-blue-400"
          aria-label={`发现新版本 ${result.latestVersion}，前往 GitHub 下载`}
          title="前往 GitHub 下载"
        >
          <Rocket className="h-3.5 w-3.5" />
          <span>发现新版本 {result.latestVersion}</span>
          <ChevronRight className="h-3.5 w-3.5" />
        </button>
      ) : result?.status === 'current' ? (
        <span
          className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-medium text-emerald-600 dark:text-emerald-400"
          aria-label="已是最新版本"
        >
          <CheckCircle2 className="h-3.5 w-3.5" />
          已是最新
        </span>
      ) : error ? (
        <span
          className="inline-flex items-center whitespace-nowrap text-xs text-destructive"
          title={error}
        >
          检查失败
        </span>
      ) : null}

      <button
        type="button"
        disabled={disabled}
        onClick={() => void handleManualCheck()}
        className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-border px-2.5 py-1 text-xs font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:cursor-not-allowed disabled:opacity-50"
        aria-label={error ? '检查更新（上次检查失败）' : '检查更新'}
        title={error || '手动检查更新'}
      >
        <RefreshCw className={`h-3 w-3 ${isChecking ? 'animate-spin motion-reduce:animate-none' : ''}`} />
        <span>检查更新</span>
      </button>
    </div>
  );
}
