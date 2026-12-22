# Frozen Wonders

Every piece of ice holds a different world. A browser physics playground: break the ice, free an artifact, use it on the room.

    npm install
    npm run dev       # http://localhost:5199
    npm run build     # type-check and production build into dist/
    npm run check     # plays the running dev server in Chrome (mouse, touch, keyboard). Set URL= to point elsewhere
    npm run shots     # screenshots; see the scene list in scripts/shots.mjs

`npm run check` can run single parts, for example `npm run check -- chronos rewind`. Running all eight at once makes them share one GPU; two or three at a time is quicker.

## Controls
- Click the ice to take the hammer, click again to strike. Enter does both.
- Drag objects, flick to throw. Wheel moves the held object nearer or further. Shift-drag, right-drag, Q/E or a second finger rotates.
- Watch: drag left to rewind, press to stop. Left arrow also rewinds.
- J opens the journal; arrows turn pages; Esc closes.

## Where things are
- `src/main.ts`: phases, input, abilities, combinations, camera
- `src/world.ts`: rigid bodies, breaking, and the 24-second timeline
- `src/ice.ts`: ice shader and fracture. `src/magic.ts`: water, snow, frost and gold on surfaces
- `src/relics.ts`, `src/fx.ts`, `src/props.ts`, `src/candles.ts`, `src/table.ts`: what you see
- `src/audio.ts`: synthesised sound. `src/journal.ts`, `src/save.ts`: the book and local progress

URL options: `?q=1` low quality, `?q=2` high, `?art=gravity|chronos|storm|midas|hole` chooses the first artifact.

Models, textures and room lighting are CC0 scans from Poly Haven.
