// Rules of this page that a type check does not see: it knows no game, its start screen uses the colors of the theme
// only, and every canvas has its text.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..'), read = (path: string) => readFileSync(join(root, path), 'utf-8');
const sources = (readdirSync(join(root, 'src'), { recursive: true }) as string[]).filter(f => /\.(ts|html|css)$/.test(f)).map(f => f.replaceAll('\\', '/'));

test('no file of the page or its scripts names a game, a scene command or a table of one', () => {
    // The ids of the games of gaia-games, and names that only a game's own code may know
    const words = /\b(iog|blazer|robotrek|terranigma|brainlord|evermore|harvestmoon|demonscrest|mariokart|dkc|rs1|illusion of gaia|soul blazer|spritemap|asset8|display-mode|sprite-setup|display_preset_table|SceneProfileList|bg_setups)\b/i;
    for (const file of [...sources.map(f => `src/${f}`), 'scripts/build.ts', 'scripts/check.ts']) {
        // "Tileset", "tilemap" and "bitmap" are the words of the editor for kinds of files, as in the first Gaia Mapper
        assert.doesNotMatch(read(file), words, file);
    }
});

// The editor keeps the look of the first Gaia Mapper, whose colors are its own: src/editor.css, all within #editor
test('the styles of the start screen use the colors of the theme only, and those of the editor stay in the editor', () => {
    const css = read('src/style.css').replaceAll(/\/\*[\s\S]*?\*\//g, '');
    assert.doesNotMatch(css, /#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(|[:\s](white|black|red|blue|green|gray|grey)[;}\s]/);
    assert.doesNotMatch(css, /#editor|--bg-|--accent/);
    // Every rule of the editor's sheet that sets a variable or styles a bare tag is inside #editor
    const editor = read('src/editor.css').replaceAll(/\/\*[\s\S]*?\*\//g, '');
    for (const [, selector] of editor.matchAll(/(?:^|})\s*([^{}@]+)\{/g)) for (const one of selector.replaceAll(/\([^()]*\)/g, '').split(',')) assert.doesNotMatch(one.trim(), /^(\*|:root|html|body|select|button|input|canvas|::-webkit)/, one.trim());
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
