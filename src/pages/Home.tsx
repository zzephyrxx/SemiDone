import { useI18n } from '../i18n';
import { Surface } from '../ui/Surface';
import { useEffect, useRef, useState } from 'react';
import { Plus, Search, X, ListTodo } from '../ui/icons';
import { useTaskStore } from '../store/taskStore';
import { useSettingsStore } from '../store/settingsStore';
import { useSyncStore } from '../store/syncStore';
import { useShallow } from 'zustand/react/shallow';

import AnimatedTaskList from '../components/AnimatedTaskList';
import { Overlay } from '../ui/Overlay';
import TaskStats from '../components/TaskStats';
import TaskFilter from '../components/TaskFilter';
import QuickAddTask from '../components/QuickAddTask';
import UsageButton from '../components/UsageButton';
import OverviewSyncButton from '../components/OverviewSyncButton';
import HomeContextHeader from '../components/HomeContextHeader';

export default function Home() {
  const { t } = useI18n();
  const {
    filteredTasks,
    loading,
    filter,
    searchQuery,
    loadTasks,
    editingTaskId,
    sortConfig,
    statsBarCollapsed,
    setStatsBarCollapsed
  } = useTaskStore(
    useShallow((state) => ({
      filteredTasks: state.filteredTasks,
      loading: state.loading,
      filter: state.filter,
      searchQuery: state.searchQuery,
      loadTasks: state.loadTasks,
      editingTaskId: state.editingTaskId,
      sortConfig: state.sortConfig,
      statsBarCollapsed: state.statsBarCollapsed,
      setStatsBarCollapsed: state.setStatsBarCollapsed,
    }))
  );

  const theme = useSettingsStore(state => state.settings.theme);
  const usageTrackingEnabled = useSettingsStore(state => state.settings.usageTrackingEnabled !== false);
  const hasPairedSync = useSyncStore(state => state.status.enabled && Boolean(state.status.peer));
  const showOverviewFooter = usageTrackingEnabled || hasPairedSync;
  const completedCount = useTaskStore(state => state.stats.completed);
  const [narrowWindow, setNarrowWindow] = useState(() => window.innerWidth < 840);
  useEffect(() => {
    const resize = () => setNarrowWindow(window.innerWidth < 840);
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, []);
  const [showQuickAdd, setShowQuickAdd] = useState(false);
  const newTaskButton = useRef<HTMLButtonElement>(null);
  const [scrollRoot, setScrollRoot] = useState<HTMLDivElement | null>(null);
  const taskListResetKey = `${filter}\u0000${searchQuery}\u0000${sortConfig.field}\u0000${sortConfig.order}`;

  useEffect(() => {
    loadTasks();
  }, [loadTasks]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      useTaskStore.getState().tickClock();
    }, 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const getEmptyStateMessage = () => {
    if (searchQuery) {
      return t('home.emptySearch', { query: searchQuery });
    }
    
    switch (filter) {
      case 'completed':
        return t('home.emptyCompleted');
      case 'pending':
        return t('home.emptyPending');
      case 'overdue':
        return t('home.emptyOverdue');
      case 'today':
        return t('home.emptyToday');
      default:
        return theme === 'light' ? t('home.emptyAllLight') : t('home.emptyAllDark');
    }
  };

  return (
    <div ref={setScrollRoot} className="home-page h-full min-h-0 overflow-y-auto bg-transparent text-foreground" role="region" aria-label={t('home.regionLabel')}>
      <div className="home-page-content workspace-page">
      <HomeContextHeader />
      <Surface
        htmlRole="region"
        className={`home-overview${showOverviewFooter ? '' : ' home-overview--compact'}`}
        aria-label={usageTrackingEnabled ? t('home.overviewAndUsageLabel') : t('home.overviewLabel')}
      >
        <TaskStats collapsed={statsBarCollapsed} onCollapsedChange={setStatsBarCollapsed} />
        {showOverviewFooter && (
          <div className="overview-footer-row">
            {usageTrackingEnabled ? (
              <UsageButton />
            ) : (
              <span className="overview-footer-spacer" aria-hidden="true" />
            )}
            {hasPairedSync && <OverviewSyncButton />}
          </div>
        )}
      </Surface>

      {/* Search and Add Task Row */}
      <div className="home-toolbar flex-shrink-0 flex gap-2">
        <div className="home-search flex-1 relative">
          <Search className="home-search-icon absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <input
            type="text"
            placeholder={t('home.searchPlaceholder')}
            aria-label={t('home.searchAriaLabel')}
            value={searchQuery}
            onChange={(e) => useTaskStore.getState().setSearchQuery(e.target.value)}
            className="w-full pl-10 pr-9 py-2 bg-card border border-border rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary text-foreground placeholder-muted-foreground text-sm"
          />
          {searchQuery && (
            <button
              onClick={() => useTaskStore.getState().setSearchQuery('')}
              aria-label={t('home.clearSearch')}
              className="home-search-clear absolute right-3 top-1/2 transform -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
            >
              <X size={15} />
            </button>
          )}
        </div>
        <button
          ref={newTaskButton}
          onClick={() => setShowQuickAdd(true)}
          className="home-add-button px-3 py-2 bg-primary text-primary-foreground rounded-xl hover:bg-primary/90 transition-colors flex items-center gap-1.5 text-sm font-medium flex-shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>{t('home.newTask')}</span>
        </button>
      </div>

      {/* Filters */}
      <div className="home-filters flex-shrink-0">
        <TaskFilter />
      </div>

      {/* Task List */}
      <AnimatedTaskList tasks={filteredTasks} editingTaskId={editingTaskId} resetKey={taskListResetKey} scrollRoot={scrollRoot} scrollInset={narrowWindow ? 107.4 : 42}
        empty={loading ? <div className="home-loading" role="status">{t('home.loading')}</div> : (
        <div className="home-empty">
          <div className="text-center py-8">
            <div className="home-empty-icon" aria-hidden="true"><ListTodo size={28} strokeWidth={1.5} /></div>
            <p className="text-muted-foreground mb-3">
              {getEmptyStateMessage()}
            </p>
            {!searchQuery && filter === 'all' && (
              <button
                onClick={() => setShowQuickAdd(true)}
                className="px-4 py-2 bg-primary text-primary-foreground rounded-lg hover:bg-primary/90 transition-colors shadow-sm text-sm"
              >
                {completedCount > 0 ? t('home.addMoreTasks') : theme === 'light' ? t('home.createFirstTask') : t('home.startAddingTasks')}
              </button>
            )}
          </div>
        </div>
      )} />
      </div>

      <Overlay open={showQuickAdd} label={t('home.newTask')} onClose={() => setShowQuickAdd(false)} returnFocus={newTaskButton} dialogClassName="ui-overlay-dialog--quick-add">
        <QuickAddTask onClose={() => setShowQuickAdd(false)} />
      </Overlay>
    </div>
  );
}
