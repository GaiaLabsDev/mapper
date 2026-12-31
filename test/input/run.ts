// The editor under real input: a browser is started, the built page is opened with a game that does not exist
// (made-up-worker.js), and every step is a press, a move, a wheel turn or a key that goes through the browser's own
// input handling, never an event made in the page. What is checked is what a visitor sees: the status line, the
// properties, the buttons, the pictures. Run it after a build: npm run test:input
// The browser is Playwright's own, or the one that MAPPER_BROWSER names (a path to Chrome or Edge); MAPPER_HEADED=1 shows it.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join, normalize } from 'node:path';
import { chromium, type Browser } from 'playwright';

const dist = join(import.meta.dirname, '../../dist'), TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.png': 'image/png', '.ico': 'image/x-icon' };
if (!existsSync(join(dist, 'main.js'))) { console.error('There is no build to test: run npm run build first'); process.exit(1); }

// A "ROM" of made-up bytes: the page only takes its SHA-1 from it
const rom = Buffer.from(Uint8Array.from({ length: 0x8000 }, (_, i) => i * 7 + (i >> 8) & 255)), sha1 = createHash('sha1').update(rom).digest('hex');
// Two more: a game whose map has files with views and no scenes, and one whose map has neither. And a ROM that no map knows
const romOf = (seed: number) => { const bytes = Buffer.from(Uint8Array.from({ length: 0x8000 }, (_, i) => i * seed + (i >> 7) & 255)); return { bytes, sha1: createHash('sha1').update(bytes).digest('hex') }; };
const filesRom = romOf(11), bareRom = romOf(13), strangeRom = romOf(17);
const maps = JSON.stringify({ stamp: 'made-up', maps: [{ game: 'made-up', region: 'us', title: 'Made-up Game', sha1, code: true },
    { game: 'made-up-files', region: 'us', title: 'Made-up Files', sha1: filesRom.sha1, code: false }, { game: 'made-up-bare', region: 'us', title: 'Made-up Bare', sha1: bareRom.sha1, code: false }] });
const server = createServer((request, response) => {
    const path = normalize(decodeURIComponent(new URL(request.url!, 'http://x').pathname).replace(/^\/mapper/, '')).replace(/^(\.\.[\\/])+/, '');
    if (path.replaceAll('\\', '/') === '/maps/index.json') return void response.writeHead(200, { 'content-type': TYPES['.json'] }).end(maps);
    let file = path.replaceAll('\\', '/') === '/look-worker.js' ? join(import.meta.dirname, 'made-up-worker.js') : join(dist, path);
    if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
    if (!existsSync(file)) return void response.writeHead(404).end('Not found');
    response.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' }).end(readFileSync(file));
});
await new Promise<void>(done => server.listen(0, '127.0.0.1', done));
const address = `http://127.0.0.1:${(server.address() as AddressInfo).port}/mapper/`;

// Playwright's own browser where it is installed (npx playwright install chromium), else the Chrome or Edge of this computer
const headless = !process.env.MAPPER_HEADED, tries = process.env.MAPPER_BROWSER ? [{ executablePath: process.env.MAPPER_BROWSER }] : [{}, { channel: 'chrome' }, { channel: 'msedge' }];
let browser: Browser | undefined;
for (const how of tries) { try { browser = await chromium.launch({ headless, ...how }); break; } catch { /* the next one */ } }
if (!browser) { console.error('No browser to test with: run npx playwright install chromium, or name one in MAPPER_BROWSER'); process.exit(1); }
const context = await browser.newContext({ viewport: { width: 1400, height: 900 }, acceptDownloads: true });
const page = await context.newPage(), errors: string[] = [], saved: string[] = [];
page.on('pageerror', e => errors.push(e.message));
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
page.on('download', d => saved.push(d.suggestedFilename()));
// Without a save dialog a file goes to the downloads, where the test sees its name
await page.addInitScript(() => { delete (window as { showSaveFilePicker?: unknown }).showSaveFilePicker; });

let failed = 0, passed = 0;
function check(what: string, ok: boolean, detail = '') {
    if (ok) passed++; else { failed++; console.error(`FAILED  ${what}${detail ? `: ${detail}` : ''}`); }
}
const text = (id: string) => page.evaluate(i => document.getElementById(i)!.textContent ?? '', id);
const info = () => text('status-info');
const has = (id: string, name: string) => page.evaluate(([i, n]) => document.getElementById(i)!.classList.contains(n), [id, name]);
const disabled = (id: string) => page.evaluate(i => (document.getElementById(i) as HTMLButtonElement).disabled, id);
const checked = (id: string) => page.evaluate(i => (document.getElementById(i) as HTMLInputElement).checked, id);
const focused = () => page.evaluate(() => document.activeElement?.id || document.activeElement?.tagName || '');
const box = async (id: string) => (await page.locator(`#${id}`).boundingBox())!;
const settle = () => page.evaluate(() => new Promise<void>(done => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
/** The picture of a canvas, to see whether a step changed it */
const look = (id: string) => page.evaluate(i => { const c = document.getElementById(i) as HTMLCanvasElement; return c.width && c.height ? c.toDataURL() : ''; }, id);
/** The cell of the map under a point, as the status line names it; undefined outside the map */
async function cellAt(x: number, y: number): Promise<{ x: number; y: number } | undefined> {
    await page.mouse.move(x, y);
    const m = /^Map \((\d+), (\d+)\)/.exec(await text('status-coords'));
    return m ? { x: Number(m[1]), y: Number(m[2]) } : undefined;
}
/** The rule of the made-up map of layer 1 */
const first = (c: { x: number; y: number }) => (c.x * 5 + c.y * 3) % 32;
const picked = async () => { const m = /^Picked metatile (\d+) quad ([0-3])$/.exec(await info()); return m ? Number(m[1]) : -1; };
const away = () => page.mouse.move(700, 893);
const right = { button: 'right' as const };

try {
    await page.goto(address);
    await page.setInputFiles('#file', { name: 'made-up.sfc', mimeType: 'application/octet-stream', buffer: rom });
    await page.waitForSelector('body.editing', { timeout: 8000 }).catch(async () => { throw new Error('the ROM did not open: ' + await text('message') + ' ' + errors.join(' | ')); });
    check('a ROM opens the editor with no scene', (await info()) === 'Loaded Made-up Game' && await disabled('btn-undo') && await disabled('btn-export-image'), await info());
    check('the scenes are listed as #number name', (await page.locator('#scene-selector option').allTextContents()).slice(0, 3).join('|') === '-- Select Scene --|#001 Made-up Town|#002 Made-up Cave');
    check('… in the group that the map puts them in, and behind them the files by their type', (await page.locator('#scene-selector optgroup').evaluateAll(g => g.map(o => `${(o as HTMLOptGroupElement).label}:${o.children.length}`))).join('|') === 'Made Up Land:2|Files: Tiles:1|Files: Colors:1|Files: Sheet:2|Files: Map:3');
    await page.selectOption('#scene-selector', { label: '#001 Made-up Town' });
    await page.waitForFunction(() => document.getElementById('status-info')!.textContent!.startsWith('Loaded: '));
    check('a scene loads, layer 1 edited', (await info()).startsWith('Loaded: Made-up Town (ID 1)') && (await text('btn-layer')).startsWith('Layer 1'), await info());

    // ---- The map: the right button ----
    const main = await box('main-canvas'), cx = main.x + main.width / 2, cy = main.y + main.height / 2;
    const at = (dx: number, dy: number) => [cx + dx, cy + dy] as const;
    const A = at(-170, -130), B = at(60, 40), C = at(215, -140), D = at(-60, 120);
    const cells = { A: (await cellAt(...A))!, B: (await cellAt(...B))!, C: (await cellAt(...C))!, D: (await cellAt(...D))! };
    check('the pointer over the map names its cell', Object.values(cells).every(Boolean) && new Set(Object.values(cells).map(first)).size === 4, JSON.stringify(cells));
    let before = await look('tileset-picker-canvas');
    await page.mouse.click(...A, right);
    check('a right click takes the metatile under it', await picked() === first(cells.A), `${await info()}, wanted ${first(cells.A)}`);
    check('… and the picker marks it, the properties show its part', (await look('tileset-picker-canvas')) !== before && /^\$[0-9A-F]{3}$/.test(await text('prop-tile-index')) && /^\d$/.test(await text('prop-palette-index')), `${await text('prop-tile-index')} ${await text('prop-palette-index')}`);
    check('a click on the map leaves the keyboard on the page', (await focused()) === 'BODY', await focused());
    await page.mouse.move(...B); await page.mouse.down(right); await page.mouse.move(B[0] + 3, B[1] + 2); await page.mouse.up(right);
    check('a right press that moves 3 px is still a click', await picked() === first(cells.B) && !await has('btn-pattern', 'active'), await info());

    // The button goes up where the page cannot see it: the browser only tells the page that the pointer moved, with no button held
    const raw = await context.newCDPSession(page);
    await raw.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: C[0], y: C[1], buttons: 0 });
    await raw.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: C[0], y: C[1], button: 'right', buttons: 2, clickCount: 1 });
    await raw.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: C[0] + 1, y: C[1], buttons: 0 });
    check('a right click whose release never reaches the page still takes the metatile', await picked() === first(cells.C), `${await info()}, wanted ${first(cells.C)}`);
    await raw.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: C[0] + 1, y: C[1], button: 'right', buttons: 0, clickCount: 1 });
    check('… and the late release takes nothing twice', await picked() === first(cells.C) && await disabled('btn-undo'));

    // ---- The map: Ctrl ----
    await page.keyboard.down('Control');
    await page.mouse.move(...D); await page.mouse.down();
    check('Ctrl and a left press take the metatile', await picked() === first(cells.D), await info());
    await page.mouse.move(...A, { steps: 5 });
    check('… and go on taking while the pointer is dragged', await picked() === first(cells.A), await info());
    await page.mouse.up(); await page.keyboard.up('Control');
    check('… and paint nothing', await disabled('btn-undo'));

    // ---- The map: painting ----
    await page.mouse.click(...A, right);
    before = await look('main-canvas');
    await page.mouse.click(...B); await away(); await settle();
    check('a left click paints the selected metatile', !await disabled('btn-undo') && (await look('main-canvas')) !== before);
    await page.mouse.click(...B, right);
    check('… into the cell under the pointer', await picked() === first(cells.A), await info());
    await page.keyboard.press('Control+z');
    check('Ctrl+Z takes it back', (await info()).startsWith('Undo: ') && await disabled('btn-undo') && !await disabled('btn-redo'), await info());
    await page.mouse.click(...B, right);
    check('… and the cell is as before', await picked() === first(cells.B), await info());
    await page.keyboard.press('Control+y');
    check('Ctrl+Y does it again', (await info()).startsWith('Redo: ') && !await disabled('btn-undo') && await disabled('btn-redo'), await info());
    await page.keyboard.press('Control+z'); await page.keyboard.press('Control+Shift+z');
    check('Ctrl+Shift+Z does it again too', (await info()).startsWith('Redo: ') && await disabled('btn-redo'), await info());
    await page.click('#btn-undo');
    check('the undo button takes it back', await disabled('btn-undo') && !await disabled('btn-redo'));

    await page.mouse.click(...A, right);
    await page.mouse.move(...B); await page.mouse.down(); await page.mouse.move(...at(100, 80), { steps: 5 });
    check('a left drag changes nothing before the button is let go', await disabled('btn-undo'));
    await page.mouse.up(); await away();
    check('… and is one step when it is', !await disabled('btn-undo'));
    const corner = (await cellAt(...at(100, 80)))!;
    await page.mouse.click(...at(100, 80), right);
    check('… that fills the rectangle to its far corner', await picked() === first(cells.A) && (corner.x > cells.B.x || corner.y > cells.B.y), await info());
    await page.keyboard.press('Control+z');
    check('… and one Ctrl+Z takes all of it back', await disabled('btn-undo'));
    await page.mouse.click(...at(100, 80), right);
    check('… cell for cell', await picked() === first(corner), await info());

    await page.mouse.click(...A, right);
    await page.mouse.move(...D); await page.mouse.down(); await page.mouse.move(main.x + 200, main.y - 30, { steps: 5 }); await page.mouse.up();
    check('a drag let go outside the canvas is finished there', !await disabled('btn-undo'));
    await page.mouse.move(...C, { steps: 3 }); await page.mouse.move(...D, { steps: 3 });
    await page.keyboard.press('Control+z');
    check('… and the pointer coming back paints no more', await disabled('btn-undo'));

    // ---- The map: a pattern ----
    await page.mouse.move(...A); await page.mouse.down(right); await page.mouse.move(A[0] + 70, A[1] + 45, { steps: 5 });
    check('a right drag does not take a metatile while it goes', !/^Picked metatile/.test(await info()) || await picked() === first(cells.A));
    await page.mouse.up(right);
    const size = /^Pattern selected: (\d+)\u00d7(\d+) tiles$/.exec(await info());
    check('a right drag over several cells selects them as a pattern', !!size && Number(size[1]) * Number(size[2]) > 1 && await has('btn-pattern', 'active') && await has('main-canvas', 'pattern-stamp'), await info());
    await page.mouse.click(...D); await away();
    check('a left click stamps the pattern, as one step', !await disabled('btn-undo'));
    await page.mouse.click(...D, right);
    check('… whose first cell is the first one that was selected', await picked() === first(cells.A), await info());
    check('a right click ends the pattern', !await has('btn-pattern', 'active') && !await has('main-canvas', 'pattern-stamp'));
    await page.keyboard.press('Control+z');
    check('the stamp is taken back by one Ctrl+Z', (await info()).startsWith('Undo: Stamp') && await disabled('btn-undo'), await info());
    await page.click('#btn-pattern');
    check('the pattern button turns the mode on', (await info()) === 'Pattern mode ON \u2014 select a region' && await has('btn-pattern', 'active'), await info());
    await page.mouse.move(...B); await page.mouse.down(); await page.mouse.move(B[0] + 60, B[1] + 40, { steps: 4 }); await page.mouse.up();
    check('… in which a left drag selects', /^Pattern selected: /.test(await info()) && await disabled('btn-undo'), await info());
    await page.click('#btn-pattern');
    check('… and off again', (await info()) === 'Pattern mode OFF' && !await has('btn-pattern', 'active'), await info());

    // ---- The map: the view ----
    const spot = (await cellAt(...B))!, far = (await cellAt(B[0] + 200, B[1]))!;
    await page.mouse.move(...B); await page.mouse.wheel(0, -100); await page.mouse.wheel(0, -100); await settle();
    const near = (await cellAt(B[0] + 200, B[1]))!, same = (await cellAt(...B))!;
    check('the wheel zooms in around the pointer', same.x === spot.x && same.y === spot.y && near.x - spot.x < far.x - spot.x, `${JSON.stringify([spot, same, far, near])}`);
    await page.keyboard.down('Shift'); await page.mouse.move(...B); await page.mouse.down(); await page.mouse.move(B[0] + 90, B[1] + 50, { steps: 4 }); await page.mouse.up(); await page.keyboard.up('Shift');
    const moved = (await cellAt(B[0] + 90, B[1] + 50))!;
    check('Shift and a left drag move the view and paint nothing', moved.x === spot.x && moved.y === spot.y && await disabled('btn-undo'), JSON.stringify(moved));
    await page.mouse.move(B[0] + 90, B[1] + 50); await page.mouse.down({ button: 'middle' }); await page.mouse.move(...B, { steps: 4 }); await page.mouse.up({ button: 'middle' });
    const back = (await cellAt(...B))!;
    check('the middle button moves the view too', back.x === spot.x && back.y === spot.y && await disabled('btn-undo'), JSON.stringify(back));
    await page.mouse.wheel(0, 100); await page.mouse.wheel(0, 100); await settle();

    // ---- The picker ----
    const picker = await box('tileset-picker-canvas'), step = picker.width / 8;
    const held = await focused();
    await page.mouse.click(picker.x + 3.75 * step, picker.y + 1.75 * step);
    check('a left click in the picker selects a metatile and its part', (await info()) === 'Picked metatile 11 quad 3', await info());
    check('… and leaves the keyboard where it was', (await focused()) === held, await focused());
    await page.mouse.move(picker.x + 0.5 * step, picker.y + 2.5 * step); await page.mouse.down(); await page.mouse.move(picker.x + 5.25 * step, picker.y + 0.25 * step, { steps: 4 });
    check('… and while the button is held, it takes what the pointer passes', (await info()) === 'Picked metatile 5 quad 0', await info());
    await page.mouse.up();
    await page.mouse.click(picker.x + 2.25 * step, picker.y + 3.75 * step, right);
    check('a right click in the picker selects too', (await info()) === 'Picked metatile 26 quad 2', await info());
    await page.mouse.move(picker.x + 1.5 * step, picker.y + 0.5 * step); await page.mouse.down(right); await page.mouse.move(picker.x + 2.5 * step, picker.y + 1.5 * step, { steps: 4 }); await page.mouse.up(right);
    check('a right drag in the picker selects metatiles as a pattern', (await info()) === 'Pattern selected from tileset: 2\u00d72 metatiles' && await has('btn-pattern', 'active'), await info());
    await page.mouse.click(...D); await page.mouse.click(...D, right);
    check('… which the map takes, first metatile first', await picked() === 1, await info());
    await page.keyboard.press('Control+z');

    // ---- Tiles, colors, properties ----
    await page.mouse.click(picker.x + 3.75 * step, picker.y + 1.75 * step);
    const gfx = await box('gfx-canvas'), tile = gfx.width / 16;
    before = await look('main-canvas');
    await page.mouse.click(gfx.x + 6.5 * tile, gfx.y + 3.5 * tile); await away(); await settle();
    check('a click on a tile gives it to the selected part', (await text('prop-tile-index')) === '$036' && !await disabled('btn-undo') && (await look('main-canvas')) !== before, await text('prop-tile-index'));
    const palette = await box('palette-canvas');
    await page.mouse.click(palette.x + 40, palette.y + palette.height * 3.5 / 8); await away();
    check('a click on a row of colors gives it to the selected part', (await text('prop-palette-index')) === '3', await text('prop-palette-index'));
    await page.keyboard.press('Alt+h');
    check('Alt+H turns the part', await checked('prop-hflip'));
    const mark = page.locator('#prop-marks input'), was = await mark.isChecked();
    await page.keyboard.press('Alt+b');
    check('Alt+B sets the mark of the game', await mark.isChecked() !== was);
    await page.keyboard.press('Control+z');
    await page.keyboard.press('Control+z');
    check('… and Ctrl+Z turns it back', !await checked('prop-hflip') && (await info()).startsWith('Undo: '), await info());
    await page.click('#prop-vflip');
    check('a click on a property changes it', await checked('prop-vflip'));
    await page.keyboard.press('Alt+p');
    check('Alt and a letter do nothing while a field of the page has the keyboard', !await checked('prop-priority'));
    for (let i = 0; i < 3; i++) await page.keyboard.press('Control+z');
    check('every change of a part is its own step', await disabled('btn-undo') && (await text('prop-tile-index')) !== '$036', await text('prop-tile-index'));
    await page.evaluate(() => (document.activeElement as HTMLElement).blur());

    // ---- Buttons and the lists under them ----
    before = await look('main-canvas');
    await page.click('#btn-grid'); await away(); await settle();
    check('the grid button draws the grid', await has('btn-grid', 'active') && (await look('main-canvas')) !== before);
    await page.click('#btn-grid');
    await page.click('#btn-block-view'); await away(); await settle();
    check('the block view button shows the blocks', await has('btn-block-view', 'active') && (await look('main-canvas')) !== before);
    await page.click('#btn-block-view'); await away(); await settle();
    check('… and both off give the first picture again', (await look('main-canvas')) === before);

    await page.click('#btn-layer');
    check('the layer button opens the list of files', await has('asset-dropdown', 'open') && await page.locator('#asset-dropdown .asset-entry').count() === 6);
    await page.keyboard.press('Escape');
    check('Escape leaves the list of files open', await has('asset-dropdown', 'open'));
    await page.locator('#asset-dropdown .vis-btn').nth(1).click();
    check('the eye of a layer hides it and the list stays open', await has('asset-dropdown', 'open') && await page.locator('#asset-dropdown .vis-btn').nth(0).isDisabled());
    await page.locator('#asset-dropdown .vis-btn').nth(1).click();
    await page.locator('#asset-dropdown .edit-btn').nth(1).click();
    check('the pencil of a layer edits it and closes the list', !await has('asset-dropdown', 'open') && (await text('btn-layer')).startsWith('Layer 2') && (await info()).startsWith('Editing layer 2 tilemap'), await info());
    await page.mouse.click(...A, right);
    check('a right click then takes from layer 2', await picked() === 31 - (cells.A.x + cells.A.y) % 32, await info());
    await page.click('#btn-layer'); await page.locator('#asset-dropdown .edit-btn').nth(0).click();
    await page.click('#btn-layer'); await page.mouse.click(700, 893);
    check('a click elsewhere closes the list of files', !await has('asset-dropdown', 'open'));

    await page.click('#btn-layer');
    await page.locator('#asset-dropdown .asset-entry', { hasText: 'map_one' }).locator('.export-btn').click();
    await page.waitForFunction(() => /^(Exported|No save dialog)/.test(document.getElementById('status-info')!.textContent!));
    for (let i = 0; i < 50 && saved.at(-1) !== 'map_one.map'; i++) await page.waitForTimeout(100);
    check('the export of a file is named after it', saved.at(-1) === 'map_one.map', saved.join());
    await page.click('#btn-export-image');
    await page.waitForFunction(() => /Made-up Town\.png/.test(document.getElementById('status-info')!.textContent!));
    for (let i = 0; i < 50 && saved.at(-1) !== 'Made-up Town.png'; i++) await page.waitForTimeout(100);
    check('the picture of the map is named after the scene', saved.at(-1) === 'Made-up Town.png', saved.join());
    await page.mouse.click(700, 893);

    await page.click('#btn-resize');
    check('the resize button opens its panel with the size in blocks', await has('resize-dropdown', 'open') && await page.inputValue('#resize-width') === '2' && await page.inputValue('#resize-height') === '2' && (await text('resize-info')) === '2\u00d72 = 4 blocks', await text('resize-info'));
    await page.fill('#resize-width', '0');
    check('… which refuses a size of nothing', await disabled('resize-confirm') && (await text('resize-info')) === 'Width and height must be at least 1');
    await page.keyboard.press('Escape');
    check('Escape closes it', !await has('resize-dropdown', 'open'));
    await page.click('#btn-resize'); await page.fill('#resize-width', '3'); await page.click('#resize-confirm');
    check('a new size is one step', (await info()) === 'Resized tilemap to 3\u00d72' && !await has('resize-dropdown', 'open') && !await disabled('btn-undo'), await info());
    const wide = (await cellAt(...at(120, 0)))!;
    await page.mouse.click(...at(120, 0), right);
    check('… and the default anchor keeps the right edge: what was there moved right by a block', wide.x >= 16 && await picked() === first({ x: wide.x - 16, y: wide.y }), `${JSON.stringify(wide)} ${await info()}`);
    await page.keyboard.press('Control+z');
    check('… that Ctrl+Z takes back', (await info()) === 'Undo: Resize to 3\u00d72' && await disabled('btn-undo'), await info());
    await page.click('#btn-nudge'); await page.click('.nudge-arrow[data-dir=right]');
    check('a nudge moves the map by one cell, around the edge', (await info()) === 'Nudged right by 1 (wrap)' && await has('nudge-dropdown', 'open'), await info());
    await page.mouse.click(700, 893);
    const nudgedTo = (await cellAt(...A))!;
    await page.mouse.click(...A, right);
    check('… cell for cell', await picked() === first({ x: (nudgedTo.x + 31) % 32, y: nudgedTo.y }), await info());
    await page.keyboard.press('Control+z');

    // ---- Another scene ----
    await page.mouse.click(picker.x + 3.75 * step, picker.y + 1.75 * step);
    await page.mouse.click(...B);
    await page.selectOption('#scene-selector', { label: '#002 Made-up Cave' });
    await page.waitForFunction(() => document.getElementById('status-info')!.textContent!.startsWith('Loaded: Made-up Cave'));
    check('another scene starts with an empty history, layer 1, no pattern', await disabled('btn-undo') && await disabled('btn-redo') && (await text('btn-layer')).startsWith('Layer 1') && !await has('btn-pattern', 'active'));
    const cave = (await cellAt(...A))!;
    await page.mouse.click(...A, right);
    check('its first right click takes a metatile of its own map', await picked() === (cave.x + cave.y * 7) % 32, await info());

    // ---- A file alone, in a game that has scenes: the same file, with its changes ----
    await page.mouse.click(picker.x + 2.25 * step, picker.y + 0.25 * step);
    await page.mouse.click(...A);
    await page.selectOption('#scene-selector', { label: 'map_cave' });
    await page.waitForFunction(() => document.getElementById('status-info')!.textContent!.startsWith('Loaded: map_cave'));
    check('a file of a game with scenes opens alone, as numbers until something is chosen', /^Loaded: map_cave \u2014 Map, 32\u00d732 cells of 16 pixels; drawn as numbers \u2014 choose a tileset, a bitmap, a palette to draw it with in the Layer list$/.test(await info()), await info());
    const caveFile = (await cellAt(...A))!;
    await page.mouse.click(...A, right);
    check('… and is the file that the scene changed', cave.x === caveFile.x && cave.y === caveFile.y && await picked() === 2, `${JSON.stringify(cave)} ${JSON.stringify(caveFile)} ${await info()}`);
    check('the link names the file', new URL(page.url()).hash === '#made-up/us/file/map_cave', page.url());

    // ---- A game without scenes: its files one at a time ----
    const openRom = async (name: string, buffer: Buffer) => { await page.click('#btn-rom'); await page.click('#rom-home'); await page.setInputFiles('#file', { name, mimeType: 'application/octet-stream', buffer }); };
    const loaded = (name: string) => page.waitForFunction(n => document.getElementById('status-info')!.textContent!.startsWith(`Loaded: ${n}`) && document.getElementById('editor')!.getAttribute('aria-busy') === 'false', name);
    const choose = async (role: string, value: string, name: string) => { if (!await has('asset-dropdown', 'open')) await page.click('#btn-layer'); await page.evaluate(() => { document.getElementById('status-info')!.textContent = ''; }); await page.selectOption(`#asset-dropdown select[data-role=${role}]`, value); await loaded(name); };
    const pickedTile = async () => { const m = /^Picked tile \$([0-9A-F]{3})$/.exec(await info()); return m ? parseInt(m[1], 16) : -1; };
    await openRom('made-up-files.sfc', filesRom.bytes);
    await page.waitForFunction(() => document.getElementById('status-info')!.textContent!.startsWith('Loaded Made-up Files'), null, { timeout: 8000 });
    check('a game whose map describes no scenes opens the editor with its files', (await info()) === 'Loaded Made-up Files \u2014 its map does not describe scenes yet: 6 file(s) can be opened one at a time', await info());
    check('… listed by their type, in the game\'s own words', (await page.locator('#scene-selector option').first().textContent()) === '-- Select File --' && (await page.locator('#scene-selector optgroup').evaluateAll(g => g.map(o => (o as HTMLOptGroupElement).label))).join('|') === 'Files: Screen|Files: Plain|Files: Tiles|Files: Colors|Files: Map|Files: Sheet');
    await page.selectOption('#scene-selector', { label: 'screen_title' }); await loaded('screen_title');
    check('a map whose cells name tiles opens with cells of 8 pixels', (await info()) === 'Loaded: screen_title \u2014 Screen, 16\u00d712 cells of 8 pixels; drawn as numbers \u2014 choose a bitmap, a palette to draw it with in the Layer list', await info());
    const screenTile = (c: { x: number; y: number }) => (c.x + c.y * 3) % 64;
    const main2 = await box('main-canvas'), mid = [main2.x + main2.width / 2, main2.y + main2.height / 2] as const, P = [mid[0] - 90, mid[1] - 60] as const, Q = [mid[0] + 70, mid[1] + 50] as const;
    const p = (await cellAt(...P))!, q = (await cellAt(...Q))!;
    check('the status line names the cell and its tile', !!p && (await text('status-coords')) === `Map (${q.x}, ${q.y}) Tile: $${screenTile(q).toString(16).toUpperCase().padStart(3, '0')}`, await text('status-coords'));
    await page.mouse.click(...P, right);
    check('a right click takes the tile of a cell, with its palette row', await pickedTile() === screenTile(p) && (await text('prop-palette-index')) === String(p.y % 4) && (await text('prop-tile-index')) === `$${screenTile(p).toString(16).toUpperCase().padStart(3, '0')}`, `${await info()} ${await text('prop-palette-index')}`);
    check('… and the flips are those of what is stamped: off', !await disabled('prop-hflip') && !await checked('prop-hflip') && await disabled('btn-block-view'));
    const numbers = await look('main-canvas'), tilePicker = await box('tileset-picker-canvas'), tstep = tilePicker.width / 16;
    await page.mouse.click(tilePicker.x + 5.5 * tstep, tilePicker.y + 2.5 * tstep);
    check('the picker offers tiles, 16 in a row', await pickedTile() === 37, await info());
    await page.click('#prop-hflip');
    await page.mouse.click(...Q);
    await page.mouse.click(...P, right);
    check('(another cell is taken: no flip)', !await checked('prop-hflip'));
    await page.mouse.click(...Q, right);
    check('a click stamps the tile with the flips that are set', await pickedTile() === 37 && await checked('prop-hflip') && !await disabled('btn-undo') && (await look('main-canvas')) !== numbers, await info());
    await page.keyboard.press('Control+z'); await page.mouse.click(...Q, right);
    check('… that Ctrl+Z takes back, flips and all', await pickedTile() === screenTile(q) && !await checked('prop-hflip'), await info());
    await page.keyboard.press('Control+y'); await away();
    // What it is drawn with
    await choose('tiles', 'tiles_all', 'screen_title');
    const grey = await look('main-canvas');
    check('a chosen bitmap draws the cells, in greys', !(await info()).includes('drawn as numbers') && (await info()).endsWith('choose a palette to draw it with in the Layer list') && grey !== numbers && await has('asset-dropdown', 'open'), await info());
    check('… and the row of the palette waits for a palette', await page.locator('#asset-dropdown select[data-role=row]').isDisabled());
    await choose('palette', 'colors_all', 'screen_title');
    const colored = await look('main-canvas');
    check('a chosen palette colors them', colored !== grey && (await info()) === 'Loaded: screen_title \u2014 Screen, 16\u00d712 cells of 8 pixels', await info());
    await choose('row', '2', 'screen_title');
    check('… from the row that is chosen', (await look('main-canvas')) !== colored);
    await page.locator('#asset-dropdown .asset-entry', { hasText: 'screen_title' }).locator('.export-btn').click();
    await page.waitForFunction(() => /^(Exported|No save dialog)/.test(document.getElementById('status-info')!.textContent!));
    for (let i = 0; i < 40 && saved.at(-1) !== 'screen_title.scr'; i++) await page.waitForTimeout(50);
    check('the file is exported under its own name, and listed as changed', saved.at(-1) === 'screen_title.scr' && await page.locator('#asset-dropdown .asset-name.changed', { hasText: 'screen_title' }).count() === 1, saved.join());
    await page.mouse.click(700, 893);
    // A format without palette rows and flips
    await page.selectOption('#scene-selector', { label: 'plain_board' }); await loaded('plain_board');
    check('a map whose format has no flips and no palette rows offers none', await disabled('prop-hflip') && await disabled('prop-priority') && await page.locator('#prop-row').isDisabled() && !await page.locator('#prop-tile').isDisabled());
    const pp = (await cellAt(...mid))!;
    await page.mouse.click(tilePicker.x + 3.5 * tstep, tilePicker.y + 0.5 * tstep);
    await page.mouse.click(...mid); await page.mouse.click(...mid, right);
    check('… and takes a stamped tile all the same', !!pp && await pickedTile() === 3, await info());
    // Back: the choices and the change are kept
    await page.selectOption('#scene-selector', { label: 'screen_title' }); await loaded('screen_title');
    check('what a file is drawn with is remembered', (await info()) === 'Loaded: screen_title \u2014 Screen, 16\u00d712 cells of 8 pixels' && await disabled('btn-undo'), await info());
    await page.mouse.click(...Q, right);
    check('… and the file keeps its change from file to file', await pickedTile() === 37 && await checked('prop-hflip'), await info());
    // Tiles and colors alone
    await page.selectOption('#scene-selector', { label: 'tiles_all' }); await loaded('tiles_all');
    check('a sheet of tiles is shown, not changed', (await info()) === 'Loaded: tiles_all \u2014 Tiles; shown here, not changed \u2014 choose a palette to draw it with in the Layer list' && !await disabled('btn-export-image') && (await look('main-canvas')) !== '' && (await look('gfx-canvas')) !== '', await info());
    await page.click('#btn-resize');
    check('… so there is no map to resize', (await info()) === 'No tilemap loaded' && !await has('resize-dropdown', 'open'), await info());
    await page.selectOption('#scene-selector', { label: 'colors_all' }); await loaded('colors_all');
    check('colors fill the palette panel', (await info()) === 'Loaded: colors_all \u2014 Colors; shown here, not changed' && (await text('palette-text')).includes('fills the rows 0, 1, 2, 3, 4, 5, 6, 7'), `${await info()} / ${await text('palette-text')}`);
    // A map of metatiles with a sheet of the visitor's choice
    await page.selectOption('#scene-selector', { label: 'room_one' }); await loaded('room_one');
    await choose('blocks', 'set_rooms', 'room_one'); await choose('tiles', 'tiles_all', 'room_one'); await choose('palette', 'colors_all', 'room_one');
    await page.mouse.click(700, 893);
    const r = (await cellAt(...P))!;
    await page.mouse.click(...P, right);
    check('a map of metatiles takes its sheet from the choice, and works as in a scene', (await info()) === `Picked metatile ${first(r)} quad ${/quad (\d)/.exec(await info())?.[1]}` && (await look('tileset-picker-canvas')) !== '' && !await disabled('prop-hflip'), await info());
    await page.click('#prop-hflip');
    check('… down to a change of the chosen sheet, which is a step of that file', /^Edit layer 1 tileset entry/.test(await page.evaluate(() => { (document.getElementById('btn-undo') as HTMLButtonElement).click(); return document.getElementById('status-info')!.textContent!.replace(/^Undo: /, ''); })), await info());
    check('the link names the file of this game', new URL(page.url()).hash === '#made-up-files/us/file/room_one', page.url());

    // ---- Nothing to edit: a plain message and the way to the explorer ----
    await openRom('made-up-bare.sfc', bareRom.bytes);
    await page.waitForFunction(() => document.getElementById('message')!.textContent!.includes('nothing to edit here'), null, { timeout: 8000 });
    check('a game whose map has no scenes and no file with a view gets a message and a link to the explorer', (await text('message')).startsWith('The map of Made-up Bare does not describe scenes yet, and none of its files has a view') && (await page.locator('#message a').getAttribute('href')) === '../explore/' && !await page.evaluate(() => document.body.classList.contains('editing')), await text('message'));
    await page.setInputFiles('#file', { name: 'strange.sfc', mimeType: 'application/octet-stream', buffer: strangeRom.bytes });
    await page.waitForFunction(() => document.getElementById('message')!.textContent!.startsWith('No map of GaiaLabs knows this ROM'), null, { timeout: 8000 });
    check('a ROM that no map knows gets the same link', (await page.locator('#message a').textContent()) === 'Open the ROM explorer');
    check('the page reported no error', !errors.length, errors.join(' | '));
} catch (e) {
    failed++; console.error(`FAILED  the run stopped: ${(e as Error).message.split('\n').slice(0, 4).join(' / ')} (status line: ${await info().catch(() => '?')})`);
} finally {
    await browser.close(); server.close();
}
console.log(`real input on made-up games: ${passed} checks passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
