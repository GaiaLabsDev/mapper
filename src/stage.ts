// The map on a canvas: a picture that can be moved and zoomed, with one selected cell, a grid, and strokes over its cells.
// It knows nothing of scenes or of what a stroke does.
import type { Picture } from '@gaialabs/view';
import { between } from './edit.ts';

export interface Cell { x: number; y: number }
export interface StageEvents {
    /** Another cell is selected */
    pick(cell: Cell): void;
    /** The new zoom, 1 for one pixel each */
    zoom(zoom: number): void;
    /** With the tool `edit`: a stroke begins on a cell, reaches another one, or ends */
    stroke?(phase: 'start' | 'move' | 'end', cell?: Cell): void;
    /** With the tool `edit`: the right button, or Ctrl and the left one, on a cell. @param part the quarter of the cell: 0 top left to 3 bottom right */
    take?(cell: Cell, part: number): void;
}
const ZOOMS = [0.25, 0.5, 1, 2, 3, 4, 6, 8];

export class Stage {
    readonly #canvas: HTMLCanvasElement; readonly #ink: CanvasRenderingContext2D; readonly #events: StageEvents;
    #image?: HTMLCanvasElement; #cell = { width: 16, height: 16 }; #x = 0; #y = 0; #zoom = 1; #picked?: Cell; #frame = 0; #tool: 'look' | 'edit' = 'look'; #grid = false;

    constructor(canvas: HTMLCanvasElement, events: StageEvents) {
        this.#canvas = canvas; this.#ink = canvas.getContext('2d')!; this.#events = events;
        new ResizeObserver(() => this.#draw()).observe(canvas);
        const cellAt = (e: PointerEvent | MouseEvent): { cell: Cell; part: number } | undefined => {
            if (!this.#image) return;
            const box = canvas.getBoundingClientRect(), px = (e.clientX - box.left - this.#x) / this.#zoom / this.#cell.width, py = (e.clientY - box.top - this.#y) / this.#zoom / this.#cell.height, x = Math.floor(px), y = Math.floor(py);
            return x >= 0 && y >= 0 && x < this.across && y < this.down ? { cell: { x, y }, part: (px - x >= 0.5 ? 1 : 0) + (py - y >= 0.5 ? 2 : 0) } : undefined;
        };
        let from: { x: number; y: number; moved: boolean } | undefined, last: Cell | undefined, stroke = false;
        canvas.addEventListener('pointerdown', e => {
            canvas.setPointerCapture(e.pointerId);
            const at = cellAt(e), edit = this.#tool === 'edit';
            if (edit && (e.button === 2 || e.button === 0 && (e.ctrlKey || e.metaKey))) { if (at) { this.pick(at.cell); this.#events.take?.(at.cell, at.part); } return; }
            if (edit && e.button === 0 && !e.shiftKey) { if (at) { stroke = true; last = at.cell; this.pick(at.cell); this.#events.stroke?.('start', at.cell); } return; }
            // Moving the map: the left button with the tool `look`; the middle one, or Shift and the left one, always
            if (e.button === 0 || e.button === 1) { from = { x: e.clientX, y: e.clientY, moved: edit }; if (e.button === 1) e.preventDefault(); }
        });
        canvas.addEventListener('pointermove', e => {
            if (stroke) {
                const at = cellAt(e);
                if (at && last && (at.cell.x !== last.x || at.cell.y !== last.y)) { for (const cell of between(last, at.cell)) this.#events.stroke?.('move', cell); last = at.cell; this.#picked = at.cell; this.#events.pick(at.cell); this.#later(); }
                return;
            }
            if (!from) return;
            if (!from.moved && Math.hypot(e.clientX - from.x, e.clientY - from.y) < 4) return;
            this.#x += e.clientX - from.x; this.#y += e.clientY - from.y; from = { x: e.clientX, y: e.clientY, moved: true };
            this.#later();
        });
        const end = (e?: PointerEvent) => {
            if (stroke) { stroke = false; last = undefined; this.#events.stroke?.('end'); }
            else if (e && from && !from.moved) { const at = cellAt(e); if (at) this.pick(at.cell); }
            from = undefined;
        };
        canvas.addEventListener('pointerup', end);
        canvas.addEventListener('pointercancel', () => end());
        canvas.addEventListener('contextmenu', e => { if (this.#tool === 'edit') e.preventDefault(); });
        canvas.addEventListener('wheel', e => { e.preventDefault(); const box = canvas.getBoundingClientRect(); this.zoomBy(e.deltaY < 0 ? 1 : -1, e.clientX - box.left, e.clientY - box.top); }, { passive: false });
        canvas.addEventListener('keydown', e => {
            if (e.ctrlKey || e.metaKey || e.altKey) return;
            const step: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
            if (step[e.key] && this.#image) {
                const now = this.#picked ?? { x: 0, y: 0 }, [dx, dy] = this.#picked ? step[e.key] : [0, 0];
                this.pick({ x: Math.max(0, Math.min(this.across - 1, now.x + dx)), y: Math.max(0, Math.min(this.down - 1, now.y + dy)) }, true);
            } else if (e.key === '+' || e.key === '=') this.zoomBy(1); else if (e.key === '-') this.zoomBy(-1); else if (e.key === '0') this.fit();
            // With the tool `edit`: Enter or the space bar stamps on the selected cell, I takes what is there
            else if (this.#tool === 'edit' && this.#picked && (e.key === 'Enter' || e.key === ' ')) { this.#events.stroke?.('start', this.#picked); this.#events.stroke?.('end'); }
            else if (this.#tool === 'edit' && this.#picked && e.key.toLowerCase() === 'i') this.#events.take?.(this.#picked, 0);
            else return;
            e.preventDefault();
        });
        // Ctrl takes instead of stamping: the pointer shows it
        const held = (e: KeyboardEvent) => { canvas.classList.toggle('take', this.#tool === 'edit' && (e.ctrlKey || e.metaKey)); };
        addEventListener('keydown', held); addEventListener('keyup', held); addEventListener('blur', () => canvas.classList.remove('take'));
    }

    get across() { return this.#image ? Math.ceil(this.#image.width / this.#cell.width) : 0; }
    get down() { return this.#image ? Math.ceil(this.#image.height / this.#cell.height) : 0; }
    get picked() { return this.#picked; }
    /** `look`: the left button moves the map. `edit`: it draws a stroke, and the middle button or Shift moves the map */
    get tool() { return this.#tool; }
    set tool(tool: 'look' | 'edit') { this.#tool = tool; this.#canvas.dataset.tool = tool; }
    /** Lines between the cells, where they are large enough to see */
    set grid(on: boolean) { this.#grid = on; this.#draw(); }

    /** Another picture. @param keep the place and the selected cell stay: it is the same map, shown differently */
    show(picture: Picture | undefined, cell: { width: number; height: number }, keep = false) {
        this.#cell = cell;
        if (!picture) this.#image = undefined;
        else {
            this.#image ??= document.createElement('canvas');
            const size = this.#image.width !== picture.width || this.#image.height !== picture.height;
            if (size) { this.#image.width = picture.width; this.#image.height = picture.height; }
            this.#image.getContext('2d')!.putImageData(new ImageData(picture.data, picture.width, picture.height), 0, 0);
            if (keep && size && this.#picked && (this.#picked.x >= this.across || this.#picked.y >= this.down)) this.#picked = undefined;
        }
        if (!keep) { this.#picked = undefined; this.fit(); } else this.#draw();
    }
    /** A part of the picture is another one: only that part is put again */
    patch(part: Picture, left: number, top: number) {
        this.#image?.getContext('2d')!.putImageData(new ImageData(part.data, part.width, part.height), left, top);
        this.#later();
    }
    pick(cell: Cell | undefined, bringIntoView = false) {
        this.#picked = cell;
        if (cell && bringIntoView) {
            const w = this.#cell.width * this.#zoom, h = this.#cell.height * this.#zoom, left = this.#x + cell.x * w, top = this.#y + cell.y * h, { clientWidth, clientHeight } = this.#canvas;
            if (left < 0) this.#x -= left; else if (left + w > clientWidth) this.#x -= left + w - clientWidth;
            if (top < 0) this.#y -= top; else if (top + h > clientHeight) this.#y -= top + h - clientHeight;
        }
        this.#draw();
        if (cell) this.#events.pick(cell);
    }
    /** One step in or out, around a point of the canvas; its middle when none is named */
    zoomBy(steps: number, x = this.#canvas.clientWidth / 2, y = this.#canvas.clientHeight / 2) {
        const at = ZOOMS.findIndex(z => z >= this.#zoom), next = ZOOMS[Math.max(0, Math.min(ZOOMS.length - 1, (at < 0 ? ZOOMS.length - 1 : at) + steps))];
        this.#x = x - (x - this.#x) * next / this.#zoom; this.#y = y - (y - this.#y) * next / this.#zoom; this.#zoom = next;
        this.#events.zoom(next); this.#draw();
    }
    /** The whole picture, as large as it fits with whole pixels */
    fit() {
        const { clientWidth, clientHeight } = this.#canvas;
        if (this.#image && clientWidth) {
            const most = Math.min(clientWidth / this.#image.width, clientHeight / this.#image.height);
            this.#zoom = ZOOMS.findLast(z => z <= most) ?? ZOOMS[0];
            this.#x = Math.round((clientWidth - this.#image.width * this.#zoom) / 2); this.#y = Math.round((clientHeight - this.#image.height * this.#zoom) / 2);
        }
        this.#events.zoom(this.#zoom); this.#draw();
    }
    #later() { this.#frame ||= requestAnimationFrame(() => { this.#frame = 0; this.#draw(); }); }
    #draw() {
        const canvas = this.#canvas, ratio = devicePixelRatio || 1, width = Math.round(canvas.clientWidth * ratio), height = Math.round(canvas.clientHeight * ratio), ink = this.#ink;
        if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
        ink.setTransform(1, 0, 0, 1, 0, 0); ink.clearRect(0, 0, width, height);
        if (!this.#image) return;
        ink.setTransform(ratio, 0, 0, ratio, 0, 0); ink.imageSmoothingEnabled = false;
        ink.drawImage(this.#image, this.#x, this.#y, this.#image.width * this.#zoom, this.#image.height * this.#zoom);
        const w = this.#cell.width * this.#zoom, h = this.#cell.height * this.#zoom, style = getComputedStyle(canvas);
        if (this.#grid && w >= 8 && h >= 8) {
            // Only the lines that are in sight
            const x0 = Math.max(0, Math.floor(-this.#x / w)), x1 = Math.min(this.across, Math.ceil((canvas.clientWidth - this.#x) / w)), y0 = Math.max(0, Math.floor(-this.#y / h)), y1 = Math.min(this.down, Math.ceil((canvas.clientHeight - this.#y) / h));
            ink.beginPath();
            for (let x = x0; x <= x1; x++) { ink.moveTo(Math.round(this.#x + x * w) + .5, this.#y + y0 * h); ink.lineTo(Math.round(this.#x + x * w) + .5, this.#y + y1 * h); }
            for (let y = y0; y <= y1; y++) { ink.moveTo(this.#x + x0 * w, Math.round(this.#y + y * h) + .5); ink.lineTo(this.#x + x1 * w, Math.round(this.#y + y * h) + .5); }
            ink.lineWidth = 1; ink.globalAlpha = .45; ink.strokeStyle = style.getPropertyValue('--gl-line') || 'grey'; ink.stroke(); ink.globalAlpha = 1;
        }
        if (this.#picked) {
            const x = this.#x + this.#picked.x * w, y = this.#y + this.#picked.y * h;
            // Two lines, so that it shows on every color
            ink.lineWidth = 3; ink.strokeStyle = style.getPropertyValue('--gl-navy') || 'black'; ink.strokeRect(x - .5, y - .5, w + 1, h + 1);
            ink.lineWidth = 1.5; ink.strokeStyle = style.getPropertyValue('--gl-gold') || 'white'; ink.strokeRect(x - .5, y - .5, w + 1, h + 1);
        }
    }
}
