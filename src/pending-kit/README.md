# Pending for gaia-kit

Code that belongs in the packages of gaia-kit and waits here until they have it. It knows no game: no game id, no command name, no table name. When a package has a piece, delete it here and import it from there.

| File | Goes to | Milestone |
|---|---|---|
| `scenes.ts` | `@gaialabs/core`: the types of the scene contract, `readScenes`, `runScripts`, `scenesWith` | M2 |
| `blend.ts` | `@gaialabs/view`: what the display registers mean, and how two layers are mixed | M3 |
| `board.ts` | `@gaialabs/view`: `Board` with loads in units of one and `display` in place of `shifted`; the pictures of a scene | M3 |

The contract is the draft "Scene contract" of the migration plan; the game's side of it is `types/scenes.mjs` in gaia-games.
