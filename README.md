# Gaia Mapper

A page that edits the scenes of your own SNES ROM: the map with both layers mixed as the game does it, its metatiles, the tiles in video memory and the colors. The ROM stays on the device; the page only fetches the public map of the game from [gaia-games](https://github.com/GaiaLabsDev/gaia-games).

This is the successor of gaia-mapper, built on the packages of [gaia-kit](https://github.com/GaiaLabsDev/gaia-kit). Since version 0.3.0 the editor is laid out and behaves as gaia-mapper did: its code was the specification, and "The editor" below is its reference. Its colors and fonts are those of the GaiaLabs sites. What gaia-mapper did not have is listed under "What is added".

## Which games

The page knows no game. What it offers follows from the map of the game in gaia-games:

| The map has | The page offers |
|---|---|
| No file with a view of a map, of tiles or of colors | A sentence and a link to the ROM explorer |
| Such files | Each of them alone: the visitor chooses what it is drawn with |
| Code that exports `scenes` (`types/index.mjs`) in a format the page reads | Scenes as the game loads them, and the files alone as well |

The code of a game says what the scene commands load and where the display records are. Today Illusion of Gaia, Soul Blazer and Robotrek have it, on `dev` of gaia-games. How a game gets it: [Scenes](https://github.com/GaiaLabsDev/gaia-kit/blob/dev/packages/core/docs/rom-mapping/20-scenes.md) in the mapping guide.

## Work on it

Node 24 or later. Until the versions in `package.json` are on npm, link the three packages from a checkout of gaia-kit that has them built, all three, so that there is one core:

```powershell
npm install --no-save --no-package-lock ../gaia-kit/packages/core ../gaia-kit/packages/view ../gaia-kit/packages/library
```

| Command | Does |
|---|---|
| `npm run build` | Builds the page into `dist/`, with the maps of `main` of gaia-games |
| `npm run preview` | Serves `dist/` at http://localhost:4175/mapper/ |
| `npm run check` | Type check, tests, build, the check of what was built, and the test with real input. Run it before every commit |
| `npm run test:input` | Drives the built page in a browser with real presses, moves, wheel turns and keys, on a made-up game (`test/input`). It uses the browser of Playwright (`npx playwright install chromium`), else Chrome or Edge of the computer; `MAPPER_BROWSER` names another, `MAPPER_HEADED=1` shows it |
| `npm run theme` | Takes the shared look over from GaiaLabsDev.github.io, next to this folder |

To build with maps that are not on `main` yet, name a folder: `GAIA_GAMES=../gaia-games npm run build` (in PowerShell: `$env:GAIA_GAMES='../gaia-games'; npm run build`).

Work on the branch `dev`. The workflow in `.github/workflows/site.yml` builds `main` and publishes it at https://gaialabsdev.github.io/mapper/; only User merges into `main`.

## The editor

A start screen opens a ROM; then the editor fills the window. A toolbar is on top, the metatiles of the edited layer on the left, the map in the middle, and on the right the tiles in video memory, the palette and the properties of the selected part of a metatile. A status bar below says where the pointer is and what happened.

### Toolbar

| Control | Does |
|---|---|
| Scene list | Loads a scene. Nothing is shown before one is chosen. A new scene starts with layer 1, both layers shown and an empty history |
| **Layer N** | Opens the list of the scene's files: Tilemaps, Tilesets, Bitmaps, Palettes, and Sprites where a scene has them. Each row has Import and Export. A tilemap also has an eye, which shows or hides its layer (one layer always stays), and a pencil, which makes it the edited layer |
| **Grid** | Lines every 16 pixels on the map, and between the cells of the side panels |
| Block view | Marks in red the parts of metatiles that carry the first mark of the game (for the Quintet games: Block), on the map and in the picker |
| Pattern | Pattern mode: drag over the map to select a region, then stamp it |
| Resize | Width and height, the place that stays where it is (top right at first) and the count. A map of whole blocks of 16 cells is sized in blocks, any other one in cells |
| Nudge | Moves the whole map by a number of cells, around the edges while Wrap is checked |
| Export image | The map as it is shown, as a PNG |
| ↶ ↷ | Undo and redo, 200 steps |
| **ROM** | Not in gaia-mapper: the title of the ROM, a copy of it in the browser, and the way back to the start screen |
| Docs | This page |

### Mouse and keys

| Where | Action | Does |
|---|---|---|
| Map | Wheel | Zooms at the pointer, from 0.25x to 32x. A scene starts fitted to the window, and is fitted again when the window changes |
| Map | Middle button, or Shift and the left one | Moves the map |
| Map | Left button, dragged | Fills the rectangle with the selected metatile when the button is let go; a preview shows it before. One step |
| Map | Right button, or Ctrl and a click (the pointer shows a copy sign) | Picks the metatile there, and its part under the pointer |
| Map | Right button, dragged | Selects a region as a pattern. It follows the pointer; a left drag tiles it over a region |
| Picker | Left button | Selects a metatile (cyan box) and one of its four parts (orange box) |
| Picker | Right button, dragged | Selects a block of metatiles as a pattern |
| VRAM Tiles | Click | Gives the selected part that tile, and the selected palette row |
| Palette | Click | Selects a row, and gives it to the selected part |
| Properties | Checkboxes; Alt+H, Alt+V, Alt+P, Alt+B | Flips, priority and the marks of the game for the selected part |
| Anywhere | Ctrl+Z; Ctrl+Y or Ctrl+Shift+Z | Undo, redo |
| Anywhere | Escape | Closes the open list |

With the keyboard alone: on the map the arrow keys move the cell marker, Enter stamps there, I picks, plus and minus zoom; on the picker the arrow keys move the selection and the keys 1 to 4 choose the part. The side panels have their words as text for those who do not see the canvases, and two hidden fields set the tile number and the palette row.

### What is added

- **Opening a ROM**, the list of ROMs that the GaiaLabs tools share, and "Forget": on the start screen.
- **Any game whose map describes its scenes**, not one game: the marks under Properties are those the game gives its metatiles, the picker has as many rows as the layer has metatiles, and the list of files follows what the scene loads.
- **A file alone**: behind the scenes, the list offers every file of the map that has a view of a map, of tiles or of colors. In the list of files the visitor chooses the tileset, the bitmap, the palette and its row to draw it with; the page remembers that for the ROM and the file. Without a choice the cells show their numbers. A map whose cells name tiles is stamped with tiles; tiles and colors are shown. Links: `#game/region/file/name`.
- **Scene groups**: where the map of a game puts its scenes in groups, the list has them, as gaia-mapper had.
- **A file that cannot be written back** as it was read is greyed in the list, with the reason under it.
- **Changed files** carry a dot in the list and a Discard button. Those of other scenes are listed at its end, with Export and Discard.
- **A step that the format of its file cannot hold** is taken back, and the status bar says why. This replaces the limit of 32 blocks in Resize: the codec of the game knows what a map may be.

A change belongs to a file, not to a scene: to the map of the layer, or to the sheet that put the metatile there (when two sheets fill the same place, the later one). Scenes that load the same file show the same change. Only a file that can be exported can be changed. After every step the worker writes the file with its codec; a step that the format cannot hold, such as a size that is not made of whole pages, is taken back with the reason.

Changed files are kept in this browser for the ROM they belong to (its SHA-1), in a store of the page's own, and are back when the ROM is opened again; the status bar says so. Forgetting a ROM deletes them, after a warning.

**Import** reads a file in its extracted form with the codec of the file it replaces, and refuses one that does not decode or would not be written back as it is. It is one step that Undo takes back. **Export** asks where to save in browsers that can (Chrome, Edge); elsewhere the file goes to the downloads, and the status bar says why.

Asset deltas are not offered: the delta functions of `@gaialabs/core` read and write folders with Node, so they do not run in a page.

### Look

The layout, the sizes and the behaviour are gaia-mapper's; the colors and fonts are those of the GaiaLabs theme (`theme/`), so the editor follows the theme that the visitor chose on the sites, or the computer. `src/editor.css` is gaia-mapper's `styles.css` kept within `#editor`: its own names for colors stay and are set from theme tokens at its top, and its last part holds every size that used to come from the measures of a font, so that nothing moves with the theme's fonts.

| Part | Token |
|---|---|
| Toolbar, side panels, status bar | `--gl-bg`, lines `--gl-line` |
| Buttons, fields, lists | `--gl-raised`, edge `--gl-dim`, hover `--gl-soft` |
| Text, dim text | `--gl-ink`, `--gl-dim` |
| Title, active button, focus, checked box | `--gl-link` with `--gl-on-link` |
| Errors, Discard | `--gl-bad` |
| The map and the three canvases beside it | `--gl-navy` in every theme |
| Selected metatile, tile and palette row; where a pattern came from | `--gl-link` as on navy |
| Selected part of a metatile; a pattern that is stamped | `--gl-gold` |
| The cell under the pointer | `--gl-gold-lit` |
| Grid; a region while it is selected | `--gl-on-dark`, see-through |
| Block view | `--gl-ember`, see-through |
| Text, labels and headings, numbers | `--gl-copy`, `--gl-label`, `--gl-code` |

The icons of the four kinds of files had a color each in gaia-mapper. The theme has no four tones that can be read as thin lines on all its grounds, so they are drawn in the color of the text and told apart by their shapes. `test/page.test.ts` checks that no file of the page writes a color of its own; the colors of a game's palette are data.

## Folders

| Folder | Holds |
|---|---|
| `src/main.ts`, `index.html` | The page: opening a ROM, and the editor |
| `src/style.css`, `src/editor.css` | The layout of the start screen; the layout of the editor, from gaia-mapper. Both in the colors of the theme |
| `src/stage.ts` | The map on a canvas: fit, zoom at the pointer, moving, clicks and drags of both buttons |
| `src/save.ts` | Saving a file through the browser's save dialog, or as a download |
| `src/edit.ts` | The steps of the editor and their history: cells as one step, undo, redo, 200 steps; nudging a map |
| `src/work.ts` | The store of changed files in the browser |
| `src/worker.ts`, `src/scene-files.ts` | The game worker of `@gaialabs/library`, with the scan for scenes, the job that decodes the files of one, the job that writes a file back from its view, and the job that reads a file the visitor brings |
| `src/file-scene.ts` | A file alone: the scene that is made of it and of what the visitor chose, the painting of a map whose cells name tiles, the choices kept in the browser |
| `src/link.ts` | Links: `#game/region/scene`, `#game/region/file/name` |
| `src/mix.ts` | The words for the mix of the two layers, and the call of `compose` of `@gaialabs/view` |
| `scripts/` | Build, check of the build, preview, theme |
| `theme/` | A copy of the look of the GaiaLabs sites. Do not edit it here |
| `test/` | Tests, on made-up data; `test/input` drives the page in a browser |
| `docs/parity.md` | Every interaction of gaia-mapper, and how this editor stands to it |

## Rules

- **No ROM data in this repository**, and nothing made from a ROM: no extracted files, no screenshots of a game, no maps as pictures. `.gitignore` names the usual files; the check of the build looks for runs of bytes.
- **Tests use made-up bytes** and made-up games. A look at real scenes is done locally with your own ROM, and nothing of it is kept.
- **The page names no game**, no scene command and no table of one: `test/page.test.ts` checks it. What a game needs goes into its code in gaia-games.
- **A tool does not read a scene table itself.** Everything goes through `readScenes` of `@gaialabs/core`, and every picture through `@gaialabs/view`. Code that another tool could use belongs in gaia-kit, not here.
- **The layout of the editor is that of gaia-mapper.** What is added goes into its toolbar, its lists and its status bar, not into new panels.
- **A canvas has its words:** the cell under the pointer and the blend in the status bar, the selected tile and palette row as hidden text of their panels.
- **A file is written only by its codec, and only when that is safe.** The worker writes each untouched view back (`saveOf`): a file whose codec has no `encode`, or gives other bytes than were read, can be neither exported nor changed, and the page says why.
- **A change goes through the history** (`src/edit.ts`) and belongs to a file. Nothing changes a view beside it, so that Undo, the kept work and the export always agree.
- **Real controls with names:** buttons, selects and checkboxes with labels or `aria-label`; the map and the picker take the focus and the arrow keys. Work in progress is marked with `aria-busy`.
- **All addresses are relative**, so that the page works at any path. Links are `#game/region/scene`, where the scene is the place of its script in the ROM in hex; a script that gives several scenes numbers the later ones (`0C8000.2`).
- **The stores are shared.** The library of ROMs and the scans belong to all GaiaLabs tools on one address (`@gaialabs/library`); never change their names here.
- Colors and fonts come from `theme/`, also for what is drawn on a canvas (`tone` in `src/main.ts`). No file of the page writes a color of its own.
- A size of the editor never comes from the measures of a font: see the last part of `editor.css`.
- Keep the versions in `devDependencies` exact.
- In documents, write "User", never a person's name.

## What is not there yet

- Changing tiles (their pixels), colors and sprites; sprites on the map, and the third background layer.
- Putting changed files back into a ROM or a patch: export them and build with the tools of gaia-kit.
- The fixed color and color windows of the display, which code sets while a game runs: the status bar says so where a scene uses them. `compose` can draw both once a scene gives their values.
- Groups in the scene list: the scenes of a map carry no group yet.
- Soul Blazer and Robotrek tell the page only where layer 2 has its tiles, so their layers are drawn one over the other.

## License

GPL-3.0-or-later, see `LICENSE`. The theme has its own (`theme/LICENSE.txt`, and the fonts under the SIL Open Font License).
