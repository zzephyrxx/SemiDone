import { useCallback, useEffect, useRef, useState } from 'react';
import type { Subtask } from '../types';
import { reorderSubtasks } from '../utils/subtasks';
import { useReducedMotion } from '../ui/motion';

interface DragSession {
  pointerId: number;
  handle: HTMLButtonElement;
  order: string[];
  startY: number;
  moved: boolean;
  fromIndex: number;
  currentIndex: number;
  midpoints: number[];
  pitch: number;
}

interface UseSubtaskDragReorderOptions {
  items: Subtask[];
  disabled?: boolean;
  onReorder: (nextItems: Subtask[]) => void;
}

const hasSameOrder = (items: Subtask[], order: string[]) =>
  items.length === order.length && items.every((item, index) => item.id === order[index]);

/**
 * Pointer-Events-based vertical drag reordering for subtasks.
 * Avoids HTML5 DnD so reordering works identically in macOS WKWebView and Windows WebView2,
 * and supports ArrowUp/ArrowDown keyboard reordering on focused handles.
 */
export function useSubtaskDragReorder({
  items,
  disabled = false,
  onReorder,
}: UseSubtaskDragReorderOptions) {
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  const [dragFromIndex, setDragFromIndex] = useState<number | null>(null);
  const [deltaY, setDeltaY] = useState(0);
  const [dragPitch, setDragPitch] = useState(0);
  const reducedMotion = useReducedMotion();

  const itemsRef = useRef(items);
  itemsRef.current = items;
  const disabledRef = useRef(disabled);
  disabledRef.current = disabled;
  const onReorderRef = useRef(onReorder);
  onReorderRef.current = onReorder;

  const rowRefs = useRef(new Map<string, HTMLElement>());
  const handleRefs = useRef(new Map<string, HTMLButtonElement>());
  const sessionRef = useRef<DragSession | null>(null);

  const setRowRef = useCallback((id: string) => (el: HTMLElement | null) => {
    if (el) {
      rowRefs.current.set(id, el);
    } else {
      rowRefs.current.delete(id);
    }
  }, []);

  const setHandleRef = useCallback((id: string) => (el: HTMLButtonElement | null) => {
    if (el) {
      handleRefs.current.set(id, el);
    } else {
      handleRefs.current.delete(id);
    }
  }, []);

  const releaseDrag = useCallback(() => {
    const session = sessionRef.current;
    sessionRef.current = null;
    if (session?.handle.hasPointerCapture?.(session.pointerId)) {
      session.handle.releasePointerCapture(session.pointerId);
    }
  }, []);

  const clearDrag = useCallback(() => {
    releaseDrag();
    setDraggingId(null);
    setDragFromIndex(null);
    setDragOverIndex(null);
    setDeltaY(0);
    setDragPitch(0);
  }, [releaseDrag]);

  useEffect(() => {
    const session = sessionRef.current;
    if (session && (disabled || !hasSameOrder(items, session.order))) clearDrag();
  }, [disabled, items, clearDrag]);

  const computeTargetIndex = useCallback((clientY: number, fromIndex: number, midpoints?: number[]): number => {
    const list = itemsRef.current;
    if (list.length <= 1) return fromIndex;

    const getMidpoint = (index: number): number | null => {
      if (midpoints && Number.isFinite(midpoints[index])) {
        return midpoints[index];
      }
      const el = rowRefs.current.get(list[index].id);
      if (!el) return null;
      const rect = el.getBoundingClientRect();
      return rect.top + rect.height / 2;
    };

    // Check upward first: first item above `fromIndex` whose vertical midpoint we crossed.
    for (let i = 0; i < fromIndex; i++) {
      const mid = getMidpoint(i);
      if (mid !== null && clientY < mid) {
        return i;
      }
    }

    // Check downward: last item below `fromIndex` whose vertical midpoint we crossed.
    for (let i = list.length - 1; i > fromIndex; i--) {
      const mid = getMidpoint(i);
      if (mid !== null && clientY > mid) {
        return i;
      }
    }

    return fromIndex;
  }, []);

  useEffect(() => {
    if (!draggingId) return;

    const handlePointerMove = (event: PointerEvent) => {
      const session = sessionRef.current;
      if (!session || event.pointerId !== session.pointerId) return;
      const offset = event.clientY - session.startY;
      setDeltaY(offset);
      session.moved ||= Math.abs(offset) >= 5;
      if (!session.moved) return;
      const targetIndex = computeTargetIndex(event.clientY, session.fromIndex, session.midpoints);
      if (targetIndex !== session.currentIndex) {
        session.currentIndex = targetIndex;
        setDragOverIndex(targetIndex);
      }
    };

    const handlePointerUp = (event: PointerEvent) => {
      const session = sessionRef.current;
      if (!session || event.pointerId !== session.pointerId) return;
      const list = itemsRef.current;
      clearDrag();
      if (!session.moved || !hasSameOrder(list, session.order) || disabledRef.current) return;
      if (session.currentIndex !== session.fromIndex) {
        onReorderRef.current(reorderSubtasks(list, session.fromIndex, session.currentIndex));
      }
    };

    const handleCancel = (event: PointerEvent) => {
      const session = sessionRef.current;
      if (!session || event.pointerId !== session.pointerId) return;
      clearDrag();
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && sessionRef.current) {
        event.preventDefault();
        clearDrag();
      }
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handleCancel);
    window.addEventListener('lostpointercapture', handleCancel);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('blur', clearDrag);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handleCancel);
      window.removeEventListener('lostpointercapture', handleCancel);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('blur', clearDrag);
      releaseDrag();
    };
  }, [draggingId, computeTargetIndex, clearDrag, releaseDrag]);

  const handlePointerDown = useCallback(
    (itemId: string, index: number) => (event: React.PointerEvent<HTMLButtonElement>) => {
      if (disabledRef.current || sessionRef.current || event.button !== 0 || itemsRef.current.length < 2) return;
      event.preventDefault();
      event.stopPropagation();
      try {
        event.currentTarget.setPointerCapture?.(event.pointerId);
      } catch {
        // Test environments may not implement pointer capture.
      }
      const list = itemsRef.current;
      const rects = list.map((item) => rowRefs.current.get(item.id)?.getBoundingClientRect() ?? null);
      const midpoints = rects.map((rect) => (rect && rect.height > 0 ? rect.top + rect.height / 2 : Number.NaN));
      const draggedRect = rects[index];
      let gap = 0;
      for (let i = 0; i < rects.length - 1; i++) {
        const current = rects[i];
        const next = rects[i + 1];
        if (current && next && current.height > 0 && next.height > 0) {
          gap = Math.max(0, next.top - current.bottom);
          break;
        }
      }
      const pitch = draggedRect && draggedRect.height > 0 ? draggedRect.height + gap : 0;

      sessionRef.current = {
        pointerId: event.pointerId,
        handle: event.currentTarget,
        order: list.map(item => item.id),
        startY: event.clientY,
        moved: false,
        fromIndex: index,
        currentIndex: index,
        midpoints,
        pitch,
      };
      setDraggingId(itemId);
      setDragFromIndex(index);
      setDragOverIndex(index);
      setDragPitch(pitch);
    },
    [],
  );

  const handleKeyDown = useCallback(
    (itemId: string, index: number) => (event: React.KeyboardEvent<HTMLButtonElement>) => {
      if (disabledRef.current || sessionRef.current) return;
      const list = itemsRef.current;
      if (event.key === 'ArrowUp' && index > 0) {
        event.preventDefault();
        event.stopPropagation();
        onReorderRef.current(reorderSubtasks(list, index, index - 1));
        requestAnimationFrame(() => handleRefs.current.get(itemId)?.focus());
      } else if (event.key === 'ArrowDown' && index < list.length - 1) {
        event.preventDefault();
        event.stopPropagation();
        onReorderRef.current(reorderSubtasks(list, index, index + 1));
        requestAnimationFrame(() => handleRefs.current.get(itemId)?.focus());
      }
    },
    [],
  );

  const getDropPosition = useCallback(
    (index: number): 'before' | 'after' | null => {
      if (dragFromIndex === null || dragOverIndex === null || dragOverIndex === dragFromIndex) {
        return null;
      }
      if (index !== dragOverIndex) return null;
      return dragOverIndex < dragFromIndex ? 'before' : 'after';
    },
    [dragFromIndex, dragOverIndex],
  );

  const getRowStyle = useCallback(
    (itemId: string, index: number): React.CSSProperties | undefined => {
      if (draggingId === null) return undefined;
      if (itemId === draggingId) {
        return { '--subtask-drag-y': `${deltaY}px` } as React.CSSProperties;
      }
      if (dragFromIndex === null || dragOverIndex === null || dragOverIndex === dragFromIndex || dragPitch <= 0) {
        return undefined;
      }
      if (dragFromIndex < dragOverIndex && index > dragFromIndex && index <= dragOverIndex) {
        return { '--subtask-shift-y': `${-dragPitch}px` } as React.CSSProperties;
      }
      if (dragOverIndex < dragFromIndex && index >= dragOverIndex && index < dragFromIndex) {
        return { '--subtask-shift-y': `${dragPitch}px` } as React.CSSProperties;
      }
      return undefined;
    },
    [draggingId, deltaY, dragFromIndex, dragOverIndex, dragPitch],
  );

  return {
    draggingId,
    dragStyle: { '--subtask-drag-y': `${deltaY}px` } as React.CSSProperties,
    getRowStyle,
    reducedMotion,
    setRowRef,
    setHandleRef,
    handlePointerDown,
    handleKeyDown,
    getDropPosition,
  };
}
