// For the scheduled run: tells whether the live page was made from an older `main` of gaia-games.
// It runs before `npm install`, so it may import Node modules and sources.ts only.
import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { gamesCommit, stampOf } from './sources.ts';

const LIVE = 'https://gaialabsdev.github.io/mapper/maps/index.json';

/** Why the page must be built again, or undefined when it is up to date
 * @param live `stamp` of the published maps/index.json, undefined when it could not be read */
export const reasonToBuild = (live: string | undefined, commit: string) =>
    live === undefined ? 'no published maps found' : live !== stampOf(commit) ? `gaia-games has changed: ${live} -> ${stampOf(commit)}` : undefined;

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const live = await fetch(LIVE, { signal: AbortSignal.timeout(20000) }).then(async r => r.ok ? (await r.json() as { stamp?: string }).stamp : undefined).catch(() => undefined);
    const reason = reasonToBuild(live, gamesCommit());
    console.log(reason ?? 'up to date');
    if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `build=${reason !== undefined}\n`);
}
