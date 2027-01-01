# Gaia Mapper

A page that edits the scenes of your own SNES ROM: the map with both layers mixed as the game does it, its metatiles, the tiles in video memory and the colors. The ROM stays on the device; the page only fetches the public map of the game from [gaia-games](https://github.com/GaiaLabsDev/gaia-games).

This is the successor of gaia-mapper, built on the packages of [gaia-kit](https://github.com/GaiaLabsDev/gaia-kit). Since version 0.3.0 the editor is laid out and behaves as gaia-mapper did: its code was the specification, and the [user guide](docs/guide.md) is its reference. Its colors and fonts are those of the GaiaLabs sites. What gaia-mapper did not have is listed under "What is added".

## Which games

The page knows no game. What it offers follows from the map of the game in gaia-games:

| The map has | The page offers |
|---|---|
| No file with a view of a map, of tiles or of colors | A sentence and a link to the ROM explorer |
| Such files | Each of them alone: the visitor chooses what it is drawn with |
| Code that exports `scenes` (`types/index.mjs`) in a format the page reads | Scenes as the game loads them, and the files alone as well |

The code of a game says what the scene commands load and where the display records are. Today Illusion of Gaia, Soul Blazer and Robotrek have it. How a game gets it: [Scenes](https://github.com/GaiaLabsDev/gaia-kit/blob/dev/packages/core/docs/rom-mapping/20-scenes.md) in the mapping guide.

## Work on it

Node 24 or later. `npm install` takes the packages of gaia-kit from npm. To try a build of gaia-kit that is not released, link the three packages from a checkout that has them built, all three, so that there is one core:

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

Work on the branch `dev`. The workflow in `.github/workflows/site.yml` builds `main` and publishes it at https://gaialabsdev.github.io/mapper/; only User merges into `main`. Every hour it looks whether `main` of gaia-games has changed since the page was built (`scripts/changed.ts`), and builds it again if so.

## The editor

How to use the page is in the [user guide](docs/guide.md): opening a ROM, scenes and single files, every control, mouse and keys, kept changes, import and export, and what to do when something is wrong. The Docs link of the toolbar opens it.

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
| `scripts/` | Build, check of the build, preview, theme, and the question of the hourly run whether gaia-games has changed |
| `theme/` | A copy of the look of the GaiaLabs sites. Do not edit it here |
| `test/` | Tests, on made-up data; `test/input` drives the page in a browser |
| `docs/guide.md` | The user guide, which the Docs link opens |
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
