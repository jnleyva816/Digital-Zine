# Darkroom rollout and confirmed design values

Decided: owner, 30 Nov 2026, DIG-148. Builds on [0024](0024-design-language.md) and [0025](0025-rounded-surfaces.md).

- Darkroom switches the semantic (shadcn) variables only: `background`, `card`, `primary`, `border`, `input`, and the rest. Screens styled with `paper-*` and `ink-*` classes stay in Archival Paper until a later ticket moves them to the semantic classes. The `paper-*` and `ink-*` tokens are never remapped in Darkroom.
- The values that `DESIGN.md` listed as proposals stand as written: the Darkroom error, warning, and success colors, `edge` and `dark-edge`, the radius scale (6, 10, 14, 18, pill), and the three shadows.
- The card flip and the book page turn run 400 ms on `ease-paper`. With reduced motion, the flip is instant and the page turn is a 100 ms fade.
