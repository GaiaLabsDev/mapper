// Checks what `npm run build` wrote: kinds of files, sizes, relative addresses, and that no file could hold game data.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join } from 'node:path';
import { gzipSync } from 'node:zlib';

const root = join(import.meta.dirname, '..'), dist = join(root, 'dist'), problems: string[] = [];
const read = (path: string) => readFileSync(join(dist, path), 'utf-8');
const files = readdirSync(dist, { recursive: true, withFileTypes: true }).filter(f => f.isFile()).map(f => join(f.parentPath, f.name).slice(dist.length + 1).replaceAll('\\', '/'));

for (const file of files) if (!['.html', '.css', '.js', '.json', '.ico', '.png', '.svg', '.woff2', '.txt'].includes(extname(file))) problems.push(`${file}: unexpected kind of file`);
for (const file of files.filter(f => /\.(html|css|js)$/.test(f))) for (const [, address] of read(file).matchAll(/(?:\b(?:href|src)=["']|url\(["']?|fetch\(["'`])(\/[^"'`)]*)/g)) problems.push(`${file}: ${address} is not relative`);

// Game data: the maps are JSON of names and numbers, the code of a game is text. A long run of bytes in either would be
// content of a ROM, and so would a picture outside the theme
for (const file of files.filter(f => /\.(png|ico)$/.test(f) && !f.startsWith('theme/'))) problems.push(`${file}: a picture outside the theme`);
for (const file of files.filter(f => /\.(js|json)$/.test(f))) {
    const text = read(file);
    if (/[A-Za-z0-9+/]{1000}/.test(text) && !/^(main|look-worker|copy-worker)\.js$/.test(file) && !file.startsWith('theme/')) problems.push(`${file}: holds a long run of encoded data`);
    if (/(?:\b(?:0x)?[0-9A-Fa-f]{2}[\s,]+){400}/.test(text)) problems.push(`${file}: holds a long run of bytes`);
}

/** A script and what it imports before it runs */
const withImports = (file: string, all = new Set<string>()): Set<string> => {
    if (!all.has(file)) { all.add(file); for (const [, next] of read(file).matchAll(/(?:from|import)\s*["']\.\/([^"']+)["']/g)) withImports(next, all); }
    return all;
};
const first = [...withImports('main.js'), 'style.css', 'editor.css', 'index.html', 'theme/theme.css', 'theme/theme.js', 'theme/early.js', 'theme/logo.svg'].reduce((sum, f) => sum + gzipSync(read(f)).length, 0) / 1024
    // The fonts of an English page on a computer without Consolas; woff2 is packed already
    + ['AtkinsonNext', 'GaiaLabsCutMono-BoldWide', 'GaiaLabsCutMono-Regular', 'JetBrainsMono'].reduce((sum, f) => sum + statSync(join(dist, `theme/fonts/${f}.woff2`)).size, 0) / 1024;
if (first > 150) problems.push(`The page has ${first.toFixed(0)} KiB before a ROM is opened; the limit is 150`);

// A new version needs its text
const { version } = JSON.parse(read('version.json')), newest = /^## (\S+) \(\d{4}-\d\d-\d\d\)$/m.exec(readFileSync(join(root, 'CHANGELOG.md'), 'utf-8').replaceAll('\r', ''))?.[1];
if (version !== newest) problems.push(`package.json has version ${version}, but the newest one in CHANGELOG.md is ${newest}`);

const { maps } = JSON.parse(read('maps/index.json'));
for (const { game, region, code } of maps) {
    if (!files.includes(`maps/${game}/${region}/module.json`)) problems.push(`maps/${game}/${region}: no module.json`);
    if (code && !files.includes(`maps/${game}/code.js`)) problems.push(`maps/${game}: no code.js`);
}
const withScenes = new Set(maps.filter((m: { game: string; code: boolean }) => m.code && /\bscenes\b/.test(read(`maps/${m.game}/code.js`))).map((m: { game: string }) => m.game));
console.log(`${files.length} files, ${first.toFixed(1)} KiB before a ROM is opened, ${maps.length} maps, ${withScenes.size} games whose code has scenes`);
if (problems.length) { console.error(problems.slice(0, 40).join('\n')); process.exit(1); }
