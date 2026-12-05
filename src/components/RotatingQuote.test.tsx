// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import RotatingQuote, { QUOTE_ROLL_DURATION_MS } from './RotatingQuote';
import { useSettingsStore } from '../store/settingsStore';

beforeEach(() => {
  vi.useFakeTimers();
  useSettingsStore.setState(state => ({
    settings: { ...state.settings, animationsEnabled: true },
  }));
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('RotatingQuote', () => {
  it('renders statically on initial mount without triggering a roll animation', () => {
    const { container } = render(
      <RotatingQuote quote="首帧静止名言" className="home-quote" align="right" aria-label="励志短语" />,
    );
    const root = screen.getByLabelText('励志短语');
    expect(root).toHaveAttribute('title', '首帧静止名言');
    expect(root).toHaveAttribute('data-rolling', 'false');
    expect(container.querySelector('[data-quote-track="static"]')).toHaveTextContent('首帧静止名言');
    expect(container.querySelector('[data-quote-track="leaving"]')).not.toBeInTheDocument();
    expect(container.querySelector('[data-quote-track="entering"]')).not.toBeInTheDocument();
  });

  it('renders leaving and entering tracks on quote change and cleans up after the roll finishes', () => {
    const { container, rerender } = render(
      <RotatingQuote quote="第一条名言" align="left" aria-label="励志短语" />,
    );

    rerender(<RotatingQuote quote="第二条名言" align="left" aria-label="励志短语" />);

    const root = screen.getByLabelText('励志短语');
    expect(root).toHaveAttribute('title', '第二条名言');
    expect(root).toHaveAttribute('data-rolling', 'true');
    const leaving = container.querySelector('[data-quote-track="leaving"]');
    const entering = container.querySelector('[data-quote-track="entering"]');
    expect(leaving).toHaveTextContent('第一条名言');
    expect(leaving).toHaveAttribute('aria-hidden', 'true');
    expect(entering).toHaveTextContent('第二条名言');

    act(() => {
      vi.advanceTimersByTime(QUOTE_ROLL_DURATION_MS);
    });

    expect(root).toHaveAttribute('data-rolling', 'false');
    expect(container.querySelector('[data-quote-track="leaving"]')).not.toBeInTheDocument();
    expect(container.querySelector('[data-quote-track="static"]')).toHaveTextContent('第二条名言');
  });

  it('cleans up the leaving track immediately when the entering CSS animation ends', () => {
    const { container, rerender } = render(
      <RotatingQuote quote="旧名言" align="right" aria-label="励志短语" />,
    );

    rerender(<RotatingQuote quote="新名言" align="right" aria-label="励志短语" />);
    const entering = container.querySelector('[data-quote-track="entering"]')!;
    expect(container.querySelector('[data-quote-track="leaving"]')).toBeInTheDocument();

    fireEvent.animationEnd(entering);

    expect(container.querySelector('[data-quote-track="leaving"]')).not.toBeInTheDocument();
    expect(container.querySelector('[data-quote-track="static"]')).toHaveTextContent('新名言');
  });

  it('replaces text statically without roll tracks when interface animations are disabled', () => {
    useSettingsStore.setState(state => ({
      settings: { ...state.settings, animationsEnabled: false },
    }));
    const { container, rerender } = render(
      <RotatingQuote quote="静态名言一" align="left" aria-label="励志短语" />,
    );

    rerender(<RotatingQuote quote="静态名言二" align="left" aria-label="励志短语" />);

    const root = screen.getByLabelText('励志短语');
    expect(root).toHaveAttribute('data-rolling', 'false');
    expect(root).toHaveAttribute('title', '静态名言二');
    expect(container.querySelector('[data-quote-track="leaving"]')).not.toBeInTheDocument();
    expect(container.querySelector('[data-quote-track="entering"]')).not.toBeInTheDocument();
    expect(container.querySelector('[data-quote-track="static"]')).toHaveTextContent('静态名言二');
  });
});
