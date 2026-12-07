/** WebKit reports MacIntel on Apple silicon too; this detects OS, not CPU. */
export const isMacOS = typeof navigator !== 'undefined' && /Mac/.test(navigator.platform);
export const isWindows =
  typeof navigator !== 'undefined' &&
  (/Win/.test(navigator.platform) || /Windows/i.test(navigator.userAgent));
export const platformTag: 'macos' | 'windows' | 'other' = isMacOS
  ? 'macos'
  : isWindows
    ? 'windows'
    : 'other';

export const FULL_WINDOW_SIZE = { width: 550, height: isMacOS ? 800 : 1000 };
export const FULL_WINDOW_MINIMUM = { width: 400, height: isMacOS ? 500 : 700 };
