export const APP_VERSION = '7.0.0';
export const RELEASE_MONTH = '2026.11';
export const RELEASE_FEATURES = ([0, 1, 2, 3] as const).map((index) => ({
  title: `startupTip.feature${index}.title` as const,
  description: `startupTip.feature${index}.description` as const,
}));
