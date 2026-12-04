"use client";

import { useRef } from "react";

export const tabId = (base: string, key: string) => `${base}-tab-${key}`;
export const panelId = (base: string, key: string) => `${base}-panel-${key}`;

/**
 * A tablist with roving focus (DIG-128, DIG-130): Left and Right move between tabs and select them,
 * Home and End jump to the ends. Each panel is the caller's `role="tabpanel"` element with
 * `id={panelId(base, key)}` and `aria-labelledby={tabId(base, key)}`.
 */
export function EditorTabs<K extends string>({
  base,
  label,
  tabs,
  value,
  onChange,
}: {
  base: string;
  label: string;
  tabs: readonly { key: K; label: string }[];
  value: K;
  onChange: (key: K) => void;
}) {
  const refs = useRef(new Map<K, HTMLButtonElement>());

  function onKeyDown(e: React.KeyboardEvent, index: number) {
    const last = tabs.length - 1;
    const next =
      e.key === "ArrowRight" ? (index === last ? 0 : index + 1) : e.key === "ArrowLeft" ? (index === 0 ? last : index - 1) : e.key === "Home" ? 0 : e.key === "End" ? last : null;
    if (next === null) return;
    e.preventDefault();
    const key = tabs[next].key;
    onChange(key);
    refs.current.get(key)?.focus();
  }

  return (
    <div role="tablist" aria-label={label} className="grid auto-cols-fr grid-flow-col rounded-pill border border-border p-0.5">
      {tabs.map((tab, i) => {
        const on = tab.key === value;
        return (
          <button
            key={tab.key}
            ref={(el) => {
              if (el) refs.current.set(tab.key, el);
              else refs.current.delete(tab.key);
            }}
            type="button"
            role="tab"
            id={tabId(base, tab.key)}
            aria-selected={on}
            aria-controls={panelId(base, tab.key)}
            tabIndex={on ? 0 : -1}
            onClick={() => onChange(tab.key)}
            onKeyDown={(e) => onKeyDown(e, i)}
            className={`min-h-10 rounded-pill px-3 text-sm transition-colors duration-150 ease-paper-quick ${
              on ? "bg-foreground text-background" : "text-foreground hover:bg-muted"
            }`}
          >
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}
