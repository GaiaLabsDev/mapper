// Fetches `main` of gaia-games into .sources/. No copy of it is kept in this repository.
// To see a map that is not merged yet, name a folder instead: GAIA_GAMES=../gaia-games npm run build
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = join(import.meta.dirname, '..');
const URL = 'https://github.com/GaiaLabsDev/gaia-games';
const git = (...args: string[]) => execFileSync('git', ['-c', 'core.longpaths=true', '-c', 'core.autocrlf=false', ...args], { encoding: 'utf-8', stdio: ['ignore', 'pipe', 'inherit'] }).trim();

/** The commit `main` of gaia-games is at now */
export const gamesCommit = () => git('ls-remote', '--exit-code', `${URL}.git`, 'refs/heads/main').split(/\s/)[0];
/** How a build names the commit it was made from, in maps/index.json */
export const stampOf = (commit: string) => commit.slice(0, 12);

export function fetchGames(): { dir: string; commit: string } {
    const own = process.env.GAIA_GAMES;
    if (own) return { dir: resolve(root, own), commit: 'local folder' };
    const dir = join(root, '.sources/games');
    if (existsSync(join(dir, '.git'))) {
        git('-C', dir, 'fetch', '-q', '--depth', '1', 'origin', 'main');
        git('-C', dir, 'checkout', '-q', '--force', 'FETCH_HEAD');
    } else git('clone', '-q', '--depth', '1', '--branch', 'main', `${URL}.git`, dir);
    return { dir, commit: git('-C', dir, 'rev-parse', 'HEAD') };
}
