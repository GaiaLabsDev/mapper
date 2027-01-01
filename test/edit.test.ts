// Steps of the editor and their history (src/edit.ts), on made-up maps.
import test from 'node:test';
import assert from 'node:assert/strict';
import type { TilemapView, View } from '@gaialabs/core';
import { apply, between, History, nudged, Stroke, tileFor, type Change } from '../src/edit.ts';
import { fileName } from '../src/save.ts';
import { memoryWork } from '../src/work.ts';

const map = (tiles: number[]): TilemapView => ({ format: 'tilemap', width: 2, height: tiles.length / 2, cell: { width: 16, height: 16 }, count: tiles.length, tiles: Uint16Array.from(tiles) });
const sheet = (): TilemapView => ({ ...map([1, 2, 3, 4]), palettes: new Uint8Array(4), flags: new Uint8Array(4) });
const files = () => new Map<number, { view: View }>([[0x100, { view: map([1, 2, 3, 4]) }], [0x200, { view: sheet() }]]);
const tiles = (all: Map<number, { view: View }>, file = 0x100) => [...(all.get(file)!.view as TilemapView).tiles];

test('a stroke is one step: a cell that is touched twice is in it once, and one that ends as it was is not', () => {
    const all = files(), view = all.get(0x100)!.view as TilemapView, stroke = new Stroke(0x100, 'Stamp');
    assert.deepEqual([stroke.set(view, 0, { tile: 9 }), stroke.set(view, 0, { tile: 9 }), stroke.set(view, 1, { tile: 8 }), stroke.set(view, 1, { tile: 2 }), stroke.set(view, 3, { tile: 7 }), stroke.set(view, 3, { tile: 6 })], [true, false, true, true, true, true]);
    assert.deepEqual(stroke.change, { kind: 'cells', file: 0x100, what: 'Stamp', cells: [{ at: 0, before: { tile: 1, palette: 0, flags: 0 }, after: { tile: 9, palette: 0, flags: 0 } }, { at: 3, before: { tile: 4, palette: 0, flags: 0 }, after: { tile: 6, palette: 0, flags: 0 } }] });
    assert.equal(new Stroke(0x100, 'Stamp').change, undefined);
    const none = new Stroke(0x100, 'Stamp'); none.set(view, 2, { tile: 3 });
    assert.equal(none.change, undefined);
    // A part of a metatile: palette row and flags are steps like a tile
    const part = new Stroke(0x200, 'Palette row'), cells = all.get(0x200)!.view as TilemapView;
    part.set(cells, 2, { palette: 5, flags: 4 });
    assert.deepEqual((part.change as any).cells, [{ at: 2, before: { tile: 3, palette: 0, flags: 0 }, after: { tile: 3, palette: 5, flags: 4 } }]);
    assert.throws(() => new Stroke(0x100, 'x').set(view, 0, { palette: 1 }), /no palette row/);
});

test('undo and redo walk the steps, a new step ends what could be done again, and each file knows whether it is changed', () => {
    const all = files(), history = new History(), view = all.get(0x100)!.view as TilemapView;
    const stamp = (at: number, tile: number) => { const s = new Stroke(0x100, `Stamp ${tile}`); s.set(view, at, { tile }); history.add(s.change!); };
    stamp(0, 9); stamp(1, 8);
    assert.deepEqual([tiles(all), history.canUndo, history.canRedo, history.changed(0x100), history.changed(0x200), history.next], [[9, 8, 3, 4], true, false, true, false, { undo: 'Stamp 8', redo: undefined }]);
    assert.equal(history.undo(all)!.what, 'Stamp 8');
    assert.deepEqual([tiles(all), history.next], [[9, 2, 3, 4], { undo: 'Stamp 9', redo: 'Stamp 8' }]);
    history.undo(all);
    assert.deepEqual([tiles(all), history.changed(0x100), history.undo(all)], [[1, 2, 3, 4], false, undefined]);
    history.redo(all); history.redo(all);
    assert.deepEqual([tiles(all), history.redo(all), history.changed(0x100)], [[9, 8, 3, 4], undefined, true]);
    history.undo(all); stamp(3, 5);
    assert.deepEqual([tiles(all), history.canRedo], [[9, 2, 3, 5], false]);

    // A file with another view, as after a resize: the step swaps the views
    const larger = map([1, 2, 3, 4, 0, 0]), before = all.get(0x100)!.view, whole: Change = { kind: 'whole', file: 0x100, what: 'Resize', before, after: larger };
    apply(all, whole); history.add(whole);
    assert.equal(all.get(0x100)!.view, larger);
    history.undo(all);
    assert.equal(all.get(0x100)!.view, before);
    assert.throws(() => apply(all, { ...whole, file: 0x999 }), /not loaded/);

    // Steps of one file are forgotten when it is put back; those of the others stay
    const other = new Stroke(0x200, 'Flip'); other.set(all.get(0x200)!.view as TilemapView, 0, { flags: 1 }); history.add(other.change!);
    history.clear(0x100);
    assert.deepEqual([history.changed(0x100), history.changed(0x200), history.next], [false, true, { undo: 'Flip', redo: undefined }]);
    history.clear();
    assert.deepEqual([history.canUndo, history.changed(0x200)], [false, false]);
});

test('the history holds 200 steps; an older one stays done', () => {
    const all = files(), history = new History(3), view = all.get(0x100)!.view as TilemapView;
    for (let i = 0; i < 5; i++) { const s = new Stroke(0x100, 's'); s.set(view, 0, { tile: 10 + i }); history.add(s.change!); }
    for (let i = 0; i < 5; i++) history.undo(all);
    assert.deepEqual([tiles(all)[0], history.canUndo, history.changed(0x100), new History().limit], [11, false, true, 200]);
});

test('a quick stroke leaves no gap, and a tile is assigned only where the layer can show it', () => {
    assert.deepEqual(between({ x: 0, y: 0 }, { x: 3, y: 1 }), [{ x: 1, y: 0 }, { x: 2, y: 1 }, { x: 3, y: 1 }]);
    assert.deepEqual(between({ x: 2, y: 2 }, { x: 2, y: 2 }), []);
    assert.deepEqual(between({ x: 2, y: 2 }, { x: 2, y: 0 }), [{ x: 2, y: 1 }, { x: 2, y: 0 }]);
    // Tile bits 0-8, a mark in bit 9 that stays; layer 2 adds 256
    assert.deepEqual([tileFor(0x205, 0x0A1, 0x1FF, 0), tileFor(0x205, 0x1A1, 0x1FF, 0x100), tileFor(0x205, 0x0A1, 0x1FF, 0x100), tileFor(0x005, 0x1A1, 0xFF, 0x100), tileFor(5, 0x2A1, 0xFF, 0x100)], [0x2A1, 0x3A1, undefined, 0xA1, undefined]);
});

test('a step that its file cannot hold is revoked: gone from the history, and not to be done again', () => {
    const all = files(), history = new History(), view = all.get(0x100)!.view as TilemapView;
    const step = (what: string, at: number, tile: number) => { const s = new Stroke(0x100, what); s.set(view, at, { tile }); const change = s.change!; history.add(change); return change; };
    const first = step('One', 0, 9), second = step('Two', 1, 8);
    // Only the last step can be revoked
    assert.equal(history.revoke(all, first), false);
    assert.deepEqual(tiles(all), [9, 8, 3, 4]);
    assert.equal(history.revoke(all, second), true);
    assert.deepEqual([tiles(all), history.canRedo, history.next.undo, history.changed(0x100)], [[9, 2, 3, 4], false, 'One', true]);
    assert.equal(history.revoke(all, first), true);
    assert.deepEqual([tiles(all), history.canUndo, history.changed(0x100)], [[1, 2, 3, 4], false, false]);
});

test('kept work is one entry for each changed file of a ROM, and forgetting a ROM takes only its own', async () => {
    const work = memoryWork(), kept = (sha1: string, name: string, tile: number) => ({ sha1, name, file: 0x100, view: map([tile, 0]), scene: 'Pier', at: 1 });
    await work.put(kept('aa', 'pier_map', 1)); await work.put(kept('aa', 'pier_map', 2)); await work.put(kept('aa', 'pier_set', 3)); await work.put(kept('bb', 'pier_map', 4));
    assert.deepEqual((await work.list('aa')).map(k => [k.name, (k.view as TilemapView).tiles[0]]).sort(), [['pier_map', 2], ['pier_set', 3]]);
    assert.equal((await work.list()).length, 3);
    await work.remove('aa', 'pier_set');
    assert.deepEqual((await work.list('aa')).map(k => k.name), ['pier_map']);
    await work.clear('aa');
    assert.deepEqual([(await work.list('aa')).length, (await work.list('bb')).length], [0, 1]);
    await work.clear();
    assert.equal((await work.list()).length, 0);
});

test('nudging moves every cell of a map, around the edges or off them', () => {
    const view: TilemapView = { format: 'tilemap', width: 3, height: 2, cell: { width: 16, height: 16 }, count: 6, tiles: Uint16Array.from([1, 2, 3, 4, 5, 6]), palettes: Uint8Array.from([0, 1, 2, 3, 4, 5]) };
    const right = nudged(view, 1, 0, true);
    assert.deepEqual([...right.tiles], [3, 1, 2, 6, 4, 5]);
    assert.deepEqual([...right.palettes!], [2, 0, 1, 5, 3, 4]);
    assert.deepEqual([...nudged(view, 0, -1, true).tiles], [4, 5, 6, 1, 2, 3]);
    assert.deepEqual([...nudged(view, -4, 3, true).tiles], [...nudged(view, -1, 1, true).tiles]);
    // Without wrapping, what leaves is lost and what becomes free is empty
    assert.deepEqual([...nudged(view, 1, 0, false).tiles], [0, 1, 2, 0, 4, 5]);
    assert.deepEqual([...nudged(view, 0, 1, false, 9).tiles], [9, 9, 9, 1, 2, 3]);
    // The map that was given stays as it was, and there and back is the same map
    assert.deepEqual([...view.tiles], [1, 2, 3, 4, 5, 6]);
    assert.deepEqual([...nudged(right, -1, 0, true).tiles], [...view.tiles]);
    assert.equal(right.width, 3);
});

test('a name for a file drops what a file system refuses', () => {
    assert.equal(fileName('Edward\'s  Castle: "Dungeon" <1/2>'), "Edward's Castle Dungeon 12");
    assert.equal(fileName(' ?* '), 'map');
});
