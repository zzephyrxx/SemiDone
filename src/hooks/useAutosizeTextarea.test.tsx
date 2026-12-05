// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AutosizeTextarea from '../components/AutosizeTextarea';
import { useSettingsStore } from '../store/settingsStore';

function ControlledEditor({
  initialValue = '',
  resizable = true,
  minHeight = 64,
  maxHeight = 240,
  resetKey = 'task-1',
}: {
  initialValue?: string;
  resizable?: boolean;
  minHeight?: number;
  maxHeight?: number;
  resetKey?: string;
}) {
  const [value, setValue] = useState(initialValue);
  return (
    <AutosizeTextarea
      aria-label="测试文本域"
      value={value}
      onChange={(e) => setValue(e.target.value)}
      resizable={resizable}
      minHeight={minHeight}
      maxHeight={maxHeight}
      resetKey={resetKey}
    />
  );
}

beforeEach(() => {
  vi.stubGlobal('PointerEvent', MouseEvent);
  useSettingsStore.setState((state) => ({
    settings: { ...state.settings, fontScale: 100 },
  }));
});

afterEach(() => {
  cleanup();
  document.documentElement.style.removeProperty('--ui-font-scale');
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('useAutosizeTextarea & AutosizeTextarea', () => {
  it('autosizes to scrollHeight within [minHeight, maxHeight] and toggles overflowY', () => {
    let mockScrollHeight = 40;
    vi.spyOn(HTMLTextAreaElement.prototype, 'scrollHeight', 'get').mockImplementation(
      () => mockScrollHeight,
    );

    render(<ControlledEditor initialValue="短文本" minHeight={64} maxHeight={200} />);
    const textarea = screen.getByRole('textbox', { name: '测试文本域' }) as HTMLTextAreaElement;

    // Clamped to minHeight
    expect(textarea.style.height).toBe('64px');
    expect(textarea.style.overflowY).toBe('hidden');

    // Grows with content
    mockScrollHeight = 148;
    fireEvent.change(textarea, { target: { value: '中等长度内容\n多行显示' } });
    expect(textarea.style.height).toBe('148px');
    expect(textarea.style.overflowY).toBe('hidden');

    // Caps at maxHeight and enables internal scroll
    mockScrollHeight = 320;
    fireEvent.change(textarea, { target: { value: '超长内容'.repeat(40) } });
    expect(textarea.style.height).toBe('200px');
    expect(textarea.style.overflowY).toBe('auto');
  });

  it('recalculates height when container width or font scale changes', () => {
    const resizeCallbacks: ResizeObserverCallback[] = [];
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(cb: ResizeObserverCallback) {
          resizeCallbacks.push(cb);
        }
        observe() {}
        disconnect() {}
      },
    );

    let mockScrollHeight = 80;
    vi.spyOn(HTMLTextAreaElement.prototype, 'scrollHeight', 'get').mockImplementation(
      () => mockScrollHeight,
    );

    render(<ControlledEditor initialValue="测试文本" minHeight={64} maxHeight={240} />);
    const textarea = screen.getByRole('textbox', { name: '测试文本域' }) as HTMLTextAreaElement;
    expect(textarea.style.height).toBe('80px');

    // Simulate container narrowing -> text wraps -> scrollHeight increases
    mockScrollHeight = 132;
    act(() => {
      resizeCallbacks.forEach((cb) =>
        cb(
          [{ contentRect: { width: 220 } } as ResizeObserverEntry],
          {} as ResizeObserver,
        ),
      );
    });
    expect(textarea.style.height).toBe('132px');

    // Simulate settings fontScale change
    mockScrollHeight = 164;
    act(() => {
      useSettingsStore.setState((state) => ({
        settings: { ...state.settings, fontScale: 130 },
      }));
    });
    expect(textarea.style.height).toBe('164px');
  });

  it('tracks dragged manualHeight as a floor, lets content grow beyond it, and resets on double-click or resetKey change', () => {
    let mockScrollHeight = 76;
    vi.spyOn(HTMLTextAreaElement.prototype, 'scrollHeight', 'get').mockImplementation(
      () => mockScrollHeight,
    );

    const view = render(
      <ControlledEditor initialValue="一行" minHeight={64} maxHeight={260} resetKey="task-a" />,
    );
    const textarea = screen.getByRole('textbox', { name: '测试文本域' }) as HTMLTextAreaElement;
    const handle = screen.getByRole('separator', { name: '拖动调整文本框高度' });

    expect(textarea.style.height).toBe('76px');
    vi.spyOn(textarea, 'getBoundingClientRect').mockReturnValue({ height: 76 } as DOMRect);

    // Drag down by 110px -> manualHeight = 186px
    fireEvent.pointerDown(handle, { button: 0, clientY: 100 });
    expect(handle).toHaveAttribute('data-resizing', 'true');
    fireEvent(window, new MouseEvent('pointermove', { clientY: 210 }));
    fireEvent(window, new MouseEvent('pointerup'));
    expect(handle).not.toHaveAttribute('data-resizing');
    expect(textarea.style.height).toBe('186px');

    // Continue typing shorter content -> stays at manualHeight floor (186px)
    mockScrollHeight = 96;
    fireEvent.change(textarea, { target: { value: '一行\n两行' } });
    expect(textarea.style.height).toBe('186px');

    // Typing beyond manualHeight -> grows smoothly up to maxHeight
    mockScrollHeight = 220;
    fireEvent.change(textarea, { target: { value: '很多行'.repeat(20) } });
    expect(textarea.style.height).toBe('220px');

    // Deleting back to short content still respects manualHeight floor until reset
    mockScrollHeight = 76;
    fireEvent.change(textarea, { target: { value: '回到一行' } });
    expect(textarea.style.height).toBe('186px');

    // Double-clicking handle resets manualHeight back to content height
    fireEvent.doubleClick(handle);
    expect(textarea.style.height).toBe('76px');

    // Drag again, then change resetKey (switching tasks) -> resets manualHeight
    fireEvent.pointerDown(handle, { button: 0, clientY: 100 });
    fireEvent(window, new MouseEvent('pointermove', { clientY: 220 }));
    fireEvent(window, new MouseEvent('pointerup'));
    expect(textarea.style.height).toBe('196px');

    view.rerender(
      <ControlledEditor initialValue="一行" minHeight={64} maxHeight={260} resetKey="task-b" />,
    );
    expect(textarea.style.height).toBe('76px');
  });

  it('omits the resize handle when resizable is false', () => {
    render(<ControlledEditor initialValue="标题" resizable={false} />);
    expect(screen.queryByRole('separator')).not.toBeInTheDocument();
  });
});
