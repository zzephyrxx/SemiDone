import { useI18n } from '../i18n';
import { useState, useRef, useEffect } from 'react';
import { ArrowUpDown, ArrowUp, ArrowDown, RotateCcw } from '../ui/icons';
import { DEFAULT_TASK_SORT, useTaskStore } from '../store/taskStore';
import type { TaskFilter as TaskFilterType, SortField } from '../types';
import { useShallow } from 'zustand/react/shallow';

export default function TaskFilter() {
  const { t } = useI18n();
  const { filter, searchQuery, setFilter, total, filteredCount, sortConfig, setSortConfig } = useTaskStore(useShallow(state => ({
    filter: state.filter, searchQuery: state.searchQuery, setFilter: state.setFilter, total: state.stats.total,
    filteredCount: state.filteredTasks.length, sortConfig: state.sortConfig, setSortConfig: state.setSortConfig,
  })));
  const [showSortMenu, setShowSortMenu] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const sortButtonRef = useRef<HTMLButtonElement>(null);
  const isDefaultSort = sortConfig.field === DEFAULT_TASK_SORT.field && sortConfig.order === DEFAULT_TASK_SORT.order;

  // 点击外部关闭菜单
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setShowSortMenu(false);
      }
    };

    if (showSortMenu) {
      document.addEventListener('mousedown', handleClickOutside);
      return () => document.removeEventListener('mousedown', handleClickOutside);
    }
  }, [showSortMenu]);

  const filterOptions: { value: TaskFilterType; label: string }[] = [
    { value: 'all', label: t('taskFilter.all') },
    { value: 'pending', label: t('taskFilter.pending') },
    { value: 'today', label: t('taskFilter.today') },
    { value: 'overdue', label: t('taskFilter.overdue') },
    { value: 'completed', label: t('taskFilter.completed') },
  ];

  const sortOptions: { field: SortField; label: string }[] = [
    { field: 'dueDate', label: t('taskFilter.sortDueDate') },
    { field: 'priority', label: t('taskFilter.sortPriority') },
    { field: 'createdAt', label: t('taskFilter.sortCreatedAt') },
    { field: 'updatedAt', label: t('taskFilter.sortUpdatedAt') },
  ];

  const getSortLabel = (field: SortField): string => {
    return sortOptions.find(opt => opt.field === field)?.label || '';
  };

  const getSortIcon = (field: SortField) => {
    if (sortConfig.field !== field) {
      return <ArrowUpDown className="w-3 h-3" />;
    }
    return sortConfig.order === 'asc' ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />;
  };

  const handleSortChange = (field: SortField) => {
    if (sortConfig.field === field) {
      // 如果点击的是当前字段，切换方向
      setSortConfig({ field, order: sortConfig.order === 'asc' ? 'desc' : 'asc' });
    } else {
      // 如果点击的是新字段，默认降序
      setSortConfig({ field, order: 'desc' });
    }
    setShowSortMenu(false);
  };

  const getFilterButtonClass = (filterValue: TaskFilterType) => {
    const isActive = filter === filterValue;
    const baseClass = "task-filter-tab flex items-center px-2.5 py-2 rounded-xl text-xs font-medium transition-colors";

    if (isActive) {
      return `${baseClass} is-active bg-primary/10 text-primary`;
    }

    return `${baseClass} text-muted-foreground hover:text-foreground hover:bg-muted`;
  };

  const currentFilterLabel = filterOptions.find(opt => opt.value === filter)?.label || t('taskFilter.all');
  const currentFilterCount = filter === 'all' ? total : filteredCount;

  return (
    <div className="task-filter space-y-2">
      {/* 筛选按钮行 */}
      <div className="task-filter-tabs flex gap-1" role="group" aria-label={t('taskFilter.ariaLabel')}>
        {filterOptions.map((option) => (
          <button
            key={option.value}
            onClick={() => setFilter(option.value)}
            aria-pressed={filter === option.value}
            className={getFilterButtonClass(option.value)}
          >
            <span className="flex items-center">
              <span className="ml-1.5">{option.label}</span>
            </span>
          </button>
        ))}
      </div>

      {/* 搜索结果提示 */}
      {searchQuery && (
        <div className="text-sm text-muted-foreground">
          {t('taskFilter.searchResults', { query: searchQuery })}
        </div>
      )}

      {/* 筛选结果统计 + 排序 */}
      <div className="task-filter-summary flex items-center justify-between">
        <div className="text-sm text-muted-foreground">
          {filter === 'all' ? (
            t('taskFilter.countSummary', { label: t('taskFilter.all'), count: total || 0 })
          ) : (
            t('taskFilter.countSummary', { label: currentFilterLabel, count: currentFilterCount })
          )}
        </div>

        {/* 排序按钮 */}
        <div className="relative" ref={menuRef}>
          <button
            ref={sortButtonRef}
            onClick={() => setShowSortMenu(!showSortMenu)}
            aria-expanded={showSortMenu}
            className="flex items-center space-x-1.5 px-2 py-1 rounded-lg text-xs font-medium transition-all duration-200 text-muted-foreground hover:text-foreground hover:bg-muted"
          >
            <ArrowUpDown className="w-4 h-4" />
            <span>{t('taskFilter.sort')}</span>
            <span className="text-primary">
              {getSortLabel(sortConfig.field)}
            </span>
            {getSortIcon(sortConfig.field)}
          </button>

          {/* 排序下拉菜单 */}
          {showSortMenu && (
            <div className="absolute top-full right-0 mt-1 p-2 bg-background border border-border rounded-lg shadow-xl z-[9999] min-w-[160px]">
              <div className="mb-1 flex items-center justify-between gap-2 pl-2 text-xs font-medium text-muted-foreground">
                <span>{t('taskFilter.sortBy')}</span>
                <button
                  type="button"
                  aria-label={t('taskFilter.resetSort')}
                  title={t('taskFilter.resetSort')}
                  disabled={isDefaultSort}
                  onClick={() => {
                    setSortConfig(DEFAULT_TASK_SORT);
                    setShowSortMenu(false);
                    sortButtonRef.current?.focus();
                  }}
                  className="grid size-6 place-items-center rounded-md transition-colors enabled:hover:bg-muted enabled:hover:text-foreground disabled:opacity-35"
                >
                  <RotateCcw className="size-3.5" />
                </button>
              </div>
              {sortOptions.map((option) => (
                <button
                  key={option.field}
                  onClick={() => handleSortChange(option.field)}
                  className={`
                    w-full flex items-center justify-between px-2 py-1.5 rounded text-xs transition-colors
                    ${sortConfig.field === option.field
                      ? 'bg-primary/10 text-primary'
                      : 'text-foreground hover:bg-muted'
                    }
                  `}
                >
                  <span>{option.label}</span>
                  {getSortIcon(option.field)}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
