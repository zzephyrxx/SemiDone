import { useI18n } from '../i18n';
import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from '../ui/motion';

export const QUOTE_ROLL_DURATION_MS = 360;

interface RotatingQuoteProps {
  quote: string;
  className?: string;
  align?: 'left' | 'right';
  'aria-label'?: string;
}

interface QuoteRollState {
  current: string;
  previous: string | null;
  transitionId: number;
}

export default function RotatingQuote({
  quote,
  className = '',
  align = 'left',
  'aria-label': ariaLabel,
}: RotatingQuoteProps) {
  const { t } = useI18n();
  const reducedMotion = useReducedMotion();
  const enteringRef = useRef<HTMLSpanElement>(null);
  const [state, setState] = useState<QuoteRollState>(() => ({
    current: quote,
    previous: null,
    transitionId: 0,
  }));

  if (quote !== state.current) {
    setState({
      current: quote,
      previous: reducedMotion ? null : state.current,
      transitionId: reducedMotion ? state.transitionId : state.transitionId + 1,
    });
  } else if (reducedMotion && state.previous !== null) {
    setState({
      current: state.current,
      previous: null,
      transitionId: state.transitionId,
    });
  }

  const isRolling = !reducedMotion && state.previous !== null;
  const activeTransitionId = state.transitionId;

  useEffect(() => {
    if (!isRolling) return;
    const finishRoll = () => {
      setState((prev) =>
        prev.transitionId === activeTransitionId && prev.previous !== null
          ? { ...prev, previous: null }
          : prev,
      );
    };
    const enteringEl = enteringRef.current;
    const handleAnimationEnd = (event: Event) => {
      if (event.target !== enteringEl) return;
      finishRoll();
    };
    enteringEl?.addEventListener('animationend', handleAnimationEnd);
    const timer = window.setTimeout(finishRoll, QUOTE_ROLL_DURATION_MS);
    return () => {
      enteringEl?.removeEventListener('animationend', handleAnimationEnd);
      window.clearTimeout(timer);
    };
  }, [activeTransitionId, isRolling]);

  return (
    <p
      className={`rotating-quote rotating-quote--${align} ${className}`.trim()}
      aria-label={ariaLabel ?? t('nav.quoteAriaLabel')}
      title={quote}
      data-rolling={isRolling ? 'true' : 'false'}
    >
      {isRolling ? (
        <>
          <span
            key={`out-${activeTransitionId}`}
            aria-hidden="true"
            data-quote-track="leaving"
            className="rotating-quote-item rotating-quote-item--leaving"
          >
            {state.previous}
          </span>
          <span
            ref={enteringRef}
            key={`in-${activeTransitionId}`}
            data-quote-track="entering"
            className="rotating-quote-item rotating-quote-item--entering"
          >
            {state.current}
          </span>
        </>
      ) : (
        <span
          data-quote-track="static"
          className="rotating-quote-item rotating-quote-item--static"
        >
          {state.current}
        </span>
      )}
    </p>
  );
}
