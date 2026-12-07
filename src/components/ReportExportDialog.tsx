import { useI18n } from '../i18n';
import React, { useState } from 'react';
import { Calendar, FileDown, Clock, X, CheckCircle } from '../ui/icons';
import { useTaskStore } from '../store/taskStore';
import { 
  generateReportMarkdown, 
  analyzeTasksForReport, 
  getWeekRange, 
  getMonthRange,
  type ReportOptions 
} from '../utils/reportGenerator';
import { toLocalDateKey } from '../utils/dueDate';
import { isTauri } from '@tauri-apps/api/core';
import { save } from '@tauri-apps/plugin-dialog';
import { writeTextFile } from '@tauri-apps/plugin-fs';
import { toast } from 'sonner';
import { useDialogMotion } from '../ui/useDialogMotion';
import { Surface } from '../ui/Surface';

interface ReportExportDialogProps {
  isOpen: boolean;
  onClose: () => void;
}

export default function ReportExportDialog({ isOpen, onClose }: ReportExportDialogProps) {
  const { resolvedLanguage, t } = useI18n();
  const { tasks } = useTaskStore();
  const [reportType, setReportType] = useState<'week' | 'month'>('week');
  const [customRange, setCustomRange] = useState(false);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [options, setOptions] = useState({
    includeCompleted: true,
    includeOverdue: true,
    includePending: true
  });
  const [exporting, setExporting] = useState(false);

  const { root, present } = useDialogMotion(isOpen);
  if (!present) return null;

  const handleExport = async () => {
    setExporting(true);
    try {
      // 确定时间范围
      let dateRange;
      if (customRange) {
        if (!startDate || !endDate) {
          toast.error(t('dialog.reportSelectRangeError'));
          return;
        }
        dateRange = {
          start: new Date(startDate + 'T00:00:00'),
          end: new Date(endDate + 'T23:59:59')
        };
      } else {
        dateRange = reportType === 'week' ? getWeekRange() : getMonthRange();
      }

      const reportOptions: ReportOptions = {
        type: reportType,
        startDate: dateRange.start,
        endDate: dateRange.end,
        ...options
      };

      // 分析数据并生成报告
      const reportData = analyzeTasksForReport(tasks, reportOptions, resolvedLanguage);
      const markdownContent = generateReportMarkdown(reportData, reportOptions, resolvedLanguage);

      // 生成文件名和内容
      const periodText = t(reportType === 'week' ? 'dialog.reportPeriodWeek' : 'dialog.reportPeriodMonth');
      const fileName = `${t('dialog.reportFilePrefix')}_${periodText}_${toLocalDateKey(dateRange.start)}_${toLocalDateKey(dateRange.end)}.md`;

      if (isTauri()) {
        const filePath = await save({
          defaultPath: fileName,
          filters: [
            {
              name: 'Markdown',
              extensions: ['md']
            }
          ]
        });

        if (!filePath) {
          return;
        }

        await writeTextFile(filePath, markdownContent);
      } else {
        const blob = new Blob([markdownContent], { type: 'text/markdown;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = fileName;
        link.style.display = 'none';
        
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);

      }
      setTimeout(() => onClose(), 300);
    } catch (error) {
      console.error('Report export failed:', error);
      toast.error(t('dialog.reportExportFailed'));
    } finally {
      setExporting(false);
    }
  };

  const getPreviewStats = () => {
    const dateRange = customRange && startDate && endDate 
      ? { start: new Date(startDate + 'T00:00:00'), end: new Date(endDate + 'T23:59:59') }
      : reportType === 'week' ? getWeekRange() : getMonthRange();
    
    const reportOptions: ReportOptions = {
      type: reportType,
      startDate: dateRange.start,
      endDate: dateRange.end,
      ...options
    };

    return analyzeTasksForReport(tasks, reportOptions, resolvedLanguage);
  };

  const previewStats = getPreviewStats();

  return (
    <div ref={root} className="liquid-glass-modal-overlay fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <Surface role="dialog"
        htmlRole="dialog"
        aria-modal="true"
        aria-labelledby="report-export-title"
        className="liquid-glass-modal-surface bg-background border border-border rounded-lg shadow-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto"
      >
        <div className="flex items-center justify-between p-6 border-b border-border">
          <div className="flex items-center gap-2">
            <FileDown className="w-5 h-5 text-primary" />
            <h2 id="report-export-title" className="text-xl font-semibold text-foreground">{t('dialog.reportTitle')}</h2>
          </div>
          <button
            onClick={onClose}
            aria-label={t('dialog.reportCloseAria')}
            className="dialog-close-button hover:bg-accent"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-6">
          {/* 报告类型选择 */}
          <div>
            <label className="block text-sm font-medium text-foreground mb-3">{t('dialog.reportTypeLabel')}</label>
            <div className="grid grid-cols-2 gap-3">
              <button
                onClick={() => setReportType('week')}
                className={`flex items-center gap-2 p-3 rounded-lg border transition-all ${
                  reportType === 'week'
                    ? 'border-primary bg-accent text-primary'
                    : 'border-border hover:border-primary/50'
                }`}
              >
                <Calendar className="w-4 h-4" />
                <span className="font-medium">{t('dialog.reportWeekly')}</span>
              </button>
              <button
                onClick={() => setReportType('month')}
                className={`flex items-center gap-2 p-3 rounded-lg border transition-all ${
                  reportType === 'month'
                    ? 'border-primary bg-accent text-primary'
                    : 'border-border hover:border-primary/50'
                }`}
              >
                <Clock className="w-4 h-4" />
                <span className="font-medium">{t('dialog.reportMonthly')}</span>
              </button>
            </div>
          </div>

          {/* 时间范围设置 */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <label className="text-sm font-medium text-foreground">{t('dialog.reportRangeLabel')}</label>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={customRange}
                  onChange={(e) => setCustomRange(e.target.checked)}
                  className="rounded border-border"
                />
                {t('dialog.reportCustomRange')}
              </label>
            </div>
            
            {customRange ? (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-muted-foreground mb-1">{t('dialog.reportStartDate')}</label>
                  <input
                    type="date"
                    aria-label={t('dialog.reportStartDate')}
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full p-2 border border-border rounded-lg bg-background"
                  />
                </div>
                <div>
                  <label className="block text-xs text-muted-foreground mb-1">{t('dialog.reportEndDate')}</label>
                  <input
                    type="date"
                    aria-label={t('dialog.reportEndDate')}
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="w-full p-2 border border-border rounded-lg bg-background"
                  />
                </div>
              </div>
            ) : (
              <div className="p-3 bg-accent/50 rounded-lg text-sm text-muted-foreground">
                {reportType === 'week' 
                  ? t('dialog.reportThisWeek', { start: getWeekRange().start.toLocaleDateString(resolvedLanguage), end: getWeekRange().end.toLocaleDateString(resolvedLanguage) })
                  : t('dialog.reportThisMonth', { start: getMonthRange().start.toLocaleDateString(resolvedLanguage), end: getMonthRange().end.toLocaleDateString(resolvedLanguage) })
                }
              </div>
            )}
          </div>

          {/* 内容选项 */}
          <div>
            <label className="block text-sm font-medium text-foreground mb-3">{t('dialog.reportIncludeLabel')}</label>
            <div className="space-y-2">
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={options.includeCompleted}
                  onChange={(e) => setOptions(prev => ({ ...prev, includeCompleted: e.target.checked }))}
                  className="rounded border-border"
                />
                <CheckCircle className="w-4 h-4 text-green-500" />
                {t('dialog.reportIncludeCompleted')}
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={options.includePending}
                  onChange={(e) => setOptions(prev => ({ ...prev, includePending: e.target.checked }))}
                  className="rounded border-border"
                />
                <Clock className="w-4 h-4 text-blue-500" />
                {t('dialog.reportIncludePending')}
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={options.includeOverdue}
                  onChange={(e) => setOptions(prev => ({ ...prev, includeOverdue: e.target.checked }))}
                  className="rounded border-border"
                />
                <X className="w-4 h-4 text-red-500" />
                {t('dialog.reportIncludeOverdue')}
              </label>
            </div>
          </div>

          {/* 预览统计 */}
          <div className="bg-accent/30 rounded-lg p-4">
            <h3 className="text-sm font-medium text-foreground mb-3 flex items-center gap-2">
              <FileDown className="w-4 h-4" />
              {t('dialog.reportPreviewTitle')}
            </h3>
            <div className="grid grid-cols-2 gap-4 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground">{t('dialog.reportTotalTasks')}</span>
                <span className="font-medium">{previewStats.summary.totalTasks}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">{t('dialog.reportCompletionRate')}</span>
                <span className="font-medium text-green-600">
                  {(previewStats.summary.completionRate * 100).toFixed(1)}%
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">{t('dialog.reportCompleted')}</span>
                <span className="font-medium text-green-600">{previewStats.summary.completedTasks}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">{t('dialog.reportOverdue')}</span>
                <span className="font-medium text-red-600">{previewStats.summary.overdueTasks}</span>
              </div>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-3 p-6 border-t border-border">
          <button
            onClick={onClose}
            className="px-4 py-2 text-muted-foreground hover:text-foreground transition-colors"
          >
            {t('common.cancel')}
          </button>
          <button
            onClick={handleExport}
            disabled={exporting}
            className="flex items-center gap-2 px-4 py-2 bg-primary text-primary-foreground rounded-lg hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            <FileDown className="w-4 h-4" />
            {exporting ? t('common.exporting') : t('dialog.reportExportBtn')}
          </button>
        </div>
      </Surface>
    </div>
  );
}
