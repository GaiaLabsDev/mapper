// Links: #game/region/scene. A scene is named by where its script starts in the ROM, six hex digits. Where a script
// gives several scenes (one for each way through its branches), the later ones get a number: 0C8000.2 is the second.
import type { Scene } from './pending-kit/scenes.ts';

export interface Place { game: string; region: string; scene?: string }

export function readLink(hash: string): Place | undefined {
    const [game, region, scene, ...more] = decodeURIComponent(hash.replace(/^#/, '')).split('/');
    if (!game || !region || more.length || !/^[\w-]+$/.test(game) || !/^[\w-]+$/.test(region) || (scene !== undefined && !/^[0-9A-Fa-f]{1,6}(\.\d+)?$/.test(scene))) return;
    return { game, region, ...scene && { scene: scene.toUpperCase() } };
}
export const linkTo = ({ game, region, scene }: Place): string => `#${game}/${region}${scene ? `/${scene}` : ''}`;

/** The name of each scene in links, in the order of the list */
export function sceneIds(scenes: Scene[]): string[] {
    const seen = new Map<number, number>();
    return scenes.map(({ at }) => {
        const n = (seen.get(at) ?? 0) + 1;
        seen.set(at, n);
        return at.toString(16).toUpperCase().padStart(6, '0') + (n > 1 ? `.${n}` : '');
    });
}
