import { useI18n } from '../../i18n';
import type { LiquidGlassSettings } from '../../types';
import { normalizeGlassPresetSettings } from '../../utils/liquidGlassSettings';

export default function GlassControls({ settings, onCommit }: {
  settings: LiquidGlassSettings; onCommit: (updates: Partial<LiquidGlassSettings>) => void;
}) {
  const { t } = useI18n();
  const glass = normalizeGlassPresetSettings(settings);
  return <div className="ui-glass-controls">
    <div data-testid="liquid-glass-controls" role="group" aria-label={t('settings.appearance.glassPresetsAria')} className="glass-presets">
      {([{ id: 'standard', name: t('settings.appearance.glassStandardName'), description: t('settings.appearance.glassStandardDesc') },
        { id: 'extreme', name: t('settings.appearance.glassExtremeName'), description: t('settings.appearance.glassExtremeDesc') }] as const).map(preset => (
        <button key={preset.id} type="button" aria-pressed={glass.preset === preset.id}
          className="glass-preset" onClick={() => {
            if (glass.preset !== preset.id) onCommit(normalizeGlassPresetSettings({ ...glass, preset: preset.id }));
          }}>
          <span>{preset.name}</span><small>{preset.description}</small>
        </button>
      ))}
    </div>
  </div>;
}
