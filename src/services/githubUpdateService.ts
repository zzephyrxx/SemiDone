import { getResolvedLanguage, t, type MessageParams } from '../i18n/runtime';
import type { MessageKey } from '../i18n/zh-CN';
import type { ResolvedLanguage } from '../types';
import { isAppStore } from '../platform/distribution';
import { isTauri } from '@tauri-apps/api/core';
import { toLocalDateKey } from '../utils/dueDate';

const LATEST_RELEASE_API = 'https://api.github.com/repos/zzephyrxx/SemiDone/releases/latest';
export const SEMIDONE_RELEASES_URL = 'https://github.com/zzephyrxx/SemiDone/releases/latest';
const RELEASE_TAG_PATH = '/zzephyrxx/SemiDone/releases/tag/';
export const UPDATE_CHECK_CACHE_KEY = 'semidone-update-check-cache';

type UpdateFetcher = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

class GithubUpdateError extends Error {
  constructor(private readonly key: MessageKey, private readonly params?: MessageParams, private readonly retryAt?: Date) {
    super(t(key, retryAt ? { time: retryAt.toLocaleString(getResolvedLanguage(), { hour12: false }) } : params));
  }

  format(language: ResolvedLanguage): string {
    const params = this.retryAt ? { time: this.retryAt.toLocaleString(language, { hour12: false }) } : this.params;
    return t(this.key, params, language);
  }
}

export function formatUpdateError(error: unknown, language: ResolvedLanguage): string {
  if (error instanceof GithubUpdateError) return error.format(language);
  if (language === 'zh-CN' && error instanceof Error && error.message) return error.message;
  return t('update.checkFailed', undefined, language);
}

interface GithubReleaseResponse {
  tag_name: string;
  name: string | null;
  body: string | null;
  html_url: string;
  published_at: string | null;
}

export interface UpdateCheckResult {
  status: 'available' | 'current';
  currentVersion: string;
  latestVersion: string;
  releaseName: string;
  notes: string;
  releaseUrl: string;
  publishedAt: string | null;
}

export interface CachedUpdateCheck {
  dateKey: string;
  currentVersion: string;
  result: UpdateCheckResult;
}

export function readCachedUpdateCheck(
  currentVersion: string,
  now: Date = new Date(),
): CachedUpdateCheck | null {
  if (typeof localStorage === 'undefined') return null;
  const normalizedCurrent = normalizeVersion(currentVersion);
  if (!normalizedCurrent) return null;
  try {
    const raw = localStorage.getItem(UPDATE_CHECK_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedUpdateCheck> | null;
    if (!parsed || typeof parsed !== 'object') return null;
    if (parsed.dateKey !== toLocalDateKey(now)) return null;
    if (typeof parsed.currentVersion !== 'string') return null;
    if (normalizeVersion(parsed.currentVersion) !== normalizedCurrent) return null;
    const result = parsed.result;
    if (
      !result ||
      typeof result !== 'object' ||
      (result.status !== 'available' && result.status !== 'current') ||
      typeof result.latestVersion !== 'string' ||
      typeof result.releaseUrl !== 'string'
    ) {
      return null;
    }
    return {
      dateKey: parsed.dateKey,
      currentVersion: normalizedCurrent,
      result: {
        status: compareVersions(result.latestVersion, normalizedCurrent) > 0 ? 'available' : 'current',
        currentVersion: normalizedCurrent,
        latestVersion: result.latestVersion,
        releaseName: typeof result.releaseName === 'string' ? result.releaseName : `SemiDone ${result.latestVersion}`,
        notes: typeof result.notes === 'string' ? result.notes : '',
        releaseUrl: result.releaseUrl || SEMIDONE_RELEASES_URL,
        publishedAt: typeof result.publishedAt === 'string' ? result.publishedAt : null,
      },
    };
  } catch {
    return null;
  }
}

export function writeCachedUpdateCheck(
  currentVersion: string,
  result: UpdateCheckResult,
  now: Date = new Date(),
): void {
  if (typeof localStorage === 'undefined') return;
  try {
    const payload: CachedUpdateCheck = {
      dateKey: toLocalDateKey(now),
      currentVersion: normalizeVersion(currentVersion),
      result,
    };
    localStorage.setItem(UPDATE_CHECK_CACHE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota / privacy mode failures.
  }
}

export function clearCachedUpdateCheck(): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem(UPDATE_CHECK_CACHE_KEY);
  } catch {
    // Ignore storage errors.
  }
}

export function normalizeVersion(version: string): string {
  const trimmed = version.trim();
  return trimmed.match(/\d+(?:\.\d+){1,2}/)?.[0]
    ?? trimmed.replace(/^v/i, '').split('-')[0];
}

function numericVersion(version: string): number[] {
  return normalizeVersion(version)
    .split('.')
    .slice(0, 3)
    .map(part => Number.parseInt(part, 10) || 0);
}

export function compareVersions(left: string, right: string): number {
  const leftParts = numericVersion(left);
  const rightParts = numericVersion(right);
  const length = Math.max(leftParts.length, rightParts.length, 3);
  for (let index = 0; index < length; index += 1) {
    const difference = (leftParts[index] ?? 0) - (rightParts[index] ?? 0);
    if (difference !== 0) return difference;
  }
  return 0;
}

function resultFromRelease(
  currentVersion: string,
  release: GithubReleaseResponse,
): UpdateCheckResult {
  const normalizedCurrent = normalizeVersion(currentVersion);
  const latestVersion = normalizeVersion(release.tag_name);
  return {
    status: compareVersions(latestVersion, normalizedCurrent) > 0 ? 'available' : 'current',
    currentVersion: normalizedCurrent,
    latestVersion,
    releaseName: release.name || `SemiDone ${latestVersion}`,
    notes: release.body || '',
    releaseUrl: release.html_url || SEMIDONE_RELEASES_URL,
    publishedAt: release.published_at,
  };
}

async function nativeReleasePageFetch(
  input: RequestInfo | URL,
  init?: RequestInit,
): Promise<Response> {
  if (!isTauri()) return fetch(input, init);

  const { fetch: nativeFetch } = await import('@tauri-apps/plugin-http');
  return nativeFetch(input, { ...init, maxRedirections: 5 });
}

function releaseFromRedirectUrl(url: string): GithubReleaseResponse {
  const parsedUrl = new URL(url);
  if (parsedUrl.origin !== 'https://github.com' || !parsedUrl.pathname.startsWith(RELEASE_TAG_PATH)) {
    throw new GithubUpdateError('update.invalidRedirectUrl');
  }

  const tagName = decodeURIComponent(parsedUrl.pathname.slice(RELEASE_TAG_PATH.length));
  if (!tagName || tagName.includes('/')) {
    throw new GithubUpdateError('update.invalidTag');
  }

  return {
    tag_name: tagName,
    name: null,
    body: null,
    html_url: parsedUrl.toString(),
    published_at: null,
  };
}

async function checkReleasePageRedirect(
  currentVersion: string,
  fetcher: UpdateFetcher,
): Promise<UpdateCheckResult> {
  const response = await fetcher(SEMIDONE_RELEASES_URL, {
    method: 'HEAD',
    redirect: 'follow',
    cache: 'no-store',
  });
  if (!response.ok) {
    throw new GithubUpdateError('update.releasePageFailed', { status: response.status });
  }

  return resultFromRelease(currentVersion, releaseFromRedirectUrl(response.url));
}

function rateLimitError(response: Response): Error {
  const resetAt = Number.parseInt(response.headers.get('x-ratelimit-reset') || '', 10);
  return Number.isFinite(resetAt)
    ? new GithubUpdateError('update.rateLimitWithTime', undefined, new Date(resetAt * 1000))
    : new GithubUpdateError('update.rateLimitLater');
}

export async function checkForGithubUpdate(
  currentVersion: string,
  fetcher?: UpdateFetcher,
  releasePageFetcher: UpdateFetcher = nativeReleasePageFetch,
): Promise<UpdateCheckResult> {
  if (isAppStore) throw new GithubUpdateError('update.useAppStore');
  if (!fetcher && isTauri()) {
    return checkReleasePageRedirect(currentVersion, releasePageFetcher);
  }

  const response = await (fetcher ?? fetch)(LATEST_RELEASE_API, {
    headers: {
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
    },
    cache: 'no-store',
  });
  if (!response.ok) {
    if (response.status === 403 || response.status === 429) {
      try {
        return await checkReleasePageRedirect(currentVersion, releasePageFetcher);
      } catch {
        throw rateLimitError(response);
      }
    }
    throw new GithubUpdateError('update.apiFailed', { status: response.status });
  }

  const release = await response.json() as GithubReleaseResponse;
  return resultFromRelease(currentVersion, release);
}
