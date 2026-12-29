// What the worker does for a scene (src/scene-files.ts): the scan, and the files of one. On made-up bytes: no ROM.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as core from '@gaialabs/core';
import { filesOf, scanOf } from '../src/scene-files.ts';

const TILES = 0x100, COLORS = 0x200;
const tileBytes = new Uint8Array(64 * 32), colorBytes = new Uint8Array(64);

const game = (scenes?: any) => ({ id: 'made-up', region: 'us', code: {}, scenes, root: { scenes: { 3: { name: 'old_harbor' }, 4: { name: 'x', description: 'The Pier' } } }, files: new Map() }) as any;
test('the scan gives the scenes of a game whose code has them, and says when it has none or another format', () => {
    assert.deepEqual(scanOf(undefined), { reads: 1, scenes: [] });
    assert.deepEqual(scanOf({ chunks: [], rom: new Uint8Array(4), game: game() }), { reads: 1, scenes: [] });
    assert.deepEqual(scanOf({ chunks: [], rom: new Uint8Array(4), game: game({ format: 2, step() { throw new Error('not asked'); } }) }), { format: 2, reads: 1, scenes: [] });
    const step = (entry: any) => entry?.name === 'put' ? { kind: 'tiles' as const, file: entry.parts[0].location, from: 0, to: 16, dest: 0, layers: 0 } : undefined;
    const chunks = [{ name: 'c', location: 0, parts: [{ label: 't', location: 0, objList: [{ location: 0x40, parts: [{ value: 3 }, [{ name: 'put', parts: [{ location: 0x900 }] }]] }, { location: 0x50, parts: [{ value: 4 }, [{ name: 'put', parts: [{ location: 0x901 }] }]] }] }] }];
    const scan = scanOf({ chunks, rom: new Uint8Array(4), game: game({ format: 1, step, metatile: { tile: 0xFF, marks: [{ name: 'us', mask: 0x100 }] } }) });
    assert.deepEqual(scan.scenes.map(s => s.name), ['Scene $03, old harbor', 'Scene $04, The Pier']);
    assert.deepEqual(scan.metatile, { tile: 0xFF, marks: [{ name: 'us', mask: 0x100 }] });
});

test('the files of a scene are decoded once each, and a load that cannot be shown is named with the reason', async () => {
    const files = new Map([
        ['tiles', { name: 'tiles', start: TILES, type: 'Tiles' }], ['colors', { name: 'colors', start: COLORS, type: 'Colors' }], ['plain', { name: 'plain', start: 0x600, type: 'Plain' }],
    ]);
    const root = { fileTypes: { Tiles: { view: { codec: 'snes-planar', bpp: 4 } }, Colors: { view: { codec: 'bgr555' } }, Plain: {} } };
    const bytes: Record<string, Uint8Array> = { tiles: tileBytes, colors: colorBytes, plain: new Uint8Array(8) };
    const desk: any = {
        decode: async (source: any) => { const { bytes, file, type } = desk.bytesOf(undefined, source), spec = core.viewOf(file, type); if (!spec) throw new Error('This region has no view'); return { view: core.decodeView(bytes, spec), spec, bytes, packed: false }; },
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
