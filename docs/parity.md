# Parity with the first Gaia Mapper

The editor of this site is meant to behave as the first Gaia Mapper did (repository `gaia-mapper`, commit `2968226`).
This table lists every interaction of that program, where its source defines it, and how this site stands.
It was made on 2026-12-30 from the whole source of the original, its 14 commits, its README, its `docs/` and its style sheet.

## How a row is proven

| Mark | Meaning |
|---|---|
| T | `test/input/run.ts`: real input in a browser on a made-up game. Part of `npm run check`, so it runs on every push. |
| S | Side by side: the same real input was sent to the original and to this site, both with the same scene of a local ROM, in Chrome and in Edge, and what each showed was compared (status line, cursor, buttons, panels, properties, which pixels of each canvas changed). Done on 2026-12-30. It needs a ROM, so it is not in the repository. |
| C | Read in the code of both only. Not proven by input. |

"Real input" means presses, moves, wheel turns and keys that the browser itself handles (the DevTools input channel), never an event made inside the page.
It does not cover the mouse driver of a computer or a browser profile with extensions.

Status: **same**, **fixed** (was different before 0.3.2, now the same), **deliberate** (different on purpose, with the reason), **new** (not in the original), **missing**.

Source lines are of `gaia-mapper/src/`.

## The map

| # | Input | In the original | Status | Proof |
|---|---|---|---|---|
| 1 | Pointer over a cell | Status line `Map (x, y) Block (..) Cell (..) Tile: n`, a box on the cell (`editor/tilemap-editor.ts:353-373`) | same | T S |
| 2 | Right click | Takes the metatile and the quarter under the pointer, on release; `Picked metatile N quad Q`; ends pattern mode (`ui/canvas-view.ts:243`, `tilemap-editor.ts:416-431`) | same | T S |
| 3 | Right press, moved less than 5 px | Still a click (`canvas-view.ts:200`) | same | T S |
| 4 | Right press whose release the page never sees | Nothing is taken: the click waits for a release that does not come | deliberate: here the next pointer move without the button, or the request for the menu, is the release. A touch pad gesture, a mouse tool or a menu of the system can swallow the release | T |
| 5 | Right drag of 5 px or more | Selects cells as a pattern, dashed box, `Pattern selected: W×H tiles`, pattern mode on (`canvas-view.ts:200-215`) | same | T S |
| 6 | Right drag inside one cell | Selects nothing | same | S |
| 7 | Right drag that leaves the canvas | Ended where it left (`canvas-view.ts:52`) | same | S |
| 8 | Ctrl + left press | Takes the metatile, starts no drag (`index.ts:102`, `canvas-view.ts:177`) | same | T S |
| 9 | Ctrl + left drag | Goes on taking what the pointer passes (`canvas-view.ts:227-231`) | fixed | T S |
| 10 | Ctrl down, Ctrl up | Cursor `copy`, then the usual one (`index.ts:163-168`) | same | S |
| 11 | Left click | Paints the selected metatile, one undo step (`index.ts:108-123`) | same | T S |
| 12 | Left drag | A rectangle, shown while dragging, written on release, one undo step (`tilemap-editor.ts:437-545`) | same | T S |
| 13 | Left drag let go outside the canvas | Written when the pointer leaves | same | T S |
| 14 | Left press outside the canvas, dragged in | Starts a paint that never ends: the next click fills from the old corner | deliberate: a defect, not copied | S |
| 15 | Pattern held: pointer, left click, left drag | The pattern follows the pointer; a click stamps it; a drag repeats it from the first corner; one undo step `Stamp N tile(s) on layer L` | same | T S |
| 16 | Pattern mode on, no pattern: left drag | Selects a pattern; inside one cell selects nothing | same | T S |
| 17 | Wheel | 1.15 times per notch around the pointer, from 0.25 to 32 (`canvas-view.ts:260-278`) | same | T S |
| 18 | Shift + left drag, middle drag | Moves the view, cursor `grabbing`, then `crosshair` (`canvas-view.ts:151-156`, `:237`) | fixed: the cursor after it | T S |
| 19 | Double click | Two clicks | same | S |
| 20 | Fit | On scene load, another size, a nudge, a resize of the window; at most 16 times (`canvas-view.ts:103-112`) | same | S C |
| 21 | Click on the map | The keyboard stays on the page | fixed: the canvas took it | T S |
| 22 | Cmd + left press | Nothing special | fixed: it took a metatile | C |
| 23 | Arrow keys, Enter, I, + and - on the map | None | new: for work without a mouse, only after Tab has brought the keyboard to the map | C |

## The metatiles (left panel)

| # | Input | In the original | Status | Proof |
|---|---|---|---|---|
| 24 | Left click | Selects the metatile and its quarter, `Picked metatile N quad Q`, ends pattern mode, shows its tile and palette row (`editor/tileset-editor.ts:94-107`, `index.ts:970-983`) | same | T S |
| 25 | Left drag | Goes on selecting, also outside the canvas | same | T S |
| 26 | Right click | Selects too | same | T S |
| 27 | Right drag of 6 px or more | Selects metatiles as a pattern, `Pattern selected from tileset: W×H metatiles`; one metatile is a plain selection (`tileset-editor.ts:69`, `:109-173`) | same | T S |
| 28 | Right press whose release is lost | Nothing | deliberate: as row 4 | C |
| 29 | Rows | Always 256 metatiles | deliberate: as many as the layer has, which differs between games | S |
| 30 | A metatile taken from the map that is below the visible part | The panel does not scroll to it | same | S |
| 31 | Arrow keys, 1 to 4 | None | new: after Tab | C |

## Tiles, colors, properties (right panel)

| # | Input | In the original | Status | Proof |
|---|---|---|---|---|
| 32 | Pointer over a tile, a row of colors | A box; gone when the pointer leaves (`editor/gfx-viewer.ts:23-25`, `palette-viewer.ts:20`) | same | S |
| 33 | Click on a tile | The selected quarter gets the tile and the selected palette row, one undo step (`index.ts:998-1006`) | same | T S |
| 34 | The text `Tile:` after that | Stays the old number until another selection | deliberate: shows the new number | S |
| 35 | Click on a row of colors | Selects the row and gives it to the selected quarter, one undo step (`index.ts:985-996`) | same | T S |
| 36 | Click on H-Flip, V-Flip, Priority, Block | One undo step each | same | T S |
| 37 | Alt+H, Alt+V, Alt+P, Alt+B | The same; nothing while an input, a select or a text field has the keyboard (`index.ts:903-956`) | fixed: they worked while a checkbox had it | T S |
| 38 | The fourth property | Always `Block` | deliberate: the marks that the map of the game names | T |
| 39 | Properties after undo and redo | Not refreshed | deliberate: refreshed | S |
| 40 | Alt+H before a scene is loaded | Ticks the box of nothing | deliberate: ignored | S |
| 41 | Hidden fields for the tile number and the palette row | None | new: for screen readers | C |

## The toolbar

| # | Input | In the original | Status | Proof |
|---|---|---|---|---|
| 42 | Choosing a scene | `Loading …`, then `Loaded: name (ID n) — blend`; layer 1 edited, both shown, history empty, pattern mode off, fitted (`index.ts:960-966`, `:1053-1067`) | same | T S |
| 43 | What stays selected in the next scene | The metatile, its quarter, the tile, the palette row | fixed: they were reset | S |
| 44 | The list of scenes | Grouped by place: a group for each group of the map, its name with capitals and spaces, the groups by their lowest scene number, the scenes by number (`data/manifest.ts:43-66`, `editor/scene-selector.ts:21-48`) | same since 0.4.0, where the map of a game has groups. Compared entry for entry with the original on a local ROM: the 25 groups are equal. Added to them: the variants of a scene `with flag`, in its group, and behind the groups the scenes that the map puts in no group, which the original does not list | T S |
| 45 | The name of a scene in the list | `#` and its number in hex, then the name | same | T |
| 46 | Layer button | Opens the list of files, made again each time, closes the other panels (`index.ts:491-502`) | same | T S |
| 47 | Click elsewhere; Escape | A click elsewhere closes the list; Escape does not (`index.ts:504`) | fixed: Escape closed it | T S |
| 48 | Eye of a layer | Hides or shows it; the list stays open; the last eye cannot be closed; hiding the edited layer edits the other (`index.ts:364-424`) | same | T S |
| 49 | Pencil of a layer | Edits it, closes the list, `Editing layer N tilemap` | same | T S |
| 50 | Groups of the list | Tilemaps, Tilesets, Bitmaps, Palettes | new: also Sprites, files changed in other scenes, and a button that discards the changes of a file | S |
| 51 | Export of a file | Save dialog with the name of the file; `Exported …`, `Export cancelled`, or the download with the reason (`index.ts:530-606`, `ui/file-save.ts`) | same | T S (the dialog of the system itself: C) |
| 52 | What an exported file holds | The file of the payload | deliberate: the form that the map of the game gives the file in gaia-kit; a palette is 224 bytes where the original wrote 512 | S |
| 53 | Import of a file | File dialog for the extension; `Imported <file> as <kind>` | same | S |
| 54 | Import and undo | Not a step; older steps stay and apply to the new file | deliberate: one step that Ctrl+Z takes back, decided by the User on 2026-12-31 | S |
| 55 | Grid button | Grid on the map, the metatiles and the tiles (`index.ts:608-617`) | same | T S |
| 56 | Block view button | Marks blocked quarters on the map and the metatiles (`index.ts:619-626`) | same; disabled for a game whose map names no mark | T S |
| 57 | Pattern button | Turns the mode on and off; `Pattern mode ON — select a region`, `Pattern mode OFF` (`index.ts:186-193`) | same | T S |
| 58 | Resize button | Panel with the size in blocks, the anchor (top right at first, kept afterwards), `W×H = N blocks`; an error under 1; Cancel; the same size only closes; a new size is one undo step, `Resized tilemap to W×H` (`index.ts:630-785`) | same | T S |
| 59 | A size above 32 blocks | `(max 32)` and no confirm | missing: 32 blocks is the room that one game has; the maps of the games do not say it yet. A size that the file format cannot hold is refused when it is written | S |
| 60 | Escape | Closes the resize and the nudge panel (`index.ts:693-697`, `:823-827`) | same | T S |
| 61 | Nudge button | Four arrows, an amount from 1 to 255 (empty counts as 1), wrap on at first; the panel stays open; one undo step per press; `Nudged <direction> by N (wrap)` (`index.ts:789-901`) | same | T S |
| 62 | Picture button | Disabled until a map is shown; `<scene>.png` or `<scene> (layer N only).png` (`index.ts:1023-1045`) | same | T S |
| 63 | Undo, redo: buttons, Ctrl+Z, Ctrl+Y, Ctrl+Shift+Z | Also while a number field has the keyboard (`index.ts:324-332`) | fixed: they were left to the field | T S |
| 64 | Ctrl+Z with Caps Lock on | Nothing | deliberate: works | C |
| 65 | Undo history | 200 steps, emptied by another scene; the status line names the step | same | T S (200: C) |
| 66 | Before a scene is chosen | Resize and nudge say `No tilemap loaded`; the other buttons change nothing | same | S |
| 67 | Docs link | Opens the documentation | same | C |
| 68 | ROM button, start screen, changes kept in the browser, links to a scene, the title of the page | None: the original loads one prepared payload | new: scenes come from the ROM of the visitor, decided by the User | T |

## A file alone (new in 0.4.0)

The original opens scenes only. A game whose map describes no scenes yet has files that the page can show, and a scene is not the only way to reach a file. All of this is new, decided by the User, and built so that the layout does not change: the same panels, the same buttons, and a file alone goes through the code of a scene.

| # | Input | In the original | Status | Proof |
|---|---|---|---|---|
| 72 | The list of scenes, behind the scenes | None | new: a group `Files: <type>` for each type of file that has a view of a map, of tiles or of colors, in the word of the map. Where a game has no scenes the first entry reads `-- Select File --` | T |
| 73 | Choosing a file | None | new: `Loaded: <file> — <type>, W×H cells of N pixels`; history empty, as with a scene. A map of metatiles (cells of 16 pixels) is edited as in a scene. Its link is `#game/region/file/<name>` | T |
| 74 | Layer button with a file alone | None | new: above the files, a row for each thing the file is drawn with: Tileset (a map of metatiles only), Bitmap, Palette and the row at which its colors begin. Each offers the fitting files of the map, by type. The choice is kept in the browser for this ROM and this file. A chosen file is listed below and can be changed, exported and imported as in a scene | T |
| 75 | A file with nothing chosen | None | new: the cells show their numbers; with a bitmap and no palette, greys. The status line says what can be chosen | T |
| 76 | A map whose cells name tiles (cells of 8 pixels): the map | None | new: rows 1 to 21 apply with a tile in place of a metatile: the status line reads `Map (x, y) Tile: $nnn`, a right click takes the tile with its palette row and flips (`Picked tile $nnn`), a click stamps it, a right drag takes a pattern. Resize, nudge, undo, picture as in a scene. The block view is disabled | T |
| 77 | The same: left panel and properties | None | new: the left panel offers the tiles of the chosen bitmap, 16 in a row, or their numbers. The properties are those of what is stamped next: tile, palette row, flips, priority. A field that the format of the file does not have is disabled | T |
| 78 | A sheet of tiles, colors | None | new: shown on the map and in their panel, not changed; Import, Export and the picture work. Resize and nudge say `No tilemap loaded` | T |
| 79 | A ROM whose map has no scenes and no file with a view, or that no map knows | None | new: a sentence on the start screen and a link to the ROM explorer | T |
| 80 | The mix of the layers where the game shows layer 2 on BG1 | None: the original knows one game, which never does | new in 0.4.1: layer 2 is in front where both have the same priority, and the status line reads `Layer 2 over Layer 1` | C (`test/mix.test.ts`) |

## How interactions look

| # | What | In the original | Status | Proof |
|---|---|---|---|---|
| 69 | Boxes, dashes and previews of selection, hover, paint and pattern | (`tilemap-editor.ts:714-851`) | same shapes; deliberate colors: those of the shared theme, decided by the User | S |
| 70 | Cursors | `crosshair` on the canvases, `copy` with a pattern or Ctrl, `grabbing` while moving the view, `pointer` on buttons, `not-allowed` on a disabled file button (`styles.css`) | same | S (map) C (others) |
| 71 | Colors of the map | 5 bits per channel made 8 by rounding | deliberate: gaia-kit repeats the high bits, as the other GaiaLabs tools do. A channel differs by 1 of 255 at most | S |

## Counts

| Status | Rows |
|---|---|
| same | 44 |
| fixed in 0.3.2 | 8 |
| deliberate | 13 |
| new | 14 |
| missing | 1 |
