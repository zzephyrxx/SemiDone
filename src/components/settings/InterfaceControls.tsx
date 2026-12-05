import { useI18n } from '../../i18n';
import { useMemo } from 'react';
import { RotateCcw } from '../../ui/icons';
import { useCommittedDraft } from '../../ui/useCommittedDraft';
import ParameterSlider from './ParameterSlider';

export function FontSizeControls({ value, onCommit }: { value: number; onCommit: (value: number) => void }) {
  const { t } = useI18n();
  const stored = useMemo(() => ({ value }), [value]);
  const { draft, preview, commit } = useCommittedDraft(stored, update => { if (update.value !== undefined) onCommit(update.value); });
  return <div className="interface-font-control">
    <div className="interface-font-preview" style={{ fontSize: `${12 * draft.value / 100}px` }}>
      <strong style={{ fontSize: `${17.6 * draft.value / 100}px` }}>{t('settings.appearance.fontPreviewHeading')}</strong><span>{t('settings.appearance.fontPreviewSample')}</span>
    </div>
    <ParameterSlider label={t('settings.appearance.fontScaleLabel')} value={draft.value} min={90} max={130} step={5} suffix="%"
      onChange={value => preview({ value })} onCommit={commit}
      headingAction={<button type="button" className="interface-reset" aria-label={t('settings.appearance.fontScaleResetAria')} disabled={draft.value === 100}
        onClick={() => { preview({ value: 100 }); commit(); }}><RotateCcw size={12} aria-hidden="true" />{t('common.reset')}</button>} />
  </div>;
}
