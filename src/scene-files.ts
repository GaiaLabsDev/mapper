// What the worker does for scenes, apart from the worker itself, so that tests can call it.
import { decodeView, encodeView, readScenes, SCENES_FORMAT, viewOf, type Scene, type View, type ViewCodec, type ViewSpec } from '@gaialabs/core';
import type { Desk, Found, Game } from '@gaialabs/library/worker';
import type { Extracted, Listed, Scan, SceneFiles } from './types.ts';

/** The view format that a load needs: `LOAD_FORMATS` of @gaialabs/view, which a worker does not load for five words */
const FORMATS = { tiles: 'indexed-image', palette: 'palette', blocks: 'tilemap', map: 'tilemap', sprites: 'sprites' } as const;

/** The name the map has for a scene number */
const nameOf = (game: Game) => (id: number) => { const s = game.root.scenes?.[id]; return s?.description || s?.name?.replaceAll('_', ' ') || undefined; };

/** The group of each scene number, as the map names it. Nothing for a map without groups */
export function groupsOf(game: Game): Record<number, string> | undefined {
    const out: Record<number, string> = {};
    for (const [name, group] of Object.entries(game.root.groups ?? {})) for (const scene of Object.values(group?.scenes ?? {})) if (typeof scene?.id === 'number') out[scene.id] = name;
    return Object.keys(out).length ? out : undefined;
}

type BytesOf = (game: Game, source: { file: string }) => { bytes: Uint8Array };
/**
 * The files of a map that can be opened one at a time: those whose view is a map, a sheet of tiles or colors. A file is
 * not unpacked for this: what a view format gives is read once, from the first file of that format that can be read.
 */
export function listOf(game: Game, bytesOf: BytesOf): Listed[] {
    const kinds = new Map<string, { format: View['format']; cell?: number }>(), tries = new Map<string, number>(), out: Listed[] = [];
    for (const file of game.files.values()) {
        const type = game.root.fileTypes[file.type];
        let spec: ViewSpec | undefined;
        try { spec = type && viewOf(file, type); } catch { continue; }
        if (!spec) continue;
        const key = JSON.stringify(spec);
        if (!kinds.has(key) && (tries.get(key) ?? 0) < 3) {
            tries.set(key, (tries.get(key) ?? 0) + 1);
            try { const view = decodeView(bytesOf(game, { file: file.name }).bytes, spec, game.codecs); kinds.set(key, { format: view.format, ...view.format === 'tilemap' && { cell: view.cell.width } }); } catch { /* the next file of this format may be read */ }
        }
        const kind = kinds.get(key);
        if (kind && (kind.format === 'tilemap' || kind.format === 'indexed-image' || kind.format === 'palette')) out.push({ name: file.name, type: file.type, at: file.start, format: kind.format, ...kind.cell && { cell: kind.cell } });
    }
    return out;
}

/** The scenes of a ROM, as its game's code describes them, and the files that can be opened alone. A game without that code has no scenes */
export function scanOf(found: Found, bytesOf?: BytesOf): Scan {
    if (!found) return { reads: SCENES_FORMAT, scenes: [] };
    const scenes = found.game.scenes, rest = { groups: groupsOf(found.game), ...bytesOf && { files: listOf(found.game, bytesOf) } };
    if (!scenes) return { reads: SCENES_FORMAT, scenes: [], ...rest };
    if (scenes.format !== SCENES_FORMAT) return { format: scenes.format, reads: SCENES_FORMAT, scenes: [], ...rest };
    return { format: scenes.format, reads: SCENES_FORMAT, scenes: readScenes(found.chunks, scenes, nameOf(found.game), found.rom), metatile: scenes.metatile, ...rest };
}

/**
 * Whether a view can be saved: its codec writes, and what it writes of the untouched view is what was read.
 * A codec that reads a file in a way that loses something must not write it back. @returns true, or the reason
 */
export function saveOf(view: View, spec: ViewSpec, bytes: Uint8Array, codecs?: Record<string, ViewCodec>): true | string {
    let back: Uint8Array;
    try { back = encodeView(view, spec, codecs); } catch (e) { const why = String((e as Error).message ?? e); return /only reads/.test(why) ? `Its format (${spec.codec}) can only be read` : `It cannot be written back: ${why}`; }
    if (back.length !== bytes.length) return `Written back unchanged it has ${back.length} bytes, not the ${bytes.length} of the ROM`;
    const at = back.findIndex((b, i) => b !== bytes[i]);
    return at < 0 ? true : `Written back unchanged it differs from the ROM, first at byte ${at}`;
}

/** The bytes of a file from its view, in the extracted form, named as the tools of the map name it */
export async function encodeFile({ file: name, view }: { file: string; view: View }, desk: Desk): Promise<Extracted> {
    const game = await desk.game, file = game?.files.get(name), type = file && game!.root.fileTypes[file.type], spec = file && type && viewOf(file, type);
    if (!file || !type) throw new Error(`The map has no file called ${name}`);
    if (!spec) throw new Error('The map names no view for it');
    return { name: `${name}.${type.extension}`, bytes: encodeView(view, spec, game!.codecs).slice() };
}

/**
 * A file that the visitor brings, in the extracted form, read with the view of the file it is to replace.
 * It is refused when it cannot be read, or would not be written back as it is.
 */
export async function decodeFile({ file: name, bytes }: { file: string; bytes: Uint8Array }, desk: Desk): Promise<View> {
    const game = await desk.game, file = game?.files.get(name), type = file && game!.root.fileTypes[file.type], spec = file && type && viewOf(file, type);
    if (!file || !type) throw new Error(`The map has no file called ${name}`);
    if (!spec) throw new Error('The map names no view for it');
    const view = decodeView(bytes, spec, game!.codecs), save = saveOf(view, spec, bytes, game!.codecs);
    if (save !== true) throw new Error(save);
    return view;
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
            const { view, spec, bytes } = await desk.decode({ file: named.name });
            if (view.format !== FORMATS[load.kind]) out.skipped.push({ load, name: named.name, why: `Its view is ${view.format}; ${load.kind} need ${FORMATS[load.kind]}` });
            else out.files.push([load.file, { name: named.name, type: named.type, view, extension: game.root.fileTypes[named.type]?.extension ?? 'bin', save: saveOf(view, spec, bytes, game.codecs) }]);
        } catch (e) { const why = String((e as Error).message ?? e); out.skipped.push({ load, name: named.name, why: why === 'This region has no view' ? 'The map names no view for it' : why }); }
    }
    return out;
}
