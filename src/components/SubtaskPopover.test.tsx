// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { readFileSync } from 'node:fs';
import { useRef, useState } from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useSettingsStore } from '../store/settingsStore';
import SubtaskPopover from './SubtaskPopover';

const longTitle = 'A'.repeat(180);

function LaunchPopover({ material = 'auto', save }: { material?: 'auto' | 'solid'; save: (items: unknown) => Promise<boolean> }) {
  const anchor = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  return (
    <main>
      <button ref={anchor} onClick={() => setOpen(true)}>Open</button>
      <SubtaskPopover open={open} material={material} onClose={() => setOpen(false)} anchor={anchor}
        taskId="task" taskTitle="Task" subtasks={[{ id: 'long', title: longTitle, completed: false, order: 0 }]}
        onUpdateSubtasks={save} />
    </main>
  );
}

afterEach(() => {
  cleanup();
  document.getElementById('subtask-popover-css')?.remove();
});

it.each(['auto', 'solid'] as const)('shares intrinsic width limits, external portal behavior, and circle-only completion (material=%s)', async (material) => {
  useSettingsStore.setState(state => ({ settings: { ...state.settings, animationsEnabled: false } }));
  const style = document.createElement('style');
  style.id = 'subtask-popover-css';
  style.textContent = readFileSync('src/styles/ui.css', 'utf8');
  document.head.append(style);
  const save = vi.fn().mockResolvedValue(true);
  const { container } = render(<LaunchPopover material={material} save={save} />);
  fireEvent.click(screen.getByRole('button', { name: 'Open' }));
  const dialog = screen.getByRole('dialog');
  const css = getComputedStyle(dialog);
  expect(css.width).toBe('max-content');
  expect(css.getPropertyValue('--subtask-popover-width')).toBe('276px');
  expect(css.getPropertyValue('--subtask-popover-limit').replace(/\s/g, '')).toBe('min(100%,var(--subtask-popover-width),var(--anchored-available-width,100%))');
  const sizingRule = Array.from(style.sheet!.cssRules).find((rule): rule is CSSStyleRule =>
    rule instanceof CSSStyleRule && rule.style.getPropertyValue('--subtask-popover-width') === '276px');
  expect(sizingRule?.style.getPropertyValue('min-width')).toBe('min(calc(var(--subtask-popover-width) * .65), var(--subtask-popover-limit))');
  expect(sizingRule?.style.getPropertyValue('max-width')).toBe('var(--subtask-popover-limit)');

  const title = within(dialog).getByText(longTitle);
  expect(getComputedStyle(title).overflowWrap).toBe('anywhere');
  fireEvent.click(title);
  fireEvent.click(title.closest('li')!);
  expect(save).not.toHaveBeenCalled();
  fireEvent.click(within(dialog).getByRole('checkbox'));
  expect(save).toHaveBeenCalledWith([expect.objectContaining({ completed: true })]);
  await within(dialog).findByRole('checkbox', { checked: true });

  expect(container).not.toContainElement(dialog);
  expect(dialog).toHaveAttribute('aria-modal', 'true');
  expect(dialog.querySelector('.ui-surface')).toHaveAttribute('data-material', material === 'solid' ? 'solid' : 'glass');
  fireEvent.scroll(within(dialog).getByRole('list'));
  expect(dialog).toBeInTheDocument();
  fireEvent.scroll(container.querySelector('main')!);
  expect(dialog).not.toBeInTheDocument();
});
