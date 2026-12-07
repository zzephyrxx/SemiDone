import { useI18n } from '../i18n';
import React, { forwardRef, useEffect, useRef, useState } from 'react';
import { getViewportMaxHeight, useAutosizeTextarea } from '../hooks/useAutosizeTextarea';

export interface AutosizeTextareaProps
  extends Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, 'value'> {
  value: string;
  minHeight?: number;
  maxHeight?: number | (() => number);
  resizable?: boolean;
  resetKey?: string | number | boolean;
  containerClassName?: string;
  resizeHandleLabel?: string;
}

const defaultDescriptionMaxHeight = () => getViewportMaxHeight(0.4, 160);

const AutosizeTextarea = forwardRef<HTMLTextAreaElement, AutosizeTextareaProps>(
  function AutosizeTextarea(
    {
      value,
      minHeight,
      maxHeight,
      resizable = false,
      resetKey,
      containerClassName,
      resizeHandleLabel,
      className = '',
      style,
      ...rest
    },
    forwardedRef,
  ) {
    const { t } = useI18n();
    const internalRef = useRef<HTMLTextAreaElement | null>(null);
    const cleanupDragRef = useRef<(() => void) | null>(null);
    const [manualHeight, setManualHeight] = useState<number | null>(null);
    const [isResizing, setIsResizing] = useState(false);

    const effectiveMaxHeight = maxHeight ?? (resizable ? defaultDescriptionMaxHeight : undefined);

    const { resolveBounds } = useAutosizeTextarea(internalRef, {
      value,
      enabled: true,
      minHeight,
      maxHeight: effectiveMaxHeight,
      manualHeight: resizable ? manualHeight : null,
    });

    useEffect(() => {
      cleanupDragRef.current?.();
      setManualHeight(null);
    }, [resetKey, resizable]);

    useEffect(() => {
      return () => {
        cleanupDragRef.current?.();
      };
    }, []);

    const setRefs = (node: HTMLTextAreaElement | null) => {
      internalRef.current = node;
      if (typeof forwardedRef === 'function') {
        forwardedRef(node);
      } else if (forwardedRef) {
        forwardedRef.current = node;
      }
    };

    const handleResizePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
      if (event.button !== 0) return;
      const textarea = internalRef.current;
      if (!textarea) return;

      event.preventDefault();
      event.stopPropagation();

      cleanupDragRef.current?.();

      const handle = event.currentTarget;
      const pointerId = event.pointerId;
      try {
        handle.setPointerCapture?.(pointerId);
      } catch {
        // Synthetic or detached pointer events may not support capture.
      }

      const rectHeight = textarea.getBoundingClientRect().height;
      const inlineHeight = parseFloat(textarea.style.height);
      const startHeight =
        rectHeight > 0
          ? rectHeight
          : Number.isFinite(inlineHeight) && inlineHeight > 0
            ? inlineHeight
            : textarea.offsetHeight || minHeight || 64;
      const startY = event.clientY;
      const { min, max } = resolveBounds();

      setIsResizing(true);

      const isMatchingPointer = (pointerEvent: PointerEvent) =>
        !(
          typeof pointerId === 'number' &&
          typeof pointerEvent.pointerId === 'number' &&
          pointerEvent.pointerId !== pointerId
        );

      const handlePointerMove = (moveEvent: PointerEvent) => {
        if (!isMatchingPointer(moveEvent)) return;
        const deltaY = moveEvent.clientY - startY;
        const rawNext = Math.round(startHeight + deltaY);
        const clamped =
          max !== undefined ? Math.min(max, Math.max(min, rawNext)) : Math.max(min, rawNext);
        setManualHeight(clamped);
      };

      const finishDrag = () => {
        setIsResizing(false);
        if (handle.hasPointerCapture?.(pointerId)) {
          try {
            handle.releasePointerCapture(pointerId);
          } catch {
            // Element may have detached while releasing capture.
          }
        }
        window.removeEventListener('pointermove', handlePointerMove);
        window.removeEventListener('pointerup', handlePointerUp);
        window.removeEventListener('pointercancel', handlePointerUp);
        window.removeEventListener('blur', finishDrag);
        cleanupDragRef.current = null;
      };

      const handlePointerUp = (upEvent: PointerEvent) => {
        if (!isMatchingPointer(upEvent)) return;
        finishDrag();
      };

      cleanupDragRef.current = finishDrag;
      window.addEventListener('pointermove', handlePointerMove);
      window.addEventListener('pointerup', handlePointerUp);
      window.addEventListener('pointercancel', handlePointerUp);
      window.addEventListener('blur', finishDrag);
    };

    const textareaElement = (
      <textarea
        ref={setRefs}
        value={value}
        className={`autosize-textarea ${resizable ? 'autosize-textarea--resizable' : ''} resize-none ${className}`.trim()}
        style={style}
        {...rest}
      />
    );

    if (!resizable) {
      return textareaElement;
    }

    return (
      <div className={`autosize-textarea-wrap relative w-full ${containerClassName ?? ''}`.trim()}>
        {textareaElement}
        <div
          role="separator"
          aria-orientation="horizontal"
          aria-label={resizeHandleLabel ?? t('task.resizeTextareaDefault')}
          title={t('task.resizeTextareaTooltip')}
          data-resize-handle="true"
          data-resizing={isResizing ? 'true' : undefined}
          className="autosize-textarea-handle"
          onPointerDown={handleResizePointerDown}
          onMouseDown={(event) => event.stopPropagation()}
          onClick={(event) => event.stopPropagation()}
          onDoubleClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            setManualHeight(null);
          }}
        >
          <svg
            viewBox="0 0 12 12"
            width="12"
            height="12"
            aria-hidden="true"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinecap="round"
          >
            <path d="M10.5 3.5L3.5 10.5" />
            <path d="M10.5 7.25L7.25 10.5" />
          </svg>
        </div>
      </div>
    );
  },
);

export default AutosizeTextarea;
