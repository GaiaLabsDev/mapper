// The map on a canvas: a picture that can be moved and zoomed, with one selected cell. It knows nothing of scenes.
import type { Picture } from '@gaialabs/view';

export interface Cell { x: number; y: number }
const ZOOMS = [0.25, 0.5, 1, 2, 3, 4, 6, 8];

export class Stage {
    readonly #canvas: HTMLCanvasElement; readonly #ink: CanvasRenderingContext2D; readonly #onPick: (cell: Cell) => void; readonly #onZoom: (zoom: number) => void;
    #image?: HTMLCanvasElement; #cell = { width: 16, height: 16 }; #x = 0; #y = 0; #zoom = 1; #picked?: Cell; #frame = 0;

    /** @param onPick called when another cell is selected @param onZoom called with the new zoom, 1 for one pixel each */
    constructor(canvas: HTMLCanvasElement, onPick: (cell: Cell) => void, onZoom: (zoom: number) => void) {
        this.#canvas = canvas; this.#ink = canvas.getContext('2d')!; this.#onPick = onPick; this.#onZoom = onZoom;
        new ResizeObserver(() => this.#draw()).observe(canvas);
        let from: { x: number; y: number; moved: boolean } | undefined;
        canvas.addEventListener('pointerdown', e => { from = { x: e.clientX, y: e.clientY, moved: false }; canvas.setPointerCapture(e.pointerId); });
        canvas.addEventListener('pointermove', e => {
            if (!from) return;
            if (!from.moved && Math.hypot(e.clientX - from.x, e.clientY - from.y) < 4) return;
            this.#x += e.clientX - from.x; this.#y += e.clientY - from.y; from = { x: e.clientX, y: e.clientY, moved: true };
            this.#later();
        });
        canvas.addEventListener('pointerup', e => {
            if (from && !from.moved && this.#image) {
                const box = canvas.getBoundingClientRect(), x = Math.floor((e.clientX - box.left - this.#x) / this.#zoom / this.#cell.width), y = Math.floor((e.clientY - box.top - this.#y) / this.#zoom / this.#cell.height);
                if (x >= 0 && y >= 0 && x < this.across && y < this.down) this.pick({ x, y });
            }
            from = undefined;
        });
        canvas.addEventListener('pointercancel', () => { from = undefined; });
        canvas.addEventListener('wheel', e => { e.preventDefault(); const box = canvas.getBoundingClientRect(); this.zoomBy(e.deltaY < 0 ? 1 : -1, e.clientX - box.left, e.clientY - box.top); }, { passive: false });
        canvas.addEventListener('keydown', e => {
            const step: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
            if (step[e.key] && this.#image) {
                const now = this.#picked ?? { x: 0, y: 0 }, [dx, dy] = this.#picked ? step[e.key] : [0, 0];
                this.pick({ x: Math.max(0, Math.min(this.across - 1, now.x + dx)), y: Math.max(0, Math.min(this.down - 1, now.y + dy)) }, true);
            } else if (e.key === '+' || e.key === '=') this.zoomBy(1); else if (e.key === '-') this.zoomBy(-1); else if (e.key === '0') this.fit(); else return;
            e.preventDefault();
        });
    }

    get across() { return this.#image ? Math.ceil(this.#image.width / this.#cell.width) : 0; }
    get down() { return this.#image ? Math.ceil(this.#image.height / this.#cell.height) : 0; }
    get picked() { return this.#picked; }

    /** Another picture. @param keep the place and the selected cell stay: it is the same map, shown differently */
    show(picture: Picture | undefined, cell: { width: number; height: number }, keep = false) {
        this.#cell = cell;
        if (!picture) this.#image = undefined;
        else {
            this.#image ??= document.createElement('canvas');
            this.#image.width = picture.width; this.#image.height = picture.height;
            this.#image.getContext('2d')!.putImageData(new ImageData(picture.data, picture.width, picture.height), 0, 0);
        }
        if (!keep) { this.#picked = undefined; this.fit(); } else this.#draw();
    }
    pick(cell: Cell | undefined, bringIntoView = false) {
        this.#picked = cell;
        if (cell && bringIntoView) {
            const w = this.#cell.width * this.#zoom, h = this.#cell.height * this.#zoom, left = this.#x + cell.x * w, top = this.#y + cell.y * h, { clientWidth, clientHeight } = this.#canvas;
            if (left < 0) this.#x -= left; else if (left + w > clientWidth) this.#x -= left + w - clientWidth;
            if (top < 0) this.#y -= top; else if (top + h > clientHeight) this.#y -= top + h - clientHeight;
        }
        this.#draw();
        if (cell) this.#onPick(cell);
    }
    /** One step in or out, around a point of the canvas; its middle when none is named */
    zoomBy(steps: number, x = this.#canvas.clientWidth / 2, y = this.#canvas.clientHeight / 2) {
        const at = ZOOMS.findIndex(z => z >= this.#zoom), next = ZOOMS[Math.max(0, Math.min(ZOOMS.length - 1, (at < 0 ? ZOOMS.length - 1 : at) + steps))];
        this.#x = x - (x - this.#x) * next / this.#zoom; this.#y = y - (y - this.#y) * next / this.#zoom; this.#zoom = next;
        this.#onZoom(next); this.#draw();
    }
    /** The whole picture, as large as it fits with whole pixels */
    fit() {
        const { clientWidth, clientHeight } = this.#canvas;
        if (this.#image && clientWidth) {
            const most = Math.min(clientWidth / this.#image.width, clientHeight / this.#image.height);
            this.#zoom = ZOOMS.findLast(z => z <= most) ?? ZOOMS[0];
            this.#x = Math.round((clientWidth - this.#image.width * this.#zoom) / 2); this.#y = Math.round((clientHeight - this.#image.height * this.#zoom) / 2);
        }
        this.#onZoom(this.#zoom); this.#draw();
    }
    #later() { this.#frame ||= requestAnimationFrame(() => { this.#frame = 0; this.#draw(); }); }
    #draw() {
        const canvas = this.#canvas, ratio = devicePixelRatio || 1, width = Math.round(canvas.clientWidth * ratio), height = Math.round(canvas.clientHeight * ratio), ink = this.#ink;
        if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
        ink.setTransform(1, 0, 0, 1, 0, 0); ink.clearRect(0, 0, width, height);
        if (!this.#image) return;
        ink.setTransform(ratio, 0, 0, ratio, 0, 0); ink.imageSmoothingEnabled = false;
        ink.drawImage(this.#image, this.#x, this.#y, this.#image.width * this.#zoom, this.#image.height * this.#zoom);
        if (this.#picked) {
            const w = this.#cell.width * this.#zoom, h = this.#cell.height * this.#zoom, x = this.#x + this.#picked.x * w, y = this.#y + this.#picked.y * h;
            // Two lines, so that it shows on every color
            ink.lineWidth = 3; ink.strokeStyle = getComputedStyle(canvas).getPropertyValue('--gl-navy') || 'black'; ink.strokeRect(x - .5, y - .5, w + 1, h + 1);
            ink.lineWidth = 1.5; ink.strokeStyle = getComputedStyle(canvas).getPropertyValue('--gl-gold') || 'white'; ink.strokeRect(x - .5, y - .5, w + 1, h + 1);
        }
    }
}
