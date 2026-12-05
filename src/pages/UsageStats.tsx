import { getCalendarWeekdayHeaders, useI18n } from '../i18n';
import { useEffect, useState } from 'react';
import { useUsageStore } from '../store/usageStore';
import { useSettingsStore } from '../store/settingsStore';
import UsageTimer from '../components/UsageTimer';
import UsageChart from '../components/UsageChart';
import { Surface } from '../ui/Surface';
import { formatUsageDate, usageHeatmap, usageLevel, usageSeries, USAGE_LEVEL_BOUNDS } from '../utils/usageChart';

export default function UsageStats() {
  const { t, resolvedLanguage } = useI18n();
  const {
    stats,
    formatMinutes,
    loadUsageData,
    calculateStats,
    isTrackingEnabled,
    weeklyUsage,
    monthlyUsage,
    usageRecords,
  } = useUsageStore();
  const usageTrackingEnabled = useSettingsStore(
    state => state.settings.usageTrackingEnabled !== false,
  );
  const updateSettings = useSettingsStore(state => state.updateSettings);
  const [period, setPeriod] = useState<'week' | 'month'>('week');

  useEffect(() => {
    if (!usageTrackingEnabled) return;
    void loadUsageData();
    const interval = setInterval(calculateStats, 60000);
    return () => clearInterval(interval);
  }, [usageTrackingEnabled, loadUsageData, calculateStats]);

  if (!usageTrackingEnabled) {
    return (
      <div className="workspace-page usage-page">
        <h1 className="sr-only">{t('pomodoro.title')}</h1>
        <div className="usage-dashboard">
          <UsageTimer
            usageTrackingEnabled={false}
            footerAction={(
              <button
                type="button"
                className="usage-tracking-toggle-btn"
                onClick={() => void updateSettings({ usageTrackingEnabled: true })}
              >
                {t('usage.enable')}
              </button>
            )}
          />
        </div>
      </div>
    );
  }

  const totals: Record<string, number> = {};
  for (const record of usageRecords) {
    if (Number.isFinite(record.duration) && record.duration > 0) {
      totals[record.date] = (totals[record.date] ?? 0) + record.duration;
    }
  }
  for (const [date, minutes] of Object.entries({ ...monthlyUsage, ...weeklyUsage })) {
    if (Number.isFinite(minutes)) totals[date] = Math.max(totals[date] ?? 0, minutes);
  }
  const history = usageSeries(period, { ...monthlyUsage, ...weeklyUsage }, new Date(), resolvedLanguage);
  const heatmap = usageHeatmap(totals);

  return (
    <div className="workspace-page usage-page">
      <h1 className="sr-only">{t('usage.title')}</h1>
      <div className="usage-dashboard">
        <UsageTimer usageTrackingEnabled />
        <div className="usage-overview-grid" aria-label={t('usage.overview')}>
          {[
            [t('usage.today'), stats.today],
            [t('usage.dailyAverage'), stats.averageDaily],
            [t('usage.weekTotal'), stats.thisWeek],
            [t('usage.monthTotal'), stats.thisMonth],
          ].map(([label, minutes]) => (
            <Surface className="usage-metric" key={label}>
              <span>{label}</span>
              <strong aria-label={formatMinutes(Number(minutes))}>
                {(Number(minutes) / 60).toFixed(1)}
                <small> {t('usage.hourUnit')}</small>
              </strong>
            </Surface>
          ))}
        </div>
        <div className="usage-section-heading usage-period-heading">
          <h2>{t('usage.footprint')}</h2>
          <div className="calendar-view-switch" role="group" aria-label={t('usage.range')}>
            {(['week', 'month'] as const).map(value => (
              <button
                type="button"
                key={value}
                aria-pressed={period === value}
                onClick={() => setPeriod(value)}
              >
                {value === 'week' ? t('usage.thisWeek') : t('usage.thisMonth')}
              </button>
            ))}
          </div>
        </div>
        <UsageChart data={history} formatMinutes={formatMinutes} period={period} />
        <Surface role="chart" className="usage-frequency-card">
          <div className="usage-section-heading">
            <h2>{t('usage.frequency')}</h2>
            <span className="usage-heatmap-range">{t('usage.frequencyRange')}</span>
          </div>
          <div className="usage-heatmap-layout">
            <div className="usage-heatmap-weekdays" aria-hidden="true">
              {getCalendarWeekdayHeaders(resolvedLanguage).filter((_, index) => index % 2 === 0)
                .map(label => <span key={label}>{label}</span>)}
            </div>
            <div className="usage-heatmap" role="list" aria-label={t('usage.dailyFrequency')}>
              {heatmap.map(day => {
                const date = formatUsageDate(day.date, resolvedLanguage);
                const label = `${date} · ${day.recorded ? formatMinutes(day.minutes) : t('usage.noRecord')}`;
                return (
                  <div
                    key={day.date}
                    role="listitem"
                    className="usage-heatmap-day"
                    data-tooltip-delay="0"
                    data-level={usageLevel(day.minutes)}
                    data-future={day.future || undefined}
                    tabIndex={day.future ? undefined : 0}
                    title={day.future ? undefined : label}
                    aria-label={day.future ? t('usage.future', { date }) : label}
                  />
                );
              })}
            </div>
          </div>
          <div className="usage-frequency-legend">
            <span>{t('usage.less')}</span>
            {USAGE_LEVEL_BOUNDS.map((max, level) => {
              const label = level === 0 ? t('usage.levelZero')
                : t('usage.levelRange', { min: USAGE_LEVEL_BOUNDS[level - 1], max });
              return <i key={level} data-level={level} tabIndex={0} role="img" aria-label={label} title={label} />;
            })}
            <span>{t('usage.more')}</span>
          </div>
        </Surface>
        <div className="usage-tracking-footer">
          <span className="usage-tracking-status" data-active={isTrackingEnabled}>
            <i />
            {isTrackingEnabled ? t('usage.recording') : t('usage.paused')}
          </span>
          <button
            type="button"
            className="usage-tracking-toggle-btn"
            onClick={() => void updateSettings({ usageTrackingEnabled: false })}
          >
            {t('usage.pause')}
          </button>
        </div>
      </div>
    </div>
  );
}
