// Rules of this page that a type check does not see: it knows no game, uses the colors of the theme only, and every
// canvas has its text.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..'), read = (path: string) => readFileSync(join(root, path), 'utf-8');
const sources = (readdirSync(join(root, 'src'), { recursive: true }) as string[]).filter(f => /\.(ts|html|css)$/.test(f)).map(f => f.replaceAll('\\', '/'));

test('no file of the page or its scripts names a game, a scene command or a table of one', () => {
    // The ids of the games of gaia-games, and names that only a game's own code may know
    const words = /\b(iog|blazer|robotrek|terranigma|brainlord|evermore|harvestmoon|demonscrest|mariokart|dkc|rs1|illusion of gaia|soul blazer|bitmap|tileset|tilemap|spritemap|asset8|display-mode|sprite-setup|display_preset_table|SceneProfileList|bg_setups)\b/i;
    for (const file of [...sources.map(f => `src/${f}`), 'scripts/build.ts', 'scripts/check.ts']) {
        // `format: 'tilemap'` is a view format of core, not a command
        const text = read(file).replaceAll(/'tilemap'|TilemapView|"tilemap"|is tilemap/g, '');
        assert.doesNotMatch(text, words, file);
    }
});

test('the styles use the colors of the theme only', () => {
    const css = read('src/style.css').replaceAll(/\/\*[\s\S]*?\*\//g, '');
    assert.doesNotMatch(css, /#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(|[:\s](white|black|red|blue|green|gray|grey)[;}\s]/);
});

test('every canvas has a name or a text, and every control a label', () => {
    const html = read('src/index.html');
    for (const [tag] of html.matchAll(/<canvas[^>]*>/g)) assert.match(tag, /aria-label(ledby)?=/, tag);
    for (const [tag] of html.matchAll(/<(?:select|input)[^>]*>/g)) {
        const id = /\bid="([^"]+)"/.exec(tag)?.[1];
        assert.ok(/aria-label=/.test(tag) || /data-gl-picker/.test(tag) || (id && new RegExp(`for="${id}"`).test(html)) || new RegExp(`<label[^>]*>[^<]*(?:<[^>]+>[^<]*)*${tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`).test(html), tag);
    }
    for (const [, address] of html.matchAll(/(?:href|src)="(\/[^"]*)"/g)) assert.fail(`${address} is not relative`);
    assert.match(html, /aria-busy=/);
});

test('nothing of gaia-kit waits here any more: scenes come from core, pictures from view', () => {
    assert.equal(existsSync(join(root, 'src/pending-kit')), false);
    for (const file of sources) assert.doesNotMatch(read(`src/${file}`), /pending-kit/, file);
    // The page itself loads no core: only the worker does
    for (const file of ['main.ts', 'mix.ts', 'stage.ts', 'link.ts']) assert.doesNotMatch(read(`src/${file}`), /import (?!type)[^;]*from '@gaialabs\/core'/, file);
});
