# Animated SVG instruments: keeping needles and numeric readouts in lockstep

*A pattern guide for reactive UIs (React / Vue / Svelte / vanilla). Last checked against current docs, August 2026.*

---

## The one idea

**Animate one scalar. Derive everything else from it, every frame, in one place.**

A gauge has at least four renderers of the same fact:

| Renderer | Reads |
|---|---|
| Needle | angle |
| Arc / bar fill | dash offset or path length |
| Digits | formatted string |
| Assistive tech | `aria-valuenow` / `aria-valuetext` |

The failure everyone ships at least once is animating two of these independently — a CSS transition on the needle and a `setState` counter on the digits. They have different durations, different easing and different quantization, so mid-flight the needle says 60 and the display says 72. On a fast data stream they can even *settle* on different numbers, because one got retargeted and the other got queued.

The fix is structural, not a tuning problem: there is exactly one animated number, and one commit function that writes every visual surface from it.

```js
function commit(raw) {
  const v = quantize(raw);              // round once, for everyone
  root.style.setProperty('--v', v);     // needle rotation + arc dashoffset
  digits.textContent = fmt.format(v);   // readout
  // aria is committed on settle, not per frame — see §6
}
```

Adding a renderer means adding a line to `commit`. It never means adding a second tween.

---

## 1. Geometry: value → angle → everything

Keep the mapping in pure functions and call them from the needle, the ticks, the arc and the labels. If the tick at 120 and the needle at 120 are computed by different code, they will eventually disagree by a degree and it will look like a rendering bug.

```js
const GAUGE = { min: 0, max: 160, startAngle: -125, sweep: 250, cx: 130, cy: 130, r: 96 };

const clamp   = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const norm    = v => (clamp(v, GAUGE.min, GAUGE.max) - GAUGE.min) / (GAUGE.max - GAUGE.min);
const angleOf = v => GAUGE.startAngle + norm(v) * GAUGE.sweep;

// SVG y grows downward, so subtract 90° to put 0° at 12 o'clock.
const polar = (cx, cy, r, deg) => {
  const rad = (deg - 90) * Math.PI / 180;
  return [cx + r * Math.cos(rad), cy + r * Math.sin(rad)];
};

function arcPath(cx, cy, r, a0, a1) {
  const [x0, y0] = polar(cx, cy, r, a0);
  const [x1, y1] = polar(cx, cy, r, a1);
  const large = Math.abs(a1 - a0) > 180 ? 1 : 0;
  return `M ${x0} ${y0} A ${r} ${r} 0 ${large} 1 ${x1} ${y1}`;
}
```

### The `pathLength` trick

Set [`pathLength="100"`](https://developer.mozilla.org/en-US/docs/Web/SVG/Reference/Attribute/pathLength) on the fill arc. The browser then scales all dash math as if the path were 100 units long, so `stroke-dasharray: 100` plus `stroke-dashoffset: 100 - percent` gives you a fill driven straight from a 0–100 value — no `getTotalLength()`, no measurement after layout, no re-measure on resize.

```html
<path class="arc-fill" d="…" pathLength="100" stroke-dasharray="100" fill="none"/>
```
```css
.arc-fill { stroke-dashoffset: calc(100 - var(--v) * 0.625); } /* 0.625 = 100/160 */
```

---

## 2. The needle pivot — the single most common SVG bug

`transform-origin: 50% 50%` on a needle path does **not** rotate it about its own centre. Per [MDN](https://developer.mozilla.org/en-US/docs/Web/SVG/Reference/Attribute/transform-origin), the default `transform-box` for SVG elements is `view-box`, so the origin resolves against the SVG's `viewBox`, not the element. Your needle orbits the canvas instead of pivoting.

There are two fixes. Prefer the second.

**a) `transform-box: fill-box`** — makes `transform-origin` resolve against the element's own bounding box ([MDN](https://developer.mozilla.org/en-US/docs/Web/CSS/transform-box), Baseline since January 2020). Works, but a needle's bounding-box centre is *not* its pivot — the pivot is at one end. You end up hand-tuning percentages that break whenever the artwork changes.

**b) Draw the pivot at the local origin.** Author the needle path with `(0,0)` at the hub, wrap it in `<g transform="translate(cx cy)">`, and rotate the inner group about `0 0`. Now the rotation is geometry, not a CSS guess, and it survives any redraw of the needle art.

```html
<g transform="translate(130 130)">
  <g class="needle-pivot">
    <path d="M -3.4 6 L 0 -96 L 3.4 6 Z" fill="#b8272d"/>
  </g>
  <circle r="9" fill="#1b2126"/>
</g>
```
```css
.needle-pivot {
  transform-box: view-box;
  transform-origin: 0 0;                       /* explicit: don't inherit a default */
  rotate: calc(var(--v) * 1.5625deg - 125deg); /* one custom property drives it */
  will-change: rotate;
}
```

Use the CSS `rotate` property (or `transform`), **not** the SVG `transform` *attribute*. The attribute is a string you'd have to rebuild and diff through your framework's renderer; the CSS property is composited and animatable. In [Motion](https://motion.dev/docs/react-svg-animation) the SVG attribute forms are exposed separately as `attrX` / `attrY` / `attrScale` precisely because `x`/`y`/`scale` go through style.

---

## 3. Transport: animating without re-rendering

Three viable drivers. All of them share the same rule — **the framework does not re-render at 60 Hz.**

### a) Motion for React (formerly Framer Motion)

The cleanest option if you're already in React. A [motion value](https://motion.dev/docs/react-motion-value) is a subscribable scalar that updates the DOM outside React's render cycle, and [`useTransform`](https://motion.dev/docs/react-use-transform) derives further values from it without re-rendering either.

```jsx
import { motion, useMotionValue, useTransform, animate } from "motion/react";
import { useEffect } from "react";

const fmt = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 1, maximumFractionDigits: 1
});

export function Gauge({ value, min = 0, max = 160 }) {
  const v = useMotionValue(value);

  // every renderer derives from `v` — none of these cause a React render
  const rotate = useTransform(v, [min, max], [-125, 125], { clamp: true });
  const offset = useTransform(v, [min, max], [100, 0],    { clamp: true });
  const label  = useTransform(v, n => fmt.format(Math.round(n * 10) / 10));

  useEffect(() => {
    const controls = animate(v, value, { type: "spring", stiffness: 120, damping: 16 });
    return () => controls.stop();          // always stop on unmount / retarget
  }, [value, v]);

  return (
    <svg viewBox="0 0 260 190">
      <motion.path className="arc" d={ARC} pathLength={100}
                   strokeDasharray={100} style={{ strokeDashoffset: offset }} />
      <g transform="translate(130 130)">
        <motion.g style={{ rotate, transformBox: "view-box", transformOrigin: "0 0" }}>
          <path d="M -3.4 6 L 0 -96 L 3.4 6 Z" />
        </motion.g>
      </g>
      <motion.text x="130" y="176" textAnchor="middle" className="readout">{label}</motion.text>
    </svg>
  );
}
```

Two details worth knowing:

- Passing a `MotionValue` **as the child** of a motion component renders its latest value directly into the DOM — [Motion's docs](https://motion.dev/docs/react-animation) call this out explicitly as avoiding React re-renders entirely. That's how the digits stay in sync with the needle for free: same value, same frame.
- `animate(v, next)` on an already-running spring **retargets** it and carries the existing velocity, rather than starting a fresh animation. That's what you want for streaming data (see §5).

### b) Zero dependency: one rAF loop + a CSS custom property

If you don't want a library, hold the value in a ref, integrate it in a `requestAnimationFrame` loop, and write a single custom property. CSS does the rest.

```js
root.style.setProperty('--v', v);   // one write; needle + arc both read it
digits.textContent = fmt.format(v); // second write; same number
```

If you also want the browser to *interpolate* the custom property (a plain CSS transition instead of a JS loop), you must register it with [`@property`](https://developer.mozilla.org/en-US/docs/Web/CSS/@property) — unregistered custom properties are opaque strings and will jump rather than animate:

```css
@property --v {
  syntax: "<number>";
  inherits: true;
  initial-value: 0;
}
.gauge { transition: --v 600ms cubic-bezier(.2,.8,.2,1); }
```

This is the smallest possible sync guarantee: needle and arc are *literally the same property*, so they cannot disagree by construction. The digits still need a JS subscription, because CSS can't format a number into text.

### c) Web Animations API

`element.animate()` on the needle group gives you real playback control (`playbackRate`, `currentTime`, `finished`), which is useful for scrubbing or replaying recorded telemetry. Read the digits off the animation's `currentTime` rather than a parallel timer.

---

## 4. Formatting the digits without breaking the layout

### Tabular figures, always

Proportional numerals give `1` a narrower advance than `8`, so a counter physically changes width as it animates and shoves everything next to it. Fix it with [`font-variant-numeric: tabular-nums`](https://developer.mozilla.org/en-US/docs/Web/CSS/font-variant-numeric) (the OpenType `tnum` feature). It works on SVG `<text>` as well as HTML, and support is [above 96% globally](https://dev.to/alanwest/tabular-numbers-in-css-font-variant-numeric-vs-monospace-hacks-25cn) — the real risk is that your font simply lacks `tnum` glyphs, in which case the property silently does nothing. Check the font before you rely on it.

```css
.readout {
  font-variant-numeric: tabular-nums;
  font-feature-settings: "tnum" 1;  /* belt and braces for older stacks */
}
```

Also reserve the width in `ch` (or use `text-anchor="middle"` in SVG) so the field doesn't reflow when the value crosses from 99 to 100.

### Hoist the formatter

`new Intl.NumberFormat(...)` is expensive to construct. Building one inside the animation callback is a classic 60 Hz footgun. Construct once at module scope, reuse forever.

```js
const fmt = new Intl.NumberFormat("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
```

For units, `{ style: "unit", unit: "kilopascal" }` gets you locale-correct unit placement — see [`Intl.NumberFormat`](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Intl/NumberFormat/NumberFormat).

### Quantize once, for everyone

Round the animated value *before* it fans out to the renderers, at the display precision:

```js
const QUANT = 0.1;
const quantize = v => Math.round(v / QUANT) * QUANT;
```

Otherwise a needle sitting exactly on the 120 tick reads `119.97`, and the user reports a bug that isn't one. The needle and the digits must round identically or they are, strictly, showing different values.

### Odometer roll-ups

If you want digits to roll rather than tick, animate a strip of digits inside an `overflow: hidden` slot with `translateY`, keep `tabular-nums` on, and reserve the full metric footprint. Never animate the text node's width — that shifts neighbouring content, and it gets worse when the new value has more digits than the old. Good breakdown of the mechanics in [this pattern write-up](https://animationpatterns.art/animations/number-counter-odometer-transition/).

---

## 5. Streaming data: retarget, never queue

A gauge fed by telemetry gets a new value before the last animation finished. Two wrong answers:

- **Queue the animations** → the needle falls further and further behind reality.
- **Cancel and restart from zero velocity** → visible stutter on every packet.

Right answer: **retarget the running spring and keep its velocity.** Motion's `animate(mv, next)` does this. Rolling your own is about fifteen lines:

```js
function createSpring({ stiffness = 120, damping = 16, mass = 1, initial = 0 } = {}) {
  let value = initial, velocity = 0, target = initial;
  return {
    get value() { return value; },
    to(v) { target = v; },                       // retarget; velocity preserved
    set(v) { value = target = v; velocity = 0; },
    step(dt) {
      const h = 1 / 240;                          // fixed sub-steps = stable at any frame rate
      let t = Math.min(dt, 0.064);                // clamp after a tab-switch stall
      while (t > 0) {
        const s = Math.min(h, t);
        velocity += ((-stiffness * (value - target) - damping * velocity) / mass) * s;
        value += velocity * s;
        t -= s;
      }
      return Math.abs(value - target) < 0.002 && Math.abs(velocity) < 0.02;
    }
  };
}
```

Two things that bite here: clamp `dt` (a backgrounded tab hands you a 4-second delta and the spring explodes), and use fixed sub-steps rather than integrating the raw frame delta, or the animation behaves differently on a 60 Hz and a 120 Hz display.

### Wrapping values (compass, phase, clock hands)

Interpolating a heading from 350° to 10° linearly sends the needle 340° backwards. Unwrap the delta into ±180° and accumulate an *absolute* angle that is allowed to leave the 0–360 range:

```js
const shortestDelta = (from, to) => ((to - from + 540) % 360) - 180;
displayAngle += shortestDelta(((displayAngle % 360) + 360) % 360, nextHeading);
```

Render `displayAngle` to the needle; render `((round(displayAngle) % 360) + 360) % 360` to the digits. Same source, two projections.

---

## 6. Accessibility

The SVG is a picture of the value; it is not the value. Put the semantics on a wrapper and hide the graphic.

```html
<div role="meter" aria-labelledby="lbl"
     aria-valuemin="0" aria-valuemax="160" aria-valuenow="96" aria-valuetext="96.0 kPa">
  <span id="lbl" class="sr-only">Manifold pressure</span>
  <svg aria-hidden="true">…</svg>
</div>
```

- `role="meter"` is for a value within a known range; it is **not** for progress (use `<progress>` / `role="progressbar"`) and not for values with no meaningful maximum. Every meter needs an accessible name via `aria-label` or `aria-labelledby`, and all descendants are treated as presentational — [MDN: ARIA meter role](https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/Reference/Roles/meter_role).
- Prefer the native [`<meter>`](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/meter) element when you can; the ARIA role is the fallback when you're drawing your own.
- Use `aria-valuetext` when the raw number isn't self-explanatory (units, "18 minutes remaining"), but be aware it *replaces* `aria-valuenow` in what AT announces — [W3C APG on range widgets](https://www.w3.org/WAI/ARIA/apg/practices/range-related-properties/).
- **Commit `aria-valuenow` on settle, not per frame.** Sixty attribute updates a second turns a screen reader into a slot machine. Update the visual surfaces at 60 Hz and the accessibility tree once, when the animation resolves (or on a throttle for continuous streams).
- Honour [`prefers-reduced-motion`](https://developer.mozilla.org/en-US/docs/Web/CSS/@media/prefers-reduced-motion): snap to the new value and commit immediately rather than sweeping. This is one line in the driver — `if (reduced.matches) { spring.set(v); commit(v); return; }` — and it's also why the commit function has to be callable outside the animation loop.
- Don't let colour alone carry the reading (red zone / green zone). Add a tick, a label, or a shape change.

---

## 7. Framework-specific notes

**React.** The gauge component should render once. Take the target value as a prop, put it in an effect that retargets the driver, and never let the animated value touch `useState`. If you need the current value elsewhere in React (say, for a tooltip), subscribe with a throttled `setState` at 4–10 Hz, separate from the render path.

**Vue.** A `ref` read inside a `watchEffect` will re-run the effect on every frame if you assign to it. Keep the animated scalar in a plain (non-reactive) closure variable or a `shallowRef` you never read in the template; write to the DOM through a template ref.

**Svelte.** `svelte/motion`'s `tweened` / `spring` stores are the closest built-in equivalent to a motion value, and they update through the store rather than through component state — but the same rule applies: one store, several derived values, not several tweens.

**SSR / hydration.** Render the *committed* value in the initial HTML (needle angle, dash offset and digits all computed from the same server-side number). If you render zero and animate up on mount, you get a flash of a wrong reading and a hydration mismatch on the formatted text if server and client locales differ. Pin the locale in `Intl.NumberFormat` explicitly rather than relying on the runtime default.

---

## 8. Checklist

- [ ] Exactly one animated scalar; one `commit()` that writes every surface
- [ ] Needle pivot at the local origin, wrapped in a `translate`; `transform-origin: 0 0` set explicitly
- [ ] CSS `rotate`/`transform`, not the SVG `transform` attribute
- [ ] `pathLength="100"` on the fill arc
- [ ] `tabular-nums` on every animated number, and a font that actually has `tnum`
- [ ] `Intl.NumberFormat` hoisted out of the loop
- [ ] Value quantized once, before it fans out
- [ ] Springs retargeted (velocity preserved), not queued or restarted
- [ ] `dt` clamped; fixed sub-steps in the integrator
- [ ] Wrapping values unwrapped to ±180° before interpolation
- [ ] `role="meter"` + accessible name on a wrapper; SVG `aria-hidden`
- [ ] `aria-valuenow` committed on settle, not per frame
- [ ] `prefers-reduced-motion` snaps instead of sweeps
- [ ] Animations stopped on unmount

---

## References

- [Motion — SVG animation in React](https://motion.dev/docs/react-svg-animation)
- [Motion — `useTransform`](https://motion.dev/docs/react-use-transform)
- [Motion — React animation & motion values as children](https://motion.dev/docs/react-animation)
- [Motion — `animate()`](https://motion.dev/docs/animate)
- [MDN — `transform-box`](https://developer.mozilla.org/en-US/docs/Web/CSS/transform-box)
- [MDN — SVG `transform-origin`](https://developer.mozilla.org/en-US/docs/Web/SVG/Reference/Attribute/transform-origin)
- [MDN — `font-variant-numeric`](https://developer.mozilla.org/en-US/docs/Web/CSS/font-variant-numeric)
- [MDN — `@property`](https://developer.mozilla.org/en-US/docs/Web/CSS/@property)
- [MDN — `Intl.NumberFormat`](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Intl/NumberFormat/NumberFormat)
- [MDN — ARIA `meter` role](https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/Reference/Roles/meter_role)
- [MDN — `prefers-reduced-motion`](https://developer.mozilla.org/en-US/docs/Web/CSS/@media/prefers-reduced-motion)
- [W3C APG — communicating value and limits for range widgets](https://www.w3.org/WAI/ARIA/apg/practices/range-related-properties/)
- [Tabular numbers in CSS vs monospace hacks](https://dev.to/alanwest/tabular-numbers-in-css-font-variant-numeric-vs-monospace-hacks-25cn)
- [Odometer / rolling counter mechanics](https://animationpatterns.art/animations/number-counter-odometer-transition/)
- [An animated tale of SVG transforms (DockYard)](https://dockyard.com/blog/2019/11/29/an-animated-tale-of-svg-transforms)
