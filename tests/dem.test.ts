import test from 'node:test';
import assert from 'node:assert/strict';
import { sampleDemElevation, sampleDemHeight, type DemGrid } from '../src/dem.ts';

const grid: DemGrid = {
  columns: 2, rows: 2,
  minX: -10, maxX: 10, minZ: -10, maxZ: 10,
  elevations: [100, 120, 140, 160],
  referenceElevationM: 130,
  metersPerWorldUnit: 2,
};

test('bilinearly interpolates DEM elevations at the center', () => {
  assert.equal(sampleDemElevation(grid, 0, 0), 130);
  assert.equal(sampleDemHeight(grid, 0, 0), 0);
});

test('clamps samples at and beyond all DEM grid edges', () => {
  assert.equal(sampleDemElevation(grid, -100, -100), 100);
  assert.equal(sampleDemElevation(grid, 100, -100), 120);
  assert.equal(sampleDemElevation(grid, -100, 100), 140);
  assert.equal(sampleDemElevation(grid, 100, 100), 160);
});

test('converts world units to meters using the declared scale', () => {
  assert.equal(sampleDemElevation(grid, 10, -10), 125);
});
