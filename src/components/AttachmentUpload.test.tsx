// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import AttachmentUpload from './AttachmentUpload';
import QuickAddTask from './QuickAddTask';
import type { Attachment } from '../types';

vi.mock('sonner', () => ({
  toast: {
    error: vi.fn(),
    success: vi.fn(),
  },
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('AttachmentUpload simplified prompt', () => {
  it('renders a clean two-line upload prompt with dynamic limits and without Ctrl+V text', () => {
    const existing: Attachment[] = [
      {
        id: 'att-1',
        name: 'notes.txt',
        size: 1024 * 512,
        type: 'text/plain',
        createdAt: '2026-01-01T00:00:00Z',
      },
    ];

    render(
      <AttachmentUpload
        attachments={existing}
        onChange={vi.fn()}
        maxSize={10 * 1024 * 1024}
        totalMaxSize={50 * 1024 * 1024}
      />,
    );

    expect(screen.getByText('点击、拖拽或粘贴上传')).toBeVisible();
    expect(screen.getByText('单文件 ≤10MB · 已用 512.0 KB / 50MB')).toBeVisible();
    expect(screen.queryByText(/Ctrl\+V/)).not.toBeInTheDocument();
    expect(screen.queryByText(/支持任意文件类型/)).not.toBeInTheDocument();
  });
});

describe('QuickAddTask upload prompt, paste support, and description resize handle', () => {
  it('matches the simplified upload prompt, supports clipboard file paste, and shows description grip', async () => {
    render(<QuickAddTask onClose={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: '显示高级选项' }));

    expect(screen.getByText('点击、拖拽或粘贴上传')).toBeVisible();
    expect(screen.getByText('单文件 ≤10MB · 已用 0 B / 50MB')).toBeVisible();
    expect(screen.getByRole('separator', { name: '拖动调整待办描述高度' })).toBeVisible();

    const pastedFile = new File(['hello world'], 'screenshot.png', { type: 'image/png' });
    const pasteEvent = new Event('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(pasteEvent, 'clipboardData', {
      value: {
        items: [
          {
            kind: 'file',
            getAsFile: () => pastedFile,
          },
        ],
        files: [pastedFile],
      },
    });

    fireEvent(document, pasteEvent);

    await waitFor(() => {
      expect(screen.getByText('screenshot.png')).toBeVisible();
      expect(screen.getByText('单文件 ≤10MB · 已用 11 B / 50MB')).toBeVisible();
    });
  });

  it('does not block plain text paste into title, description, or subtask inputs', () => {
    render(<QuickAddTask onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: '显示高级选项' }));

    const targets = [
      screen.getByRole('textbox', { name: '待办标题' }),
      screen.getByRole('textbox', { name: '待办描述' }),
      screen.getByRole('textbox', { name: '添加子任务' }),
    ];

    for (const target of targets) {
      const textPaste = new Event('paste', { bubbles: true, cancelable: true });
      Object.defineProperty(textPaste, 'clipboardData', {
        value: {
          items: [
            {
              kind: 'string',
              type: 'text/plain',
              getAsFile: () => null,
            },
          ],
          files: [],
        },
      });
      target.dispatchEvent(textPaste);
      expect(textPaste.defaultPrevented).toBe(false);
    }

    expect(screen.queryByText(/已添加附件/)).not.toBeInTheDocument();
  });
});
