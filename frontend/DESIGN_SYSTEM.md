# DNS Atlas 3.5 — Copper Edition design system

## Art direction

The approved [Subtle Elegance reference](./references/copper-edition-approved.webp) is the primary 3.0 visual source. Near-black space, a warm metallic key light, quiet graphite depth, a copper second headline line and a precisely framed search field establish a premium scientific instrument. The earlier Phase 02 reference remains in `references/approved-mockup.webp` for provenance, not as the current palette.

The redesign retains the existing lookup, compare, history and learn navigation and all actual data controls. The reference's different nav labels, GitHub button, Get Started CTA, feature-card strip, palette presentation strip and geographical continent shapes are not copied: they would duplicate navigation, invent destinations or imply unsupported features. The sculpture remains abstract, not a map or observed network. A static dotted contour field echoes the reference's quiet waves without becoming a distracting feature.

## Official palette

| Token / role | Color | Usage |
| --- | --- | --- |
| `--bg` | `#020403` | Obsidian base; edges and dark space |
| `--accent` | `#5F2E1B` | Primary button material and low-frequency warm illumination |
| `--surface` | `#1A2324` | Graphite surfaces, table headers, dialogs, comparison cards |
| `--charcoal` | `#141413` | Inset search, record surfaces, secondary elevation |
| `--copper` | `#C98C68` | Copper headline, brand, active indicators, focus and visualizations |
| `--text` / `--text-strong` | `#E8E5DF` | Primary editorial and technical text |
| `--muted` | `#A4AAA7` | Secondary copy, metadata and form hints |

Tonal variants are derived from these values: highlights `#EDBB95`, warm primary-button text `#F7EDE5`, hover copper `#81472E`, pressed copper `#492517`. `--teal` and `--silver` remain legacy internal aliases for the copper accent to keep existing component selectors compatible; do not add new blue-toned UI with them. Semantic green, amber and red are independent from the palette: successful status `#AFD0BE`, warning/partial/timeout `#D5BF9C`, error/NXDOMAIN `#E4B2A8`, neutral missing/unknown `#A4AAA7`. Demo labels use warm neutral copper, not green. Fastest successful resolver retains subdued green because it is a data-driven semantic distinction, not a brand ranking.

## Typography and layout

- Manrope display, Inter interface, JetBrains Mono values. The external font declarations remain unchanged; Arial/Consolas/system fallbacks keep the app usable offline. Screenshots in this release use the fallbacks, not verified downloaded fonts.
- Hero sentence-case **Beyond / the domain.** with copper second line, weight 500, desktop scale `clamp(64px, 7.3vw, 110px)`, compact line height and responsive 320px-safe scale. Existing masked entrance retained. Editorial whitespace, not promotional filler.
- Desktop content width up to 1360px, 72px side gutters at 1280px+, 32px on standard laptop widths, 18px on phone. Layout shifts to text-then-art at 960px. Search and demo notice are prioritized.
- Data values retain 14px desktop / 13px mobile and monospaced wrapping. Distinguish metric values from labels; use tabular numbers. No fake statistics or decorative badges.

## Surfaces, interaction and components

- `cinematic.css` owns stationary radial graphite light, a copper key light, subtle grain and an understated static contour field. `style.css` owns base responsive structure and semantic states. `learn.css` scopes the lesson. `constellation.css` is appended after the existing layers; Phase 03 changes only lookup-state presentation, subtle atmospheric light, scrollbar and selected-node emphasis; approved composition is unchanged.
- Integrated search surface uses charcoal/graphite; copper button uses light text, distinct hover/active tones, visible peach focus and existing bounded magnetic content. Radio selection remains native and keyboard-accessible. Preserve the 2.0.2 reduced-motion specificity fix.
- Metric groups and record tables use graphite and charcoal with thin warm-neutral separators. Active tab and record filters are copper. Copy feedback stays green. Tables and long TXT values wrap on small screens.
- TTL charts and ordinary duration bars use copper; the computed `.is-fastest` card retains the restrained semantic highlight. No change to chart values, comparison calculations, or rank logic.
- History is a compact ledger; status text is semantic and always explicit. The environment control and demo/source labels stay visible.
- Learn uses copper-lit SVG node surfaces, fine orbital paths and copper packet trails. The existing referral-correct route, stage labels, playback, pause and reset remain. Educational labels must not be removed.

## Signature artwork

`sphere.js` retains projected 3D geometry, fixed key lighting, occlusion, cursor inertia, and cached 2D shading. The Copper material uses a dark graphite/green-black body, warm rim/specular band and silver-copper points. 3600 candidate points use a deterministic unit-sphere density mask to suggest a structured, non-geographic network; existing visibility and depth tests remain. Three oblique orbits are thinner metallic trails with depth occlusion. Three packets use small warm pinpoints and a restrained halo. Only geometry and paint parameters changed; no DNS data enters the renderer.

Performance architecture unchanged: one animation loop, 30fps maximum paint cadence, DPR cap 1.75, cached surface capped at 640 squared texels, bounded input inertia, visibility/size/observer pause, system-reduced motion and SVG fallback. The additional `assets/copper-contours.svg` is static, with no JavaScript or second animation loop. Avoid heavy gradients with animated blur, videos, real-time 3D engines or remote textures.

## Accessibility and QA

The official solid-color pairs were measured using relative luminance: primary on obsidian 16.36:1, secondary on obsidian 8.70:1, copper on obsidian 7.28:1, primary on graphite 12.75:1, secondary on graphite 6.78:1, copper on graphite 5.68:1, primary on charcoal 14.66:1, button text on deep copper 9.61:1, button text on hover copper 6.33:1. These are token checks, not a complete WCAG audit of composited gradients, all disabled states or assistive technology.

Retain native controls, labels, focus indicators, status text, source labels and reduced-motion support. Review all six views at 320/390/768/1024/1440px, including long TXT, keyboard tabs and authoritative stage. See VERIFICATION for observed evidence and constraints.

## Phase 02 — DNS Constellation

The constellation extends the current copper material rather than redesigning the homepage. The scene is a charcoal/graphite field, subtly dotted, with thin copper rings and links. The queried domain uses the largest layered circular control; type hubs use medium copper-rimmed controls with real group counts; record leaves are smaller numbered controls. The selected node and its logical membership edges use the brighter `#EDBB95` / `#E8AF89` highlights. The inspector is a graphite/charcoal surface with typographic fields and quiet separators; technical values use mono, wrap and remain selectable. Semantic status and demonstration markers remain independent of the copper selection color.

On stage widths below 590px the overview contains only populated type hubs; selecting one opens a focused radial group. The inspector stacks under the graph at the smaller viewport breakpoint. Desktop uses a domain, group and answer ring with a maximum of three answers per type page. All records are accessible using paging or the original table. Native buttons have measured 46px minimum graph targets for the tested five widths; keyboard focus uses a 2px high-contrast peach outline. Focus, pressed state, live-region selection announcements and keyboard navigation must be preserved.

SVG paths are decorative, aria-hidden membership edges; no physical topology, coordinates, network traffic or inferred alias chains. A single 48-second copper orbit is decorative rather than a simulated request. It pauses when hidden/offscreen or manually paused; reduced-motion disables the orbit and transitions. Selection updates stable geometry without restarting the orbit. Long domains truncate only in the central control; the full domain remains in the inspector and accessible name. Keep the record table as the alternative representation.


## Phase 03 — cinematic search motion specification

The palette, typefaces and layouts are unchanged. Pending is a UI state, not a measured stage of DNS resolution. It begins only after successful validation and ends on request settlement or cancellation.

| State | Presentation | Timing / constraint |
| --- | --- | --- |
| Idle | Calm existing sculpture and orbit | Original rotation, no lookup energy |
| Validated/pending | Copper button and border, spinner, visible source-preserving pending caption | Immediate semantic feedback; no forced wait |
| Sustained pending | Copper sweep, subtle atmosphere, eased particle light and orbital convergence | 100–120 ms decorative onset; convergence ≤3.5%, speed ≤1.55× idle, extra particle alpha ≤.12 |
| Returned response | Content visible from first render; readable stagger of metrics and record rows | Container 260 ms from .94 opacity; rows 290 ms from .90 opacity, 16 ms step capped at 112 ms |
| Returned DNS error or transport failure | Immediate stable existing failure presentation | No successful-result entrance; pending energy reset to zero |
| Aborted / reduced motion | Remove pending treatment or suppress decorative motion | Request owner controls pending state; reduced motion does not alter request execution |

Canvas still uses the existing 30fps render ceiling, DPR ≤1.75, cached surface and single frame scheduler. Rim light receives a very small warm lift; no extra textures, Canvas, animation framework or large blur layers. User pause, document-hidden and offscreen checks take priority. The thin scrollbar now uses `#514239` against Obsidian rather than bright copper. Selected constellation paths use `#EDBB95`, width 1.85px, and selected nodes use a restrained ring. Wide graph height uses `min(590,max(498,round(width*.69)))`, formerly 520–630px; compact geometry stays 352px, node dimensions and relationships are unchanged. Mobile pending button gives spinner and label sufficient room without changing its idle dimensions. Accessibility, visible focus, native controls and source labels have priority over spectacle.


## Phase 04 — Atlas Lab / 01

The original Learn lesson stays intact. A native **Explore Atlas Lab** shortcut focuses the new section heading and scrolls to the lab below the resolution path; no new primary navigation or route. A split scientific workbench uses existing graphite `#1A2324`, charcoal `#141413`, obsidian `#020403` and restrained copper `#C98C68` marks, with a thin copper-neutral border, square-edged surfaces, static radial material depth, and a quiet ledger. Manrope headings, Inter interface labels and JetBrains Mono time/count data inherit the existing type tokens.

The SVG circular TTL instrument has a 60-tick outer scale, copper arc from the actual remaining/stored lifetime ratio, accessible textual readout and semantic state text. No-cache/expired/zero all show a depleted arc, but distinct labels explain why. `#AFD0BE` indicates valid cached answers/hits, `#D5BF9C` expiration or TTL zero, `#C98C68` a fresh-query event; text does not rely on color alone. Track and decorative strokes are not interpreted as live data. The control area uses native labeled number inputs, full-height buttons (44px minimum), visible focus, explicit applied-TTL helper, and a query CTA. A simplified three-node route highlights client/resolver only for a hit and both links for a miss. Route illumination is last-query state; an optional 850ms pulse is purely illustrative, no latency measurement. State changes are immediate.

Above 650px the instrument and resolver workbench sit side by side; at 650px and below they stack. Timeline rows wrap at phone widths; scrollable event region is keyboard-focusable and capped to the last 40 events. Counters retain all queries. Keep the existing lesson and all other UI layouts unchanged. The dial transitions only its arc (160ms), and route pulses are canceled on hiding, repeated queries, destroy or reduced-motion preference. System reduced motion also suppresses scoped CSS transitions. The clock is functional data, not decorative motion, so it continues if the learner starts it even in reduced motion. No new canvas/RAF loop, font or texture.


## Phase 05 — Command Palette

A compact native modal provides quick access without replacing the four approved navigation links. Its only persistent element is the outlined 44px minimum search-icon trigger alongside the environment control; the keyboard hint is shown on larger desktop layouts. On the smallest phones the environment icon is hidden (its mode label and button remain), so both controls and brand fit on the original header row. Tablet spacing is adjusted only to accommodate the new control.

- Dialog width up to 560px, centered and capped by the dynamic viewport; a scrollable list handles short viewports without clipping keyboard access. The search field, header and keyboard hints stay visible. Graphite (#1A2324) to charcoal (#141413) material, obsidian (#020403) input, restrained copper border/highlight (#C98C68 / #5F2E1B), primary #E8E5DF and secondary #A4AAA7. No backdrop blur or neon; a dark translucent backdrop isolates the modal. Typography remains Manrope / Inter / JetBrains Mono with existing system fallbacks.
- Native SVG line icons and 54px minimum command rows, selected state outlined in copper. Disabled commands remain readable and show an explanation; disabled rows are not keyboard execution targets. No-match state has meaningful alias suggestions. The active option is communicated through `aria-activedescendant` and `aria-selected`, not color alone. Visible focus ring on trigger/close and copper focus-within border on the search field.
- Native `dialog.showModal()` prevents background interaction. Escape, deliberate backdrop click, same shortcut and explicit close restore opener focus (or the persistent trigger if the opener is unavailable); command execution sends focus to the chosen destination. Tab stays in the modal. A filtered list is immediately available; no artificial delay or request on opening.
- CSS-only 180ms opacity/translate/scale transitions with `display`/`overlay` discrete transition enhancement. No extra Canvas loop, JS motion timers or heavy filter. Closed dialog cannot receive pointer input. Reduced motion disables these transitions and transforms while keeping all interactions. Use viewport-relative limits rather than a fixed height; do not redesign earlier surfaces.

## 3.5.0 compatibility extension

The approved Obsidian/Copper palette, typography, motion, page composition and modules remain unchanged. SOA uses the same record selector and type label language as the other six types. Live ALL is visibly disabled with an explanation; A is the default. Unknown history status uses neutral styling and “Not reported”; unknown count displays an em dash. Missing ownership is textual, not invented. The constellation uses seven evenly spaced type hubs (360°/7), leaves bounded by the sector, unchanged 44px+ interactive target sizes and the existing compact focused-group layout. Only these compatibility-driven UI changes were introduced; no new visual feature.


## 3.6.0 Live ALL extension

Keep the Copper Edition palette and existing component hierarchy. Live ALL uses the existing record selector; A remains the default. The four dashboard metrics retain their existing styling: aggregate browser elapsed time replaces the single resolver duration, and resolver provenance points to the individual outcome disclosure. The outcome rows use native details/summary, original semantic badges, mono timings and responsive wrapping. Missing values remain explicit; errors never use the success style. Record filters, TTL chart, seven-group Constellation, cinematic pending lifecycle, Learn, Atlas Lab, and Command Palette are reused rather than redesigned. The comparison dropdown continues to disable ALL in Live mode.
