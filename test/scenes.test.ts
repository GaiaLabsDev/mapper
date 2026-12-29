// The scene contract as the mapper reads it (src/pending-kit/scenes.ts), on a made-up game. No ROM.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readScenes, runScripts, scenesOf, scenesWith, type GameScenes, type Load, type Step } from '../src/pending-kit/scenes.ts';
import { readLink, linkTo, sceneIds } from '../src/link.ts';

const load = (file: number, kind: Load['kind'] = 'tiles'): Load => ({ kind, file, from: 0, to: 16, dest: 0, layers: 0 });
const script = (at: number, ...steps: Step[]) => ({ at, name: `Scene ${at}`, steps });

test('a jump goes on behind its label in another script, and does not come back', () => {
    const scenes = runScripts([script(1, load(10), { kind: 'jump', id: 7 }, load(99)), script(2, load(20), { kind: 'label', id: 7 }, load(21))]);
    assert.deepEqual(scenes.map(s => s.loads.map(l => l.file)), [[10, 21], [20, 21]]);
    assert.deepEqual(scenes[0].display, { shifted: true });
});

test('a branch gives a scene for each way that loads other files, named with its flags', () => {
    const scenes = runScripts([script(1, load(10), { kind: 'branch', flag: 0x2A, id: 3 }, load(11)), script(2, { kind: 'label', id: 3 }, load(30))]);
    assert.deepEqual(scenes.map(s => [s.name, s.loads.map(l => l.file)]), [['Scene 1', [10, 11]], ['Scene 1, with flag $2A', [10, 30]], ['Scene 2', [30]]]);
    // Two ways with the same loads are one scene
    assert.equal(runScripts([script(1, { kind: 'branch', flag: 1, id: 3 }, load(30)), script(2, { kind: 'label', id: 3 }, load(30))]).filter(s => s.at === 1).length, 1);
});

test('a loop ends, a jump without a label ends the script, and one script gives at most 16 scenes', () => {
    assert.deepEqual(runScripts([script(1, { kind: 'label', id: 1 }, load(10), { kind: 'jump', id: 1 })]).map(s => s.loads.length), [2]);
    assert.deepEqual(runScripts([script(1, load(10), { kind: 'jump', id: 9 }, load(11))])[0].loads.map(l => l.file), [10]);
    // A set flag skips a load: six flags are 64 ways
    const many: Step[] = [];
    for (let f = 0; f < 6; f++) many.push({ kind: 'branch', flag: f, id: f }, load(100 + f), { kind: 'label', id: f });
    assert.equal(runScripts([script(1, ...many)]).length, 16);
});

test('the display of a scene is the last record its script names', () => {
    const read = (id: number) => ({ shifted: id === 2, registers: { tm: id, ts: 0, cgwsel: 0, cgadsub: 0 } });
    const [scene, plain] = runScripts([script(1, { kind: 'display', id: 2 }, load(10), { kind: 'display', id: 5 }), script(2, load(20))], read);
    assert.deepEqual(scene.display, { shifted: false, registers: { tm: 5, ts: 0, cgwsel: 0, cgadsub: 0 } });
    assert.deepEqual(plain.display, { shifted: true });
});

/** A made-up game: `put` loads a file, `go` and `here` are a jump and its label, `look` names a display record */
const game: GameScenes = {
    format: 1,
    step(entry: any) {
        const n = entry?.parts?.filter((p: any) => typeof p?.value === 'number').map((p: any) => p.value) ?? [], file = entry?.parts?.find((p: any) => typeof p?.location === 'number')?.location;
        if (entry?.name === 'put' && file !== undefined) return { kind: 'tiles', file, from: n[0] ?? 0, to: n[1] ?? 0, dest: 0, layers: 0 };
        if (entry?.name === 'go') return { kind: 'jump', id: n[0] };
        if (entry?.name === 'here') return { kind: 'label', id: n[0] };
        if (entry?.name === 'look') return { kind: 'display', id: n[0] };
    },
    setup(entry: any, lists) { if (entry?.name === 'kit') return { at: entry.location, name: 'Kit', loads: [{ kind: 'palette', file: lists.colors![entry.parts[0].value], from: 0, to: 16, dest: 128, layers: 0 }], display: { shifted: false } }; },
    lists: ['colors'],
    display: { table: 'looks', read: (rom, at, id) => ({ shifted: !!rom[at + id] }) },
};
const command = (name: string, ...parts: (number | { file: number })[]) => ({ name, parts: parts.map(p => typeof p === 'number' ? { value: p } : { location: p.file }) });
/** What an analysis of core gives, as far as the scenes need it */
const chunks = () => [
    { name: 'bank', location: 0, parts: [
        { label: 'looks', location: 0x40, objList: [] },
        { label: 'colors', location: 0x50, objList: [{ object: [{ location: 0x700 }, { location: 0x701 }] }] },
        { label: 'scene_table', location: 0x100, objList: [
            { location: 0x100, parts: [{ value: 3 }, [command('look', 1), command('put', 0, 16, { file: 0x900 }), command('other', 1), command('go', 4)]] },
            { location: 0x120, parts: [{ value: 9 }, [command('here', 4), command('put', 16, 32, { file: 0x901 })]] },
            { location: 0x130, string: 'a text', parts: [[command('put', 0, 1, { file: 0x999 })]] },
        ] },
        { label: 'kits', location: 0x200, objList: [{ object: [{ name: 'kit', location: 0x200, parts: [{ value: 1 }] }] }] },
    ] },
];

test('readScenes walks an analysis, names the scenes from the map, reads displays and collects setups', () => {
    const rom = new Uint8Array(0x100); rom[0x41] = 1;
    const scenes = readScenes(chunks(), game, id => id === 3 ? 'Harbor' : undefined, rom);
    assert.deepEqual(scenes, [
        { at: 0x100, name: 'Scene $03, Harbor', loads: [{ kind: 'tiles', file: 0x900, from: 0, to: 16, dest: 0, layers: 0 }, { kind: 'tiles', file: 0x901, from: 16, to: 32, dest: 0, layers: 0 }], display: { shifted: true } },
        { at: 0x120, name: 'Scene $09', loads: [{ kind: 'tiles', file: 0x901, from: 16, to: 32, dest: 0, layers: 0 }], display: { shifted: true } },
        { at: 0x200, name: 'Kit', loads: [{ kind: 'palette', file: 0x701, from: 0, to: 16, dest: 128, layers: 0 }], display: { shifted: false } },
    ]);
    rom[0x41] = 0;
    assert.equal(readScenes(chunks(), game, () => undefined, rom)[0].display.shifted, false);
});

test('readScenes without display and setup, and with a table the map does not have', () => {
    const plain = readScenes(chunks(), { format: 1, step: game.step }, () => undefined, new Uint8Array(0x100));
    assert.deepEqual(plain.map(s => [s.at, s.display]), [[0x100, { shifted: true }], [0x120, { shifted: true }]]);
    const lost = readScenes(chunks(), { ...game, display: { table: 'nowhere', read: () => { throw new Error('not asked'); } } }, () => undefined, new Uint8Array(0x100));
    assert.deepEqual(lost[0].display, { shifted: true });
    assert.deepEqual(readScenes([], game, () => undefined, new Uint8Array(4)), []);
});

test('the scenes export is an object or a function of the region', () => {
    assert.equal(scenesOf({ scenes: game }, 'us'), game);
    assert.equal(scenesOf({ scenes: (region: string) => ({ ...game, format: region === 'jp' ? 2 : 1 }) }, 'jp')?.format, 2);
    assert.equal(scenesOf({}, 'us'), undefined);
    assert.equal(scenesOf(undefined, 'us'), undefined);
    assert.equal(scenesOf({ scenes: 7 }, 'us'), undefined);
});

test('the scenes that load a file, those with the most kinds first', () => {
    const scenes = readScenes(chunks(), game, () => undefined, new Uint8Array(0x100));
    assert.deepEqual(scenesWith(scenes, 0x901).map(s => s.at), [0x100, 0x120]);
    assert.deepEqual(scenesWith(scenes, 0x5), []);
});

test('links name a game, a region and a scene by its place', () => {
    assert.deepEqual(readLink('#some-game/us/0c8000'), { game: 'some-game', region: 'us', scene: '0C8000' });
    assert.deepEqual(readLink('#some-game/us/0C8000.2'), { game: 'some-game', region: 'us', scene: '0C8000.2' });
    assert.deepEqual(readLink('#some-game/us'), { game: 'some-game', region: 'us' });
    for (const bad of ['', '#', '#game', '#game/us/xyz', '#game/us/1/2', '#ga me/us', '#game/us/1234567']) assert.equal(readLink(bad), undefined, bad);
    assert.equal(linkTo({ game: 'g', region: 'us', scene: '00ABCD' }), '#g/us/00ABCD');
    assert.equal(linkTo({ game: 'g', region: 'us' }), '#g/us');
    const at = (n: number) => ({ at: n, name: '', loads: [], display: { shifted: true } });
    assert.deepEqual(sceneIds([at(0xC8000), at(0xC8000), at(0x10), at(0xC8000)]), ['0C8000', '0C8000.2', '000010', '0C8000.3']);
});
