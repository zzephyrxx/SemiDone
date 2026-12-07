// Local-only rendering fixture. No settings or task persistence calls.
import { useI18n } from '../i18n';
import { createRoot } from 'react-dom/client';
import { useRef, useState } from 'react';
import { Surface } from '../ui/Surface';
import LiquidGlassRuntime from '../components/LiquidGlassRuntime';
import { useSettingsStore } from '../store/settingsStore';
import { useSelectionIndicator } from '../ui/SelectionIndicator';
import '../index.css';
import '../styles/liquidGlassDialogs.css';
import '../styles/workspace.css';
import '../styles/ui.css';
import '../styles/liquidGlassSurfaces.css';

useSettingsStore.setState(state => ({ settings: { ...state.settings, theme: 'light', collapseMode: 'expanded', liquidGlass: { enabled: true, blur: 6, refraction: 42, dispersion: true } } }));
document.documentElement.dataset.theme = 'light';
export function NavigationCheck() {
  const { t } = useI18n();
  const [active, setActive] = useState(0);
  const nav = useRef<HTMLElement>(null);
  const dispersion = useSettingsStore(state => state.settings.liquidGlass.dispersion);
  const theme = useSettingsStore(state => state.settings.theme);
  useSelectionIndicator(nav, String(active));
  return <>
    <button type="button" aria-pressed={dispersion} onClick={() => useSettingsStore.setState(state => ({ settings: { ...state.settings, liquidGlass: { ...state.settings.liquidGlass, dispersion: !dispersion } } }))}>{t('dev.dispersion', { state: t(dispersion ? 'common.on' : 'common.off') })}</button>
    {(['light', 'dark'] as const).map(value => <button key={value} type="button" aria-pressed={theme === value} style={{ marginLeft: 12 }} onClick={() => {
      document.documentElement.dataset.theme = value;
      document.documentElement.classList.toggle('dark', value === 'dark');
      useSettingsStore.setState(state => ({ settings: { ...state.settings, theme: value } }));
    }}>{t(value === 'light' ? 'settings.appearance.themeLight' : 'settings.appearance.themeDark')}</button>)}
    <p style={{ margin: '12px 0' }}>{t('dev.glassInstructions')}</p>
    <Surface role="navigation"><nav ref={nav} className="workspace-nav ui-selection-host" aria-label={t('dev.glassNavigation')}>
      <span className="ui-selection-indicator ui-selection-indicator--fill" aria-hidden="true" />
      <span className="ui-selection-indicator ui-selection-indicator--optics" aria-hidden="true"><Surface role="selection" /></span>
      {(['nav.tasks', 'nav.calendar', 'nav.stats', 'nav.settings'] as const).map((label, index) => <button type="button" key={label} className={`workspace-nav-link${index === active ? ' is-active' : ''}`} aria-current={index === active ? 'page' : undefined} onClick={() => setActive(index)}>{t(label)}</button>)}
    </nav></Surface>
  </>;
}
export function GlassRenderCheck() {
  const { t } = useI18n();
  return <>
  <LiquidGlassRuntime />
  <div className="workspace-shell" style={{ padding: 20, height: '100%', overflow: 'auto', backgroundImage: 'repeating-linear-gradient(120deg, hsl(var(--muted)) 0 18px, hsl(var(--background)) 18px 36px)' }}>
    <header className="titlebar" style={{ marginBottom: 20 }}>{t('dev.titlebar')}</header>
    <NavigationCheck />
    <div className="home-toolbar" style={{ display: 'flex', gap: 8, marginTop: 24 }}><div className="home-search" style={{ flex: 1 }}><input aria-label={t('home.searchAriaLabel')} placeholder={t('home.searchPlaceholder')} style={{ width: '100%', borderRadius: 12, paddingLeft: 12 }} /></div><button type="button" className="home-add-button btn-primary" style={{ paddingInline: 12, borderRadius: 12 }}>{t('home.newTask')}</button></div>
    <section className="settings-section card" style={{ marginTop: 24, padding: 20 }}><h2>{t('dev.settingsCard')}</h2><div className="settings-tile" style={{ padding: 16 }}>{t('dev.settingsTile')}</div></section>
    <article className="task-card" style={{ marginTop: 24, padding: 20 }}>{t('dev.taskCard')}</article>
    <section className="home-overview" style={{ marginTop: 24, padding: 20 }}>{t('dev.overview')}</section>
    <div className="liquid-glass-modal-surface" style={{ marginTop: 24, padding: 20 }}>{t('dev.modal')}</div>
  </div>
</>;
}

createRoot(document.getElementById('root')!).render(<GlassRenderCheck />);
