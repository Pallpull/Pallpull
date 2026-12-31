import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateOsmChunkSizeWorld, longitudeScaleFactor } from '../src/map-scale.ts';

test('scales chunk width into world units without changing its physical target', () => {
  assert.equal(calculateOsmChunkSizeWorld(10, 0.01), 2.5);
  assert.equal(calculateOsmChunkSizeWorld(1, 0.01), 0.48);
});

test('bounds chunk width for very short and very long routes', () => {
  assert.equal(calculateOsmChunkSizeWorld(0.1, 1), 48);
  assert.equal(calculateOsmChunkSizeWorld(100, 0.01), 12);
});

test('rejects invalid route distance or world scale', () => {
  assert.throws(() => calculateOsmChunkSizeWorld(0, 1));
  assert.throws(() => calculateOsmChunkSizeWorld(1, 0));
});

test('uses the same finite longitude factor at the equator and near the poles', () => {
  assert.equal(longitudeScaleFactor(0), 1);
  assert.ok(Math.abs(longitudeScaleFactor(60) - 0.5) < 1e-12);
  assert.equal(longitudeScaleFactor(90), 0.01);
  assert.throws(() => longitudeScaleFactor(91));
});
