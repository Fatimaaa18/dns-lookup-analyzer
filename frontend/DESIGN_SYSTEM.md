# DNS ATLAS — Design system

## Art direction

**Beyond the Domain.** The interface treats DNS as invisible architecture: precise names, records and measurements in an oceanic space, with a softly illuminated network sculpture as its signature artwork.

The [approved Phase 02 composite mockup](./references/approved-mockup.webp) was inspected. Its directional lighting, delicate spherical contours, pale typography, restrained rim illumination and compact technical surfaces guide this implementation and the browser visual review. The frontend refines that reference through accurate data labeling, accessible controls and existing behavior. It does not implement unsupported mockup statistics, geography, DNS health scoring or a live root-to-authoritative progress illustration.

The homepage search is the primary action. Artwork supports the composition and never becomes a required interaction. Secondary views are compact working interfaces: useful data density, thin separators and selective surface contrast. There are no added promotional sections, testimonials or pricing components.

The **2.0.1 final polish** retains this Phase 02 foundation. It improves reading contrast, useful text sizes, material definition and interaction feedback within the existing components; it introduces no new view, metric or dependency.

## Palette

The mandatory Oceanic Graphite colors remain the base tokens in `style.css`.

| Token | Value | Role |
| --- | --- | --- |
| `--bg` | `#212A31` | Primary graphite background |
| `--surface` | `#2E3944` | Secondary surfaces |
| `--accent` | `#124E66` | Deep ocean illumination and accents |
| `--teal` | `#748D92` | Muted structural detail |
| `--text` | `#D3D9D4` | Primary typography |
| `--text-strong` in the 2.0.1 layer | `#E0E7E1` | Editorial headings and important numeric values |
| `--muted` in the Phase 02 layer | `#B6C5C7` | Readable secondary text on dark surfaces |
| `--silver` | `#C6D9D8` | Restrained illuminated detail |

Phase 02 border colors use pale oceanic tones at approximately 17% and 34% opacity. `--surface-soft` and `--surface-deep` support selective tonal separation. The stationary background combines broad directional illumination, a darker oceanic edge and a small tiled SVG grain asset. Its absolutely positioned layers span the document to avoid a viewport boundary in full-page captures. Keep lighting low frequency: no animated background texture, video or large photographic asset is needed.

The final polish slightly strengthens the upper-left illumination, adds a very faint diagonal highlight and deepens edge separation. These remain stationary tonal layers; the grain asset and Oceanic Graphite base colors are unchanged.

Semantic accents are quiet and accompanied by text. The final visual layer uses `#AFD0BE` for success, `#D5BF9C` for timeout/partial responses, `#E4B2A8` for errors/NXDOMAIN and neutral text for no records, not queried and unknown. An empty successful response must never acquire an error treatment merely because its count is zero.

Check text against the actual composed surface, particularly small labels. Decorative orbit lines can be subtle; functional text, focus and status information must remain readable. Automated lifecycle tests are not a contrast audit.

## Typography and hierarchy

| Use | Family | Treatment |
| --- | --- | --- |
| Editorial headings | Manrope, weight 300 | Large, open line rhythm with restrained negative tracking |
| Controls and prose | Inter | Clear size hierarchy, regular/medium emphasis |
| Domains, records and technical labels | JetBrains Mono | Selectable text, preserved data and predictable alignment |

Google Fonts are optional and requested with swap behavior. System sans-serif and monospace fallbacks keep the interface usable when external fonts fail. Avoid making a precise glyph width essential to form usability.

The hero heading remains two lines: **BEYOND / THE DOMAIN.** Each line has a mask wrapper for its entrance. Search controls remain in the normal document flow. Secondary-view headings are approximately 34–49px; Learn uses approximately 48–56px on desktop. Technical values have stronger emphasis than metadata, without turning every metric into a separate floating card.

Key reading sizes after the 2.0.1 polish are:

| Content | Desktop | Mobile, up to 700px |
| --- | --- | --- |
| Hero description | 16px | 14px |
| Form labels | 12px | 11px |
| Record values / TTL | 14px / 13px | 13px / 12px |
| Table headings / result tabs | 12px / 14px | 12px / 13px |
| Duration and record-count metrics | 34px | 30px |
| Metric metadata and informational notes | 12px | 12px |

Tabular numerals stabilize numeric values. Small figure indices and decorative labels remain subordinate; do not reuse their size for DNS answers or critical state information.

## Composition and surfaces

The final layer uses a maximum page width of 1424px with responsive side margins. The desktop hero balances editorial copy/search with the sphere. At narrower widths it stacks the artwork below the functional content. Keep the complete form usable on a standard laptop; do not introduce large empty bands to accommodate animation.

Use 1px borders and small radii where useful: roughly 3px for compact controls, 4–5px for analytical surfaces and up to 7px for the integrated search or environment dialog. Tables and structural dividers remain square. Avoid applying an identical rounded-container pattern to every section.

The `cinematic.css` layer loads last and owns the Phase 02 atmosphere and composition. The existing `style.css` remains responsible for the underlying component and responsive foundations. `learn.css` owns its lesson layout and SVG presentation. Keep changes within these boundaries to make future tuning predictable.

## Components

### Identity and navigation

The minimalist overlapping-orbit wordmark and restrained DNS Atlas lettering form the identity. The navigation is Lookup, Compare, History and Learn. Its animated underline follows the current link; `aria-current` remains the semantic authority. The environment button has a real mode-selection function and keeps demonstration/live state visible.

### Search

The domain input, Analyze button and record selector form one integrated surface. Focus changes the border and a restrained surrounding outline without shifting layout. The Analyze arrow remains directional feedback. Selection of A, AAAA, MX, NS, CNAME, TXT or All uses labeled native controls.

Analyze uses a stable gradient overlay with a changing background color so hover and press feedback interpolate. Its visible keyboard outline is 2px with a 4px offset. A precise-pointer hover moves the arrow 2px diagonally; reduced motion suppresses that movement. The label is 14px on desktop and 13px on mobile, with respective minimum button heights of 44px and 42px. The magnetic content interaction keeps the hitbox stationary. Mobile domain text is 14px and record selectors retain a 32px minimum height.

**2.0.2 maintenance, 10 December 2026:** the reduced-motion rule now uses `.analyze-button:hover:not(:disabled) .button-arrow`, matching the fine-pointer hover specificity so its later `transform: none` wins. This is the only runtime change; the 2.0.1 polish, normal interactions, architecture and dependencies remain intact. Current browser checks passed normal hover/focus behavior, populated records/comparisons without horizontal overflow at 320/390/768/1024/1440px, and authoritative-stage selection in Learn at 320px. Source cascade review establishes the selector correction, while all 35 existing tests, including motion lifecycle coverage, pass; OS/browser reduced-media emulation was unavailable and was not performed.

The request-state line and loading orbital graphic indicate a pending response. They contain no percentages, server-stage completion claims or fabricated timings. Demonstration responses resolve immediately, so they may not visibly show loading; do not slow them for visual effect.

### Results and analysis

Group actual query duration, record count, status and resolver information into a compact metric strip. Use selective surfaces for grouping, not decoration. Records sit in a structured table with thin row separators, visible TTLs and explicit copy/expand controls. Keep long IPv6 and TXT values selectable and able to wrap.

Tabs expose records and analysis. Type filtering preserves empty versus failed status. Analysis is derived from returned availability, TTL ranges and response timing. Copy feedback changes presentation without replacing accessible names. Expanding a record changes `aria-expanded` immediately; closing presentation may finish before the row becomes hidden.

### Resolver comparison

Three compact resolver groups use recognizable G, cloud and Q9 identifiers with full text names and addresses. These are UI identifiers, not a claim of official logo endorsement. Chart lengths use the returned duration relative to that comparison's scale. Text supplies each value and status, so bars are not the only information channel.

Fastest highlighting is computed from successful measured responses, including ties. Sample mode explicitly labels the result as fastest in the sample. Failures and missing durations cannot receive a fastest label. Answer values and TTL differences stay distinguishable in the side-by-side comparison.

The existing `.is-fastest` class receives a restrained brighter border, an inset top edge and stronger duration text. It is never assigned by resolver identity or a CSS position. Value groups reserve 60px at widths up to 960px and 53px up to 700px so wrapped fastest labels can coexist with aligned charts; recheck that alignment after typography changes.

### History

History is a dense ledger with clear domain/scope, local date/time, status, available record count and an explicit retrieval action. Search, status filters and refresh remain visible. Sample history and session memory are labeled; they must never be presented as persistent database storage.

### Educational resolution

Learn uses softly illuminated spherical graphite enclosures, fine orbital contours and distinct client/resolver/server glyphs. Upper-left rim light provides depth without heavyweight 3D geometry. Native stage buttons sit below their matching SVG nodes.

There is one SVG model. At less than 540px of diagram width it reprojects into three upper nodes and two lower nodes, with the authoritative server retained. The packet and visible connection share the same quadratic curve. Root and TLD referrals return to the recursive resolver before it asks the next server; the picture must not imply those servers forward the query to one another.

The refined packet is a small core with a short, fading trail aligned to the curve's tangent. Its opacity fades at both ends of each segment so it does not rest over a server glyph. Active-node rims, contours and orbital strokes transition softly. The lesson uses its existing paint loop and timing; this material refinement adds no animation scheduler or query-state claim.

The conceptual cold-cache disclosure remains adjacent to the diagram. Stage selection, Next, Play/Pause, Reset and replay keep their existing meanings. Cached answers and the RFC sources remain part of the lesson.

## Signature sphere

`sphere.js` uses Canvas 2D with projected three-dimensional geometry. A cached diffuse surface creates the volume. The rendering order is distant orbital geometry, the opaque shaded body, visible surface contours/particles and near orbital geometry. That order supplies real occlusion rather than stacking all lines over a transparent circle.

The sculpture has a fixed directional light, slowly rotating surface detail, sparse network connections, inertial pointer response and purposeful travelling orbital particles. It is abstract artwork, not a map, server distribution, geographic location or live DNS traffic. The matching static SVG remains available when Canvas cannot initialize.

The final polish makes grazing particles smaller and dimmer, keeps near-facing points crisp, strengthens the lit rim and refines contour/orbit stroke weight and ribbon opacity. Rounded line joins soften the orbital material. The geometry, 1,560 surface-particle count, rotation rates and cursor damping are unchanged, and the static fallback reflects the refined material.

Rendering is capped at 30fps and a device pixel ratio of 1.75. Geometry/projection buffers are reused and lighting is cached on resize. The canvas exposes `data-render-count`, `data-render-ms`, `data-dpr` and `data-motion-state` for development inspection. Render time is a measured draw-cost diagnostic, not an overall device-performance benchmark or application metric.

A zero-size canvas also suspends its frame scheduler and surface-cache work. Resize reconciliation resumes it when dimensions return, including the tested fallback without `IntersectionObserver`; unavailable layout reports `offscreen` rather than `running`.

## Motion foundation

| Motion | Current implementation | Constraint |
| --- | --- | --- |
| Hero entrance | CSS masks and staggered transform/opacity reveals | Controls do not wait for completion |
| View transition | Cancellable Web Animations, about 360ms | New semantic state is already active |
| Data reveals | Brief transform/opacity, 20ms stagger capped at 140ms | Do not change response order or values |
| Chart reveal | Scale presentation, about 540ms | Returned width remains the data authority |
| Record disclosure | Cancellable height/padding/opacity, about 250ms | Rapid reversals cannot hide a reopened row |
| Navigation underline | About 320ms | Follows current navigation and resize |
| Magnetic button content | Precise pointer only, maximum 3px | Hit target remains stationary; no idle loop |
| Copy acknowledgement | Temporary success treatment | Accessible label and copied data remain intact |
| Sphere | 30fps maximum, slow continuous rotation | Pause offscreen, hidden, user-paused or reduced motion |
| Lesson packet | User-started, 30fps painting maximum | Pause offscreen/hidden; no travelling packet with reduced motion |

Shared motion lives in `motion.js`; sphere and lesson lifecycles remain within their modules. CSS defines the entrance/loading styles. No GSAP or 3D framework is required. Hidden-tab and reduced-motion changes settle active interface presentation. Unsupported animation APIs leave working static controls.

## Accessibility and verification

Preserve semantic landmarks, field labels, native buttons, status text, live-region feedback, visible focus, tab keyboard behavior and the skip link. Do not move focus simply to demonstrate an animation. Touch layouts retain usable control targets and readable authoritative-stage labeling.

Before accepting a future visual change, inspect real content at desktop, laptop, tablet and 320/390px mobile widths. Check page overflow, long records, focused controls, font failure, reduced motion, Canvas failure and all query-state treatments. The approved reference guides visual judgment; technical data and controls retain their functional authority.

The Phase 02 review inspected homepage, populated results, comparison, history and Learn in Chromium. Independent 320/390/768/1024/1440px frames showed no horizontal page overflow for the populated All-records results and comparison. The nominal 1024×768 laptop frame kept the search controls visible; at 320px the lesson's three-plus-two projection kept the authoritative stage accessible. [PROGRESS.md](./PROGRESS.md) contains exact measurements, observed interaction checks and links to the seven delivered screenshot paths.

The targeted 2.0.1 browser pass revisited the view controls and repeated populated 11-record `atlas.test` results/comparison checks at all five widths without horizontal page overflow. The full regression suite passes **35 tests**, including five sphere tests covering the added zero-size fallback lifecycle. This does not replace a formal contrast or assistive-technology audit.

The final polish renderer reported a rolling draw-cost sample of **1.15ms at DPR 1** in cloud Chromium; offscreen suspension and pause/resume were observed. The earlier Phase 02 sample was 1.01ms. These individual local observations are not comparable performance benchmarks or evidence for other devices. Hidden-tab, system reduced-motion and failed-Canvas handling were verified by targeted unit tests, not OS/browser UI testing. Firefox, Safari, assistive technologies and physical-device performance were not tested. Preserve those evidence limits when reporting the result.
