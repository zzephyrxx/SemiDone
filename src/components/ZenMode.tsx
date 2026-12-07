import { useI18n } from '../i18n';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Repeat, X } from '../ui/icons';
import ZenToolbarIcon, { ZEN_TOOLBAR_ICONS } from './icons/ZenToolbarIcon';
import { isAppStore } from '../platform/distribution';
import { isDesktopRuntime } from '../api/tauri';
import { useShallow } from 'zustand/react/shallow';
import { useSettingsStore } from '../store/settingsStore';
import { useTaskStore } from '../store/taskStore';
import type { Task } from '../types';
import { zenModeStyle, normalizeZenModeSettings } from '../utils/zenModeSettings';
import { startWindowDragging } from '../utils/windowDragging';
import ZenModeAppearance from './settings/ZenModeAppearance';
import ZenIcon from './icons/ZenIcon';
import SubtaskPopover from './SubtaskPopover';
import { MOTION, useReducedMotion } from '../ui/motion';
import { Surface } from '../ui/Surface';
import { useNativeZenPanel } from './useNativeZenPanel';
import zenOffSvg from '../assets/icons/zen-off.svg?raw';
import { isZenTaskAvailable } from '../utils/zenTaskAvailability';
import { getSubtaskProgress, normalizeSubtasks } from '../utils/subtasks';
import { normalizeFontConfig } from '../utils/fontConfig';

interface Props { onClose: () => void }
interface Completion { task: Task; index: number; phase: 'saving' | 'exiting'; saved: boolean }

export default function ZenMode({ onClose }: Props) {
  const { t } = useI18n();
  const { settings, setZenMode, toggleIsPinned } = useSettingsStore();
  const reducedMotion = useReducedMotion();
  const appearance = normalizeZenModeSettings(settings.zenMode);
  const { tasks, loading, loadTasks, toggleTaskComplete, updateTask, hideCelebration } = useTaskStore(
    useShallow((state) => ({
      tasks: state.tasks, loading: state.loading,
      loadTasks: state.loadTasks, toggleTaskComplete: state.toggleTaskComplete,
      updateTask: state.updateTask, hideCelebration: state.hideCelebration,
    })),
  );
  const [showAppearance, setShowAppearance] = useState(false);
  const [activeSubtaskTaskId, setActiveSubtaskTaskId] = useState<string | null>(null);
  const [completion, setCompletion] = useState<Completion | null>(null);
  const completing = useRef(false);
  const appearanceButton = useRef<HTMLButtonElement>(null);
  const subtaskAnchorRef = useRef<HTMLButtonElement | null>(null);
  const subtaskButtonsRef = useRef(new Map<string, HTMLButtonElement>());
  const subtaskPopoverId = useId();
  const pendingTasks = useMemo(() => tasks.filter(isZenTaskAvailable)
    .sort((a, b) => (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0)), [tasks]);
  const displayedTasks = useMemo(() => {
    if (!completion || pendingTasks.some((task) => task.id === completion.task.id)) return pendingTasks;
    // Keep the saved row in place until its strike-through and exit animation finish.
    const rows = [...pendingTasks];
    rows.splice(Math.min(completion.index, rows.length), 0, completion.task);
    return rows;
  }, [pendingTasks, completion]);

  const activeSubtaskTask = useMemo(
    () => (activeSubtaskTaskId ? displayedTasks.find((task) => task.id === activeSubtaskTaskId) ?? null : null),
    [activeSubtaskTaskId, displayedTasks],
  );

  function toggleSubtaskPopover(taskId: string) {
    const button = subtaskButtonsRef.current.get(taskId);
    if (!button) return;
    subtaskAnchorRef.current = button;
    setActiveSubtaskTaskId(current => current === taskId ? null : taskId);
  }

  const openAppearance = () => {
    setActiveSubtaskTaskId(null);
    setShowAppearance(true);
  };

  useEffect(() => {
    if (activeSubtaskTaskId && (!activeSubtaskTask || getSubtaskProgress(activeSubtaskTask.subtasks).total === 0)) {
      setActiveSubtaskTaskId(null);
    }
  }, [activeSubtaskTaskId, activeSubtaskTask]);

  useEffect(() => { void loadTasks(); }, [loadTasks]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || document.querySelector('[aria-modal="true"]')) return;
      if (activeSubtaskTaskId) {
        event.preventDefault();
        setActiveSubtaskTaskId(null);
        subtaskAnchorRef.current?.focus({ preventScroll: true });
      } else if (showAppearance) {
        setShowAppearance(false);
        appearanceButton.current?.focus();
      } else { void setZenMode({ active: false }); }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [setZenMode, showAppearance, activeSubtaskTaskId]);

  const finishCompletion = () => {
    setCompletion(null);
    completing.current = false;
  };
  useEffect(() => {
    if (completion?.phase !== 'saving') return;
    // Finish a full turn before showing success, even when persistence is instant.
    const timer = window.setInterval(() => {
      setCompletion((current) => current?.phase === 'saving' && current.saved
        ? { ...current, phase: 'exiting' } : current);
    }, MOTION.zenSaving);
    return () => window.clearInterval(timer);
  }, [completion?.phase]);
  useEffect(() => {
    if (completion?.phase !== 'exiting') return;
    // Keep a completion pause even when interface animation is disabled.
    const timer = window.setTimeout(() => {
      setCompletion(null);
      completing.current = false;
    }, reducedMotion ? MOTION.zenReducedFallback : MOTION.zenExitFallback);
    return () => window.clearTimeout(timer);
  }, [completion, reducedMotion]);

  const completeTask = async (task: Task, index: number) => {
    if (completing.current) return;
    completing.current = true;
    setCompletion({ task, index, phase: 'saving', saved: false });
    try {
      await toggleTaskComplete(task.id);
      // A failed save leaves the row intact, with no completion animation.
      if (useTaskStore.getState().tasks.find((item) => item.id === task.id)?.completed) {
        setCompletion((current) => current ? { ...current, saved: true } : null);
      } else { finishCompletion(); }
    } catch (error) {
      console.error('Complete Zen task failed:', error);
      finishCompletion();
    } finally {
      hideCelebration();
    }
  };

  const fonts = normalizeFontConfig(settings.fontConfig);
  useNativeZenPanel({
    appearance: { ...appearance, fontSize: appearance.fontSize * (settings.fontScale ?? 100) / 100 },
    pinned: settings.isPinned,
    exitIcon: zenOffSvg,
    toolbarIcons: ZEN_TOOLBAR_ICONS,
    motion: !reducedMotion,
    brandFont: fonts.en,
    taskFont: { zh: fonts.zh, en: fonts.en },
    labels: {
      settings: t('zen.appearance'),
      pin: t(settings.isPinned ? 'nav.unpinWindow' : 'nav.pinWindow'),
      exit: t('zen.returnFull'),
      exitShortcut: t('zen.exitShortcut'),
      close: t('nav.closeApp'),
      recurring: t('zen.recurring'),
      empty: t(loading ? 'zen.loading' : 'zen.empty'),
    },
    tasks: displayedTasks.map(task => {
      const phase = completion?.task.id === task.id ? completion.phase : undefined;
      const progress = getSubtaskProgress(task.subtasks);
      return {
        id: task.id,
        title: task.title,
        actionLabel: phase ? t(phase === 'saving' ? 'zen.completing' : 'zen.completed') : t('zen.complete', { title: task.title }),
        recurring: !!task.recurrence,
        busy: completion !== null,
        done: phase === 'exiting',
        subtasks: progress.total ? {
          caption: `${progress.completed}/${progress.total}`,
          label: t('zen.subtasks', { completed: progress.completed, total: progress.total }),
        } : undefined,
      };
    }),
  }, showAppearance || Boolean(activeSubtaskTask), (event) => {
    if (event.action === 'settings') openAppearance();
    else if (event.action === 'pin') void toggleIsPinned();
    else if (event.action === 'exit') void setZenMode({ active: false });
    else if (event.action === 'close') onClose();
    else if (event.action === 'subtasks' && event.taskId) {
      subtaskButtonsRef.current.get(event.taskId)?.scrollIntoView?.({ block: 'nearest' });
      toggleSubtaskPopover(event.taskId);
    }
    else if (event.action === 'task') {
      const index = displayedTasks.findIndex(task => task.id === event.taskId);
      if (index >= 0 && !completion && useTaskStore.getState().tasks.some(task => task.id === event.taskId && isZenTaskAvailable(task))) {
        void completeTask(displayedTasks[index], index);
      }
    }
  });

  const standaloneConfiguration = isAppStore && isDesktopRuntime && showAppearance;
  return (
    <div className={`zen-mode${standaloneConfiguration ? ' zen-mode--configuration' : ''}`} style={zenModeStyle(appearance)}>
      {!standaloneConfiguration && <>
      <header className="zen-toolbar" onMouseDown={startWindowDragging}>
        <span className="zen-drag-label">SemiDone</span>
        <div className="zen-toolbar-actions">
          <button type="button" ref={appearanceButton} title={t('zen.appearance')} aria-label={t('zen.appearance')}
            aria-expanded={showAppearance} aria-controls="zen-appearance-panel"
            onClick={() => showAppearance ? setShowAppearance(false) : openAppearance()}><ZenToolbarIcon name="settings" /></button>
          <button type="button" className="zen-icon-only" title={settings.isPinned ? t('nav.unpinWindow') : t('nav.pinWindow')}
            aria-label={settings.isPinned ? t('nav.unpinWindow') : t('nav.pinWindow')} aria-pressed={settings.isPinned}
            onClick={() => void toggleIsPinned()}><ZenToolbarIcon name={settings.isPinned ? 'pin' : 'pinOff'} /></button>
          <button type="button" className="zen-icon-only" title={t('zen.exitShortcut')} aria-label={t('zen.returnFull')} aria-pressed={true}
            onClick={() => void setZenMode({ active: false })}><ZenIcon variant="off" size={20} /></button>
          <button type="button" title={t('nav.closeApp')} aria-label={t('nav.closeApp')} onClick={onClose}><X size={15} /></button>
        </div>
      </header>
      </>}
      {showAppearance && (
        <Surface role="dialog" material="solid" htmlRole="region" id="zen-appearance-panel" aria-label={t('zen.appearance')} className="zen-appearance-panel">
          <div className="zen-appearance-heading" onMouseDown={startWindowDragging}><h2>{t('zen.appearance')}</h2>
            <button type="button" aria-label={t('zen.closeAppearance')} onClick={() => {
              setShowAppearance(false);
              appearanceButton.current?.focus();
            }}><X size={16} /></button>
          </div>
          <div className="zen-appearance-scroll">
            <ZenModeAppearance settings={appearance} onChange={(updates) => void setZenMode(updates)} />
          </div>
        </Surface>
      )}
      {!standaloneConfiguration && <main className="zen-task-list" aria-label={t('zen.pending')} aria-busy={loading}>
        {loading ? <p className="zen-empty" role="status">{t('zen.loading')}</p>
          : displayedTasks.length === 0 ? <p className="zen-empty" role="status">{t('zen.empty')}</p>
          : <ul>
            {displayedTasks.map((task, index) => {
              const current = completion?.task.id === task.id ? completion : null;
              const subtaskProgress = getSubtaskProgress(task.subtasks);
              return (
                <li key={task.id} className={`zen-task-row${current?.phase === 'exiting' ? ' is-exiting' : ''}`}
                  onAnimationEnd={(event) => {
                    if (event.target === event.currentTarget && current?.phase === 'exiting') finishCompletion();
                  }}>
                  <div className="zen-task-content">
                    <span className={`zen-task-toggle${current ? ` is-${current.phase}` : ''}`}>
                      <input type="checkbox" checked={current?.phase === 'exiting'} disabled={completion !== null}
                        aria-label={t('zen.complete', { title: task.title })} aria-busy={current?.phase === 'saving'}
                        onChange={() => void completeTask(task, index)} />
                      <svg viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor"
                        strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                        {!current ? <rect x="1.5" y="1.5" width="17" height="17" rx="4" /> : <>
                          <circle className="zen-task-progress" cx="10" cy="10" r="8" />
                          <path className="zen-task-check" d="m5.5 10 3 3 6-6" pathLength="1" />
                        </>}
                      </svg>
                      {current && <span className="sr-only" role="status">
                        {current.phase === 'saving' ? t('zen.completing') : t('zen.completed')}
                      </span>}
                    </span>
                    {task.recurrence && <span className="zen-task-recurrence" role="img" aria-label={t('zen.recurring')} title={t('zen.recurring')}><Repeat size={13} /></span>}
                    <span className="zen-task-title">{task.title}</span>
                    {subtaskProgress.total > 0 && (
                      <button
                        type="button"
                        ref={(element) => {
                          if (element) {
                            subtaskButtonsRef.current.set(task.id, element);
                            if (activeSubtaskTaskId === task.id) {
                              subtaskAnchorRef.current = element;
                            }
                          } else {
                            subtaskButtonsRef.current.delete(task.id);
                          }
                        }}
                        className={`zen-task-subtasks${subtaskProgress.allCompleted ? ' is-complete' : ''}`}
                        aria-haspopup="dialog"
                        aria-expanded={activeSubtaskTaskId === task.id}
                        aria-controls={activeSubtaskTaskId === task.id ? subtaskPopoverId : undefined}
                        aria-label={t('zen.subtasks', { completed: subtaskProgress.completed, total: subtaskProgress.total })}
                        title={t('zen.subtaskProgress', { completed: subtaskProgress.completed, total: subtaskProgress.total })}
                        onClick={(event) => {
                          event.stopPropagation();
                          toggleSubtaskPopover(task.id);
                        }}
                      >
                        {subtaskProgress.completed}/{subtaskProgress.total}
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>}
      </main>}
      {activeSubtaskTask && getSubtaskProgress(activeSubtaskTask.subtasks).total > 0 && (
        <SubtaskPopover
          open
          material="solid"
          dialogClassName="ui-overlay-dialog--zen-subtasks"
          onClose={() => setActiveSubtaskTaskId(null)}
          anchor={subtaskAnchorRef}
          returnFocus={subtaskAnchorRef}
          id={subtaskPopoverId}
          taskId={activeSubtaskTask.id}
          taskTitle={activeSubtaskTask.title}
          subtasks={activeSubtaskTask.subtasks}
          readOnly={activeSubtaskTask.completed || completion?.task.id === activeSubtaskTask.id}
          onUpdateSubtasks={async (nextSubtasks) => {
            const result = await updateTask(activeSubtaskTask.id, { subtasks: normalizeSubtasks(nextSubtasks) });
            return result !== false;
          }}
        />
      )}
    </div>
  );
}
