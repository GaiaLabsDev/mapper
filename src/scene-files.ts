// What the worker does for scenes, apart from the worker itself, so that tests can call it.
import { readScenes, SCENES_FORMAT, type Scene } from '@gaialabs/core';
import type { Desk, Found, Game } from '@gaialabs/library/worker';
import type { Scan, SceneFiles } from './types.ts';

/** The view format that a load needs: `LOAD_FORMATS` of @gaialabs/view, which a worker does not load for five words */
const FORMATS = { tiles: 'indexed-image', palette: 'palette', blocks: 'tilemap', map: 'tilemap', sprites: 'sprites' } as const;

/** The name the map has for a scene number */
const nameOf = (game: Game) => (id: number) => { const s = game.root.scenes?.[id]; return s?.description || s?.name?.replaceAll('_', ' ') || undefined; };

/** The scenes of a ROM, as its game's code describes them. A game without that code has none */
export function scanOf(found: Found): Scan {
    const scenes = found?.game.scenes;
    if (!scenes) return { reads: SCENES_FORMAT, scenes: [] };
    if (scenes.format !== SCENES_FORMAT) return { format: scenes.format, reads: SCENES_FORMAT, scenes: [] };
    return { format: scenes.format, reads: SCENES_FORMAT, scenes: readScenes(found.chunks, scenes, nameOf(found.game), found.rom), metatile: scenes.metatile };
}

/** Decodes every file that a scene loads. A load that cannot be shown is reported with the reason, and the rest goes on */
export async function filesOf(scene: Scene, desk: Desk): Promise<SceneFiles> {
    const game = await desk.game, out: SceneFiles = { files: [], skipped: [] }, done = new Set<number>();
    if (!game) throw new Error('There is no map for this ROM');
    const byStart = new Map([...game.files.values()].map(f => [f.start, f]));
    for (const load of scene.loads) {
        if (done.has(load.file)) continue;
        done.add(load.file);
        const named = byStart.get(load.file);
        if (!named) { out.skipped.push({ load, why: 'The map has no file at this place' }); continue; }
        try {
            const { view } = await desk.decode({ file: named.name });
            if (view.format !== FORMATS[load.kind]) out.skipped.push({ load, name: named.name, why: `Its view is ${view.format}; ${load.kind} need ${FORMATS[load.kind]}` });
            else out.files.push([load.file, { name: named.name, type: named.type, view }]);
        } catch (e) { const why = String((e as Error).message ?? e); out.skipped.push({ load, name: named.name, why: why === 'This region has no view' ? 'The map names no view for it' : why }); }
    }
    return out;
}
