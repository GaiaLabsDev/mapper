// The words for the mix of two layers, and the picture that the page shows (src/mix.ts), on made-up registers and planes.
// The mixing itself is `compose` of @gaialabs/view, which has its own tests.
import test from 'node:test';
import assert from 'node:assert/strict';
import type { Plane } from '@gaialabs/view';
import { blendOf, describeBlend, mixed } from '../src/mix.ts';

/** A layer of one color number; `holes` are pixels without one */
function plane(width: number, height: number, color: number, { holes = [] as number[], priority = false } = {}): Plane {
    const colors = new Uint16Array(width * height).fill(color); holes.forEach(i => colors[i] = 0xFFFF);
    return { width, height, colors, priority: new Uint8Array(width * height).fill(priority ? 1 : 0) };
}
/** Color 0 green (the backdrop), 1 red, 2 blue, 3 red and blue: as words 0bbbbbgggggrrrrr */
const words = Uint16Array.from({ length: 256 }, (_, i) => [31 << 5, 31, 31 << 10, 31 | 31 << 10][i] ?? 0);
const pixel = (p: { data: Uint8ClampedArray } | undefined, i: number) => [...p!.data.subarray(i * 4, i * 4 + 4)];
const RED = [255, 0, 0, 255], BLUE = [0, 0, 255, 255], CLEAR = [0, 0, 0, 0];

test('without registers, layer 1 covers layer 2, and a place without a pixel stays clear', () => {
    const blend = blendOf({});
    assert.equal(blend.kind, 'overlay');
    assert.deepEqual([blend.main, blend.sub, blend.forced], [[true, true], [false, false], [false, false]]);
    const out = mixed([plane(8, 8, 1, { holes: [1, 2] }), plane(8, 8, 2, { holes: [1] })], [true, true], {}, words);
    assert.deepEqual([pixel(out, 0), pixel(out, 1), pixel(out, 2)], [RED, CLEAR, BLUE]);
    assert.equal(describeBlend(blend, [true, true]), 'Layer 1 over Layer 2');
    assert.equal(describeBlend(blend, [true, false]), 'Single layer');
});

test('a tile of layer 2 with priority is above layer 1 without it', () => {
    assert.deepEqual(pixel(mixed([plane(8, 8, 1), plane(8, 8, 2, { priority: true })], [true, true], {}, words), 0), BLUE);
    assert.deepEqual(pixel(mixed([plane(8, 8, 1, { priority: true }), plane(8, 8, 2, { priority: true })], [true, true], {}, words), 0), RED);
});

test('the sub screen is added, halved or subtracted where the layer of the main screen has color math', () => {
    const planes = [plane(8, 8, 1, { holes: [1] }), plane(8, 8, 3)] as const, of = (cgadsub: number) => ({ registers: { tm: 1, ts: 2, cgwsel: 2, cgadsub } });
    assert.equal(blendOf(of(0x01)).kind, 'additive');
    assert.deepEqual(pixel(mixed(planes, [true, true], of(0x01), words), 0), [255, 0, 255, 255]);
    // Where layer 1 has no pixel, the backdrop shows: no math on it, so nothing is drawn
    assert.deepEqual(pixel(mixed(planes, [true, true], of(0x01), words), 1), CLEAR);
    assert.equal(blendOf(of(0x41)).kind, 'average');
    assert.deepEqual(pixel(mixed(planes, [true, true], of(0x41), words), 0), [255, 0, 123, 255]);
    assert.equal(blendOf(of(0x81)).kind, 'subtractive');
    assert.deepEqual(pixel(mixed(planes, [true, true], of(0x81), words), 0), [0, 0, 0, 255]);
    // Math on the backdrop takes the sub screen where the main screen is empty
    assert.deepEqual(pixel(mixed(planes, [true, true], of(0x20), words), 1), [255, 255, 255, 255]);
    assert.deepEqual(pixel(mixed(planes, [true, true], of(0x20), words), 0), RED);
});

test('math with the fixed color or inside the window is named and not drawn', () => {
    const fixed = { registers: { tm: 3, ts: 0, cgwsel: 0, cgadsub: 0x41 } };
    assert.deepEqual([blendOf(fixed).kind, blendOf(fixed).fixedColorMath], ['overlay', true]);
    assert.match(describeBlend(blendOf(fixed), [true, true]), /fixed-color fade not shown/);
    assert.deepEqual(pixel(mixed([plane(8, 8, 1), plane(8, 8, 2)], [true, true], fixed, words), 0), RED);
    const gated = { registers: { tm: 1, ts: 2, cgwsel: 0x12, cgadsub: 0x01 } };
    assert.deepEqual([blendOf(gated).kind, blendOf(gated).windowGatedMath], ['overlay', true]);
    assert.deepEqual(pixel(mixed([plane(8, 8, 1), plane(8, 8, 2)], [true, true], gated, words), 0), RED);
    assert.match(describeBlend(blendOf({ registers: { tm: 1, ts: 0, cgwsel: 0, cgadsub: 0 } }), [true, true]), /layer 2 is not enabled in-game/);
});

test('one layer alone is shown as it is, layer 2 repeats under a larger layer 1, and nothing shown gives nothing', () => {
    const one = plane(8, 8, 1), two = plane(8, 8, 2), wide = plane(16, 8, 1, { holes: [9] }), off = { registers: { tm: 0, ts: 0, cgwsel: 0, cgadsub: 0 } };
    assert.deepEqual(pixel(mixed([one, two], [false, true], off, words), 0), BLUE);
    const out = mixed([wide, two], [true, true], {}, words)!;
    assert.deepEqual([out.width, out.height, pixel(out, 9)], [16, 8, BLUE]);
    assert.equal(mixed([one, two], [false, false], {}, words), undefined);
    assert.equal(mixed([undefined, undefined], [true, true], {}, words), undefined);
    assert.equal(mixed([undefined, two], [true, true], {}, words)!.width, 8);
});

test('where the game shows layer 2 on BG1, layer 2 is in front, and the registers stay by layer', () => {
    const one = plane(8, 8, 1, { holes: [1] }), two = plane(8, 8, 2, { holes: [1, 2] });
    // Plain: layer 2 covers layer 1, which shows through its holes
    const out = mixed([one, two], [true, true], { swapped: true }, words);
    assert.deepEqual([pixel(out, 0), pixel(out, 2), pixel(out, 1)], [BLUE, RED, CLEAR]);
    assert.equal(describeBlend(blendOf({ swapped: true }), [true, true]), 'Layer 2 over Layer 1');
    assert.equal(describeBlend(blendOf({ swapped: true }), [true, false]), 'Single layer');
    // By layer: layer 1 alone on the main screen stays layer 1, though it is BG2 for the console
    const only = mixed([one, two], [true, true], { swapped: true, registers: { tm: 0x01, ts: 0, cgwsel: 0, cgadsub: 0 } }, words);
    assert.deepEqual([pixel(only, 0), pixel(only, 2)], [RED, RED]);
    // Layer 2 added to layer 1: math on layer 1 (bit 0), layer 2 on the sub screen (bit 1)
    const added = mixed([one, two], [true, true], { swapped: true, registers: { tm: 0x01, ts: 0x02, cgwsel: 0x02, cgadsub: 0x01 } }, words);
    assert.deepEqual(pixel(added, 0), [255, 0, 255, 255]);
    // One layer alone is not touched by it
    assert.deepEqual(pixel(mixed([one, two], [false, true], { swapped: true }, words), 0), BLUE);
});
