# Gaia Mapper: user guide

The page is at https://gaialabsdev.github.io/mapper/. It edits the maps of a SNES ROM that you bring: the ROM stays on your device, and nothing of it is uploaded. The page holds no game data; it fetches only the public map of the game from [gaia-games](https://github.com/GaiaLabsDev/gaia-games), which says where the files are in the ROM.

It is the successor of gaia-mapper and is laid out and behaves as that editor did. What is new is marked below.

## Open a ROM

On the start screen choose **Open a ROM**, or drop the file anywhere on the page. The page finds the game by the SHA-1 of the ROM, with or without a copier header.

- **Your ROMs in this browser** lists the ROMs you opened before. The GaiaLabs tools on the site share this list. In Chrome and Edge the page can read the file again from where it is; in other browsers open it again, or keep a copy.
- **ROM** in the toolbar shows the title, offers to keep a copy of the ROM in the browser, and leads back to the start screen.
- **Forget** removes a ROM from the list, with its copy and with the changes kept for it, after a warning. This holds for all GaiaLabs tools on the site.

What the page then offers depends on the map of the game, not on the page:

| The map of the game has | The page offers |
|---|---|
| Nothing that is a map, tiles or colors | A sentence, and a link to the ROM explorer |
| Such files | Each file alone |
| A description of its scenes | Scenes as the game loads them, and the files alone as well |

Today Illusion of Gaia, Soul Blazer and Robotrek have scenes. A ROM that no map knows (another version, or a changed ROM) cannot be edited here; the ROM explorer still shows its bytes.

## Choose a scene

The list in the toolbar holds the scenes, under the names and in the groups that the map of the game gives them. Nothing is shown before one is chosen. A scene is loaded as the game does it: the page follows the loading script of the scene, also where it goes on in the script of another scene, and takes the tiles, colors, metatiles and maps it names.

A new scene starts with layer 1, both layers shown, fitted to the window and with an empty history. The status bar says how the two layers are mixed (one over the other, added, subtracted), and names what it knows that the page does not show: a fade to a fixed color, a blend that is limited by a window, a layer that the game does not switch on.

The address of the page names what is open (`#game/region/scene`, `#game/region/file/name`). It holds nothing of the ROM and can be kept as a bookmark; it opens the scene when the ROM is in the list.

## A file alone

After the scenes, the list offers every file of the map that is a map, tiles or colors, under **Files**. A game without scenes has only these.

- In the list of files (**Layer N**) choose what the file is drawn with: the tileset, the bitmap, the palette and its row. The page remembers the choice for the ROM and the file.
- Without a choice the cells show their numbers, and tiles are shown in greys.
- A map whose cells name tiles, not metatiles, is stamped with tiles.
- Tiles and colors alone are shown, not edited.

## The window

A toolbar is on top, the metatiles of the edited layer on the left (the picker), the map in the middle, and on the right the tiles in video memory, the palette and the properties of the selected part of a metatile. A status bar below says where the pointer is and what happened.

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
| Docs | This guide |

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

## Edit

- **Stamp**: select a metatile in the picker and drag over the map with the left button. The rectangle is filled when the button is let go.
- **Pick**: the right button on the map, or Ctrl and a click, takes the metatile there.
- **Pattern**: drag with the right button over the map or the picker to take a region; a left drag tiles it over the map.
- **Change a metatile**: select one of its four parts in the picker, then click a tile under VRAM Tiles, a row of the palette, or the boxes under Properties (flips, priority, and the marks that the game gives its metatiles). Every place that uses the metatile changes with it.
- **Resize** and **Nudge** change the size of a map and move its content.
- **Undo** and **redo** hold 200 steps: stamps, changes to metatiles, resize, nudge, import and discard.

A change belongs to a file, not to a scene: to the map of the layer, or to the sheet that put the metatile there (when two sheets fill the same place, the later one). Scenes that load the same file show the same change. Only a file that can be exported can be changed. After every step the worker writes the file with its codec; a step that the format cannot hold, such as a size that is not made of whole pages, is taken back with the reason.

## Kept changes

Changed files are kept in this browser for the ROM they belong to (its SHA-1), in a store of the page's own, and are back when the ROM is opened again; the status bar says so. Forgetting a ROM deletes them, after a warning.

- **A file that cannot be written back** as it was read is greyed in the list, with the reason under it.
- **Changed files** carry a dot in the list and a Discard button. Those of other scenes are listed at its end, with Export and Discard.
- **A step that the format of its file cannot hold** is taken back, and the status bar says why. This replaces the limit of 32 blocks in Resize: the codec of the game knows what a map may be.

## Import and export

**Import** reads a file in its extracted form with the codec of the file it replaces, and refuses one that does not decode or would not be written back as it is. It is one step that Undo takes back. **Export** asks where to save in browsers that can (Chrome, Edge); elsewhere the file goes to the downloads, and the status bar says why.

An exported file is in the extracted form (`.map`, `.set`, `.bin`, `.pal`), as a project of gaia-games holds it. Where the game stores the file packed, putting it into a ROM needs the build of gaia-games, which packs it again. The page does not build a ROM or a patch.

**Export image** saves the map as it is shown, with the layers that are visible, as a PNG.

## Not in gaia-mapper

- **Opening a ROM**, the list of ROMs that the GaiaLabs tools share, and "Forget": on the start screen.
- **Any game whose map describes its scenes**, not one game: the marks under Properties are those the game gives its metatiles, the picker has as many rows as the layer has metatiles, and the list of files follows what the scene loads.
- **A file alone**: behind the scenes, the list offers every file of the map that has a view of a map, of tiles or of colors. In the list of files the visitor chooses the tileset, the bitmap, the palette and its row to draw it with; the page remembers that for the ROM and the file. Without a choice the cells show their numbers. A map whose cells name tiles is stamped with tiles; tiles and colors are shown. Links: `#game/region/file/name`.
- **Scene groups**: where the map of a game puts its scenes in groups, the list has them, as gaia-mapper had.
- **Kept changes**, and the list of changed files: see above. gaia-mapper lost them when the page was loaded again.

## When something is wrong

| What you see | What to do |
|---|---|
| "No map of GaiaLabs knows this ROM" | The ROM is another version than the mapped one, or it was changed. The message gives its SHA-1; the pages of the games on the site name the versions that are mapped |
| The game has no scenes in the list, only files | Its map does not describe scenes yet. Open the files one at a time and choose what to draw them with |
| A sentence and a link to the ROM explorer instead of the editor | The map of the game has no file that is a map, tiles or colors yet |
| "The file is not where it was" or "The browser may not read the file" | The ROM was moved, or the browser lost the permission. Open it again, or keep a copy in the browser (ROM in the toolbar) |
| A file is grey in the list | The page could not write it back exactly as it was read, so it does not let you change it. The reason is under its name |
| A step is taken back | The format of the file cannot hold it, for example a size that is not made of whole pages. The status bar says why |
| The status bar says that tiles were not loaded | The scene uses tiles that its loading script does not load; the game loads them another way. Those cells stay empty |
| Colors or an effect differ from the game | Effects that the game makes while it runs are not shown: palette cycling, a fixed color that a script sets, changes per scan line. The status bar names a fixed-color fade and a blend limited by a window where the scene has one |
| A scene of the list is new, or gone | The page is built again when the map of the game changes in gaia-games. Kept changes belong to files and stay |
| Export goes to the downloads without asking | Only Chrome and Edge let a page ask where to save |
| The changes are gone | They are kept per browser and per ROM. Another browser, a private window, cleared site data or Forget do not have them. Export what you want to keep |

Problems with the page: https://github.com/GaiaLabsDev/mapper/issues. Problems with the map of a game (a wrong name, a missing scene): https://github.com/GaiaLabsDev/gaia-games/issues.
