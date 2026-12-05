import { isValid, parse } from 'date-fns';
import { formatLocalizedDate, formatLocalizedDateTime } from '../i18n/dateLocale';
import { getResolvedLanguage, getWindowTitle, t, type MessageParams } from '../i18n/runtime';
import type { MessageKey } from '../i18n/zh-CN';
import type { ResolvedLanguage, Subtask, Task } from '../types';
import { sortSubtasks } from './subtasks';
import { isTaskOverdue, parseDueDate, toLocalDateKey } from './dueDate';

export interface ReportOptions {
  type: 'week' | 'month';
  startDate: Date;
  endDate: Date;
  includeCompleted: boolean;
  includeOverdue: boolean;
  includePending: boolean;
}

export interface ReportData {
  period: string;
  summary: {
    totalTasks: number;
    completedTasks: number;
    pendingTasks: number;
    overdueTasks: number;
    completionRate: number;
  };
  tasks: {
    completed: Task[];
    pending: Task[];
    overdue: Task[];
  };
  insights: {
    mostProductiveDay?: string;
    averageTasksPerDay: number;
    priorityDistribution: {
      high: number;
      medium: number;
      low: number;
    };
  };
}

/**
 * 生成周/月报告markdown内容
 */
export function generateReportMarkdown(
  data: ReportData,
  options: ReportOptions,
  language = getResolvedLanguage(),
): string {
  const { type, startDate, endDate } = options;
  const { summary, insights } = data;
  const translate = (key: MessageKey, params?: MessageParams) => t(key, params, language);
  const date = (value: Date) => formatLocalizedDate(value, language);
  const now = new Date();
  const generatedAt = formatLocalizedDateTime(now, language);
  const app = getWindowTitle(language);
  const share = (count: number) => `${(100 * count / (summary.totalTasks || 1)).toFixed(1)}%`;
  const rate = `${(summary.completionRate * 100).toFixed(1)}%`;
  const count = (value: number | string) => translate('report.itemCount', { count: value });
  const field = (key: MessageKey, value: string) => `**${translate(key)}**: ${value}`;
  const productiveDay = insights.mostProductiveDay
    ? parse(insights.mostProductiveDay.replaceAll('/', '-'), 'yyyy-M-d', startDate)
    : undefined;

  let markdown = `# 📊 ${app} ${translate(`report.${type}`)}

${field('report.period', `${date(startDate)} – ${date(endDate)}`)}

${field('report.generatedAt', generatedAt)}

---

## 📈 ${translate('report.overview')}

| ${translate('report.metric')} | ${translate('report.count')} | ${translate('report.share')} |
|------|------|------|
| 📋 ${translate('report.total')} | ${summary.totalTasks} | ${summary.totalTasks ? '100%' : '0%'} |
| ✅ ${translate('report.completed')} | ${summary.completedTasks} | ${rate} |
| ⏳ ${translate('report.pending')} | ${summary.pendingTasks} | ${share(summary.pendingTasks)} |
| ⚠️ ${translate('report.overdue')} | ${summary.overdueTasks} | ${share(summary.overdueTasks)} |

### 🎯 ${translate('report.efficiency')}
- ${field('report.completionRate', rate)}
- ${field('report.dailyTasks', count(insights.averageTasksPerDay.toFixed(1)))}
${productiveDay && isValid(productiveDay) ? `- ${field('report.mostProductiveDay', date(productiveDay))}` : ''}

### 🔥 ${translate('report.priorityDistribution')}
- 🔴 ${field('priority.highFull', count(insights.priorityDistribution.high))}
- 🟡 ${field('priority.mediumFull', count(insights.priorityDistribution.medium))}
- 🟢 ${field('priority.lowFull', count(insights.priorityDistribution.low))}

---

`;

  const sections = [
    { type: 'completed', include: options.includeCompleted, icon: '✅', label: 'dialog.reportIncludeCompleted' },
    { type: 'pending', include: options.includePending, icon: '⏳', label: 'dialog.reportIncludePending' },
    { type: 'overdue', include: options.includeOverdue, icon: '⚠️', label: 'dialog.reportIncludeOverdue' },
  ] as const;
  for (const section of sections) {
    const tasks = data.tasks[section.type];
    if (!section.include || tasks.length === 0) continue;
    markdown += `## ${section.icon} ${translate(section.label)} (${count(tasks.length)})\n\n`;
    if (section.type === 'overdue') markdown += `> ⚠️ ${translate('report.overdueNote')}\n\n`;

    for (const [index, task] of tasks.entries()) {
      const due = task.dueDate ? parseDueDate(task.dueDate)?.date : undefined;
      const dueDate = due ? date(due) : translate('report.noDueDate');
      markdown += `### ${index + 1}. ${getPriorityIcon(task.priority)} ${task.title}\n`;
      if (task.description) markdown += `${field('report.description', task.description)}\n`;
      markdown += formatTaskSubtasksForReport(task.subtasks, language);
      if (section.type === 'completed') {
        markdown += `${field('report.completedAt', date(new Date(task.completedAt || task.updatedAt)))}\n`;
        if (due) markdown += `${field('report.originalDueDate', dueDate)}\n`;
      } else {
        if (section.type === 'overdue') {
          const days = due ? Math.ceil((now.getTime() - due.getTime()) / 86400000) : 0;
          markdown += `${field('report.missedDueDate', dueDate)}\n`;
          markdown += `${field('report.overdueDays', translate('report.days', { count: days }))}\n`;
        } else {
          markdown += `${field('report.dueDate', dueDate)}\n`;
        }
        markdown += `${field('report.createdAt', date(new Date(task.createdAt)))}\n`;
      }
      markdown += '\n';
    }
    markdown += '---\n\n';
  }

  const completedHigh = data.tasks.completed.filter(task => task.priority === 'high').length;
  return markdown + `## 💡 ${translate(type === 'week' ? 'report.weekSummary' : 'report.monthSummary')}

### 🌟 ${translate('report.achievements')}
${summary.completionRate >= 0.8 ? `- 🎉 ${translate('report.highCompletion')}` : ''}
${summary.completedTasks > 0 ? `- 📈 ${translate('report.completedCount', { count: summary.completedTasks })}` : ''}
${completedHigh > 0 ? `- 🎯 ${translate('report.highPriorityDone')}` : ''}

### 📋 ${translate('report.recommendations')}
${summary.completionRate < 0.6 ? `- 📊 ${translate('report.lowCompletion')}` : ''}
${summary.overdueTasks > 0 ? `- ⏰ ${translate('report.overdueAction', { count: summary.overdueTasks })}` : ''}
${insights.priorityDistribution.high > completedHigh ? `- 🔥 ${translate('report.highPriorityAction')}` : ''}
${summary.pendingTasks > 10 ? `- 📝 ${translate('report.pendingAction')}` : ''}

### 🎯 ${translate(type === 'week' ? 'report.nextWeek' : 'report.nextMonth')}
- ${translate('report.nextPriorities')}
- ${translate('report.nextSchedule')}
- ${translate(summary.completionRate >= 0.7 ? 'report.nextGoodPace' : 'report.nextPace')}

---

> 📱 **${translate('report.footer', { app })}** | ${generatedAt}
>
> 💪 ${translate('report.encouragement')}
`;
}

/**
 * Format task subtasks as an indented Markdown checklist under a task entry.
 */
export function formatTaskSubtasksForReport(subtasks?: Subtask[], language: ResolvedLanguage = getResolvedLanguage()): string {
  const valid = sortSubtasks(subtasks).filter((item) => item.title.trim().length > 0);
  if (valid.length === 0) return '';

  const completedCount = valid.filter((item) => item.completed).length;
  const lines = valid.map(
    (item) => `  - [${item.completed ? 'x' : ' '}] ${item.title.replace(/[\r\n]+/g, ' ').trim()}`,
  );
  return `**${t('subtasks.sectionLabel', undefined, language)}** (${completedCount}/${valid.length}):\n${lines.join('\n')}\n\n`;
}

function getPriorityIcon(priority: 'high' | 'medium' | 'low'): string {
  switch (priority) {
    case 'high': return '🔴';
    case 'medium': return '🟡';
    case 'low': return '🟢';
    default: return '⚪';
  }
}

/**
 * 分析任务数据生成报告数据
 */
export function analyzeTasksForReport(tasks: Task[], options: ReportOptions, language = getResolvedLanguage()): ReportData {
  const { startDate, endDate } = options;
  
  // 筛选时间范围内的任务
  const filteredTasks = tasks.filter(task => {
    const taskDate = new Date(task.createdAt);
    const taskUpdateDate = task.completed ? new Date(task.completedAt || task.updatedAt) : null;
    
    // 任务创建时间或完成时间在报告期间内
    return (taskDate >= startDate && taskDate <= endDate) ||
           (taskUpdateDate && taskUpdateDate >= startDate && taskUpdateDate <= endDate);
  });

  // 分类任务
  const completedTasks = filteredTasks.filter(task => 
    task.completed && 
    new Date(task.completedAt || task.updatedAt) >= startDate &&
    new Date(task.completedAt || task.updatedAt) <= endDate
  );
  
  const pendingTasks = filteredTasks.filter(task => !task.completed);
  
  const now = new Date();
  const overdueTasks = filteredTasks.filter(task => isTaskOverdue(task, now));

  // 计算统计数据
  const totalTasks = filteredTasks.length;
  const completionRate = totalTasks > 0 ? completedTasks.length / totalTasks : 0;

  // 优先级分布
  const priorityDistribution = filteredTasks.reduce((acc, task) => {
    acc[task.priority]++;
    return acc;
  }, { high: 0, medium: 0, low: 0 });

  // 日均任务数
  const daysDiff = Math.ceil((endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24));
  const averageTasksPerDay = totalTasks / Math.max(1, daysDiff);

  // 找出最高效的日期（完成任务最多的日期）
  let mostProductiveDay = '';
  if (completedTasks.length > 0) {
    const dayCompletionCount: { [key: string]: number } = {};
    completedTasks.forEach(task => {
      const day = toLocalDateKey(new Date(task.completedAt || task.updatedAt));
      dayCompletionCount[day] = (dayCompletionCount[day] || 0) + 1;
    });
    
    const maxCount = Math.max(...Object.values(dayCompletionCount));
    mostProductiveDay = Object.keys(dayCompletionCount).find(day => dayCompletionCount[day] === maxCount) || '';
  }

  const period = `${formatLocalizedDate(startDate, language)} – ${formatLocalizedDate(endDate, language)}`;

  return {
    period,
    summary: {
      totalTasks,
      completedTasks: completedTasks.length,
      pendingTasks: pendingTasks.length,
      overdueTasks: overdueTasks.length,
      completionRate
    },
    tasks: {
      completed: completedTasks,
      pending: pendingTasks,
      overdue: overdueTasks
    },
    insights: {
      mostProductiveDay,
      averageTasksPerDay,
      priorityDistribution
    }
  };
}

/**
 * 获取本周的开始和结束日期
 */
export function getWeekRange(date: Date = new Date()): { start: Date; end: Date } {
  const start = new Date(date);
  const day = start.getDay();
  const diff = start.getDate() - day + (day === 0 ? -6 : 1); // 周一为一周开始
  start.setDate(diff);
  start.setHours(0, 0, 0, 0);
  
  const end = new Date(start);
  end.setDate(start.getDate() + 6);
  end.setHours(23, 59, 59, 999);
  
  return { start, end };
}

/**
 * 获取本月的开始和结束日期
 */
export function getMonthRange(date: Date = new Date()): { start: Date; end: Date } {
  const start = new Date(date.getFullYear(), date.getMonth(), 1);
  start.setHours(0, 0, 0, 0);
  
  const end = new Date(date.getFullYear(), date.getMonth() + 1, 0);
  end.setHours(23, 59, 59, 999);
  
  return { start, end };
}
