// The game worker of the mapper: the game worker of @gaialabs/library, with the scan for scenes and a job that decodes
// the files of one. The bytes stay on the device: this worker only fetches the public map and the game's code.
// It knows no game. What a scene is, the game's code says (`scenes` of maps/<game>/code.js); which files can be opened
// alone, the views of the map say.
import { serve } from '@gaialabs/library/worker';
import { decodeFile, encodeFile, filesOf, scanOf } from './scene-files.ts';
import type { Scene } from '@gaialabs/core';

const desk = serve({
    scan: found => scanOf(found, (game, source) => desk.bytesOf(game, source)),
    jobs: { files: ({ scene }: { scene: Scene }, desk) => filesOf(scene, desk), encode: encodeFile, read: decodeFile },
});
