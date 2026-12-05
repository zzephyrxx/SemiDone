// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import MarkdownContent from './MarkdownContent';

const mocks = vi.hoisted(() => ({
  openExternalUrl: vi.fn().mockResolvedValue(undefined),
  toastError: vi.fn(),
}));

vi.mock('../utils/openExternalUrl', () => ({
  openExternalUrl: mocks.openExternalUrl,
}));

vi.mock('sonner', () => ({
  toast: {
    error: mocks.toastError,
    success: vi.fn(),
    info: vi.fn(),
  },
}));

beforeEach(() => {
  mocks.openExternalUrl.mockReset().mockResolvedValue(undefined);
  mocks.toastError.mockReset();
});

afterEach(() => {
  cleanup();
  document.getElementById('markdown-select-test-styles')?.remove();
  vi.restoreAllMocks();
});

describe('MarkdownContent', () => {
  it('renders full GFM syntax including headings, lists, task lists, code, blockquote, hr, table, and links', () => {
    const md = [
      '# 标题一',
      '## 标题二',
      '### 标题三',
      '#### 标题四',
      '##### 标题五',
      '###### 标题六',
      '',
      '包含 **加粗**、*斜体*、~~删除线~~ 与 `inline_code`。',
      '',
      '- 无序项',
      '1. 有序项',
      '',
      '- [x] 已勾选任务',
      '- [ ] 未勾选任务',
      '',
      '```ts',
      'const value = 42;',
      '```',
      '',
      '> 一段引用',
      '',
      '---',
      '',
      '| 名称 | 说明 |',
      '| --- | --- |',
      '| SemiDone | 桌面待办 |',
      '',
      '访问 [官网](https://example.com/home) 或 [发邮件](mailto:hi@example.com)',
    ].join('\n');

    const { container } = render(<MarkdownContent content={md} />);

    for (let level = 1; level <= 6; level += 1) {
      expect(container.querySelector(`h${level}`)).toBeInTheDocument();
    }
    expect(container.querySelector('strong')).toHaveTextContent('加粗');
    expect(container.querySelector('em')).toHaveTextContent('斜体');
    expect(container.querySelector('del')).toHaveTextContent('删除线');
    expect(container.querySelector('p code')).toHaveTextContent('inline_code');
    expect(container.querySelector('pre code')).toHaveTextContent('const value = 42;');
    expect(container.querySelector('blockquote')).toHaveTextContent('一段引用');
    expect(container.querySelector('hr')).toBeInTheDocument();
    expect(container.querySelector('.markdown-table-wrap table')).toBeInTheDocument();
    expect(container.querySelector('th')).toHaveTextContent('名称');
    expect(container.querySelector('td')).toHaveTextContent('SemiDone');

    const checkboxes = container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]');
    expect(checkboxes).toHaveLength(2);
    expect(checkboxes[0].checked).toBe(true);
    expect(checkboxes[0].disabled).toBe(true);
    expect(checkboxes[1].checked).toBe(false);
    expect(checkboxes[1].disabled).toBe(true);

    expect(screen.getByRole('link', { name: '官网' })).toHaveAttribute('href', 'https://example.com/home');
    expect(screen.getByRole('link', { name: '发邮件' })).toHaveAttribute('href', 'mailto:hi@example.com');
  });

  it('blocks raw HTML injection and dangerous URL protocols (XSS defense)', () => {
    const malicious = [
      '<script>window.__xss = true;</script>',
      '<img src="x" onerror="window.__xss = true" />',
      '<a href="javascript:alert(1)">raw-html-link</a>',
      '[JS链接](javascript:alert(1))',
      '[Data链接](data:text/html,<script>alert(1)</script>)',
      '[VBS链接](vbscript:msgbox(1))',
      '[File链接](file:///etc/passwd)',
      '![恶意图片](data:image/svg+xml;base64,PHN2Zz4=)',
    ].join('\n\n');

    const { container } = render(<MarkdownContent content={malicious} />);

    expect(container.querySelector('script')).not.toBeInTheDocument();
    expect(container.querySelector('img')).not.toBeInTheDocument();
    expect(container.querySelector('a')).not.toBeInTheDocument();

    const blockedLink = screen.getByText('JS链接');
    expect(blockedLink.tagName).toBe('SPAN');
    fireEvent.click(blockedLink);
    expect(mocks.openExternalUrl).not.toHaveBeenCalled();

    expect(screen.getByText('恶意图片')).toBeInTheDocument();
  });

  it('prevents default navigation, stops propagation, and opens safe links via openExternalUrl', async () => {
    const parentClick = vi.fn();
    render(
      <div onClick={parentClick}>
        <MarkdownContent content="查看 [项目地址](https://github.com/zzephyrxx/SemiDone)" />
      </div>,
    );

    const link = screen.getByRole('link', { name: '项目地址' });
    const clickEvent = new MouseEvent('click', { bubbles: true, cancelable: true });
    link.dispatchEvent(clickEvent);

    expect(clickEvent.defaultPrevented).toBe(true);
    expect(parentClick).not.toHaveBeenCalled();
    expect(mocks.openExternalUrl).toHaveBeenCalledWith('https://github.com/zzephyrxx/SemiDone');

    mocks.openExternalUrl.mockRejectedValueOnce(new Error('opener failed'));
    fireEvent.click(link);
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledWith('打开链接失败，请重试'));

    // Middle-click (auxclick button=1) also prevents WebView navigation and opens externally
    mocks.openExternalUrl.mockClear();
    const middleClick = new MouseEvent('auxclick', { bubbles: true, cancelable: true, button: 1 });
    link.dispatchEvent(middleClick);
    expect(middleClick.defaultPrevented).toBe(true);
    expect(mocks.openExternalUrl).toHaveBeenCalledWith('https://github.com/zzephyrxx/SemiDone');
  });

  it('overrides global user-select: none inside #root so notes and code remain selectable', () => {
    const style = document.createElement('style');
    style.id = 'markdown-select-test-styles';
    const indexCss = readFileSync(resolve('src/index.css'), 'utf8');
    const markdownCss = readFileSync(resolve('src/styles/markdown.css'), 'utf8');
    style.textContent = `${indexCss}\n${markdownCss}`;
    document.head.append(style);

    const { container } = render(
      <div id="root">
        <MarkdownContent content={'普通段落\n\n```js\nconst copyMe = true;\n```'} />
      </div>,
    );

    const wrapper = container.querySelector('.markdown-content')!;
    const code = container.querySelector('pre code')!;
    expect(getComputedStyle(wrapper).userSelect).toBe('text');
    expect(getComputedStyle(code).userSelect).toBe('text');
  });
});
