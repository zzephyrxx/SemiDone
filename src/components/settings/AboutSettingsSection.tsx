import { formatReleaseMonth, useI18n } from '../../i18n';
import { isAppStore, privacyPolicyUrl } from '../../platform/distribution';
import { openExternalUrl } from '../../utils/openExternalUrl';
import { toast } from 'sonner';
import { APP_VERSION, RELEASE_MONTH } from '../../data/release';
import { GlassButton } from '../../ui/GlassButton';
import { Surface } from '../../ui/Surface';
import { ExternalLink, Heart, Info, QrCode, X } from '../../ui/icons';
import { useRef, useState, type ReactNode } from 'react';
import VersionUpdateBadge, { type CheckForUpdate, type OpenRelease } from './VersionUpdateBadge';
import { Overlay } from '../../ui/Overlay';
import { useDraggableDialog } from '../../ui/useDraggableDialog';
import ConfirmDialog from '../ConfirmDialog';

export const OFFICIAL_WEBSITE_URL = 'https://semidone.zephyrxx.top';
export const HIDE_MORE_CONTENT_VERSION_KEY = 'semidone-hide-more-content-version';

interface AboutSettingsSectionProps {
  appVersion: string;
  checkForUpdate?: CheckForUpdate;
  openRelease?: OpenRelease;
}

function readHiddenMoreContentVersion(): string | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    return localStorage.getItem(HIDE_MORE_CONTENT_VERSION_KEY);
  } catch {
    return null;
  }
}

function writeHiddenMoreContentVersion(version: string): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(HIDE_MORE_CONTENT_VERSION_KEY, version);
  } catch {
    // Ignore storage failures.
  }
}

function AboutRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-h-[44px] items-center gap-3 px-1 py-2">
      <span className="w-16 shrink-0 text-xs text-muted-foreground">{label}</span>
      <div className="flex min-w-0 flex-1 items-center justify-between gap-2 text-xs font-medium text-foreground">
        {children}
      </div>
    </div>
  );
}

export default function AboutSettingsSection({
  appVersion,
  checkForUpdate,
  openRelease,
}: AboutSettingsSectionProps) {
  const { resolvedLanguage, t } = useI18n();
  const [showPrivacy, setShowPrivacy] = useState(false);
  const privacyButton = useRef<HTMLButtonElement>(null);
  const [showDonation, setShowDonation] = useState(false);
  const donationButton = useRef<HTMLButtonElement>(null);
  const [showHideMoreConfirm, setShowHideMoreConfirm] = useState(false);
  const closeMoreButton = useRef<HTMLButtonElement>(null);
  const [hiddenMoreVersion, setHiddenMoreVersion] = useState<string | null>(() =>
    readHiddenMoreContentVersion(),
  );
  const drag = useDraggableDialog(showDonation);

  const effectiveVersion = (appVersion || APP_VERSION).trim();
  const displayVersion = effectiveVersion.startsWith('v')
    ? effectiveVersion
    : `v${effectiveVersion}`;
  const isMoreContentHidden = Boolean(
    hiddenMoreVersion && effectiveVersion && hiddenMoreVersion === effectiveVersion,
  );

  const handleConfirmHideMore = () => {
    if (effectiveVersion) {
      writeHiddenMoreContentVersion(effectiveVersion);
      setHiddenMoreVersion(effectiveVersion);
    }
    setShowHideMoreConfirm(false);
  };

  return (
    <>
      <Surface
        as="section"
        htmlRole="region"
        aria-labelledby="about-settings-title"
        className="card card-shadow rounded-2xl p-3"
      >
        <div className="mb-2 flex items-center gap-2 px-1">
          <Info className="h-4 w-4 text-amber-600 dark:text-amber-400" />
          <h2 id="about-settings-title" className="text-base font-semibold text-foreground">
            {t('settings.about.title')}
          </h2>
        </div>
        <div className="divide-y divide-border/50">
          <AboutRow label={t('settings.about.currentVersion')}>
            <span className="tabular-nums">{appVersion || t('common.loading')}</span>
            {!isAppStore && (
              <VersionUpdateBadge
                appVersion={appVersion}
                checkForUpdate={checkForUpdate}
                openRelease={openRelease}
              />
            )}
          </AboutRow>
          {!isAppStore && (
            <AboutRow label={t('settings.about.author')}>
              <span>{t('settings.about.authorName')}</span>
              <GlassButton
                type="button"
                buttonRef={donationButton}
                aria-haspopup="dialog"
                onClick={() => setShowDonation(true)}
                className="inline-flex items-center gap-1.5"
              >
                <Heart className="h-3.5 w-3.5" />
                {t('settings.about.tipBtn')}
              </GlassButton>
            </AboutRow>
          )}
          {!isAppStore && (
            <AboutRow label={t('settings.about.website')}>
              <a
                onClick={event => {
                  event.preventDefault();
                  void openExternalUrl(OFFICIAL_WEBSITE_URL).catch(() =>
                    toast.error(t('settings.about.openWebsiteFailed')),
                  );
                }}
                href={OFFICIAL_WEBSITE_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-w-0 items-center gap-1 text-primary hover:underline"
              >
                <span className="truncate">semidone.zephyrxx.top</span>
                <ExternalLink className="h-3.5 w-3.5 shrink-0" />
              </a>
            </AboutRow>
          )}
          <AboutRow label={t('settings.about.privacy')}>
            <button
              type="button"
              ref={privacyButton}
              onClick={() => setShowPrivacy(true)}
              aria-haspopup="dialog"
              className="inline-flex items-center gap-1 text-primary underline underline-offset-4 decoration-primary/60 hover:decoration-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary"
            >
              {t('settings.about.privacyPolicy')}<svg
                aria-hidden="true"
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M7 17 17 7M7 7h10v10" />
              </svg>
            </button>
          </AboutRow>
          <AboutRow label={t('settings.about.updatedDate')}>
            <time dateTime={RELEASE_MONTH.replace('.', '-')} className="tabular-nums text-muted-foreground">
              {formatReleaseMonth(RELEASE_MONTH, resolvedLanguage)}
            </time>
          </AboutRow>
        </div>
      </Surface>

      {!isAppStore && !isMoreContentHidden && (
        <Surface
          as="section"
          htmlRole="region"
          aria-labelledby="more-content-title"
          className="more-content-card card card-shadow relative rounded-2xl p-3"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <QrCode className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              <h2 id="more-content-title" className="text-sm font-semibold text-foreground">
                {t('settings.about.moreTitle')}
              </h2>
            </div>
            <button
              type="button"
              ref={closeMoreButton}
              aria-label={t('settings.about.closeMoreAria')}
              title={t('settings.about.closeMoreAria')}
              onClick={() => setShowHideMoreConfirm(true)}
              className="more-content-close inline-flex h-7 w-7 items-center justify-center rounded-full text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="community-accounts">
            <figure className="community-account">
              <img src="/gzh.jpg" alt={t('settings.about.wechatQrAlt')} className="community-qr" />
              <figcaption className="community-account-label text-xs text-foreground">
                <img
                  src="/gzhLogo.png"
                  alt={t('settings.about.wechatPlatformAlt')}
                  className="community-platform-logo community-platform-logo--wechat"
                />
                <span>{t('settings.about.wechatAccountName')}</span>
              </figcaption>
            </figure>
            <figure className="community-account">
              <img src="/xhs.jpg" alt={t('settings.about.xiaohongshuQrAlt')} className="community-qr" />
              <figcaption className="community-account-label text-xs text-foreground">
                <img
                  src="/xhs.png"
                  alt={t('settings.about.xiaohongshuPlatformAlt')}
                  className="community-platform-logo community-platform-logo--xiaohongshu"
                />
                <span>Zephyrxx</span>
              </figcaption>
            </figure>
          </div>
        </Surface>
      )}

      {!isAppStore && (
        <ConfirmDialog
          isOpen={showHideMoreConfirm}
          title={t('settings.about.hideMoreTitle')}
          description={t('settings.about.hideMoreDescription', { version: displayVersion })}
          onClose={() => setShowHideMoreConfirm(false)}
          returnFocus={closeMoreButton}
          actions={[
            {
              label: t('common.cancel'),
              variant: 'secondary',
              onClick: () => setShowHideMoreConfirm(false),
            },
            {
              label: t('settings.about.hideMoreConfirm'),
              variant: 'primary',
              onClick: handleConfirmHideMore,
            },
          ]}
        />
      )}

      {!isAppStore && (
        <Overlay
          label={t('settings.about.donationTitle')}
          open={showDonation}
          onClose={() => setShowDonation(false)}
          returnFocus={donationButton}
          dialogRef={drag.surface}
          dialogClassName="donation-dialog"
        >
          <div className="relative px-6 pb-6 pt-5 text-center">
            <button
              type="button"
              aria-label={t('settings.about.donationCloseAria')}
              onClick={() => setShowDonation(false)}
              className="dialog-close-button absolute right-3 top-3 text-muted-foreground hover:bg-accent"
            >
              <X size={18} />
            </button>
            <div
              {...drag.handle}
              data-testid="donation-dialog-drag-handle"
              aria-label={t('settings.about.donationDragAria')}
              className="cursor-grab touch-none px-5 py-1 active:cursor-grabbing"
            >
              <h2 className="text-sm font-semibold text-foreground">{t('settings.about.donationTitle')}</h2>
            </div>
            <img
              src="/wxzs.png"
              alt={t('settings.about.donationQrAlt')}
              className="mx-auto mt-5 h-[166px] w-[166px] rounded-full object-cover"
            />
            <p className="mt-5 text-xs leading-6 text-muted-foreground">
              {t('settings.about.donationMessage')}
            </p>
          </div>
        </Overlay>
      )}

      <Overlay
        label={t('settings.about.privacyPolicy')}
        open={showPrivacy}
        onClose={() => setShowPrivacy(false)}
        returnFocus={privacyButton}
      >
        <div className="space-y-3 p-5 text-sm leading-6">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold">{t('settings.about.privacyTitle')}</h2>
            <button
              type="button"
              aria-label={t('settings.about.privacyCloseAria')}
              onClick={() => setShowPrivacy(false)}
            >
              <X size={18} />
            </button>
          </div>
          <p>
            {t('settings.about.privacyP1')}
          </p>
          <p>
            {t('settings.about.privacyP2')}
          </p>
          <p>
            {isAppStore
              ? t('settings.about.privacyP3AppStore')
              : t('settings.about.privacyP3Standalone')}
          </p>
          <p>
            {t('settings.about.privacyP4')}
          </p>
          <div className="flex items-center justify-between gap-3 pt-1">
            {privacyPolicyUrl ? (
              <button
                type="button"
                className="text-primary"
                onClick={() =>
                  void openExternalUrl(privacyPolicyUrl).catch(() =>
                    toast.error(t('settings.about.openPrivacyFailed')),
                  )
                }
              >
                {t('settings.about.openPrivacyWeb')}
              </button>
            ) : (
              <span />
            )}
            <time dateTime="2026-12-05" className="text-xs text-muted-foreground tabular-nums">
              {t('settings.about.privacyUpdatedDate')}
            </time>
          </div>
        </div>
      </Overlay>
    </>
  );
}
