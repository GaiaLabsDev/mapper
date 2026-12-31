// Games that do not exist, for test/input/run.ts: it stands in for the game worker of the page (look-worker.js) and
// answers its jobs. `made-up` has two scenes; `made-up-files` has no scenes, only files with views, as a game whose
// map does not describe scenes yet; `made-up-bare` has neither. No ROM is read, and nothing here comes from one.
const W = 32, H = 32, TILES = 0x100, COLORS = 0x300, SHEET1 = 0x400, SHEET2 = 0x500, MAP1 = 0x600, MAP2 = 0x700, MAP3 = 0x800;

function tiles() {
    const pixels = new Uint8Array(128 * 32);
    // Every tile has its own two colors, and a corner that shows which way it is turned
    for (let t = 0; t < 64; t++) for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) pixels[((t >> 4) * 8 + y) * 128 + (t & 15) * 8 + x] = x < 4 && y < 2 ? (t + 7) % 15 + 1 : t % 15 + 1;
    return { format: 'indexed-image', width: 128, height: 32, bpp: 4, pixels, tile: { width: 8, height: 8, count: 64 } };
}
function colors() {
    const words = new Uint16Array(128), rgb = new Uint8Array(128 * 3);
    for (let i = 0; i < 128; i++) {
        const c = [i * 37 % 32, i * 11 % 32, (i * 5 + 9) % 32];
        words[i] = c[0] | c[1] << 5 | c[2] << 10;
        c.forEach((v, k) => { rgb[i * 3 + k] = v << 3 | v >> 2; });
    }
    return { format: 'palette', colors: words, rgb };
}
/** 32 metatiles of 2 x 2 cells, 8 in a row. Bit 9 of a cell is a mark of this game: every fifth cell blocks the way */
function sheet(shift) {
    const count = 16 * 8, cells = new Uint16Array(count), palettes = new Uint8Array(count);
    for (let i = 0; i < count; i++) { cells[i] = (i * 3 + shift) % 64 | (i % 5 ? 0 : 0x200); palettes[i] = (i >> 4) % 8; }
    return { format: 'tilemap', width: 16, height: 8, cell: { width: 8, height: 8 }, count, tiles: cells, palettes, flags: new Uint8Array(count) };
}
/** The metatile of a cell of the first map is (x * 5 + y * 3) % 32: the test knows this rule */
function map(of) {
    const cells = new Uint16Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) cells[y * W + x] = of(x, y);
    return { format: 'tilemap', width: W, height: H, cell: { width: 16, height: 16 }, count: W * H, tiles: cells };
}
/** A map whose cells name tiles, with a palette row and flips each: tile (x + y * 3) % 64 at (x, y), palette row y % 4 */
function screen() {
    const w = 16, h = 12, cells = new Uint16Array(w * h), palettes = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { cells[y * w + x] = (x + y * 3) % 64; palettes[y * w + x] = y % 4; }
    return { format: 'tilemap', width: w, height: h, cell: { width: 8, height: 8 }, count: w * h, tiles: cells, palettes, flags: new Uint8Array(w * h) };
}
/** A map of tiles whose format has no palette rows and no flips */
function plain() {
    const w = 8, h = 8, cells = new Uint16Array(w * h);
    for (let i = 0; i < w * h; i++) cells[i] = i % 64;
    return { format: 'tilemap', width: w, height: h, cell: { width: 8, height: 8 }, count: w * h, tiles: cells };
}
const KINDS = { Tiles: 'indexed-image', Colors: 'palette', Sheet: 'tilemap', Map: 'tilemap', Screen: 'tilemap', Plain: 'tilemap' };
const listed = make => Object.entries(make).map(([name, [at, type]]) => ({ name, type, at, format: KINDS[type], ...KINDS[type] === 'tilemap' && { cell: type === 'Map' ? 16 : 8 } }));
// The second game: files only. A file of its own that no other game has must work with no word of it in the page
const FILES_ONLY = {
    screen_title: [0x100, 'Screen', 'scr', screen], plain_board: [0x200, 'Plain', 'pln', plain], tiles_all: [0x300, 'Tiles', 'bin', tiles], colors_all: [0x400, 'Colors', 'pal', colors],
    room_one: [0x500, 'Map', 'map', () => map((x, y) => (x * 5 + y * 3) % 32)], set_rooms: [0x600, 'Sheet', 'set', () => sheet(0)],
};
let game = 'made-up';
const TOWN = {
    tiles_town: [TILES, 'Tiles', 'bin', tiles], colors_town: [COLORS, 'Colors', 'pal', colors], set_one: [SHEET1, 'Sheet', 'set', () => sheet(0)], set_two: [SHEET2, 'Sheet', 'set', () => sheet(17)],
    map_one: [MAP1, 'Map', 'map', () => map((x, y) => (x * 5 + y * 3) % 32)], map_two: [MAP2, 'Map', 'map', () => map((x, y) => 31 - (x + y) % 32)], map_cave: [MAP3, 'Map', 'map', () => map((x, y) => (x + y * 7) % 32)],
};
const load = (kind, file, to, layers) => ({ kind, file, from: 0, to, dest: 0, layers });
const shared = [load('palette', COLORS, 128, 0), load('tiles', TILES, 64, 0), load('blocks', SHEET1, 32, 1), load('blocks', SHEET2, 32, 2)];
const SCENES = [
    { at: 0x8000, name: 'Scene $01, Made-up Town', loads: [...shared, load('map', MAP1, 0, 1), load('map', MAP2, 0, 2)], display: { shifted: false } },
    { at: 0x8100, name: 'Scene $02, Made-up Cave', loads: [...shared, load('map', MAP3, 0, 1)], display: { shifted: false } },
];

// A file in its extracted form is the view as text here: enough to export one and bring it back
const pack = view => new TextEncoder().encode(JSON.stringify(view, (_, v) => ArrayBuffer.isView(v) ? { kind: v.constructor.name, of: [...v] } : v));
const unpack = bytes => JSON.parse(new TextDecoder().decode(bytes), (_, v) => v && v.kind === 'Uint8Array' ? Uint8Array.from(v.of) : v && v.kind === 'Uint16Array' ? Uint16Array.from(v.of) : v);
const MAKE = new Proxy({}, { get: (_, name) => (game === 'made-up-files' ? FILES_ONLY : game === 'made-up-bare' ? {} : TOWN)[name], ownKeys: () => Reflect.ownKeys(game === 'made-up-files' ? FILES_ONLY : game === 'made-up-bare' ? {} : TOWN), getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }) });
const named = file => { if (!MAKE[file]) throw new Error(`The map has no file called ${file}`); return MAKE[file]; };

const JOBS = {
    // The page hands over the ROM first: this game needs none
    start: data => { game = data.game; return true; },
    scan: () => game === 'made-up' ? { format: 1, reads: 1, scenes: SCENES, metatile: { tile: 0x1FF, marks: [{ name: 'block', mask: 0x200 }] }, groups: { 1: 'made_up_land', 2: 'made_up_land' }, files: listed(TOWN) }
        : { reads: 1, scenes: [], files: listed(game === 'made-up-files' ? FILES_ONLY : {}) },
    files: ({ scene }) => ({
        files: Object.entries(MAKE).filter(([, [at]]) => scene.loads.some(l => l.file === at)).map(([name, [at, type, extension, make]]) => [at, { name, type, view: make(), extension, save: true }]),
        skipped: [],
    }),
    encode: ({ file, view }) => ({ name: `${file}.${named(file)[2]}`, bytes: pack(view) }),
    read: ({ file, bytes }) => {
        let view;
        try { view = unpack(bytes); } catch { throw new Error('it is not a file of this made-up game'); }
        if (view?.format !== named(file)[3]().format) throw new Error('it is another kind of file');
        return view;
    },
    decode: ({ source }) => ({ view: named(source.file)[3]() }),
};
onmessage = ({ data: { id, job, data } }) => {
    try { postMessage({ id, result: JOBS[job](data) }); } catch (e) { postMessage({ id, error: e.message }); }
};
