// A game that does not exist, for test/input/run.ts: it stands in for the game worker of the page (look-worker.js) and
// answers its jobs with two made-up scenes. No ROM is read, and nothing here comes from one.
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
const MAKE = {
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
const named = file => { if (!MAKE[file]) throw new Error(`The map has no file called ${file}`); return MAKE[file]; };

const JOBS = {
    // The page hands over the ROM first: this game needs none
    start: () => true,
    scan: () => ({ format: 1, reads: 1, scenes: SCENES, metatile: { tile: 0x1FF, marks: [{ name: 'block', mask: 0x200 }] } }),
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
