export const APP_VERSION = '8.0.0';
export const RELEASE_MONTH = '2026.12';

export const RELEASE_NEW_FEATURES = ([0, 1, 2, 3] as const).map((index) => ({
  title: `startupTip.feature${index}.title` as const,
  description: `startupTip.feature${index}.description` as const,
}));

export const RELEASE_IMPROVEMENTS = ([0, 1, 2, 3] as const).map((index) => ({
  title: `startupTip.improve${index}.title` as const,
  description: `startupTip.improve${index}.description` as const,
}));

export const RELEASE_FIXES = ([0, 1, 2] as const).map((index) => ({
  title: `startupTip.fix${index}.title` as const,
  description: `startupTip.fix${index}.description` as const,
}));

/** Kept as alias for the primary highlight list. */
export const RELEASE_FEATURES = RELEASE_NEW_FEATURES;
