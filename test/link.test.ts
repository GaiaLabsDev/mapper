// Links to a scene (src/link.ts).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readLink, linkTo, sceneIds } from '../src/link.ts';

test('links name a game, a region and a scene by its place', () => {
    assert.deepEqual(readLink('#some-game/us/0c8000'), { game: 'some-game', region: 'us', scene: '0C8000' });
    assert.deepEqual(readLink('#some-game/us/0C8000.2'), { game: 'some-game', region: 'us', scene: '0C8000.2' });
    assert.deepEqual(readLink('#some-game/us'), { game: 'some-game', region: 'us' });
    for (const bad of ['', '#', '#game', '#game/us/xyz', '#game/us/1/2', '#ga me/us', '#game/us/1234567']) assert.equal(readLink(bad), undefined, bad);
    assert.equal(linkTo({ game: 'g', region: 'us', scene: '00ABCD' }), '#g/us/00ABCD');
    assert.equal(linkTo({ game: 'g', region: 'us' }), '#g/us');
    // A file alone, by its name in the map
    assert.deepEqual(readLink('#some-game/us/file/map_one.2'), { game: 'some-game', region: 'us', file: 'map_one.2' });
    assert.equal(linkTo({ game: 'g', region: 'us', file: 'map_one' }), '#g/us/file/map_one');
    for (const bad of ['#game/us/file', '#game/us/file/a/b', '#game/us/file/a b']) assert.equal(readLink(bad), undefined, bad);
    const at = (n: number) => ({ at: n, name: '', loads: [], display: { shifted: true } });
    assert.deepEqual(sceneIds([at(0xC8000), at(0xC8000), at(0x10), at(0xC8000)]), ['0C8000', '0C8000.2', '000010', '0C8000.3']);
});
