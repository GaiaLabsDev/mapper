// A picture on a canvas that can be moved and zoomed, as the canvas of the first Gaia Mapper did it: the wheel zooms at
// the pointer, the middle button or Shift and the left one move it, the left button clicks and drags, the right one
// clicks or drags. It knows nothing of scenes or of what a click does.
import type { Picture } from '@gaialabs/view';

export interface ViewEvents {
    /** The pointer is over this place of the picture, in its pixels */
    hover?(x: number, y: number): void;
    /** A button is pressed there, or the left one is held and moved. @param button 0 left; 2 right, or left with Ctrl */
    click?(x: number, y: number, button: number): void;
    /** Draws over the picture, in its pixels */
    draw?(ink: CanvasRenderingContext2D, zoom: number): void;
    /** The left button is let go after `click` */
    dragEnd?(): void;
    rightDragStart?(x: number, y: number): void;
    rightDrag?(x: number, y: number): void;
    rightDragEnd?(): void;
}
const MIN = 0.25, MAX = 32, FIT_MAX = 16, RIGHT_DRAG = 5;

export class CanvasView {
    readonly canvas: HTMLCanvasElement;
    readonly #ink: CanvasRenderingContext2D; readonly #events: ViewEvents;
    #panX = 0; #panY = 0; #zoom = 1; #panning = false; #leftDown = false; #leftDrag = false; #lastX = 0; #lastY = 0;
    #width = 0; #height = 0; #cssWidth = 0; #cssHeight = 0; #dpr = 1;
    #image?: HTMLCanvasElement; #imageInk?: CanvasRenderingContext2D;
    #rightDown = false; #rightDragging = false; #rightX = 0; #rightY = 0; #menuOwed = false;

    constructor(canvas: HTMLCanvasElement, events: ViewEvents) {
        this.canvas = canvas; this.#ink = canvas.getContext('2d')!; this.#events = events;
        canvas.addEventListener('mousedown', e => this.#down(e));
        canvas.addEventListener('mousemove', e => this.#move(e));
        canvas.addEventListener('mouseup', e => this.#up(e));
        canvas.addEventListener('mouseleave', e => this.#up(e));
        canvas.addEventListener('wheel', e => this.#wheel(e), { passive: false });
        canvas.addEventListener('contextmenu', e => this.#menu(e));
        const parent = canvas.parentElement!;
        new ResizeObserver(() => { const box = parent.getBoundingClientRect(); this.#resize(Math.floor(box.width), Math.floor(box.height)); this.fit(); }).observe(parent);
    }

    get zoom() { return this.#zoom; }
    /** The size of the picture in its pixels; 0 when there is none */
    get width() { return this.#width; }
    get height() { return this.#height; }

    /**
     * Shows a picture. Place and zoom stay unless the size is another one, or `fit` asks for the whole picture.
     */
    show(picture: Picture | undefined, fit: boolean): void {
        if (!picture) { this.#image = this.#imageInk = undefined; this.#width = this.#height = 0; return this.redraw(); }
        const other = picture.width !== this.#width || picture.height !== this.#height;
        if (other || !this.#image) {
            this.#width = picture.width; this.#height = picture.height;
            this.#image = document.createElement('canvas'); this.#image.width = picture.width; this.#image.height = picture.height;
            this.#imageInk = this.#image.getContext('2d')!;
        }
        this.#imageInk!.putImageData(new ImageData(picture.data, picture.width, picture.height), 0, 0);
        if (fit || other) this.fit(); else this.redraw();
    }
    /** Puts a part of the picture there again */
    patch(part: Picture, left: number, top: number): void {
        this.#imageInk?.putImageData(new ImageData(part.data, part.width, part.height), left, top);
    }

    #resize(width: number, height: number): void {
        this.#dpr = devicePixelRatio || 1; this.#cssWidth = width; this.#cssHeight = height;
        this.canvas.width = Math.round(width * this.#dpr); this.canvas.height = Math.round(height * this.#dpr);
        this.canvas.style.width = `${width}px`; this.canvas.style.height = `${height}px`;
        this.redraw();
    }
    /** The whole picture, in the middle */
    fit(): void {
        if (!this.#width || !this.#height) return;
        this.#zoom = Math.max(MIN, Math.min(this.#cssWidth / this.#width, this.#cssHeight / this.#height, FIT_MAX));
        this.#panX = (this.#cssWidth - this.#width * this.#zoom) / 2; this.#panY = (this.#cssHeight - this.#height * this.#zoom) / 2;
        this.redraw();
    }
    /** Zooms by steps of the wheel at a place of the canvas, the middle without one */
    zoomBy(steps: number, x = this.#cssWidth / 2, y = this.#cssHeight / 2): void {
        const old = this.#zoom;
        this.#zoom = Math.max(MIN, Math.min(MAX, old * 1.15 ** steps));
        this.#panX = x - (x - this.#panX) * (this.#zoom / old); this.#panY = y - (y - this.#panY) * (this.#zoom / old);
        this.redraw();
    }
    /** Moves the picture so that a place of it can be seen */
    reveal(x: number, y: number, size: number): void {
        const left = x * this.#zoom + this.#panX, top = y * this.#zoom + this.#panY, by = size * this.#zoom;
        if (left < 0) this.#panX -= left; else if (left + by > this.#cssWidth) this.#panX -= left + by - this.#cssWidth;
        if (top < 0) this.#panY -= top; else if (top + by > this.#cssHeight) this.#panY -= top + by - this.#cssHeight;
    }

    redraw(): void {
        const ink = this.#ink;
        ink.setTransform(this.#dpr, 0, 0, this.#dpr, 0, 0);
        ink.imageSmoothingEnabled = false;
        ink.clearRect(0, 0, this.#cssWidth, this.#cssHeight);
        if (!this.#image) return;
        ink.save(); ink.translate(this.#panX, this.#panY); ink.scale(this.#zoom, this.#zoom);
        ink.drawImage(this.#image, 0, 0);
        this.#events.draw?.(ink, this.#zoom);
        ink.restore();
    }

    #at(clientX: number, clientY: number): { x: number; y: number } {
        const box = this.canvas.getBoundingClientRect();
        return { x: (clientX - box.left - this.#panX) / this.#zoom, y: (clientY - box.top - this.#panY) / this.#zoom };
    }
    #down(e: MouseEvent): void {
        if (e.button === 1 || e.button === 0 && e.shiftKey) {
            this.#panning = true; this.#lastX = e.clientX; this.#lastY = e.clientY; this.canvas.style.cursor = 'grabbing';
            return e.preventDefault();
        }
        if (e.button === 2) { this.#rightDown = this.#menuOwed = true; this.#rightX = e.clientX; this.#rightY = e.clientY; return e.preventDefault(); }
        if (e.button !== 0) return;
        const { x, y } = this.#at(e.clientX, e.clientY);
        // Ctrl and the left button take what is there, as the right button does, and start no drag
        this.#leftDown = true; this.#leftDrag = !e.ctrlKey;
        this.#events.click?.(x, y, e.ctrlKey ? 2 : 0);
    }
    #move(e: MouseEvent): void {
        if (this.#panning) {
            this.#panX += e.clientX - this.#lastX; this.#panY += e.clientY - this.#lastY; this.#lastX = e.clientX; this.#lastY = e.clientY;
            return this.redraw();
        }
        // The right button went up where the page could not see it
        if (this.#rightDown && !(e.buttons & 2)) this.#rightUp(this.#rightX, this.#rightY);
        if (this.#rightDown && e.buttons & 2) {
            const dx = e.clientX - this.#rightX, dy = e.clientY - this.#rightY;
            if (!this.#rightDragging && dx * dx + dy * dy >= RIGHT_DRAG * RIGHT_DRAG) { this.#rightDragging = true; const from = this.#at(this.#rightX, this.#rightY); this.#events.rightDragStart?.(from.x, from.y); }
            if (this.#rightDragging) { const { x, y } = this.#at(e.clientX, e.clientY); this.#events.rightDrag?.(x, y); this.redraw(); }
            return;
        }
        const { x, y } = this.#at(e.clientX, e.clientY);
        this.#events.hover?.(x, y);
        // The left button held and moved: the drag goes on; with Ctrl it takes what it passes
        if (this.#leftDown && e.buttons & 1 && (e.ctrlKey || this.#leftDrag)) this.#events.click?.(x, y, e.ctrlKey ? 2 : 0);
    }
    #up(e: MouseEvent): void {
        if (this.#panning) { this.#panning = false; this.canvas.style.cursor = 'crosshair'; }
        if (this.#rightDown) { if (e.type === 'mouseup') this.#rightUp(e.clientX, e.clientY); else { if (this.#rightDragging) this.#events.rightDragEnd?.(); this.#rightDown = this.#rightDragging = false; } }
        this.#leftDown = false;
        if (this.#leftDrag) { this.#leftDrag = false; this.#events.dragEnd?.(); }
    }
    /**
     * The menu of the right button never opens here. Where a browser, a touch screen or a mouse tool asks for the menu
     * without ever letting the page see the right button go up, that request is the click of the right button.
     */
    #menu(e: MouseEvent): void {
        e.preventDefault();
        // The button is still down (some systems ask for the menu at once), or its click was done already
        if (this.#rightDown ? e.buttons & 2 : this.#menuOwed) { this.#menuOwed = false; return; }
        if (this.#rightDown) return this.#rightUp(e.clientX, e.clientY);
        const { x, y } = this.#at(e.clientX, e.clientY); this.#events.click?.(x, y, 2); this.redraw();
    }
    /** The right button is let go: a click where it was not dragged */
    #rightUp(clientX: number, clientY: number): void {
        const dragged = this.#rightDragging;
        this.#rightDown = this.#rightDragging = false;
        if (dragged) return void this.#events.rightDragEnd?.();
        const { x, y } = this.#at(clientX, clientY); this.#events.click?.(x, y, 2);
    }
    #wheel(e: WheelEvent): void {
        e.preventDefault();
        const box = this.canvas.getBoundingClientRect();
        this.zoomBy(e.deltaY < 0 ? 1 : -1, e.clientX - box.left, e.clientY - box.top);
    }
}
