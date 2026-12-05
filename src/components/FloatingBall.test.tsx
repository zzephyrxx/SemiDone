// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import FloatingBall from './FloatingBall';
import { useSettingsStore } from '../store/settingsStore';
const native = vi.hoisted(() => ({ desktop: false, appStore: false, drag: vi.fn() }));
vi.mock('../api/tauri', async original => ({
  ...await original<typeof import('../api/tauri')>(),
  get isDesktopRuntime() { return native.desktop; },
}));
vi.mock('../services/floatingWindowDrag', () => ({ dragFloatingWindow: native.drag }));
vi.mock('../platform/distribution', () => ({ get isAppStore() { return native.appStore; } }));
beforeEach(() => {
  native.desktop = false;
  native.appStore = false;
  native.drag.mockReset().mockResolvedValue(null);
  document.body.className = '';
  document.documentElement.style.removeProperty('--window-opacity');
  document.documentElement.setAttribute('data-theme', 'light');
  useSettingsStore.setState(state => ({
    settings: { ...state.settings, animationsEnabled: false, floatingBallAnimationEnabled: false },
  }));
});

afterEach(cleanup);
it('sizes the Store logo reveal to the 60px floating window and the 30px snapped window', () => {
  native.appStore = true;
  useSettingsStore.setState(state => ({
    settings: { ...state.settings, animationsEnabled: true, floatingBallAnimationEnabled: true, isEdgeSnapped: false },
  }));
  const { container } = render(<FloatingBall onExpand={vi.fn()} />);
  expect(container.querySelector('img[aria-hidden="true"]')).not.toBeInTheDocument();
  expect(container.querySelector('.floating-ball-logo')).toHaveStyle({ width: '114px', left: '-27px' });
  act(() => useSettingsStore.setState(state => ({ settings: { ...state.settings, isEdgeSnapped: true } })));
  expect(container.querySelector('.floating-ball-logo')).toHaveStyle({ width: '57px', left: '-13px' });
});

it('keeps the liquid glass logo animation independent of interface animations', () => {
  useSettingsStore.setState(state => ({
    settings: { ...state.settings, animationsEnabled: false, floatingBallAnimationEnabled: true },
  }));
  document.documentElement.dataset.uiMotion = 'false';
  const { container } = render(<FloatingBall onExpand={vi.fn()} />);
  expect(container.querySelector('.liquid-glass-logo')).toBeInTheDocument();

  act(() =>
    useSettingsStore.setState(state => ({
      settings: { ...state.settings, floatingBallAnimationEnabled: false },
    })),
  );
  expect(container.querySelector('.liquid-glass-logo')).not.toBeInTheDocument();
  expect(screen.getByAltText('事半·SemiDone')).toBeVisible();

  act(() =>
    useSettingsStore.setState(state => ({
      settings: { ...state.settings, animationsEnabled: false, floatingBallAnimationEnabled: true },
    })),
  );
  expect(container.querySelector('.liquid-glass-logo')).toBeInTheDocument();
  delete document.documentElement.dataset.uiMotion;
});

it('does not touch body.transparent-mode, --window-opacity, or data-theme on mount or unmount', () => {
  document.documentElement.setAttribute('data-theme', 'light');
  const { unmount } = render(<FloatingBall onExpand={vi.fn()} />);
  expect(document.body.classList.contains('transparent-mode')).toBe(false);
  expect(document.documentElement.style.getPropertyValue('--window-opacity')).toBe('');
  expect(document.documentElement.getAttribute('data-theme')).toBe('light');
  unmount();
  expect(document.body.classList.contains('transparent-mode')).toBe(false);
  expect(document.documentElement.style.getPropertyValue('--window-opacity')).toBe('');
  expect(document.documentElement.getAttribute('data-theme')).toBe('light');
});

it('allows floating-ball animation to be disabled independently of interface animations', () => {
  useSettingsStore.setState(state => ({
    settings: { ...state.settings, animationsEnabled: true, floatingBallAnimationEnabled: false },
  }));
  const { container } = render(<FloatingBall onExpand={vi.fn()} />);
  expect(container.querySelector('.liquid-glass-logo')).not.toBeInTheDocument();
  expect(screen.getByAltText('事半·SemiDone')).toBeVisible();
});

it('blocks floating-ball context menus and right-button dragging while retaining left-click expansion', () => {
  useSettingsStore.setState(state => ({
    settings: { ...state.settings, collapseMode: 'floating', isEdgeSnapped: false, floatingBallAnimationEnabled: false },
  }));
  const expand = vi.fn(), context = vi.fn();
  render(<div onContextMenu={context}><FloatingBall onExpand={expand} onClose={vi.fn()} /></div>);
  const image = screen.getByAltText('事半·SemiDone');
  expect(fireEvent.contextMenu(image)).toBe(false);
  expect(context).not.toHaveBeenCalled();
  fireEvent.mouseDown(image, { button: 2 });
  expect(image.parentElement).not.toHaveClass('cursor-grabbing');
  fireEvent.click(image, { button: 2 });
  expect(expand).not.toHaveBeenCalled();
  fireEvent.click(image, { button: 0 });
  expect(expand).toHaveBeenCalledOnce();
});

it('starts native movement only after a left drag and does not expand on the release click', async () => {
  native.desktop = true;
  useSettingsStore.setState(state => ({
    settings: { ...state.settings, collapseMode: 'floating', isEdgeSnapped: false, floatingBallAnimationEnabled: false },
  }));
  const expand = vi.fn();
  render(<FloatingBall onExpand={expand} onClose={vi.fn()} />);
  const image = screen.getByAltText('事半·SemiDone');
  fireEvent.mouseDown(image, { button: 2, clientX: 10, clientY: 10 });
  fireEvent.mouseMove(document, { clientX: 20, clientY: 20 });
  expect(native.drag).not.toHaveBeenCalled();
  fireEvent.mouseDown(image, { button: 0, clientX: 10, clientY: 10 });
  fireEvent.mouseMove(document, { clientX: 11, clientY: 11 });
  expect(native.drag).not.toHaveBeenCalled();
  await act(async () => { fireEvent.mouseMove(document, { clientX: 20, clientY: 20 }); });
  expect(native.drag).toHaveBeenCalledOnce();
  fireEvent.click(image);
  expect(expand).not.toHaveBeenCalled();
  fireEvent.mouseDown(image, { button: 0, clientX: 10, clientY: 10 });
  fireEvent.mouseUp(document);
  fireEvent.click(image);
  expect(expand).toHaveBeenCalledOnce();
});

it('renders the static logo immediately on first frame even when WebGL floating animation is enabled', () => {
  document.documentElement.setAttribute('data-theme', 'light');
  useSettingsStore.setState(state => ({
    settings: { ...state.settings, animationsEnabled: true, floatingBallAnimationEnabled: true, isEdgeSnapped: false },
  }));
  const { container } = render(<FloatingBall onExpand={vi.fn()} />);
  const staticLogo = container.querySelector('.floating-ball-static-logo');
  const webglLogo = container.querySelector('.floating-ball-logo');
  expect(staticLogo).toBeInTheDocument();
  expect(staticLogo).toHaveAttribute('src', '/Logo3D.png');
  expect(webglLogo).toBeInTheDocument();
  expect(document.documentElement.getAttribute('data-theme')).toBe('light');
});
