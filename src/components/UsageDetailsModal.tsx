import { useI18n } from '../i18n';
import { useEffect, useState } from 'react';
import { X } from '../ui/icons';
import { useUsageStore } from '../store/usageStore';
import { Overlay } from '../ui/Overlay';
import UsageChart from './UsageChart';
interface UsageDetailsModalProps { isOpen: boolean; onClose: () => void }
export default function UsageDetailsModal({ isOpen, onClose }: UsageDetailsModalProps) {
  const { t } = useI18n();
  const { stats, getUsageDetails, formatMinutes, loadUsageData } = useUsageStore();
  const [period, setPeriod] = useState<'week' | 'month'>('week');
  useEffect(() => { if (isOpen) void loadUsageData(); }, [isOpen, loadUsageData]);
  // Read current store values after loading rather than keeping an early, stale snapshot.
  const details = getUsageDetails(period === 'week' ? 7 : 30);
  const total = details.reduce((sum, item) => sum + item.totalMinutes, 0);
  const activeDays = details.filter(item => item.totalMinutes > 0).length;
  const sessions = details.reduce((sum, item) => sum + item.sessions, 0);
  return <Overlay label={t('usage.details')} open={isOpen} onClose={onClose} dialogClassName="usage-details-dialog">
    <header className="usage-section-heading"><div><span className="usage-eyebrow">{t('usage.footprint')}</span><h2>{t('usage.detailsHeading')}</h2></div><button type="button" onClick={onClose} aria-label={t('usage.closeDetails')} className="dialog-close-button usage-details-close"><X size={17} /></button></header>
    <div className="usage-details-body">
      <div className="calendar-view-switch" role="group" aria-label={t('usage.range')}>{(['week', 'month'] as const).map(value => <button type="button" key={value} aria-pressed={period === value} onClick={() => setPeriod(value)}>{value === 'week' ? t('usage.lastWeek') : t('usage.lastMonth')}</button>)}</div>
      <div className="usage-overview-grid">{[[t('usage.today'), formatMinutes(stats.today)], [t('usage.dailyAverage'), formatMinutes(Math.round(total / details.length))], [t('usage.activeDays'), t('usage.activeDayValue', { count: activeDays })], [t('usage.sessionCount'), t('usage.sessionValue', { count: sessions })]].map(([label, value]) => <div className="usage-metric" key={label}><span>{label}</span><strong>{value}</strong></div>)}</div>
      <UsageChart data={details.slice().reverse().map(item => ({ date: item.date, minutes: item.totalMinutes }))} period={period} formatMinutes={formatMinutes} />
      <p className="usage-details-note">{t('usage.detailsNote')}</p>
    </div>
  </Overlay>;
}
