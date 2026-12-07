// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Task } from '../types';
import {
  getTaskDueStatus,
  isTaskDueToday,
  isTaskOverdue,
  parseDueDate,
  toLocalDateKey,
  toLocalDateTimeString,
} from './dueDate';
import { calculateNextDueDate, computeLocalStats, getFilteredTasks, useTaskStore } from '../store/taskStore';
import { taskApi } from '../api/localStorage';
import TaskItem from '../components/TaskItem';
import TaskDetail from '../pages/TaskDetail';
import ReportExportDialog from '../components/ReportExportDialog';
import Home from '../pages/Home';

function makeTask(id: string, dueDate?: string, completed = false): Task {
  return {
    id,
    title: `任务-${id}`,
    completed,
    priority: 'medium',
    dueDate,
    createdAt: '2026-12-01T08:00:00Z',
    updatedAt: '2026-12-01T08:00:00Z',
  };
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('dueDate local date/time utilities', () => {
  it('formats local date keys without UTC day shift even at 00:30 local time', () => {
    const earlyMorning = new Date(2026, 11, 6, 0, 30, 0); // 2026-12-06 00:30 local
    expect(toLocalDateKey(earlyMorning)).toBe('2026-12-06');
    expect(toLocalDateTimeString(earlyMorning)).toBe('2026-12-06T00:30');
  });

  it('treats date-only YYYY-MM-DD as end of local day (23:59:59.999) and parses local/ISO datetimes', () => {
    const dateOnly = parseDueDate('2026-12-06');
    expect(dateOnly?.hasTime).toBe(false);
    expect(dateOnly?.date.getFullYear()).toBe(2026);
    expect(dateOnly?.date.getMonth()).toBe(11);
    expect(dateOnly?.date.getDate()).toBe(6);
    expect(dateOnly?.date.getHours()).toBe(23);
    expect(dateOnly?.date.getMinutes()).toBe(59);

    const localDt = parseDueDate('2026-12-06T09:15');
    expect(localDt?.hasTime).toBe(true);
    expect(localDt?.date.getHours()).toBe(9);
    expect(localDt?.date.getMinutes()).toBe(15);

    expect(parseDueDate('invalid-date')).toBeNull();
    expect(parseDueDate('')).toBeNull();
  });

  it('marks same-day past-time tasks as BOTH due today and overdue (non-mutually-exclusive)', () => {
    const now = new Date(2026, 11, 6, 14, 30, 0); // 2026-12-06 14:30 local
    const earlierToday = makeTask('earlier', '2026-12-06T09:00');
    const laterToday = makeTask('later', '2026-12-06T18:00');
    const dateOnlyToday = makeTask('date-only', '2026-12-06');
    const yesterday = makeTask('yesterday', '2026-12-05T23:59');
    const tomorrow = makeTask('tomorrow', '2026-12-07T08:00');
    const completedToday = makeTask('done-today', '2026-12-06T09:00', true);

    expect(isTaskDueToday(earlierToday, now)).toBe(true);
    expect(isTaskOverdue(earlierToday, now)).toBe(true);

    expect(isTaskDueToday(laterToday, now)).toBe(true);
    expect(isTaskOverdue(laterToday, now)).toBe(false);

    expect(isTaskDueToday(dateOnlyToday, now)).toBe(true);
    expect(isTaskOverdue(dateOnlyToday, now)).toBe(false);

    expect(isTaskDueToday(yesterday, now)).toBe(false);
    expect(isTaskOverdue(yesterday, now)).toBe(true);

    expect(isTaskDueToday(tomorrow, now)).toBe(false);
    expect(isTaskOverdue(tomorrow, now)).toBe(false);

    expect(isTaskDueToday(completedToday, now)).toBe(false);
    expect(isTaskOverdue(completedToday, now)).toBe(false);
  });

  it('computes accurate TaskDetail status labels without Math.ceil(-0) or tomorrow-for-today bugs', () => {
    const now = new Date(2026, 11, 6, 14, 30, 0);
    // 2 hours ago today -> Math.ceil(-2/24) used to be -0 -> wrongly showed "今天到期"
    expect(getTaskDueStatus('2026-12-06T12:30', now)).toEqual({
      label: '今日已逾期',
      tone: 'overdue',
    });
    // 3 hours later today -> Math.ceil(+3/24) used to be 1 -> wrongly showed "明天到期"
    expect(getTaskDueStatus('2026-12-06T17:30', now)).toEqual({
      label: '今天到期',
      tone: 'today',
    });
    expect(getTaskDueStatus('2026-12-06', now)).toEqual({
      label: '今天到期',
      tone: 'today',
    });
    expect(getTaskDueStatus('2026-12-05T23:00', now)).toEqual({
      label: '已逾期 1 天',
      tone: 'overdue',
    });
    expect(getTaskDueStatus('2026-12-07T09:00', now)).toEqual({
      label: '明天到期',
      tone: 'upcoming',
    });
    expect(getTaskDueStatus('2026-12-09T09:00', now)).toEqual({
      label: '3 天后到期',
      tone: 'upcoming',
    });
  });
});

describe('cross-app dueDate consistency across taskStore, localStorage, TaskItem, and TaskDetail', () => {
  it('keeps computeLocalStats, getFilteredTasks, and calculateNextDueDate accurate at 00:30 local time', () => {
    const earlyMorning = new Date(2026, 11, 6, 0, 30, 0); // 2026-12-06 00:30 local (previous day in UTC!)
    const tasks = [
      makeTask('today-passed', '2026-12-06T00:10'),
      makeTask('today-later', '2026-12-06T09:00'),
      makeTask('today-date-only', '2026-12-06'),
      makeTask('yesterday', '2026-12-05T23:50'),
      makeTask('done-today', '2026-12-06T00:10', true),
    ];

    const stats = computeLocalStats(tasks, earlyMorning);
    expect(stats.today).toBe(3);
    expect(stats.overdue).toBe(2);

    const todayList = getFilteredTasks(tasks, 'today', '', { field: 'createdAt', order: 'desc' }, earlyMorning);
    const overdueList = getFilteredTasks(tasks, 'overdue', '', { field: 'createdAt', order: 'desc' }, earlyMorning);
    expect(todayList.map((t) => t.id).sort()).toEqual(['today-date-only', 'today-later', 'today-passed']);
    expect(overdueList.map((t) => t.id).sort()).toEqual(['today-passed', 'yesterday']);

    // Recurrence preserves local date/time without shifting back via UTC toISOString()
    expect(calculateNextDueDate('2026-12-06T01:30', { type: 'day', interval: 1 })).toBe('2026-12-07T01:30');
    expect(calculateNextDueDate('2026-12-06', { type: 'day', interval: 1 })).toBe('2026-12-07');
    expect(calculateNextDueDate('invalid legacy date', { type: 'day', interval: 1 }, earlyMorning)).toBe('2026-12-07');
  });

  it('aligns localStorage taskApi.getTaskStats with exact local overdue and unfinished today counts', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 6, 14, 30, 0));

    localStorage.setItem(
      'windows-todo-tasks',
      JSON.stringify([
        makeTask('today-overdue', '2026-12-06T09:00', false),
        makeTask('today-upcoming', '2026-12-06T18:00', false),
        makeTask('today-completed', '2026-12-06T18:00', true),
        makeTask('yesterday', '2026-12-05T10:00', false),
      ]),
    );

    const res = await taskApi.getTaskStats();
    expect(res.success).toBe(true);
    expect(res.data?.today).toBe(2);
    expect(res.data?.overdue).toBe(2);
  });

  it('shows red overdue styling in TaskItem and 今日已逾期 / 今天到期 in TaskDetail for same-day tasks', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 6, 14, 30, 0));

    const overdueToday = makeTask('t-overdue-today', '2026-12-06T10:00');
    const dueLaterToday = makeTask('t-later-today', '2026-12-06T18:00');
    useTaskStore.setState({ tasks: [overdueToday, dueLaterToday], editingTaskId: null });

    const cardView = render(
      <MemoryRouter>
        <TaskItem task={overdueToday} />
      </MemoryRouter>,
    );
    expect(cardView.container.querySelector('.task-card-due-button')).toHaveClass('text-red-500');
    cleanup();

    render(
      <MemoryRouter initialEntries={['/task/t-overdue-today']}>
        <Routes>
          <Route path="/task/:id" element={<TaskDetail />} />
        </Routes>
      </MemoryRouter>,
    );
    const overdueStatus = screen.getByText('今日已逾期');
    expect(overdueStatus).toHaveClass('text-red-600');
    cleanup();

    render(
      <MemoryRouter initialEntries={['/task/t-later-today']}>
        <Routes>
          <Route path="/task/:id" element={<TaskDetail />} />
        </Routes>
      </MemoryRouter>,
    );
    const todayStatus = screen.getByText('今天到期');
    expect(todayStatus).toHaveClass('text-orange-600');
  });

  it('uses local date keys for ReportExportDialog filenames even during 00:30 local time', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 7, 0, 30, 0)); // Monday 2026-12-07 00:30 local
    useTaskStore.setState({ tasks: [makeTask('r1', '2026-12-07T10:00')] });

    const createObjectURL = vi.fn(() => 'blob:mock');
    const revokeObjectURL = vi.fn();
    vi.stubGlobal('URL', { ...URL, createObjectURL, revokeObjectURL });
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const appendSpy = vi.spyOn(document.body, 'appendChild');

    render(<ReportExportDialog isOpen onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: '导出报告' }));

    await act(async () => {
      await Promise.resolve();
    });

    const anchorCall = appendSpy.mock.calls.find(
      ([node]) => node instanceof HTMLAnchorElement && node.download.startsWith('事半SemiDone_'),
    );
    expect(anchorCall).toBeDefined();
    expect((anchorCall![0] as HTMLAnchorElement).download).toBe('事半SemiDone_周报_2026-12-07_2026-12-13.md');
    expect(clickSpy).toHaveBeenCalledOnce();
    vi.unstubAllGlobals();
  });

  it('refreshes overdue stats and list automatically when Home periodic clock tick crosses a due minute', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 6, 14, 29, 45));
    const task = makeTask('tick-1', '2026-12-06T14:30');
    localStorage.setItem('windows-todo-tasks', JSON.stringify([task]));
    useTaskStore.setState({
      tasks: [task],
      filteredTasks: [task],
      filter: 'pending',
      searchQuery: '',
      sortConfig: { field: 'createdAt', order: 'desc' },
      stats: computeLocalStats([task], new Date(2026, 11, 6, 14, 29, 45)),
      loadTasks: vi.fn().mockResolvedValue(undefined),
    });

    const { unmount } = render(
      <MemoryRouter>
        <Home />
      </MemoryRouter>,
    );

    expect(useTaskStore.getState().stats.today).toBe(1);
    expect(useTaskStore.getState().stats.overdue).toBe(0);

    // Advance 35s across 14:30 -> periodic 30s tick fires and updates overdue to 1
    act(() => {
      vi.advanceTimersByTime(35_000);
    });
    expect(useTaskStore.getState().stats.today).toBe(1);
    expect(useTaskStore.getState().stats.overdue).toBe(1);

    const tickBeforeUnmount = useTaskStore.getState().clockTick;
    unmount();
    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(useTaskStore.getState().clockTick).toBe(tickBeforeUnmount);
  });
});
