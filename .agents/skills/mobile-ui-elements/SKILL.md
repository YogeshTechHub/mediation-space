---
name: mobile-ui-elements
description: Mobile-first UI and layout rules for React + Tailwind CSS apps targeting both Web and Capacitor Android APKs. Prevents overlapping elements, safe-area clipping, viewport overflow, and cramped navigation on small screens.
---

# Mobile & Web UI Elements Guide

Use this skill when designing, reviewing, or fixing UI components for responsive Web and Android APK viewports.

## 1. Prevent Flex Overlapping (Expanded Overlays & Players)
- **Never** combine `flex-1 min-h-0 justify-center` without `overflow-y-auto` when the child contains variable-height content (e.g., artwork/orb + multi-line metadata cards + controls). On short viewports (360×640 phones or short browser windows), `min-h-0` shrinks the container below its content height and `justify-center` pushes overflow into adjacent headers and seek sliders.
- **Fix:** Give the scrollable middle region `flex-1 min-h-0 overflow-y-auto` with `my-auto` on an inner wrapper (or `justify-start sm:justify-center` with padding) so content centers when space allows and scrolls cleanly without ever overlapping controls.

## 2. Safe-Area Insets (`env(safe-area-inset-*)`)
- **Never** combine base padding (`p-5 sm:p-8`) with `.pt-safe` / `.pb-safe` if those utilities set `padding-top: env(safe-area-inset-top, 0px)`—CSS cascade will overwrite `p-5` to `0px` whenever the inset is `0`.
- **Fix:** Use additive padding: `paddingTop: 'calc(1.25rem + env(safe-area-inset-top, 0px))'` or a dedicated safe-area wrapper.
- Position fixed mini-players above mobile bottom nav bars using `bottom-[calc(4rem+env(safe-area-inset-bottom,0px))]` and give `<main>` matching bottom clearance.
- Add `pb-safe` to bottom-sheet modals on mobile (`PackDetailModal`).

## 3. Dynamic Viewport Units (`dvh`)
- Use `min-h-dvh` and `max-h-[90dvh]` / `max-h-[40dvh]` instead of `vh` so mobile browser address bars and Android software keyboards do not clip content.

## 4. Navigation, Labels & Touch Targets
- Keep sidebar and tab labels concise (1–2 words, e.g. `Vethathiri`) to avoid bulky wrapping or truncation.
- Ensure interactive buttons/controls have at least `44×44px` tap targets (`min-h-[44px]`).
- Use `flex-wrap gap-2` on header and action rows so narrow `<380px` screens wrap gracefully.
- Never nest clickable `<span>` or `<button>` elements inside another `<button>`.
