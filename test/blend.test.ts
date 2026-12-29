// How two layers are mixed (src/pending-kit/blend.ts), on made-up registers and pictures.
import test from 'node:test';
import assert from 'node:assert/strict';
import { blendOf, describeBlend, mix, sizeOf, type Plane } from '../src/pending-kit/blend.ts';

/** A layer of one color; `holes` are pixels without one. 8 x 8 pixels are one tile */
function plane(width: number, height: number, rgb: [number, number, number], { holes = [] as number[], priority = false } = {}): Plane {
    const data = new Uint8ClampedArray(width * height * 4);
    for (let i = 0; i < width * height; i++) if (!holes.includes(i)) data.set([...rgb, 255], i * 4);
    return { picture: { width, height, data }, across: width / 8, priority: new Uint8Array(width / 8 * height / 8).fill(priority ? 1 : 0) };
}
const pixel = (p: { data: Uint8ClampedArray }, i: number) => [...p.data.subarray(i * 4, i * 4 + 4)];
const RED: [number, number, number] = [255, 0, 0], BLUE: [number, number, number] = [0, 0, 255], BLACK = [0, 0, 0] as const;

test('without registers, layer 1 covers layer 2', () => {
    const blend = blendOf({});
    assert.equal(blend.kind, 'overlay');
    assert.deepEqual([blend.main, blend.sub, blend.forced], [[true, true], [false, false], [false, false]]);
    const out = mix([plane(8, 8, RED, { holes: [1] }), plane(8, 8, BLUE, { holes: [1, 2] })], [true, true], blend, BLACK)!;
    assert.deepEqual(pixel(out, 0), [255, 0, 0, 255]);
    assert.deepEqual(pixel(out, 1), [0, 0, 0, 0]);
    assert.equal(describeBlend(blend, [true, true]), 'Layer 1 over layer 2');
    assert.equal(describeBlend(blend, [true, false]), 'One layer');
});

test('a tile of layer 2 with priority is above layer 1 without it, unless priority is forced on layer 1', () => {
    const planes = [plane(8, 8, RED), plane(8, 8, BLUE, { priority: true })] as const;
    assert.deepEqual(pixel(mix(planes, [true, true], blendOf({}), BLACK)!, 0), [0, 0, 255, 255]);
    assert.deepEqual(pixel(mix(planes, [true, true], blendOf({ forced: [true, false] }), BLACK)!, 0), [255, 0, 0, 255]);
    assert.deepEqual(pixel(mix([plane(8, 8, RED), plane(8, 8, BLUE)], [true, true], blendOf({ forced: [false, true] }), BLACK)!, 0), [0, 0, 255, 255]);
});

test('the sub screen is added, halved or subtracted where the layer of the main screen has color math', () => {
    const planes = [plane(8, 8, [255, 0, 0], { holes: [1] }), plane(8, 8, [255, 0, 255])] as const;
    // Layer 1 on the main screen with math, layer 2 on the sub screen
    const add = blendOf({ registers: { tm: 1, ts: 2, cgwsel: 2, cgadsub: 0x01 } });
    assert.equal(add.kind, 'additive');
    assert.deepEqual(pixel(mix(planes, [true, true], add, BLACK)!, 0), [255, 0, 255, 255]);
    // Where layer 1 has no pixel, the backdrop shows: no math on it, so nothing is drawn
    assert.deepEqual(pixel(mix(planes, [true, true], add, BLACK)!, 1), [0, 0, 0, 0]);
    const half = blendOf({ registers: { tm: 1, ts: 2, cgwsel: 2, cgadsub: 0x41 } });
    assert.equal(half.kind, 'average');
    assert.deepEqual(pixel(mix(planes, [true, true], half, BLACK)!, 0), [255, 0, 123, 255]);
    const sub = blendOf({ registers: { tm: 1, ts: 2, cgwsel: 2, cgadsub: 0x81 } });
    assert.equal(sub.kind, 'subtractive');
    assert.deepEqual(pixel(mix(planes, [true, true], sub, BLACK)!, 0), [0, 0, 0, 255]);
    // Math on the backdrop takes the sub screen where the main screen is empty
    const back = blendOf({ registers: { tm: 1, ts: 2, cgwsel: 2, cgadsub: 0x20 } });
    assert.deepEqual(pixel(mix(planes, [true, true], back, [0, 255, 0])!, 1), [255, 255, 255, 255]);
    assert.deepEqual(pixel(mix(planes, [true, true], back, [0, 255, 0])!, 0), [255, 0, 0, 255]);
});

test('math with the fixed color or inside the window is named and not drawn', () => {
    const fixed = blendOf({ registers: { tm: 3, ts: 0, cgwsel: 0, cgadsub: 0x01 } });
    assert.deepEqual([fixed.kind, fixed.fixedColorMath], ['overlay', true]);
    assert.match(describeBlend(fixed, [true, true]), /fixed color is not shown/);
    const gated = blendOf({ registers: { tm: 1, ts: 2, cgwsel: 0x12, cgadsub: 0x01 } });
    assert.deepEqual([gated.kind, gated.windowGatedMath], ['overlay', true]);
    assert.match(describeBlend(blendOf({ registers: { tm: 1, ts: 0, cgwsel: 0, cgadsub: 0 } }), [true, true]), /does not turn on layer 2/);
});

test('one layer alone is shown as it is, layer 2 repeats under a larger layer 1, and nothing shown gives nothing', () => {
    const one = plane(8, 8, RED), two = plane(8, 8, BLUE), wide = plane(16, 8, RED, { holes: [9] });
    const off = blendOf({ registers: { tm: 0, ts: 0, cgwsel: 0, cgadsub: 0 } });
    assert.deepEqual(pixel(mix([one, two], [false, true], off, BLACK)!, 0), [0, 0, 255, 255]);
    assert.deepEqual(sizeOf([wide, two], [true, true]), { width: 16, height: 8 });
    assert.deepEqual(pixel(mix([wide, two], [true, true], blendOf({}), BLACK)!, 9), [0, 0, 255, 255]);
    assert.equal(mix([one, two], [false, false], blendOf({}), BLACK), undefined);
    assert.equal(mix([undefined, undefined], [true, true], blendOf({}), BLACK), undefined);
    assert.deepEqual(sizeOf([undefined, two], [true, true]), { width: 8, height: 8 });
});
