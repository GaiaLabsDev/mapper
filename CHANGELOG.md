# Changes

## 0.4.3 (2027-01-01)

- A user guide, `docs/guide.md`, which the Docs link of the toolbar opens: opening a ROM, scenes and single files, every control, mouse and keys, kept changes, import and export, and what to do when something is wrong. The README keeps what concerns work on the page.
- The page is built again within the hour after `main` of gaia-games has changed (`scripts/changed.ts`), as the ROM explorer is.

## 0.4.2 (2027-01-01)

- Built on `@gaialabs/core` 1.6.0: a scene script may go on at another place when it has ended, which is how Robotrek loads the tiles, colors and metatiles of most rooms. With the next maps of gaia-games, 480 of its 486 rooms are complete, where 78 were.

## 0.4.1 (2026-12-31)

- Where the map of a game says that a scene shows layer 2 in front (the game puts it on BG1), the two layers are mixed that way, and the status line reads `Layer 2 over Layer 1`. No map that the page ships says so yet: Robotrek and Soul Blazer will, with their next release.

## 0.4.0 (2026-12-31)

- More games. A game whose map describes no scenes yet opens too: the list offers each of its files that has a view of a map, of tiles or of colors, one at a time, in the same editor. The list of files asks what a file is drawn with (tileset, bitmap, palette and its row) and offers the fitting files of the map; the page remembers the choice for the ROM and the file. Without a choice the cells show their numbers, and with a bitmap alone, greys.
- A map whose cells name tiles (a screen, a sheet of metatiles, a Mode 7 map) is stamped with tiles: the left panel offers them 16 in a row, the properties are the tile, the palette row and the flips of what is stamped, and a field that the format of the file does not have is disabled. A map of metatiles works as in a scene. Tiles and colors are shown and can be exported and imported.
- Undo, kept changes, export, import and the check that a file can be written back are those of a scene: a file alone is a scene made of it and of the choices.
- The same files are offered behind the scenes of a game that has scenes. A link can name a file: `#game/region/file/name`.
- The scenes are in the groups of the map again, as in gaia-mapper, where the map of a game has groups.
- A ROM whose map has nothing to edit, or that no map knows, gets a sentence and a link to the ROM explorer.
- The input test has two more made-up games, one with files only and one with nothing (106 checks).

## 0.3.2 (2026-12-30)

- Every interaction of gaia-mapper was compared with this editor under the same real input; `docs/parity.md` lists all 71, with the place in the source of the original and how each is proven.
- A right click takes the metatile also when the page never sees the button go up (a gesture, a mouse tool or a menu of the system can swallow that): the next move of the pointer without the button, or the request for the menu, ends the click. The same in the metatiles.
- As in gaia-mapper again: Ctrl and a left drag go on taking what the pointer passes; a click on the map or the metatiles leaves the keyboard on the page (Tab still brings it there); Escape closes the resize and the nudge panel but not the list of files; Alt and a letter do nothing while a checkbox has the keyboard; Ctrl+Z and Ctrl+Y work while a number field has it; another scene keeps the selected metatile, tile and palette row; the cursor after moving the view; Cmd and a click is a plain click.
- `npm run check` now drives the built page in a browser with real input on a made-up game (`test/input`, 75 checks).

## 0.3.1 (2026-12-30)

- The editor takes the colors and fonts of the GaiaLabs theme and follows the chosen theme; the map and the canvases beside it are navy in every theme. Its layout is unchanged: every size that came from the measures of a font is now written down.
- The scene list is as wide as gaia-mapper's was (303 px), whatever the names of a game's scenes.
- What is drawn over the map (selection, pattern, grid, block view) takes its colors from the theme. The icons of the kinds of files are in the color of the text.

## 0.3.0 (2026-12-30)

- The editor has the layout, the look and the behaviour of gaia-mapper: the toolbar with the scene list, the "Layer N" list of files, Grid, block view, pattern mode, Resize, Nudge, export of the map as a picture, undo and redo; the metatiles of the edited layer on the left, 8 in a row; the tiles in video memory, the palette and the properties on the right; a status bar.
- The map starts fitted to the window, the wheel zooms at the pointer from 0.25x to 32x, a left drag fills a rectangle on release, a right drag selects a pattern, the right button or Ctrl and a click picks.
- New against 0.2.0: block view, pattern mode, nudging, the eye and the pencil of each layer, a save dialog for exports, Alt and a letter for the properties.
- A start screen opens the ROM; the button "ROM" in the toolbar leads back to it.
- Changed files are marked in the list of files, with Discard; a file that cannot be written back has its reason there.
- Gone: the tool switch, the freehand stroke, the fixed zoom steps, the panels with the cell as a table, the colors as a list and the map as numbers.

## 0.2.0 (2026-12-30)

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
