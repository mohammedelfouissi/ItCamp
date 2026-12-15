'use client';

import { type KeyboardEvent, type ReactNode, useId, useRef, useState } from 'react';

/** Onglets accessibles (motif ARIA « tabs ») : flèches, Début et Fin déplacent le focus. */
export function Tabs({ tabs }: { tabs: { label: string; content: ReactNode }[] }) {
  const [active, setActive] = useState(0);
  const base = useId();
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const focus = (index: number) => {
    const next = (index + tabs.length) % tabs.length;
    setActive(next);
    refs.current[next]?.focus();
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const keys: Record<string, () => void> = {
      ArrowRight: () => focus(active + 1),
      ArrowLeft: () => focus(active - 1),
      Home: () => focus(0),
      End: () => focus(tabs.length - 1),
    };
    const action = keys[event.key];
    if (action) {
      event.preventDefault();
      action();
    }
  };
  return (
    <div className="rounded-md border border-border">
      <div
        role="tablist"
        className="flex flex-wrap gap-1 border-b border-border p-1"
        onKeyDown={onKeyDown}
      >
        {tabs.map((tab, index) => (
          <button
            key={index}
            ref={(el) => {
              refs.current[index] = el;
            }}
            type="button"
            role="tab"
            id={`${base}-tab-${index}`}
            aria-selected={index === active}
            aria-controls={`${base}-panel-${index}`}
            tabIndex={index === active ? 0 : -1}
            onClick={() => setActive(index)}
            className={`rounded px-3 py-1.5 text-sm ${index === active ? 'bg-button text-primary-foreground' : 'text-muted hover:bg-border'}`}
          >
            {tab.label}
          </button>
        ))}
      </div>
      {tabs.map((tab, index) => (
        <div
          key={index}
          role="tabpanel"
          id={`${base}-panel-${index}`}
          aria-labelledby={`${base}-tab-${index}`}
          hidden={index !== active}
          tabIndex={0}
          className="space-y-2 p-3"
        >
          {tab.content}
        </div>
      ))}
    </div>
  );
}
