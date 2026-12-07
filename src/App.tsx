import { createBrowserRouter, RouterProvider, type RouteObject } from 'react-router-dom'
import { useI18n } from './i18n';
import { useEffect, useState } from 'react'
import Layout from './components/Layout';
import Home from './pages/Home';
import TaskDetail from './pages/TaskDetail';
import Other from './pages/Other';
import UsageStats from './pages/UsageStats';
import TaskCalendar from './pages/TaskCalendar';
import StartupTip from './components/StartupTip';
import SyncModal from './components/settings/SyncModal';
import { useGlobalInteractionGuards } from './hooks/useGlobalInteractionGuards';
import { usePinnedWindowGuard } from './hooks/usePinnedWindowGuard';
import { useSettingsStore } from './store/settingsStore'
import { useSyncStore } from './store/syncStore'
import { useUpdateStore } from './store/updateStore'
import { isAppStore } from './platform/distribution'
import { Toaster } from 'sonner'
import { TooltipLayer } from './ui/TooltipLayer';
import { useNativePinMode } from './hooks/useNativePinMode';
import LiquidGlassRuntime from './components/LiquidGlassRuntime';

const appRoutes: RouteObject[] = [
  {
    path: '/',
    element: <Layout />,
    children: [
      { index: true, element: <Home /> },
      { path: 'task/:id', element: <TaskDetail /> },
      { path: 'settings', element: <Other /> },
      { path: 'usage-stats', element: <UsageStats /> },
      { path: 'task-calendar', element: <TaskCalendar /> },
    ],
  },
];

function App() {
  const { t } = useI18n();
  const [router] = useState(() => createBrowserRouter(appRoutes));
  useGlobalInteractionGuards();
  const isPinned = useSettingsStore(state => state.settings.isPinned);
  usePinnedWindowGuard(isPinned);
  const theme = useSettingsStore(state => state.settings.theme);
  const loadSettings = useSettingsStore(state => state.loadSettings);
  const compact = useSettingsStore(state => state.settings.collapseMode !== 'expanded');
  const zenModeActive = useSettingsStore(state => state.settings.zenMode?.enabled === true && state.settings.zenMode.active && state.settings.collapseMode === 'expanded');

  useEffect(() => {
    loadSettings()
  }, [loadSettings])

  useEffect(() => {
    void useSyncStore.getState().init();
  }, [])

  useEffect(() => {
    if (isAppStore) return;
    void useUpdateStore.getState().checkOnStartup();
  }, [])

  useNativePinMode(zenModeActive || compact);
  useEffect(() => {
    document.documentElement.dataset.zenMode = String(zenModeActive);
    return () => { delete document.documentElement.dataset.zenMode; };
  }, [zenModeActive]);

  useEffect(() => {
    const root = document.documentElement;

    // Handle Tailwind's dark mode class
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }

    // Set data-theme for other theme variations (like 'pink')
    root.setAttribute('data-theme', theme);

    // Add a class to the body for smooth transitions
    document.body.classList.add('theme-transition');
  }, [theme]);

  return (
    <>
      <LiquidGlassRuntime />
      <RouterProvider router={router} />
      <StartupTip />
      <SyncModal />
      <TooltipLayer />
      {!compact && <Toaster containerAriaLabel={t('app.notifications')} richColors position="top-center" duration={2000} />}
    </>
  );
}

export default App
