import { describe, expect, it } from 'vitest';
import {
  formatTaskSubtasksForReport,
  generateReportMarkdown,
  type ReportData,
  type ReportOptions,
} from './reportGenerator';
import type { Task } from '../types';

describe('generateReportMarkdown with plain task descriptions and subtasks', () => {
  it('embeds task descriptions inline and exports subtasks as an indented Markdown checklist', () => {
    expect(formatTaskSubtasksForReport(undefined)).toBe('');
    expect(formatTaskSubtasksForReport([])).toBe('');

    const subtasks = [
      { id: 'b', title: '补齐回归测试', completed: false, order: 1 },
      { id: 'a', title: '完成后端模型', completed: true, order: 0 },
    ];
    expect(formatTaskSubtasksForReport(subtasks)).toBe(
      '**子任务** (1/2):\n  - [x] 完成后端模型\n  - [ ] 补齐回归测试\n\n',
    );

    const completedTask: Task = {
      id: 't1',
      title: '完成纯文本描述',
      description: '第一行说明\n第二行说明',
      completed: true,
      priority: 'high',
      createdAt: '2026-12-01T09:00:00Z',
      updatedAt: '2026-12-02T10:00:00Z',
    };

    const pendingTask: Task = {
      id: 't-sub',
      title: '交付 Wave 4',
      description: '子任务全链路',
      completed: false,
      priority: 'high',
      createdAt: '2026-12-01T09:00:00Z',
      updatedAt: '2026-12-02T10:00:00Z',
      subtasks,
    };

    const data: ReportData = {
      period: '2026年12月第1周',
      summary: {
        totalTasks: 2,
        completedTasks: 1,
        pendingTasks: 1,
        overdueTasks: 0,
        completionRate: 0.5,
      },
      tasks: {
        completed: [completedTask],
        pending: [pendingTask],
        overdue: [],
      },
      insights: {
        mostProductiveDay: '2026/12/02',
        averageTasksPerDay: 0.3,
        priorityDistribution: { high: 2, medium: 0, low: 0 },
      },
    };

    const options: ReportOptions = {
      type: 'week',
      startDate: new Date('2026-12-01T00:00:00Z'),
      endDate: new Date('2026-12-07T23:59:59Z'),
      includeCompleted: true,
      includeOverdue: true,
      includePending: true,
    };

    const report = generateReportMarkdown(data, options);

    expect(report).toContain('**描述**: 第一行说明\n第二行说明\n**完成日期**:');
    expect(report).toContain('**描述**: 子任务全链路\n**子任务** (1/2):\n  - [x] 完成后端模型\n  - [ ] 补齐回归测试\n\n**期限**:');
  });
});
