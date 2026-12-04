# The app keeps its original fonts

Decided: owner, 4 Dec 2026, DIG-163. Amends [0024](0024-design-language.md) and [0027](0027-darkroom-rollout.md) on fonts only.

- The app uses the font stacks from before DIG-148: Georgia for display, Inter with system fallbacks for the UI, and the system monospace for data.
- Instrument Serif, Geist and Geist Mono no longer load in the app. PDF typefaces are separate (`src/lib/pdf/pdf-typefaces.ts`) and unchanged.
- Colors, radius, shadows, motion, and 44 px targets from DESIGN.md stay as they are.
