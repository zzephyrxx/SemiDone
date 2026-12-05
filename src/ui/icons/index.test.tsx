// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Check, GripVertical, Paintbrush } from './index';
import { useSettingsStore } from '../../store/settingsStore';

// Model the registry's imperative API, including its animated return to rest.
vi.mock('./vendor/check', async () => {
  const React = await import('react');
  return { CheckIcon: React.forwardRef(function CheckIcon(_, ref) {
    const [pose, setPose] = React.useState('rest');
    React.useImperativeHandle(ref, () => ({
      startAnimation: () => setPose('playing'),
      stopAnimation: () => setPose('returning'),
    }));
    return <svg data-testid="glyph" data-pose={pose} />;
  }) };
});
beforeEach(() => useSettingsStore.setState(state => ({ settings: { ...state.settings, animationsEnabled: true } })));
afterEach(cleanup);
it('animates for pointer and keyboard interaction only while enabled', () => {
  render(<nav className="workspace-nav"><button>Complete<Check /></button></nav>);
  const button = screen.getByRole('button');
  fireEvent.mouseEnter(button);
  expect(screen.getByTestId('glyph')).toHaveAttribute('data-pose', 'playing');
  fireEvent.mouseLeave(button);
  expect(screen.getByTestId('glyph')).toHaveAttribute('data-pose', 'returning');
  fireEvent.focusIn(button);
  expect(screen.getByTestId('glyph')).toHaveAttribute('data-pose', 'playing');
  act(() => useSettingsStore.setState(state => ({ settings: { ...state.settings, animationsEnabled: false } })));
  expect(screen.getByTestId('glyph')).toHaveAttribute('data-pose', 'rest');
  fireEvent.mouseEnter(button); fireEvent.focusIn(button); fireEvent.focusOut(button);
  expect(screen.getByTestId('glyph')).toHaveAttribute('data-pose', 'rest');
  act(() => useSettingsStore.setState(state => ({ settings: { ...state.settings, animationsEnabled: true } })));
  fireEvent.focusIn(button);
  expect(screen.getByTestId('glyph')).toHaveAttribute('data-pose', 'playing');
});
it('renders disabled icons in their resting pose from the first frame', () => {
  useSettingsStore.setState(state => ({ settings: { ...state.settings, animationsEnabled: false } }));
  render(<a href="#tasks"><Check />Tasks</a>);
  fireEvent.mouseEnter(screen.getByRole('link'));
  expect(screen.getByTestId('glyph')).toHaveAttribute('data-pose', 'rest');
});

it('keeps icons outside navigation and selected settings static', () => {
  render(<button>Other action<Check /></button>);
  fireEvent.mouseEnter(screen.getByRole('button')); fireEvent.focusIn(screen.getByRole('button'));
  expect(screen.getByTestId('glyph')).toHaveAttribute('data-pose', 'rest');
});

it('renders GripVertical as a 3-row x 2-column six-dot drag icon', () => {
  const { container } = render(<GripVertical size={14} />);
  const circles = Array.from(container.querySelectorAll('circle'));
  expect(circles).toHaveLength(6);
  const coords = circles.map((c) => [Number(c.getAttribute('cx')), Number(c.getAttribute('cy'))]);
  expect(coords).toEqual([
    [9, 5],
    [15, 5],
    [9, 12],
    [15, 12],
    [9, 19],
    [15, 19],
  ]);
});

it('renders Paintbrush as a Lucide-style diagonal brush glyph', () => {
  const { container } = render(<Paintbrush size={20} />);
  const icon = container.querySelector('[data-animated-icon="paintbrush"]');
  expect(icon).toBeInTheDocument();
  expect(icon?.querySelectorAll('path').length).toBeGreaterThanOrEqual(3);
});
