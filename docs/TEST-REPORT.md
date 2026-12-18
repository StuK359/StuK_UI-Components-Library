# ORBIT / HUD-KIT — SDET Test Report

**Subject:** hud-kit.js / hud-kit.css v2.1 → **v2.1.1** (two defects fixed during this cycle)
**Suites:** `test_sdet.py` (44 assertions) + `test_sdet2.py` (23 assertions) + `test_v21.py` (24 assertions, prior cycle)
**Result:** **67 / 67 pass** on the final build. Two product defects found, fixed, and verified; three test-design defects found in the suite itself and corrected before results were trusted.
**Environment:** Headless [Chromium via Playwright](https://playwright.dev/python/), shared Linux container, **no GPU** (software rasterization), CPU-throttled. Firefox/WebKit binaries unavailable in this container — see [Gaps](#gaps--not-covered).

---

## Coverage matrix

| Class | Assertions | Result | What it proves |
| --- | --- | --- | --- |
| A. Functional / API contract | 9 | PASS | `push` chaining/targeting, `value` setter semantics, ring-buffer capacity, `state()` thresholds, `data-state` output, `HUD.stats()` shape, quantum commit (`el.v` on-grid; digits ≡ aria) |
| B. Reactivity & upgrade order | 8 | PASS | attribute ⇄ property one code path, pre-upgrade property replay ([React-19 hydration order](https://react.dev/reference/react-dom/components#custom-html-elements)), rebuild debounce (5 changes → 1 `build()`), hot attrs skip rebuild, live capacity trim, boolean reflection |
| C. Lifecycle & leaks | 5 | PASS | slotted children survive rebuild, log scrollback survives `rows` change, clock unsubscribe on detach (20-element create/destroy returns `subs` to baseline), keyed re-attach without double subscription, idempotent `remount()` |
| D. Negative / robustness | 6 | PASS | `NaN`/`±Infinity`/string/`undefined` hold last reading, clamp to `[0,1]`, garbage config falls back to defaults, capacity floor, unknown `demo` kind degrades to `walk`, 10 000-push flood bounded and < 200 ms |
| E. Timing, spring, dual clock | 7 | PASS | `smooth=0` snap, [critically damped](https://en.wikipedia.org/wiki/Damping) monotonic approach with zero overshoot, exact settle, mid-flight retarget keeps velocity, **fps 60→15 leaves sample rate at ~30 Hz**, paused-push immediate render at the element quantum, `HUD.pause` bus freeze/resume |
| F. Accessibility | 8 | PASS | [`role="meter"`](https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/Reference/Roles/meter_role) contract, unit in `aria-valuetext`, `aria-hidden` SVG, decorative `role="img"`, [`role="log"` + `aria-live`](https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/Guides/Live_regions), panel role-free, **`aria-valuenow` throttled to 1–8 writes / 2 s on a never-settling value (not 120)**, staleness floor, accessible-name fallback |
| G. Loading stability | 3 | PASS | **measured [CLS](https://web.dev/articles/cls) < 0.01 on a 500 ms-late script** via buffered `layout-shift` [PerformanceObserver](https://developer.mozilla.org/en-US/docs/Web/API/PerformanceObserver); pre-upgrade property + value replay |
| H. Performance & memory | 7 | PASS | write cache (**≤ 3 attribute writes/s on a settled mark** vs ~60+/animated attr without it), sync 80-element tick sweep 1.6 ms, linear per-element-per-second scaling across 10/20/40/80, catalog-scale 60 fps projection, degraded-environment fps floor, bounded series memory |
| I. Viewport gating & reduced motion | 6 | PASS | offscreen mark: 0 renders, > 10 samples; resume-on-scroll with correct buffer; [`prefers-reduced-motion`](https://developer.mozilla.org/en-US/docs/Web/CSS/@media/prefers-reduced-motion): clock paused, `smooth` forced 0, seeded deterministic frame, `push()` still redraws |
| J. Security, smoke, responsive | 11 | PASS (after fixes) | ticker injection inert, panel/log markup-inert, quote-forging inert; catalog + index: zero page/console errors, 26 definitions upgraded, **no horizontal overflow at 390 px**, non-zero mark sizes at mobile width |
| v2.1 acceptance (prior cycle) | 24 | PASS | placeholders, font fallbacks, signal-state lifecycle |

---

## Defect log

### DEF-1 — `<hud-ticker>` markup injection via `fields` · **Severity: Medium · FIXED in v2.1.1**
`fields` was string-interpolated into `innerHTML`; the probe `fields='<img src=x onerror=…>'` **executed** (`window.__xss === 1`) and quote-breaking could forge attributes. `fields` is developer config, but dashboard config is routinely templated from external data, making this a stored-[XSS](https://developer.mozilla.org/en-US/docs/Web/Security/Attacks/XSS) sink. **Fix:** tape built with `createElement`/`textContent`. **Verified:** injection and attribute-forging probes now inert; `hud-panel` label and `hud-log.write()` confirmed already inert.

### DEF-2 — nowrap min-content blowout → 1359 px mobile overflow · **Severity: Medium · FIXED in v2.1.1 · pre-existing (reproduced on v2.0)**
At 390 px, both demo pages scrolled horizontally to 1359 px. Root cause was two hops from the symptom: the ticker's `white-space: nowrap` tape contributes ~1309 px of min-content; the grid track holding its panel has default [`min-width: auto`](https://developer.mozilla.org/en-US/docs/Web/CSS/min-width), so the track inflated and dragged every sibling panel with it (the radar panel was the visible victim). Same latent defect in `hud-readout`'s nowrap label. A/B against the v2.0 originals confirmed pre-existing, not a v2.1 regression. **Fix:** [`contain: inline-size`](https://developer.mozilla.org/en-US/docs/Web/CSS/contain) on `hud-ticker` and `hud-readout` zeroes their min-content contribution. **Verified:** `scrollWidth ≤ 392` at 390 px on both pages; desktop layout unchanged (screenshots attached).

### DEF-3 — `<hud-ticker>` forces layout every frame · **Severity: Low (perf) · OPEN, recommendation filed**
`render()` reads `this.row.scrollWidth` per frame (the only [forced-reflow](https://developer.mozilla.org/en-US/docs/Glossary/Reflow) read in any hot path — audited by grep across all 26 elements). One ticker is cheap; many tickers thrash. **Recommendation:** cache the half-width, re-measure on rebuild and at ~1 Hz (or on [ResizeObserver](https://developer.mozilla.org/en-US/docs/Web/API/ResizeObserver)). Deferred rather than fixed: it subtly changes resize behavior and deserves its own verified pass.

---

## Performance findings (with environment caveats)

| Metric | Value | Notes |
| --- | --- | --- |
| Sync tick sweep, 80 elements | **1.6 ms** | Confirms the documented ~1.2 ms-class claim for the JS tick |
| Settled-mark DOM writes | **≤ 3 / s** | Write cache verified by spying `setAttribute`; the dominant v2.0 optimization holds |
| Per element per second (10 → 80 el) | flat / sub-linear | Gating suspends offscreen rows; no superlinear blowup |
| Attributed cost, 80 el steady state | script 12.5 + style 11.3 + layout 3.0 ms/frame | Measured via [CDP Performance metrics](https://chromedevtools.github.io/devtools-protocol/tot/Performance/) with build/teardown excluded from the window |
| Headless fps, 80 el | 17 (informational, not gated) | Task time 44.6 ms/frame; the gap over library cost is software rasterization — this container has no GPU |

Two engineering notes, neither a defect: SVG geometry attributes are *presentation attributes*, so hot-path `setAttribute` incurs style-recalc cost that the write cache minimizes but cannot eliminate — this, not JS, is the true per-element ceiling. And the spring's fixed 1/480 s substep means per-frame cost rises as fps falls (clamped at 64 ms ≈ 31 substeps), a mild self-limiting feedback; per-second cost stays constant, which is why the scaling assertion is stated per second, not per frame.

---

## Test-suite defects caught and corrected (for the record)

1. Paused-push assertion assumed a continuous quantum; `hud-meter` correctly rounds to its segment grid. Assertion rewritten against the element's own `quantum`.
2. First CDP window included 80-element construction/teardown, inflating per-frame numbers ~25 %. Split into build / measure / teardown phases.
3. Linearity gate compared per-frame cost across different frame rates; restated per element per second.

## Gaps / not covered

- **Cross-browser:** Firefox and WebKit binaries are absent from this container. `contain: inline-size`, `:not(:defined)`, `size-adjust`, and `aspect-ratio` are Baseline in all three engines, but this is verified by [compatibility data](https://developer.mozilla.org/en-US/docs/Web/CSS/contain#browser_compatibility), not execution.
- **`document.hidden` render suspension:** not falsifiable from page JS in headless; covered by code review only.
- **Real React 19 / Vue / Svelte integration:** simulated via the pre-upgrade-property harness (the mechanism React 19 relies on), not actual framework mounts.
- **Visual pixel-diff regression:** no committed baselines exist; this cycle establishes them (`qa-sdet-*.png`, desktop 1280 px + mobile 390 px, catalog + index).
- **Long-soak (hours) memory/drift** and true 120 Hz display behavior.

## Recommendations

1. Land DEF-3 (ticker `scrollWidth` cache) in a v2.1.2 with its own resize test.
2. Commit `qa-sdet-*.png` as visual baselines and add a pixel-diff step to the Playwright run.
3. Add Firefox + WebKit to the CI matrix once binaries are available; the suites are engine-agnostic as written.
4. Consider a `HUD.stats()` field exposing per-frame sample steps — it would have made the dual-clock and substep behavior directly observable instead of inferred.

---

## v2.3 cycle — `<hud-globe>` and the Ghostline reference example

**Subject:** hud-kit.js / hud-kit.css v2.2.0 → **v2.3.0**, plus `examples/ghostline-global-overwatch/`
**Suite:** `test_globe.py` — **75 / 75 pass** on the final build (run twice, same result), plus a 27-element smoke page and both catalog pages at 1280 px and 390 px with zero page or console errors.
**Environment:** headless Chromium via Playwright, no GPU, **no outbound network** — the example was exercised in snapshot-replay mode only. Earlier suites (`test_sdet*.py`, `test_v21.py`) are not in this workspace and were **not re-run**; see Gaps.

| Class | Assertions | What it proves |
| --- | --- | --- |
| Globe API contract | 14 | definition, canvas, `data-signal` none → live, `setPoints` clamps and drops bad rows, six kinds of garbage input do not throw, `stop()` eases to rest, `lon` attribute re-centres, `rotateTo` wraps, junk arguments ignored, threshold colouring |
| Pointer: mouse | 10 | drag turns the surface 1:1 in both directions (−20.80° measured vs −20.80° expected), grabbing state, slow release does not drift, tap toggles, press-and-hold freezes a spinning globe, a long press is not a tap, flick coasts and decays, right button ignored, `rotate` event sequence |
| Pointer: touch | 3 | touch drag 1:1 (24.95° vs 24.95°) via CDP touch events, tap toggles, **a vertical swipe still scrolls the page** |
| Keyboard + ARIA | 6 | arrow steps, `Shift` step, `Home`, `Space`, `role="slider"`, `aria-valuenow` / `aria-valuetext` follow |
| Paused clock / reduced motion | 5 | under `HUD.pause()`, the `paused` attribute and `prefers-reduced-motion`, drag, `setPoints` and `rotateBy` still repaint; no auto-spin under reduced motion |
| Lifecycle | 4 | pre-upgrade `points` survive, disconnect unsubscribes and reconnect resumes with one canvas, config change keeps the canvas (and an in-flight drag), resize re-fits the backing store |
| Performance | 2 | a held globe performs **0 paints in 600 ms**; a moving frame with 120 points costs **0.55 ms** at 400×328 |
| Security | 1 | a label containing `<img onerror>` creates no nodes and runs nothing |
| Theming | 1 | a scoped `--hud-crit` override recolours the spikes |
| Meter / ring rounding (DEF-5) | 2 | `<hud-meter>` prints the fed integer for 13 values across `max="500"` and `max="7"`; `<hud-load-ring>` prints the fed percent |
| Example, normal + reduced motion | 27 | no script errors or warnings with the network blocked, title, globe fed from the DShield snapshot at 925×760 backing / 370×304 layout, drag 1:1 inside the scaled stage, tap holds and the hint follows, overlays pass pointer events through, **every instrument has real data**, no `NaN` / `undefined` in any readout, no panel overflows, meters print the value they were fed |

### DEF-4 — accessors defined after upgrade · **Severity: High · found and fixed before release**
The first build installed `spin`, `drag` and the other `hud-globe` accessors after `define()` returned. `customElements.define` upgrades tags already in the document synchronously, so `build()` ran with `this.spin === undefined`: the angular velocity became `NaN` and a globe present at parse time never spun and had no tab stop, while one created later worked. The suite caught it on its first run (`spins at ~spin deg/s: 0.0`). **Fix:** `define()` takes a `props` map and installs it before registering.

### DEF-5 — `<hud-meter>` / `<hud-load-ring>` print a segment-rounded value · **Severity: Medium · FIXED in v2.3.0 · pre-existing**
Found in the example: the hazard board read `US LAND ALERTS 100 ACTIVE` beside a tile reading `LAND 98`, and `NEXT-BLOCK FEE 0 SAT/VB` for a fee of 1. Both elements set `quantum` to the segment size and printed the committed value, so the numeral moved in steps of `max/40` (or 2.08 %). **Fix:** commit on the printed grid, derive segments from it. This supersedes test-suite note 1 above, which had accepted the segment rounding as correct.

### DEF-6 — example: launch countdown sign · **Severity: Low · FIXED**
A launch more than 48 h in the past rendered `T-2D`; it now renders `T+2D`.

### Example review notes (no defect)
Every `innerHTML` sink in the example escapes feed text through `esc()`, link targets are either built from a numeric id, URL-encoded, or prefix-checked, and the kit's own sinks use `textContent`. Two cosmetic fixes: the ISS readout labels were ellipsised to `ISS AL…` / `I…` and are now `ALT` / `VEL`; the overlay captions on the globe no longer intercept the pointer.

### Gaps (this cycle)
- **Live polling was not exercised.** With no network here, the 32 feed definitions were parsed only against the bundled snapshot; a feed that changed shape since the snapshot was taken would not show up in these results.
- **Earlier suites not re-run.** The v2.1.1 assertions on `<hud-meter>` quantum behaviour need updating for DEF-5 before that suite will pass again.
- **Real touch hardware, Firefox and WebKit** remain unverified; touch was driven through CDP in Chromium.
- **Label collisions:** globe point labels are not collision-avoided against each other or against page overlays.

---

## Five-bay cycle — fixtures for the current Ghostline deck

**Subject:** `tests/test_globe.py` and its fixtures, brought in line with the five-bay deck in `examples/ghostline-global-overwatch/` (net / world / sky / market / wire, synced from the live artifact on 2026-11-15 UTC). No kit code changed; the deck changed by one CSS declaration (DEF-7).
**Suite:** `test_globe.py` — **114 / 114 pass** after the DEF-7 fix. Before it, 112 / 114 (run twice, same result): both failures were that one deck defect, seen in the normal and the reduced-motion run.
**Environment:** headless Chromium via Playwright, no GPU, no outbound network — snapshot replay only. The kit under test was the copy published with the live artifact (v2.3.0, 27 definitions); it was **not** compared byte for byte with the project's root `hud-kit.js` / `hud-kit.css`.

### What changed in the fixtures

| Fixture | Before | Now |
| --- | --- | --- |
| Deck and bench paths | Hard-coded scratch paths (`/home/claude/deck`, `/home/claude/work`) | Resolved from the repo: `tests/bench.html` and `examples/ghostline-global-overwatch/index.html`. `HUD_BENCH`, `HUD_DECK` and `HUD_CHROME` override. |
| `tests/bench.html` | Not in the project | Added. **Reconstructed** from what the suite calls (`g`, `d`, `slot`, a pre-upgrade `early`); the original bench page was never saved here. All 51 bench assertions pass against it, the same count as the v2.3 cycle. |
| Deck viewport | 2400×640, sized for the old 2400×640 stage | 2400×600 (4:1): the 4000×640 stage fits whole at scale 0.6, so the scaled-stage drag test still has a scale to prove. The deck now fits whole only at 4:1 or wider. |
| Pan viewport | None | 1280×640 (2:1): stage scale 1.0, 4000 px in a 1280 px viewport. |
| Overlay assertion | "Overlays do not block the globe", probed on a country row | Split in two. Captions still pass the pointer through; the rows are now drill targets by design, so the old probe point no longer reaches the globe. |
| Instrument selector | Eight named element types | Every `[data-signal]` element, so bays 4 and 5 are covered without listing them. |
| Output | Assumed `shots/` existed | Creates it. Adds market, wire and pan-end screenshots. |

### Coverage

| Class | Assertions | Result | What it proves |
| --- | --- | --- | --- |
| Globe bench (unchanged) | 51 | PASS | Everything in the v2.3 table above, re-run. Mouse drag −26.47° vs −26.47° expected; draw cost 0.49 ms with 120 points at 400×328. |
| Deck layout | 4 | PASS | Five bays, 32 panels and two globes on a 4000×640 stage, nothing undefined; a 4:1 viewport shows it whole with no scroll. |
| Deck, bays 1–3 (carried over) | 20 | PASS | No script errors or warnings with the network blocked, title, globe fed from the DShield snapshot at 925×760 backing / 370×304 layout, spin or face-the-busiest-source, drag 1:1 at stage scale 0.60 (−33.96° vs −33.96°), tap holds and the hint follows, meters print what they were fed, no `NaN` / `undefined`. |
| Deck, all bays | 2 | PASS | All 52 instruments read `data-signal="live"` from the snapshot. |
| Panel overflow | 2 | PASS (after fix) | No panel's content is larger than the panel. Failed on four market tiles until DEF-7 was fixed. |
| Bay 4 · market | 6 | PASS | One tile, readout and sparkline per Crash Watch series (10), the composite dial equals the average of the tile scores (24 vs 24.1), the by-state counts add up to the tiles. |
| Bay 5 · wire | 11 | PASS | Log fed from the snapshot (80 headlines), one chip and one status per source (9), origin globe fed and spinning, the filter box empties and restores the log, a source chip takes a source out (70 of 80) and puts it back. |
| Drill-down sheets | 10 | PASS | A tap on the globe opens no sheet; overlay rows, panels, market tiles and wire items each open one; Escape and the close button dismiss it; no script errors after all of it. |
| Pan mode | 8 | PASS | A 2:1 viewport fits height and scrolls; the deck drifts on its own (48 px in 1.5 s), any key stops it, the last bay scrolls fully into view; under reduced motion it does not drift. |

### DEF-7 — market tiles are wider inside than the tile · **Severity: Low (cosmetic) · FIXED**
Four of the ten Crash Watch tiles — CLAIMS 4WK, SHILLER CAPE, MARGIN DEBT, BRENT CRUDE — lay their content out 153 px wide in a 145 px tile, so the title bar, readout delta and sparkline run about 7 px past the right edge and the delta figure is cut. The other six fit. Cause, from the layout: `hud-panel.tile` is `display: grid` with an implicit `auto` column, and the nowrap title bar's min-content width sets that column; the four affected tiles are the ones with the longest title-plus-code. It is the same class of defect as DEF-2. **Fix:** `grid-template-columns: minmax(0, 1fr)` on `hud-panel.tile`, applied on 2026-11-15 to this folder's `index.html` and to the live artifact (version `1794755060-b0d1`). **Verified:** all ten tiles fit and the suite passes 114 / 114 on this folder's copy; on the live page the four tiles no longer overflow.

### Observation, not asserted
The stage's rows add up to 660 px (44 + 558 + 22, two 8 px gaps, 20 px of padding) in a 640 px box, so the feed footer ends 10 px below the stage. The same row sizes were in the three-bay version, so this predates the five-bay change. No assertion was added for it.

### Gaps (this cycle)
- **The bench page is a reconstruction.** It passes every bench assertion, but it is not the page the v2.3 numbers were measured on.
- **Bay 4's live path was not exercised.** `claude.use("db")` exists only in the published artifact; here the bay drew from `crash.js`.
- **Live polling was not exercised.** The 35 feed definitions were read only from the bundled snapshot.
- **Auto-pan resume** (60 s idle, held off while a sheet is open) is not tested; only start, stop and the reduced-motion case are.
- **`refresh.js` and `crash-build.js`** were syntax-checked, not run.
- **Chip state persists** in `localStorage`; each test context starts clean, so a stale saved selection is not covered.
- Firefox, WebKit and real touch hardware remain unverified, as before.

---

## Conflict-panel cycle — re-sync, DEF-11, and the v2.3.1 kit

**Subject:** `examples/ghostline-global-overwatch/` re-synced from the live artifact (version `1794755609-dcfb`, 2026-11-15 UTC), which had gained a Global Conflict panel in bay 3 in place of Global Headlines: `conflict.js`, a third `<hud-globe>`, a GDELT feed in `refresh.js` v1.4, new sheets in `drill.js`, and new bay 3 row heights. `tests/test_globe.py` extended to match.
**Suite:** `test_globe.py` — **124 / 124 pass** (run twice, same result). On the re-synced copy, before the fix below and before the suite was extended, it was 110 / 114: the globe count (now three) and the Orbital overflow, each failing in the normal and the reduced-motion run.
**Environment:** as the cycle above. **Kit under test: v2.3.0**, the copy the live artifact bundles.

### Not tested against kit v2.3.1
While this cycle ran, another session released kit v2.3.1 into the project root; see [TEST-REPORT-v2.3.1.md](TEST-REPORT-v2.3.1.md). This folder's `index.html` loads the root kit, so in the project it now runs on v2.3.1. That kit was not available in this workspace, so **nothing here was run on it.** The suite's version check now accepts `2.3.0` or `2.3.1` so that it does not fail on the number alone; every other result in this section is for v2.3.0. The v2.3.1 report expects the deck's meter and log workarounds to become dead code, not breakage; that expectation is theirs and is unverified.

### DEF-11 — Orbital panel taller than its row · **Severity: Low (cosmetic) · FIXED**
The conflict change shrank bay 3's middle row from 190 px to 170 px and narrowed the Orbital panel. Its three list rows then ended 2 px below the panel (content 170 px in a 168 px box), and the `VEL` readout label was cut to `V…`. **Fix:** 1 px row padding in the Orbital list, no margin under the ISS line, and a 4 : 5 split between the altitude and velocity readouts. Applied to this folder and to the live artifact. **Verified:** no panel overflows, both labels fit, and the list now ends 13.5 px above the panel edge.

(The numbers DEF-8 to DEF-10 belong to the v2.3.1 report. The live artifact's version label for this fix says "DEF-8"; it was written before the two reports were reconciled.)

### Added coverage

| Class | Assertions | Result | What it proves |
| --- | --- | --- | --- |
| Layout | 2 (changed) | PASS | Five bays and **three** globes on the 4000×640 stage. |
| Conflict globe | 10 | PASS | Fed from the GDELT snapshot (60 hotspots, one point each), backing store matches `density="2.5"`; the panel lists the top five and prints the totals (241 reports, 26 countries); it spins, or faces the top hotspot under reduced motion; a hotspot row opens that place's sheet; **a tap on a spike opens its sheet and leaves the hold state as it was**. |
| Instruments | 2 (changed) | PASS | 53 instruments live, up from 52. |

### Gaps (this cycle)
- **Kit v2.3.1**, as above. This is the one that matters.
- **The GDELT fetch was not run.** `refresh.js` v1.4 was syntax-checked only; the conflict panel was exercised from the bundled snapshot.
- **A tap on empty sphere** of the conflict globe (hold, no sheet) is not tested; the same kit behaviour is covered on the hacker globe.
- **Conflict lines in the event stream** are not asserted: whether one shows depends on the timestamps in the snapshot.
- **The footer** still ends 10 px below the stage, as noted above.

---

## v2.4 cycle — `<hud-glyph>` and the Micrographics Vol.1 pack

**Subject:** `hud-kit.js` / `hud-kit.css` v2.3.1 → **v2.4.0**: the `<hud-glyph>` element and glyph registry, `glyphs/micrographics-vol1.js` (20 glyphs from the supplied *Micrographics Vol.1* SVGs), catalog plate 07, and the reference example `examples/micrographics/`.
**Suite:** `tests/test_glyphs.py` — **59 / 59 pass**. Regression: `test_segments_log.py` **39 / 39**, `test_globe.py` **124 / 124** on v2.4.0 (each changed only to accept the new version number).
**Environment:** headless Chrome via [Playwright](https://playwright.dev/python/), no GPU, webfonts blocked (fallback faces in every screenshot and measurement).

### Coverage — `tests/test_glyphs.py`

| Class | Assertions | What it proves |
| --- | --- | --- |
| Registry | 6 | version; the pack registers 20 glyphs in order; a pack queued on `window.HUD_GLYPHS` before the kit is drawn at upgrade; `HUD.glyph(name)` describes meters and ornaments and returns `null` for unknown names (including `__proto__`); ten malformed specs each throw a `TypeError` and register nothing |
| Value rendering | 6 | meter lights round(v·n) cells in the accent; warn and crit recolour them; point lights exactly cell floor(v·n); the needle rotates to v·360° about its pivot; `spread` moves each corner `amp` toward the centre; `push()` springs to the new count |
| Signal + semantics | 9 | no value → `data-signal="none"`, *awaiting signal*, lit cells dim; first push → live accent; meter glyphs are `role="meter"` labelled by title; scanners and ornaments are `role="img"` with no signal attributes; scan → meter starts unsignalled, but remembers a value received while scanning; ornaments run on the shared clock and stop on `HUD.pause()` |
| Reactivity + lifecycle | 5 | an unknown glyph reserves its box with the svg hidden; registering it later redraws the waiting tag as a live meter; the `glyph` attribute swaps artwork; `glyph` / `mode` properties reflect; create-and-remove returns the clock's subscriber count to baseline |
| Security | 2 | `text` overrides and markup in a registered title, letter or label never parse |
| Performance | 2 | a settled meter glyph makes **0 DOM writes a second**; 100 live glyphs cost **0.69 ms a tick** |
| Fidelity | 20 + 1 | every glyph, with all tokens black on white and its value parts at rest, matches its source SVG to **F1 ≥ 0.995 within one device pixel at 720 px** (17 score 1.000; `dot-bank` 0.9995, `link-strip` 0.996); `tag-rail` passes a 0.985 bar because its letters are set in the kit's mono face, not the source's Roboto Mono |
| Pages | 7 | catalog, `index.html` and the example at 1280 and 390 px: no errors, no horizontal overflow, nothing undefined, every glyph drawn; with the kit and pack loaded 400 ms late, the content below 20 glyphs moves 0 px (layout-shift score 0) |

### Design decisions worth reviewing

- **One element, not twenty.** The artwork is data in a registry, so the remaining components of the volume go in without new tags, and every glyph shares one tested code path.
- **Colour is CSS, state is an attribute.** Cells toggle `data-on`; the stylesheet maps lit / warn / crit / no-signal to tokens. This follows the v2.3.1 lesson (colour that is data must not be a presentation attribute) without inline colour strings.
- **Strokes scale with the artwork** except on four glyphs drawn with 0.75-unit hairlines (`ray-fan`, `tag-rail`, `crate-bays`, `cell-colony`), which draw 1 px. `orbit-target` keeps scaling strokes because its dash pattern is in artwork units.
- **`sector-disc` geometry is derived:** its source is one outline, so the eight wedges are cut from that outline's own curves and slit edges. The fidelity test covers it (F1 1.000).

### Gaps (this cycle)

- **Firefox, WebKit and real touch hardware** are unverified, as before.
- **The published Ghostline and Crash Watch artifacts** were not touched; they bundle their own kit copies.
- **`HUD-KIT-TUTORIAL.md`** in the project is the older copy (a newer one was written in another session and is not in the project); it does not cover glyphs.
- **The pack's licence** is not something a test can check: see the README's *Artwork and licence*.
- **DEF-3** (ticker `scrollWidth` read per frame) is still open.
