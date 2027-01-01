import assert from 'node:assert/strict';
import { test } from 'node:test';
import { reasonToBuild } from '../scripts/changed.ts';
import { stampOf } from '../scripts/sources.ts';

const commit = '0123456789abcdef0123456789abcdef01234567';

test('the scheduled run builds only when gaia-games has moved on or nothing is published', () => {
    assert.equal(reasonToBuild(stampOf(commit), commit), undefined);
    assert.match(reasonToBuild('ffffffffffff', commit)!, /gaia-games has changed: ffffffffffff -> 0123456789ab/);
    assert.match(reasonToBuild(undefined, commit)!, /no published maps/);
});
