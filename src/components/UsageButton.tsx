import { useI18n } from '../i18n';
import { useEffect } from 'react';
import { Clock, Timer } from '../ui/icons';
import { useNavigate } from 'react-router-dom';
import { useUsageStore } from '../store/usageStore';
import { useShallow } from 'zustand/react/shallow';

export default function UsageButton() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const { today, formatMinutes, loadUsageData, calculateStats, pomodoro, formatTime } = useUsageStore(useShallow(state => ({
    today: state.stats.today, formatMinutes: state.formatMinutes,
    loadUsageData: state.loadUsageData, calculateStats: state.calculateStats, pomodoro: state.pomodoro, formatTime: state.formatTime,
  })));

  useEffect(() => {
    void loadUsageData();
    calculateStats();
    const interval = setInterval(calculateStats, 60000);
    return () => clearInterval(interval);
  }, [loadUsageData, calculateStats]);

  const mode = pomodoro.currentMode === 'work' ? t('pomodoro.focusing') : t(`pomodoro.${pomodoro.currentMode}`);

  return (
    <button type="button" onClick={() => navigate('/usage-stats')} className="usage-summary"
      data-pomodoro-active={pomodoro.isActive}
      title={pomodoro.isActive ? t('pomodoro.focusDetails') : t('pomodoro.statsDetails')}>
      {pomodoro.isActive ? <Timer size={15} /> : <Clock size={14} />}
      <span>{pomodoro.isActive ? mode : t('usage.today')}</span>
      <strong>{pomodoro.isActive ? formatTime(pomodoro.timeLeft) : formatMinutes(today)}</strong>
      {pomodoro.isActive && (
        <span className="usage-summary-state">{t('pomodoro.cycle', { count: pomodoro.cycle + 1 })}</span>
      )}
    </button>
  );
}
