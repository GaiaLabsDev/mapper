// One file of a map in the editor, without a scene: the file, and the files that the visitor chose to draw it with,
// put together as a scene of the contract, so that everything that shows and changes a scene works for it too.
// Nothing here knows a game or the page: what a file is, its view says.
import type { Scene, TilemapView } from '@gaialabs/core';
import { cellOf, NOTHING, type Board, type Plane } from '@gaialabs/view';
import type { Listed } from './types.ts';

/** What a file is drawn with */
export type Role = 'blocks' | 'tiles' | 'palette';
/** The files that the visitor chose for a file, by name, and the palette row at which the colors begin */
export interface Choice { blocks?: string; tiles?: string; palette?: string; row?: number }
/**
 * How a file is shown. `blocks`: a map whose cells name metatiles of another file. `cells`: a map whose cells name tiles.
 * `tiles`, `colors`: a sheet of tiles and colors, which are shown and not changed here.
 */
export type Mode = 'blocks' | 'cells' | 'tiles' | 'colors';

export const modeOf = (file: Listed): Mode => file.format === 'palette' ? 'colors' : file.format === 'indexed-image' ? 'tiles' : (file.cell ?? 8) > 8 ? 'blocks' : 'cells';
/** What the visitor can choose for a file, in the order of the list */
export const rolesOf = (file: Listed): Role[] => ({ blocks: ['blocks', 'tiles', 'palette'], cells: ['tiles', 'palette'], tiles: ['palette'], colors: [] } as Record<Mode, Role[]>)[modeOf(file)];
/** The files of a map that fit a role: sheets of metatiles are maps of tiles */
export const fitting = (files: Listed[], role: Role): Listed[] => files.filter(f => role === 'blocks' ? f.format === 'tilemap' && (f.cell ?? 8) <= 8 : role === 'tiles' ? f.format === 'indexed-image' : f.format === 'palette');

/** All there is of a file: a load of the contract names a part, and a file alone is shown whole */
const ALL = 0x10000;
/**
 * The scene that shows one file. A choice that names a file the map does not have (any more) is left out.
 * @param files the files of the map that can be opened alone
 */
export function sceneOf(file: Listed, choice: Choice, files: Listed[]): Scene {
    const mode = modeOf(file), roles = rolesOf(file), loads: Scene['loads'] = [];
    const chosen = (role: Role) => roles.includes(role) && choice[role] !== undefined ? fitting(files, role).find(f => f.name === choice[role] && f.at !== file.at) : undefined;
    const palette = chosen('palette'), tiles = chosen('tiles'), blocks = chosen('blocks');
    if (palette) loads.push({ kind: 'palette', file: palette.at, from: 0, to: ALL, dest: Math.max(0, Math.min(15, choice.row ?? 0)) * 16, layers: 3 });
    if (mode === 'colors') loads.push({ kind: 'palette', file: file.at, from: 0, to: ALL, dest: 0, layers: 3 });
    if (tiles) loads.push({ kind: 'tiles', file: tiles.at, from: 0, to: ALL, dest: 0, layers: 3 });
    if (mode === 'tiles') loads.push({ kind: 'tiles', file: file.at, from: 0, to: ALL, dest: 0, layers: 3 });
    if (blocks) loads.push({ kind: 'blocks', file: blocks.at, from: 0, to: ALL, dest: 0, layers: 1 });
    if (file.format === 'tilemap') loads.push({ kind: 'map', file: file.at, from: 0, to: 0, dest: 0, layers: 1 });
    return { at: file.at, name: file.name, loads, display: { shifted: false } };
}
/** Whether a file's map is shown as numbers: nothing was chosen that would give its cells a picture */
export const asNumbers = (file: Listed, scene: Scene): boolean => file.format === 'tilemap' && (!scene.loads.some(l => l.kind === 'tiles') || (modeOf(file) === 'blocks' && !scene.loads.some(l => l.kind === 'blocks')));

/** Greys for the colors that nothing fills: tiles without a palette, with as many greys as their pixels have values */
export function greys(board: Pick<Board, 'rgb' | 'words' | 'filled'>, bpp: number): void {
    const values = 1 << Math.min(8, bpp);
    for (let c = 0; c < 256; c++) {
        if (board.filled[c]) continue;
        const level = values > 16 ? c : Math.round((c % 16 % values) * 255 / (values - 1)), five = level >> 3;
        board.rgb.fill(level, c * 3, c * 3 + 3); board.words[c] = five | five << 5 | five << 10;
    }
}

type CellPlane = Plane & { priority: Uint8Array };
function paintCells(board: Board, { width, colors, priority }: CellPlane, view: TilemapView, x0: number, y0: number, across: number, down: number): void {
    for (let cy = y0; cy < y0 + down; cy++) for (let cx = x0; cx < x0 + across; cx++) {
        const at = cy * view.width + cx;
        if (at >= view.count) continue;
        const cell = cellOf(view, at), tile = board.tileOf(cell, 1), from = board.tiles[tile];
        if (!from) { board.missing.add(tile); continue; }
        const { image } = from, { width: w, height: h } = image.tile, sheet = image.width / w, sx = from.tile % sheet * w, sy = Math.floor(from.tile / sheet) * h;
        const flipX = !!(cell.flags & 1), flipY = !!(cell.flags & 2), high = cell.flags & 4 ? 1 : 0;
        for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
            const pixel = y < h && x < w ? image.pixels[(sy + (flipY ? h - 1 - y : y)) * image.width + sx + (flipX ? w - 1 - x : x)] : 0, to = (cy * 8 + y) * width + cx * 8 + x;
            priority[to] = high;
            if (pixel) colors[to] = cell.palette * 16 + pixel & 255;
        }
    }
}
/**
 * A map whose cells name tiles, as a layer for `compose`: what `Board.plane` gives for a map of metatiles.
 * `board.missing` gets the tiles that the cells ask for in vain.
 */
export function cellsPlane(board: Board, view: TilemapView): CellPlane {
    board.missing.clear();
    const width = view.width * 8, height = view.height * 8, out = { width, height, colors: new Uint16Array(width * height).fill(NOTHING), priority: new Uint8Array(width * height) };
    paintCells(board, out, view, 0, 0, view.width, view.height);
    return out;
}
/** Paints some cells again into the plane that `cellsPlane` made of the map, after they changed */
export function repaintCells(board: Board, plane: CellPlane, view: TilemapView, cells: { x: number; y: number; width: number; height: number }): void {
    if (plane.width !== view.width * 8 || plane.height !== view.height * 8) throw new Error('repaintCells: the plane is not one that cellsPlane made of this map');
    const x = Math.max(0, cells.x), y = Math.max(0, cells.y), across = Math.min(view.width, cells.x + cells.width) - x, down = Math.min(view.height, cells.y + cells.height) - y;
    for (let row = y * 8; row < (y + down) * 8; row++) { plane.colors.fill(NOTHING, row * plane.width + x * 8, row * plane.width + (x + across) * 8); plane.priority.fill(0, row * plane.width + x * 8, row * plane.width + (x + across) * 8); }
    paintCells(board, plane, view, x, y, across, down);
}

/** A map of the numbers from 0 on, `across` in a row: what a picker shows when the cells of a map have no picture */
export function numbered(count: number, across: number): TilemapView {
    const height = Math.max(1, Math.ceil(count / across));
    return { format: 'tilemap', width: across, height, cell: { width: 8, height: 8 }, count: across * height, tiles: Uint16Array.from({ length: across * height }, (_, i) => i) };
}

/** Where the choices are kept: `localStorage` of the page, which a browser may refuse */
type Notebook = Pick<Storage, 'getItem' | 'setItem'>;
const KEY = 'gaialabs-mapper-drawn-with';
/** What the visitor chose for the files of each ROM, by the SHA-1 of the ROM and the name of the file. Without storage, nothing is kept */
export function choices(notebook: () => Notebook = () => localStorage) {
    let all: Record<string, Record<string, Choice>> | undefined;
    const read = () => all ??= (() => { try { const kept = JSON.parse(notebook().getItem(KEY) ?? '{}'); return kept && typeof kept === 'object' ? kept : {}; } catch { return {}; } })();
    return {
        get(sha1: string, file: string): Choice { const c = read()[sha1]?.[file]; return c && typeof c === 'object' ? c : {}; },
        set(sha1: string, file: string, choice: Choice): void {
            const kept = read(), clean = Object.fromEntries(Object.entries(choice).filter(([, v]) => v !== undefined && v !== ''));
            if (Object.keys(clean).length) (kept[sha1] ??= {})[file] = clean; else delete kept[sha1]?.[file];
            try { notebook().setItem(KEY, JSON.stringify(kept)); } catch { /* no storage: the choice lasts until the page closes */ }
        },
    };
}
