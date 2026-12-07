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
  const rootRef = useRef<HTMLDivElement>(null);

  const selected = options.find((o) => o.value === value) ?? options[0];

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="mac-btn-secondary flex w-full items-center justify-between gap-2 rounded-[8px] px-2.5 py-1.5 text-left text-[12.5px] font-medium text-label transition"
      >
        <span className="truncate">{selected?.label}</span>
        <ChevronsUpDown className="h-3.5 w-3.5 shrink-0 text-label-tertiary" />
      </button>

      {open && (
        <div
          className={`absolute z-50 mt-1.5 max-h-56 min-w-full overflow-y-auto rounded-[11px] bg-white/95 p-1 backdrop-blur-xl ${
            align === 'right' ? 'right-0' : 'left-0'
          }`}
          style={{
            boxShadow:
              '0 0 0 0.5px rgba(0,0,0,0.12), 0 10px 28px -4px rgba(0,0,0,0.16), 0 2px 6px rgba(0,0,0,0.06)',
          }}
        >
          {options.map((opt) => {
            const active = opt.value === value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                }}
                className={`flex w-full items-center justify-between gap-2.5 rounded-[7px] px-2.5 py-1.5 text-left text-[12.5px] transition ${
                  active
                    ? 'bg-sys-blue text-white'
                    : 'text-label hover:bg-black/[0.05]'
                }`}
              >
                <div className="min-w-0">
                  <div className="truncate font-medium">{opt.label}</div>
                  {opt.sublabel && (
                    <div
                      className={`truncate text-[10.5px] ${
                        active ? 'text-white/80' : 'text-label-tertiary'
                      }`}
                    >
                      {opt.sublabel}
                    </div>
                  )}
                </div>
                {active && <Check className="h-3.5 w-3.5 shrink-0 stroke-[2.2]" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
