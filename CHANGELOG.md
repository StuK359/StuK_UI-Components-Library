# Changelog

All notable changes to the StuK UI Components Library (ORBIT / HUD-KIT).

## 2026-12-17 — first public release

- Published as [`StuK359/StuK_UI-Components-Library`](https://github.com/StuK359/StuK_UI-Components-Library) under the MIT License.
- The UI component pack is renamed from its working name. Its files are now `components/hud-components.js` and `.css`, and the API is `HUD.components`.
- The complete README covers every element and UI component, with one screenshot per panel.
- The catalog's glyph plate demonstrates `<hud-glyph>` with three original glyphs.
- The component wall shows the whole library: all 56 elements in 63 panels, mixed together and sorted by family, with a SORTED button to restore the order after a shuffle.

## v2.5

- **`HUD.kit()`** returns `define`, `Base`, the cached writes `A` / `T` / `S`, the math and path helpers, `rng`, the demo generators and the clock, so an add-on pack defines elements with every kit contract and does not need to copy the base element. Nothing else in `hud-kit.js` changed.
- **UI component pack** (`components/hud-components.js` + `.css`): 27 UI components in six groups (scales, levels, traces, fields, attitude, logic) plus `<hud-instrument>`.
  - The pack adds a second ink, `--hud-cue`, for cursors and scales.
  - Each mark has a header you can crop with `bare`.
  - Multi-channel marks take `setLevels()`.
  - `data-hud-theme` offers eight presets and `data-hud-glow` turns on bloom.
  - Plate 08 of the catalog, `examples/component-wall/` and the [README](README.md#ui-components) cover it.
- The catalog build inlines the pack too.

## v2.4

- **New — `<hud-glyph>`**, the 28th element, and the glyph registry: `HUD.glyph(name, spec)`, `HUD.glyph(name)`, `HUD.glyphs()`, and the `window.HUD_GLYPHS` queue for a pack that loads first.
- **New**: glyph packs (a file of `HUD.glyph()` registrations).
- `hud-kit.css` gains the glyph rules and per-glyph placeholder ratios (between `glyph-ratios` markers, written by the build).
- `hud-kit-catalog.html` is now generated from `index.html` (`tools/build_catalog.py`), so the two cannot drift; `index.html`'s footer had been left at v2.3.
- Nothing existing changed behaviour. `test_segments_log.py` (39) and `test_globe.py` (124) pass unchanged apart from their version checks.
- Size: the two core files grow from about 28 kb to 35 kb gzipped.

## v2.3.1

- **Fixed — segment colour set from script never showed.** `<hud-meter>`, `<hud-load-ring>`, `<hud-heatgrid>` and `<hud-hexes>` wrote their per-segment colour as a [presentation attribute](https://developer.mozilla.org/en-US/docs/Web/SVG/Reference/Attribute#presentation_attributes) (`fill`, `stroke`). Any stylesheet rule outranks a presentation attribute, and every one of those nodes carries a kit class that sets the same property, so a meter drew all 40 segments lit whatever its value and a load ring drew all 48 in the dim tone. They now write colour through `S()`, a cached inline-style write that sits beside `A()` and `T()`. Unlit segments draw in `--hud-line`; lit ones take the accent, warn or crit colour of the committed value.
- **Fixed — the warn state stroked filled shapes.** `[data-state="warn"]` set a `stroke` on `.hud-fill` as well as on `.hud-signal` (crit never did), which outlined every meter segment and thickened dots and hubs in warn. The rule now touches `.hud-signal` only.
- **Fixed — a `paused` `<hud-log>` still showed placeholder traffic.** It was pre-filled with generated lines at build, and it wrote another whenever something called `render()` outside the clock: on connect, and each time the viewport observer saw it scroll back into view. A paused log now starts empty and holds only what `write()` gives it. An unpaused log behaves as before.
- **A log keeps its height.** The element sets `--hud-log-rows` from its `rows` attribute, and `hud-kit.css` applies the reserved `min-height` after upgrade as well as before it, so an empty paused log is as tall as a full one. Override `min-height` on `hud-log` if you want it to hug its content.
- **New — `log.write(msg, level, when)`.** `when` is optional: a `Date` or epoch milliseconds is stamped `HH:MM:SS`, a string is used as the stamp as given (`'2026-11-13'`, `'#0042'`), and anything else means now. Use it to replay stored events without rewriting the line afterwards.
- **If you worked around these:** a page-level rule such as `hud-meter rect.hud-fill[fill="var(--hud-line)"]` no longer matches anything and can go; so can code that clears a paused log's placeholder lines or overwrites a line's `.ts`.
- Found by rebuilding the Crash Watch dashboard on the kit; see [docs/TEST-REPORT-v2.3.1.md](docs/TEST-REPORT-v2.3.1.md).

## v2.3

- **New:** `<hud-globe>` (above), and a `props` key in `define()` for element-specific accessors. They are installed before `customElements.define` runs, because that call upgrades tags already in the document and `build()` runs inside it.
- **Fixed — `<hud-meter>` and `<hud-load-ring>` printed a rounded-to-segment value.** Both quantized their committed value to the segment grid (1/40, 1/48) and then printed it, so the numeral could only take 41 or 49 values: 98 of `max="500"` read `100`, 1 of `max="100"` read `0`, 45 % read `46%`. The commit grid is now the printed one (the integer unit, or 1 %) and the segments are derived from it — still one value for every renderer. If you asserted on `el.v` landing on a segment multiple, that no longer holds.
- Found by the reference example's review; see [docs/TEST-REPORT.md](docs/TEST-REPORT.md).

---
## v2.2

- Amber becomes the default accent. Severity reads as temperature: amber accent, orange warn, red crit.
- Both demo pages get a `HUE` control that rotates the whole kit through teal, red, white and back to amber, using only custom-property overrides.

## v2.1

- `data-signal="none|live"`: the accent claims "live" only once real data has arrived.
- `:not(:defined)` placeholders and metric-matched font fallbacks, for zero layout shift on load.
- v2.1.1: `hud-ticker` builds its DOM with `createElement`/`textContent`, not `innerHTML`; `contain: inline-size` stops wide content blowing out grid tracks.

## v2.0

- 60 fps rendering on a shared clock, with data sampling on a separate 30 Hz clock.
- Full reactivity: `observedAttributes`, reflecting properties, one code path for attributes and props.
- One animated value per element (a critically damped spring) and cached DOM writes.
- `role="meter"` with `aria-valuenow` committed when the value settles, not every frame.

## v1.0

- First release: 26 elements in five families.
