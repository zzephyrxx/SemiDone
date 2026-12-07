import { useI18n } from '../i18n';
import { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Edit3,
  Globe,
  ListTodo,
  Minimize2,
  Save,
  Settings,
  SlidersHorizontal,
  Sparkles,
  Type,
  X,
} from '../ui/icons';
import {
  APP_VERSION,
  RELEASE_FIXES,
  RELEASE_IMPROVEMENTS,
  RELEASE_NEW_FEATURES,
} from '../data/release';
import { useDialogMotion } from '../ui/useDialogMotion';
import { Surface } from '../ui/Surface';
import { useDraggableDialog } from '../ui/useDraggableDialog';
import { useSettingsStore } from '../store/settingsStore';

const WELCOME_STORAGE_KEY = `welcome_shown_${APP_VERSION}`;
const NEW_FEATURE_ICONS = [ListTodo, Globe, Type, Edit3] as const;
const IMPROVEMENT_ICONS = [Settings, Minimize2, Clock, Save] as const;

export default function StartupTip() {
  const { t } = useI18n();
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
        aria-modal="true" aria-labelledby="welcome-dialog-title" aria-describedby="welcome-release-highlights"
        data-glass-layout="unified"
        className="welcome-dialog liquid-glass-modal-surface release-dialog"
      >
        <button type="button" onClick={() => setShow(false)} aria-label={t('startupTip.dismissAriaLabel')} className="welcome-dialog-dismiss release-dismiss">
          <X size={18} />
        </button>
        <header {...drag.handle} aria-label={t('startupTip.dragAriaLabel')} className="dialog-drag-handle welcome-dialog-header release-header">
          <span className="welcome-dialog-icon release-mark" aria-hidden="true"><Sparkles size={24} /></span>
          <div>
            <h2 id="welcome-dialog-title">{t('startupTip.welcomeTitle')}</h2>
            <p>V{APP_VERSION}</p>
          </div>
        </header>
        <main className="welcome-dialog-body release-body">
          <section className="release-intro" aria-labelledby="welcome-release-highlights">
            <span className="release-eyebrow">{t('startupTip.whatsNew', { version: APP_VERSION })}</span>
            <h3 id="welcome-release-highlights">{t('startupTip.headline')}</h3>
            <div className="release-orbit" aria-hidden="true"><span /><span /><span /></div>
          </section>

          <div className="release-groups" aria-label={t('startupTip.highlightsAriaLabel')}>
            <section className="release-group release-group--new" aria-labelledby="release-group-new">
              <div className="release-group-heading">
                <span className="release-group-icon" aria-hidden="true"><Sparkles size={18} /></span>
                <h4 id="release-group-new">{t('startupTip.groupNew')}</h4>
              </div>
              <ul className="release-features">
                {RELEASE_NEW_FEATURES.map((feature, index) => {
                  const Icon = NEW_FEATURE_ICONS[index];
                  return (
                    <li key={feature.title}>
                      <span className="release-feature-icon" aria-hidden="true"><Icon size={18} /></span>
                      <h5>{t(feature.title)}</h5>
                    </li>
                  );
                })}
              </ul>
            </section>

            <section className="release-group release-group--improve" aria-labelledby="release-group-improve">
              <div className="release-group-heading">
                <span className="release-group-icon" aria-hidden="true"><SlidersHorizontal size={18} /></span>
                <h4 id="release-group-improve">{t('startupTip.groupImprove')}</h4>
              </div>
              <ul className="release-features">
                {RELEASE_IMPROVEMENTS.map((item, index) => {
                  const Icon = IMPROVEMENT_ICONS[index];
                  return (
                    <li key={item.title}>
                      <span className="release-feature-icon" aria-hidden="true"><Icon size={18} /></span>
                      <h5>{t(item.title)}</h5>
                    </li>
                  );
                })}
              </ul>
            </section>

            <section className="release-group release-group--fixes" aria-labelledby="release-group-fixes">
              <div className="release-group-heading">
                <span className="release-group-icon" aria-hidden="true"><CheckCircle2 size={18} /></span>
                <h4 id="release-group-fixes">{t('startupTip.groupFixes')}</h4>
              </div>
              <ul className="release-fix-list">
                {RELEASE_FIXES.map((fix) => (
                  <li key={fix.title}>
                    <span className="release-fix-dot" aria-hidden="true" />
                    <span>{t(fix.title)}</span>
                  </li>
                ))}
                <li className="release-fixes-more">
                  <span className="release-fix-dot" aria-hidden="true" />
                  <span>{t('startupTip.fixesMore')}</span>
                </li>
              </ul>
            </section>
          </div>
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
