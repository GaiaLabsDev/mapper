// Saving a file through a "Save as" dialog, as the first Gaia Mapper did: the visitor picks the place for every export,
// and each kind of file remembers its folder. The dialog exists in Chromium browsers on HTTPS or localhost only; anywhere
// else the file is a plain download, and the result says why.

interface Writable { write(data: Blob): Promise<void>; close(): Promise<void> }
interface Handle { name: string; createWritable(): Promise<Writable> }
type Picker = (options: { id: string; suggestedName: string; types: { description: string; accept: Record<string, string[]> }[] }) => Promise<Handle>;

export interface SaveRequest {
    /** With its extension. The visitor may change it */
    suggestedName: string;
    /** For the kind of file in the dialog */
    description: string;
    mime: string;
    /** With the dot */
    extension: string;
    /** Each place remembers the folder that was used last with it */
    place: 'mapper-assets' | 'mapper-images';
}
export type SaveResult = { kind: 'saved'; name: string } | { kind: 'cancelled' } | { kind: 'downloaded'; name: string; reason: string };

function picker(): { pick: Picker } | { reason: string } {
    const pick = (window as unknown as { showSaveFilePicker?: Picker }).showSaveFilePicker;
    if (!isSecureContext) return { reason: `this page (${location.origin}) is not HTTPS or localhost, so the browser hides the save dialog` };
    if (typeof pick !== 'function') return { reason: 'this browser has no save dialog support (use Chrome or Edge)' };
    return { pick: pick.bind(window) };
}
function download(blob: Blob, name: string): void {
    const address = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = address; a.download = name;
    document.body.append(a); a.click(); a.remove();
    // Too early, this can stop the download of a large file before it starts
    setTimeout(() => URL.revokeObjectURL(address), 60_000);
}

/**
 * Asks where to save, then writes the file. Call it straight from the click: the browser opens the dialog for a real
 * click only. `produce` runs when the dialog is answered, so slow work does not delay it past that click.
 */
export async function saveFile(request: SaveRequest, produce: () => Blob | Promise<Blob>): Promise<SaveResult> {
    const found = picker();
    if ('reason' in found) { download(await produce(), request.suggestedName); return { kind: 'downloaded', name: request.suggestedName, reason: found.reason }; }
    let handle: Handle;
    try {
        handle = await found.pick({ id: request.place, suggestedName: request.suggestedName, types: [{ description: request.description, accept: { [request.mime]: [request.extension] } }] });
    } catch (e) {
        if (e instanceof DOMException && e.name === 'AbortError') return { kind: 'cancelled' };
        if (e instanceof DOMException && e.name === 'SecurityError') { download(await produce(), request.suggestedName); return { kind: 'downloaded', name: request.suggestedName, reason: e.message }; }
        throw e;
    }
    const blob = await produce(), writable = await handle.createWritable();
    try { await writable.write(blob); } finally { await writable.close(); }
    return { kind: 'saved', name: handle.name };
}

/** A name for a file from any text */
export const fileName = (text: string) => text.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '').replace(/\s+/g, ' ').trim() || 'map';
