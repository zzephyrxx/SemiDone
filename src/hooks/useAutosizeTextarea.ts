import { useCallback, useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import { useSettingsStore } from '../store/settingsStore';
import { normalizeFontScale } from '../utils/interfaceSettings';

export interface UseAutosizeTextareaOptions {
  value: string;
  enabled?: boolean;
  minHeight?: number;
  maxHeight?: number | (() => number);
  manualHeight?: number | null;
}

export function getViewportMaxHeight(ratio = 0.4, floor = 160): number {
  const height =
    typeof window !== 'undefined' && Number.isFinite(window.innerHeight) && window.innerHeight > 0
      ? window.innerHeight
      : 768;
  return Math.max(floor, Math.round(height * ratio));
}

export function useAutosizeTextarea(
  ref: RefObject<HTMLTextAreaElement | null>,
  { value, enabled = true, minHeight, maxHeight, manualHeight = null }: UseAutosizeTextareaOptions,
) {
  const fontScale = useSettingsStore((state) => normalizeFontScale(state.settings.fontScale));
  const maxHeightRef = useRef(maxHeight);
  maxHeightRef.current = maxHeight;
  const isComposingRef = useRef(false);

  const resolveBounds = useCallback(() => {
    const el = ref.current;
    const computed = el && typeof window !== 'undefined' ? window.getComputedStyle(el) : null;
    const cssMinHeight = computed ? parseFloat(computed.minHeight) || 0 : 0;
    const min = Math.max(minHeight ?? 0, Number.isFinite(cssMinHeight) ? cssMinHeight : 0);

    const rawMax =
      typeof maxHeightRef.current === 'function' ? maxHeightRef.current() : maxHeightRef.current;
    const max =
      typeof rawMax === 'number' && Number.isFinite(rawMax) && rawMax > 0
        ? Math.max(min, rawMax)
        : undefined;

    return { min, max };
  }, [ref, minHeight]);

  const syncHeight = useCallback(() => {
    const el = ref.current;
    if (!el || !enabled) return;

    const computed = typeof window !== 'undefined' ? window.getComputedStyle(el) : null;
    const borderTop = computed ? parseFloat(computed.borderTopWidth) || 0 : 0;
    const borderBottom = computed ? parseFloat(computed.borderBottomWidth) || 0 : 0;
    const borderY = borderTop + borderBottom;
    const { min, max } = resolveBounds();

    // During IME composition (Chinese/Japanese/Korean input), avoid collapsing height to 0px
    // which causes candidate popup flicker on WKWebView/WebView2. Only grow if needed; full
    // reconciliation runs on compositionend.
    if (isComposingRef.current) {
      const currentHeight = parseFloat(el.style.height) || el.offsetHeight || min;
      const rawScrollHeight = el.scrollHeight;
      if (rawScrollHeight > 0) {
        const contentHeight = Math.ceil(rawScrollHeight + borderY);
        const floorHeight =
          manualHeight != null && Number.isFinite(manualHeight)
            ? Math.max(min, manualHeight)
            : min;
        const desiredHeight = Math.max(currentHeight, floorHeight, contentHeight);
        const nextHeight = max !== undefined ? Math.min(max, desiredHeight) : desiredHeight;
        if (nextHeight > currentHeight) {
          el.style.height = `${Math.round(nextHeight)}px`;
        }
        el.style.overflowY = contentHeight > nextHeight ? 'auto' : 'hidden';
      }
      return;
    }

    const prevScrollTop = el.scrollTop;

    // Reset height temporarily so scrollHeight reflects true content height on both WKWebView and WebView2.
    el.style.height = '0px';
    const rawScrollHeight = el.scrollHeight;

    if (rawScrollHeight <= 0) {
      if (manualHeight != null && Number.isFinite(manualHeight)) {
        const clampedManual =
          max !== undefined ? Math.min(max, Math.max(min, manualHeight)) : Math.max(min, manualHeight);
        el.style.height = `${Math.round(clampedManual)}px`;
        el.style.overflowY = 'hidden';
      } else {
        el.style.height = '';
        el.style.overflowY = '';
      }
      return;
    }

    const contentHeight = Math.ceil(rawScrollHeight + borderY);
    const floorHeight =
      manualHeight != null && Number.isFinite(manualHeight) ? Math.max(min, manualHeight) : min;
    const desiredHeight = Math.max(floorHeight, contentHeight);
    const nextHeight = max !== undefined ? Math.min(max, desiredHeight) : desiredHeight;

    el.style.height = `${Math.round(nextHeight)}px`;
    el.style.overflowY = contentHeight > nextHeight ? 'auto' : 'hidden';
    if (prevScrollTop > 0 && el.scrollTop !== prevScrollTop) {
      el.scrollTop = prevScrollTop;
    }
  }, [ref, enabled, manualHeight, resolveBounds]);

  useLayoutEffect(() => {
    syncHeight();
  }, [syncHeight, value, fontScale, enabled]);

  useEffect(() => {
    const el = ref.current;
    if (!el || !enabled) return;

    let lastWidth = el.clientWidth;
    const observer =
      typeof ResizeObserver === 'undefined'
        ? null
        : new ResizeObserver((entries) => {
            const observedWidth = entries?.[0]?.contentRect?.width;
            const nextWidth =
              typeof observedWidth === 'number' && Number.isFinite(observedWidth) && observedWidth > 0
                ? observedWidth
                : el.clientWidth;
            if (Math.abs(nextWidth - lastWidth) > 0.5 || nextWidth === 0) {
              lastWidth = nextWidth;
              syncHeight();
            }
          });
    observer?.observe(el);

    const handleCompositionStart = () => {
      isComposingRef.current = true;
    };
    const handleCompositionEnd = () => {
      isComposingRef.current = false;
      syncHeight();
    };
    el.addEventListener('compositionstart', handleCompositionStart);
    el.addEventListener('compositionend', handleCompositionEnd);

    const handleWindowResize = () => syncHeight();
    window.addEventListener('resize', handleWindowResize);

    let lastCssFontScale = document.documentElement.style.getPropertyValue('--ui-font-scale');
    const styleObserver =
      typeof MutationObserver === 'undefined'
        ? null
        : new MutationObserver(() => {
            const nextCssFontScale = document.documentElement.style.getPropertyValue('--ui-font-scale');
            if (nextCssFontScale !== lastCssFontScale) {
              lastCssFontScale = nextCssFontScale;
              syncHeight();
            }
          });
    styleObserver?.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['style'],
    });

    return () => {
      isComposingRef.current = false;
      el.removeEventListener('compositionstart', handleCompositionStart);
      el.removeEventListener('compositionend', handleCompositionEnd);
      observer?.disconnect();
      styleObserver?.disconnect();
      window.removeEventListener('resize', handleWindowResize);
    };
  }, [ref, enabled, syncHeight]);

  return { syncHeight, resolveBounds };
}
