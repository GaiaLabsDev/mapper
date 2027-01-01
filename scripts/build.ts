// Builds the page into dist/: npm run build
// The maps are made from `main` of gaia-games (sources.ts), or from a folder: GAIA_GAMES=../gaia-games npm run build
// All addresses are relative, so the result works at any path. Files are overwritten, never removed: publish from a fresh checkout.
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { bundle, bundleCode, gameFolders, packed, readJson, writeModule } from '@gaialabs/library/build';
import { fetchGames, stampOf } from './sources.ts';

const root = join(import.meta.dirname, '..'), dist = join(root, 'dist');
const games = fetchGames(), stamp = games.commit === 'local folder' ? String(Date.now()) : stampOf(games.commit);
console.log(`gaia-games: ${games.dir} (${games.commit})`);
mkdirSync(join(dist, 'maps'), { recursive: true });

// What the game worker fetches: the map of each region without its notes, and the game's own code. Which games have
// scenes is not decided here: the code of a game says it, and the page asks.
const folders = gameFolders(join(games.dir, 'games')), list = [];
for (const game of folders) for (const region of game.regions) {
    const text = writeModule(game, region, dist), { title, sha1 } = game.manifest.regions[region];
    list.push({ game: game.id, region, title: title ?? `${game.manifest.title} (${region})`, sha1, code: !!game.code });
    console.log(`${game.id} ${region}: ${packed(text)}`);
}
writeFileSync(join(dist, 'maps/index.json'), JSON.stringify({ stamp, maps: list }));

await Promise.all([
    bundle({ main: 'src/main.ts', 'look-worker': 'src/worker.ts', 'copy-worker': '@gaialabs/library/copy-worker' }, dist, { cwd: root }),
    bundleCode(folders, dist, { cwd: root }),
]);
for (const file of ['index.html', 'style.css', 'editor.css']) cpSync(join(root, 'src', file), join(dist, file));
cpSync(join(root, 'theme'), join(dist, 'theme'), { recursive: true, filter: file => !file.endsWith('README.md') });
// What is deployed
{
    const { name, version } = readJson(join(root, 'package.json'));
    let sha: string | null = null;
    try { sha = execFileSync('git', ['-C', root, 'rev-parse', 'HEAD'], { encoding: 'utf-8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { /* not a checkout, or no commit yet */ }
    writeFileSync(join(dist, 'version.json'), JSON.stringify({ name, version, sha, builtAt: new Date().toISOString(), includes: { 'GaiaLabsDev/gaia-games': games.commit } }));
}
