import { formatReleaseMonth, useI18n } from '../i18n';
import { useEffect, useRef, useState } from 'react';
import { Sparkles, X, ListTodo, Minimize2, Timer, Palette } from '../ui/icons';
import { APP_VERSION, RELEASE_MONTH } from '../data/release';
import { useDialogMotion } from '../ui/useDialogMotion';
import { Surface } from '../ui/Surface';
import { useDraggableDialog } from '../ui/useDraggableDialog';
import { useSettingsStore } from '../store/settingsStore';

const WELCOME_STORAGE_KEY = `welcome_shown_${APP_VERSION}`;
const FEATURE_ICONS = [ListTodo, Minimize2, Timer, Palette] as const;
const FEATURE_NUMBERS = [0, 1, 2, 3] as const;

export default function StartupTip() {
  const { resolvedLanguage, t } = useI18n();
  const [show, setShow] = useState(false);
  const [dontShowAgain, setDontShowAgain] = useState(false);
  const primaryActionRef = useRef<HTMLButtonElement>(null);
  const zenWindow = useSettingsStore(state => state.settings.zenMode?.enabled === true
    && state.settings.zenMode.active && state.settings.collapseMode === 'expanded');
  const { root, present } = useDialogMotion(show, !zenWindow);
  const drag = useDraggableDialog(present, { focusable: false });

  useEffect(() => {
    if (localStorage.getItem(WELCOME_STORAGE_KEY)) return;
    const timer = window.setTimeout(() => setShow(true), 800);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!show || !present) return;
    primaryActionRef.current?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setShow(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [show, present]);

  const handleClose = () => {
    if (dontShowAgain) localStorage.setItem(WELCOME_STORAGE_KEY, 'true');
    setShow(false);
  };
  if (!present) return null;

  return (
    <div ref={root} data-no-overlay className="welcome-dialog-overlay fixed inset-0 z-50 flex items-center justify-center p-3">
      <Surface role="dialog" elementRef={drag.surface} htmlRole="dialog"
        aria-modal="true" aria-labelledby="welcome-dialog-title" aria-describedby="welcome-dialog-intro"
        data-glass-layout="unified"
        className="welcome-dialog liquid-glass-modal-surface release-dialog"
      >
        <button type="button" onClick={() => setShow(false)} aria-label={t('startupTip.dismissAriaLabel')} className="welcome-dialog-dismiss release-dismiss">
          <X size={17} />
        </button>
        <header {...drag.handle} aria-label={t('startupTip.dragAriaLabel')} className="dialog-drag-handle welcome-dialog-header release-header">
          <div className="welcome-dialog-icon release-mark"><Sparkles size={22} /></div>
          <div>
            <h2 id="welcome-dialog-title">{t('startupTip.welcomeTitle')}</h2>
            <p>V{APP_VERSION} · {formatReleaseMonth(RELEASE_MONTH, resolvedLanguage)}</p>
          </div>
        </header>
        <main className="welcome-dialog-body release-body">
          <section className="release-intro" aria-labelledby="welcome-release-highlights">
            <span className="release-eyebrow">{t('startupTip.whatsNew', { version: APP_VERSION })}</span>
            <h3 id="welcome-release-highlights">{t('startupTip.headline')}</h3>
            <p id="welcome-dialog-intro">{t('startupTip.intro')}</p>
            <div className="release-orbit" aria-hidden="true"><span /><span /><span /></div>
          </section>
          <ul className="release-features" aria-label={t('startupTip.highlightsAriaLabel')}>
            {FEATURE_NUMBERS.map((index) => {
              const Icon = FEATURE_ICONS[index];
              return <li key={index}>
                <span className="release-feature-icon" aria-hidden="true"><Icon size={19} /></span>
                <div><h4>{t(`startupTip.feature${index}.title`)}</h4><p>{t(`startupTip.feature${index}.description`)}</p></div>
              </li>;
            })}
          </ul>
          <aside className="release-note" aria-label={t('startupTip.noteAriaLabel')}>
            <strong>{t('startupTip.noteTitle')}</strong>
            <p>{t('startupTip.noteBody')}</p>
          </aside>
        </main>
        <footer className="welcome-dialog-footer release-footer">
          <label>
            <input type="checkbox" checked={dontShowAgain} onChange={event => setDontShowAgain(event.target.checked)} />
            <span>{t('startupTip.dontShowAgain')}</span>
          </label>
          <button ref={primaryActionRef} type="button" onClick={handleClose}>{t('startupTip.getStarted')}</button>
        </footer>
      </Surface>
    </div>
  );
}
