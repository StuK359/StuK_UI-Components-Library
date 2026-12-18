# ORBIT / HUD-KIT — v2.3.1 fix cycle

Addendum to [TEST-REPORT.md](TEST-REPORT.md). It is a separate file because TEST-REPORT.md was being edited by another session while this cycle ran; fold it in when that settles.

**Subject:** `hud-kit.js` / `hud-kit.css` v2.3.0 → **v2.3.1**, and the inlined copy in `hud-kit-catalog.html`.
**Suite:** `tests/test_segments_log.py` — **39 / 39 pass** on v2.3.1 (run twice, same result). The same suite against v2.3.0 fails 24 of 39, which is the reproduction.
**Smoke:** `hud-kit-catalog.html` at 1280 px and 390 px: zero page or console errors, nothing left undefined, no horizontal overflow, both catalog meters now draw two segment colours instead of one.
**Environment:** headless Chrome via [Playwright](https://playwright.dev/python/), no GPU, webfonts blocked.

## Defects

### DEF-8 — segment colour set from script never showed · **Severity: High (wrong reading) · FIXED in v2.3.1 · pre-existing**
`<hud-meter>` wrote each segment's colour with `setAttribute('fill', …)`, and `<hud-load-ring>`, `<hud-heatgrid>` and `<hud-hexes>` did the same with `fill` or `stroke`. Those are [presentation attributes](https://developer.mozilla.org/en-US/docs/Web/SVG/Reference/Attribute#presentation_attributes): they sit below every author rule in the [cascade](https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_cascade/Cascade), and each of those nodes carries `.hud-fill`, `.hud-dim` or `.hud-hair`, which set the same property.

| Element | v2.3.0, measured | v2.3.1 |
| --- | --- | --- |
| `<hud-meter value="0.25">` | 40 of 40 segments in the accent | 10 accent, 30 in `--hud-line` |
| `<hud-meter>` past `warn` | 40 of 40 in warn, each with a warn stroke | 34 warn, 6 line, no stroke |
| `<hud-load-ring value="0.25">` | 0 accent, 0 line: all 48 in the dim tone | 12 accent, 36 line |
| `<hud-heatgrid>` | hot cells never took `--hud-warn` | they do, once the element has signal |
| `<hud-hexes>` | active outline never took the accent | it does |

The printed numeral was always right, so the bar and the number disagreed. **Fix:** a third cached writer, `S(node, prop, value)`, sets an inline style; an empty value removes it, which is how an element with `data-signal="none"` keeps its lit segments in the dim tone. A second fault rode along: `[data-state="warn"]` also set `stroke` on `.hud-fill` (crit did not). That selector now covers `.hud-signal` only.

**Why earlier suites missed it:** they asserted on `el.v`, `aria-valuenow` and the printed text. None read a computed colour. The new suite compares [`getComputedStyle`](https://developer.mozilla.org/en-US/docs/Web/API/Window/getComputedStyle) against the resolved tokens.

### DEF-9 — a `paused` `<hud-log>` showed placeholder traffic · **Severity: Medium · FIXED in v2.3.1 · pre-existing**
Two paths. `build()` pre-filled the log to `rows` with generated lines whatever `paused` said. And `render()` runs the generator; the clock skips a paused element, but `connectedCallback` and the [`IntersectionObserver`](https://developer.mozilla.org/en-US/docs/Web/API/Intersection_Observer_API) callback call `render()` directly. Measured on v2.3.0: two paused logs held 10 generated lines after one of them was scrolled into view twice, three seconds apart. **Fix:** `build()` pre-fills only an unpaused log, and `render()` returns when paused. To keep the layout where it was, the element sets `--hud-log-rows` from `rows` and the stylesheet's reserved `min-height` now applies after upgrade too; an empty paused log measures the same height as a full one.

### DEF-10 — `log.write()` could only stamp the current time · **Severity: Low (API gap) · FIXED in v2.3.1**
Replaying stored events printed the time of the replay. Both pages built on the kit so far overwrote the `.ts` node after each write. **Fix:** `write(msg, level, when)`; see the README.

## Coverage — `tests/test_segments_log.py`

| Class | Assertions | What it proves |
| --- | --- | --- |
| Meter colour | 10 | lit and unlit counts at ok, warn and crit; no stroke in warn; dim while unsignalled; first push lights the accent; colour follows a threshold crossing, survives a config rebuild and follows a scoped token override |
| Ring, heat grid, hexes, warn stroke | 8 | ring lit and unlit counts, warn colour, dim while unsignalled; heat cells take warn only with signal; hex outline takes the accent; a dial hub is not stroked in warn while its needle still recolours |
| Paused log | 10 | starts empty, same height as a full log, `render()` and scroll-into-view write nothing, `write()` lands with levels, a `rows` change trims and never pads, the scrollback cap holds, an unpaused log is unchanged, removing `paused` resumes the generator |
| `write(…, when)` | 9 | string verbatim, `Date` and epoch-ms print their own time, three kinds of unusable value fall back to now, omitted is now, markup in message and stamp is inert, chaining |
| Housekeeping | 2 | `HUD.version` is `2.3.1`; no page or console errors |

## Not done, and what follows from it

- **`tests/test_globe.py` was not run.** Its fixtures (`tests/bench.html`, the five-bay deck) were added to the project by another session after this workspace was created and are not on disk here. Its first assertion checks `HUD.version == '2.3.0'` and **will fail until that line reads `2.3.1`**. Nothing else in the globe code was touched.
- **The Ghostline deck was not re-tested against 2.3.1.** It carries the same two-rule meter workaround and overwrites log stamps; both become dead code under 2.3.1, not breakage. Its paused event log will now show only real lines.
- **Published artifacts were not changed.** Crash Watch and Ghostline each ship their own copy of the kit at 2.3.0 with workarounds in the page.
- **`index.html` still says v2.3** in its footer line; the catalog's was updated.
- **`MIGRATING-v2.md`** is not in the project and was not updated.
- Earlier suites (`test_sdet*.py`, `test_v21.py`) are not in this workspace and were not re-run. Firefox and WebKit remain unverified.
- **DEF-3** (ticker `scrollWidth` read per frame) is still open.
