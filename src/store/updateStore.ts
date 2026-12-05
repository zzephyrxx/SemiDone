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

let inflightStartupPromise: Promise<UpdateCheckResult | null> | null = null;
let inflightStartupVersion: string | null = null;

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

export const useUpdateStore = create<UpdateStoreState>((set) => ({
  result: null,
  hasUpdate: false,
  isChecking: false,
  error: null,
  lastCheckedDate: null,

  checkOnStartup: async (version?: string, checker?: UpdateChecker, now: Date = new Date()) => {
    if (isAppStore) return null;
    const targetVersion = await resolveCurrentAppVersion(version);
    if (!targetVersion || targetVersion === 'N/A') return null;

    const cached = readCachedUpdateCheck(targetVersion, now);
    if (cached) {
      set({
        result: cached.result,
        hasUpdate: cached.result.status === 'available',
        lastCheckedDate: cached.dateKey,
        isChecking: false,
        error: null,
      });
      return cached.result;
    }

    if (!checker && inflightStartupPromise && inflightStartupVersion === targetVersion) {
      return inflightStartupPromise;
    }

    const run = (async (): Promise<UpdateCheckResult | null> => {
      set({ isChecking: true, error: null });
      try {
        const nextResult = await (checker ?? checkForGithubUpdate)(targetVersion);
        writeCachedUpdateCheck(targetVersion, nextResult, now);
        set({
          result: nextResult,
          hasUpdate: nextResult.status === 'available',
          lastCheckedDate: toLocalDateKey(now),
          isChecking: false,
          error: null,
        });
        return nextResult;
      } catch (checkError) {
        set({
          result: null,
          hasUpdate: false,
          isChecking: false,
          error: { cause: checkError },
        });
        return null;
      } finally {
        if (inflightStartupPromise === run) {
          inflightStartupPromise = null;
          inflightStartupVersion = null;
        }
      }
    })();

    if (!checker) {
      inflightStartupPromise = run;
      inflightStartupVersion = targetVersion;
    }

    return run;
  },

  checkNow: async (version?: string, checker?: UpdateChecker, now: Date = new Date()) => {
    if (isAppStore) return null;
    const targetVersion = await resolveCurrentAppVersion(version);
    if (!targetVersion || targetVersion === 'N/A') return null;

    set({ isChecking: true, error: null });
    try {
      const nextResult = await (checker ?? checkForGithubUpdate)(targetVersion);
      writeCachedUpdateCheck(targetVersion, nextResult, now);
      set({
        result: nextResult,
        hasUpdate: nextResult.status === 'available',
        lastCheckedDate: toLocalDateKey(now),
        isChecking: false,
        error: null,
      });
      return nextResult;
    } catch (checkError) {
      set({
        result: null,
        hasUpdate: false,
        isChecking: false,
        error: { cause: checkError },
      });
      throw checkError;
    }
  },

  reset: () => {
    inflightStartupPromise = null;
    inflightStartupVersion = null;
    set({
      result: null,
      hasUpdate: false,
      isChecking: false,
      error: null,
      lastCheckedDate: null,
    });
  },
}));
