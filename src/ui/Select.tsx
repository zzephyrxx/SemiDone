import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from './icons';
import { Surface } from './Surface';
import { useAnchoredDialog } from './useAnchoredDialog';

interface SelectOption<T extends string> {
  value: T;
  label: string;
  fontFamily?: string;
}

interface SelectProps<T extends string> {
  label: string;
  value: T;
  options: readonly SelectOption<T>[];
  onChange: (value: T) => void;
  className?: string;
}

export function Select<T extends string>({ label, value, options, onChange, className }: SelectProps<T>) {
  const trigger = useRef<HTMLButtonElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const listboxId = useId();
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const selectedIndex = Math.max(0, options.findIndex(option => option.value === value));
  const selected = options[selectedIndex];
  const activeId = `${listboxId}-${activeIndex}`;
  const expanded = open && Boolean(selected);

  useAnchoredDialog(expanded, popup, trigger);

  useEffect(() => {
    if (!expanded) return;
    const dismiss = () => setOpen(false);
    const handlePointer = (event: PointerEvent) => {
      if (event.target instanceof Node &&
          !trigger.current?.contains(event.target) && !popup.current?.contains(event.target)) {
        dismiss();
      }
    };
    const handleWheel = (event: WheelEvent) => {
      if (event.target instanceof Node && popup.current?.contains(event.target)) return;
      dismiss();
    };
    document.addEventListener('pointerdown', handlePointer, true);
    document.addEventListener('wheel', handleWheel, { capture: true, passive: true });
    return () => {
      document.removeEventListener('pointerdown', handlePointer, true);
      document.removeEventListener('wheel', handleWheel, true);
    };
  }, [expanded]);

  useEffect(() => {
    if (expanded) document.getElementById(activeId)?.scrollIntoView?.({ block: 'nearest' });
  }, [expanded, activeId]);

  const show = (index = selectedIndex) => {
    trigger.current?.focus();
    setActiveIndex(index);
    setOpen(true);
  };

  const select = (option: SelectOption<T>) => {
    setOpen(false);
    trigger.current?.focus();
    if (option.value !== value) onChange(option.value);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    switch (event.key) {
      case 'ArrowDown':
      case 'ArrowUp': {
        event.preventDefault();
        if (!expanded) {
          show();
        } else {
          const offset = event.key === 'ArrowDown' ? 1 : -1;
          setActiveIndex(index => Math.max(0, Math.min(options.length - 1, index + offset)));
        }
        break;
      }
      case 'Home':
      case 'End':
        if (!expanded) break;
        event.preventDefault();
        setActiveIndex(event.key === 'Home' ? 0 : options.length - 1);
        break;
      case 'Enter':
      case ' ':
        event.preventDefault();
        if (!expanded) show();
        else if (options[activeIndex]) select(options[activeIndex]);
        break;
      case 'Escape':
        if (!expanded) break;
        event.preventDefault();
        event.stopPropagation();
        setOpen(false);
        break;
      case 'Tab':
        setOpen(false);
        break;
    }
  };

  // Keep the list in its owning overlay's layer so nested dialogs and inert locks work normally.
  const portalHost = expanded ? trigger.current?.closest('.ui-overlay') ?? document.body : null;

  return (
    <>
      <button
        ref={trigger}
        type="button"
        role="combobox"
        className={className ? `ui-select-trigger ${className}` : 'ui-select-trigger'}
        aria-label={label}
        aria-expanded={expanded}
        aria-controls={expanded ? listboxId : undefined}
        aria-activedescendant={expanded ? activeId : undefined}
        disabled={!selected}
        onClick={() => expanded ? setOpen(false) : show()}
        onKeyDown={handleKeyDown}
        onBlur={() => setOpen(false)}
      >
        <span style={{ fontFamily: selected?.fontFamily }}>{selected?.label}</span>
        <ChevronDown size={14} aria-hidden="true" />
      </button>
      {portalHost && createPortal(
        <div ref={popup} className="ui-select-popup" onMouseDown={event => event.preventDefault()}>
          <Surface role="selection" material="frosted" className="ui-select-list" htmlRole="listbox" id={listboxId} aria-label={label}>
            {options.map((option, index) => (
              <div
                key={option.value}
                id={`${listboxId}-${index}`}
                role="option"
                aria-selected={option.value === value}
                data-active={index === activeIndex}
                className="ui-select-option"
                onMouseDown={event => event.preventDefault()}
                onMouseMove={() => setActiveIndex(index)}
                onClick={() => select(option)}
              >
                <span style={{ fontFamily: option.fontFamily }}>{option.label}</span>
                {option.value === value && <Check size={14} aria-hidden="true" />}
              </div>
            ))}
          </Surface>
        </div>,
        portalHost,
      )}
    </>
  );
}
