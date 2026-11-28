# Home Hub

A shared to-do list for a home, with the floor plan as a map: every to-do can
belong to a room or be pinned to an exact spot, and rooms with things to do stand
out. The map is optional. Without a plan it is simply a to-do list.

Tooling is managed with [mise](https://mise.jdx.dev) (see `mise.toml`):

```sh
mise install
pnpm install
pnpm dev
```

## How it works

1. **Home** (the default view): the list of to-dos, grouped by where they are,
   next to (on phones: under) a 3D map of the current floor.
   - Add with the bar at the bottom. A to-do has a title, free-form notes (links
     in them become buttons), and optionally a location: a room, or a pin.
   - **Pin a to-do to a spot**: long-press the map (right-click with a mouse), use
     the pin button on the map, or pick "Choose a spot on the map" as the location
     of a new or existing to-do. A pin's room follows from where it is.
   - Tap a to-do to open it in place and edit everything about it; tap a pin to
     jump to its to-do.
   - Tap a room (on the map, or its chip above the list) to narrow the list down
     to it. Each room also has notes of its own, for things like paint colours,
     measurements and manuals.
   - On phones the list is a sheet over the map: pull it up and the map shrinks
     to a strip, pull it down to get the map back.
2. **Edit floor plan** (from the menu, or the invitation shown while there is no
   plan): upload a floor plan (image or PDF) as a stencil, set the scale by
   measuring a known dimension, then trace rooms:
   - **Draw** (D): place a room's corners, with snapping to existing
     corners/walls, angles snapping parallel/perpendicular to existing walls,
     alignment guides and typed lengths. Rooms never overlap: a new shape is
     trimmed to the space existing rooms leave free, and a path drawn from a
     room's wall through it to another wall splits that room (e.g. trace the
     whole outline first, then split it into rooms).
   - **Select** (V): drag corners, walls or whole rooms; add/remove corners.

   On touch devices, points follow the finger and are placed when it's lifted;
   pinch to zoom, two fingers to pan.

   To-dos stay put when the plan changes: pins move along with a room that is
   moved as a whole or re-scaled, and the to-dos of a deleted room stay behind as
   pins where it was.

Everything is stored in the browser (localStorage + IndexedDB for images).
Use Export/Import to back up or move data as a single JSON file.

## Data

`src/model/types.ts` is the document: floors with rooms, and a flat list of
to-dos that say themselves where they are (`roomId`, or `pin` = floor + position
in meters).

This is the second format. In the first, items (TODOs, notes, links) lived inside
rooms; `src/model/migrate.ts` converts it wherever it turns up (browser storage,
backup files, homes that were shared before): TODOs become to-dos of their room,
notes and links become lines of the room's notes. The old browser storage entry
is left in place.

## Sharing

**Share** (the people button) publishes the home to a Cloudflare Durable Object
(`worker/HomeRoom.ts`, SQLite-backed, which the Workers free plan includes) and,
once the upload is confirmed, gives a QR code and an invite link
(`/#join=<home>.<token>`; the token never reaches the server logs because it's
in the URL fragment). Anyone with the link can view and edit. Opening it joins
right away if the device has nothing to lose, and asks first otherwise. The app
stays local-first: edits apply immediately and sync over a WebSocket when online.

- The doc is split into entities (home, floors, rooms, to-dos) that merge
  independently, last write wins; deletes are tombstones (`src/sync`).
- Clients say which protocol version they speak (`PROTOCOL_VERSION`). A client
  deletes entities it can't find in its doc, so one from before a format change
  would damage newer data; the server turns those away until they are reloaded.
- Floor plan images/backdrops are *not* synced yet; they stay on the device that
  uploaded them.
- Undo can revert someone else's change, because it restores a whole snapshot.
  (The "Undo" offered after deleting a to-do only puts that to-do back.)
- Import and Reset leave the shared home (on this device only).
- `pnpm dev` runs the worker locally through `@cloudflare/vite-plugin`.

## Testing

Note that the tests are purely agent-curated and might not reflect the "true" intent 
or requirements. Nothing about them is set in stone.

```sh
pnpm typecheck     # app + worker + tests
pnpm test          # unit tests (Vitest): geometry, snapping, model, migration, sync
```

## Layout

- `src/model` – document types, helpers, migration, persistence, undo history
- `src/sync` – wire protocol, merge engine, `useSync` hook
- `worker` – Cloudflare Worker + `HomeRoom` Durable Object
- `src/home` – the home screen: list, composer, location picker, phone sheet
- `src/map` – the 3D map (three.js) with its labels and pins
- `src/editor` – plan canvas (SVG), snapping
- `src/panels` – plan editor, its toolbar and settings, share dialog
- `src/ui` – shared building blocks: buttons, sheets, popovers, icons, hooks
- `src/lib` – geometry helpers, file loading
- `tests/unit` – unit tests for pure logic
