# StuK UI Components Library

**ORBIT / HUD-KIT** · real-time dashboard UI components

![The component wall: the whole library, live](docs/screenshots/component-wall.webp)


**A web component library for real-time data dashboards: 28 core elements plus 28 UI components, drawn in a technical-HUD style.** Gauges, streams, fields, topology marks, a draggable globe, scopes, spectrograms, tuners, VU stacks, flow fields and framed panels. Every one is a standard [custom element](https://developer.mozilla.org/en-US/docs/Web/API/Web_components/Using_custom_elements) drawn in [SVG](https://developer.mozilla.org/en-US/docs/Web/SVG) or [canvas](https://developer.mozilla.org/en-US/docs/Web/API/Canvas_API). There is no framework, no build step and no chart library.

The look is hairline vectors, monospaced uppercase labels, a near-black plate, and one amber accent that brightens only when real data arrives. A second cyan "cue" ink marks cursors and scales. Eight theme presets restyle everything through CSS custom properties.

[![tests](https://github.com/StuK359/StuK_UI-Components-Library/actions/workflows/tests.yml/badge.svg)](https://github.com/StuK359/StuK_UI-Components-Library/actions/workflows/tests.yml)
&nbsp;MIT licensed · vanilla JS · ~36 kb gzipped for the core, ~22 kb more for the UI component pack

## Demos

| Page | What it shows |
| --- | --- |
| [`index.html`](index.html) | **The catalog.** A live specimen sheet: every element and UI component on eight plates, a working console, usage notes. Click any cell to copy its markup. **Live:** <https://stuk359.github.io/StuK_UI-Components-Library/> |
| [`hud-kit-catalog.html`](hud-kit-catalog.html) | The same catalog as one self-contained file you can open with nothing beside it. Built from `index.html` by `tools/build_catalog.py`. |
| [`examples/component-wall/`](examples/component-wall/index.html) | **The component wall.** The whole library, all 56 elements, in 63 live panels mixed together and sorted by what they do (gauges, levels, traces, fields, geo, logic, annotation). It has theme, glow, sort/shuffle and pause controls. **Live:** https://stuk359.github.io/StuK_UI-Components-Library/examples/component-wall/ |
| [`examples/ghostline-global-overwatch/`](examples/ghostline-global-overwatch/index.html) | **Ghostline: Global Overwatch.** A full five-bay wall built only from kit elements, with three globes, fed by a snapshot of real public feeds. |

Open any of them straight from disk. Nothing needs a server.

## Contents

- [Quick start](#quick-start)
- [Core ideas](#core-ideas): values, `push()`, attributes, signal state, thresholds, clocks
- [Core elements (28)](#core-elements): radial, stream, field, topology, geo, glyph, annotation
- [UI components (28)](#ui-components): scales, levels, traces, fields and bodies, attitude and polar, logic, the framed panel
- [Themes and glow](#themes-and-glow)
- [Using it with React, Vue and Svelte](#using-it-with-react-vue-and-svelte)
- [Behaviour notes](#behaviour-notes)
- [Extending the kit](#extending-the-kit)
- [Repository layout](#repository-layout) · [Tests](#tests) · [Browser support](#browser-support) · [License](#license)

---

## Quick start

```html
<!doctype html>
<link rel="stylesheet" href="hud-kit.css">
<link rel="stylesheet" href="components/hud-components.css">   <!-- optional: the UI component pack -->
<script src="hud-kit.js" defer></script>
<script src="components/hud-components.js" defer></script>      <!-- optional; always after hud-kit.js -->

<body style="background: var(--hud-void)">
  <hud-panel label="CORE LOAD" tag="CPU-01">
    <hud-load-ring id="cpu" label="LOAD" warn="0.8" crit="0.95"></hud-load-ring>
  </hud-panel>

  <hud-instrument id="alt" label="ALTITUDE" unit="m" max="600" sides>
    <hud-tape span="80"></hud-tape>
  </hud-instrument>

  <script>
    // values are normalised 0–1; `max` only scales what is printed
    setInterval(() => {
      cpu.push(Math.random());
      alt.push(0.4 + Math.random() * 0.2);   // the frame passes the value to the tape inside it
    }, 500);
  </script>
</body>
```

To see a mark move before you have a data source, add `demo` (`walk`, `sine`, `breathe`, `noise`, `spike` or `ramp`). It plays a synthetic signal. Remove it in production.

```html
<hud-sparkline demo="spike" label="RX" unit="MB/S" max="120"></hud-sparkline>
```

You can also copy `hud-kit.css` and `hud-kit.js` (and the two `components/` files) into any project. Or load them from the [jsDelivr](https://www.jsdelivr.com/) CDN, for example `https://cdn.jsdelivr.net/gh/StuK359/StuK_UI-Components-Library@main/hud-kit.js` (pin a tag in production).

---

## Core ideas

Every element and UI component follows the same five rules.

1. **Values are normalised 0–1.** `el.push(0.62)` or `el.value = 0.62`. `max` and `unit` only change what is printed (`max="600" unit="m"` prints 372.0 m), never the input range.
2. **One value per element.** A critically damped spring moves the drawn value (`el.v`) toward the target (`el.value`). The needle, arc, segments and digits are all drawn from that one rounded number, so the digits always match the geometry.
3. **Attributes and properties are the same thing.** `el.setAttribute('max', 200)` and `el.max = 200` take the same code path, before or after the element upgrades. That's why the elements work in React, Vue and Svelte without wrappers.
4. **The accent is earned.** An element that has never received a value has `data-signal="none"` and draws in the dim tone, with `aria-valuetext="awaiting signal"`. The first good value switches it to `live`. Decorative marks (`role="img"`) are exempt.
5. **Bad packets hold.** `push(NaN)`, `push('junk')` and `push(undefined)` are ignored, so the last good reading stays on screen.


### Feed it data

Every element keeps a ring buffer of normalised values (`0`–`1`). Push one value per update; the mark redraws on the next frame. Elements never fetch anything themselves, so the transport is yours — [WebSocket](https://developer.mozilla.org/en-US/docs/Web/API/WebSockets_API), [Server-Sent Events](https://developer.mozilla.org/en-US/docs/Web/API/Server-sent_events), polling, or a state store.

```js
// one-shot push
socket.onmessage = e => cpu.push(JSON.parse(e.data).load / 100);

// or bind a source function, polled at the sample rate
HUD.bind(cpu, () => store.getState().cpu);

// or just set the property — it is reactive
cpu.value = 0.62;

// transport
HUD.pause();        // freeze every element on the page
HUD.rate(0.4);      // slow the shared clock
HUD.fps(120);       // render faster; the data does not speed up
HUD.sampleRate(10); // poll bound sources 10× a second
HUD.play();
```

| API | Purpose |
| --- | --- |
| `el.push(v)` | Set the target (`0`–`1`) and append to the ring buffer |
| `el.value` | Read the target; **writing it calls `push`** |
| `el.v` | The committed, quantized value every renderer is currently drawing |
| `el.series` | The ring buffer, oldest → newest |
| `el.state()` | `'ok'` / `'warn'` / `'crit'` against the element's thresholds |
| `HUD.bind(el, fn)` | `fn(t, dt)` returns `0`–`1`; polled at `clock.sampleHz` |
| `HUD.play()` / `HUD.pause()` / `HUD.rate(n)` | Shared clock control |
| `HUD.fps(n)` | Render rate. `60` default, `0` = every frame the display offers |
| `HUD.sampleRate(n)` | Source poll rate, default `30` — independent of `fps` |
| `HUD.smooth(el, s)` | Animation time constant in seconds; `0` snaps |
| `HUD.stats()` | `{ fps, target, sampleHz, elements, frame, rate, running }` |
| `HUD.clock` | `{ t, dt, rate, running, subs, fps, interval, sampleHz, measured }` |

#### Two clocks, on purpose

`fps` is how often marks **redraw**. `sampleHz` is how often bound sources and demo
generators are **polled**. They are separate so that raising the frame rate is a pure
smoothness knob — it does not double the scroll speed of a `<hud-sparkline>` or make
`<hud-log>` spew twice as fast. Push-driven elements are unaffected by `sampleHz`;
your `push()` is the sample.

#### One scalar, one commit

`push(v)` sets a *target*. A critically damped spring integrates toward it and every
renderer in the element — needle, arc, segments, digits, `aria-valuenow` — reads the
same quantized number (`el.v`) from a single render pass. There is never a second tween
to fall out of step with the first, and retargeting mid-flight keeps the existing
velocity rather than restarting, so a fast stream tracks instead of stuttering.

Set `smooth="0"` for instrument-grade immediacy (sample-and-hold, v1 behaviour), or
raise it for a lazier needle:

```html
<hud-dial smooth="0"></hud-dial>     <!-- snap -->
<hud-dial smooth="0.35"></hud-dial>  <!-- languid -->
```

`prefers-reduced-motion` forces `smooth` to `0` and starts the clock paused.

### Common attributes

Every attribute below is **live**: change it after mount and the mark updates. Each one
also exists as a property that reflects back to the attribute, so `el.setAttribute('max', 200)`
and `el.max = 200` are the same operation.

| Attribute | Default | Effect |
| --- | --- | --- |
| `label` | per element | Caption drawn into the mark, and the accessible name |
| `unit` | — | Suffix on the numeric readout and on `aria-valuetext` |
| `max` | `1` | Scales `0`–`1` input to real units, **display only** |
| `warn` / `crit` | `0.78` / `0.92` | Thresholds; set `data-state` and recolour the signal |
| `capacity` | `64` | Ring buffer length — the width of the visible window |
| `value` | — | Initial reading. As a **property** it is the live setter (never reflected) |
| `smooth` | `0.11` | Animation time constant, seconds. `0` snaps |
| `paused` | off | Freeze this element without touching the shared clock |
| `demo` | off | `walk`, `sine`, `breathe`, `noise`, `spike`, `ramp` — synthetic signal for design work. Remove in production. |

Two **output** attributes are written by the element for CSS to key on, never by you: `data-state="ok|warn|crit"` (thresholds against the real value) and, on value-bearing elements, `data-signal="none|live"` (see [Behaviour notes](#behaviour-notes)).

---

### JavaScript API

| API | Purpose |
| --- | --- |
| `el.push(v)` | Set the target (0–1) and append it to the element's ring buffer |
| `el.value` | Read the target. Writing it calls `push`. It is never reflected to an attribute. |
| `el.v` | The rounded value every renderer is drawing right now |
| `el.series` | The ring buffer, oldest → newest |
| `el.state()` | `'ok'`, `'warn'` or `'crit'` against the element's thresholds |
| `HUD.bind(el, fn)` | Poll `fn(t, dt)` (returns 0–1) at the sample rate |
| `HUD.play()` / `HUD.pause()` / `HUD.rate(n)` | Shared clock control for every element on the page |
| `HUD.fps(n)` | Render rate. Default `60`; `0` means every frame the display offers |
| `HUD.sampleRate(n)` | How often bound sources and demo feeds are polled. Default `30` |
| `HUD.smooth(el, s)` | Animation time constant in seconds; `0` snaps |
| `HUD.stats()` | `{ fps, target, sampleHz, elements, frame, rate, running }` |
| `HUD.kit()` | The toolkit for writing your own elements (see [Extending the kit](#extending-the-kit)) |
| `HUD.components` | `{ version, elements, themes }` when the UI component pack is loaded |

Output attributes are written by the element, never by you:

- `data-state="ok|warn|crit"`: the value against the thresholds.
- `data-signal="none|live"`: whether real data has arrived (value-bearing elements only).


---

## Core elements

These ship in `hud-kit.js` / `hud-kit.css`. Every one takes the [common attributes](#common-attributes). The tables list each element's role (**meter** carries a value and has `data-signal`, **img** is decorative, **chrome** is layout or text) and any attributes of its own.

### Radial

| Element | Role | What it draws |
| --- | --- | --- |
| `<hud-dial>` | meter | Needle gauge with a 210° sweep, major and minor ticks, and the value as a large numeral |
| `<hud-arc>` | meter | Half-arc progress meter with a large numeral; the single-KPI mark |
| `<hud-load-ring>` | meter | 48-segment ring that recolours past `warn` and `crit`; prints a percentage |
| `<hud-orbit>` | img | Three bodies on tilted orbits around a hub, for cyclical or phase-locked processes |
| `<hud-radar>` | img | Rotating sweep with contacts that flare as the beam passes |
| `<hud-burst>` | meter | Radial spectrum: 56 spokes drawn from the ring buffer |

```html
<hud-dial      label="ATTITUDE" unit="DEG" max="360"></hud-dial>
<hud-arc       label="DOWNLINK" unit="MBPS" max="240"></hud-arc>
<hud-load-ring label="LOAD" warn="0.8" crit="0.95"></hud-load-ring>
<hud-orbit     label="NODE-07"></hud-orbit>
<hud-radar></hud-radar>
<hud-burst     demo="noise"></hud-burst>
```

<table>
<tr><td align="center" width="25%"><img src="docs/screenshots/hud-dial.webp" width="200" alt="<hud-dial>"><br><sub><code><hud-dial></code></sub></td><td align="center" width="25%"><img src="docs/screenshots/hud-arc.webp" width="200" alt="<hud-arc>"><br><sub><code><hud-arc></code></sub></td><td align="center" width="25%"><img src="docs/screenshots/hud-load-ring.webp" width="200" alt="<hud-load-ring>"><br><sub><code><hud-load-ring></code></sub></td><td align="center" width="25%"><img src="docs/screenshots/hud-orbit.webp" width="200" alt="<hud-orbit>"><br><sub><code><hud-orbit></code></sub></td></tr>
<tr><td align="center" width="25%"><img src="docs/screenshots/hud-radar.webp" width="200" alt="<hud-radar>"><br><sub><code><hud-radar></code></sub></td><td align="center" width="25%"><img src="docs/screenshots/hud-burst.webp" width="200" alt="<hud-burst>"><br><sub><code><hud-burst></code></sub></td></tr>
</table>

### Stream

| Element | Role | What it draws |
| --- | --- | --- |
| `<hud-sparkline>` | meter | Streaming line with a peak marker and a tip that rides the live value |
| `<hud-area>` | meter | Filled stream with a dashed mean band |
| `<hud-bars>` | meter | 44-bin histogram of the buffer |
| `<hud-meter>` | meter | 40-segment horizontal bar with a notch at `warn` |
| `<hud-ribbon>` | meter | Braided stack of seven waves whose amplitude follows the value |
| `<hud-timeline>` | img | Playhead sweeping a fixed window with event pips |
| `<hud-ticker>` | chrome | Scrolling tape of named values. Attributes: `fields="LAT,LOSS,…"`, `static` (stop scrolling) |

```html
<hud-sparkline label="RX" unit="MB/S" max="120"></hud-sparkline>
<hud-area      label="INGEST" unit="K/S" max="50"></hud-area>
<hud-bars      label="AUDIO" unit="DB" max="60"></hud-bars>
<hud-meter     label="BUS PRESSURE" unit="KPA" max="400" warn="0.7"></hud-meter>
<hud-ribbon    label="PHASE STACK"></hud-ribbon>
<hud-timeline  label="EVENT WINDOW · 24H"></hud-timeline>
<hud-ticker    fields="LATENCY,LOSS,JITTER,QUEUE"></hud-ticker>
```

<table>
<tr><td align="center" width="25%"><img src="docs/screenshots/hud-sparkline.webp" width="200" alt="<hud-sparkline>"><br><sub><code><hud-sparkline></code></sub></td><td align="center" width="25%"><img src="docs/screenshots/hud-area.webp" width="200" alt="<hud-area>"><br><sub><code><hud-area></code></sub></td><td align="center" width="25%"><img src="docs/screenshots/hud-bars.webp" width="200" alt="<hud-bars>"><br><sub><code><hud-bars></code></sub></td><td align="center" width="25%"><img src="docs/screenshots/hud-meter.webp" width="200" alt="<hud-meter>"><br><sub><code><hud-meter></code></sub></td></tr>
<tr><td align="center" width="25%"><img src="docs/screenshots/hud-ribbon.webp" width="200" alt="<hud-ribbon>"><br><sub><code><hud-ribbon></code></sub></td><td align="center" width="25%"><img src="docs/screenshots/hud-timeline.webp" width="200" alt="<hud-timeline>"><br><sub><code><hud-timeline></code></sub></td><td align="center" width="25%"><img src="docs/screenshots/hud-ticker.webp" width="200" alt="<hud-ticker>"><br><sub><code><hud-ticker></code></sub></td></tr>
</table>

### Field

| Element | Role | What it draws |
| --- | --- | --- |
| `<hud-matrix>` | meter | 30×13 dot field whose density follows the value (renders at 30 Hz) |
| `<hud-heatgrid>` | meter | 20×9 heat cells; hot cells take the warn colour once live (30 Hz) |
| `<hud-braille>` | meter | 64-dot fill strip for buffers, quotas and sync progress |
| `<hud-sequence>` | img | Pixel-glyph stage sequence for a pipeline |

```html
<hud-matrix   label="DENSITY FIELD"></hud-matrix>
<hud-heatgrid label="SHARD OCCUPANCY"></hud-heatgrid>
<hud-braille  label="BUFFER FILL"></hud-braille>
<hud-sequence label="PIPELINE STAGE"></hud-sequence>
```

<table>
<tr><td align="center" width="25%"><img src="docs/screenshots/hud-matrix.webp" width="200" alt="<hud-matrix>"><br><sub><code><hud-matrix></code></sub></td><td align="center" width="25%"><img src="docs/screenshots/hud-heatgrid.webp" width="200" alt="<hud-heatgrid>"><br><sub><code><hud-heatgrid></code></sub></td><td align="center" width="25%"><img src="docs/screenshots/hud-braille.webp" width="200" alt="<hud-braille>"><br><sub><code><hud-braille></code></sub></td><td align="center" width="25%"><img src="docs/screenshots/hud-sequence.webp" width="200" alt="<hud-sequence>"><br><sub><code><hud-sequence></code></sub></td></tr>
</table>

### Topology

| Element | Role | What it draws |
| --- | --- | --- |
| `<hud-nodes>` | img | Ring of eight peers with chords and a travelling hop pulse |
| `<hud-cluster>` | meter | Merging metaball colony whose spread follows pool or capacity pressure |
| `<hud-hexes>` | img | Seven-cell status comb |
| `<hud-tree>` | img | Fan-out splitter with a signal travelling one branch |
| `<hud-reticle>` | img | Tracking crosshair with live coordinates |

```html
<hud-nodes   label="MESH"></hud-nodes>
<hud-cluster label="POOL CAPACITY"></hud-cluster>
<hud-hexes   label="CELL ARRAY"></hud-hexes>
<hud-tree    label="FANOUT"></hud-tree>
<hud-reticle></hud-reticle>
```

<table>
<tr><td align="center" width="25%"><img src="docs/screenshots/hud-nodes.webp" width="200" alt="<hud-nodes>"><br><sub><code><hud-nodes></code></sub></td><td align="center" width="25%"><img src="docs/screenshots/hud-cluster.webp" width="200" alt="<hud-cluster>"><br><sub><code><hud-cluster></code></sub></td><td align="center" width="25%"><img src="docs/screenshots/hud-hexes.webp" width="200" alt="<hud-hexes>"><br><sub><code><hud-hexes></code></sub></td><td align="center" width="25%"><img src="docs/screenshots/hud-tree.webp" width="200" alt="<hud-tree>"><br><sub><code><hud-tree></code></sub></td></tr>
<tr><td align="center" width="25%"><img src="docs/screenshots/hud-reticle.webp" width="200" alt="<hud-reticle>"><br><sub><code><hud-reticle></code></sub></td></tr>
</table>

### Annotation

| Element | Role | What it does |
| --- | --- | --- |
| `<hud-panel>` | chrome | Bracketed frame with label, hairline rule, id and corner ticks. Wraps anything. Attribute: `tag` (the id on the right) |
| `<hud-readout>` | meter | One row: label, value, unit and signed delta since the last sample |
| `<hud-status>` | chrome | State token with an LED. Attributes: `state="ok\|warn\|crit"`, `meta` (right-hand text), `auto` (follow the thresholds) |
| `<hud-log>` | chrome | Scrolling event log with severity colours. Attribute: `rows`. Add `paused` for a production log that shows only what you write |

```html
<hud-panel label="POWER" tag="PWR">
  <hud-readout label="BUS VOLTAGE" unit="V" max="12"></hud-readout>
  <hud-status  label="THRUSTER B" meta="DRIFT 0.4" auto></hud-status>
</hud-panel>

<hud-log id="events" rows="6" paused></hud-log>
<script>
  events.write('LINK UP');                       // a plain line
  events.write('QUEUE 92%', 'warn');
  events.write('REPLAYED', 'crit', Date.now() - 6e4);   // a Date, epoch ms, or a string used as the stamp
</script>
```

<table>
<tr><td align="center" width="25%"><img src="docs/screenshots/hud-panel.webp" width="200" alt="<hud-panel>"><br><sub><code><hud-panel></code></sub></td><td align="center" width="25%"><img src="docs/screenshots/hud-readout.webp" width="200" alt="<hud-readout>"><br><sub><code><hud-readout></code></sub></td><td align="center" width="25%"><img src="docs/screenshots/hud-status.webp" width="200" alt="<hud-status>"><br><sub><code><hud-status></code></sub></td><td align="center" width="25%"><img src="docs/screenshots/hud-status-crit.webp" width="200" alt="<hud-status state="crit">"><br><sub><code><hud-status state="crit"></code></sub></td></tr>
<tr><td align="center" width="25%"><img src="docs/screenshots/hud-log.webp" width="200" alt="<hud-log>"><br><sub><code><hud-log></code></sub></td></tr>
</table>

### Geo and glyph

### hud-globe — the draggable globe

A globe is the one mark in the kit that takes **a set of located values** rather than one scalar, so it has its own small API next to the shared one.

```html
<hud-globe id="src" label="ATTACK SOURCES" tilt="18" spin="4"></hud-globe>
```

```js
src.setPoints([
  { lon: -122.3, lat: 47.6, value: 0.9, size: 0.5, label: 'SEA ×12' },
  { lon:  139.7, lat: 35.7, value: 0.4, state: 'warn' }
]);            // or: src.points = [...]

src.stop();    // ease to rest       src.start();   // resume the spin
src.rotateTo(-122);                  // centre a longitude
src.addEventListener('rotate', e => console.log(e.detail)); // { lon, tilt, stopped, source }
```

**Points.** `lon` / `lat` in degrees; `value` (`0`–`1`) is the spike height and, unless you pass `state: 'ok' | 'warn' | 'crit'`, is coloured against the element's own `warn` / `crit` thresholds; `size` (`0`–`1`) is the tip dot; `label` is drawn beside the first `labels` points in the order you gave them, so sort by importance. Rows without a finite `lon` and `lat` are dropped rather than drawn at 0°,0°. Labels are painted with canvas `fillText`, so markup in a label is inert.

**Interaction** (mouse, pen and touch share one [pointer-event](https://developer.mozilla.org/en-US/docs/Web/API/Pointer_events) path):

| Gesture | Effect |
| --- | --- |
| Press | Holds the globe still for as long as the pointer is down |
| Drag left / right | Turns it; the surface follows the pointer 1:1, including inside a CSS-transformed stage |
| Flick | Keeps its speed and coasts down — to the spin rate, or to rest if `stopped` |
| Tap / click | Toggles `stopped` |
| `←` `→` (`Shift` = 30°), `Space` / `Enter`, `Home` | Step 10°, toggle `stopped`, return to the `lon` attribute |

Vertical swipes still scroll the page ([`touch-action: pan-y`](https://developer.mozilla.org/en-US/docs/Web/CSS/touch-action)). Dragging and keys keep working when the shared clock is paused or under reduced motion — the element paints one frame per input instead of waiting for a tick that is not coming.

| Attribute | Default | Effect |
| --- | --- | --- |
| `spin` | `4` | Auto-rotation in degrees of longitude per second; negative reverses, `0` disables |
| `stopped` | off | Hold the globe. Toggled by tap / `Space`; `stop()`, `start()`, `toggle()` set it |
| `tilt` | `18` | Degrees the north pole leans toward the viewer |
| `lon` | `0` | Centre longitude. Setting the **attribute** re-centres; the **property** reads the live value and is never reflected |
| `drag` | on | `drag="off"` removes pointer and keyboard interaction and the tab stop |
| `labels` | `4` | How many leading points get a text label |
| `cx` / `cy` / `r` | `0.5` / `0.5` / `0.33` | Globe centre (fractions of width / height) and radius (fraction of the shorter side) — offset it to leave room for overlays |
| `density` | device pixel ratio, ≤ 3 | Canvas backing-store scale. Raise it when the element sits inside a CSS `transform: scale()` |
| `demo` | off | 14 seeded synthetic contacts on land, for design work |

| API | Purpose |
| --- | --- |
| `el.setPoints(list)` / `el.points` | Replace the point set |
| `el.stop()` / `el.start()` / `el.toggle()` | Hold / resume the spin (eased, never a jump) |
| `el.rotateTo(lon[, tilt])` / `el.rotateBy(deg)` | Turn it from code |
| `el.lon` | Live centre longitude, −180…180 |
| `el.refresh()` | Redraw now and re-read the theme tokens |
| `rotate` event | Fired after a drag, tap or key: `detail = { lon, tilt, stopped, source }` |

Notes that follow from the rest of the kit:

- **Canvas, on purpose.** A frame is ~1,400 graticule segments and ~1,900 visible land dots, all moving. As SVG that is thousands of attribute writes a tick; as canvas it is three fills (0.55 ms a frame with 120 points, measured headless). The compare-first rule still holds one level up: a frame is keyed on longitude, tilt, data, size and palette, and a held globe paints nothing.
- **One velocity.** Spin, stop, flick and resume are a single angular velocity easing toward its target on the shared clock, so `HUD.pause()` and `HUD.rate()` apply and there is never a second tween.
- **The accent is earned.** `data-signal` is `none` until points arrive (or `demo` is set); with no points the globe draws only structure — line, mute and ink tones.
- **Accessibility.** The host is [`role="slider"`](https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/Reference/Roles/slider_role) over longitude with `aria-valuetext` such as *"centre 122° west, 8 points, holding"*, written on interaction and data change, never per frame. Under reduced motion it does not spin.
- **Land mask.** A built-in 2° grid covering 83° N to 57° S; Antarctica is not drawn.
- **Sizing.** The host owns its box — `aspect-ratio: 100 / 82` by default, or any width and height you give it — so there is no layout shift on upgrade.

<table>
<tr><td align="center" width="25%"><img src="docs/screenshots/hud-globe.webp" width="200" alt="<hud-globe>"><br><sub><code><hud-globe></code></sub></td></tr>
</table>


### hud-glyph — registered artwork

`<hud-glyph>` is one element that draws **registered artwork** and wires it to the element's one value. A glyph is data, not code — a `viewBox` and an ordered list of layers — so every glyph gets the kit's contracts from the element: the spring, the commit quantum, `data-signal`, `warn` / `crit`, the shared clock, viewport gating, reduced motion and compare-first writes. A pack of glyphs is a file of specs, not a file of elements.

```html
<script src="hud-kit.js" defer></script>
<script src="my-glyphs.js" defer></script>   <!-- your HUD.glyph() calls; before or after the kit: either works -->

<hud-glyph id="backup" glyph="tick-dial" label="BACKUP" warn="2" crit="2"></hud-glyph>
<hud-glyph glyph="dot-spinner"></hud-glyph>                <!-- a spinner: scan is its spec's default -->
<hud-glyph glyph="tick-dial" mode="point"></hud-glyph>     <!-- one cell lit, like a pointer -->
```

```js
backup.push(0.42);          // the same push() / value / HUD.bind as every element
```

A glyph draws only its artwork — no caption, no numeral. Pair it with a `<hud-readout>` when the number matters .

#### Attributes

Everything in the shared [attribute table](#attributes) applies (`label`, `unit`, `max`, `warn`, `crit`, `value`, `smooth`, `paused`, `demo`), plus:

| Attribute | Default | Effect |
| --- | --- | --- |
| `glyph` | — | Which registered glyph to draw. Changing it swaps the artwork. |
| `mode` | the glyph's own | How the lit parts read the value: `meter` (the first round(v·n) light, like a bar), `point` (only part floor(v·n) lights, like a pointer) or `scan` (an ambient run that ignores the value — a spinner). |
| `text` | the artwork's letters | Comma-separated replacements for a glyph's letters, in order; an empty entry keeps the original. Set as text, never parsed. |
| `tempo` | `1` | Multiplier on the glyph's own motion (spin, chase, pulse, scan). Live. |
| `hairline` | the glyph's own | Strokes draw 1 px at any size — for a glyph set small. `hairline="off"` keeps the drawn weight. CSS-only; not observed. |

**Thresholds assume high is bad**, as everywhere in the kit. For a glyph where full is good (units online, disks healthy, a progress ring) set `warn="2" crit="2"` so it never turns orange or red.

**Semantics.** A glyph with a value channel in `meter` or `point` mode is a [`role="meter"`](https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/Reference/Roles/meter_role) with `data-signal` and `aria-valuenow`, labelled by `label` or the glyph's title. An ornament, or any glyph in `scan` mode, is `role="img"` and exempt from `data-signal`, like the kit's other decorative marks. Switching a scanner back to a meter remembers whether it ever received a value.

**Sizing.** Width 100% and height from the artwork's aspect, capped by `--hud-mark-max` (`120px` for glyphs). Set `width` for inline use (`style="width:18px"`). Until the artwork is drawn — script not loaded yet, or pack not registered yet — the host reserves the glyph's box from `--hud-glyph-ratio`, which `hud-kit.css` sets for the 20 packaged glyphs; set it yourself for your own (`style="--hud-glyph-ratio: 60 / 28"`). The element marks the drawn state with `data-ready`.

<table>
<tr><td align="center" width="25%"><img src="docs/screenshots/glyph-tick-dial.webp" width="200" alt="tick-dial (meter)"><br><sub><code>tick-dial (meter)</code></sub></td><td align="center" width="25%"><img src="docs/screenshots/glyph-step-bars.webp" width="200" alt="step-bars (meter)"><br><sub><code>step-bars (meter)</code></sub></td><td align="center" width="25%"><img src="docs/screenshots/glyph-dot-spinner.webp" width="200" alt="dot-spinner (scan)"><br><sub><code>dot-spinner (scan)</code></sub></td></tr>
</table>

#### Registering a glyph

```js
HUD.glyph('battery-5', {
  title: 'Battery',
  viewBox: '0 0 60 28',
  layers: [
    { kind: 'static', tone: 'mute', parts: [{ rect: [1, 1, 52, 26, 3], paint: 'stroke', width: 1.5 }] },
    { kind: 'cells', off: 'line', parts: [{ rect: [5, 5, 8, 18, 1] }, { rect: [14.5, 5, 8, 18, 1] } /* … */] }
  ]
});
```

| API | Purpose |
| --- | --- |
| `HUD.glyph(name, spec)` | Register (or replace) a glyph. Tags already waiting for it draw on the next frame. Throws a `TypeError` naming the problem if the spec is invalid. |
| `HUD.glyph(name)` | `{ name, title, source, note, viewBox, mode, cells }`, or `null`. `mode` is `ornament` for a glyph with no value channel. |
| `HUD.glyphs()` | Registered names, in registration order. |
| `window.HUD_GLYPHS` | A pack loaded before the kit pushes `[name, spec]` pairs here; the kit registers them before any tag upgrades. |

**Spec.** `viewBox` (`"x y w h"`), optional `title`, `source`, `note`, `mode` (`meter` / `point` / `scan`), `hairline`, and `layers`, drawn in order:

| Layer `kind` | Role | Keys |
| --- | --- | --- |
| `static` | structure | `tone` |
| `cells` | **the value** — parts lit in the order given, read by `mode` | `off` (unlit tone), `rate` and `tail` (for scan) |
| `needle` | **the value** — rotates about a pivot | `cx`, `cy`, `from`, `to` (degrees, default 0–360), `rate` (scan) |
| `spread` | **the value** — each part moves toward a point | `cx`, `cy`, `amp` (units at full value), `rate` (scan) |
| `spin` | ambient rotation | `cx`, `cy`, `rate` (deg/s) |
| `chase` | ambient run of lit parts | `off`, `rate` (parts/s), `tail` |
| `pulse` | ambient opacity | `tone`, `rate` (Hz), `lo`, `hi` |

A **part** has one shape — `d` (path data), `circle: [cx, cy, r]`, `ellipse: [cx, cy, rx, ry]`, `rect: [x, y, w, h, rx?, ry?]`, `line: [x1, y1, x2, y2]`, `polygon: "x,y …"`, or `text: "V", at: [x, y], size, anchor` — and optionally `paint` (`fill`, `stroke`, `both`), `width`, `dash`, `cap`, `join`, `transform`, and `at` (where a path sits, for `spread`). In `cells` and `chase`, an array of parts is one cell.

**Tones** name tokens — `ink`, `mute`, `line`, `dim`, `halo`, `none` — never colours. Lit cells and value layers take the accent, warn or crit of the committed value **from the stylesheet**: the element only toggles `data-on`, so a `:root` override recolours every glyph, and an unsignalled glyph lights in the dim tone. Path data, numbers and transforms are checked against strict grammars at registration and written as attributes; titles and letters reach the page as text. A spec cannot carry a URL, an event handler or markup.

**From an SVG file.** Any flat icon can become a glyph. Copy each shape's path data into a part. Put the parts that carry the value in a `cells` layer, in the order they should light, and the rest in a `static` layer. Then set `--hud-glyph-ratio` for the glyph in your CSS so its box is reserved before the script loads.

---

## UI components

The UI component pack lives in `components/hud-components.js` and `components/hud-components.css`. It adds 27 UI components and the `<hud-instrument>` framed panel. It's optional: load both files **after** the core files. Every component is built on the kit's own base element through `HUD.kit()`, so all the [core ideas](#core-ideas) apply unchanged.

```html
<link rel="stylesheet" href="components/hud-components.css">
<script src="components/hud-components.js" defer></script>
```

What the pack adds:

- **A header on each component.** One line: the label on the left, the reading on the right. Add `bare` to crop it away. `<hud-instrument>` does that automatically for the component inside it.
- **Cue ink.** `--hud-cue` (cyan `#3FC6E8`) draws cursors, scales and markers. `--hud-cue-dim` replaces it until data arrives.
- **Channels.** `hud-vu`, `hud-faders`, `hud-manifold`, `hud-knobs` and `hud-spectrum` take `el.setLevels([…])` (or `el.levels = […]`) to drive each channel directly. Values are clamped, non-numbers become 0, and their mean is pushed as the element's value. Without levels, the channels fan out around `value`. Pass `null` to go back to that.

### Scales and levels

| Component | Header | What it draws | Own attributes / API | Header reads |
| --- | --- | --- | --- | --- |
| `<hud-tuner>` | DIAL | Radio band scale; `value` moves the cursor | `from`, `to` (default 0 to `max`, or 0–100 when `max` is 1) | `from + v·(to−from)`, to 0.1 |
| `<hud-tape>` | ALTITUDE | Vertical tape scrolling under a fixed pointer, with auto-stepped labels | `span`: units visible (default `max/5`) | value |
| `<hud-spectrum>` | BAND | 40 spectrum bins with peak-hold caps and an envelope line | `setLevels(bins)`: any length, resampled to 40 | value |
| `<hud-vu>` | LEVEL | Segmented VU columns, coloured by height (warn/crit), with peak hold and a warn line | `channels` (1–24, default 10), `setLevels()` | value |
| `<hud-faders>` | FADER | Mixer strips, each with a knob and a fill | `channels` (1–16, default 8), `setLevels()` | value |
| `<hud-manifold>` | MANIFOLD | Horizontal channel bars with a slow peak tick, plus a WINDOW strip filled by `value` | `rows` (1–16, default 9), `setLevels()` | value |
| `<hud-knobs>` | TRIM | Bank of rotary knobs with a 270° sweep | `cols` (1–12, default 6), `rows` (1–6, default 1), `setLevels()` | value |
| `<hud-relay>` | RELAY | LED bank in numbered groups with a scanning cue LED | `count` (4–48, default 24), `setBits(array \| int)` / `bits` | `lit / count CH` |

```html
<hud-tuner    label="DIAL" unit="MHz" from="88" to="108"></hud-tuner>
<hud-tape     label="ALTITUDE" unit="m" max="600" span="80"></hud-tape>
<hud-spectrum id="band" label="BAND I" unit="dB" max="24"></hud-spectrum>
<hud-vu       id="vu" label="LEVEL" channels="8" warn="0.7" crit="0.9"></hud-vu>
<hud-faders   label="FADER" channels="6"></hud-faders>
<hud-manifold label="MANIFOLD" unit="kPa" max="100" rows="7"></hud-manifold>
<hud-knobs    label="TRIM" cols="3" rows="2"></hud-knobs>
<hud-relay    id="bus" label="RELAY" count="16"></hud-relay>
<script>
  band.setLevels(fftMagnitudes);        // an array of 0–1 bins
  vu.levels = [0.2, 0.5, 0.9, 0.4];      // one per channel
  bus.setBits(0b1011001);                // or an array of 0/1
</script>
```


<table>
<tr><td align="center" width="25%"><img src="docs/screenshots/hud-tuner.webp" width="200" alt="<hud-tuner>"><br><sub><code><hud-tuner></code></sub></td><td align="center" width="25%"><img src="docs/screenshots/hud-tape.webp" width="200" alt="<hud-tape>"><br><sub><code><hud-tape></code></sub></td><td align="center" width="25%"><img src="docs/screenshots/hud-spectrum.webp" width="200" alt="<hud-spectrum>"><br><sub><code><hud-spectrum></code></sub></td><td align="center" width="25%"><img src="docs/screenshots/hud-vu.webp" width="200" alt="<hud-vu>"><br><sub><code><hud-vu></code></sub></td></tr>
<tr><td align="center" width="25%"><img src="docs/screenshots/hud-faders.webp" width="200" alt="<hud-faders>"><br><sub><code><hud-faders></code></sub></td><td align="center" width="25%"><img src="docs/screenshots/hud-manifold.webp" width="200" alt="<hud-manifold>"><br><sub><code><hud-manifold></code></sub></td><td align="center" width="25%"><img src="docs/screenshots/hud-knobs.webp" width="200" alt="<hud-knobs>"><br><sub><code><hud-knobs></code></sub></td><td align="center" width="25%"><img src="docs/screenshots/hud-relay.webp" width="200" alt="<hud-relay>"><br><sub><code><hud-relay></code></sub></td></tr>
</table>

### Traces

| Component | Header | What it draws | Own attributes | Header reads |
| --- | --- | --- | --- | --- |
| `<hud-wave>` | REFLECT | Mirrored amplitude strip from the stream, with a playhead | `capacity` (80) | value |
| `<hud-scope>` | CARRIER | Persistence oscilloscope: the live trace plus three fading ghosts, and a cue cursor ring | `capacity` (48) | value |
| `<hud-waterfall>` | CHIRP | Scrolling spectrogram on canvas, one row per sample; `value` sets where the energy sits | `capacity` (60) | value |
| `<hud-eye>` | APERTURE | Eye diagram; `value` is how open the eye is (less noise and jitter as it opens), with a cue I-beam at the sample point | — | value |
| `<hud-lissajous>` | PHASE | Three Lissajous figures; `value` is the phase offset | — | `v·180°` when `max` is 1 |
| `<hud-ridge>` | RIDGE | Recent history as 14 ridgelines in perspective | `capacity` (64) | value |
| `<hud-route>` | ROUTE | 12 waypoints averaged from the window, with turning points ringed | `capacity` (96) | value |
| `<hud-rank>` | RANK | The window sorted ascending; the cue bar marks where the live value ranks | `capacity` (32) | `NN IDX` |

```html
<hud-wave      label="REFLECT" unit="ms" max="40"></hud-wave>
<hud-scope     label="CARRIER" unit="V" max="5"></hud-scope>
<hud-waterfall label="CHIRP" unit="kHz" max="20"></hud-waterfall>
<hud-eye       label="APERTURE" unit="mV" max="120"></hud-eye>
<hud-lissajous label="PHASE"></hud-lissajous>
<hud-ridge     label="RIDGE" unit="m" max="400"></hud-ridge>
<hud-route     label="ROUTE" unit="%" max="100"></hud-route>
<hud-rank      label="RANK"></hud-rank>
```


<table>
<tr><td align="center" width="25%"><img src="docs/screenshots/hud-wave.webp" width="200" alt="<hud-wave>"><br><sub><code><hud-wave></code></sub></td><td align="center" width="25%"><img src="docs/screenshots/hud-scope.webp" width="200" alt="<hud-scope>"><br><sub><code><hud-scope></code></sub></td><td align="center" width="25%"><img src="docs/screenshots/hud-waterfall.webp" width="200" alt="<hud-waterfall>"><br><sub><code><hud-waterfall></code></sub></td><td align="center" width="25%"><img src="docs/screenshots/hud-eye.webp" width="200" alt="<hud-eye>"><br><sub><code><hud-eye></code></sub></td></tr>
<tr><td align="center" width="25%"><img src="docs/screenshots/hud-lissajous.webp" width="200" alt="<hud-lissajous>"><br><sub><code><hud-lissajous></code></sub></td><td align="center" width="25%"><img src="docs/screenshots/hud-ridge.webp" width="200" alt="<hud-ridge>"><br><sub><code><hud-ridge></code></sub></td><td align="center" width="25%"><img src="docs/screenshots/hud-route.webp" width="200" alt="<hud-route>"><br><sub><code><hud-route></code></sub></td><td align="center" width="25%"><img src="docs/screenshots/hud-rank.webp" width="200" alt="<hud-rank>"><br><sub><code><hud-rank></code></sub></td></tr>
</table>

### Fields, bodies and attitude

| Component | Header | What it draws | Own attributes | Header reads |
| --- | --- | --- | --- | --- |
| `<hud-flow>` | SHEAR | 12 streamlines rolled up by three drifting vortices; `value` is the shear strength | — | value |
| `<hud-spindle>` | SPINDLE | Twisted, pinched wireframe tube turning on its axis; `value` is the twist | — | value |
| `<hud-planet>` | CALDERA | Shaded, cratered body turning under a tick ring, with tracked sites *(decorative)* | — | rotation ° |
| `<hud-horizon>` | ROLL | Attitude indicator; roll = `(v − 0.5) · 2 · range` | `range` (°, default 60), `pitch` (°, ±30) | `±roll°` |
| `<hud-compass>` | AZIMUTH | Compass rose with heading needle and sector; heading = `v · 360°` | — | heading ° |
| `<hud-polar>` | BEARING | Polar scatter: each sample lands on its bearing (`v · 360°`) at a random range and ages out | `capacity` (120) | bearing ° |
| `<hud-rings>` | RESERVE | Concentric rings: value (accent), window mean (cue), window high (inner) | `capacity` (90) | value |

```html
<hud-flow    label="SHEAR" unit="m/s" max="20"></hud-flow>
<hud-spindle label="SPINDLE"></hud-spindle>
<hud-planet  label="CALDERA"></hud-planet>
<hud-horizon id="roll" label="ROLL" range="45" pitch="5"></hud-horizon>
<hud-compass label="AZIMUTH"></hud-compass>
<hud-polar   label="BEARING"></hud-polar>
<hud-rings   label="RESERVE" unit="%" max="100"></hud-rings>
<script>
  roll.push(0.5 + rollDegrees / 90);     // range 45: 0 = −45°, 0.5 = level, 1 = +45°
</script>
```


<table>
<tr><td align="center" width="25%"><img src="docs/screenshots/hud-flow.webp" width="200" alt="<hud-flow>"><br><sub><code><hud-flow></code></sub></td><td align="center" width="25%"><img src="docs/screenshots/hud-spindle.webp" width="200" alt="<hud-spindle>"><br><sub><code><hud-spindle></code></sub></td><td align="center" width="25%"><img src="docs/screenshots/hud-planet.webp" width="200" alt="<hud-planet>"><br><sub><code><hud-planet></code></sub></td><td align="center" width="25%"><img src="docs/screenshots/hud-horizon.webp" width="200" alt="<hud-horizon>"><br><sub><code><hud-horizon></code></sub></td></tr>
<tr><td align="center" width="25%"><img src="docs/screenshots/hud-compass.webp" width="200" alt="<hud-compass>"><br><sub><code><hud-compass></code></sub></td><td align="center" width="25%"><img src="docs/screenshots/hud-polar.webp" width="200" alt="<hud-polar>"><br><sub><code><hud-polar></code></sub></td><td align="center" width="25%"><img src="docs/screenshots/hud-rings.webp" width="200" alt="<hud-rings>"><br><sub><code><hud-rings></code></sub></td></tr>
</table>

### Logic and process *(decorative, `role="img"`)*

| Component | Header | What it draws | Own attributes | Header reads |
| --- | --- | --- | --- | --- |
| `<hud-automaton>` | COLONY | 1-D cellular automaton scrolling upward, with a population histogram; reseeds sparsely every 40 generations | `rule` (0–255, default 90), `rate` (generations/s, default 8) | generation |
| `<hud-ladder>` | CONTACT | Ladder logic: rungs of NO/NC contacts and a coil, energised when every contact in series is closed; a PLC scan line sweeps across | `rungs` (2–12, default 7) | energised rungs |
| `<hud-steps>` | PULSE | Step sequencer with a playhead (16ths); one cell changes each bar | `bpm` (120), `cols` (16), `rows` (6) | step |
| `<hud-archive>` | ARCHIVE | Block fragment map: rows arrive at the top and a scan band moves down | — | lines |

```html
<hud-automaton label="COLONY" rule="30" rate="12"></hud-automaton>
<hud-ladder    label="CONTACT" rungs="5"></hud-ladder>
<hud-steps     label="PULSE" bpm="112"></hud-steps>
<hud-archive   label="ARCHIVE"></hud-archive>
```


<table>
<tr><td align="center" width="25%"><img src="docs/screenshots/hud-automaton.webp" width="200" alt="<hud-automaton>"><br><sub><code><hud-automaton></code></sub></td><td align="center" width="25%"><img src="docs/screenshots/hud-ladder.webp" width="200" alt="<hud-ladder>"><br><sub><code><hud-ladder></code></sub></td><td align="center" width="25%"><img src="docs/screenshots/hud-steps.webp" width="200" alt="<hud-steps>"><br><sub><code><hud-steps></code></sub></td><td align="center" width="25%"><img src="docs/screenshots/hud-archive.webp" width="200" alt="<hud-archive>"><br><sub><code><hud-archive></code></sub></td></tr>
</table>

### hud-instrument — the framed panel

```html
<hud-instrument id="alt" label="ALTITUDE" unit="m" max="600" sides foot="window">
  <hud-tape span="80"></hud-tape>
</hud-instrument>
<script> alt.push(0.42); </script>
```

The frame is a value-bearing component in its own right (`role="meter"`, `data-signal`, `warn`/`crit`). It draws four parts:

- **Head:** the label and headline value with its unit, **LOW / HIGH** over its window (`capacity`, default 90 samples), and a **LAST n s** trend line with a reference code.
- **Body:** the component you put inside. The frame makes it `bare` and passes down `max`, `unit`, `warn` and `crit` unless the component sets its own, so both read in the same units.
- **Sides** (`sides` attribute): MIN / MAX cue meters showing the value and the window mean, with ticks at LOW and HIGH.
- **Foot:** `foot="tabs"` (the default) shows page tabs and a REF rail at `warn`. `foot="window"` shows a WINDOW strip. `foot="none"` hides it.

| Attribute | Default | Effect |
| --- | --- | --- |
| `code` | random `R-###` | The reference code beside the trend |
| `tabs` | 6 | Number of page tabs (1–12) |
| `page` | none | The active tab. Unset, the tabs cycle every 4 s. A click sets it and fires a bubbling `page` event (`e.detail.page`) |
| `relay` | on | `relay="off"` stops values pushed into the frame from reaching the component inside |
| `sides` | off | Shows the MIN / MAX side meters |
| `foot` | `tabs` | `tabs`, `window` or `none` |

Values pushed into the frame are passed to the component inside it, so don't give that component its own `demo`. Put one component (or one wrapper element) in each frame. On narrow frames the trend cell disappears first (container query at 300 px), then LOW / HIGH (at 200 px).


<table>
<tr><td align="center" width="25%"><img src="docs/screenshots/hud-instrument.webp" width="200" alt="<hud-instrument> around <hud-spindle>"><br><sub><code><hud-instrument> around <hud-spindle></code></sub></td></tr>
</table>

```js
alt.addEventListener('page', e => showPage(e.detail.page));
```


---

## Themes and glow

Put `data-hud-theme` on `<html>` or on any container (it needs `components/hud-components.css`). Amber is the stylesheet default, so "amber" means no attribute at all.

| `data-hud-theme` | Accent / cue |
| --- | --- |
| *(none)* = amber | amber `#E8A93D` / cyan `#3FC6E8` |
| `phosphor` | green / pale green |
| `whiteout` | graphite on light / blue |
| `neon` | magenta / cyan |
| `sodium` | sodium orange / teal |
| `signal` | red / bone |
| `lamp` | warm amber, monochrome |
| `paper` | ink on cream / blue |

<table><tr>
<td><img src="docs/screenshots/component-wall-phosphor.webp" alt="phosphor theme"><br><sub><code>phosphor</code></sub></td>
<td><img src="docs/screenshots/component-wall-neon.webp" alt="neon theme"><br><sub><code>neon</code></sub></td>
<td><img src="docs/screenshots/component-wall-paper.webp" alt="paper theme"><br><sub><code>paper</code></sub></td>
</tr></table>

`data-hud-glow="bright"` or `"overdrive"` adds a [drop-shadow](https://developer.mozilla.org/en-US/docs/Web/CSS/filter-function/drop-shadow) bloom. A filter on a live SVG repaints every frame, so glow is opt-in, and it switches off under `prefers-reduced-motion`.

### Tokens

Every colour and face flows from custom properties on `:root`. Nothing is hard-coded inside a component, so overriding these retargets the whole kit — including to a light plate, if you invert `--hud-void` and `--hud-ink`.

```css
:root {
  --hud-void: #0B0910;  /* plate */
  --hud-panel:#14101E;  /* panel fill */
  --hud-line: #2B2440;  /* hairline structure */
  --hud-ink:  #ECE8F7;  /* strokes + numerals */
  --hud-mute: #7A7095;  /* captions */
  --hud-halo: #E8A93D;  /* the one accent */
  --hud-warn: #E0763A;  /* severity reads as temperature: */
  --hud-crit: #E0606B;  /* amber -> orange -> red */
  --hud-mono: "JetBrains Mono", ui-monospace, monospace;
  --hud-face: "Chakra Petch", var(--hud-mono);
}
```

Two more knobs worth knowing:

- `--hud-mark-max` caps how large a mark draws inside a wide panel (default `210px`; wide time-series marks default to `150px`). Set it per element or per section.
- `--hud-track` is the label letter-spacing that gives the kit its plate-annotation voice.
- `--hud-log-rows` tells the pre-upgrade placeholder how many lines a `<hud-log>` will hold (default `6`), so a log with `rows="10"` can reserve its full height before the script lands. From v2.3.1 the element also sets it from `rows` once it is defined, and the reserve stays in force after upgrade.

Typefaces: [Chakra Petch](https://fonts.google.com/specimen/Chakra+Petch) for display numerals and [JetBrains Mono](https://fonts.google.com/specimen/JetBrains+Mono) for annotation, both [SIL Open Font License](https://openfontlicense.org/). Both fall back to the system monospace stack, so the kit degrades cleanly offline — and both now ship a **metric-matched fallback face** (see *The webfont swap holds the layout* below), so the moment they arrive is invisible to the layout.

To make your own theme, override the same custom properties plus `--hud-cue` and `--hud-cue-dim` on any element. Everything inside it follows.

## Using it with React, Vue and Svelte

Config is declared with [`observedAttributes`](https://developer.mozilla.org/en-US/docs/Web/API/Web_components/Using_custom_elements#responding_to_attribute_changes) and every property [reflects to its attribute](https://blog.ltgt.net/web-component-properties/), which collapses the frameworks onto one code path:

- **React 19+** sets a *property* when the name exists on the element and falls back to `setAttribute`. Both work, including props applied before the definition upgrades.
- **Vue / Svelte / Angular / plain HTML** set *attributes*. Both work.
- Rebuilds are debounced to one frame, so a framework committing five prop changes together rebuilds the mark once.

```jsx
// React — no wrapper, no ref, no useEffect
<hud-dial label={name} max={360} unit="DEG" value={heading / 360} smooth={0.08} />
```

```svelte
<!-- Svelte -->
<hud-load-ring label={pool} warn={0.7} value={load} />
```

The only property that does **not** reflect is `value` — the same convention as
`input.value`. Mirroring a 60 Hz signal into an attribute would be a
`MutationObserver` flood for no benefit.

---

## Behaviour notes

- **One clock.** A single [`requestAnimationFrame`](https://developer.mozilla.org/en-US/docs/Web/API/Window/requestAnimationFrame) loop drives every element at 60 fps, with data sampling on a separate 30 Hz accumulator. Elements unsubscribe in `disconnectedCallback`, so mounting and unmounting panels is cheap.
- **Nothing is written twice.** Every hot-path attribute and text write is compared against the last value written and skipped if unchanged. Doubling the frame rate would otherwise have doubled a write load that was already mostly redundant; across 78 elements a full tick costs ~1.2 ms instead of ~7.8 ms.
- **Offscreen marks stop drawing.** An [`IntersectionObserver`](https://developer.mozilla.org/en-US/docs/Web/API/Intersection_Observer_API) suspends rendering outside the viewport (sampling continues, so the buffer is right when you scroll back). Rendering also stops while the document is hidden.
- **Heavy fields self-limit.** `<hud-matrix>` (390 dots) and `<hud-heatgrid>` set `renderHz: 30`; their animation is slow enough that 60 Hz is indistinguishable and twice the cost. Set `renderHz` in your own `define()` if you build something dense.
- **Strokes stay hairline.** Marks use [`vector-effect: non-scaling-stroke`](https://developer.mozilla.org/en-US/docs/Web/SVG/Reference/Attribute/vector-effect), so a 1 px line is 1 px whether the mark is 120 px or 600 px wide — that consistency is what makes the plate read as instrumentation rather than clip art. Each mark is also its own [`contain: layout paint style`](https://developer.mozilla.org/en-US/docs/Web/CSS/contain) island.
- **Digits do not shimmer.** Every changing numeral is set in [`tabular-nums`](https://developer.mozilla.org/en-US/docs/Web/CSS/font-variant-numeric), so a `1` and an `8` occupy the same advance and a centred readout stops wobbling as it counts.
- **Reduced motion.** Under [`prefers-reduced-motion`](https://developer.mozilla.org/en-US/docs/Web/CSS/@media/prefers-reduced-motion) the clock starts paused, easing is forced off, and every element renders a seeded, deterministic dataset, so a still page still reads as a populated instrument rather than an empty frame. `push()` still redraws immediately while paused.
- **Accessibility.** Value-bearing marks are [`role="meter"`](https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/Reference/Roles/meter_role) on the host with `aria-valuemin` / `aria-valuemax` / `aria-valuenow` / `aria-valuetext`, and the SVG inside is `aria-hidden`. `aria-valuenow` is committed **on settle** (with a 1 s staleness floor for values that never stop moving) — sixty attribute updates a second turns a screen reader into a slot machine. `<hud-globe>` is `role="slider"` (see [hud-globe](#hud-globe--the-draggable-globe)). Purely decorative marks (`<hud-radar>`, `<hud-orbit>`, `<hud-nodes>`, `<hud-tree>`, `<hud-reticle>`, `<hud-timeline>`, `<hud-sequence>`, `<hud-hexes>`) are `role="img"`; `<hud-glyph>` is a meter or an image depending on its artwork and `mode` (see [hud-glyph](#hud-glyph--registered-artwork)); `<hud-log>` is `role="log"` with `aria-live="polite"`; `<hud-panel>` adds no role so it does not hide the content it wraps.
- **The page does not shift while it loads.** Until `hud-kit.js` registers the definitions, a bare `<hud-*>` tag would be a zero-height box — and a deferred or slow script would shove the whole page down when it lands, which is exactly what [Cumulative Layout Shift](https://web.dev/articles/cls) measures. `hud-kit.css` therefore reserves every mark's box before upgrade with [`:not(:defined)`](https://developer.mozilla.org/en-US/docs/Web/CSS/:defined) rules: the [`aspect-ratio`](https://developer.mozilla.org/en-US/docs/Web/CSS/aspect-ratio) of each element's `viewBox`, under the same `--hud-mark-max` cap, and one exact line box for the chrome elements. The script draws into space that was already there — measured shift on upgrade is 0 px.
- **The webfont swap holds the layout.** Chakra Petch and JetBrains Mono arrive over the network; until they do, [`@font-face` fallbacks](https://developer.mozilla.org/en-US/docs/Web/CSS/@font-face/size-adjust) reshape locally installed Arial / Courier New to the webfonts' own metrics ([`size-adjust`](https://developer.mozilla.org/en-US/docs/Web/CSS/@font-face/size-adjust) + [`ascent-override`](https://developer.mozilla.org/en-US/docs/Web/CSS/@font-face/ascent-override) / [`descent-override`](https://developer.mozilla.org/en-US/docs/Web/CSS/@font-face/descent-override), computed from the actual font tables). The swap still happens; it just stops moving anything. JetBrains Mono and Courier New share the same 0.60 em advance, so that swap is metrically invisible.
- **The accent is earned.** A value-bearing element that has never received a value — no `value`, no `demo`, nothing pushed — carries `data-signal="none"`: its signal ink draws in the dim tone, threshold recolouring is suppressed, and `aria-valuetext` reads *"awaiting signal"*. The first successful `push()` flips it to `data-signal="live"` and the accent activates — the accent is a claim that data is arriving, and the element no longer makes that claim on seeded ambient filler. Decorative `role="img"` marks and chrome animate ambiently by design and are exempt.
- **Bad packets hold.** `push()` ignores `NaN` and non-finite input rather than clamping it to `0`, so a malformed frame keeps the last reading instead of flatlining the dial.

---

## Extending the kit

Elements are defined with `define()`. From outside `hud-kit.js`, take it and the helpers from `HUD.kit()`, as the UI component pack does:

```js
const { define, A, T, S, poly, arcPath, P } = HUD.kit();
```


Adding **artwork** needs no new element — register a glyph (see [Registering a glyph](#registering-a-glyph)). Adding an element with its own behaviour is one `define()` call: a `viewBox`, a `build()` that creates static chrome once, and a `render(t, dt)` that only touches attributes on the nodes you kept. Nothing else in the library needs to know about it.

```js
define('hud-yours', {
  viewBox: '0 0 160 54',
  build() {
    this.quantum = this.q(1);          // round once, for every renderer
    this.line = this.el('path', { class: 'hud-signal' });
    this.rd = this.txt(0, 52, '', 'lit');
  },
  render(t) {
    A(this.line, 'd', /* … from this.series or this.v … */);
    T(this.rd, this.label + ' ' + (this.v * this.max).toFixed(1));
    this.syncState();
  }
});
```

Helpers available on every element: `this.el(tag, attrs, parent)`, `this.node(tag, attrs, parent, before)` (HTML), `this.txt(x, y, str, cls, anchor)`, `this.q(decimals)`, `this.series`, `this.v`, `this.value`, `this.syncState()`.

Three rules for a new element:

1. **Read `this.v`, not `this.value`.** `v` is the animated, quantized commit value; `value` is the raw target. Drawing from `value` opts you out of easing and puts your digits on a different grid from your geometry.
2. **Set `this.quantum` in `build()`** — the display grid the whole element shares. Use `this.q(dp)` for a readout showing `dp` decimals, or the segment size (`1/48`, `1/40`) for a segmented mark. A needle drawn from a raw value next to digits rounded to 0 dp will sit on 119.9 while printing `120`.

3. **Colour that is data goes through `S(node, prop, value)`, not `A()`.** A `fill` or `stroke` attribute loses to any class rule on the same node. `S()` writes an inline style with the same compare-first cache; an empty value hands the node back to the stylesheet.

Everything created through `this.el()` / `this.node()` is torn down and rebuilt when a config attribute changes, so `build()` must be safe to run more than once. Anything you create outside those helpers survives a rebuild — which is how `<hud-log>` keeps its scrollback and `<hud-panel>` keeps its slotted children.


---

## Repository layout

| Path | What it is |
| --- | --- |
| `hud-kit.js`, `hud-kit.css` | The core library: 28 elements and the `HUD` API |
| `components/hud-components.js`, `.css` | The UI component pack: 27 UI components, `<hud-instrument>`, cue ink, themes, glow |
| `index.html` | The live catalog (the GitHub Pages home page) |
| `hud-kit-catalog.html` | The same catalog as one self-contained file. Regenerate with `python3 tools/build_catalog.py` |
| `examples/component-wall/` | The component wall: every element and UI component on one page |
| `examples/ghostline-global-overwatch/` | Ghostline: a five-bay dashboard built on the kit, fed by a captured snapshot of public feeds |
| `tests/` | Playwright suites and the globe bench page |
| `docs/` | Screenshots, the needle-and-digits pattern guide (`svg-needle-and-digits.md`, `gauge-demo.html`), past test reports |

## Tests

The suites drive headless Chromium through [Playwright for Python](https://playwright.dev/python/).

```bash
pip install playwright && python -m playwright install chromium
python tests/test_components.py     # UI component pack: contracts, security, performance (41 checks)
python tests/test_segments_log.py   # segment colour, paused log, log.write stamps (39 checks)
python tests/test_globe.py          # <hud-globe> API, pointer/touch/keys, and the Ghostline deck (124 checks)
```

`.github/workflows/tests.yml` runs all three on every push and pull request.

## Browser support

The kit uses custom elements, `IntersectionObserver`, `ResizeObserver` and CSS `aspect-ratio`. The UI component pack also uses `color-mix()` and container queries. In practice that means current Chrome, Edge, Firefox and Safari: Chrome/Edge 111+, Firefox 113+, Safari 16.4+. The automated suites run in Chromium only; other engines have not been tested here.

## Contributing

Issues and pull requests are welcome. Keep to the kit's rules:

- Draw from `el.v`.
- Set one `quantum` per element.
- Send colour that carries data through `S()`.
- Write text with `textContent` only.
- Add a test for anything new.

## License

[MIT](LICENSE) © 2026 StuK. The code, styles, docs and screenshots are MIT-licensed. One exception: the captured feed data in `examples/ghostline-global-overwatch/snapshot.js` belongs to its original sources. See [NOTICE](NOTICE).
