// A file alone as a scene (src/file-scene.ts), and the list of such files that the worker makes (src/scene-files.ts).
// On made-up bytes: no ROM, and a game that does not exist.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Board, NOTHING } from '@gaialabs/view';
import type { IndexedImageView, PaletteView, TilemapView } from '@gaialabs/core';
import { asNumbers, cellsPlane, choices, fitting, greys, modeOf, numbered, repaintCells, rolesOf, sceneOf } from '../src/file-scene.ts';
import { groupsOf, listOf, scanOf } from '../src/scene-files.ts';
import type { Listed } from '../src/types.ts';

const FILES: Listed[] = [
    { name: 'room', type: 'Room', at: 0x100, format: 'tilemap', cell: 16 }, { name: 'sheet', type: 'Sheet', at: 0x200, format: 'tilemap', cell: 8 },
    { name: 'screen', type: 'Screen', at: 0x300, format: 'tilemap', cell: 8 }, { name: 'tiles', type: 'Tiles', at: 0x400, format: 'indexed-image' }, { name: 'colors', type: 'Colors', at: 0x500, format: 'palette' },
];
const [room, sheet, screen, tiles, colors] = FILES;

test('what a file is, its view says: a map of metatiles, a map of tiles, tiles, colors', () => {
    assert.deepEqual(FILES.map(modeOf), ['blocks', 'cells', 'cells', 'tiles', 'colors']);
    assert.deepEqual(FILES.map(rolesOf), [['blocks', 'tiles', 'palette'], ['tiles', 'palette'], ['tiles', 'palette'], ['palette'], []]);
    assert.deepEqual(fitting(FILES, 'blocks').map(f => f.name), ['sheet', 'screen']);
    assert.deepEqual(fitting(FILES, 'tiles').map(f => f.name), ['tiles']);
    assert.deepEqual(fitting(FILES, 'palette').map(f => f.name), ['colors']);
});

test('a file and the choices for it make a scene of the contract', () => {
    const bare = sceneOf(room, {}, FILES);
    assert.deepEqual(bare, { at: 0x100, name: 'room', loads: [{ kind: 'map', file: 0x100, from: 0, to: 0, dest: 0, layers: 1 }], display: { shifted: false } });
    assert.equal(asNumbers(room, bare), true);
    const full = sceneOf(room, { blocks: 'sheet', tiles: 'tiles', palette: 'colors', row: 3 }, FILES);
    assert.deepEqual(full.loads.map(l => [l.kind, l.file, l.dest, l.layers]), [['palette', 0x500, 48, 3], ['tiles', 0x400, 0, 3], ['blocks', 0x200, 0, 1], ['map', 0x100, 0, 1]]);
    assert.equal(asNumbers(room, full), false);
    // Tiles without a sheet give a map of metatiles no picture; a map of tiles needs the tiles only
    assert.equal(asNumbers(room, sceneOf(room, { tiles: 'tiles' }, FILES)), true);
    assert.equal(asNumbers(screen, sceneOf(screen, { tiles: 'tiles' }, FILES)), false);
    assert.equal(asNumbers(screen, sceneOf(screen, { palette: 'colors' }, FILES)), true);
    // A choice that does not fit, that the map no longer has, or that is the file itself is left out
    assert.deepEqual(sceneOf(sheet, { blocks: 'screen', tiles: 'gone', palette: 'tiles' }, FILES).loads.map(l => l.kind), ['map']);
    assert.deepEqual(sceneOf(tiles, { tiles: 'tiles', palette: 'colors' }, FILES).loads.map(l => [l.kind, l.file]), [['palette', 0x500], ['tiles', 0x400]]);
    assert.deepEqual(sceneOf(colors, { palette: 'colors' }, FILES).loads.map(l => [l.kind, l.file, l.dest]), [['palette', 0x500, 0]]);
    assert.equal(asNumbers(tiles, sceneOf(tiles, {}, FILES)), false);
});

// Two tiles: tile 0 empty, tile 1 has value 1 in its left half and 2 in its right half
const image: IndexedImageView = { format: 'indexed-image', width: 16, height: 8, bpp: 2, pixels: Uint8Array.from({ length: 128 }, (_, i) => i % 16 < 8 ? 0 : i % 16 < 12 ? 1 : 2), tile: { width: 8, height: 8, count: 2 } };
const palette: PaletteView = { format: 'palette', colors: Uint16Array.from({ length: 16 }, (_, i) => i), rgb: Uint8Array.from({ length: 48 }, (_, i) => i) };
const cells = (): TilemapView => ({ format: 'tilemap', width: 2, height: 1, cell: { width: 8, height: 8 }, count: 2, tiles: Uint16Array.of(1, 1), palettes: Uint8Array.of(0, 2), flags: Uint8Array.of(0, 1 | 4) });
const boardOf = (map: TilemapView) => new Board(sceneOf(screen, { tiles: 'tiles', palette: 'colors' }, FILES), new Map<number, { view: any }>([[0x300, { view: map }], [0x400, { view: image }], [0x500, { view: palette }]]));

test('a map whose cells name tiles is painted as a layer: palette rows, flips, priority, and what is missing', () => {
    const map = cells(), board = boardOf(map), plane = cellsPlane(board, map);
    assert.deepEqual([plane.width, plane.height], [16, 8]);
    assert.deepEqual([...plane.colors.subarray(0, 16)], [1, 1, 1, 1, 2, 2, 2, 2, 34, 34, 34, 34, 33, 33, 33, 33]);
    assert.deepEqual([...plane.priority.subarray(0, 16)], [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1]);
    map.tiles[0] = 0; map.tiles[1] = 7;
    repaintCells(board, plane, map, { x: 0, y: 0, width: 2, height: 1 });
    assert.deepEqual([...new Set(plane.colors)], [NOTHING]);
    assert.deepEqual([...board.missing], [7]);
    assert.throws(() => repaintCells(board, plane, { ...map, width: 1, count: 1 }, { x: 0, y: 0, width: 1, height: 1 }), /not one that cellsPlane made/);
});

test('greys fill the colors that no palette reaches, as many as the tiles have values', () => {
    const board = { rgb: new Uint8Array(768), words: new Uint16Array(256), filled: new Uint8Array(256) };
    board.filled[1] = 1; board.rgb.set([9, 9, 9], 3);
    greys(board, 2);
    assert.deepEqual([...board.rgb.subarray(0, 15)], [0, 0, 0, 9, 9, 9, 170, 170, 170, 255, 255, 255, 0, 0, 0]);
    assert.equal(board.words[3], 0x7FFF);
    assert.equal(board.rgb[(16 + 2) * 3], 170);
    const wide = { rgb: new Uint8Array(768), words: new Uint16Array(256), filled: new Uint8Array(256) };
    greys(wide, 8);
    assert.deepEqual([wide.rgb[0], wide.rgb[3 * 128], wide.rgb[3 * 255]], [0, 128, 255]);
});

test('numbers for a picker without pictures', () => {
    const map = numbered(20, 8);
    assert.deepEqual([map.width, map.height, map.count, map.tiles[23]], [8, 3, 24, 23]);
});

test('choices are kept by ROM and file, and work without storage', () => {
    const kept = new Map<string, string>(), notebook = () => ({ getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) });
    const mine = choices(notebook);
    assert.deepEqual(mine.get('aa', 'room'), {});
    mine.set('aa', 'room', { tiles: 'tiles', palette: undefined, row: 2 });
    assert.deepEqual(choices(notebook).get('aa', 'room'), { tiles: 'tiles', row: 2 });
    assert.deepEqual(choices(notebook).get('bb', 'room'), {});
    mine.set('aa', 'room', {});
    assert.deepEqual(choices(notebook).get('aa', 'room'), {});
    const none = choices(() => { throw new Error('refused'); });
    none.set('aa', 'room', { tiles: 'tiles' });
    assert.deepEqual(none.get('aa', 'room'), { tiles: 'tiles' });
    kept.set('gaialabs-mapper-drawn-with', 'not json');
    assert.deepEqual(choices(notebook).get('aa', 'room'), {});
});

test('the worker lists the files that have a view of a map, of tiles or of colors, and unpacks one of each format only', () => {
    const types = { Tiles: { extension: 'bin', view: { codec: 'snes-planar', bpp: 4 } }, Colors: { extension: 'pal', view: { codec: 'bgr555' } }, Screen: { extension: 'scr', view: { codec: 'snes-tilemap', width: 4 } }, Odd: { extension: 'odd', view: { codec: 'made-up' } }, Plain: { extension: 'dat' } };
    const files = new Map(['t1 Tiles', 't2 Tiles', 'c1 Colors', 's1 Screen', 's2 Screen', 'o1 Odd', 'p1 Plain'].map((text, i) => { const [name, type] = text.split(' '); return [name, { name, type, start: 0x100 * (i + 1) }]; }));
    const game: any = { id: 'made-up', region: 'us', code: {}, files, root: { fileTypes: types, groups: { far_shore: { scenes: { pier: { id: 3 }, mill: { id: 9 } } }, empty: {} } }, codecs: { 'made-up': { decode() { throw new Error('cannot'); } } } };
    const asked: string[] = [], bytesOf = (_: unknown, { file }: { file: string }) => { asked.push(file); return { bytes: new Uint8Array(file[0] === 't' ? 64 : 32) }; };
    assert.deepEqual(listOf(game, bytesOf), [
        { name: 't1', type: 'Tiles', at: 0x100, format: 'indexed-image' }, { name: 't2', type: 'Tiles', at: 0x200, format: 'indexed-image' }, { name: 'c1', type: 'Colors', at: 0x300, format: 'palette' },
        { name: 's1', type: 'Screen', at: 0x400, format: 'tilemap', cell: 8 }, { name: 's2', type: 'Screen', at: 0x500, format: 'tilemap', cell: 8 },
    ]);
    assert.deepEqual(asked, ['t1', 'c1', 's1', 'o1']);
    assert.deepEqual(groupsOf(game), { 3: 'far_shore', 9: 'far_shore' });
    const scan = scanOf({ chunks: [], rom: new Uint8Array(4), game }, bytesOf);
    assert.deepEqual([scan.format, scan.scenes.length, scan.files?.length, scan.groups?.[9]], [undefined, 0, 5, 'far_shore']);
});
