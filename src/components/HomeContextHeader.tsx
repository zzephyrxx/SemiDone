import { formatHeaderDate, useI18n } from '../i18n';
import { useRotatingQuote } from '../hooks/useRotatingQuote';
import { useSettingsStore } from '../store/settingsStore';
import RotatingQuote from './RotatingQuote';

export default function HomeContextHeader() {
  const { resolvedLanguage, t } = useI18n();
  const theme = useSettingsStore(state => state.settings.theme);
  const quote = useRotatingQuote(theme);
  const now = new Date();
  const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  return <header className="home-context-row">
    <time dateTime={date}>{formatHeaderDate(now, resolvedLanguage)}</time>
    <RotatingQuote key={resolvedLanguage} quote={quote} className="home-quote" align="right" aria-label={t('nav.quoteAriaLabel')} />
  </header>;
}
