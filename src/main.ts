// The page: a start screen that opens a ROM, and the editor, which is laid out and behaves as the first Gaia Mapper did.
// It names no game: which games have scenes, and which files can be opened alone, their maps say. Under the editor are the packages of gaia-kit: the scenes
// of the game's own code, the pictures of @gaialabs/view, and the library that the GaiaLabs tools share.
import { inspect, Look, openLibrary, rememberRom, type Entry, type Problem } from '@gaialabs/library';
import { Board, blockCell, cellOf, encodePng, factsOf, mapOf, paintMemory, paintMetatiles, paintNumbers, resized, scaled, sourceOf, type Anchor, type Cell as Part, type Picture, type Plane } from '@gaialabs/view';
import type { Load, Scene, TilemapView, View } from '@gaialabs/core';
import { blendOf, describeBlend, mixed, type Blend } from './mix.ts';
import { apply, History, nudged, Stroke, tileFor, type Change } from './edit.ts';
import { openWork, type Kept } from './work.ts';
import { linkTo, readLink, sceneIds } from './link.ts';
import { CanvasView } from './stage.ts';
import { fileName, saveFile, type SaveResult } from './save.ts';
import { asNumbers, cellsPlane, choices, fitting, greys, modeOf, numbered as countMap, repaintCells, rolesOf, sceneOf, type Mode, type Role } from './file-scene.ts';
import type { Listed, Scan, SceneFile, SceneFiles } from './types.ts';

const TITLE = 'Gaia Mapper';
/** A cell of the shown map in pixels: 16 for a map of metatiles, 8 for one whose cells name tiles. A block of a map has 16 cells across */
let CELL = 16;
const BLOCK = 16;
/** How many metatiles, or tiles, the picker has in a row */
let PICKER_COLS = 8;
const PICKER_TEXT = 'The metatiles of the layer that is edited, 8 in a row. A click selects one and one of its four parts. The arrow keys move the selection, and Tab with the arrow keys the part.';
/** Where a ROM can be looked at that has nothing to edit here */
const EXPLORE = { href: '../explore/', text: 'Open the ROM explorer' };
/** Raise it when a scan holds something else than before, so that stored ones are made again */
const SCAN_FORMAT = 3;
type Layer = 1 | 2;
interface MapEntry { game: string; region: string; title: string; sha1: string; code: boolean }
interface MapList { stamp: string; maps: MapEntry[] }

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, text = '', props: Partial<HTMLElementTagNameMap[K]> = {}) => Object.assign(document.createElement(tag), { textContent: text }, props);
const hex = (n: number, digits = 2) => `$${n.toString(16).toUpperCase().padStart(digits, '0')}`;
/** On the start screen */
const say = (text: string, link?: { href: string; text: string }) => { $('message').replaceChildren(text, ...link ? [' ', el('a', link.text, { href: link.href })] : []); };
/** In the status bar of the editor */
const info = (text: string) => { $('status-info').textContent = text; };
const coords = (text: string) => { $('status-coords').textContent = text; };

class SceneLook extends Look<Scan> {
    files(scene: Scene, id: string): Promise<SceneFiles> { return this.keep(`files ${id}`, () => this.ask('files', { scene })); }
    /** A file in its extracted form, from the view as it is now */
    encode(file: string, view: View): Promise<{ name: string; bytes: Uint8Array<ArrayBuffer> }> { return this.ask('encode', { file, view }); }
    /** A file of the visitor's, read as the file of that name is */
    read(file: string, bytes: Uint8Array): Promise<View> { return this.ask('read', { file, bytes }); }
    /** The view of a file as it is in the ROM */
    async fresh(file: string): Promise<View> { return (await this.ask<{ view: View }>('decode', { source: { file } })).view; }
}

let maps: Promise<MapList> | undefined;
const loadMaps = () => maps ??= fetch('maps/index.json', { cache: 'no-cache' }).then(r => { if (!r.ok) throw new Error(String(r.status)); return r.json() as Promise<MapList>; }).catch(e => { maps = undefined; throw e; });
const library = openLibrary().catch(() => undefined), work = openWork(), drawnWith = choices();

/** The ROM that is open */
interface Open {
    map: MapEntry; bytes: Uint8Array<ArrayBuffer>; look: SceneLook; scan: Scan; ids: string[];
    /** Every file that a shown scene has loaded, by its start: scenes that share a file share its changes */
    pool: Map<number, SceneFile>;
    history: History;
    /** Changes that this browser kept from before, by the start of their file, and the files that are other than in the ROM apart from the steps of the history */
    kept: Map<number, Kept>; changed: Set<number>;
    /** What the store of changes holds for this ROM */
    work: Kept[];
}
let open: Open | undefined;
type Painted = Plane & { missing: number[] };
/** The scene that is shown, or the file that is shown as one */
interface Shown {
    /** Of the scene in the list; -1 for a file */
    index: number; scene: Scene;
    /** A file alone, and how it is shown */
    file?: Listed; mode: 'scene' | Mode;
    /** The cells of the map have no picture: nothing was chosen to draw them with */
    numbers: boolean;
    /** What the canvas shows of a file that is no map */
    still?: Picture; got: SceneFiles; views: Map<number, SceneFile>; board: Board; blend: Blend;
    maps: ({ load: Load; view: TilemapView } | undefined)[];
    planes: [Painted | undefined, Painted | undefined];
    /** The metatiles of each layer, 8 in a row, and how many there are */
    sheets: (HTMLCanvasElement | undefined)[]; counts: number[];
}
let shown: Shown | undefined, turn = 0;
/** What the editor has selected. The layer that is edited is always one that is shown */
const state = { layer: 1 as Layer, visible: [true, true] as [boolean, boolean], grid: false, blockView: false, block: 0, part: 0, row: 0, tile: 0, picked: false, flags: 0 };
/** The cells of the shown map name tiles: what is stamped is a tile with the selected palette row and flips, not a metatile */
const direct = () => shown?.mode === 'cells';

// What is drawn over the map and the canvases beside it takes its colors from the theme. Those canvases are navy in every
// theme (class gl-deep on the map's panel), so a color is read there once and is right for all themes.
const tones = new Map<string, string>();
/** A color of the theme as it is on navy, with an opacity from 0 to 1. @param name of the token without `--gl-` */
function tone(name: string, alpha = 1): string {
    let hex = tones.get(name);
    if (!hex) { hex = getComputedStyle($('panel-main')).getPropertyValue(`--gl-${name}`).trim(); tones.set(name, hex); }
    return alpha >= 1 ? hex : `${hex}${Math.round(alpha * 255).toString(16).padStart(2, '0')}`;
}
const planeOf = (board: Board, map: TilemapView | undefined, layer: number, forced?: boolean): Painted | undefined => map && { ...board.plane(map, layer, forced), missing: [...board.missing] };
const canvasOf = (picture: Picture) => { const canvas = el('canvas', '', { width: picture.width, height: picture.height }); canvas.getContext('2d')!.putImageData(new ImageData(picture.data, picture.width, picture.height), 0, 0); return canvas; };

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
    const { rom, info: romInfo } = result, map = list.maps.find(m => m.sha1 === romInfo.sha1);
    if (!map) return say(`No map of GaiaLabs knows this ROM (SHA-1 ${romInfo.sha1}). It may be another version of a game, or changed. Its bytes can be looked at in the ROM explorer.`, EXPLORE);
    rememberRom(map.sha1);
    const shelf = await library;
    await shelf?.add({ sha1: map.sha1, game: map.game, region: map.region, title: map.title, file: name, size: rom.length, ...handle && { handle } }).catch(() => { /* no store: it works without */ });
    say(`Reading the map of ${map.title} … The first time takes some seconds.`);
    const look = new SceneLook(() => ({ game: map.game, region: map.region, stamp: list.stamp, code: map.code, mapped: true, rom: rom.slice() }), `mapper ${SCAN_FORMAT} ${map.sha1} ${list.stamp}`);
    let scan: Scan;
    try { scan = await look.scan(); } catch (e) { look.close(); return say(`The map could not be read: ${(e as Error).message}`); }
    const files = scan.files ?? [], unread = scan.format !== undefined && scan.format !== scan.reads;
    if (!scan.scenes.length && !files.length) {
        look.close();
        return say(`${unread ? `The map of ${map.title} describes its scenes in a form that this page does not read yet (format ${scan.format}), and` : `The map of ${map.title} does not describe scenes yet, and`} none of its files has a view of a map, of tiles or of colors: there is nothing to edit here. The ROM can be looked at in the ROM explorer.`, EXPLORE);
    }
    open?.look.close();
    const kept = await work.list(map.sha1).catch(() => [] as Kept[]);
    open = { map, bytes: rom, look, scan, ids: sceneIds(scan.scenes), pool: new Map(), history: new History(), kept: new Map(kept.map(k => [k.file, k])), changed: new Set(), work: kept };
    shown = undefined; turn++;
    say('');
    fillScenes(); buildMarks(); clearScene(); updateUndoRedo();
    $('rom-title').textContent = map.title; $('btn-rom').title = `The ROM that is open: ${map.title}`;
    const copy = (await shelf?.list().catch(() => []))?.find(e => e.sha1 === map.sha1)?.copy;
    $('rom-keep').hidden = !shelf?.canCopy || !!copy; $('rom-kept').textContent = copy ? 'A copy of this ROM is kept in this browser.' : '';
    edit(true);
    info(`Loaded ${map.title}${scan.scenes.length ? '' : unread ? ` \u2014 its scenes are in a form that this page does not read yet (format ${scan.format}): ${files.length} file(s) can be opened one at a time` : ` \u2014 its map does not describe scenes yet: ${files.length} file(s) can be opened one at a time`}${kept.length ? ` \u2014 ${kept.length} changed file(s) kept in this browser` : ''}`);
    const wanted = readLink(location.hash), mine = wanted?.game === map.game && wanted.region === map.region ? wanted : undefined, at = mine?.scene ? open.ids.indexOf(mine.scene) : -1, one = mine?.file ? files.find(f => f.name === mine.file) : undefined;
    if (at >= 0) select(at); else if (one) selectFile(one); else document.title = `${map.title} | ${TITLE}`;
}
async function openFile(file: File, handle?: FileSystemFileHandle) {
    try { await openBytes(new Uint8Array(await file.arrayBuffer()), file.name, handle); } catch (e) { say(`The file could not be opened: ${(e as Error).message}`); }
}
async function openEntry(entry: Entry) {
    const shelf = await library, got = await shelf?.file(entry);
    if (!got || 'trouble' in got) return say({ moved: 'The file is not where it was. Open it again.', refused: 'The browser may not read the file. Open it again.', cleared: 'The browser has removed the copy. Open the file again.', none: 'Open the file of this ROM again: this browser has no copy of it.', read: 'The file could not be read.' }[got?.trouble ?? 'read']);
    await openFile(got.file, entry.handle);
}
/** Shows the editor, or the start screen */
function edit(on: boolean) {
    document.body.classList.toggle('editing', on); $('editor').hidden = !on;
    $('back').hidden = !open;
    if (!on) { document.title = TITLE; fillShelf(); }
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

// ---- Scenes ----
/** "#001 South Cape" where the name of a scene begins with its number, as the first Gaia Mapper listed them */
const numbered = (name: string) => /^Scene \$([0-9A-F]+)(?:, (.+))?$/i.exec(name);
const sceneLabel = (name: string) => { const m = numbered(name); return m ? `#${m[1].toUpperCase().padStart(3, '0')}${m[2] ? ` ${m[2]}` : ''}` : name; };
/** "South Cape (ID 1)", for the status bar */
const sceneWords = (name: string) => { const m = numbered(name); return m ? `${m[2] ?? `Scene ${m[1]}`} (ID ${parseInt(m[1], 16)})` : name; };
const sceneTitle = (name: string) => numbered(name)?.[2] ?? name;
/** "South Cape" for south_cape: the name of a group of the map, as the first Gaia Mapper wrote it */
const groupWords = (name: string) => name.split('_').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
/** The value of a file in the list of scenes */
const FILE = 'file:';
/**
 * The scenes, in the groups of the map where it has some, as the first Gaia Mapper listed them: a group begins with its
 * lowest scene number, and the groups follow by that number. Scenes that the map puts in no group come after them, and
 * behind those the files that can be opened alone, a group for each type in the game's own word.
 */
function fillScenes() {
    const select = $<HTMLSelectElement>('scene-selector'), scenes = open?.scan.scenes ?? [], files = open?.scan.files ?? [], groups = open?.scan.groups, nodes: HTMLElement[] = [];
    const grouped = new Map<string, { first: number; options: [number, HTMLOptionElement][] }>(), loose: HTMLOptionElement[] = [];
    scenes.forEach((s, i) => {
        const m = numbered(s.name), number = m ? parseInt(m[1], 16) : -1, group = groups?.[number], option = el('option', sceneLabel(s.name), { value: String(i) });
        if (!group) return void loose.push(option);
        const held = grouped.get(group) ?? { first: number, options: [] };
        held.first = Math.min(held.first, number); held.options.push([number, option]); grouped.set(group, held);
    });
    for (const [name, held] of [...grouped].sort(([, a], [, b]) => a.first - b.first)) {
        const into = el('optgroup', '', { label: groupWords(name) });
        // A scene and its variants stay together, in the order of the scan
        into.append(...held.options.sort(([a], [b]) => a - b).map(([, option]) => option));
        nodes.push(into);
    }
    nodes.push(...loose);
    const types = new Map<string, HTMLOptGroupElement>();
    for (const f of files) {
        if (!types.has(f.type)) { const made = el('optgroup', '', { label: `Files: ${f.type}` }); types.set(f.type, made); nodes.push(made); }
        types.get(f.type)!.append(el('option', f.name, { value: FILE + f.name }));
    }
    select.replaceChildren(el('option', scenes.length ? '-- Select Scene --' : '-- Select File --', { value: '' }), ...nodes);
    select.disabled = !open;
}
/** Steps of the history become part of what the files are: the history is for one scene, as it was */
function settle() {
    if (!open) return;
    for (const at of open.pool.keys()) if (open.history.changed(at)) open.changed.add(at);
    open.history.clear(); updateUndoRedo();
}
function clearScene() {
    CELL = 16; PICKER_COLS = 8;
    state.layer = 1; state.visible = [true, true]; state.block = state.part = state.row = state.tile = state.flags = 0; state.picked = false;
    setPatternMode(false); updateLayerButton(); updatePatternUI();
    view.show(undefined, true); $<HTMLButtonElement>('btn-export-image').disabled = true;
    for (const id of ['tileset-picker-canvas', 'gfx-canvas', 'palette-canvas']) { const canvas = $<HTMLCanvasElement>(id); canvas.width = canvas.height = 0; canvas.style.width = canvas.style.height = ''; }
    updateProps(); coords('--');
}

const select = async (index: number) => { const scene = open?.scan.scenes[index]; if (open && scene) await show({ index, scene, id: open.ids[index] }); };
/** A file alone: the scene that the file and the visitor's choices for it make */
async function selectFile(file: Listed) {
    if (!open) return;
    const scene = sceneOf(file, drawnWith.get(open.map.sha1, file.name), open.scan.files ?? []);
    await show({ index: -1, scene, file, id: `file ${file.name} ${scene.loads.map(l => `${l.kind} ${l.file} ${l.dest}`).join(', ')}` });
}
/** The board of a scene. A file alone has greys where no palette of the visitor's choice reaches */
function boardOf(scene: Scene, views: Map<number, SceneFile>, file?: Listed): Board {
    // How a game splits the tile numbers of its metatiles holds for a file too, where it is one that scenes load as metatiles
    const split = !file || modeOf(file) === 'blocks' || open?.scan.scenes.some(s => s.loads.some(l => l.kind === 'blocks' && l.file === file.at)) ? open?.scan.metatile : undefined;
    const board = new Board(scene, views, split);
    if (file) { const tiles = scene.loads.map(l => l.kind === 'tiles' ? views.get(l.file)?.view : undefined).find(v => v?.format === 'indexed-image'); greys(board, tiles?.format === 'indexed-image' ? tiles.bpp : 4); }
    return board;
}
/** What the status bar says of a file that was opened alone */
function fileWords(file: Listed, s: Shown): string {
    const map = s.maps[0]?.view, roles = rolesOf(file).filter(role => !s.scene.loads.some(l => l.kind === role && l.file !== file.at));
    return `${file.name} \u2014 ${file.type}${map ? `, ${map.width}\u00d7${map.height} cells of ${CELL} pixels` : ''}`
        + (s.mode === 'tiles' || s.mode === 'colors' ? '; shown here, not changed' : '')
        + (s.numbers ? '; drawn as numbers' : '') + (roles.length ? ` \u2014 choose a ${roles.map(r => ROLE_WORDS[r].toLowerCase()).join(', a ')} to draw it with in the Layer list` : '');
}
async function show({ index, scene, file, id }: { index: number; scene: Scene; file?: Listed; id: string }) {
    if (!open) return;
    const mine = ++turn, { look, map } = open, editor = $('editor'), title = file ? file.name : sceneTitle(scene.name), again = !!file && shown?.file?.at === file.at;
    editor.setAttribute('aria-busy', 'true');
    info(`Loading ${title}...`);
    const link = linkTo({ game: map.game, region: map.region, ...file ? { file: file.name } : { scene: id } });
    if (location.hash !== link) history.replaceState(null, '', link);
    document.title = `${file ? file.name : sceneLabel(scene.name)} | ${map.title} | ${TITLE}`;
    $<HTMLSelectElement>('scene-selector').value = file ? FILE + file.name : String(index);
    (await library)?.visit(map.sha1, file ? `file/${file.name}` : id).catch(() => { /* no store */ });
    let got: SceneFiles;
    try { got = await look.files(scene, id); } catch (e) { if (mine === turn) { editor.setAttribute('aria-busy', 'false'); info(`Failed to load ${title}: ${(e as Error).message}`); } return; }
    if (mine !== turn || open?.look !== look) return;
    settle();
    // A file that another scene has shown already is the same file here, with its changes
    const views = new Map<number, SceneFile>(), back: string[] = [];
    for (const [at, file] of got.files) {
        if (!open.pool.has(at)) {
            open.pool.set(at, file);
            const kept = open.kept.get(at);
            if (kept && kept.name === file.name && kept.view.format === file.view.format && file.save === true && !open.changed.has(at)) { file.view = kept.view; open.changed.add(at); back.push(file.name); }
        }
        views.set(at, open.pool.get(at)!);
    }
    // What is selected stays from scene to scene: the metatile and its part, the tile and the palette row.
    // Not where the next map is made of other things: a metatile is no tile
    const mode = file ? modeOf(file) : 'scene';
    if ((mode === 'cells') !== (shown?.mode === 'cells')) { state.block = state.part = state.tile = state.flags = 0; state.picked = false; }
    CELL = mode === 'cells' ? 8 : 16; PICKER_COLS = mode === 'cells' ? 16 : 8;
    state.layer = 1; state.visible = [true, true];
    setPatternMode(false);
    shown = { index, scene, file, mode, numbers: !!file && asNumbers(file, scene), got, views, board: boardOf(scene, views, file), blend: blendOf(scene.display), maps: [], planes: [undefined, undefined], sheets: [], counts: [] };
    rebuild();
    // A scene with a map for layer 2 only
    if (!layerAvailable(1) && layerAvailable(2)) state.layer = 2;
    updateLayerButton(); updatePatternUI();
    refreshAll(!again);
    editor.setAttribute('aria-busy', 'false');
    if ($('asset-dropdown').classList.contains('open')) buildAssets();
    const missing = new Set(shown.planes.flatMap(p => p?.missing ?? []));
    info(`Loaded: ${file ? fileWords(file, shown) : `${sceneWords(scene.name)} \u2014 ${describeBlend(shown.blend, [layerAvailable(1), layerAvailable(2)])}`}`
        + (got.skipped.length ? `; ${got.skipped.length} asset(s) not shown` : '') + (missing.size ? `; ${missing.size} tile(s) not loaded` : '') + (back.length ? ` \u2014 your changes to ${back.join(', ')} are back` : ''));
}
/** Paints the maps and the metatiles of the scene again from its files */
function rebuild(board = false) {
    if (!shown || !open) return;
    const { scene, views } = shown;
    if (board) shown.board = boardOf(scene, views, shown.file);
    // A map whose cells name tiles is no map of the contract, whose maps are made of metatiles: it is shown by this page
    const own = shown.mode === 'cells' ? scene.loads.find(l => l.kind === 'map') : undefined, cells = own && views.get(own.file)?.view;
    shown.maps = shown.mode === 'cells' ? [own && cells?.format === 'tilemap' ? { load: own, view: cells } : undefined, undefined] : [mapOf(scene, views, 1), mapOf(scene, views, 2)];
    repaintPlanes();
}
function repaintPlanes() {
    if (!shown) return;
    const { board, maps, scene } = shown;
    shown.planes = shown.numbers ? [undefined, undefined]
        : shown.mode === 'cells' ? [maps[0] && { ...cellsPlane(board, maps[0].view), missing: [...board.missing] }, undefined]
        : [planeOf(board, maps[0]?.view, 1, scene.display.forced?.[0]), planeOf(board, maps[1]?.view, 2, scene.display.forced?.[1])];
    repaintSheets();
}
/** What the picker offers: the metatiles of each layer; the tiles for a map whose cells name tiles; numbers where they have no picture */
function repaintSheets() {
    if (!shown) return;
    const { board, maps, mode } = shown, map = maps[0]?.view;
    shown.still = mode === 'tiles' ? scaled(paintMemory(board, state.row, false, 16).picture, 2) : mode === 'colors' ? colorsPicture(board) : undefined;
    shown.sheets = []; shown.counts = [];
    if (mode === 'tiles' || mode === 'colors' || (shown.file && !map)) return;
    if (shown.numbers && map) {
        const count = Math.ceil((Math.max(255, ...map.tiles.subarray(0, map.count)) + 1) / PICKER_COLS) * PICKER_COLS;
        shown.counts[0] = count; shown.sheets[0] = canvasOf(paintNumbers(countMap(count, PICKER_COLS), CELL));
    } else if (mode === 'cells') {
        const { picture, count } = paintMemory(board, state.row, false, PICKER_COLS);
        shown.counts[0] = count; shown.sheets[0] = count ? canvasOf(picture) : undefined;
    } else for (const layer of [1, 2]) {
        const { picture, count } = paintMetatiles(board, layer, 8);
        shown.counts[layer - 1] = count; shown.sheets[layer - 1] = count && picture.width && picture.height ? canvasOf(picture) : undefined;
    }
}
/** The 256 colors of a board, 16 in a row, as large as a metatile each; a color that nothing fills stays empty */
function colorsPicture(board: Board): Picture {
    const size = 16, picture = { width: 16 * size, height: 16 * size, data: new Uint8ClampedArray(16 * size * 16 * size * 4) };
    for (let c = 0; c < 256; c++) if (board.filled[c]) for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) picture.data.set([board.rgb[c * 3], board.rgb[c * 3 + 1], board.rgb[c * 3 + 2], 255], ((Math.floor(c / 16) * size + y) * picture.width + c % 16 * size + x) * 4);
    return picture;
}

// ---- Layers ----
// Both layers are drawn mixed on one canvas, but a change only ever touches the layer that is edited, whose metatiles
// fill the picker. That layer is always shown, and one layer always is.
const OTHER: Record<Layer, Layer> = { 1: 2, 2: 1 };
const layerAvailable = (layer: Layer) => !!shown?.maps[layer - 1];
const layerShown = (layer: Layer) => layerAvailable(layer) && state.visible[layer - 1];
const activeMap = () => shown?.maps[state.layer - 1];
function updateLayerButton() {
    const button = $('btn-layer');
    button.textContent = `Layer ${state.layer} \u25BE`; button.classList.toggle('active', state.layer === 2);
}
function setActiveLayer(layer: Layer) {
    if (state.layer === layer) return;
    state.layer = layer;
    updateLayerButton(); setPatternMode(false); updatePatternUI();
    updateProps();
    refreshPicker(); refreshGfx(); refreshPalette(); view.redraw();
}
/** After a layer is shown or hidden: place and zoom stay unless the picture has another size */
function applyVisibility() {
    showComposite(false);
    if ($('asset-dropdown').classList.contains('open')) buildAssets();
}
/** The pencil: this layer is edited. If only one layer is shown, the shown one changes places with it */
function selectLayerForEdit(layer: Layer) {
    if (!layerAvailable(layer)) return;
    const other = OTHER[layer];
    if (layerAvailable(other) && !(layerShown(layer) && layerShown(other))) { state.visible[layer - 1] = true; state.visible[other - 1] = false; }
    setActiveLayer(layer); applyVisibility();
}
/** The eye. Hiding the edited layer hands the editing to the other one; the last shown layer stays */
function toggleVisibility(layer: Layer) {
    if (!layerAvailable(layer)) return;
    const other = OTHER[layer];
    if (state.visible[layer - 1]) {
        if (!layerShown(other)) return info('At least one layer must stay visible');
        state.visible[layer - 1] = false;
        if (state.layer === layer) setActiveLayer(other);
    } else state.visible[layer - 1] = true;
    applyVisibility();
    const fit = describeLayerFit();
    if (fit) info(fit);
}

// ---- The map ----
// The canvas shows the mix, whose size is that of layer 1 whenever it is shown, else that of layer 2. A place of the
// pointer is a cell of the canvas. A layer takes it modulo its own size: a smaller layer 2 repeats under layer 1.
const area = () => view.width ? { w: Math.floor(view.width / CELL), h: Math.floor(view.height / CELL) } : undefined;
function toLayerCell(x: number, y: number): { x: number; y: number } | undefined {
    const a = area(), map = activeMap();
    if (!a || !map || x < 0 || y < 0 || x >= a.w || y >= a.h) return;
    return { x: x % map.view.width, y: y % map.view.height };
}
/** Every cell of the canvas that shows one cell of a layer */
function eachCanvasCell(layer: number, x: number, y: number, visit: (x: number, y: number) => void) {
    const a = area(), map = shown?.maps[layer - 1];
    if (!a || !map) return;
    for (let cy = y; cy < a.h; cy += map.view.height) for (let cx = x; cx < a.w; cx += map.view.width) visit(cx, cy);
}
const valueAt = (x: number, y: number) => { const map = activeMap(); return map ? map.view.tiles[y * map.view.width + x] : 0; };
function describeLayerFit(): string | undefined {
    const a = area(), map = activeMap();
    if (!a || !map) return;
    const mw = map.view.width / BLOCK, mh = map.view.height / BLOCK, aw = a.w / BLOCK, ah = a.h / BLOCK;
    if (mw === aw && mh === ah) return;
    const repeats = mw < aw || mh < ah, cropped = mw > aw || mh > ah;
    return `Layer ${state.layer} (${mw}\u00d7${mh}) ${repeats && cropped ? 'repeats and is cropped to' : repeats ? 'repeats across' : 'is cropped to'} the ${aw}\u00d7${ah} layer 1 area; ${repeats ? 'edits show at every repeat' : 'hide layer 1 to edit the rest'}`;
}
function mixedNow(part?: { left: number; top: number; width: number; height: number }): Picture | undefined {
    if (!shown) return;
    if (shown.still) return part ? undefined : shown.still;
    if (!shown.numbers) return mixed(shown.planes, [layerShown(1), layerShown(2)], shown.scene.display, shown.board.words, part);
    const map = shown.maps[0]?.view;
    if (!map) return;
    // One cell is asked for when it changed
    return part ? paintNumbers({ ...map, width: 1, height: 1, count: 1, tiles: Uint16Array.of(map.tiles[part.top / CELL * map.width + part.left / CELL]) }, CELL) : paintNumbers(map, CELL);
}
function showComposite(fit: boolean) {
    const picture = mixedNow();
    // The marked cell belongs to the picture as it was: another size, and it is gone
    if (!picture || picture.width !== view.width || picture.height !== view.height) hover.x = hover.y = -1;
    view.show(picture, fit);
    $<HTMLButtonElement>('btn-export-image').disabled = !picture;
}

/** A region of metatiles to stamp */
interface Pattern { width: number; height: number; tiles: number[]; sourceX: number; sourceY: number; /** The whole cells, where they name tiles and were taken from the map */ more?: Part[] }
/** What a cell can take of what is stamped: a format without palette rows or flips has none */
const fit = (view: TilemapView, cell: Partial<Part>): Partial<Part> => ({ ...cell.tile !== undefined && { tile: cell.tile }, ...view.palettes && cell.palette !== undefined && { palette: cell.palette }, ...view.flags && cell.flags !== undefined && { flags: cell.flags } });
/** What a click stamps: the selected metatile, or the selected tile with the selected palette row and flips */
const brush = (): Partial<Part> => direct() ? { tile: state.block, palette: state.row, flags: state.flags } : { tile: state.block };
const pickedWords = (block: number, part: number) => direct() ? `Picked tile ${hex(block, 3)}` : `Picked metatile ${block} quad ${part}`;
const pat = { mode: false, data: undefined as Pattern | undefined, selecting: false, sx: -1, sy: -1, ex: -1, ey: -1, stamping: false, ax: -1, ay: -1, tx: -1, ty: -1 };
const paint = { on: false, ax: -1, ay: -1, ex: -1, ey: -1, dragged: false };
const hover = { x: -1, y: -1 };
/** Where the pattern comes from, for the picker: the map, or a region of the picker */
let patternSource: undefined | 'map' | { c1: number; r1: number; c2: number; r2: number };

function setPatternMode(on: boolean) {
    pat.mode = on;
    if (!on) { pat.data = undefined; pat.selecting = pat.stamping = false; pat.sx = pat.sy = pat.ex = pat.ey = pat.tx = pat.ty = -1; }
}
function setExternalPattern(tiles: number[], width: number, height: number) {
    pat.mode = true; pat.data = { width, height, tiles, sourceX: -1, sourceY: -1 };
    pat.selecting = pat.stamping = false; pat.sx = pat.sy = pat.ex = pat.ey = pat.tx = pat.ty = -1;
}
function finalizePatternSelection() {
    const a = area();
    if (!pat.selecting || !activeMap() || !a) { pat.selecting = false; return; }
    const x1 = Math.max(0, Math.min(pat.sx, pat.ex)), y1 = Math.max(0, Math.min(pat.sy, pat.ey)), x2 = Math.min(a.w - 1, Math.max(pat.sx, pat.ex)), y2 = Math.min(a.h - 1, Math.max(pat.sy, pat.ey));
    const w = x2 - x1 + 1, h = y2 - y1 + 1;
    pat.selecting = false;
    if (w <= 1 && h <= 1) return;
    const tiles: number[] = [], map = activeMap()!.view, more: Part[] = [];
    for (let y = y1; y <= y2; y++) for (let x = x1; x <= x2; x++) { const cell = toLayerCell(x, y); tiles.push(cell ? valueAt(cell.x, cell.y) : 0); more.push(cell ? cellOf(map, cell.y * map.width + cell.x) : { tile: 0, palette: 0, flags: 0 }); }
    pat.data = { width: w, height: h, tiles, sourceX: x1, sourceY: y1, ...direct() && { more } };
    info(`Pattern selected: ${w}\u00d7${h} tiles`);
}
const baseCursor = () => pat.mode && pat.data ? 'copy' : 'crosshair';
function updatePatternUI() {
    const button = $('btn-pattern'), canvas = $('main-canvas');
    button.classList.toggle('active', pat.mode); button.setAttribute('aria-pressed', String(pat.mode));
    canvas.style.cursor = baseCursor();
    canvas.classList.toggle('pattern-stamp', pat.mode && !!pat.data);
    if (!pat.mode || !pat.data) patternSource = undefined;
    refreshPicker();
}

function onHover(px: number, py: number) {
    if (!activeMap()) { hover.x = hover.y = -1; return; }
    const x = Math.floor(px / CELL), y = Math.floor(py / CELL), cell = toLayerCell(x, y);
    if (!cell) { hover.x = hover.y = -1; return; }
    hover.x = x; hover.y = y;
    const wrapped = cell.x !== x || cell.y !== y ? ` (wrapped from ${x}, ${y})` : '';
    coords(direct() ? `Map (${cell.x}, ${cell.y})${wrapped} Tile: ${hex(valueAt(cell.x, cell.y), 3)}`
        : `Map (${cell.x}, ${cell.y})${wrapped} Block (${Math.floor(cell.x / BLOCK)}, ${Math.floor(cell.y / BLOCK)}) Cell (${cell.x % BLOCK}, ${cell.y % BLOCK}) Tile: ${valueAt(cell.x, cell.y)}`);
}
function onClick(px: number, py: number, button: number) {
    if (!activeMap() || !shown) return;
    const x = Math.floor(px / CELL), y = Math.floor(py / CELL), cell = toLayerCell(x, y);
    if (!cell) return;
    if (button === 0) {
        if (pat.mode && pat.data) {
            // A pattern is stamped over a region: nothing is written before the button is let go
            if (!pat.stamping) { pat.ax = x; pat.ay = y; pat.stamping = true; }
            pat.tx = x; pat.ty = y;
        } else if (pat.mode) {
            if (!pat.selecting) { pat.selecting = true; pat.sx = x; pat.sy = y; }
            pat.ex = x; pat.ey = y;
        } else {
            if (!paint.on) { paint.on = true; paint.ax = x; paint.ay = y; paint.dragged = false; }
            paint.ex = x; paint.ey = y;
            if (x !== paint.ax || y !== paint.ay) paint.dragged = true;
        }
    } else if (button === 2) {
        const block = valueAt(cell.x, cell.y), part = (py % CELL >= CELL / 2 ? 2 : 0) | (px % CELL >= CELL / 2 ? 1 : 0);
        if (pat.mode) { setPatternMode(false); updatePatternUI(); info('Pattern mode OFF'); }
        // A cell that names a tile is taken whole: its palette row and its flips are stamped with the tile
        if (direct()) { const map = activeMap()!.view, got = cellOf(map, cell.y * map.width + cell.x); state.row = got.palette; state.flags = got.flags; }
        selected(block, part);
        info(pickedWords(block, part));
    }
}
/** Writes a value into every cell of a rectangle of the canvas, on the edited layer: one step. Where a smaller layer repeats, the last cell wins */
function writeRegion(x1: number, y1: number, x2: number, y2: number, value: (x: number, y: number) => Partial<Part>) {
    const map = activeMap();
    if (!open || !map || !changeable(map.load.file)) return;
    const made = new Stroke(map.load.file, '');
    for (let y = y1; y <= y2; y++) for (let x = x1; x <= x2; x++) { const cell = toLayerCell(x, y); if (cell) made.set(map.view, cell.y * map.view.width + cell.x, fit(map.view, value(x, y))); }
    const change = made.change;
    if (change?.kind === 'cells') commit({ ...change, what: `Stamp ${change.cells.length} tile(s) on layer ${state.layer}` });
}
const stampRegion = () => { const a = area(); return pat.stamping && pat.data && a && pat.ax >= 0 && pat.tx >= 0 ? { x1: Math.max(0, Math.min(pat.ax, pat.tx)), y1: Math.max(0, Math.min(pat.ay, pat.ty)), x2: Math.min(a.w - 1, Math.max(pat.ax + pat.data.width - 1, pat.tx)), y2: Math.min(a.h - 1, Math.max(pat.ay + pat.data.height - 1, pat.ty)) } : undefined; };
const paintRegion = () => { const a = area(); return paint.on && a ? { x1: Math.max(0, Math.min(paint.ax, paint.ex)), y1: Math.max(0, Math.min(paint.ay, paint.ey)), x2: Math.min(a.w - 1, Math.max(paint.ax, paint.ex)), y2: Math.min(a.h - 1, Math.max(paint.ay, paint.ey)) } : undefined; };
const patternIndex = (p: Pattern, ax: number, ay: number, x: number, y: number) => ((y - ay) % p.height + p.height) % p.height * p.width + ((x - ax) % p.width + p.width) % p.width;
const patternAt = (p: Pattern, ax: number, ay: number, x: number, y: number) => p.tiles[patternIndex(p, ax, ay, x, y)];
/** The cell that a pattern stamps at a place: taken from the map it is the cell as it was there */
const patternCell = (p: Pattern, ax: number, ay: number, x: number, y: number): Partial<Part> => p.more?.[patternIndex(p, ax, ay, x, y)] ?? { ...brush(), tile: patternAt(p, ax, ay, x, y) };
/** The left button is let go: what was dragged is done */
function onDragEnd() {
    if (pat.selecting) { finalizePatternSelection(); updatePatternUI(); return view.redraw(); }
    if (pat.stamping) {
        const region = stampRegion(), p = pat.data, ax = pat.ax, ay = pat.ay;
        pat.stamping = false; pat.tx = pat.ty = -1;
        if (region && p) writeRegion(region.x1, region.y1, region.x2, region.y2, (x, y) => patternCell(p, ax, ay, x, y));
    } else if (paint.on) {
        const region = paintRegion(), cell = brush();
        paint.on = paint.dragged = false; paint.ex = paint.ey = -1;
        if (region) writeRegion(region.x1, region.y1, region.x2, region.y2, () => cell);
    }
    updatePatternUI(); view.redraw();
}

/** A metatile of the edited layer drawn at a cell of the canvas, and at every other cell that shows the same cell of the layer */
function drawPreview(ink: CanvasRenderingContext2D, block: number, x: number, y: number) {
    const sheet = shown?.sheets[state.layer - 1], cell = toLayerCell(x, y);
    if (!sheet || !cell) return;
    eachCanvasCell(state.layer, cell.x, cell.y, (cx, cy) => ink.drawImage(sheet, block % PICKER_COLS * CELL, Math.floor(block / PICKER_COLS) * CELL, CELL, CELL, cx * CELL, cy * CELL, CELL, CELL));
}
function drawOverlay(ink: CanvasRenderingContext2D, zoom: number) {
    const map = activeMap(), a = area();
    if (!map || !a || !shown) return;
    const width = a.w * CELL, height = a.h * CELL, box = (x1: number, y1: number, x2: number, y2: number): [number, number, number, number] => [x1 * CELL, y1 * CELL, (x2 - x1 + 1) * CELL, (y2 - y1 + 1) * CELL];
    if (state.blockView) {
        const flags = blockFlags();
        ink.fillStyle = tone('ember', 0.35);
        for (let y = 0; y < a.h; y++) for (let x = 0; x < a.w; x++) {
            const mask = flags[map.view.tiles[y % map.view.height * map.view.width + x % map.view.width]];
            if (!mask) continue;
            const px = x * CELL, py = y * CELL;
            if (mask & 1) ink.fillRect(px, py, 8, 8);
            if (mask & 2) ink.fillRect(px + 8, py, 8, 8);
            if (mask & 4) ink.fillRect(px, py + 8, 8, 8);
            if (mask & 8) ink.fillRect(px + 8, py + 8, 8, 8);
        }
    }
    if (state.grid) {
        ink.strokeStyle = tone('on-dark', 0.3); ink.lineWidth = 1 / zoom;
        for (let x = CELL; x < width; x += CELL) { ink.beginPath(); ink.moveTo(x, 0); ink.lineTo(x, height); ink.stroke(); }
        for (let y = CELL; y < height; y += CELL) { ink.beginPath(); ink.moveTo(0, y); ink.lineTo(width, y); ink.stroke(); }
    }
    // Where a pattern was taken from the map
    if (pat.mode && pat.data && !pat.selecting && pat.data.sourceX >= 0 && pat.data.sourceX < a.w && pat.data.sourceY < a.h) {
        const { sourceX, sourceY, width: w, height: h } = pat.data, at = box(sourceX, sourceY, sourceX + w - 1, sourceY + h - 1);
        ink.fillStyle = tone('link', 0.1); ink.fillRect(...at);
        ink.strokeStyle = tone('link', 0.8); ink.lineWidth = 2 / zoom; ink.setLineDash([4 / zoom, 4 / zoom]); ink.strokeRect(...at); ink.setLineDash([]);
    }
    if (pat.selecting && pat.sx >= 0) {
        const at = box(Math.min(pat.sx, pat.ex), Math.min(pat.sy, pat.ey), Math.max(pat.sx, pat.ex), Math.max(pat.sy, pat.ey));
        ink.fillStyle = tone('on-dark', 0.06); ink.fillRect(...at);
        ink.strokeStyle = tone('on-dark', 0.9); ink.lineWidth = 2 / zoom; ink.setLineDash([6 / zoom, 3 / zoom]); ink.strokeRect(...at); ink.setLineDash([]);
    }
    const stamp = stampRegion();
    if (stamp && pat.data) {
        ink.globalAlpha = 0.75;
        for (let y = stamp.y1; y <= stamp.y2; y++) for (let x = stamp.x1; x <= stamp.x2; x++) drawPreview(ink, patternAt(pat.data, pat.ax, pat.ay, x, y), x, y);
        ink.globalAlpha = 1;
        ink.strokeStyle = tone('gold', 0.9); ink.lineWidth = 2 / zoom; ink.setLineDash([4 / zoom, 2 / zoom]); ink.strokeRect(...box(stamp.x1, stamp.y1, stamp.x2, stamp.y2)); ink.setLineDash([]);
    }
    // A pattern that is not dragged follows the pointer
    if (pat.mode && pat.data && !pat.selecting && !pat.stamping && hover.x >= 0) {
        const { width: w, height: h } = pat.data;
        ink.globalAlpha = 0.55;
        for (let y = hover.y; y < hover.y + h; y++) for (let x = hover.x; x < hover.x + w; x++) drawPreview(ink, patternAt(pat.data, hover.x, hover.y, x, y), x, y);
        ink.globalAlpha = 1;
        ink.strokeStyle = tone('gold', 0.8); ink.lineWidth = 2 / zoom; ink.strokeRect(hover.x * CELL, hover.y * CELL, w * CELL, h * CELL);
    }
    const region = paint.dragged ? paintRegion() : undefined;
    if (region) {
        ink.globalAlpha = 0.75;
        for (let y = region.y1; y <= region.y2; y++) for (let x = region.x1; x <= region.x2; x++) drawPreview(ink, state.block, x, y);
        ink.globalAlpha = 1;
        ink.strokeStyle = tone('link', 0.9); ink.lineWidth = 2 / zoom; ink.strokeRect(...box(region.x1, region.y1, region.x2, region.y2));
    }
    if (hover.x >= 0 && !pat.stamping && !paint.dragged && !(pat.mode && pat.data)) {
        ink.lineWidth = 1.5 / zoom;
        const cell = toLayerCell(hover.x, hover.y);
        if (cell) { ink.strokeStyle = tone('gold-lit', 0.3); eachCanvasCell(state.layer, cell.x, cell.y, (x, y) => { if (x !== hover.x || y !== hover.y) ink.strokeRect(x * CELL, y * CELL, CELL, CELL); }); }
        ink.strokeStyle = tone('gold-lit', 0.7); ink.strokeRect(hover.x * CELL, hover.y * CELL, CELL, CELL);
    }
}

const view = new CanvasView($<HTMLCanvasElement>('main-canvas'), {
    hover: (x, y) => { onHover(x, y); view.redraw(); },
    click: (x, y, button) => { onClick(x, y, button); view.redraw(); },
    draw: drawOverlay,
    dragEnd: onDragEnd,
    rightDragStart: (x, y) => { if (!activeMap()) return; pat.mode = true; pat.data = undefined; pat.selecting = true; pat.stamping = false; pat.sx = pat.ex = Math.floor(x / CELL); pat.sy = pat.ey = Math.floor(y / CELL); view.redraw(); },
    rightDrag: (x, y) => { if (pat.selecting) { pat.ex = Math.floor(x / CELL); pat.ey = Math.floor(y / CELL); } },
    rightDragEnd: () => { finalizePatternSelection(); if (pat.data) patternSource = 'map'; updatePatternUI(); view.redraw(); },
});
addEventListener('keydown', e => { if (e.key === 'Control') $('main-canvas').style.cursor = 'copy'; });
addEventListener('keyup', e => { if (e.key === 'Control') $('main-canvas').style.cursor = baseCursor(); });
// A canvas takes the keyboard only when the keyboard goes there (Tab), never by a click
for (const id of ['main-canvas', 'tileset-picker-canvas']) $(id).addEventListener('focus', () => { if (!$(id).matches(':focus-visible')) $(id).blur(); });
// The same with the keyboard: the arrow keys move the marker that the pointer moves
$('main-canvas').addEventListener('keydown', e => {
    const a = area();
    if (!a || e.ctrlKey || e.metaKey || e.altKey) return;
    const move = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, [number, number]>)[e.key];
    const at = { x: Math.max(0, hover.x), y: Math.max(0, hover.y) }, px = at.x * CELL + 4, py = at.y * CELL + 4;
    if (move) { const x = Math.max(0, Math.min(a.w - 1, at.x + move[0])), y = Math.max(0, Math.min(a.h - 1, at.y + move[1])); onHover(x * CELL, y * CELL); view.reveal(x * CELL, y * CELL, CELL); view.redraw(); }
    else if (e.key === 'Enter' || e.key === ' ') { onHover(px, py); onClick(px, py, 0); onDragEnd(); }
    else if (e.key === 'i' || e.key === 'I') { onHover(px, py); onClick(px, py, 2); view.redraw(); }
    else if (e.key === '+' || e.key === '=') view.zoomBy(1);
    else if (e.key === '-') view.zoomBy(-1);
    else return;
    e.preventDefault();
});

// ---- The metatiles of the edited layer ----
const pick = { dragging: false, c1: -1, r1: -1, c2: -1, r2: -1 };
/** Which parts of each metatile carry the first mark of the game: bit 0 top left to bit 3 bottom right */
function blockFlags(): number[] {
    const mask = open?.scan.metatile?.marks[0]?.mask;
    return mask ? (shown?.board.blocks.get(state.layer) ?? []).map(cells => cells ? cells.reduce((bits, cell, i) => cell.tile & mask ? bits | 1 << i : bits, 0) : 0) : [];
}
/** Fits a canvas of a side panel to its panel, as wide as the panel lets it be. @returns its size in CSS pixels, and its pen */
function fitPanel(canvas: HTMLCanvasElement, width: number, height: number, scaled = true) {
    const dpr = devicePixelRatio || 1, scale = scaled ? ((canvas.parentElement?.clientWidth ?? 200) - 12) / width : 1, w = Math.floor(width * scale), h = Math.floor(height * scale);
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); canvas.style.width = `${w}px`; canvas.style.height = `${h}px`;
    const ink = canvas.getContext('2d')!;
    ink.setTransform(dpr, 0, 0, dpr, 0, 0); ink.imageSmoothingEnabled = false; ink.clearRect(0, 0, w, h);
    return { ink, w, h };
}
function gridLines(ink: CanvasRenderingContext2D, w: number, h: number, size: number, cols: number, rows: number) {
    ink.strokeStyle = tone('on-dark', 0.35); ink.lineWidth = 1;
    for (let c = 1; c < cols; c++) { ink.beginPath(); ink.moveTo(c * size, 0); ink.lineTo(c * size, h); ink.stroke(); }
    for (let r = 1; r < rows; r++) { ink.beginPath(); ink.moveTo(0, r * size); ink.lineTo(w, r * size); ink.stroke(); }
}
function refreshPicker() {
    const canvas = $<HTMLCanvasElement>('tileset-picker-canvas'), sheet = shown?.sheets[state.layer - 1];
    $('picker-text').textContent = direct() ? `The tiles that the map can show, ${PICKER_COLS} in a row. A click selects one to stamp. The arrow keys move the selection.` : PICKER_TEXT;
    // Nothing to pick from: a sheet of tiles or colors is shown, or a scene without metatiles
    if (!sheet) { if (shown) { canvas.width = canvas.height = 0; canvas.style.width = canvas.style.height = ''; } return; }
    const rows = sheet.height / CELL, { ink, w, h } = fitPanel(canvas, sheet.width, sheet.height), size = w / PICKER_COLS, half = size / 2;
    ink.drawImage(sheet, 0, 0, w, h);
    if (state.blockView) {
        ink.fillStyle = tone('ember', 0.35);
        blockFlags().forEach((mask, m) => {
            if (!mask) return;
            const x = m % PICKER_COLS * size, y = Math.floor(m / PICKER_COLS) * size;
            if (mask & 1) ink.fillRect(x, y, half, half);
            if (mask & 2) ink.fillRect(x + half, y, half, half);
            if (mask & 4) ink.fillRect(x, y + half, half, half);
            if (mask & 8) ink.fillRect(x + half, y + half, half, half);
        });
    }
    if (state.grid) gridLines(ink, w, h, size, PICKER_COLS, rows);
    // The selected metatile and its part; not while a pattern is stamped
    if (!patternSource) {
        const x = state.block % PICKER_COLS * size, y = Math.floor(state.block / PICKER_COLS) * size;
        ink.strokeStyle = tone('link'); ink.lineWidth = 2; ink.strokeRect(x + 1, y + 1, size - 2, size - 2);
        ink.strokeStyle = direct() ? 'transparent' : tone('gold'); ink.lineWidth = 1.5; ink.strokeRect(x + (state.part & 1) * half + 1, y + (state.part >> 1 & 1) * half + 1, half - 2, half - 2);
    }
    const region = (r: { c1: number; r1: number; c2: number; r2: number }, fill: string, line: string) => {
        ink.fillStyle = fill; ink.fillRect(r.c1 * size, r.r1 * size, (r.c2 - r.c1 + 1) * size, (r.r2 - r.r1 + 1) * size);
        ink.strokeStyle = line; ink.lineWidth = 2; ink.setLineDash([4, 3]); ink.strokeRect(r.c1 * size + 1, r.r1 * size + 1, (r.c2 - r.c1 + 1) * size - 2, (r.r2 - r.r1 + 1) * size - 2); ink.setLineDash([]);
    };
    if (patternSource && typeof patternSource === 'object') region(patternSource, tone('link', 0.1), tone('link', 0.8));
    if (pick.dragging && pick.c1 >= 0) region({ c1: Math.min(pick.c1, pick.c2), r1: Math.min(pick.r1, pick.r2), c2: Math.max(pick.c1, pick.c2), r2: Math.max(pick.r1, pick.r2) }, tone('gold', 0.15), tone('gold', 0.9));
}
{
    const canvas = $<HTMLCanvasElement>('tileset-picker-canvas');
    const at = (clientX: number, clientY: number) => {
        const box = canvas.getBoundingClientRect(), x = clientX - box.left, y = clientY - box.top, size = box.width / PICKER_COLS, rows = Math.max(1, Math.ceil((shown?.counts[state.layer - 1] ?? 0) / PICKER_COLS));
        const col = Math.max(0, Math.min(PICKER_COLS - 1, Math.floor(x / size))), row = Math.max(0, Math.min(rows - 1, Math.floor(y / size)));
        return { col, row, block: row * PICKER_COLS + col, part: (y - row * size >= size / 2 ? 2 : 0) | (x - col * size >= size / 2 ? 1 : 0) };
    };
    const take = (clientX: number, clientY: number) => {
        const { block, part } = at(clientX, clientY);
        if (!shown || block >= (shown.counts[state.layer - 1] ?? 0)) return;
        selected(block, part); info(pickedWords(block, state.part));
    };
    /** Ends a press of the right button that is under way; set while there is one */
    let rightUp: ((clientX: number, clientY: number) => void) | undefined;
    // The menu never opens. Where the page is asked for it and never saw the right button go up, that is the click
    canvas.addEventListener('contextmenu', e => { e.preventDefault(); if (!(e.buttons & 2)) rightUp?.(e.clientX, e.clientY); });
    canvas.addEventListener('mousedown', e => {
        if (e.button === 0) {
            // The left button takes what is under it, also while it is moved
            e.preventDefault(); take(e.clientX, e.clientY);
            const move = (me: MouseEvent) => take(me.clientX, me.clientY), up = () => { removeEventListener('mousemove', move); removeEventListener('mouseup', up); };
            addEventListener('mousemove', move); addEventListener('mouseup', up);
        } else if (e.button === 2) {
            // The right button takes one too; dragged, it takes a region of metatiles as a pattern
            e.preventDefault();
            const from = at(e.clientX, e.clientY), x0 = e.clientX, y0 = e.clientY;
            let started = false;
            const move = (me: MouseEvent) => {
                if (!(me.buttons & 2)) return rightUp?.(me.clientX, me.clientY);
                if (!started) { if ((me.clientX - x0) ** 2 + (me.clientY - y0) ** 2 < 36) return; started = true; pick.dragging = true; pick.c1 = from.col; pick.r1 = from.row; }
                const to = at(me.clientX, me.clientY); pick.c2 = to.col; pick.r2 = to.row; refreshPicker();
            };
            const up = (ue: MouseEvent) => { if (ue.button === 2) rightUp?.(ue.clientX, ue.clientY); };
            rightUp = (clientX, clientY) => {
                const ue = { clientX, clientY };
                rightUp = undefined;
                removeEventListener('mousemove', move); removeEventListener('mouseup', up);
                pick.dragging = false;
                const c1 = Math.min(pick.c1, pick.c2), r1 = Math.min(pick.r1, pick.r2), c2 = Math.max(pick.c1, pick.c2), r2 = Math.max(pick.r1, pick.r2), w = c2 - c1 + 1, h = r2 - r1 + 1;
                pick.c1 = pick.c2 = -1;
                if (!started || w <= 1 && h <= 1) { take(ue.clientX, ue.clientY); return refreshPicker(); }
                const tiles: number[] = [];
                for (let r = r1; r <= r2; r++) for (let c = c1; c <= c2; c++) tiles.push(r * PICKER_COLS + c);
                setExternalPattern(tiles, w, h); patternSource = { c1, r1, c2, r2 };
                updatePatternUI(); view.redraw();
                info(`Pattern selected from tileset: ${w}\u00d7${h} ${direct() ? 'tiles' : 'metatiles'}`);
            };
            addEventListener('mousemove', move); addEventListener('mouseup', up);
        }
    });
    // With the keyboard: the arrow keys move the selection, the keys 1 to 4 choose the part
    canvas.addEventListener('keydown', e => {
        const count = shown?.counts[state.layer - 1] ?? 0, step = ({ ArrowLeft: -1, ArrowRight: 1, ArrowUp: -PICKER_COLS, ArrowDown: PICKER_COLS } as Record<string, number>)[e.key];
        if (!count || e.ctrlKey || e.altKey || e.metaKey) return;
        if (step) { const to = state.block + step; if (to >= 0 && to < count) { selected(to, state.part); info(pickedWords(to, state.part)); } }
        else if (/^[1-4]$/.test(e.key) && !direct()) { selected(state.block, Number(e.key) - 1); info(pickedWords(state.block, state.part)); }
        else return;
        e.preventDefault();
    });
}
/** Another metatile, or another part of it, is the selected one */
function selected(block: number, part: number) {
    state.block = block; state.part = direct() ? 0 : part; state.picked = true;
    if (pat.mode) { setPatternMode(false); updatePatternUI(); }
    updateProps(); syncGfxAndPalette();
    refreshPicker(); refreshGfx(); refreshPalette(); view.redraw();
}

// ---- The selected part of a metatile ----
/** The cell of the selected part, the sheet it comes from, and where it is in that sheet */
function partNow() {
    if (!shown || !open) return;
    const cell = shown.board.blocks.get(state.layer)?.[state.block]?.[state.part], from = sourceOf(shown.scene, shown.views, 'blocks', state.block, { layer: state.layer });
    return cell && from?.view.format === 'tilemap' ? { cell, load: from.load, sheet: from.view, at: from.at, facts: factsOf(shown.board, cell, state.layer, open.scan.metatile) } : undefined;
}
/** The tiles that the metatiles of the edited layer can show: the first one in video memory, and the mask of their numbers */
function reach() {
    const board = shown?.board, zero = { palette: 0, flags: 0 };
    return board ? { page: board.tileOf({ tile: 0, ...zero }, state.layer), mask: board.tileOf({ tile: 0xFFFF, ...zero }, 1) } : { page: 0, mask: 0x1FF };
}
/** The tile and the palette row of the selected part become the selected ones of the side panels */
function syncGfxAndPalette() {
    if (direct()) { state.tile = state.block; return; }
    const now = partNow();
    if (!now) return;
    state.tile = now.facts.shown - reach().page; state.row = now.facts.row;
}
/** The words that the marks of a game's metatiles get here */
const MARK_WORDS: Record<string, string> = { solid: 'Block' };
function buildMarks() {
    const used = new Set(['h', 'v', 'p']);
    $('prop-marks').replaceChildren(...(open?.scan.metatile?.marks ?? []).map(mark => {
        const word = MARK_WORDS[mark.name] ?? mark.name.replace(/^./, c => c.toUpperCase()), key = word[0].toLowerCase(), free = !used.has(key);
        used.add(key);
        const label = document.createElement('label'), box = document.createElement('input');
        box.type = 'checkbox'; box.value = String(mark.mask); box.addEventListener('change', onPropChange);
        if (free) { box.dataset.key = key; label.title = `Alt+${key.toUpperCase()}`; label.append(box, ' ', el('u', word[0]), word.slice(1)); } else label.append(box, ` ${word}`);
        return label;
    }));
    const first = open?.scan.metatile?.marks[0], button = $<HTMLButtonElement>('btn-block-view');
    button.disabled = !first;
}
const markBoxes = () => [...$('prop-marks').querySelectorAll('input')];
function updateProps() {
    if (direct()) return brushProps();
    const now = partNow(), boxes = [$<HTMLInputElement>('prop-hflip'), $<HTMLInputElement>('prop-vflip'), $<HTMLInputElement>('prop-priority'), ...markBoxes(), $<HTMLInputElement>('prop-tile'), $<HTMLSelectElement>('prop-row')];
    const file = now && shown?.views.get(now.load.file);
    for (const box of boxes) box.disabled = !now || file?.save !== true;
    const told = now && state.picked;
    $('prop-tile-index').textContent = told ? hex(now.facts.tile, 3) : '--'; $('prop-palette-index').textContent = told ? String(now.facts.row) : '--';
    if (!now) { for (const box of boxes) if (box instanceof HTMLInputElement && box.type === 'checkbox') box.checked = false; return; }
    $<HTMLInputElement>('prop-hflip').checked = now.facts.flipX; $<HTMLInputElement>('prop-vflip').checked = now.facts.flipY; $<HTMLInputElement>('prop-priority').checked = now.facts.priority;
    for (const box of markBoxes()) box.checked = !!(now.cell.tile & Number(box.value));
    $<HTMLInputElement>('prop-tile').value = String(now.facts.tile); $<HTMLInputElement>('prop-tile').max = String(open?.scan.metatile?.tile ?? 0x3FF); $<HTMLSelectElement>('prop-row').value = String(now.facts.row);
}
/** Where the cells of the map name tiles, the properties are those of what is stamped: the format of the map says which there are */
function brushProps() {
    const map = activeMap(), can = !!map && shown?.views.get(map.load.file)?.save === true, flips = can && !!map.view.flags, rows = can && !!map.view.palettes;
    for (const [id, bit] of [['prop-hflip', 1], ['prop-vflip', 2], ['prop-priority', 4]] as const) { const box = $<HTMLInputElement>(id); box.disabled = !flips; box.checked = flips && !!(state.flags & bit); }
    for (const box of markBoxes()) { box.disabled = true; box.checked = false; }
    $<HTMLInputElement>('prop-tile').disabled = !can; $<HTMLSelectElement>('prop-row').disabled = !rows;
    $('prop-tile-index').textContent = state.picked ? hex(state.block, 3) : '--'; $('prop-palette-index').textContent = state.picked && rows ? String(state.row) : '--';
    $<HTMLInputElement>('prop-tile').value = String(state.block); $<HTMLInputElement>('prop-tile').max = String(0xFFFF); $<HTMLSelectElement>('prop-row').value = String(state.row);
}
/** One step on the selected part of the metatile. @returns whether something changed */
function changePart(cell: (now: Part) => Partial<Part> | undefined): boolean {
    const now = partNow();
    if (!now || !open || !changeable(now.load.file)) { updateProps(); return false; }
    const to = cell(now.cell), made = new Stroke(now.load.file, `Edit layer ${state.layer} tileset entry ${state.block * 4 + state.part}`);
    try { if (to) made.set(now.sheet, blockCell(now.sheet, now.at, state.part), to); } catch (e) { info((e as Error).message); }
    const change = made.change;
    if (!change) { updateProps(); return false; }
    commit(change);
    return true;
}
function onPropChange() {
    if (direct()) { state.flags = ($<HTMLInputElement>('prop-hflip').checked ? 1 : 0) | ($<HTMLInputElement>('prop-vflip').checked ? 2 : 0) | ($<HTMLInputElement>('prop-priority').checked ? 4 : 0); return view.redraw(); }
    changePart(now => {
        let tile = now.tile;
        for (const box of markBoxes()) tile = box.checked ? tile | Number(box.value) : tile & ~Number(box.value);
        return { tile, flags: ($<HTMLInputElement>('prop-hflip').checked ? 1 : 0) | ($<HTMLInputElement>('prop-vflip').checked ? 2 : 0) | ($<HTMLInputElement>('prop-priority').checked ? 4 : 0) };
    });
}
for (const id of ['prop-hflip', 'prop-vflip', 'prop-priority']) $(id).addEventListener('change', onPropChange);
$<HTMLSelectElement>('prop-row').replaceChildren(...Array.from({ length: 8 }, (_, r) => el('option', String(r), { value: String(r) })));
$('prop-row').addEventListener('change', () => selectPalette(Number($<HTMLSelectElement>('prop-row').value)));
$('prop-tile').addEventListener('change', () => {
    const n = Number($<HTMLInputElement>('prop-tile').value), mask = direct() ? 0xFFFF : open?.scan.metatile?.tile ?? 0xFFFF;
    if (!Number.isInteger(n) || n < 0 || n > mask) { info(`A tile number is a whole number from 0 to ${mask}`); return updateProps(); }
    if (direct()) return selected(n, 0);
    if (changePart(now => ({ tile: now.tile & ~mask | n }))) syncGfxAndPalette();
    refreshGfx();
});
// Alt and a letter turn a property on or off
addEventListener('keydown', e => {
    if (!e.altKey || $('editor').hidden) return;
    const tag = document.activeElement?.tagName, key = e.key.toLowerCase();
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
    const box = ({ h: $<HTMLInputElement>('prop-hflip'), v: $<HTMLInputElement>('prop-vflip'), p: $<HTMLInputElement>('prop-priority') } as Record<string, HTMLInputElement>)[key] ?? markBoxes().find(b => b.dataset.key === key);
    if (!box || box.disabled) return;
    e.preventDefault(); box.checked = !box.checked; onPropChange();
});

// ---- The tiles in video memory ----
const GFX_COLS = 16, GFX_ROWS = 32;
let gfxHover = -1, gfxSize = 0;
function refreshGfx() {
    if (!shown) return;
    const canvas = $<HTMLCanvasElement>('gfx-canvas'), { picture } = paintMemory(shown.board, state.row, false, GFX_COLS), { page } = reach();
    // The tiles that the edited layer reaches, from the first one of its page
    const tiles = el('canvas', '', { width: GFX_COLS * 8, height: GFX_ROWS * 8 }), tilesInk = tiles.getContext('2d')!;
    if (picture.width && picture.height) tilesInk.drawImage(canvasOf(picture), 0, -Math.floor(page / GFX_COLS) * 8);
    const { ink, w, h } = fitPanel(canvas, tiles.width, tiles.height), size = w / GFX_COLS;
    gfxSize = size;
    ink.drawImage(tiles, 0, 0, w, h);
    if (state.grid) gridLines(ink, w, h, size, GFX_COLS, GFX_ROWS);
    if (state.tile >= 0 && state.tile < GFX_COLS * GFX_ROWS) { ink.strokeStyle = tone('link'); ink.lineWidth = 2; ink.strokeRect(state.tile % GFX_COLS * size + 1, Math.floor(state.tile / GFX_COLS) * size + 1, size - 2, size - 2); }
    if (gfxHover >= 0 && gfxHover !== state.tile) { ink.strokeStyle = tone('gold-lit', 0.6); ink.lineWidth = 1; ink.strokeRect(gfxHover % GFX_COLS * size + 1, Math.floor(gfxHover / GFX_COLS) * size + 1, size - 2, size - 2); }
    $('gfx-text').textContent = shown.file && shown.mode !== 'blocks' ? `The tiles that ${shown.file.name} is drawn with, ${GFX_COLS} in a row, in the colors of palette row ${state.row}.${direct() ? ` Tile ${hex(state.tile, 3)} is selected. A click selects a tile to stamp.` : ''}`
        : `The tiles in video memory that layer ${state.layer} can show, ${GFX_COLS} in a row, from tile ${hex(page, 3)}, in the colors of palette row ${state.row}. Tile ${hex(state.tile, 3)} is selected. A click gives the selected part of the metatile that tile.`;
}
{
    const canvas = $<HTMLCanvasElement>('gfx-canvas');
    const at = (e: MouseEvent) => { const box = canvas.getBoundingClientRect(), x = Math.floor((e.clientX - box.left) / gfxSize), y = Math.floor((e.clientY - box.top) / gfxSize); return gfxSize && x >= 0 && x < GFX_COLS && y >= 0 && y < GFX_ROWS ? y * GFX_COLS + x : -1; };
    canvas.addEventListener('mousemove', e => { gfxHover = at(e); refreshGfx(); });
    canvas.addEventListener('mouseleave', () => { gfxHover = -1; refreshGfx(); });
    canvas.addEventListener('click', e => {
        const tile = at(e);
        if (tile < 0 || !shown) return;
        const { page, mask } = reach();
        if (direct()) { selected(tile, 0); return info(pickedWords(tile, 0)); }
        state.tile = tile;
        // The part takes the tile, and the palette row that is selected
        changePart(now => { const to = tileFor(now.tile, page + tile, mask, page); if (to === undefined) info(`Layer ${state.layer} cannot show tile ${hex(page + tile, 3)}`); return to === undefined ? undefined : { tile: to, palette: state.row }; });
        refreshGfx();
    });
}

// ---- The colors ----
const PAL_ROWS = 8, PAL_COLS = 16, SWATCH = 12;
let paletteHover = -1;
function refreshPalette() {
    if (!shown) return;
    const { rgb, filled } = shown.board, { ink, w } = fitPanel($<HTMLCanvasElement>('palette-canvas'), PAL_COLS * SWATCH, PAL_ROWS * SWATCH, false);
    for (let row = 0; row < PAL_ROWS; row++) for (let col = 0; col < PAL_COLS; col++) {
        const c = row * PAL_COLS + col, x = col * SWATCH, y = row * SWATCH;
        if (col === 0) {
            // The first color of a row is see-through
            ink.fillStyle = tone('shell-raw'); ink.fillRect(x, y, SWATCH, SWATCH);
            ink.strokeStyle = tone('line'); ink.lineWidth = 1; ink.beginPath(); ink.moveTo(x, y + SWATCH); ink.lineTo(x + SWATCH, y); ink.stroke();
        } else { ink.fillStyle = `#${[0, 1, 2].map(i => rgb[c * 3 + i].toString(16).padStart(2, '0')).join('')}`; ink.fillRect(x, y, SWATCH, SWATCH); }
    }
    ink.strokeStyle = tone('link'); ink.lineWidth = 2; ink.strokeRect(0, state.row * SWATCH, w, SWATCH);
    if (paletteHover >= 0 && paletteHover !== state.row) { ink.strokeStyle = tone('gold-lit', 0.6); ink.lineWidth = 1; ink.strokeRect(0, paletteHover * SWATCH, w, SWATCH); }
    const loaded = Array.from({ length: PAL_ROWS }, (_, r) => filled.subarray(r * PAL_COLS, (r + 1) * PAL_COLS).some(Boolean) ? r : -1).filter(r => r >= 0);
    $('palette-text').textContent = `${PAL_ROWS} palette rows of ${PAL_COLS} colors. Row ${state.row} is selected. ${shown.file ? 'The chosen palette fills' : 'The scene loads'} the rows ${loaded.join(', ') || 'none'}. ${direct() ? 'A click on a row selects it to stamp with.' : shown.mode === 'tiles' ? 'A click on a row shows the tiles in its colors.' : 'A click on a row gives it to the selected part of the metatile.'}`;
}
/** A palette row is the selected one, and the selected part of the metatile takes it */
function selectPalette(row: number) {
    state.row = row;
    // Tiles alone, or tiles to stamp: they are shown in the colors of the row
    if (direct() || shown?.mode === 'tiles') { repaintSheets(); updateProps(); refreshPicker(); if (shown?.still) showComposite(false); else view.redraw(); }
    else changePart(() => ({ palette: row }));
    refreshGfx(); refreshPalette();
}
{
    const canvas = $<HTMLCanvasElement>('palette-canvas'), rowAt = (e: MouseEvent) => { const row = Math.floor((e.clientY - canvas.getBoundingClientRect().top) / SWATCH); return row >= 0 && row < PAL_ROWS ? row : -1; };
    canvas.addEventListener('mousemove', e => { paletteHover = rowAt(e); refreshPalette(); });
    canvas.addEventListener('mouseleave', () => { paletteHover = -1; refreshPalette(); });
    canvas.addEventListener('click', e => { const row = rowAt(e); if (row >= 0) selectPalette(row); });
}

function refreshAll(fit: boolean) {
    updateProps(); refreshPicker(); refreshGfx(); refreshPalette(); showComposite(fit);
}

// ---- Steps ----
// A change belongs to a file: the map of a layer, or the sheet that put a metatile there. Every step goes through the
// history, is kept in this browser, and is checked by the worker: a file that cannot hold it gets it taken back.
/** Whether a file may be changed; else the status bar says why not */
function changeable(at: number): boolean {
    const file = shown?.views.get(at);
    if (!file) return false;
    if (file.save !== true) info(`${file.name} cannot be changed: ${file.save}`);
    return file.save === true;
}
function commit(change: Change) {
    if (!open) return;
    open.history.add(change); after(change);
}
/** Puts a cell of the map on the canvas again, after it was painted again in a layer */
function patch(layer: number, x: number, y: number) {
    eachCanvasCell(layer, x, y, (cx, cy) => { const part = mixedNow({ left: cx * CELL, top: cy * CELL, width: CELL, height: CELL }); if (part) view.patch(part, cx * CELL, cy * CELL); });
}
/** Shows a step that was done, done again or taken back */
function after(change: Change) {
    if (!open) return;
    if (shown?.views.has(change.file)) {
        const { board, scene, maps: layers, planes } = shown, mine = [0, 1].filter(i => layers[i]?.load.file === change.file);
        if (change.kind === 'whole') { rebuild(true); refreshAll(true); }
        else if (mine.length) {
            for (const i of mine) {
                const map = layers[i]!.view;
                const plane = planes[i];
                if (change.cells.length > 1024 || !plane) { if (plane) planes[i] = direct() ? { ...cellsPlane(board, map), missing: [...board.missing] } : planeOf(board, map, i + 1, scene.display.forced?.[i]); showComposite(false); continue; }
                for (const { at } of change.cells) {
                    const x = at % map.width, y = Math.floor(at / map.width);
                    if (direct()) repaintCells(board, plane as Painted & { priority: Uint8Array }, map, { x, y, width: 1, height: 1 }); else board.repaint(plane, map, i + 1, { x, y, width: 1, height: 1 }, scene.display.forced?.[i]);
                    patch(i + 1, x, y);
                }
            }
            view.redraw();
        } else {
            // A sheet of metatiles: every cell of the maps may look different
            board.reloadBlocks(); repaintPlanes();
            updateProps(); refreshPicker(); refreshGfx(); showComposite(false);
        }
    }
    updateUndoRedo(); keepWork(change.file); check(change);
}
/** The worker writes the file: a step that its format cannot hold is taken back, with the reason */
async function check(change: Change) {
    const o = open, file = o?.pool.get(change.file);
    if (!o || !file) return;
    try { await o.look.encode(file.name, file.view); } catch (e) {
        if (o !== open || !o.history.revoke(o.pool, change)) return;
        after(change);
        info(`Taken back: ${file.name} cannot hold that \u2014 ${(e as Error).message}`);
    }
}
function updateUndoRedo() {
    $<HTMLButtonElement>('btn-undo').disabled = !open?.history.canUndo; $<HTMLButtonElement>('btn-redo').disabled = !open?.history.canRedo;
}
function undo(again = false) {
    if (!open) return;
    const change = again ? open.history.redo(open.pool) : open.history.undo(open.pool);
    if (!change) return;
    after(change);
    info(`${again ? 'Redo' : 'Undo'}: ${change.what}`);
}
$('btn-undo').addEventListener('click', () => undo());
$('btn-redo').addEventListener('click', () => undo(true));
addEventListener('keydown', e => {
    if (!e.ctrlKey || $('editor').hidden || $<HTMLDialogElement>('ask').open) return;
    const key = e.key.toLowerCase();
    if (key !== 'z' && key !== 'y') return;
    e.preventDefault(); undo(key === 'y' || e.shiftKey);
});

// ---- What this browser keeps ----
const isChanged = (at: number) => !!open && (open.history.changed(at) || open.changed.has(at));
function keepWork(at: number) {
    const o = open, file = o?.pool.get(at);
    if (!o || !file) return;
    (isChanged(at) ? work.put({ sha1: o.map.sha1, name: file.name, file: at, view: file.view, scene: shown?.scene.name ?? '', at: Date.now() }) : work.remove(o.map.sha1, file.name))
        .then(fillWork, () => info('This browser could not keep the change. It lasts until the page is closed.'));
}
async function fillWork() {
    const o = open;
    if (!o) return;
    const list = await work.list(o.map.sha1).catch(() => [] as Kept[]);
    if (o !== open) return;
    o.work = list.sort((a, b) => a.name.localeCompare(b.name));
    if ($('asset-dropdown').classList.contains('open')) buildAssets();
}
/** A question that only a yes answers */
function ask(title: string, text: string, yes: string): Promise<boolean> {
    const dialog = $<HTMLDialogElement>('ask'), home = $('editor').hidden ? document.body : $('editor');
    if (dialog.parentElement !== home) home.append(dialog);
    // On the start screen its buttons have the look of that screen
    for (const button of dialog.querySelectorAll('button')) button.className = home === document.body ? `gl-button small${button.value === 'yes' ? '' : ' quiet'}` : `resize-btn${button.value === 'yes' ? ' primary' : ''}`;
    $('ask-title').textContent = title; $('ask-text').textContent = text; $('ask-yes').textContent = yes;
    return new Promise(done => { dialog.addEventListener('close', () => done(dialog.returnValue === 'yes'), { once: true }); dialog.returnValue = 'no'; dialog.showModal(); });
}
async function discard(at: number, name: string) {
    const o = open;
    if (!o || !await ask(`Discard the changes to ${name}?`, 'The file is as in the ROM again. This cannot be taken back.', 'Discard')) return;
    try {
        const fresh = await o.look.fresh(name), file = o.pool.get(at);
        await work.remove(o.map.sha1, name);
        o.kept.delete(at); o.changed.delete(at); o.history.clear(at);
        if (file) { apply(o.pool, { kind: 'whole', file: at, what: 'Discard', before: file.view, after: fresh }); if (o === open && shown?.views.has(at)) { rebuild(true); refreshAll(true); } }
        updateUndoRedo(); await fillWork(); info(`Discarded the changes to ${name}`);
    } catch (e) { info(`${name} could not be put back: ${(e as Error).message}`); }
}
async function forgetRom(entry: Entry) {
    const changed = (await work.list(entry.sha1).catch(() => [])).length;
    const text = `Its entry in this list${entry.copy ? ' and the copy of the ROM in this browser' : ''} will be removed, for all GaiaLabs tools on this site.${changed ? ` Your changes to ${changed} ${changed === 1 ? 'file' : 'files'} of it will be deleted too, and cannot be brought back. Export them first if you want to keep them.` : ''}`;
    if (!await ask(`Forget ${entry.title}?`, text, 'Forget')) return;
    await (await library)?.forget(entry.sha1).catch(() => { /* no store */ });
    await work.clear(entry.sha1).catch(() => { /* no store */ });
    if (open?.map.sha1 === entry.sha1) { open.look.close(); open = undefined; shown = undefined; turn++; $('back').hidden = true; }
    say(`${entry.title} is forgotten.`);
    fillShelf();
}

// ---- The files of the scene ----
type Kind = Load['kind'];
const KINDS: Kind[] = ['map', 'blocks', 'tiles', 'palette', 'sprites'];
const KIND_LABELS: Record<Kind, string> = { map: 'Tilemaps', blocks: 'Tilesets', tiles: 'Bitmaps', palette: 'Palettes', sprites: 'Sprites' };
const KIND_WORDS: Record<Kind, string> = { map: 'tilemap', blocks: 'tileset', tiles: 'bitmap', palette: 'palette', sprites: 'sprites' };
/** What a file alone is drawn with, in the words of the list */
const ROLE_WORDS: Record<Role, string> = { blocks: 'Tileset', tiles: 'Bitmap', palette: 'Palette' };
const KIND_SVG: Record<Kind, string> = {
    map: '<svg width="14" height="14" viewBox="0 0 14 14"><rect x="1" y="1" width="5" height="5" rx=".5" fill="none" stroke="currentColor" stroke-width="1.3"/><rect x="8" y="1" width="5" height="5" rx=".5" fill="none" stroke="currentColor" stroke-width="1.3"/><rect x="1" y="8" width="5" height="5" rx=".5" fill="none" stroke="currentColor" stroke-width="1.3"/><rect x="8" y="8" width="5" height="5" rx=".5" fill="none" stroke="currentColor" stroke-width="1.3"/></svg>',
    blocks: '<svg width="14" height="14" viewBox="0 0 14 14"><rect x="1" y="1" width="12" height="12" rx="1" fill="none" stroke="currentColor" stroke-width="1.3"/><line x1="1" y1="5" x2="13" y2="5" stroke="currentColor" stroke-width=".8" opacity=".6"/><line x1="1" y1="9" x2="13" y2="9" stroke="currentColor" stroke-width=".8" opacity=".6"/><line x1="5" y1="1" x2="5" y2="13" stroke="currentColor" stroke-width=".8" opacity=".6"/><line x1="9" y1="1" x2="9" y2="13" stroke="currentColor" stroke-width=".8" opacity=".6"/></svg>',
    tiles: '<svg width="14" height="14" viewBox="0 0 14 14"><rect x="1" y="2" width="12" height="10" rx="1" fill="none" stroke="currentColor" stroke-width="1.3"/><circle cx="4.5" cy="5.5" r="1.5" fill="currentColor"/><path d="M1 9.5l3.5-2.5 2 1.5L10 5l3 3.5" stroke="currentColor" stroke-width="1" fill="none" stroke-linejoin="round"/></svg>',
    palette: '<svg width="14" height="14" viewBox="0 0 14 14"><circle cx="7" cy="7" r="5.5" fill="none" stroke="currentColor" stroke-width="1.3"/><circle cx="5" cy="5" r="1.3" fill="currentColor"/><circle cx="9" cy="5" r="1.3" fill="currentColor"/><circle cx="7" cy="9.5" r="1.3" fill="currentColor"/></svg>',
    sprites: '<svg width="14" height="14" viewBox="0 0 14 14"><circle cx="7" cy="4" r="2.5" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M2.5 13c0-3 2-5 4.5-5s4.5 2 4.5 5" fill="none" stroke="currentColor" stroke-width="1.3"/></svg>',
};
const ICON_EDIT = '<svg width="12" height="12" viewBox="0 0 12 12"><path d="M1.5 10.5l.8-3.2L9 .5l2 2L4.2 9.3z" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/><path d="M7.8 1.8l2.4 2.4" stroke="currentColor" stroke-width="1" fill="none"/></svg>';
const ICON_EYE = '<svg width="12" height="12" viewBox="0 0 12 12"><path d="M.8 6C2 3.6 3.9 2.4 6 2.4S10 3.6 11.2 6C10 8.4 8.1 9.6 6 9.6S2 8.4.8 6z" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linejoin="round"/><circle cx="6" cy="6" r="1.6" fill="currentColor"/></svg>';
const ICON_EYE_OFF = '<svg width="12" height="12" viewBox="0 0 12 12"><path d="M.8 6C2 3.6 3.9 2.4 6 2.4S10 3.6 11.2 6C10 8.4 8.1 9.6 6 9.6S2 8.4.8 6z" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linejoin="round" opacity=".45"/><path d="M1.5 10.5l9-9" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>';
const ICON_IMPORT = '<svg width="12" height="12" viewBox="0 0 12 12"><path d="M6 8V1.5M3.5 5.5L6 8l2.5-2.5M1.5 10.5h9" stroke="currentColor" stroke-width="1.3" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const ICON_EXPORT = '<svg width="12" height="12" viewBox="0 0 12 12"><path d="M6 2v6.5M3.5 4.5L6 2l2.5 2.5M1.5 10.5h9" stroke="currentColor" stroke-width="1.3" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const ICON_DISCARD = '<svg width="12" height="12" viewBox="0 0 12 12"><path d="M2 3.5h8M4.5 3.5V2h3v1.5M3 3.5l.5 7h5l.5-7" stroke="currentColor" stroke-width="1.2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>';

/** A small button of a row. The picture is one of the constants above, never text of a file */
function assetButton(kind: string, icon: string, title: string, act: (e: MouseEvent) => void, props: { off?: boolean; active?: boolean; disabled?: boolean } = {}) {
    const button = el('button', '', { type: 'button', className: `asset-btn ${kind}-btn${props.off ? ' off' : ''}${props.active ? ' active' : ''}`, title, disabled: !!props.disabled });
    button.innerHTML = icon; button.setAttribute('aria-label', title);
    button.addEventListener('click', act);
    return button;
}
const iconOf = (kind: Kind) => { const span = el('span', '', { className: 'asset-type-icon', title: KIND_WORDS[kind] }); span.innerHTML = KIND_SVG[kind]; return span; };
let importInto: { at: number; file: SceneFile; kind: Kind } | undefined;
function buildAssets() {
    const dropdown = $('asset-dropdown'), o = open;
    if (!shown || !o) return void dropdown.replaceChildren(el('div', 'No scene loaded', { className: 'asset-empty' }));
    const { scene, views, got } = shown, rows: HTMLElement[] = [], one = shown.file;
    // A file alone: what it is drawn with is the visitor's choice, kept for this ROM and this file
    if (one && rolesOf(one).length) {
        const chosen = drawnWith.get(o.map.sha1, one.name), choose = (change: Partial<typeof chosen>) => { drawnWith.set(o.map.sha1, one.name, { ...drawnWith.get(o.map.sha1, one.name), ...change }); selectFile(one); };
        rows.push(el('div', 'Drawn with', { className: 'asset-type-header' }));
        for (const role of rolesOf(one)) {
            const row = el('div', '', { className: 'asset-entry asset-choice' }), pick = document.createElement('select'), types = new Map<string, HTMLOptGroupElement>();
            pick.title = `The ${ROLE_WORDS[role].toLowerCase()} that ${one.name} is drawn with`; pick.setAttribute('aria-label', pick.title); pick.dataset.role = role;
            pick.append(el('option', '-- none --', { value: '' }));
            for (const f of fitting(o.scan.files ?? [], role)) {
                if (f.at === one.at) continue;
                if (!types.has(f.type)) { const made = el('optgroup', '', { label: f.type }); types.set(f.type, made); pick.append(made); }
                types.get(f.type)!.append(el('option', f.name, { value: f.name }));
            }
            pick.value = chosen[role] ?? '';
            pick.addEventListener('change', () => choose({ [role]: pick.value || undefined }));
            row.append(el('span', ROLE_WORDS[role], { className: 'asset-choice-label' }), pick);
            if (role === 'palette') {
                const at = document.createElement('select');
                at.title = 'The palette row at which its colors begin'; at.disabled = !chosen.palette; at.setAttribute('aria-label', at.title); at.dataset.role = 'row';
                at.append(...Array.from({ length: 16 }, (_, r) => el('option', `row ${r}`, { value: String(r) })));
                at.value = String(chosen.row ?? 0);
                at.addEventListener('change', () => choose({ row: Number(at.value) || undefined }));
                row.append(at);
            }
            rows.push(row);
        }
    }
    for (const kind of KINDS) {
        // Each file once in its group, in the order the scene loads them
        const loads = scene.loads.filter((l, i, all) => l.kind === kind && all.findIndex(m => m.kind === kind && m.file === l.file) === i);
        if (!loads.length) continue;
        rows.push(el('div', KIND_LABELS[kind], { className: 'asset-type-header' }));
        for (const load of loads) {
            const file = views.get(load.file), skipped = got.skipped.find(s => s.load.file === load.file), name = file?.name ?? skipped?.name ?? hex(load.file, 6);
            const hint = load.layers === 1 || load.layers === 2 ? ` L${load.layers}` : '', can = file?.save === true, why = !file ? `Not shown: ${skipped?.why ?? 'it could not be read'}` : can ? '' : `${file.save}`;
            const row = el('div', '', { className: `asset-entry${can ? '' : ' fixed'}` }), extension = file ? `.${file.extension}` : '';
            if (kind === 'map' && file) {
                const target: Layer = load.layers & 1 ? 1 : 2, visible = state.visible[target - 1], last = visible && !layerShown(OTHER[target]), editing = state.layer === target;
                // The row is made again in place, so this click must not reach the handler that closes the list
                row.append(assetButton('vis', visible ? ICON_EYE : ICON_EYE_OFF, last ? 'At least one layer must stay visible' : `${visible ? 'Hide' : 'Show'} layer ${target}`, e => { e.stopPropagation(); toggleVisibility(target); }, { off: !visible, disabled: last }),
                    assetButton('edit', ICON_EDIT, editing ? 'Editing this tilemap' : 'Edit this tilemap', () => { selectLayerForEdit(target); closeDrops(); const fit = describeLayerFit(); info(`Editing layer ${target} tilemap${fit ? ` \u2014 ${fit}` : ''}`); }, { active: editing }));
            }
            row.append(iconOf(kind), el('span', `${name}${hint}`, { className: `asset-name${isChanged(load.file) ? ' changed' : ''}`, title: `${name}${hint}${isChanged(load.file) ? ' (changed)' : ''}${why ? ` \u2014 ${why}` : ''}` }));
            if (file && isChanged(load.file)) row.append(assetButton('discard', ICON_DISCARD, `Discard the changes to ${name}`, () => { closeDrops(); discard(load.file, name); }));
            row.append(assetButton('import', ICON_IMPORT, can ? `Import ${extension}` : `Import: ${why}`, () => { importInto = { at: load.file, file: file!, kind }; const input = $<HTMLInputElement>('file-import'); input.accept = extension; input.click(); }, { disabled: !can }),
                assetButton('export', ICON_EXPORT, can ? `Export ${extension}` : `Export: ${why}`, () => exportFile(file!, kind), { disabled: !can }));
            rows.push(row);
            if (why) rows.push(el('div', why, { className: 'asset-note' }));
        }
    }
    // Files of other scenes that are changed, and kept in this browser
    const elsewhere = o.work.filter(k => !views.has(k.file));
    if (elsewhere.length) {
        rows.push(el('div', 'Changed in other scenes', { className: 'asset-type-header' }));
        for (const kept of elsewhere) {
            const row = el('div', '', { className: 'asset-entry' });
            row.append(el('span', kept.name, { className: 'asset-name changed', title: `${kept.name}, changed in ${kept.scene || 'another scene'}` }),
                assetButton('discard', ICON_DISCARD, `Discard the changes to ${kept.name}`, () => { closeDrops(); discard(kept.file, kept.name); }),
                assetButton('export', ICON_EXPORT, `Export ${kept.name}`, () => exportKept(kept)));
            rows.push(row);
        }
    }
    dropdown.replaceChildren(...(rows.length ? rows : [el('div', 'No editable assets', { className: 'asset-empty' })]));
}

function reportExport(result: SaveResult, detail = '') {
    const extra = detail ? ` (${detail})` : '';
    info(result.kind === 'saved' ? `Exported ${result.name}${extra}` : result.kind === 'cancelled' ? 'Export cancelled' : `No save dialog: ${result.name}${extra} went to the browser's downloads \u2014 ${result.reason}`);
}
const exportFailed = (e: unknown) => info(`Export failed: ${e instanceof Error ? e.message : e}`);
/** A file in its extracted form. Called straight from the click, so that the browser allows the dialog */
function exportView(name: string, extension: string, view: View, what: string) {
    const o = open;
    if (!o) return;
    saveFile({ suggestedName: `${name}.${extension}`, description: `${what} data`, mime: 'application/octet-stream', extension: `.${extension}`, place: 'mapper-assets' },
        async () => new Blob([(await o.look.encode(name, view)).bytes], { type: 'application/octet-stream' })).then(result => reportExport(result), exportFailed);
}
const exportFile = (file: SceneFile, kind: Kind) => exportView(file.name, file.extension, file.view, KIND_WORDS[kind]);
function exportKept(kept: Kept) {
    const o = open;
    if (!o) return;
    // Its extension is known to the worker only: the name it gives back carries it
    o.look.encode(kept.name, kept.view).then(({ name, bytes }) => saveFile({ suggestedName: name, description: 'asset data', mime: 'application/octet-stream', extension: name.slice(name.lastIndexOf('.')), place: 'mapper-assets' }, () => new Blob([bytes], { type: 'application/octet-stream' }))).then(result => reportExport(result), exportFailed);
}
$('file-import').addEventListener('change', async () => {
    const input = $<HTMLInputElement>('file-import'), got = input.files?.[0], into = importInto, o = open;
    input.value = ''; importInto = undefined;
    if (!got || !into || !o) return;
    let read: View;
    try { read = await o.look.read(into.file.name, new Uint8Array(await got.arrayBuffer())); } catch (e) { return info(`Import failed: ${got.name} is not a ${KIND_WORDS[into.kind]} like ${into.file.name} \u2014 ${(e as Error).message}`); }
    if (o !== open) return;
    const change: Change = { kind: 'whole', file: into.at, what: `Import ${got.name}`, before: into.file.view, after: read };
    apply(o.pool, change); commit(change);
    info(`Imported ${got.name} as ${KIND_WORDS[into.kind]}`);
});

// ---- The lists that open under a button ----
const DROPS: [string, string][] = [['btn-layer', 'asset-dropdown'], ['btn-resize', 'resize-dropdown'], ['btn-nudge', 'nudge-dropdown'], ['btn-rom', 'rom-dropdown']];
function closeDrops(except?: string) {
    for (const [button, panel] of DROPS) if (panel !== except) { $(panel).classList.remove('open'); $(button).setAttribute('aria-expanded', 'false'); }
}
function toggleDrop(panel: string, before?: () => boolean | void) {
    const node = $(panel), button = $(DROPS.find(d => d[1] === panel)![0]);
    closeDrops(panel);
    if (node.classList.contains('open')) { node.classList.remove('open'); button.setAttribute('aria-expanded', 'false'); return; }
    if (before?.() === false) return;
    node.classList.add('open'); button.setAttribute('aria-expanded', 'true');
}
addEventListener('click', e => { for (const [button, panel] of DROPS) if (!$(panel).contains(e.target as Node) && !$(button).contains(e.target as Node)) { $(panel).classList.remove('open'); $(button).setAttribute('aria-expanded', 'false'); } });
// Escape closes the two small panels, and the one of the ROM; the list of files stays, as it did
addEventListener('keydown', e => { if (e.key === 'Escape') closeDrops('asset-dropdown'); });
$('btn-layer').addEventListener('click', () => toggleDrop('asset-dropdown', buildAssets));
$('btn-rom').addEventListener('click', () => toggleDrop('rom-dropdown'));

$('btn-grid').addEventListener('click', () => {
    state.grid = !state.grid;
    $('btn-grid').classList.toggle('active', state.grid); $('btn-grid').setAttribute('aria-pressed', String(state.grid));
    view.redraw(); refreshPicker(); refreshGfx();
});
$('btn-block-view').addEventListener('click', () => {
    state.blockView = !state.blockView;
    $('btn-block-view').classList.toggle('active', state.blockView); $('btn-block-view').setAttribute('aria-pressed', String(state.blockView));
    view.redraw(); refreshPicker();
});
$('btn-pattern').addEventListener('click', () => {
    setPatternMode(!pat.mode); updatePatternUI(); view.redraw();
    info(pat.mode ? 'Pattern mode ON \u2014 select a region' : 'Pattern mode OFF');
});

// ---- Size of the map ----
const ANCHORS: Record<string, Anchor> = { 'top-left': { x: 0, y: 0 }, 'top-center': { x: 0.5, y: 0 }, 'top-right': { x: 1, y: 0 }, 'middle-left': { x: 0, y: 0.5 }, 'middle-center': { x: 0.5, y: 0.5 }, 'middle-right': { x: 1, y: 0.5 }, 'bottom-left': { x: 0, y: 1 }, 'bottom-center': { x: 0.5, y: 1 }, 'bottom-right': { x: 1, y: 1 } };
let anchor = 'top-right';
/** A map made of whole blocks is sized in blocks, as the first Gaia Mapper did; any other one in cells */
const sizeUnit = (map: TilemapView) => !direct() && map.width % BLOCK === 0 && map.height % BLOCK === 0 ? BLOCK : 1;
function updateResizeInfo() {
    const map = activeMap(), w = parseInt($<HTMLInputElement>('resize-width').value, 10) || 0, h = parseInt($<HTMLInputElement>('resize-height').value, 10) || 0, node = $('resize-info'), bad = w < 1 || h < 1;
    // How much room a game has for a map, its files do not say: the first Gaia Mapper knew "max 32" of its one game
    node.textContent = bad ? 'Width and height must be at least 1' : `${w}\u00d7${h} = ${w * h} ${map && sizeUnit(map.view) === 1 ? 'cells' : 'blocks'}`;
    node.className = bad ? 'resize-info error' : 'resize-info';
    $<HTMLButtonElement>('resize-confirm').disabled = bad;
}
$('btn-resize').addEventListener('click', () => toggleDrop('resize-dropdown', () => {
    const map = activeMap();
    if (!map) { info('No tilemap loaded'); return false; }
    const unit = sizeUnit(map.view);
    $<HTMLInputElement>('resize-width').value = String(map.view.width / unit); $<HTMLInputElement>('resize-height').value = String(map.view.height / unit);
    updateResizeInfo();
}));
$('resize-anchor').addEventListener('click', e => {
    const cell = (e.target as HTMLElement).closest<HTMLElement>('.anchor-cell');
    if (!cell) return;
    for (const other of $('resize-anchor').querySelectorAll('.anchor-cell')) { other.classList.toggle('active', other === cell); other.setAttribute('aria-pressed', String(other === cell)); }
    anchor = cell.dataset.anchor!;
});
$('resize-width').addEventListener('input', updateResizeInfo);
$('resize-height').addEventListener('input', updateResizeInfo);
$('resize-cancel').addEventListener('click', () => closeDrops());
$('resize-confirm').addEventListener('click', () => {
    const map = activeMap(), w = parseInt($<HTMLInputElement>('resize-width').value, 10), h = parseInt($<HTMLInputElement>('resize-height').value, 10);
    if (!map || !open || !(w >= 1) || !(h >= 1) || $<HTMLButtonElement>('resize-confirm').disabled) return;
    const before = map.view, unit = sizeUnit(before);
    if (w * unit === before.width && h * unit === before.height) return closeDrops();
    if (!changeable(map.load.file)) return closeDrops();
    let made: View;
    try { made = resized(before, w * unit, h * unit, ANCHORS[anchor]); } catch (e) { $('resize-info').textContent = (e as Error).message; $('resize-info').className = 'resize-info error'; return; }
    const change: Change = { kind: 'whole', file: map.load.file, what: `Resize to ${w}\u00d7${h}`, before, after: made };
    apply(open.pool, change); commit(change);
    closeDrops();
    info(`Resized tilemap to ${w}\u00d7${h}`);
});

// ---- Moving the whole map ----
$('btn-nudge').addEventListener('click', () => toggleDrop('nudge-dropdown', () => { if (!activeMap()) { info('No tilemap loaded'); return false; } }));
$('nudge-dropdown').addEventListener('click', e => {
    const button = (e.target as HTMLElement).closest<HTMLElement>('.nudge-arrow'), map = activeMap();
    if (!button || !map || !open || !changeable(map.load.file)) return;
    const direction = button.dataset.dir!, amount = Math.max(1, parseInt($<HTMLInputElement>('nudge-amount').value, 10) || 1), wrap = $<HTMLInputElement>('nudge-wrap').checked;
    const [dx, dy] = ({ left: [-amount, 0], right: [amount, 0], up: [0, -amount], down: [0, amount] } as Record<string, [number, number]>)[direction];
    const change: Change = { kind: 'whole', file: map.load.file, what: `Nudge ${direction} ${amount}`, before: map.view, after: nudged(map.view, dx, dy, wrap) };
    apply(open.pool, change); commit(change);
    info(`Nudged ${direction} by ${amount}${wrap ? ' (wrap)' : ''}`);
});

// ---- The map as a picture ----
$('btn-export-image').addEventListener('click', () => {
    const picture = mixedNow();
    if (!picture || !shown) return info('Nothing to export: no map is shown');
    const layers = ([1, 2] as Layer[]).filter(layerShown), name = `${fileName(sceneTitle(shown.scene.name))}${layers.length === 1 ? ` (layer ${layers[0]} only)` : ''}.png`;
    // The picture as it is now: it may be changed while the dialog is open
    const copy = { ...picture, data: picture.data.slice() };
    saveFile({ suggestedName: name, description: 'PNG image', mime: 'image/png', extension: '.png', place: 'mapper-images' }, async () => new Blob([(await encodePng(copy)).slice()], { type: 'image/png' }))
        .then(result => reportExport(result, `${copy.width}\u00d7${copy.height}`), exportFailed);
});

// ---- The ROM ----
$('scene-selector').addEventListener('change', () => {
    const value = $<HTMLSelectElement>('scene-selector').value, file = value.startsWith(FILE) ? open?.scan.files?.find(f => f.name === value.slice(FILE.length)) : undefined, index = parseInt(value, 10);
    if (file) selectFile(file); else if (!isNaN(index)) select(index);
});
$('rom-keep').addEventListener('click', async () => {
    if (!open) return;
    const button = $<HTMLButtonElement>('rom-keep'); button.disabled = true;
    const kept = await (await library)?.keep(open.map.sha1, open.bytes);
    button.disabled = false;
    if (kept?.result === 'kept') button.hidden = true;
    $('rom-kept').textContent = kept?.result === 'kept' ? 'A copy of this ROM is kept in this browser.' : kept?.result === 'full' ? 'There is not enough room in this browser for a copy.' : 'The copy could not be written.';
});
$('rom-home').addEventListener('click', () => { closeDrops(); edit(false); });
$('back').addEventListener('click', () => { if (open) edit(true); });
$('file').addEventListener('change', () => { const input = $<HTMLInputElement>('file'), file = input.files?.[0]; input.value = ''; if (file) openFile(file); });
addEventListener('dragover', e => { if (e.dataTransfer?.types.includes('Files')) { e.preventDefault(); document.body.classList.add('drop'); } });
addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('drop'); });
addEventListener('drop', e => { e.preventDefault(); document.body.classList.remove('drop'); const file = e.dataTransfer?.files[0]; if (file) { edit(false); openFile(file); } });
addEventListener('resize', () => { refreshPicker(); refreshGfx(); });

/** A link names a scene: of the ROM that is open, or of one that this browser can open by itself */
async function follow() {
    const to = readLink(location.hash);
    if (!to) return;
    if (open && open.map.game === to.game && open.map.region === to.region) {
        const at = to.scene ? open.ids.indexOf(to.scene) : -1, file = to.file ? open.scan.files?.find(f => f.name === to.file) : undefined;
        if (at >= 0 && at !== shown?.index) select(at); else if (file && file.at !== shown?.file?.at) selectFile(file);
        return;
    }
    const entry = (await (await library)?.list().catch(() => []))?.find(e => e.game === to.game && e.region === to.region && e.copy);
    if (entry) await openEntry(entry); else say(`Open the ROM of this game to see the ${to.file ? 'file' : 'scene'} that the link names.`);
}
addEventListener('hashchange', follow);
fillShelf().then(follow);
