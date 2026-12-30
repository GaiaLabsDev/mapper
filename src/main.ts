// The page: opens a ROM, lists its scenes, and shows one. It names no game: which games have scenes, their maps say.
import { inspect, Look, openLibrary, rememberRom, type Entry, type Problem } from '@gaialabs/library';
import { Board, blockCell, encodePng, factsOf, mapOf, paintColors, paintMemory, paintMetatiles, resized, sourceOf, type Anchor, type Cell as Part, type Picture, type Plane } from '@gaialabs/view';
import type { Load, Scene, TilemapView, View } from '@gaialabs/core';
import { blendOf, describeBlend, mixed, type Blend } from './mix.ts';
import { apply, History, Stroke, tileFor, type Change } from './edit.ts';
import { openWork, type Kept } from './work.ts';
import { linkTo, readLink, sceneIds } from './link.ts';
import { Stage } from './stage.ts';
import type { Extracted, Scan, SceneFile, SceneFiles } from './types.ts';

const TITLE = 'GaiaLabs map viewer';
/** A layer as the scene paints it, and the tile numbers it asks for that the scene does not load */
const planeOf = (board: Board, map: TilemapView | undefined, layer: number, forced?: boolean): (Plane & { missing: number[] }) | undefined => map && { ...board.plane(map, layer, forced), missing: [...board.missing] };
/** Raise it when a scan holds something else than before, so that stored ones are made again */
const SCAN_FORMAT = 2;
interface MapEntry { game: string; region: string; title: string; sha1: string; code: boolean }
interface MapList { stamp: string; maps: MapEntry[] }

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, text = '', props: Partial<HTMLElementTagNameMap[K]> = {}) => Object.assign(document.createElement(tag), { textContent: text }, props);
const hex = (n: number, digits = 2) => `$${n.toString(16).toUpperCase().padStart(digits, '0')}`;
const say = (text: string) => { $('message').textContent = text; $('live').textContent = text; };

class SceneLook extends Look<Scan> {
    files(scene: Scene, id: string): Promise<SceneFiles> { return this.keep(`files ${id}`, () => this.ask('files', { scene })); }
    /** A file in its extracted form, from the view as it is now */
    encode(file: string, view: View): Promise<Extracted> { return this.ask('encode', { file, view }); }
    /** A file of the visitor's, read as the file of that name is */
    read(file: string, bytes: Uint8Array): Promise<View> { return this.ask('read', { file, bytes }); }
    /** The view of a file as it is in the ROM */
    async fresh(file: string): Promise<View> { return (await this.ask<{ view: View }>('decode', { source: { file } })).view; }
}

let maps: Promise<MapList> | undefined;
const loadMaps = () => maps ??= fetch('maps/index.json', { cache: 'no-cache' }).then(r => { if (!r.ok) throw new Error(String(r.status)); return r.json() as Promise<MapList>; }).catch(e => { maps = undefined; throw e; });
const library = openLibrary().catch(() => undefined), work = openWork();

/** The ROM that is open */
interface Open {
    map: MapEntry; bytes: Uint8Array<ArrayBuffer>; look: SceneLook; scan: Scan; ids: string[];
    /** Every file that a shown scene has loaded, by its start: scenes that share a file share its changes */
    pool: Map<number, SceneFile>;
    history: History;
    /** Changes that this browser kept from before, by the start of their file, and the files that got theirs back */
    kept: Map<number, Kept>; restored: Set<number>;
}
let open: Open | undefined;
/** The scene that is shown */
interface Shown { index: number; scene: Scene; got: SceneFiles; views: Map<number, SceneFile>; board: Board; maps: ({ load: Load; view: TilemapView } | undefined)[]; planes: [(Plane & { missing: number[] }) | undefined, (Plane & { missing: number[] }) | undefined]; blend: Blend }
let shown: Shown | undefined, turn = 0;

const PROBLEMS: Record<Problem, string> = {
    archive: 'This is an archive. Unpack it first, and open the ROM that is inside.',
    small: 'This file is too small to be a SNES ROM.',
    large: 'This file is too large to be a SNES ROM.',
    read: 'The file could not be read.',
};

// ---- Opening a ROM ----
async function openBytes(file: Uint8Array<ArrayBuffer>, name: string, handle?: FileSystemFileHandle): Promise<void> {
    say('Reading the ROM …');
    const result = await inspect(file, name);
    if ('problem' in result) return say(PROBLEMS[result.problem]);
    let list: MapList;
    try { list = await loadMaps(); } catch { return say('The list of maps could not be loaded. Check your connection.'); }
    const { rom, info } = result, map = list.maps.find(m => m.sha1 === info.sha1);
    if (!map) return say(`No map of GaiaLabs knows this ROM (SHA-1 ${info.sha1}). It may be another version of a game, or changed.`);
    rememberRom(map.sha1);
    const shelf = await library;
    await shelf?.add({ sha1: map.sha1, game: map.game, region: map.region, title: map.title, file: name, size: rom.length, ...handle && { handle } }).catch(() => { /* no store: it works without */ });
    say(`Reading the scenes of ${map.title} … The first time takes some seconds.`);
    open?.look.close();
    const look = new SceneLook(() => ({ game: map.game, region: map.region, stamp: list.stamp, code: map.code, mapped: true, rom: rom.slice() }), `mapper ${SCAN_FORMAT} ${map.sha1} ${list.stamp}`);
    let scan: Scan;
    try { scan = await look.scan(); } catch (e) { look.close(); return say(`The scenes could not be read: ${(e as Error).message}`); }
    if (scan.format !== scan.reads || !scan.scenes.length) {
        look.close();
        return say(scan.format === undefined ? `The map of ${map.title} does not describe its scenes yet, so there is nothing to show here. Its files can be looked at one at a time in the ROM explorer.`
            : scan.format !== scan.reads ? `The map of ${map.title} describes its scenes in a form that this page does not read yet (format ${scan.format}).` : `The map of ${map.title} has no scenes.`);
    }
    const kept = new Map((await work.list(map.sha1).catch(() => [])).map(k => [k.file, k]));
    open = { map, bytes: rom, look, scan, ids: sceneIds(scan.scenes), pool: new Map(), history: new History(), kept, restored: new Set() };
    steps(); fillWork();
    say('');
    $('title').textContent = map.title;
    $('start').hidden = true; $('work').hidden = false; $('page').dataset.state = 'open';
    fillScenes('');
    const copy = (await shelf?.list().catch(() => []))?.find(e => e.sha1 === map.sha1)?.copy;
    $('keep').hidden = !shelf?.canCopy || !!copy; $('kept').textContent = copy ? 'A copy of this ROM is kept in this browser.' : '';
    const wanted = readLink(location.hash), at = wanted?.game === map.game && wanted.region === map.region && wanted.scene ? open.ids.indexOf(wanted.scene) : -1;
    // Without a link: the first scene with a map, which is more to look at than a title screen's parts
    select(at >= 0 ? at : Math.max(0, scan.scenes.findIndex(s => s.loads.some(l => l.kind === 'map'))));
}
async function openFile(file: File, handle?: FileSystemFileHandle) {
    try { await openBytes(new Uint8Array(await file.arrayBuffer()), file.name, handle); } catch (e) { say(`The file could not be opened: ${(e as Error).message}`); }
}
async function openEntry(entry: Entry) {
    const shelf = await library, got = await shelf?.file(entry);
    if (!got || 'trouble' in got) return say({ moved: 'The file is not where it was. Open it again.', refused: 'The browser may not read the file. Open it again.', cleared: 'The browser has removed the copy. Open the file again.', none: 'Open the file of this ROM again: this browser has no copy of it.', read: 'The file could not be read.' }[got?.trouble ?? 'read']);
    await openFile(got.file, entry.handle);
}

async function fillShelf() {
    const shelf = await library, list = (await shelf?.list().catch(() => [])) ?? [], ul = $('shelf').querySelector('ul')!;
    ul.replaceChildren(...list.map(entry => {
        const li = el('li'), can = !!(entry.copy || entry.handle);
        const button = el('button', can ? `Open ${entry.title}` : `${entry.title}: open its file again`, { type: 'button', className: 'gl-button quiet small', disabled: !can });
        button.addEventListener('click', () => openEntry(entry));
        const forget = el('button', 'Forget', { type: 'button', className: 'gl-button quiet small' });
        forget.setAttribute('aria-label', `Forget ${entry.title}`);
        forget.addEventListener('click', () => forgetRom(entry));
        li.append(button, forget);
        return li;
    }));
    $('shelf').hidden = !list.length;
}

// ---- The list of scenes ----
function fillScenes(filter: string) {
    if (!open) return;
    const words = filter.toLowerCase().split(/\s+/).filter(Boolean), select = $<HTMLSelectElement>('scene');
    const options = open.scan.scenes.map((s, i) => ({ s, i })).filter(({ s, i }) => words.every(w => s.name.toLowerCase().includes(w) || open!.ids[i].toLowerCase().includes(w)))
        .map(({ s, i }) => el('option', s.name, { value: String(i), selected: i === shown?.index }));
    select.replaceChildren(...options);
    $('count').textContent = options.length === open.scan.scenes.length ? `(${options.length})` : `(${options.length} of ${open.scan.scenes.length})`;
}

async function select(index: number) {
    if (!open || !open.scan.scenes[index]) return;
    const mine = ++turn, { look, scan, ids, map } = open, scene = scan.scenes[index], view = $('view');
    view.setAttribute('aria-busy', 'true');
    $('scene-name').textContent = scene.name;
    const link = linkTo({ game: map.game, region: map.region, scene: ids[index] });
    if (location.hash !== link) history.replaceState(null, '', link);
    document.title = `${scene.name} | ${map.title} | ${TITLE}`;
    (await library)?.visit(map.sha1, ids[index]).catch(() => { /* no store */ });
    let got: SceneFiles;
    try { got = await look.files(scene, ids[index]); } catch (e) { if (mine === turn) { view.setAttribute('aria-busy', 'false'); $('about').textContent = `This scene could not be read: ${(e as Error).message}`; } return; }
    if (mine !== turn) return;
    // A file that another scene has shown already is the same file here, with its changes
    const views = new Map<number, SceneFile>(), back: string[] = [];
    for (const [at, file] of got.files) {
        if (!open.pool.has(at)) {
            open.pool.set(at, file);
            const kept = open.kept.get(at);
            if (kept && kept.name === file.name && kept.view.format === file.view.format && file.save === true && !open.restored.has(at)) { file.view = kept.view; open.restored.add(at); back.push(file.name); }
        }
        views.set(at, open.pool.get(at)!);
    }
    const board = new Board(scene, views, scan.metatile), layerMaps = [mapOf(scene, views, 1), mapOf(scene, views, 2)];
    shown = { index, scene, got, views, board, maps: layerMaps, planes: [planeOf(board, layerMaps[0]?.view, 1, scene.display.forced?.[0]), planeOf(board, layerMaps[1]?.view, 2, scene.display.forced?.[1])], blend: blendOf(scene.display) };
    const option = [...$<HTMLSelectElement>('scene').options].find(o => o.value === String(index));
    if (option) option.selected = true;
    for (const [i, id] of ['layer1', 'layer2'].entries()) { const box = $<HTMLInputElement>(id); box.disabled = !shown.planes[i]; box.checked = !!shown.planes[i]; }
    draw(false);
    fillPanel();
    fillEdit();
    say2(back.length ? `Your changes to ${back.join(', ')} are back, as this browser kept them.` : '');
    view.setAttribute('aria-busy', 'false');
}

// ---- The map ----
const stage = new Stage($<HTMLCanvasElement>('stage'), { pick: cell => fillCell(cell.x, cell.y), zoom: zoom => { $('zoom').textContent = `${zoom * 100} %`; }, stroke: (phase, cell) => strokeOn(phase, cell), take: (cell, part) => takeFrom(cell, part) });
const layersShown = (): [boolean, boolean] => [$<HTMLInputElement>('layer1').checked, $<HTMLInputElement>('layer2').checked];
function draw(keep: boolean) {
    if (!shown) return;
    const { planes, blend, board, maps, scene } = shown, on = layersShown(), picture = mixed(planes, on, scene.display, board.words);
    const first = maps[on[0] && maps[0] ? 0 : 1]?.view ?? maps[0]?.view;
    stage.show(picture, first?.cell ?? { width: 16, height: 16 }, keep);
    const present: [boolean, boolean] = [!!planes[0], !!planes[1]], missing = new Set(planes.flatMap(p => p?.missing ?? []));
    const sizes = maps.map((m, i) => m ? `layer ${i + 1} is ${m.view.width} by ${m.view.height} cells (${m.view.width * m.view.cell.width} by ${m.view.height * m.view.cell.height} pixels)` : '').filter(Boolean);
    $('about').textContent = !present[0] && !present[1] ? `${scene.name} loads no map. Its tiles, colors and files are under Details.`
        : `${sizes.join(', ')}. ${describeBlend(blend, present)}.${scene.display.shifted ? '' : ' Layer 2 takes its tiles from the first page.'}${missing.size ? ` ${missing.size} tile numbers that the maps ask for are not loaded by the scene.` : ''}`.replace(/^./, c => c.toUpperCase());
    if (!keep) { $('cell').replaceChildren(); $('cell-text').textContent = 'Click a cell of the map, or move with the arrow keys while the map has the focus.'; }
}

// ---- Details ----
const PARTS = ['top left', 'top right', 'bottom left', 'bottom right'];
function fillCell(x: number, y: number) {
    if (!shown || !open) return;
    const { maps, board } = shown, rows: HTMLElement[] = [], words: string[] = [];
    for (const [i, map] of maps.entries()) {
        // Layer 2 repeats under a larger layer 1
        if (!map) continue;
        const cx = x % map.view.width, cy = y % map.view.height, number = map.view.tiles[cy * map.view.width + cx], cells = board.blocks.get(i + 1)?.[number];
        words.push(`layer ${i + 1} has metatile ${hex(number, 3)}`);
        if (!cells) { rows.push(row([`Layer ${i + 1}`, hex(number, 3), 'not loaded', '', '', '', '', ''])); continue; }
        cells.forEach((cell, k) => {
            const f = factsOf(board, cell, i + 1, open!.scan.metatile);
            rows.push(row([k ? '' : `Layer ${i + 1}`, k ? '' : hex(number, 3), PARTS[k], hex(f.tile, 3) + (f.shown !== f.tile ? ` (shown ${hex(f.shown, 3)})` : ''), String(f.row), [f.flipX && 'across', f.flipY && 'down'].filter(Boolean).join(', ') || 'no', f.priority ? 'yes' : 'no', f.marks.join(', ') || 'none']));
        });
    }
    const text = `Cell ${x}, ${y}: ${words.join(', ') || 'no layer has a map here'}.`;
    $('cell-text').textContent = text; $('live').textContent = text;
    $('cell').replaceChildren(row(['Layer', 'Metatile', 'Part', 'Tile', 'Palette row', 'Flipped', 'Priority', 'Marks'], 'th'), ...rows);
}
const row = (cells: string[], tag: 'td' | 'th' = 'td') => { const tr = el('tr'); tr.append(...cells.map(c => el(tag, c))); return tr; };

function put(canvas: HTMLCanvasElement, picture: Picture, scale: number) {
    canvas.width = picture.width; canvas.height = picture.height; canvas.style.width = `min(${picture.width * scale}px, 100%)`;
    canvas.getContext('2d')!.putImageData(new ImageData(picture.data, picture.width, picture.height), 0, 0);
}
function fillBlocks() {
    if (!shown) return;
    const layer = Number($<HTMLSelectElement>('blocks-layer').value), { picture, count } = paintMetatiles(shown.board, layer), loaded = (shown.board.blocks.get(layer) ?? []).filter(Boolean).length;
    put($<HTMLCanvasElement>('blocks'), picture, 2);
    if (stage.tool === 'edit' && layer === editLayer()) {
        // The selected metatile, and the part of it that the fields are about
        const ink = $<HTMLCanvasElement>('blocks').getContext('2d')!, x = sel.block % 16 * 16, y = Math.floor(sel.block / 16) * 16, style = getComputedStyle($('blocks'));
        ink.lineWidth = 1; ink.strokeStyle = style.getPropertyValue('--gl-gold') || 'white'; ink.strokeRect(x + .5, y + .5, 15, 15);
        ink.strokeStyle = style.getPropertyValue('--gl-sea') || 'blue'; ink.strokeRect(x + (sel.part & 1) * 8 + .5, y + (sel.part >> 1) * 8 + .5, 7, 7);
    }
    $('blocks-text').textContent = loaded ? `${loaded} metatiles for layer ${layer}, numbers ${hex(0, 3)} to ${hex(count - 1, 3)}, 16 in a row.` : `The scene loads no metatiles for layer ${layer}.`;
}
function fillTiles() {
    if (!shown) return;
    const aside = $<HTMLSelectElement>('tiles-kind').value === 'sprites', line = Number($<HTMLSelectElement>('tiles-row').value), { picture, count } = paintMemory(shown.board, line, aside);
    const loaded = (aside ? shown.board.spriteTiles : shown.board.tiles).filter(Boolean).length;
    put($<HTMLCanvasElement>('tiles'), picture, 2);
    $('tiles-text').textContent = loaded ? `${loaded} tiles for ${aside ? 'sprites' : 'the background'} in video memory, numbers ${hex(0, 3)} to ${hex(count - 1, 3)}, 16 in a row, in the colors of palette row ${line}.` : `The scene loads no tiles for ${aside ? 'sprites' : 'the background'}.`;
}
function fillPanel() {
    if (!shown || !open) return;
    const { board, scene, got, views } = shown;
    fillBlocks(); fillTiles();
    put($<HTMLCanvasElement>('colors'), paintColors(board), 2);
    const filled = board.filled.reduce((n, f) => n + f, 0), lines = Array.from({ length: 16 }, (_, r) => board.filled.subarray(r * 16, r * 16 + 16).some(Boolean) ? r : -1).filter(r => r >= 0);
    $('colors-text').textContent = filled ? `${filled} of 256 colors, in the palette rows ${lines.join(', ')}. 16 colors in a row.` : 'The scene loads no colors.';
    $<HTMLDetailsElement>('d-colors-list').open = false; $('colors-list').replaceChildren();
    $('files').replaceChildren(row(['What', 'File', 'From', 'To', 'Lands at', 'Layers', 'For'], 'th'), ...scene.loads.map(l => row([l.kind, views.get(l.file)?.name ?? got.skipped.find(s => s.load.file === l.file)?.name ?? hex(l.file, 6),
        String(l.from), l.to ? String(l.to) : 'end', String(l.dest), l.layers ? l.layers === 3 ? '1 and 2' : String(l.layers) : '', l.aside ? 'sprites' : l.kind === 'tiles' ? 'background' : ''])));
    // Each file once, with what can be done with it
    $('exports').replaceChildren(...[...views.values()].map(file => {
        const li = el('li', `${file.name}.${file.extension}`);
        if (file.save === true) {
            const button = el('button', 'Export', { type: 'button', className: 'gl-button quiet small' }); button.setAttribute('aria-label', `Export ${file.name}.${file.extension}`); button.addEventListener('click', () => exportFile(file));
            const bring = el('button', 'Import', { type: 'button', className: 'gl-button quiet small' }); bring.setAttribute('aria-label', `Import a file in the place of ${file.name}.${file.extension}`);
            bring.addEventListener('click', () => { importInto = file; $<HTMLInputElement>('import-file').click(); });
            li.append(' ', button, bring);
        }
        else li.append(el('span', ` cannot be exported or changed. ${file.save}.`, { className: 'fine' }));
        return li;
    }));
    $('skipped').replaceChildren(...got.skipped.map(s => el('li', `${s.name ?? hex(s.load.file, 6)} (${s.load.kind}) is not shown: ${s.why}`)));
    fillMapText();
}
$('d-colors-list').addEventListener('toggle', () => {
    if (!shown || !$<HTMLDetailsElement>('d-colors-list').open || $('colors-list').childElementCount) return;
    const { rgb, filled } = shown.board;
    $('colors-list').replaceChildren(...Array.from({ length: 256 }, (_, c) => {
        const code = `#${[0, 1, 2].map(k => rgb[c * 3 + k].toString(16).padStart(2, '0')).join('')}`, li = el('li', filled[c] ? code : 'not loaded');
        if (filled[c]) { const swatch = el('i'); swatch.style.background = code; li.prepend(swatch); }
        return li;
    }));
});
function fillMapText() {
    if (!shown || !$<HTMLDetailsElement>('d-text').open) return void $('map-text').replaceChildren();
    $('map-text').replaceChildren(...shown.maps.flatMap((m, i) => m ? [el('h3', `Layer ${i + 1}, ${m.view.width} by ${m.view.height}`), el('pre', Array.from({ length: m.view.height }, (_, y) => Array.from(m.view.tiles.subarray(y * m.view.width, (y + 1) * m.view.width), n => n.toString(16).toUpperCase().padStart(3, '0')).join(' ')).join('\n'))] : []));
}
$('d-text').addEventListener('toggle', fillMapText);

// ---- Files for the visitor ----
function download(name: string, bytes: Uint8Array<ArrayBuffer>, type = 'application/octet-stream') {
    const address = URL.createObjectURL(new Blob([bytes], { type }));
    el('a', '', { href: address, download: name }).click();
    setTimeout(() => URL.revokeObjectURL(address), 10_000);
}
async function exportFile(file: SceneFile) {
    if (!open) return;
    try { const { name, bytes } = await open.look.encode(file.name, file.view); download(name, bytes); say2(`${name} is saved, as the tools of the map extract it.`); }
    catch (e) { say2(`${file.name} could not be exported: ${(e as Error).message}`); }
}
/** A message while a ROM is open */
const say2 = (text: string) => { $('note').textContent = text; $('live').textContent = text; };
$('png').addEventListener('click', async () => {
    if (!shown || !open) return;
    const { planes, board, scene, index } = shown, picture = mixed(planes, layersShown(), scene.display, board.words);
    if (!picture) return say2(planes[0] || planes[1] ? 'There is no map to save: no layer is shown.' : 'This scene has no map to save.');
    const name = `${open.map.game}-${open.map.region}-${open.ids[index]}.png`;
    download(name, (await encodePng(picture)).slice(), 'image/png');
    say2(`${name} is saved: the map as it is shown, ${picture.width} by ${picture.height} pixels.`);
});

// ---- Editing ----
// A change belongs to a file: the map of a layer, or the sheet that put a metatile there. Every step goes through the
// history, is kept in this browser, and is checked by the worker: a file that cannot hold it gets it taken back.
/** The metatile to stamp, and the part of it that the fields are about */
const sel = { block: 0, part: 0 };
let stroke: { made: Stroke; layer: number } | undefined, importInto: SceneFile | undefined;
const editLayer = () => Number($<HTMLSelectElement>('edit-layer').value);
const PART_NAMES = ['top left', 'top right', 'bottom left', 'bottom right'];
/** The file of a step, when it may be changed; else the reason is said */
function changeable(at: number | undefined, what: string): SceneFile | undefined {
    const file = at === undefined ? undefined : shown?.views.get(at);
    if (!file) return void say2(what);
    if (file.save !== true) return void say2(`${file.name} cannot be changed. ${file.save}.`);
    return file;
}
/** Puts a part of the map on the canvas again, after cells of one layer were painted again */
function patch(layer: number, x: number, y: number) {
    if (!shown) return;
    const { planes, board, scene } = shown, on = layersShown(), size = (on[0] ? planes[0] : undefined) ?? (on[1] ? planes[1] : undefined), mine = planes[layer - 1];
    // A layer that repeats under a larger one shows the cell in several places
    if (!size || !mine || mine.width !== size.width || mine.height !== size.height) return draw(true);
    const part = mixed(planes, on, scene.display, board.words, { left: x * 16, top: y * 16, width: 16, height: 16 });
    if (part) stage.patch(part, x * 16, y * 16);
}
/** Shows a step that was done or taken back. @param painted the cells are on the canvas already */
function after(change: Change, painted = false) {
    if (!open) return;
    if (shown?.views.has(change.file)) {
        const { board, scene, maps, planes } = shown, layers = [0, 1].filter(i => maps[i]?.load.file === change.file);
        if (change.kind === 'whole') redrawWhole();
        else if (layers.length) {
            if (!painted) for (const i of layers) {
                const view = maps[i]!.view;
                if (change.cells.length > 256) { planes[i] = planeOf(board, view, i + 1, scene.display.forced?.[i]); draw(true); continue; }
                for (const { at } of change.cells) { const x = at % view.width, y = Math.floor(at / view.width); board.repaint(planes[i]!, view, i + 1, { x, y, width: 1, height: 1 }, scene.display.forced?.[i]); patch(i + 1, x, y); }
            }
            fillMapText();
        } else {
            // A sheet of metatiles: every cell of the maps may look different
            board.reloadBlocks();
            shown.planes = [planeOf(board, maps[0]?.view, 1, scene.display.forced?.[0]), planeOf(board, maps[1]?.view, 2, scene.display.forced?.[1])];
            draw(true); fillBlocks();
        }
        fillEdit();
        if (stage.picked) fillCell(stage.picked.x, stage.picked.y);
    }
    steps(); keepWork(change.file); check(change);
}
/** The worker writes the file: a step that its format cannot hold is taken back, with the reason */
async function check(change: Change) {
    const o = open, file = o?.pool.get(change.file);
    if (!o || !file) return;
    try { await o.look.encode(file.name, file.view); } catch (e) {
        if (o !== open || !o.history.revoke(o.pool, change)) return;
        after({ ...change, what: 'Taken back' } as Change);
        say2(`That step was taken back, because ${file.name} cannot hold it: ${(e as Error).message}`);
    }
}
function steps() {
    const { undo, redo } = open?.history.next ?? {}, set = (id: string, what: string | undefined, word: string) => { const b = $<HTMLButtonElement>(id); b.disabled = !what; b.title = what ? `${word}: ${what}` : ''; };
    set('undo', undo, 'Undo'); set('redo', redo, 'Redo');
}
function undo(again = false) {
    if (!open || stage.tool !== 'edit') return;
    const change = again ? open.history.redo(open.pool) : open.history.undo(open.pool);
    if (!change) return say2(again ? 'There is no step to do again.' : 'There is no step to take back.');
    after(change);
    say2(`${again ? 'Done again' : 'Taken back'}: ${change.what}.`);
}

// ---- Strokes on the map ----
function strokeOn(phase: 'start' | 'move' | 'end', cell?: { x: number; y: number }) {
    if (!shown || !open) return;
    if (phase === 'start') {
        const layer = editLayer(), map = shown.maps[layer - 1];
        if (!layersShown()[layer - 1]) return say2(`Layer ${layer} is not shown, so nothing is stamped on it.`);
        if (!shown.board.blocks.get(layer)?.[sel.block]) return say2(`The scene loads no metatile ${hex(sel.block, 3)} for layer ${layer}.`);
        if (!changeable(map?.load.file, `Layer ${layer} has no map in this scene.`)) return;
        stroke = { made: new Stroke(map!.load.file, `Stamp metatile ${hex(sel.block, 3)} on layer ${layer}`), layer };
    }
    if (phase !== 'end' && stroke && cell) {
        const { layer, made } = stroke, { view } = shown.maps[layer - 1]!, x = cell.x % view.width, y = cell.y % view.height;
        if (made.set(view, y * view.width + x, { tile: sel.block })) { shown.board.repaint(shown.planes[layer - 1]!, view, layer, { x, y, width: 1, height: 1 }, shown.scene.display.forced?.[layer - 1]); patch(layer, x, y); }
    }
    if (phase === 'end' && stroke) {
        const change = stroke.made.change; stroke = undefined;
        if (change?.kind === 'cells') { open.history.add(change); after(change, true); say2(`${change.what}: ${change.cells.length} ${change.cells.length === 1 ? 'cell' : 'cells'}.`); }
    }
}
/** The metatile under a cell of the map becomes the one to stamp */
function takeFrom(cell: { x: number; y: number }, part: number) {
    if (!shown) return;
    const layer = editLayer(), map = shown.maps[layer - 1];
    if (!map) return say2(`Layer ${layer} has no map in this scene.`);
    choose(map.view.tiles[cell.y % map.view.height * map.view.width + cell.x % map.view.width], part);
    say2(`Metatile ${hex(sel.block, 3)} is taken from cell ${cell.x}, ${cell.y} of layer ${layer}.`);
}
function choose(block: number, part = sel.part) { sel.block = block; sel.part = part; fillEdit(); fillBlocks(); }

// ---- The fields of the editor ----
/** The cell of the selected part, the sheet it comes from, and what it says */
function partNow() {
    if (!shown || !open) return;
    const layer = editLayer(), cell = shown.board.blocks.get(layer)?.[sel.block]?.[sel.part], from = sourceOf(shown.scene, shown.views, 'blocks', sel.block, { layer });
    return cell && from?.view.format === 'tilemap' ? { layer, cell, load: from.load, sheet: from.view, at: from.at } : undefined;
}
function fillEdit() {
    if (!shown || !open) return;
    const layer = editLayer(), count = shown.board.blocks.get(layer)?.length ?? 0, now = partNow(), map = shown.maps[layer - 1], mapFile = map && shown.views.get(map.load.file);
    $<HTMLInputElement>('edit-block').max = String(Math.max(0, count - 1)); $<HTMLInputElement>('edit-block').value = String(sel.block); $<HTMLSelectElement>('edit-part').value = String(sel.part);
    $('edit-text').textContent = !map ? `Layer ${layer} has no map in this scene.` : mapFile?.save !== true ? `${mapFile?.name} cannot be changed. ${mapFile?.save}.`
        : `A click or a stroke on the map stamps metatile ${hex(sel.block, 3)} on layer ${layer}, into ${mapFile.name}. The right button, or Ctrl and a click, takes the metatile that is there. The middle button, or Shift and a stroke, moves the map.`;
    const fields = $<HTMLFieldSetElement>('part'), file = now && shown.views.get(now.load.file);
    fields.disabled = !now || file?.save !== true;
    if (!now) $('part-text').textContent = `The scene loads no metatile ${hex(sel.block, 3)} for layer ${layer}.`;
    else {
        const facts = factsOf(shown.board, now.cell, layer, open.scan.metatile);
        $('part-text').textContent = `Metatile ${hex(sel.block, 3)}, ${PART_NAMES[sel.part]}: it shows tile ${hex(facts.shown, 3)}. It is metatile ${now.at} of ${file?.name}.${file?.save === true ? '' : ` That file cannot be changed. ${file?.save}.`}`;
        $<HTMLInputElement>('part-tile').value = String(facts.tile); $<HTMLInputElement>('part-tile').max = String(open.scan.metatile?.tile ?? 0x3FF);
        $<HTMLSelectElement>('part-row').value = String(facts.row);
        $<HTMLInputElement>('part-flipx').checked = facts.flipX; $<HTMLInputElement>('part-flipy').checked = facts.flipY; $<HTMLInputElement>('part-priority').checked = facts.priority;
        for (const box of $('part-marks').querySelectorAll('input')) box.checked = !!(now.cell.tile & Number(box.value));
    }
    if (map) { $('size-text').textContent = `The map of layer ${layer} is ${map.view.width} by ${map.view.height} cells. What its file can hold, its format decides: a size that it cannot hold is taken back, with the reason.`; if (document.activeElement?.id !== 'size-width' && document.activeElement?.id !== 'size-height') { $<HTMLInputElement>('size-width').value = String(map.view.width); $<HTMLInputElement>('size-height').value = String(map.view.height); } }
    $<HTMLButtonElement>('resize').disabled = !map || mapFile?.save !== true;
}
/** One step on the selected part of the metatile */
function changePart(cell: (now: Part) => Partial<Part> | undefined, what: string) {
    const now = partNow();
    if (!now || !open || !changeable(now.load.file, 'This metatile is not loaded.')) return fillEdit();
    const to = cell(now.cell);
    if (!to) return fillEdit();
    const made = new Stroke(now.load.file, `${what} of metatile ${hex(sel.block, 3)}, ${PART_NAMES[sel.part]}`);
    try { made.set(now.sheet, blockCell(now.sheet, now.at, sel.part), to); } catch (e) { say2((e as Error).message); return fillEdit(); }
    const change = made.change;
    if (!change) return fillEdit();
    open.history.add(change); after(change); say2(`${change.what}.`);
}
const whole = (id: string) => { const n = Number($<HTMLInputElement>(id).value); return Number.isInteger(n) && n >= 0 ? n : undefined; };
$('edit-layer').addEventListener('change', () => { $<HTMLSelectElement>('blocks-layer').value = $<HTMLSelectElement>('edit-layer').value; fillBlocks(); fillEdit(); });
$('edit-block').addEventListener('change', () => { const n = whole('edit-block'); if (n !== undefined) choose(n); else fillEdit(); });
$('edit-part').addEventListener('change', () => choose(sel.block, Number($<HTMLSelectElement>('edit-part').value)));
$('stamp-here').addEventListener('click', () => { if (!stage.picked) return say2('Select a cell of the map first.'); strokeOn('start', stage.picked); strokeOn('end'); });
$('take-here').addEventListener('click', () => { if (!stage.picked) return say2('Select a cell of the map first.'); takeFrom(stage.picked, sel.part); });
$('part-tile').addEventListener('change', () => changePart(now => { const n = whole('part-tile'), mask = open?.scan.metatile?.tile ?? 0xFFFF; return n === undefined || n > mask ? void say2(`A tile number here is a whole number from 0 to ${mask}.`) : { tile: now.tile & ~mask | n }; }, 'Tile'));
$('part-row').addEventListener('change', () => changePart(() => ({ palette: Number($<HTMLSelectElement>('part-row').value) }), 'Palette row'));
for (const [id, bit, what] of [['part-flipx', 1, 'Flip across'], ['part-flipy', 2, 'Flip down'], ['part-priority', 4, 'Priority']] as const) $(id).addEventListener('change', () => changePart(now => ({ flags: $<HTMLInputElement>(id).checked ? now.flags | bit : now.flags & ~bit }), what));
$<HTMLSelectElement>('part-row').replaceChildren(...Array.from({ length: 8 }, (_, r) => el('option', String(r), { value: String(r) })));
/** The marks that the game gives the cells of its metatiles, as checkboxes */
function fillMarks() {
    $('part-marks').replaceChildren(...(open?.scan.metatile?.marks ?? []).map(mark => {
        const box = document.createElement('input'), label = document.createElement('label');
        box.type = 'checkbox'; box.value = String(mark.mask);
        box.addEventListener('change', () => changePart(now => ({ tile: box.checked ? now.tile | mark.mask : now.tile & ~mark.mask }), `Mark "${mark.name}"`));
        label.append(box, ` ${mark.name.replace(/^./, c => c.toUpperCase())}`);
        return label;
    }));
}
/** A click on a sheet: which of its squares, counted in squares of `size` pixels of the picture */
const squareAt = (canvas: HTMLCanvasElement, e: MouseEvent, size: number) => { const box = canvas.getBoundingClientRect(), x = Math.floor((e.clientX - box.left) * canvas.width / box.width / size), y = Math.floor((e.clientY - box.top) * canvas.height / box.height / size); return { x, y, at: y * Math.floor(canvas.width / size) + x }; };
$('blocks').addEventListener('click', e => {
    if (stage.tool !== 'edit' || !shown) return;
    const canvas = $<HTMLCanvasElement>('blocks'), block = squareAt(canvas, e, 16), part = squareAt(canvas, e, 8);
    if (Number($<HTMLSelectElement>('blocks-layer').value) !== editLayer()) { $<HTMLSelectElement>('edit-layer').value = $<HTMLSelectElement>('blocks-layer').value; }
    choose(block.at, (part.x & 1) + (part.y & 1) * 2);
    say2(`Metatile ${hex(sel.block, 3)}, ${PART_NAMES[sel.part]}, is selected.`);
});
$('tiles').addEventListener('click', e => {
    if (stage.tool !== 'edit' || !shown || !open) return;
    if ($<HTMLSelectElement>('tiles-kind').value === 'sprites') return say2('A metatile takes its tiles from those of the background.');
    const shownTile = squareAt($<HTMLCanvasElement>('tiles'), e, 8).at, layer = editLayer(), board = shown.board, page = board.tileOf({ tile: 0, palette: 0, flags: 0 }, layer), mask = board.tileOf({ tile: 0xFFFF, palette: 0, flags: 0 }, 1);
    changePart(now => { const tile = tileFor(now.tile, shownTile, mask, page); return tile === undefined ? void say2(`Layer ${layer} cannot show tile ${hex(shownTile, 3)}: its metatiles reach the tiles ${hex(page, 3)} to ${hex(page | mask, 3)}.`) : { tile }; }, `Tile ${hex(shownTile, 3)}`);
});

// ---- Size of the map ----
const ANCHORS: [string, Anchor][] = [['Top left', { x: 0, y: 0 }], ['Top', { x: 0.5, y: 0 }], ['Top right', { x: 1, y: 0 }], ['Left', { x: 0, y: 0.5 }], ['Middle', { x: 0.5, y: 0.5 }], ['Right', { x: 1, y: 0.5 }], ['Bottom left', { x: 0, y: 1 }], ['Bottom', { x: 0.5, y: 1 }], ['Bottom right', { x: 1, y: 1 }]];
$('anchor').append(...ANCHORS.map(([name], i) => { const label = document.createElement('label'), box = document.createElement('input'); box.type = 'radio'; box.name = 'anchor'; box.value = String(i); box.checked = i === 0; label.append(box, ` ${name}`); return label; }));
$('resize').addEventListener('click', () => {
    if (!shown || !open) return;
    const layer = editLayer(), map = shown.maps[layer - 1], width = whole('size-width'), height = whole('size-height');
    if (!changeable(map?.load.file, `Layer ${layer} has no map in this scene.`)) return;
    if (!width || !height) return say2('Width and height are whole numbers of cells, from 1.');
    const before = map!.view, [name, anchor] = ANCHORS[Number(document.querySelector<HTMLInputElement>('input[name=anchor]:checked')?.value ?? 0)];
    if (width === before.width && height === before.height) return say2('The map has that size already.');
    // A map whose sizes are whole screens of 16 cells moves by whole screens
    const snap = [before.width, before.height, width, height].every(n => n % 16 === 0) ? 16 : 1;
    let after_: View;
    try { after_ = resized(before, width, height, anchor, { snap }); } catch (e) { return say2((e as Error).message); }
    const change: Change = { kind: 'whole', file: map!.load.file, what: `Resize the map of layer ${layer} from ${before.width} by ${before.height} to ${width} by ${height} cells, kept at the ${name.toLowerCase()}`, before, after: after_ };
    apply(open.pool, change); open.history.add(change); after(change); say2(`${change.what}.`);
});

// ---- Import ----
$('import-file').addEventListener('change', async () => {
    const input = $<HTMLInputElement>('import-file'), got = input.files?.[0], file = importInto, o = open;
    input.value = ''; importInto = undefined;
    if (!got || !file || !o) return;
    const at = [...o.pool].find(([, f]) => f === file)?.[0];
    if (at === undefined) return;
    let view: View;
    try { view = await o.look.read(file.name, new Uint8Array(await got.arrayBuffer())); } catch (e) { return say2(`${got.name} was not imported: as ${file.name}.${file.extension} it cannot be read. ${(e as Error).message}`); }
    if (o !== open) return;
    const change: Change = { kind: 'whole', file: at, what: `Import ${got.name} in the place of ${file.name}`, before: file.view, after: view };
    apply(o.pool, change); o.history.add(change); after(change); say2(`${change.what}.`);
});

// ---- What this browser keeps ----
function keepWork(at: number) {
    const o = open, file = o?.pool.get(at);
    if (!o || !file) return;
    const changed = o.history.changed(at) || o.restored.has(at);
    (changed ? work.put({ sha1: o.map.sha1, name: file.name, file: at, view: file.view, scene: shown?.scene.name ?? '', at: Date.now() }) : work.remove(o.map.sha1, file.name))
        .then(fillWork, () => say2('This browser could not keep the change. It lasts until the page is closed.'));
}
async function fillWork() {
    const o = open;
    if (!o) return;
    const list = await work.list(o.map.sha1).catch(() => [] as Kept[]);
    if (o !== open) return;
    $('work-text').textContent = list.length ? `${list.length} changed ${list.length === 1 ? 'file' : 'files'} of this ROM ${list.length === 1 ? 'is' : 'are'} kept in this browser, and nowhere else. Export what you want to keep for good.` : 'No file of this ROM is changed. Changes are kept in this browser, for this ROM, until you discard them.';
    $('work-list').replaceChildren(...list.sort((a, b) => a.name.localeCompare(b.name)).map(kept => {
        const li = el('li', `${kept.name}, changed in ${kept.scene || 'a scene'}`), out = el('button', 'Export', { type: 'button', className: 'gl-button quiet small' }), drop = el('button', 'Discard', { type: 'button', className: 'gl-button quiet small' });
        out.setAttribute('aria-label', `Export the changed ${kept.name}`); drop.setAttribute('aria-label', `Discard the changes to ${kept.name}`);
        out.addEventListener('click', async () => { try { const view = o.pool.get(kept.file)?.view ?? kept.view, { name, bytes } = await o.look.encode(kept.name, view); download(name, bytes); say2(`${name} is saved, with your changes.`); } catch (e) { say2(`${kept.name} could not be exported: ${(e as Error).message}`); } });
        drop.addEventListener('click', () => discard(kept));
        li.append(' ', out, drop);
        return li;
    }));
}
/** A question that only a yes answers */
function ask(title: string, text: string, yes: string): Promise<boolean> {
    const dialog = $<HTMLDialogElement>('ask');
    $('ask-title').textContent = title; $('ask-text').textContent = text; $('ask-yes').textContent = yes;
    return new Promise(done => { dialog.addEventListener('close', () => done(dialog.returnValue === 'yes'), { once: true }); dialog.returnValue = 'no'; dialog.showModal(); });
}
async function discard(kept: Kept) {
    const o = open;
    if (!o || !await ask(`Discard the changes to ${kept.name}?`, 'The file is as in the ROM again. This cannot be taken back.', 'Discard')) return;
    try {
        const view = await o.look.fresh(kept.name), file = o.pool.get(kept.file);
        await work.remove(o.map.sha1, kept.name);
        o.kept.delete(kept.file); o.restored.delete(kept.file); o.history.clear(kept.file);
        if (file) { const change: Change = { kind: 'whole', file: kept.file, what: 'Discard', before: file.view, after: view }; apply(o.pool, change); if (o === open && shown?.views.has(kept.file)) redrawWhole(); }
        steps(); fillWork(); say2(`The changes to ${kept.name} are discarded.`);
    } catch (e) { say2(`${kept.name} could not be put back: ${(e as Error).message}`); }
}
/** Shows a file with another view without making a step of it */
function redrawWhole() {
    if (!shown || !open) return;
    const { scene, views } = shown;
    shown.board = new Board(scene, views, open.scan.metatile); shown.maps = [mapOf(scene, views, 1), mapOf(scene, views, 2)];
    shown.planes = [planeOf(shown.board, shown.maps[0]?.view, 1, scene.display.forced?.[0]), planeOf(shown.board, shown.maps[1]?.view, 2, scene.display.forced?.[1])];
    draw(true); fillPanel(); fillEdit();
}
async function forgetRom(entry: Entry) {
    const changed = (await work.list(entry.sha1).catch(() => [])).length;
    const text = `Its entry in this list${entry.copy ? ' and the copy of the ROM in this browser' : ''} will be removed, for all GaiaLabs tools on this site.${changed ? ` Your changes to ${changed} ${changed === 1 ? 'file' : 'files'} of it will be deleted too, and cannot be brought back. Export them first if you want to keep them.` : ''}`;
    if (!await ask(`Forget ${entry.title}?`, text, 'Forget')) return;
    await (await library)?.forget(entry.sha1).catch(() => { /* no store */ });
    await work.clear(entry.sha1).catch(() => { /* no store */ });
    if (open?.map.sha1 === entry.sha1) { open.look.close(); open = undefined; shown = undefined; }
    say(`${entry.title} is forgotten.`);
    fillShelf();
}

// ---- The tool ----
function setTool(tool: 'look' | 'edit') {
    stage.tool = tool;
    $('d-edit').hidden = $('steps').hidden = tool !== 'edit';
    if (tool === 'edit') { $<HTMLSelectElement>('edit-layer').value = $<HTMLSelectElement>('blocks-layer').value; fillMarks(); fillEdit(); $<HTMLDetailsElement>('d-blocks').open = true; }
    fillBlocks();
    say2(tool === 'edit' ? 'Tool Edit: a click on the map stamps the selected metatile.' : 'Tool Look: a stroke on the map moves it.');
}
for (const id of ['tool-look', 'tool-edit'] as const) $(id).addEventListener('change', () => setTool($<HTMLInputElement>('tool-edit').checked ? 'edit' : 'look'));
$('grid').addEventListener('change', () => { stage.grid = $<HTMLInputElement>('grid').checked; });
$('undo').addEventListener('click', () => undo());
$('redo').addEventListener('click', () => undo(true));
addEventListener('keydown', e => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || $<HTMLDialogElement>('ask').open) return;
    // In a field, these keys belong to its text
    const field = e.target instanceof HTMLInputElement && !['checkbox', 'radio'].includes(e.target.type) || e.target instanceof HTMLTextAreaElement, key = e.key.toLowerCase();
    if (field || stage.tool !== 'edit' || key !== 'z' && key !== 'y') return;
    e.preventDefault(); undo(key === 'y' || e.shiftKey);
});

// ---- Controls ----
$<HTMLSelectElement>('tiles-row').replaceChildren(...Array.from({ length: 16 }, (_, r) => el('option', String(r), { value: String(r) })));
$('scene').addEventListener('change', () => select(Number($<HTMLSelectElement>('scene').value)));
$('filter').addEventListener('input', () => fillScenes($<HTMLInputElement>('filter').value));
for (const id of ['layer1', 'layer2']) $(id).addEventListener('change', () => draw(true));
$('in').addEventListener('click', () => stage.zoomBy(1));
$('out').addEventListener('click', () => stage.zoomBy(-1));
$('fit').addEventListener('click', () => stage.fit());
$('blocks-layer').addEventListener('change', () => { if (stage.tool === 'edit') { $<HTMLSelectElement>('edit-layer').value = $<HTMLSelectElement>('blocks-layer').value; fillEdit(); } fillBlocks(); });
$('tiles-kind').addEventListener('change', fillTiles);
$('tiles-row').addEventListener('change', fillTiles);
$('keep').addEventListener('click', async () => {
    if (!open) return;
    const button = $<HTMLButtonElement>('keep'); button.disabled = true;
    const kept = await (await library)?.keep(open.map.sha1, open.bytes);
    button.disabled = false;
    if (kept?.result === 'kept') { button.hidden = true; $('kept').textContent = 'A copy of this ROM is kept in this browser.'; }
    else $('kept').textContent = kept?.result === 'full' ? 'There is not enough room in this browser for a copy.' : 'The copy could not be written.';
});
for (const id of ['file', 'file2']) $(id).addEventListener('change', () => { const input = $<HTMLInputElement>(id), file = input.files?.[0]; input.value = ''; if (file) { home(); openFile(file); } });
function home() { $('work').hidden = true; $('start').hidden = false; $('page').dataset.state = 'start'; document.title = TITLE; fillShelf(); }
$('home').addEventListener('click', e => { e.preventDefault(); history.replaceState(null, '', location.pathname + location.search); home(); });
addEventListener('dragover', e => { if (e.dataTransfer?.types.includes('Files')) { e.preventDefault(); document.body.classList.add('drop'); } });
addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('drop'); });
addEventListener('drop', e => { e.preventDefault(); document.body.classList.remove('drop'); const file = e.dataTransfer?.files[0]; if (file) { home(); openFile(file); } });

/** A link names a scene: of the ROM that is open, or of one that this browser can open by itself */
async function follow() {
    const to = readLink(location.hash);
    if (!to) return;
    if (open && open.map.game === to.game && open.map.region === to.region) { const at = to.scene ? open.ids.indexOf(to.scene) : -1; if (at >= 0 && at !== shown?.index) select(at); return; }
    const entry = (await (await library)?.list().catch(() => []))?.find(e => e.game === to.game && e.region === to.region && e.copy);
    if (entry) await openEntry(entry); else say('Open the ROM of this game to see the scene that the link names.');
}
addEventListener('hashchange', follow);
fillShelf().then(follow);
