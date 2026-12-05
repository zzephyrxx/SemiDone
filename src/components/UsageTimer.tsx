import { useI18n } from '../i18n';
import NumberInput from './NumberInput';
import { Surface } from '../ui/Surface';
import React, { useEffect, useRef, useState } from 'react';
import { Play, Pause, RotateCcw, Settings, BarChart3, Timer, X } from '../ui/icons';
import { useUsageStore } from '../store/usageStore';
import { Overlay } from '../ui/Overlay';

interface UsageTimerProps {
  onShowDetails?: () => void;
  usageTrackingEnabled?: boolean;
  footerAction?: React.ReactNode;
}

export default function UsageTimer({
  onShowDetails,
  usageTrackingEnabled = true,
  footerAction,
}: UsageTimerProps) {
  const { t } = useI18n();
  const {
    stats,
    pomodoro,
    startPomodoro,
    pausePomodoro,
    resetPomodoro,
    formatTime,
    formatMinutes,
    loadUsageData
  } = useUsageStore();

  const [showSettings, setShowSettings] = useState(false);
  const settingsButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!usageTrackingEnabled) return;
    loadUsageData();
  }, [loadUsageData, usageTrackingEnabled]);

  const getModeColor = () => {
    switch (pomodoro.currentMode) {
      case 'work': return 'text-primary bg-primary/10 border-primary/20';
      case 'break': return 'text-green-600 bg-green-50 border-green-200';
      case 'longBreak': return 'text-purple-600 bg-purple-50 border-purple-200';
      default: return 'text-gray-600 bg-gray-50 border-gray-200';
    }
  };

  return (
    <Surface className="usage-focus-card bg-background border border-border rounded-lg shadow-sm p-4">
      {/* 标题 */}
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-foreground flex items-center gap-2">
          <Timer className="w-5 h-5" />
          {t('pomodoro.title')}
        </h2>
        
        {onShowDetails && (
          <button
            onClick={onShowDetails}
            className="p-2 text-muted-foreground hover:text-foreground hover:bg-accent rounded-lg transition-colors"
            title={t('usage.details')}
            aria-label={t('usage.details')}
          >
            <BarChart3 className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* 番茄钟模式 */}
        <div className="pomodoro-body space-y-4">
          {/* 番茄钟主显示 */}
          <div className="pomodoro-display text-center">
            <div className={`inline-flex items-center gap-2 px-3 py-1 rounded-full text-sm font-medium border ${getModeColor()} mb-3`}>
              <Timer className="w-4 h-4" />
              {t(`pomodoro.${pomodoro.currentMode}`)}
            </div>
            
            <div className="text-4xl font-mono font-bold text-foreground mb-2">
              {formatTime(pomodoro.timeLeft)}
            </div>
            
            <div className="text-sm text-muted-foreground mb-4">
              {t('pomodoro.cycle', { count: pomodoro.cycle + 1 })}
            </div>

            {/* 进度条 */}
            <div className="w-full bg-gray-200 rounded-full h-2 mb-4">
              <div 
                className={`h-2 rounded-full transition-all duration-1000 ${
                  pomodoro.currentMode === 'work' ? 'bg-primary' :
                  pomodoro.currentMode === 'break' ? 'bg-green-500' : 'bg-purple-500'
                }`}
                style={{
                  width: `${100 - (pomodoro.timeLeft / (pomodoro.currentMode === 'work' ? pomodoro.workDuration * 60 :
                    pomodoro.currentMode === 'break' ? pomodoro.breakDuration * 60 : pomodoro.longBreakDuration * 60)) * 100}%`
                }}
              />
            </div>
          </div>

          {/* 控制按钮 */}
          <div className="pomodoro-controls flex items-center justify-center gap-3">
            <button
              onClick={pomodoro.isActive ? pausePomodoro : startPomodoro}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg font-medium transition-colors ${
                pomodoro.isActive 
                  ? 'bg-red-500 hover:bg-red-600 text-white' 
                  : 'bg-primary hover:bg-primary/90 text-primary-foreground'
              }`}
            >
              {pomodoro.isActive ? (
                <>
                  <Pause className="w-4 h-4" />
                  {t('pomodoro.pause')}
                </>
              ) : (
                <>
                  <Play className="w-4 h-4" />
                  {t('pomodoro.start')}
                </>
              )}
            </button>

            <button
              onClick={resetPomodoro}
              className="p-2 text-muted-foreground hover:text-foreground hover:bg-accent rounded-lg transition-colors"
              title={t('common.reset')}
              aria-label={t('common.reset')}
            >
              <RotateCcw className="w-4 h-4" />
            </button>

            <button
              ref={settingsButton}
              onClick={() => setShowSettings(!showSettings)}
              aria-label={t('pomodoro.settings')}
              aria-haspopup="dialog"
              aria-expanded={showSettings}
              className="p-2 text-muted-foreground hover:text-foreground hover:bg-accent rounded-lg transition-colors"
              title={t('pomodoro.settings')}
            >
              <Settings className="w-4 h-4" />
            </button>
          </div>

          {/* 番茄钟统计 */}
          <div className={`pomodoro-summary grid ${usageTrackingEnabled ? 'grid-cols-2' : 'grid-cols-1'} gap-3 text-center text-sm`}>
            <div className="p-2 bg-accent rounded-lg">
              <div className="font-semibold text-foreground">{pomodoro.cycle}</div>
              <div className="text-muted-foreground">{t('pomodoro.completed')}</div>
            </div>
            {usageTrackingEnabled && (
              <div className="p-2 bg-accent rounded-lg">
                <div className="font-semibold text-foreground">{formatMinutes(stats.today)}</div>
                <div className="text-muted-foreground">{t('pomodoro.focusToday')}</div>
              </div>
            )}
          </div>

          {footerAction && (
            <div className="pomodoro-footer-action flex justify-end">
              {footerAction}
            </div>
          )}
        </div>

      <Overlay label={t('pomodoro.settings')} open={showSettings} onClose={() => setShowSettings(false)} returnFocus={settingsButton}
        dialogClassName="ui-overlay-dialog--pomodoro">
        <PomodoroSettings onClose={() => setShowSettings(false)} />
      </Overlay>
    </Surface>
  );
}

// 番茄钟设置组件
function PomodoroSettings({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();
  const { pomodoro, updatePomodoroSettings } = useUsageStore();
  const [settings, setSettings] = useState({
    workDuration: pomodoro.workDuration,
    breakDuration: pomodoro.breakDuration,
    longBreakDuration: pomodoro.longBreakDuration,
    cyclesBeforeLongBreak: pomodoro.cyclesBeforeLongBreak
  });

  const handleSave = () => {
    updatePomodoroSettings(settings);
    onClose();
  };

  return (
    <div className="p-4">
      <div className="flex items-center justify-between mb-4">
        <h3 className="font-medium text-foreground">{t('pomodoro.settings')}</h3>
        <button
          onClick={onClose}
          aria-label={t('pomodoro.closeSettings')}
          className="dialog-close-button text-muted-foreground hover:text-foreground"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="space-y-3">
        <div className="pomodoro-settings-fields grid grid-cols-1 gap-3 [&>div]:min-w-0 [&_input]:min-w-0 [&_input]:w-full">
          <div>
            <label className="block text-sm font-medium text-foreground mb-1">
              {t('pomodoro.workDuration')}
            </label>
            <div className="flex items-center gap-2">
              <NumberInput label={t('pomodoro.workDuration')} min={1} max={60}
                value={settings.workDuration} onValueChange={value => setSettings({...settings, workDuration: Number(value)})}
                className="flex-1" />
              <span className="text-sm text-muted-foreground">{t('usage.minuteUnit')}</span>
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-foreground mb-1">
              {t('pomodoro.break')}
            </label>
            <div className="flex items-center gap-2">
              <NumberInput label={t('pomodoro.break')} min={1} max={30}
                value={settings.breakDuration} onValueChange={value => setSettings({...settings, breakDuration: Number(value)})}
                className="flex-1" />
              <span className="text-sm text-muted-foreground">{t('usage.minuteUnit')}</span>
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-foreground mb-1">
              {t('pomodoro.longBreak')}
            </label>
            <div className="flex items-center gap-2">
              <NumberInput label={t('pomodoro.longBreak')} min={1} max={60}
                value={settings.longBreakDuration} onValueChange={value => setSettings({...settings, longBreakDuration: Number(value)})}
                className="flex-1" />
              <span className="text-sm text-muted-foreground">{t('usage.minuteUnit')}</span>
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-foreground mb-1">
              {t('pomodoro.longBreakInterval')}
            </label>
            <div className="flex items-center gap-2">
              <NumberInput label={t('pomodoro.longBreakInterval')} min={2} max={10}
                value={settings.cyclesBeforeLongBreak} onValueChange={value => setSettings({...settings, cyclesBeforeLongBreak: Number(value)})}
                className="flex-1" />
              <span className="text-sm text-muted-foreground">{t('pomodoro.cycles')}</span>
            </div>
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button
            onClick={onClose}
            className="px-3 py-1 text-sm text-muted-foreground hover:text-foreground"
          >
            {t('common.cancel')}
          </button>
          <button
            onClick={handleSave}
            className="px-3 py-1 text-sm bg-primary text-primary-foreground rounded hover:bg-primary/90"
          >
            {t('common.save')}
          </button>
        </div>
      </div>
    </div>
  );
}
