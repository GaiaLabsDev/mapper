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
    const words = /\b(iog|blazer|robotrek|terranigma|brainlord|evermore|harvestmoon|demonscrest|mariokart|dkc|rs1|illusion of gaia|soul blazer|spritemap|asset8|display-mode|sprite-setup|display_preset_table|SceneProfileList|bg_setups)\b/i;
    for (const file of [...sources.map(f => `src/${f}`), 'scripts/build.ts', 'scripts/check.ts']) {
        // "Tileset", "tilemap" and "bitmap" are the words of the editor for kinds of files, as in the first Gaia Mapper
        assert.doesNotMatch(read(file), words, file);
    }
});

// The editor has the layout of the first Gaia Mapper and the colors of the theme: src/editor.css, all within #editor.
// What is drawn on a canvas takes its colors from the theme too (`tone` in main.ts); the colors of a game's palette are
// data, and are written as hex from their numbers.
test('the whole page uses the colors of the theme only, and the styles of the editor stay in the editor', () => {
    const color = /#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(|[:\s](white|black|red|blue|green|gray|grey|yellow|orange|cyan)[;}\s]/;
    for (const file of sources.filter(f => f.endsWith('.css'))) assert.doesNotMatch(read(`src/${file}`).replaceAll(/\/\*[\s\S]*?\*\//g, ''), color, file);
    // In scripts and the page: no color in a string, and none as an attribute of a drawing
    const written = /['"`]#[0-9a-fA-F]{3,8}['"`]|\brgba?\(|\bhsla?\(|(?:fill|stroke|Style)\s*=\s*['"](?!none|currentColor)[a-z]+['"]/;
    for (const file of sources.filter(f => !f.endsWith('.css'))) assert.doesNotMatch(read(`src/${file}`), written, file);
    assert.doesNotMatch(read('src/style.css'), /#editor|--bg-|--accent/);
    // Every rule of the editor's sheet that styles a bare tag is inside #editor, and its fonts are those of the theme
    const editor = read('src/editor.css').replaceAll(/\/\*[\s\S]*?\*\//g, '');
    for (const [, selector] of editor.matchAll(/(?:^|})\s*([^{}@]+)\{/g)) for (const one of selector.replaceAll(/\([^()]*\)/g, '').split(',')) assert.doesNotMatch(one.trim(), /^(\*|:root|html|body|select|button|input|canvas|::-webkit)/, one.trim());
    for (const [, family] of editor.matchAll(/font-family:\s*([^;]+);/g)) assert.match(family, /^(inherit|var\(--gl-(copy|label|head|code)\))$/, family);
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
