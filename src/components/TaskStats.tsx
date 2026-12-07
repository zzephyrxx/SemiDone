import { useI18n } from '../i18n';
import { ChevronDown, ChevronUp } from '../ui/icons';
import { useTaskStore } from '../store/taskStore';
import { AnimatedCollapse } from '../ui/Disclosure';

interface TaskStatsProps {
  collapsed?: boolean;
  onCollapsedChange?: (collapsed: boolean) => void;
}

export default function TaskStats({ collapsed = false, onCollapsedChange }: TaskStatsProps) {
  const { resolvedLanguage, t } = useI18n();
  const stats = useTaskStore((state) => state.stats);
  const completionRate = stats.total > 0 ? Math.round(stats.completed / stats.total * 100) : 0;

  return (
    <div className="task-overview">
      <div className="task-overview-heading">
        <span>{t('taskStats.title')}</span>
        <button type="button" onClick={() => onCollapsedChange?.(!collapsed)}
          className="overview-toggle" aria-expanded={!collapsed} aria-controls="task-overview-metrics"
          title={collapsed ? t('taskStats.expandPanel') : t('taskStats.collapsePanel')}>
          <span>{t('taskStats.completedSummary', { completed: stats.completed, total: stats.total })}</span>
          {collapsed ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
        </button>
      </div>
      <AnimatedCollapse open={!collapsed} id="task-overview-metrics"><div className="overview-metrics">
        <div className="overview-metric"><span>{t('taskStats.pending')}</span><strong>{stats.pending}{resolvedLanguage === 'zh-CN' && <small>{t('taskStats.unit')}</small>}</strong></div>
        <div className="overview-metric"><span>{t('taskStats.today')}</span><strong>{stats.today}{resolvedLanguage === 'zh-CN' && <small>{t('taskStats.unit')}</small>}</strong></div>
        <div className={`overview-metric ${stats.overdue > 0 ? 'has-overdue' : ''}`}><span>{t('taskStats.overdue')}</span><strong>{stats.overdue}{resolvedLanguage === 'zh-CN' && <small>{t('taskStats.unit')}</small>}</strong></div>
      </div></AnimatedCollapse>
      <div className="overview-progress" role="progressbar" aria-label={t('taskStats.progressAriaLabel')}
        aria-valuemin={0} aria-valuemax={100} aria-valuenow={completionRate}
        aria-valuetext={t('taskStats.completedSummary', { completed: stats.completed, total: stats.total })}>
        <span style={{ width: `${completionRate}%` }} />
      </div>
    </div>
  );
}
