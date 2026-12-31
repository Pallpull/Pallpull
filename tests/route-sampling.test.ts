import test from 'node:test';
import assert from 'node:assert/strict';
import { sampleRoute } from '../src/imagery.ts';
import type { GPXPoint } from '../src/gpx.ts';

const point = (lat: number, lon: number): GPXPoint => ({ lat, lon, ele: null });

test('samples each disconnected GPX segment without counting the artificial gap', () => {
  const points = [
    point(0, 0),
    point(0, 0.001),
    point(1, 1),
    point(1, 1.001),
  ];
  const sampled = sampleRoute(points, 50, 24, [0, 2]);
  assert.deepEqual(sampled, points);
});

test('keeps segment starts and final route point within the sample cap', () => {
  const points = Array.from({ length: 100 }, (_, index) => point(0, index * 0.00001));
  const sampled = sampleRoute(points, 1, 8, [0, 25, 50, 75]);
  assert.ok(sampled.length <= 8);
  assert.deepEqual(sampled[0], points[0]);
  assert.deepEqual(sampled[sampled.length - 1], points[99]);
  assert.ok(sampled.some((entry) => entry === points[25]));
  assert.ok(sampled.some((entry) => entry === points[50]));
});
