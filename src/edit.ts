// Changes to the files of a scene, and their history. Nothing here knows the page or a game.
// A change belongs to one file: the map of a layer, or the sheet that a metatile comes from (`sourceOf` of @gaialabs/view).
import { setCell, type Cell } from '@gaialabs/view';
import type { TilemapView, View } from '@gaialabs/core';

export interface CellChange { at: number; before: Cell; after: Cell }
/** One step of the history. `cells`: cells of a map or a sheet. `whole`: the file has another view, after a resize or an import */
export type Change =
    | { kind: 'cells'; file: number; what: string; cells: CellChange[] }
    | { kind: 'whole'; file: number; what: string; before: View; after: View };

const same = (a: Cell, b: Cell) => a.tile === b.tile && a.palette === b.palette && a.flags === b.flags;

/** The cells that one stroke changes in one file: however often a cell is touched, it is in the step once */
export class Stroke {
    readonly #cells = new Map<number, CellChange>(); readonly file: number; readonly what: string;
    /** @param file the start of the file in the ROM @param what words for the step, such as "Stamp" */
    constructor(file: number, what: string) { this.file = file; this.what = what; }
    /** Changes a cell now. @returns whether it is another cell than before */
    set(view: TilemapView, at: number, cell: Partial<Cell>): boolean {
        const before = setCell(view, at, cell), after = { ...before, ...cell }, known = this.#cells.get(at);
        if (known) known.after = after; else this.#cells.set(at, { at, before, after });
        return !same(before, after);
    }
    /** The step for the history; nothing when all cells are as they were */
    get change(): Change | undefined {
        const cells = [...this.#cells.values()].filter(c => !same(c.before, c.after));
        return cells.length ? { kind: 'cells', file: this.file, what: this.what, cells } : undefined;
    }
}

/**
 * Does a step, or takes it back. @param files the files of the ROM by their start: a `whole` step gives a file another view
 */
export function apply(files: Map<number, { view: View }>, change: Change, back = false): void {
    const file = files.get(change.file);
    if (!file) throw new Error('The file of this step is not loaded');
    if (change.kind === 'whole') { file.view = back ? change.before : change.after; return; }
    if (file.view.format !== 'tilemap') throw new Error('The file of this step is not a map');
    for (const c of change.cells) setCell(file.view, c.at, back ? c.before : c.after);
}

/** Up to `limit` steps that can be taken back, and those that were */
export class History {
    readonly #done: Change[] = []; readonly #undone: Change[] = [];
    /** How many steps of the history have changed each file, and not been taken back */
    readonly #count = new Map<number, number>();
    readonly limit: number;
    constructor(limit = 200) { this.limit = limit; }
    get canUndo() { return this.#done.length > 0; }
    get canRedo() { return this.#undone.length > 0; }
    /** The words of the step that undo, redo would take */
    get next(): { undo?: string; redo?: string } { return { undo: this.#done.at(-1)?.what, redo: this.#undone.at(-1)?.what }; }
    #note(file: number, by: number) { this.#count.set(file, (this.#count.get(file) ?? 0) + by); }
    /** A step that was done already. What was taken back before it can no longer be done again */
    add(change: Change): void {
        this.#done.push(change); this.#undone.length = 0; this.#note(change.file, 1);
        // A step that falls out of the history stays done: its file stays changed
        if (this.#done.length > this.limit) this.#done.shift();
    }
    /** Takes the last step back in `files`. @returns the step, or nothing when there is none */
    undo(files: Map<number, { view: View }>): Change | undefined {
        const change = this.#done.pop();
        if (change) { apply(files, change, true); this.#undone.push(change); this.#note(change.file, -1); }
        return change;
    }
    redo(files: Map<number, { view: View }>): Change | undefined {
        const change = this.#undone.pop();
        if (change) { apply(files, change); this.#done.push(change); this.#note(change.file, 1); }
        return change;
    }
    /**
     * Takes back a step that turned out to be one its file cannot hold, without a way to do it again.
     * @returns false when it is no longer the last step: then nothing is changed
     */
    revoke(files: Map<number, { view: View }>, change: Change): boolean {
        if (this.#done.at(-1) !== change) return false;
        this.#done.pop(); apply(files, change, true); this.#note(change.file, -1);
        return true;
    }
    /** Whether steps of this history have left the file other than it was when the history began */
    changed(file: number): boolean { return (this.#count.get(file) ?? 0) > 0; }
    /** Forgets the steps of a file, or all: after a file was put back as it is in the ROM */
    clear(file?: number): void {
        if (file === undefined) { this.#done.length = this.#undone.length = 0; this.#count.clear(); return; }
        for (const list of [this.#done, this.#undone]) for (let i = list.length - 1; i >= 0; i--) if (list[i].file === file) list.splice(i, 1);
        this.#count.delete(file);
    }
}

/** The cells between two cells of a map, the second one included: a quick stroke leaves no gaps */
export function between(from: { x: number; y: number }, to: { x: number; y: number }): { x: number; y: number }[] {
    const steps = Math.max(Math.abs(to.x - from.x), Math.abs(to.y - from.y)), out: { x: number; y: number }[] = [];
    for (let i = 1; i <= steps; i++) out.push({ x: Math.round(from.x + (to.x - from.x) * i / steps), y: Math.round(from.y + (to.y - from.y) * i / steps) });
    return out;
}

/**
 * The number that a cell of a metatile must hold to show a tile of video memory, with the other bits of the number kept.
 * @param mask the bits of the number that are the tile @param page what the layer adds to it
 * @returns nothing when the layer cannot show that tile
 */
export function tileFor(old: number, shown: number, mask: number, page: number): number | undefined {
    const value = old & ~mask | shown & mask;
    return ((value & mask) | page) === shown ? value : undefined;
}

/**
 * A map with all its cells moved by a number of cells. Cells that leave on one side come back on the other when `wrap`
 * is set; else they are lost and the cells that become free hold `fill`.
 */
export function nudged(view: TilemapView, dx: number, dy: number, wrap: boolean, fill = 0): TilemapView {
    const { width, height } = view, move = <T extends Uint8Array | Uint16Array>(from: T, empty: number): T => {
        const to = new (from.constructor as new (n: number) => T)(from.length);
        to.fill(empty);
        for (let y = 0; y < height; y++) {
            let sy = y - dy;
            if (wrap) sy = (sy % height + height) % height; else if (sy < 0 || sy >= height) continue;
            for (let x = 0; x < width; x++) {
                let sx = x - dx;
                if (wrap) sx = (sx % width + width) % width; else if (sx < 0 || sx >= width) continue;
                to[y * width + x] = from[sy * width + sx];
            }
        }
        return to;
    };
    return { ...view, tiles: move(view.tiles, fill), ...view.palettes && { palettes: move(view.palettes, 0) }, ...view.flags && { flags: move(view.flags, 0) } };
}
