import type { Priority } from '../types';

export function getPrioritySurfaceClass(priority: Priority): string {
  switch (priority) {
    case 'high':
      return 'bg-red-500/10 border-red-500/25 dark:bg-red-400/15 dark:border-red-400/30';
    case 'medium':
      return 'bg-amber-500/10 border-amber-500/25 dark:bg-amber-400/15 dark:border-amber-400/30';
    case 'low':
      return 'bg-green-500/10 border-green-500/25 dark:bg-green-400/15 dark:border-green-400/30';
    default:
      return 'bg-gray-500/10 border-gray-500/25 dark:bg-gray-400/15 dark:border-gray-400/30';
  }
}

export function getPriorityTextClass(priority: Priority): string {
  switch (priority) {
    case 'high':
      return 'text-red-700 dark:text-red-300';
    case 'medium':
      return 'text-amber-700 dark:text-amber-300';
    case 'low':
      return 'text-green-700 dark:text-green-300';
    default:
      return 'text-gray-700 dark:text-gray-300';
  }
}

export function getPriorityBadgeClass(priority: Priority): string {
  return `${getPrioritySurfaceClass(priority)} ${getPriorityTextClass(priority)}`;
}

export function getPriorityLabel(priority: Priority, format: 'short' | 'full' = 'short'): string {
  switch (priority) {
    case 'high':
      return format === 'full' ? '高优先级' : '高';
    case 'medium':
      return format === 'full' ? '中优先级' : '中';
    case 'low':
      return format === 'full' ? '低优先级' : '低';
    default:
      return format === 'full' ? '中优先级' : '中';
  }
}
