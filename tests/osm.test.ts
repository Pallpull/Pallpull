import test from 'node:test';
import assert from 'node:assert/strict';
import { assembleRings, assembleRelationAreas, collectRelationMemberWayIds, getOsmCacheEntry, setOsmCacheEntry, isValidOsmBounds } from '../src/osm.ts';
import type { OsmPoint } from '../src/osm.ts';

const p = (lat: number, lon: number): OsmPoint => ({ lat, lon });

test('assembles a closed multipolygon outer ring from reversed member ways', () => {
  const rings = assembleRings([
    [p(0, 0), p(0, 1), p(1, 1)],
    [p(0, 0), p(1, 0), p(1, 1)],
  ]);
  assert.equal(rings.length, 1);
  assert.deepEqual(rings[0][0], rings[0][rings[0].length - 1]);
  assert.equal(rings[0].length, 5);
});

test('accepts tiny endpoint rounding differences but discards incomplete rings', () => {
  const rings = assembleRings([
    [p(0, 0), p(0, 1)],
    [p(1, 1), p(1, 0)],
    [p(0, 1.00000004), p(1, 1)],
    [p(1, 0), p(0, 0)],
    [p(4, 4), p(4, 5)],
  ]);
  assert.equal(rings.length, 1);
  assert.equal(rings[0].length, 5);
});

test('keeps outer and inner multipolygon rings and member IDs distinct', () => {
  const areas = assembleRelationAreas([{
    type: 'relation',
    id: 42,
    tags: { natural: 'water' },
    members: [
      { type: 'way', ref: 1, role: 'outer', geometry: [p(0, 0), p(0, 4), p(4, 4), p(4, 0), p(0, 0)] },
      { type: 'way', ref: 2, role: 'inner', geometry: [p(1, 1), p(2, 1), p(2, 2), p(1, 2), p(1, 1)] },
      { type: 'node', ref: 3, role: 'label' },
    ],
  }]);
  assert.equal(areas.length, 1);
  assert.equal(areas[0].outer.length, 1);
  assert.equal(areas[0].inner.length, 1);
  assert.deepEqual(areas[0].memberWayIds, [1, 2]);
});

test('does not emit relations without a closed outer ring', () => {
  const areas = assembleRelationAreas([{
    type: 'relation',
    id: 7,
    members: [{ type: 'way', ref: 8, role: 'outer', geometry: [p(0, 0), p(0, 1), p(1, 1)] }],
  }]);
  assert.deepEqual(areas, []);
});

test('collects relation member ways across active chunks for duplicate suppression', () => {
  const ids = collectRelationMemberWayIds([
    { ways: [], nodes: [], areas: [{ id: 1, tags: {}, outer: [], inner: [], memberWayIds: [10, 11] }] },
    { ways: [], nodes: [], areas: [{ id: 2, tags: {}, outer: [], inner: [], memberWayIds: [11, 12, -1] }] },
  ]);
  assert.deepEqual([...ids].sort((a, b) => a - b), [10, 11, 12]);
});

test('discards rings containing invalid geographic coordinates', () => {
  const rings = assembleRings([
    [p(0, 0), p(0, 1), p(Number.NaN, 1), p(0, 0)],
    [p(0, 0), p(0, 1), p(1, 1), p(0, 0)],
  ]);
  assert.equal(rings.length, 1);
});

test('bounds OSM chunk cache and refreshes recently accessed entries', () => {
  const cache = new Map();
  const empty = { ways: [], nodes: [], areas: [] };
  setOsmCacheEntry(cache, 'a', empty, 2);
  setOsmCacheEntry(cache, 'b', empty, 2);
  assert.equal(getOsmCacheEntry(cache, 'a'), empty);
  setOsmCacheEntry(cache, 'c', empty, 2);
  assert.deepEqual([...cache.keys()], ['a', 'c']);
  assert.equal(cache.has('b'), false);
});

test('accepts bounded OSM queries and rejects invalid or oversized boxes', () => {
  assert.equal(isValidOsmBounds(-7.51, 110.39, -7.50, 110.40), true);
  assert.equal(isValidOsmBounds(-91, 110, -90, 111), false);
  assert.equal(isValidOsmBounds(-7, 110, -8, 111), false);
  assert.equal(isValidOsmBounds(-5, 100, 5, 101), false);
  assert.equal(isValidOsmBounds(-7, 181, -6, 182), false);
});
