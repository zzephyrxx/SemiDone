import { describe, expect, it } from 'vitest';
import {
  formatTaskDescriptionForReport,
  generateReportMarkdown,
  type ReportData,
  type ReportOptions,
} from './reportGenerator';
import type { Task } from '../types';

describe('formatTaskDescriptionForReport', () => {
  it('keeps single-line plain descriptions inline', () => {
    expect(formatTaskDescriptionForReport('修复按钮圆角')).toBe('**描述**: 修复按钮圆角\n');
    expect(formatTaskDescriptionForReport('   ')).toBe('');
    expect(formatTaskDescriptionForReport(undefined)).toBe('');
  });

  it('contains multi-line Markdown descriptions in a blockquote, demotes headings, and closes unclosed fences', () => {
    const description = [
      '# 需求背景',
      '## 子章节',
      '- [x] 已完成步骤',
      '---',
      '```ts',
      'const a = 1;',
    ].join('\n');

    const formatted = formatTaskDescriptionForReport(description);

    expect(formatted).toBe(
      [
        '**描述**:',
        '',
        '> #### 需求背景',
        '> ##### 子章节',
        '> - [x] 已完成步骤',
        '> ---',
        '> ```ts',
        '> const a = 1;',
        '> ```',
        '',
        '',
      ].join('\n'),
    );
  });
});

describe('generateReportMarkdown with Markdown task descriptions', () => {
  it('preserves outer report heading hierarchy and metadata separation', () => {
    const task: Task = {
      id: 't1',
      title: '支持 Markdown 描述',
      description: '# 标题\n- 第一项\n- 第二项\n---',
      completed: true,
      priority: 'high',
      createdAt: '2026-12-01T09:00:00Z',
      updatedAt: '2026-12-02T10:00:00Z',
    };

    const data: ReportData = {
      period: '2026年12月第1周',
      summary: {
        totalTasks: 1,
        completedTasks: 1,
        pendingTasks: 0,
        overdueTasks: 0,
        completionRate: 1,
      },
      tasks: {
        completed: [task],
        pending: [],
        overdue: [],
      },
      insights: {
        mostProductiveDay: '2026/12/02',
        averageTasksPerDay: 0.2,
        priorityDistribution: { high: 1, medium: 0, low: 0 },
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

    // Description heading must not appear as an unquoted top-level heading
    expect(report).not.toMatch(/^# 标题$/m);
    expect(report).toContain('> #### 标题');
    expect(report).toContain('> ---\n\n**完成日期**:');
  });
});
