// A scene of the contract on the board of @gaialabs/view (src/pending-kit/board.ts), and what the worker does for a scene
// (src/scene-files.ts). On made-up bytes: no ROM.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as core from '@gaialabs/core';
import type { TilemapView, View } from '@gaialabs/core';
import { boardOf, factsOf, mapOf, paintColors, paintMetatiles, paintTiles, planeOf } from '../src/pending-kit/board.ts';
import type { Scene } from '../src/pending-kit/scenes.ts';
import { filesOf, scanOf } from '../src/scene-files.ts';

/** 64 tiles of 4 bits: tile n has color n % 15 + 1 everywhere */
const tileBytes = Uint8Array.from({ length: 64 * 32 }, (_, i) => { const color = (i >> 5) % 15 + 1, plane = (i & 31) < 16 ? i & 1 : 2 + (i & 1); return color >> plane & 1 ? 0xFF : 0; });
/** 32 colors: color n is n in the five bits of red */
const colorBytes = Uint8Array.from({ length: 64 }, (_, i) => i & 1 ? 0 : i >> 1);
/** 16 metatiles of four cells: metatile m shows tile m in every cell, palette row 1; metatile 9 has priority, 10 is marked with bit 9 */
const blockBytes = (() => {
    const out = new Uint8Array(16 * 8);
    for (let m = 0; m < 16; m++) for (let k = 0; k < 4; k++) { const word = m | (m === 10 ? 0x200 : 0) | 1 << 10 | (m === 9 ? 0x2000 : 0); out[m * 8 + k * 2] = word & 0xFF; out[m * 8 + k * 2 + 1] = word >> 8; }
    return out;
})();
const TILES = 0x100, COLORS = 0x200, BLOCKS = 0x300, MAP1 = 0x400, MAP2 = 0x500;
const map = (width: number, height: number, tiles: number[]): TilemapView => ({ format: 'tilemap', width, height, cell: { width: 16, height: 16 }, count: tiles.length, tiles: Uint16Array.from(tiles) });
const views = () => new Map<number, { view: View }>([
    [TILES, { view: core.decodeView(tileBytes, { codec: 'snes-planar', bpp: 4 }) }],
    [COLORS, { view: core.decodeView(colorBytes, { codec: 'bgr555' }) }],
    [BLOCKS, { view: core.decodeView(blockBytes, { codec: 'snes-tilemap', width: 32, block: [2, 2] }) }],
    [MAP1, { view: map(2, 2, [8, 9, 10, 11]) }],
    [MAP2, { view: map(1, 1, [8]) }],
]);
/** Counts in ones: tiles 16 to 31 of the file land at tile 8, metatiles 8 to 15 at metatile 8 */
const scene: Scene = {
    at: 0x1234, name: 'Made up', display: { shifted: false },
    loads: [
        { kind: 'tiles', file: TILES, from: 16, to: 32, dest: 8, layers: 0 },
        { kind: 'tiles', file: TILES, from: 0, to: 4, dest: 2, layers: 0, aside: true },
        { kind: 'palette', file: COLORS, from: 0, to: 32, dest: 16, layers: 0 },
        { kind: 'blocks', file: BLOCKS, from: 8, to: 16, dest: 8, layers: 3 },
        { kind: 'map', file: MAP2, from: 0, to: 0, dest: 0, layers: 1 },
        { kind: 'map', file: MAP1, from: 0, to: 0, dest: 0, layers: 1 },
        { kind: 'map', file: MAP2, from: 0, to: 0, dest: 0, layers: 2 },
    ],
};

test('loads in units of one land where the scene says', () => {
    const board = boardOf(scene, views());
    assert.deepEqual([board.tiles[7], board.tiles[8]?.tile, board.tiles[23]?.tile, board.tiles[24]], [undefined, 16, 31, undefined]);
    assert.deepEqual([board.spriteTiles[1], board.spriteTiles[2]?.tile, board.spriteTiles[5]?.tile, board.spriteTiles[6]], [undefined, 0, 3, undefined]);
    assert.deepEqual([board.filled[15], board.filled[16], board.filled[47], board.filled[48]], [0, 1, 1, 0]);
    assert.deepEqual([board.blocks.get(1)![7], board.blocks.get(1)![8][0].tile, board.blocks.get(2)![15][0].tile], [undefined, 8, 15]);
});

test('the map of a layer is the last one the scene loads for it, and a layer paints with the priority of its tiles', () => {
    const all = views(), board = boardOf(scene, all), first = mapOf(scene, all, 1)!, second = mapOf(scene, all, 2)!;
    assert.equal(first.load.file, MAP1); assert.equal(second.load.file, MAP2);
    assert.equal(mapOf({ ...scene, loads: [] }, all, 1), undefined);
    const plane = planeOf(board, first.view, 1);
    assert.deepEqual([plane.picture.width, plane.picture.height, plane.across], [32, 32, 4]);
    // Metatile 9 is the cell at the top right: its four tiles have priority
    assert.deepEqual([...plane.priority], [0, 0, 1, 1, 0, 0, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0]);
    // Metatile 8 shows tile 8, which is tile 16 of the file: color 2 of row 1, which is color 18 of the palette file at 16 on
    assert.deepEqual([...plane.picture.data.subarray(0, 4)], [...board.rgb.subarray((16 + 2) * 3, (16 + 2) * 3 + 3), 255]);
    // Tiles 10 and 11 are loaded too; nothing is missing
    assert.deepEqual(plane.missing, []);
    assert.deepEqual(planeOf(boardOf({ ...scene, loads: scene.loads.filter(l => l.kind !== 'tiles') }, all), first.view, 1).missing.sort((a, b) => a - b), [8, 9, 10, 11]);
});

test('a shifted display puts the tiles of layer 2 on the second page', () => {
    const all = views(), cell = boardOf(scene, all).blocks.get(2)![8][0];
    assert.equal(boardOf(scene, all).tileOf(cell, 2), 8);
    assert.equal(boardOf({ ...scene, display: { shifted: true } }, all).tileOf(cell, 2), 0x108);
    assert.equal(boardOf({ ...scene, display: { shifted: true } }, all).tileOf(cell, 1), 8);
});

test('what a cell of a metatile says, with the marks that the game names', () => {
    const board = boardOf(scene, views()), metatile = { tile: 0x1FF, marks: [{ name: 'solid', mask: 0x200 }] };
    assert.deepEqual(factsOf(board, board.blocks.get(1)![10][0], 1, metatile), { tile: 10, shown: 10, row: 1, flipX: false, flipY: false, priority: false, marks: ['solid'] });
    assert.deepEqual(factsOf(board, board.blocks.get(1)![9][0], 1, metatile), { tile: 9, shown: 9, row: 1, flipX: false, flipY: false, priority: true, marks: [] });
    // Without a split the whole number is the tile, and no mark is shown
    assert.deepEqual(factsOf(board, board.blocks.get(1)![10][0], 1).marks, []);
    assert.equal(factsOf(board, board.blocks.get(1)![10][0], 1).tile, 0x20A);
});

test('the sheets of metatiles, tiles and colors', () => {
    const board = boardOf(scene, views());
    const sheet = paintMetatiles(board, 1);
    assert.deepEqual([sheet.picture.width, sheet.picture.height, sheet.count], [256, 16, 16]);
    assert.equal(sheet.picture.data[3], 0, 'metatile 0 is not loaded');
    assert.equal(sheet.picture.data[8 * 16 * 4 + 3], 255, 'metatile 8 is');
    assert.deepEqual(paintMetatiles(board, 5).count, 0);
    const tiles = paintTiles(board, 1);
    assert.deepEqual([tiles.picture.width, tiles.picture.height, tiles.count], [128, 16, 24]);
    assert.equal(paintTiles(board, 1, true).count, 6);
    const colors = paintColors(board, 2);
    assert.deepEqual([colors.width, colors.data.length], [32, 32 * 32 * 4]);
    assert.equal(colors.data[3], 0, 'color 0 is not loaded');
    assert.equal(colors.data[2 * 32 * 4 + 3], 255, 'color 16 is');
});

// ---- The worker's side ----
const game = (code: Record<string, any>) => ({ id: 'made-up', region: 'us', code, root: { scenes: { 3: { name: 'old_harbor' }, 4: { name: 'x', description: 'The Pier' } } }, files: new Map() }) as any;
test('the scan gives the scenes of a game whose code has them, and says when it has none or another format', () => {
    assert.deepEqual(scanOf(undefined), { scenes: [] });
    assert.deepEqual(scanOf({ chunks: [], rom: new Uint8Array(4), game: game({}) }), { scenes: [] });
    assert.deepEqual(scanOf({ chunks: [], rom: new Uint8Array(4), game: game({ scenes: { format: 2, step() { throw new Error('not asked'); } } }) }), { format: 2, scenes: [] });
    const step = (entry: any) => entry?.name === 'put' ? { kind: 'tiles' as const, file: entry.parts[0].location, from: 0, to: 16, dest: 0, layers: 0 } : undefined;
    const chunks = [{ name: 'c', location: 0, parts: [{ label: 't', location: 0, objList: [{ location: 0x40, parts: [{ value: 3 }, [{ name: 'put', parts: [{ location: 0x900 }] }]] }, { location: 0x50, parts: [{ value: 4 }, [{ name: 'put', parts: [{ location: 0x901 }] }]] }] }] }];
    const scan = scanOf({ chunks, rom: new Uint8Array(4), game: game({ scenes: (region: string) => ({ format: 1, step, metatile: { tile: 0xFF, marks: [{ name: region, mask: 0x100 }] } }) }) });
    assert.deepEqual(scan.scenes.map(s => s.name), ['Scene $03, old harbor', 'Scene $04, The Pier']);
    assert.deepEqual(scan.metatile, { tile: 0xFF, marks: [{ name: 'us', mask: 0x100 }] });
});

test('the files of a scene are decoded once each, and a load that cannot be shown is named with the reason', async () => {
    const files = new Map([
        ['tiles', { name: 'tiles', start: TILES, type: 'Tiles' }], ['colors', { name: 'colors', start: COLORS, type: 'Colors' }], ['plain', { name: 'plain', start: 0x600, type: 'Plain' }],
    ]);
    const root = { fileTypes: { Tiles: { view: { codec: 'snes-planar', bpp: 4 } }, Colors: { view: { codec: 'bgr555' } }, Plain: {} } };
    const bytes: Record<string, Uint8Array> = { tiles: tileBytes, colors: colorBytes, plain: new Uint8Array(8) };
    const desk = {
        rom: new Uint8Array(0), game: Promise.resolve({ id: 'made-up', region: 'us', code: {}, root, files } as any),
        bytesOf: (_: unknown, source: any) => ({ bytes: bytes[source.file], file: files.get(source.file) as any, type: (root.fileTypes as any)[files.get(source.file)!.type] }),
    };
    const got = await filesOf({
        at: 0, name: '', display: { shifted: true }, loads: [
            { kind: 'tiles', file: TILES, from: 0, to: 16, dest: 0, layers: 0 }, { kind: 'tiles', file: TILES, from: 16, to: 32, dest: 16, layers: 0 },
            { kind: 'blocks', file: COLORS, from: 0, to: 8, dest: 0, layers: 1 }, { kind: 'map', file: 0x600, from: 0, to: 0, dest: 0, layers: 1 }, { kind: 'sprites', file: 0x777, from: 0, to: 0, dest: 0, layers: 0 },
        ],
    }, desk);
    assert.deepEqual(got.files.map(([at, f]) => [at, f.name, f.type, f.view.format]), [[TILES, 'tiles', 'Tiles', 'indexed-image']]);
    assert.deepEqual(got.skipped.map(s => [s.name, s.why]), [['colors', 'Its view is palette; blocks need tilemap'], ['plain', 'The map names no view for it'], [undefined, 'The map has no file at this place']]);
    await assert.rejects(filesOf({ at: 0, name: '', display: { shifted: true }, loads: [] }, { ...desk, game: Promise.resolve(undefined) }), /no map for this ROM/);
});
