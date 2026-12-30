// The page: opens a ROM, lists its scenes, and shows one. It names no game: which games have scenes, their maps say.
import { inspect, Look, openLibrary, rememberRom, type Entry, type Problem } from '@gaialabs/library';
import { Board, encodePng, factsOf, mapOf, paintColors, paintMemory, paintMetatiles, type Picture, type Plane } from '@gaialabs/view';
import type { Load, Scene, TilemapView, View } from '@gaialabs/core';
import { blendOf, describeBlend, mixed, type Blend } from './mix.ts';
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
}

let maps: Promise<MapList> | undefined;
const loadMaps = () => maps ??= fetch('maps/index.json', { cache: 'no-cache' }).then(r => { if (!r.ok) throw new Error(String(r.status)); return r.json() as Promise<MapList>; }).catch(e => { maps = undefined; throw e; });
const library = openLibrary().catch(() => undefined);

/** The ROM that is open */
interface Open { map: MapEntry; bytes: Uint8Array<ArrayBuffer>; look: SceneLook; scan: Scan; ids: string[] }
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
    open = { map, bytes: rom, look, scan, ids: sceneIds(scan.scenes) };
    say('');
    $('title').textContent = map.title;
    $('start').hidden = true; $('work').hidden = false; $('page').dataset.state = 'open';
    fillScenes('');
    const kept = (await shelf?.list().catch(() => []))?.find(e => e.sha1 === map.sha1)?.copy;
    $('keep').hidden = !shelf?.canCopy || !!kept; $('kept').textContent = kept ? 'A copy of this ROM is kept in this browser.' : '';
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
        li.append(button);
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
    const views = new Map(got.files), board = new Board(scene, views, scan.metatile), layerMaps = [mapOf(scene, views, 1), mapOf(scene, views, 2)];
    shown = { index, scene, got, views, board, maps: layerMaps, planes: [planeOf(board, layerMaps[0]?.view, 1, scene.display.forced?.[0]), planeOf(board, layerMaps[1]?.view, 2, scene.display.forced?.[1])], blend: blendOf(scene.display) };
    const option = [...$<HTMLSelectElement>('scene').options].find(o => o.value === String(index));
    if (option) option.selected = true;
    for (const [i, id] of ['layer1', 'layer2'].entries()) { const box = $<HTMLInputElement>(id); box.disabled = !shown.planes[i]; box.checked = !!shown.planes[i]; }
    draw(false);
    fillPanel();
    view.setAttribute('aria-busy', 'false');
}

// ---- The map ----
const stage = new Stage($<HTMLCanvasElement>('stage'), cell => fillCell(cell.x, cell.y), zoom => { $('zoom').textContent = `${zoom * 100} %`; });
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
        if (file.save === true) { const button = el('button', 'Export', { type: 'button', className: 'gl-button quiet small' }); button.setAttribute('aria-label', `Export ${file.name}.${file.extension}`); button.addEventListener('click', () => exportFile(file)); li.append(' ', button); }
        else li.append(el('span', ` cannot be exported or changed. ${file.save}.`, { className: 'fine' }));
        return li;
    }));
    $('skipped').replaceChildren(...got.skipped.map(s => el('li', `${s.name ?? hex(s.load.file, 6)} (${s.load.kind}) is not shown: ${s.why}`)));
    $<HTMLDetailsElement>('d-text').open = false; $('map-text').replaceChildren();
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
$('d-text').addEventListener('toggle', () => {
    if (!shown || !$<HTMLDetailsElement>('d-text').open || $('map-text').childElementCount) return;
    $('map-text').replaceChildren(...shown.maps.flatMap((m, i) => m ? [el('h3', `Layer ${i + 1}, ${m.view.width} by ${m.view.height}`), el('pre', Array.from({ length: m.view.height }, (_, y) => Array.from(m.view.tiles.subarray(y * m.view.width, (y + 1) * m.view.width), n => n.toString(16).toUpperCase().padStart(3, '0')).join(' ')).join('\n'))] : []));
});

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

// ---- Controls ----
$<HTMLSelectElement>('tiles-row').replaceChildren(...Array.from({ length: 16 }, (_, r) => el('option', String(r), { value: String(r) })));
$('scene').addEventListener('change', () => select(Number($<HTMLSelectElement>('scene').value)));
$('filter').addEventListener('input', () => fillScenes($<HTMLInputElement>('filter').value));
for (const id of ['layer1', 'layer2']) $(id).addEventListener('change', () => draw(true));
$('in').addEventListener('click', () => stage.zoomBy(1));
$('out').addEventListener('click', () => stage.zoomBy(-1));
$('fit').addEventListener('click', () => stage.fit());
$('blocks-layer').addEventListener('change', fillBlocks);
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
