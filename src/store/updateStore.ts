import { create } from 'zustand';
import { getVersion } from '@tauri-apps/api/app';
import { isTauri } from '@tauri-apps/api/core';
import { APP_VERSION } from '../data/release';
import { isAppStore } from '../platform/distribution';
import {
  checkForGithubUpdate,
  readCachedUpdateCheck,
  writeCachedUpdateCheck,
  type UpdateCheckResult,
} from '../services/githubUpdateService';
import { toLocalDateKey } from '../utils/dueDate';

export type UpdateChecker = (version: string) => Promise<UpdateCheckResult>;

interface UpdateStoreState {
  result: UpdateCheckResult | null;
  hasUpdate: boolean;
  isChecking: boolean;
  error: { cause: unknown } | null;
  lastCheckedDate: string | null;
  checkOnStartup: (
    version?: string,
    checker?: UpdateChecker,
    now?: Date,
  ) => Promise<UpdateCheckResult | null>;
  checkNow: (
    version?: string,
    checker?: UpdateChecker,
    now?: Date,
  ) => Promise<UpdateCheckResult | null>;
  reset: () => void;
}

let pendingCheck: { version: string; promise: Promise<UpdateCheckResult> } | null = null;

async function resolveCurrentAppVersion(explicitVersion?: string): Promise<string> {
  if (explicitVersion && explicitVersion.trim()) {
    return explicitVersion.trim();
  }
  try {
    if (isTauri()) {
      return await getVersion();
    }
  } catch (error) {
    console.warn('Failed to resolve app version for update check:', error);
  }
  return APP_VERSION;
}

export const useUpdateStore = create<UpdateStoreState>((set) => {
  function runCheck(version: string, checker: UpdateChecker, now: Date) {
    const promise = Promise.resolve().then(() => checker(version));
    const request = { version, promise };
    pendingCheck = request;
    set({ isChecking: true, error: null });

    void promise.then(result => {
      if (pendingCheck !== request) return;
      pendingCheck = null;
      writeCachedUpdateCheck(version, result, now);
      set({
        result,
        hasUpdate: result.status === 'available',
        lastCheckedDate: toLocalDateKey(now),
        isChecking: false,
        error: null,
      });
    }, cause => {
      if (pendingCheck !== request) return;
      pendingCheck = null;
      set({ isChecking: false, error: { cause } });
    });
    return promise;
  }

  return {
    result: null,
    hasUpdate: false,
    isChecking: false,
    error: null,
    lastCheckedDate: null,

    checkOnStartup: async (version?: string, checker?: UpdateChecker, now: Date = new Date()) => {
      if (isAppStore) return null;
      const targetVersion = await resolveCurrentAppVersion(version);
      if (!targetVersion || targetVersion === 'N/A') return null;

      if (pendingCheck?.version === targetVersion) return pendingCheck.promise.catch(() => null);
      const cached = readCachedUpdateCheck(targetVersion, now);
      if (cached && !pendingCheck) {
        set({
          result: cached.result,
          hasUpdate: cached.result.status === 'available',
          lastCheckedDate: cached.dateKey,
          isChecking: false,
          error: null,
        });
        return cached.result;
      }

      return runCheck(targetVersion, checker ?? checkForGithubUpdate, now).catch(() => null);
    },

    checkNow: async (version?: string, checker?: UpdateChecker, now: Date = new Date()) => {
      if (isAppStore) return null;
      const targetVersion = await resolveCurrentAppVersion(version);
      if (!targetVersion || targetVersion === 'N/A') return null;

      return runCheck(targetVersion, checker ?? checkForGithubUpdate, now);
    },

    reset: () => {
      pendingCheck = null;
      set({
        result: null,
        hasUpdate: false,
        isChecking: false,
        error: null,
        lastCheckedDate: null,
      });
    },
  };
});
