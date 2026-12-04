# Darkroom is gated until every screen is migrated

Decided: owner, 30 Nov 2026, DIG-158. Amends [0027](0027-darkroom-rollout.md).

- The Darkroom variables apply only under `:root[data-darkroom]` inside `prefers-color-scheme: dark`. Nothing sets `data-darkroom` yet, so the whole app stays in Archival Paper.
- Why: the header, the bottom nav, and most screens still use `paper-*` and `ink-*` classes. Without the gate, a phone in dark mode shows light pages with dark menus, dialogs, and sheets on top.
- New and restyled screens use the semantic classes (`bg-background`, `text-foreground`, `bg-card`, `border-border`, `text-muted-foreground`), so they are ready when the flag turns on.
- A later ticket migrates the remaining screens and sets `data-darkroom` on `<html>` in `src/app/layout.tsx`.
