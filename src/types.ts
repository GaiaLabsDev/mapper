// What the worker and the page tell each other, beyond what @gaialabs/library defines.
import type { Load, Metatile, Scene, View } from '@gaialabs/core';

/** What the scan of a ROM gives */
export interface Scan {
    /** The format of the game's scenes export; nothing for a game without one */
    format?: number;
    /** The format that the worker's @gaialabs/core reads */
    reads: number;
    /** Empty when the format is not one that this page reads */
    scenes: Scene[];
    metatile?: Metatile;
}
/** A decoded file of a scene */
export interface SceneFile {
    name: string; type: string; view: View;
    /** The extension that the map gives an extracted file of this type */
    extension: string;
    /** Whether the view can be written back to the bytes it was read from: true, or the reason why not. Only then a change can be saved */
    save: true | string;
}
/** A file in its extracted form: unpacked, as the tools of the map write it */
export interface Extracted { name: string; bytes: Uint8Array<ArrayBuffer> }
/** The files of a scene, by their start in the ROM, and the loads that could not be shown, each with the reason */
export interface SceneFiles { files: [number, SceneFile][]; skipped: { load: Load; name?: string; why: string }[] }
