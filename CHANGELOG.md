# Changes

## 0.2.0 (not released: it needs `@gaialabs/view` 0.5.0)

- Editing, with the tool Edit: stamp metatiles on the map (a stroke is one step), take the metatile of a cell, change a part of a metatile (tile, palette row, flips, priority, the marks of the game), give it a tile by a click on the tiles, and resize the map from one of nine places. Undo and redo, 200 steps. A grid.
- Every action is also a named control, and every step is said as text.
- Changed files are kept in the browser for their ROM and are back when it is opened again. They are listed with Export and Discard.
- Import of a file in its extracted form, read with the codec of the file it replaces.
- "Forget" in the list of ROMs, with a warning when there are changes.
- A step that the format of its file cannot hold is taken back, with the reason.

## 0.1.1 (2026-12-30)

- Export: each file of a scene as the tools of the map extract it, and the map as a PNG picture.
- The page checks each file: only one whose format writes back exactly the bytes that were read can be exported. For the others it says why not.

## 0.1.0 (2026-12-29)

- The first version, a viewer: open a ROM or take one from the library that the GaiaLabs tools share, choose a scene, and see its map with both layers mixed as the game does it, its metatiles, tiles and colors, and what a cell of the map holds.
- Scenes come from the game's own code in gaia-games (the `scenes` export). A game without it gets a plain message.
