// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import HomeContextHeader from './HomeContextHeader';
import { useSettingsStore } from '../store/settingsStore';

vi.mock('../data/quotes', () => ({ getQuotesByTheme: (theme: string, language: string) => language === 'en-US'
  ? ['First English quote', 'Second English quote'] : theme === 'dark' ? ['粉色短语一', '粉色短语二'] : ['励志短语一', '励志短语二'] }));
beforeEach(() => {
  vi.useFakeTimers(); vi.setSystemTime(new Date('2026-10-26T12:00:00')); localStorage.clear();
  useSettingsStore.setState(state => ({ settings: { ...state.settings, theme: 'light', language: 'zh-CN' } }));
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.useRealTimers(); });
it('replaces the quote immediately on a language switch and still rolls within the new pool', () => {
  const view = render(<HomeContextHeader />);
  expect(screen.getByLabelText('励志短语')).toBeVisible();
  act(() => useSettingsStore.setState(state => ({ settings: { ...state.settings, language: 'en-US' } })));
  const quote = screen.getByLabelText('Daily quote');
  expect(quote.querySelector('[data-quote-track="entering"]')).toHaveTextContent('First English quote');
  expect(quote.querySelector('[data-quote-track="leaving"]')).toHaveAttribute('aria-hidden', 'true');
  act(() => vi.advanceTimersByTime(360));
  expect(view.container.innerHTML).not.toMatch(/\p{Script=Han}/u);
  act(() => vi.advanceTimersByTime(4640));
  expect(quote).toHaveAttribute('data-rolling', 'true');
  expect(quote.querySelector('[data-quote-track="entering"]')).toHaveTextContent('Second English quote');
});

it('rotates the existing phrases every five seconds, keeps its index, and releases the timer', () => {
  const start = vi.spyOn(globalThis, 'setInterval');
  const stop = vi.spyOn(globalThis, 'clearInterval');
  const view = render(<HomeContextHeader />);
  expect(screen.getByText('10月26日星期一')).toHaveAttribute('datetime', '2026-10-26');
  const quoteEl = screen.getByLabelText('励志短语');
  expect(quoteEl).toHaveTextContent('励志短语一');
  expect(quoteEl).toHaveAttribute('data-rolling', 'false');
  expect(quoteEl).toHaveAttribute('title', '励志短语一');
  act(() => vi.advanceTimersByTime(5000));
  expect(quoteEl).toHaveAttribute('data-rolling', 'true');
  expect(quoteEl).toHaveAttribute('title', '励志短语二');
  expect(quoteEl.querySelector('[data-quote-track="leaving"]')).toHaveTextContent('励志短语一');
  expect(quoteEl.querySelector('[data-quote-track="entering"]')).toHaveTextContent('励志短语二');
  act(() => vi.advanceTimersByTime(360));
  expect(quoteEl).toHaveAttribute('data-rolling', 'false');
  expect(quoteEl).toHaveTextContent('励志短语二');
  expect(localStorage.getItem('quoteIndex')).toBe('1');
  act(() => useSettingsStore.setState(state => ({ settings: { ...state.settings, theme: 'dark' } })));
  expect(screen.getByLabelText('励志短语')).toHaveTextContent('粉色短语二');
  expect(start).toHaveBeenCalledTimes(2); expect(stop).toHaveBeenCalledTimes(1);
  view.unmount(); expect(stop).toHaveBeenCalledTimes(2);
});
