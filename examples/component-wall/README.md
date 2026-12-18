# Component wall

The whole library on one page: all 28 core elements from [`hud-kit.js`](../../hud-kit.js) and all 28 from the [UI component pack](../../README.md#ui-components), in 63 live panels on demo feeds. Some elements appear more than once to show their variants.

The panels are mixed together and sorted by what they do, so similar marks sit side by side whichever file they come from:

1. **Gauges and scales:** dial, arc, load-ring, spindle, tape, horizon, rings, compass, tick-dial glyph, tuner, knobs
2. **Levels and bars:** meter, braille, VU, faders, manifold, spectrum, bars, burst, step-bars glyph, relay
3. **Streams and traces:** sparkline, area, ribbon, wave, scope, waterfall, ridge, eye, Lissajous, timeline, ticker
4. **Fields:** matrix, heatgrid, flow, archive
5. **Space and geo:** globe, radar, planet, orbit, polar, reticle, route
6. **Topology and logic:** nodes, cluster, hexes, tree, sequence, ladder, steps, automaton, rank
7. **Annotation:** readout, status, log, panel, dot-spinner glyph

Core elements sit in a `<hud-panel>`. UI components sit in a `<hud-instrument>` frame or a plain tile that shows the component's own header.

Open `index.html` directly. It links `../../hud-kit.*` and `../../components/hud-components.*`. The bar along the top has:

- **THEME:** the eight `data-hud-theme` presets, set on `<html>`. They restyle core elements and UI components alike.
- **GLOW:** soft (off), bright or overdrive.
- **SORTED / SHUFFLE:** shuffle reorders the panels at random, and `grid-auto-flow: dense` packs them. Sorted puts them back in family order.
- **PAUSE:** stops and starts the shared clock.

The layout is one table in the script (`WALL`). Each row gives the tag, its attributes, the column × row span, and the frame:

- `'panel:LABEL|TAG'` wraps the mark in a `<hud-panel>`.
- A string of attributes wraps it in a `<hud-instrument>`.
- `null` puts it in a plain tile.

Marks fill their cell instead of keeping the kit's usual size cap.
