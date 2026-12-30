// The visitor's changes, kept on the device: one entry for each changed file of a ROM. A store of the mapper's own;
// the library of ROMs and the scans are the shared ones of @gaialabs/library.
import type { View } from '@gaialabs/core';

/** A changed file: its view as the visitor left it */
export interface Kept {
    /** Of the ROM */
    sha1: string;
    /** The file by its name in the map, and its start in the ROM */
    name: string; file: number;
    view: View;
    /** The scene in which it was changed last, for the list */
    scene: string;
    /** When, in milliseconds */
    at: number;
}
export interface Work {
    list(sha1?: string): Promise<Kept[]>;
    put(kept: Kept): Promise<void>;
    remove(sha1: string, name: string): Promise<void>;
    /** All changes to one ROM, or all there are */
    clear(sha1?: string): Promise<void>;
}

const NAME = 'gaialabs-mapper-work', STORE = 'files';
const done = <T>(request: IDBRequest<T>) => new Promise<T>((yes, no) => { request.onsuccess = () => yes(request.result); request.onerror = () => no(request.error); });

/** The store in IndexedDB. Without one (private windows of some browsers), changes last until the page closes */
export function openWork(factory: IDBFactory | undefined = globalThis.indexedDB): Work {
    if (!factory) return memoryWork();
    let db: Promise<IDBDatabase> | undefined;
    const open = () => db ??= new Promise<IDBDatabase>((yes, no) => {
        const request = factory.open(NAME, 1);
        request.onupgradeneeded = () => { request.result.createObjectStore(STORE, { keyPath: ['sha1', 'name'] }).createIndex('sha1', 'sha1'); };
        request.onsuccess = () => yes(request.result); request.onerror = () => { db = undefined; no(request.error); };
    });
    const store = async (mode: IDBTransactionMode) => (await open()).transaction(STORE, mode).objectStore(STORE);
    return {
        async list(sha1) { const s = await store('readonly'); return done<Kept[]>(sha1 === undefined ? s.getAll() : s.index('sha1').getAll(sha1)); },
        async put(kept) { await done((await store('readwrite')).put(kept)); },
        async remove(sha1, name) { await done((await store('readwrite')).delete([sha1, name])); },
        async clear(sha1) {
            const s = await store('readwrite');
            if (sha1 === undefined) { await done(s.clear()); return; }
            for (const key of await done(s.index('sha1').getAllKeys(sha1))) await done(s.delete(key));
        },
    };
}

/** The same in memory: for a browser without a store, and for tests */
export function memoryWork(): Work {
    const all = new Map<string, Kept>(), key = (sha1: string, name: string) => `${sha1} ${name}`;
    return {
        async list(sha1) { return [...all.values()].filter(k => sha1 === undefined || k.sha1 === sha1); },
        async put(kept) { all.set(key(kept.sha1, kept.name), kept); },
        async remove(sha1, name) { all.delete(key(sha1, name)); },
        async clear(sha1) { for (const [k, v] of all) if (sha1 === undefined || v.sha1 === sha1) all.delete(k); },
    };
}
