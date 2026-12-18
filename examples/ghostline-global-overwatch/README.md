# Ghostline: Global Overwatch Demo

The reference example for ORBIT / HUD-KIT: one 10000×1600 wall display (4000×640 logical, drawn at 2.5×) in five bays — net, world, sky, market, wire — where every reading comes from a real public feed. It exists to show what a full dashboard built on the kit looks like, and it is the page `<hud-globe>` was extracted from.

This folder loads the repository's root kit (`../../hud-kit.js`). `snapshot.js` holds data captured from public feeds on 2026-11-15; it belongs to those sources and is not covered by this repository's MIT licence (see [NOTICE](../../NOTICE)).

## Files

| File | What it is |
| --- | --- |
| `index.html` | The page: layout, 36 feed definitions, renderers for bays 1–3, the flat world map (the one canvas the page still draws itself), and the auto-pan. |
| `drill.js` | Drill-down sheets. Any element with `data-d="type"` or `data-d="type:key"` opens a detail sheet built from the feed state the deck already holds. It never fetches. Exposes `window.DRILL` for the two bays below. |
| `conflict.js` | The Global Conflict panel in bay 3: a `<hud-globe>` of places where at least two articles report armed conflict in the last 24 hours (GDELT), a top-five list, and its sheets. A tap on a spike opens that place; it repeats the kit's projection to hit-test. |
| `market.js` | Bay 4, the market: Crash Watch folded into the deck — composite, stress trend, counts by state, and ten indicator tiles. |
| `wire.js` | Bay 5, World Wire: headline tape, filter box and source chips, the wire log grouped by hour, and the rate / sources / origin / sync rail. |
| `snapshot.js` | `window.SNAP` — the last captured reading of every feed, plus `SNAP.hist`, a rolling history (newest 96 points per scalar) that the drill-down trend charts draw from. The page boots from it, so it is populated before, or without, any network. |
| `crash.js` | `window.CRASH` — a copy of the Crash Watch readings that bay 4 draws from until, or wherever, the live data store cannot answer. |
| `refresh.js` | Node script (v1.4) that re-fetches every feed and rewrites `snapshot.js`. The conflict feed needs `unzip` on the path. `node refresh.js <previous snapshot.js or -> <output snapshot.js>`; exit 0 means safe to publish, exit 2 or 3 means nothing was written. |
| `crash-build.js` | Node script that checks and repackages Crash Watch readings into `crash.js`. `node crash-build.js <previous crash.js or -> <crash-in.json> <output crash.js>`; exit 0 means safe to publish, exit 2 means the input was rejected. It never invents a value. |

`index.html` loads the kit from `../../hud-kit.css` and `../../hud-kit.js`. The published artifact is the same page with the two kit files beside it; those two `src`/`href` paths are the only difference between this folder and the live copy.

## The five bays

| Bay | Panels |
| --- | --- |
| 1 · Net | Exploited in the wild (CISA KEV), darknet + chain (Tor, mempool), hacker activity globe (SANS DShield), corp status grid, HN front page |
| 2 · World | Global event surface (USGS, NASA EONET, ISS, OpenSky), merged event stream, heat index |
| 3 · Sky and ground | Geomagnetic Kp, solar weather, seismic wire, orbital, global conflict (GDELT), hazard board |
| 4 · Market | Crash Watch: composite stress, trend, counts by state, ten indicator tiles |
| 5 · Wire | World Wire: tape, filters, wire log, wire rate, sources, origin globe, sync |

## What it demonstrates

| Kit feature | Where |
| --- | --- |
| `<hud-globe>` with real points, an offset centre (`cx="0.6"`) to clear overlays, and `density="2.5"` inside a scaled stage | Hacker activity globe — SANS DShield top attack sources |
| Three `<hud-globe>`s on one page, each with its own data, centre and spin | Hacker activity, global conflict, World Wire origin |
| Picking a point on the globe from page script | `conflict.js` listens for the globe's `rotate` event with `source: 'tap'`, hit-tests the press, and undoes the hold the tap caused |
| Normalised feeding: every real value is divided by the element's own `max` before `push()` | `feed()` / `feedSeries()` |
| Exact-length buffers: `capacity` set to the sample count so no seeded filler is ever on screen | Kp bars, solar wind, seismic sparkline, wire-rate bins |
| `data-signal`: nothing wears the accent until its feed has answered | Every instrument — all 53 read `live` once the snapshot loads |
| `hud-status` driven by attributes | Corp status grid, wire sources, feed footer |
| `hud-log.write()` with real events only | Event stream |
| Tokens only — no colour or face is hard-coded in the page | The page stylesheet and both canvases read `--hud-*`; bay 5 retargets the tokens for its own plate |
| Detail on demand without a second data path | `data-d` throughout the markup; `drill.js` reads the same state the deck draws from |
| Reduced motion | No spin, no auto-pan; the globe faces the busiest source once and stays draggable |

## Globe wiring

```js
globe.setPoints(d.pts.map(p => ({
  lon: p.lon, lat: p.lat,
  value: Math.sqrt(p.attacks / max),   // spike height, 0..1
  size:  Math.min(8, p.n) / 8,         // tip dot, 0..1
  label: p.cc + ' ×' + p.n,
  state: 'crit'
})));
```

The "Drag to turn · tap to hold" caption switches on the element's `stopped` attribute in CSS — no script.

## Viewing

The stage either fits whole or fits height and pans; the button at bottom right switches. In pan mode the deck drifts end to end on its own, stops on any press, wheel, key or touch, and resumes after 60 seconds idle — unless a detail sheet is open.

## Limits

- Inside claude.ai the page cannot make outbound requests, so it replays `snapshot.js`; opened as a local file it polls the feeds directly. Aircraft, AP headlines, the World Wire feed and the conflict feed are snapshot-only either way. The Wikipedia and AP headline feeds are still read, but the panel that listed them gave way to Global Conflict.
- Bay 4 reads the artifact's data store live through `claude.use("db")`. That exists only in the published artifact for a signed-in viewer; from this folder, or signed out, it draws from `crash.js`.
- The conflict layer is machine-coded news, not a verified event list: it keeps armed-actor and heavy-weapons events that two or more articles report, and it can still misfire.
- Bay 5 follows the World Wire front end but has no World Wire server behind it, so archive search, Wire Brief, feed management and refresh-now are left out, and the rate instruments are measured to the moment the feeds were read, not to now.
- Drill-down trend charts need history: a fresh `snapshot.js` with a short `SNAP.hist` says so instead of drawing.
- It is a single fixed-ratio stage: it scales to fit or pans, it does not reflow for phones.
- IP geolocation on the globe is approximate, and the clock labelled "deck chrono" is fiction (real date + 51 years); everything else is real data.
