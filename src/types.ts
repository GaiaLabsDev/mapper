// What the worker and the page tell each other, beyond what @gaialabs/library defines.
import type { View } from '@gaialabs/core';
import type { Load, Metatile, Scene } from './pending-kit/scenes.ts';

/** What the scan of a ROM gives */
export interface Scan {
    /** The format of the game's scenes export; nothing for a game without one */
    format?: number;
    /** Empty when the format is not one that this page reads */
    scenes: Scene[];
    metatile?: Metatile;
}
/** A decoded file of a scene */
export interface SceneFile { name: string; type: string; view: View }
/** The files of a scene, by their start in the ROM, and the loads that could not be shown, each with the reason */
export interface SceneFiles { files: [number, SceneFile][]; skipped: { load: Load; name?: string; why: string }[] }
