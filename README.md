# GaiaLabs map viewer

A page that shows the scenes of your own SNES ROM: the map with both layers mixed as the game does it, the metatiles, the tiles, the colors, and what a cell of the map holds. The ROM stays on the device; the page only fetches the public map of the game from [gaia-games](https://github.com/GaiaLabsDev/gaia-games).

This is the successor of gaia-mapper, built on the packages of [gaia-kit](https://github.com/GaiaLabsDev/gaia-kit). Version 0.1.0 is a viewer: nothing can be changed yet. It is not published as a page yet.

## Which games

The page knows no game. A game has scenes when its code in gaia-games (`types/index.mjs`) exports `scenes` in a format the page reads; that code says what the scene commands load and where the display records are. A game without it gets a plain message. Today Illusion of Gaia, Soul Blazer and Robotrek have it, on `dev` of gaia-games. How a game gets it: [Scenes](https://github.com/GaiaLabsDev/gaia-kit/blob/dev/packages/core/docs/rom-mapping/20-scenes.md) in the mapping guide.

## Work on it

Node 24 or later. Until the versions in `package.json` are on npm, link the three packages from a checkout of gaia-kit that has them built, all three, so that there is one core:

```powershell
npm install --no-save --no-package-lock ../gaia-kit/packages/core ../gaia-kit/packages/view ../gaia-kit/packages/library
```

| Command | Does |
|---|---|
| `npm run build` | Builds the page into `dist/`, with the maps of `main` of gaia-games |
| `npm run preview` | Serves `dist/` at http://localhost:4175/mapper/ |
| `npm run check` | Type check, tests, build, and the check of what was built. Run it before every commit |
| `npm run theme` | Takes the shared look over from GaiaLabsDev.github.io, next to this folder |

To build with maps that are not on `main` yet, name a folder: `GAIA_GAMES=../gaia-games npm run build` (in PowerShell: `$env:GAIA_GAMES='../gaia-games'; npm run build`).

Work on the branch `dev`. The workflow in `.github/workflows/site.yml` builds `main` and publishes it at https://gaialabsdev.github.io/mapper/; only User merges into `main`.

## Folders

| Folder | Holds |
|---|---|
| `src/main.ts`, `index.html`, `style.css` | The page: opening a ROM, the list of scenes, the details |
| `src/stage.ts` | The map on a canvas: move, zoom, one selected cell |
| `src/worker.ts`, `src/scene-files.ts` | The game worker of `@gaialabs/library`, with the scan for scenes, the job that decodes the files of one, and the job that writes a file back from its view |
| `src/link.ts` | Links: `#game/region/scene` |
| `src/mix.ts` | The words for the mix of the two layers, and the call of `compose` of `@gaialabs/view` |
| `scripts/` | Build, check of the build, preview, theme |
| `theme/` | A copy of the look of the GaiaLabs sites. Do not edit it here |
| `test/` | Tests, on made-up data |

## Rules

- **No ROM data in this repository**, and nothing made from a ROM: no extracted files, no screenshots of a game, no maps as pictures. `.gitignore` names the usual files; the check of the build looks for runs of bytes.
- **Tests use made-up bytes** and made-up games. A look at real scenes is done locally with your own ROM, and nothing of it is kept.
- **The page names no game**, no scene command and no table of one: `test/page.test.ts` checks it. What a game needs goes into its code in gaia-games.
- **A tool does not read a scene table itself.** Everything goes through `readScenes` of `@gaialabs/core`, and every picture through `@gaialabs/view`. Code that another tool could use belongs in gaia-kit, not here.
- **Everything a canvas shows is also there as text:** the sizes and the blend under the map, the selected cell as a table, the colors as a list, the map as numbers.
- **A file is written only by its codec, and only when that is safe.** The worker writes each untouched view back (`saveOf`): a file whose codec has no `encode`, or gives other bytes than were read, can be neither exported nor changed, and the page says why.
- **Real controls with names:** buttons, selects and checkboxes with labels; the map takes the focus and the arrow keys. Work in progress is marked with `aria-busy`.
- **All addresses are relative**, so that the page works at any path. Links are `#game/region/scene`, where the scene is the place of its script in the ROM in hex; a script that gives several scenes numbers the later ones (`0C8000.2`).
- **The stores are shared.** The library of ROMs and the scans belong to all GaiaLabs tools on one address (`@gaialabs/library`); never change their names here.
- Colors and fonts come from `theme/`. `style.css` holds the layout only.
- Keep the versions in `devDependencies` exact.
- In documents, write "User", never a person's name.

## What is not there yet

- Editing (the next milestone), sprites on the map, and the third background layer.
- The fixed color and color windows of the display, which code sets while a game runs: the page says so under the map where a scene uses them. `compose` can draw both once a scene gives their values.
- Soul Blazer and Robotrek tell the page only where layer 2 has its tiles, so their layers are drawn one over the other.

## License

GPL-3.0-or-later, see `LICENSE`. The theme has its own (`theme/LICENSE.txt`, and the fonts under the SIL Open Font License).
