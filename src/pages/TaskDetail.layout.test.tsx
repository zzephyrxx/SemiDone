// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { useTaskStore } from '../store/taskStore';
import TaskDetail from './TaskDetail';
import type { Task } from '../types';

afterEach(() => { cleanup(); document.getElementById('detail-layout-styles')?.remove(); vi.restoreAllMocks(); });

it('wraps unbroken URLs in the detail view and editors without changing saved text', async () => {
  const url = 'https://example.com/' + 'a'.repeat(70);
  const description = url + '\n' + 'b'.repeat(160);
  const task: Task = { id: 'long-url', title: url, description, completed: false, priority: 'medium', createdAt: '', updatedAt: '' };
  const updateTask = vi.fn().mockResolvedValue(undefined);
  useTaskStore.setState({ tasks: [task], updateTask });
  const style = document.createElement('style'); style.id = 'detail-layout-styles';
  style.textContent = readFileSync(resolve('src/styles/workspace.css'), 'utf8');
  document.head.append(style);
  const view = render(<MemoryRouter initialEntries={['/task/long-url']}><Routes><Route path="/task/:id" element={<TaskDetail />} /></Routes></MemoryRouter>);
  expect(getComputedStyle(view.container.querySelector('.task-detail-content')!).minWidth).toBe('0px');
  const heading = screen.getByRole('heading', { name: url });
  expect(getComputedStyle(heading).overflowWrap).toBe('anywhere');
  expect(getComputedStyle(view.container.querySelector('div.task-detail-text')!).overflowWrap).toBe('anywhere');
  fireEvent.click(screen.getByRole('button', { name: '编辑待办' }));
  for (const [name, value] of [['待办标题', url], ['待办描述', description]]) {
    const editor = screen.getByRole('textbox', { name });
    expect(editor.tagName).toBe('TEXTAREA');
    expect(editor).toHaveAttribute('wrap', 'soft');
    expect(editor).toHaveValue(value);
    expect(getComputedStyle(editor).overflowWrap).toBe('anywhere');
  }
  fireEvent.click(screen.getByRole('button', { name: '保存' }));
  await waitFor(() => expect(updateTask).toHaveBeenCalledWith(task.id, expect.objectContaining({ title: url, description })));
});

it('keeps empty descriptions compact and retains edit and delete actions as accessible icons', async () => {
  const task: Task = { id: 'empty-description', title: '只有标题的待办', description: '  \n ', completed: false, priority: 'medium', createdAt: '', updatedAt: '' };
  const deleteTask = vi.fn(), updateTask = vi.fn().mockResolvedValue(undefined);
  useTaskStore.setState({ tasks: [task], deleteTask, updateTask });
  const style = document.createElement('style'); style.id = 'detail-layout-styles';
  style.textContent = readFileSync(resolve('src/styles/workspace.css'), 'utf8'); document.head.append(style);
  const view = render(<MemoryRouter initialEntries={['/task/empty-description']}><Routes><Route path="/task/:id" element={<TaskDetail />} /></Routes></MemoryRouter>);
  const description = view.container.querySelector('.task-detail-description')!;
  expect(description).toHaveAttribute('data-empty', 'true');
  expect(description).toHaveTextContent('暂无描述');
  expect(getComputedStyle(description).minHeight).toBe('0px');
  for (const name of ['编辑待办', '删除待办']) {
    const button = screen.getByRole('button', { name });
    expect(button.textContent).toBe('');
    expect(button.querySelector('svg')).not.toBeNull();
  }
  fireEvent.click(screen.getByRole('button', { name: '删除待办' }));
  const confirmation = screen.getByRole('alertdialog', { name: '确认删除' });
  expect(confirmation).toBeVisible(); expect(deleteTask).not.toHaveBeenCalled();
  fireEvent.click(within(confirmation).getByRole('button', { name: '取消' }));
  fireEvent.click(screen.getByRole('button', { name: '编辑待办' }));
  expect(screen.getByRole('textbox', { name: '待办描述' })).toHaveAttribute('rows', '2');
  fireEvent.change(screen.getByRole('textbox', { name: '待办描述' }), { target: { value: '补充描述' } });
  fireEvent.click(screen.getByRole('button', { name: '保存' }));
  await waitFor(() => expect(updateTask).toHaveBeenCalledWith(task.id, expect.objectContaining({ description: '补充描述' })));
});

it('edits the deadline in the same date dialog used by task-card editing', async () => {
  const task: Task = { id: 'deadline', title: '修改日期', completed: false, priority: 'medium', dueDate: '2099-01-15T09:00', createdAt: '', updatedAt: '' };
  const updateTask = vi.fn().mockResolvedValue(undefined);
  useTaskStore.setState({ tasks: [task], updateTask });
  render(<MemoryRouter initialEntries={['/task/deadline']}><Routes><Route path="/task/:id" element={<TaskDetail />} /></Routes></MemoryRouter>);
  fireEvent.click(screen.getByRole('button', { name: '编辑待办' }));
  const trigger = document.querySelector<HTMLButtonElement>('button[aria-expanded]')!;
  fireEvent.click(trigger);
  const picker = screen.getByRole('group', { name: '选择截止日期' });
  const dateDialog = screen.getByRole('dialog', { name: '选择截止日期' });
  expect(dateDialog).toContainElement(picker);
  expect(document.querySelector('.task-detail-content')).not.toContainElement(dateDialog);
  expect(picker.querySelector('input[type="date"], input[type="time"]')).toBeNull();
  fireEvent.click(within(picker).getByRole('button', { name: '2099年1月16日' }));
  fireEvent.change(within(picker).getByRole('spinbutton', { name: '小时' }), { target: { value: '17' } });
  fireEvent.change(within(picker).getByRole('spinbutton', { name: '分钟' }), { target: { value: '25' } });
  fireEvent.click(within(picker).getByRole('button', { name: '确定' }));
  expect(trigger).toHaveFocus();
  fireEvent.click(trigger);
  fireEvent.change(screen.getByRole('spinbutton', { name: '小时' }), { target: { value: '20' } });
  fireEvent.click(within(screen.getByRole('group', { name: '选择截止日期' })).getByRole('button', { name: '取消' }));
  fireEvent.click(screen.getByRole('button', { name: '保存' }));
  await waitFor(() => expect(updateTask).toHaveBeenCalledWith(task.id, expect.objectContaining({ dueDate: '2099-01-16T17:25' })));
});

it('sends an explicit deadline removal when clearing an existing deadline', async () => {
  const task: Task = { id: 'clear-deadline', title: '清除日期', completed: false, priority: 'medium', dueDate: '2099-01-15T09:00', createdAt: '', updatedAt: '' };
  const updateTask = vi.fn().mockResolvedValue(undefined);
  useTaskStore.setState({ tasks: [task], updateTask });
  render(<MemoryRouter initialEntries={['/task/clear-deadline']}><Routes><Route path="/task/:id" element={<TaskDetail />} /></Routes></MemoryRouter>);
  fireEvent.click(screen.getByRole('button', { name: '编辑待办' }));
  fireEvent.click(document.querySelector<HTMLButtonElement>('button[aria-expanded]')!);
  fireEvent.click(within(screen.getByRole('group', { name: '选择截止日期' })).getByRole('button', { name: '清除' }));
  fireEvent.click(screen.getByRole('button', { name: '保存' }));
  await waitFor(() => expect(updateTask).toHaveBeenCalledWith(task.id, expect.objectContaining({ clearDueDate: true, dueDate: undefined })));
});

it('shows a custom description resize handle in edit mode and resets manual height when leaving edit mode', async () => {
  vi.stubGlobal('PointerEvent', MouseEvent);
  const task: Task = {
    id: 'resizable-detail',
    title: '标题',
    description: '简短描述',
    completed: false,
    priority: 'medium',
    createdAt: '',
    updatedAt: '',
  };
  useTaskStore.setState({ tasks: [task], updateTask: vi.fn().mockResolvedValue(undefined) });
  render(
    <MemoryRouter initialEntries={['/task/resizable-detail']}>
      <Routes>
        <Route path="/task/:id" element={<TaskDetail />} />
      </Routes>
    </MemoryRouter>,
  );

  fireEvent.click(screen.getByRole('button', { name: '编辑待办' }));
  const desc = screen.getByRole('textbox', { name: '待办描述' }) as HTMLTextAreaElement;
  const handle = screen.getByRole('separator', { name: '拖动调整待办描述高度' });
  expect(handle.querySelector('svg')).not.toBeNull();

  Object.defineProperty(desc, 'scrollHeight', { configurable: true, value: 72 });
  vi.spyOn(desc, 'getBoundingClientRect').mockReturnValue({ height: 72 } as DOMRect);

  fireEvent.pointerDown(handle, { button: 0, clientY: 100 });
  fireEvent(window, new MouseEvent('pointermove', { clientY: 220 }));
  fireEvent(window, new MouseEvent('pointerup'));
  expect(desc.style.height).toBe('192px');

  // Typing shorter content must not shrink below manualHeight.
  fireEvent.change(desc, { target: { value: '继续输入' } });
  expect(desc.style.height).toBe('192px');

  // Exiting and re-entering edit mode resets manualHeight.
  fireEvent.click(screen.getByRole('button', { name: '取消' }));
  const unsavedDialog = screen.getByRole('alertdialog', { name: '放弃未保存的修改？' });
  fireEvent.click(within(unsavedDialog).getByRole('button', { name: '放弃修改' }));
  await waitFor(() => expect(screen.getByRole('button', { name: '编辑待办' })).toBeVisible());
  fireEvent.click(screen.getByRole('button', { name: '编辑待办' }));
  const reopenedDesc = screen.getByRole('textbox', { name: '待办描述' }) as HTMLTextAreaElement;
  expect(reopenedDesc.style.height).not.toBe('192px');
  vi.unstubAllGlobals();
});

it('renders Markdown in read mode, supports edit/preview toggle in edit mode, and allows up to 5000 characters', async () => {
  const task: Task = {
    id: 'markdown-detail',
    title: 'Markdown 待办',
    description: '## 计划\n\n- [x] 支持 **Markdown**\n- [ ] 预览切换',
    completed: false,
    priority: 'medium',
    createdAt: '',
    updatedAt: '',
  };
  const updateTask = vi.fn().mockResolvedValue(undefined);
  useTaskStore.setState({ tasks: [task], updateTask });

  const { container } = render(
    <MemoryRouter initialEntries={['/task/markdown-detail']}>
      <Routes>
        <Route path="/task/:id" element={<TaskDetail />} />
      </Routes>
    </MemoryRouter>,
  );

  // Read mode renders Markdown directly
  expect(container.querySelector('.markdown-content h2')).toHaveTextContent('计划');
  expect(container.querySelector('.markdown-content strong')).toHaveTextContent('Markdown');
  expect(container.querySelectorAll('.markdown-content input[type="checkbox"]')).toHaveLength(2);

  // Enter edit mode -> default is Edit tab with 5000 maxLength
  fireEvent.click(screen.getByRole('button', { name: '编辑待办' }));
  const modeGroup = screen.getByRole('group', { name: '待办描述模式' });
  const editBtn = within(modeGroup).getByRole('button', { name: '编辑' });
  const previewBtn = within(modeGroup).getByRole('button', { name: '预览' });
  expect(editBtn).toHaveAttribute('aria-pressed', 'true');
  expect(previewBtn).toHaveAttribute('aria-pressed', 'false');

  const descEditor = screen.getByRole('textbox', { name: '待办描述' });
  expect(descEditor).toHaveAttribute('maxLength', '5000');
  expect(screen.getByText(`${task.description!.length}/5000`)).toBeVisible();

  // Edit draft and switch to Preview -> live renders updated Markdown
  const updatedMarkdown = '### 实时草稿\n\n`hello_world`';
  fireEvent.change(descEditor, { target: { value: updatedMarkdown } });
  expect(screen.getByText(`${updatedMarkdown.length}/5000`)).toBeVisible();

  fireEvent.click(previewBtn);
  expect(previewBtn).toHaveAttribute('aria-pressed', 'true');
  const previewBox = screen.getByTestId('task-detail-description-preview');
  expect(previewBox.querySelector('h3')).toHaveTextContent('实时草稿');
  expect(previewBox.querySelector('code')).toHaveTextContent('hello_world');

  // Empty draft in preview shows friendly placeholder
  fireEvent.click(editBtn);
  fireEvent.change(screen.getByRole('textbox', { name: '待办描述' }), { target: { value: '   ' } });
  fireEvent.click(previewBtn);
  expect(screen.getByTestId('task-detail-description-preview')).toHaveTextContent('暂无可预览的描述内容');

  // Switch back, restore draft, and save
  fireEvent.click(editBtn);
  fireEvent.change(screen.getByRole('textbox', { name: '待办描述' }), { target: { value: updatedMarkdown } });
  fireEvent.click(screen.getByRole('button', { name: '保存' }));
  await waitFor(() =>
    expect(updateTask).toHaveBeenCalledWith(task.id, expect.objectContaining({ description: updatedMarkdown })),
  );
});
