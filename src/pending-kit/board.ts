// PENDING FOR @gaialabs/view (M3 of the migration plan). Delete it here once view has it.
// `Board` of @gaialabs/view 0.3.0 counts tiles in 16s and metatiles in 8s, and takes `shifted` of a scene. The contract
// counts in ones and has `display`. This file turns one into the other, and paints what a viewer of scenes shows.
import type { TilemapView, View } from '@gaialabs/core';
import { blank, Board, putTile, type Cell, type Picture } from '@gaialabs/view';
import type { Plane } from './blend.ts';
import type { Load, Metatile, Scene } from './scenes.ts';

/** TILE_FLIP_X, TILE_FLIP_Y and TILE_PRIORITY of core. Named here, so that a page does not load core for three numbers */
const TILE_FLIP_X = 1, TILE_FLIP_Y = 2, TILE_PRIORITY = 4;
/** What `Board` counts in today */
const TILES = 16, METATILES = 8;
const old = (load: Load): Load => load.kind === 'tiles' ? { ...load, from: load.from / TILES, to: load.to / TILES, dest: load.dest / TILES }
    : load.kind === 'blocks' ? { ...load, from: load.from / METATILES, to: load.to / METATILES, dest: load.dest / METATILES } : load;

/** The board of a scene of the contract. @param views decoded files by their start */
export const boardOf = (scene: Scene, views: Map<number, { view: View }>): Board => new Board({ loads: scene.loads.map(old), shifted: scene.display.shifted }, views);

/** The view format that a load needs */
export const FORMATS: Record<Load['kind'], View['format']> = { tiles: 'indexed-image', palette: 'palette', blocks: 'tilemap', map: 'tilemap', sprites: 'sprites' };

/** The map of a layer: the last one that the scene loads for it */
export function mapOf(scene: Scene, views: Map<number, { view: View }>, layer: number): { load: Load; view: TilemapView } | undefined {
    for (const load of scene.loads.toReversed()) {
        const view = load.kind === 'map' && load.layers & layer ? views.get(load.file)?.view : undefined;
        if (view?.format === 'tilemap') return { load, view };
    }
}

/** A layer as the scene paints it, with the priority bit of each of its tiles */
export function planeOf(board: Board, map: TilemapView, layer: number): Plane & { missing: number[] } {
    const picture = board.paintMap(map, layer), missing = [...board.missing], across = map.width * 2, priority = new Uint8Array(across * map.height * 2), blocks = board.blocks.get(layer);
    for (let i = 0; i < map.count; i++) blocks?.[map.tiles[i]]?.forEach((c, k) => { if (c.flags & TILE_PRIORITY) priority[(Math.floor(i / map.width) * 2 + (k >> 1)) * across + i % map.width * 2 + (k & 1)] = 1; });
    return { picture, priority, across, missing };
}

/** All metatiles of a layer side by side, `across` in a row. @returns how many there are too */
export function paintMetatiles(board: Board, layer: number, across = 16): { picture: Picture; count: number } {
    const blocks = board.blocks.get(layer) ?? [], count = blocks.length, rows = Math.max(1, Math.ceil(count / across)), width = across * 2;
    const view: TilemapView = { format: 'tilemap', width, height: rows * 2, cell: { width: 8, height: 8 }, count: width * rows * 2, tiles: new Uint16Array(width * rows * 2), palettes: new Uint8Array(width * rows * 2), flags: new Uint8Array(width * rows * 2) };
    const picture = blank(width * 8, rows * 16);
    // A place without a metatile stays empty: a board has no tile "nothing"
    const one: TilemapView = { ...view, width: 2, height: 2, count: 4, tiles: new Uint16Array(4), palettes: new Uint8Array(4), flags: new Uint8Array(4) };
    const missing = new Set<number>();
    blocks.forEach((cells, b) => {
        if (!cells) return;
        cells.forEach((c, k) => { one.tiles[k] = c.tile; one.palettes![k] = c.palette; one.flags![k] = c.flags; });
        const small = board.paintBlocks(one, layer);
        board.missing.forEach(t => missing.add(t));
        for (let row = 0; row < 16; row++) picture.data.set(small.data.subarray(row * 64, row * 64 + 64), ((Math.floor(b / across) * 16 + row) * picture.width + b % across * 16) * 4);
    });
    board.missing.clear(); missing.forEach(t => board.missing.add(t));
    return { picture, count };
}

/** The tiles in video memory, 16 in a row, colored with one palette row. @param aside the tiles for sprites */
export function paintTiles(board: Board, row: number, aside = false, across = 16): { picture: Picture; count: number } {
    const tiles = aside ? board.spriteTiles : board.tiles, count = tiles.length, picture = blank(across * 8, Math.max(1, Math.ceil(count / across)) * 8);
    tiles.forEach((tile, i) => { if (tile) putTile(picture, i % across * 8, Math.floor(i / across) * 8, tile, board, row * 16, false, false); });
    return { picture, count };
}

/** The 256 colors, 16 in a row; a color that the scene does not load stays empty */
export function paintColors(board: Board, size = 8): Picture {
    const picture = blank(16 * size, 16 * size);
    for (let c = 0; c < 256; c++) if (board.filled[c]) for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) picture.data.set([board.rgb[c * 3], board.rgb[c * 3 + 1], board.rgb[c * 3 + 2], 255], ((Math.floor(c / 16) * size + y) * picture.width + c % 16 * size + x) * 4);
    return picture;
}

/** What one cell of a metatile says, with the marks of the game */
export interface CellFacts { tile: number; shown: number; row: number; flipX: boolean; flipY: boolean; priority: boolean; marks: string[] }
/**
 * @param metatile how the game splits the tile number; without it the whole number is the tile
 * @returns `shown`: the tile in video memory that the layer shows for it
 */
export function factsOf(board: Board, cell: Cell, layer: number, metatile?: Metatile): CellFacts {
    return {
        tile: metatile ? cell.tile & metatile.tile : cell.tile, shown: board.tileOf(cell, layer), row: cell.palette,
        flipX: !!(cell.flags & TILE_FLIP_X), flipY: !!(cell.flags & TILE_FLIP_Y), priority: !!(cell.flags & TILE_PRIORITY),
        marks: (metatile?.marks ?? []).filter(m => cell.tile & m.mask).map(m => m.name),
    };
}
