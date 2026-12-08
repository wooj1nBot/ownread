import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronsUpDown } from 'lucide-react';

export interface MacSelectOption<T extends string> {
  value: T;
  label: string;
  sublabel?: string;
}

interface MacSelectProps<T extends string> {
  value: T;
  options: Array<MacSelectOption<T>>;
  onChange: (value: T) => void;
  className?: string;
  align?: 'left' | 'right';
}

export function MacSelect<T extends string>({
  value,
  options,
  onChange,
  className = '',
  align = 'left',
}: MacSelectProps<T>) {
  const [open, setOpen] = useState(false);
  const [openUpward, setOpenUpward] = useState(false);
  const [maxHeight, setMaxHeight] = useState(224);
  const [activeIndex, setActiveIndex] = useState(0);
  const activeIndexRef = useRef(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const selected = options.find((o) => o.value === value) ?? options[0];

  const updateActiveIndex = (next: number | ((prev: number) => number)) => {
    setActiveIndex((prev) => {
      const resolved = typeof next === 'function' ? next(prev) : next;
      activeIndexRef.current = resolved;
      return resolved;
    });
  };

  const openMenu = () => {
    const rect = rootRef.current?.getBoundingClientRect();
    if (rect) {
      // Respect the nearest clipped ancestor (if any) as well as viewport bounds
      let boundTop = 0;
      let boundBottom = window.innerHeight;
      let ancestor = rootRef.current?.parentElement ?? null;
      while (ancestor && ancestor !== document.body) {
        const overflowY = window.getComputedStyle(ancestor).overflowY;
        if (overflowY === 'hidden' || overflowY === 'clip' || overflowY === 'auto' || overflowY === 'scroll') {
          const aRect = ancestor.getBoundingClientRect();
          boundTop = Math.max(boundTop, aRect.top);
          boundBottom = Math.min(boundBottom, aRect.bottom);
        }
        ancestor = ancestor.parentElement;
      }
      const spaceBelow = boundBottom - rect.bottom - 12;
      const spaceAbove = rect.top - boundTop - 12;
      const shouldFlipUp = spaceBelow < 210 && spaceAbove > spaceBelow;
      setOpenUpward(shouldFlipUp);
      const available = shouldFlipUp ? spaceAbove : spaceBelow;
      setMaxHeight(Math.max(120, Math.min(224, Math.floor(available))));
    } else {
      setOpenUpward(false);
      setMaxHeight(224);
    }

    const idx = options.findIndex((o) => o.value === value);
    updateActiveIndex(idx >= 0 ? idx : 0);
    setOpen(true);
  };

  useEffect(() => {
    if (!open || !listRef.current) return;
    const item = listRef.current.children[activeIndex] as HTMLElement | undefined;
    item?.scrollIntoView({ block: 'nearest' });
  }, [open, activeIndex]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
        return;
      }
      if (e.key === 'Tab') {
        setOpen(false);
        return;
      }
      if (options.length === 0) return;

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        updateActiveIndex((prev) => (prev + 1) % options.length);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        updateActiveIndex((prev) => (prev - 1 + options.length) % options.length);
      } else if (e.key === 'Home') {
        e.preventDefault();
        updateActiveIndex(0);
      } else if (e.key === 'End') {
        e.preventDefault();
        updateActiveIndex(options.length - 1);
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        const chosen = options[activeIndexRef.current];
        if (chosen) {
          onChange(chosen.value);
        }
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open, options, onChange]);

  const handleTriggerKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (open) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      openMenu();
    }
  };

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => (open ? setOpen(false) : openMenu())}
        onKeyDown={handleTriggerKeyDown}
        className="mac-btn-secondary flex w-full items-center justify-between gap-2 rounded-[8px] px-2.5 py-1.5 text-left text-[12.5px] font-medium text-label transition"
      >
        <span className="truncate">{selected?.label}</span>
        <ChevronsUpDown className="h-3.5 w-3.5 shrink-0 text-label-tertiary" />
      </button>

      {open && (
        <div
          ref={listRef}
          role="listbox"
          className={`mac-popover absolute z-50 min-w-full overflow-y-auto rounded-[11px] p-1 ${
            openUpward ? 'bottom-full mb-1.5' : 'mt-1.5'
          } ${align === 'right' ? 'right-0' : 'left-0'}`}
          style={{
            maxHeight,
          }}
        >
          {options.map((opt, idx) => {
            const isSelected = opt.value === value;
            const isFocused = idx === activeIndex;
            return (
              <button
                key={opt.value}
                type="button"
                role="option"
                aria-selected={isSelected}
                onMouseEnter={() => setActiveIndex(idx)}
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                }}
                className={`flex w-full items-center justify-between gap-2.5 rounded-[7px] px-2.5 py-1.5 text-left text-[12.5px] transition ${
                  isFocused
                    ? 'bg-sys-blue text-white'
                    : 'text-label hover:bg-well'
                }`}
              >
                <div className="min-w-0">
                  <div className="truncate font-medium">{opt.label}</div>
                  {opt.sublabel && (
                    <div
                      className={`truncate text-[10.5px] ${
                        isFocused ? 'text-white/80' : 'text-label-tertiary'
                      }`}
                    >
                      {opt.sublabel}
                    </div>
                  )}
                </div>
                {isSelected && (
                  <Check
                    className={`h-3.5 w-3.5 shrink-0 stroke-[2.2] ${
                      isFocused ? 'text-white' : 'text-sys-blue'
                    }`}
                  />
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
