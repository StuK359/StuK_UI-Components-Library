# UI component wall

A dense wall of 31 panels built only from [HUD-KIT 2.5](../../README.md) and the [UI component pack](../../components/COMPONENTS.md): fourteen `<hud-instrument>` framed panels and seventeen plain tiles, all on demo feeds.

Open `index.html` directly; it links `../../hud-kit.*` and `../../components/hud-components.*`. The bar along the top has:

- **THEME:** the eight `data-hud-theme` presets, set on `<html>`
- **GLOW:** soft (off), bright or overdrive
- **SHUFFLE:** reorders the panels (`grid-auto-flow: dense` packs them)
- **PAUSE:** stops and starts the shared clock

The layout is one table in the script (`WALL`). Each row gives the tag, its attributes, the column × row span, and the attributes of the frame around it, or `null` for a plain tile. Components fill their cell (`.wall svg { height: 100% }`) instead of keeping the kit's size cap.
