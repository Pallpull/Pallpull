import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { conformGeometryToTerrain } from '../src/terrain-geometry.ts';

function projectedArea(geometry: THREE.BufferGeometry): number {
  const position = geometry.getAttribute('position');
  const index = geometry.getIndex();
  const count = index ? index.count : position.count;
  let area = 0;
  for (let i = 0; i < count; i += 3) {
    const ia = index ? index.getX(i) : i;
    const ib = index ? index.getX(i + 1) : i + 1;
    const ic = index ? index.getX(i + 2) : i + 2;
    const ax = position.getX(ia), az = position.getZ(ia);
    const bx = position.getX(ib), bz = position.getZ(ib);
    const cx = position.getX(ic), cz = position.getZ(ic);
    area += Math.abs((bx - ax) * (cz - az) - (bz - az) * (cx - ax)) * 0.5;
  }
  return area;
}

test('subdivides area geometry and samples terrain height at every vertex', () => {
  const geometry = new THREE.PlaneGeometry(10, 10, 1, 1);
  geometry.rotateX(-Math.PI / 2);
  conformGeometryToTerrain(geometry, (x, z) => x * 0.5 + z * 0.25, 2, 2.5, 4);
  const position = geometry.getAttribute('position');
  assert.ok(position.count > 6);
  for (let i = 0; i < position.count; i += 1) {
    assert.ok(Math.abs(position.getY(i) - (position.getX(i) * 0.5 + position.getZ(i) * 0.25 + 2)) < 1e-5);
  }
  for (let i = 0; i < position.count; i += 3) {
    const edge = (a: number, b: number) => Math.hypot(position.getX(a) - position.getX(b), position.getZ(a) - position.getZ(b));
    assert.ok(Math.max(edge(i, i + 1), edge(i + 1, i + 2), edge(i + 2, i)) <= 2.5 + 1e-5);
  }
});

test('terrain conformance preserves polygon holes and total horizontal area', () => {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.lineTo(10, 0);
  shape.lineTo(10, 10);
  shape.lineTo(0, 10);
  shape.closePath();
  const hole = new THREE.Path();
  hole.moveTo(3, 3);
  hole.lineTo(3, 7);
  hole.lineTo(7, 7);
  hole.lineTo(7, 3);
  hole.closePath();
  shape.holes.push(hole);
  const geometry = new THREE.ShapeGeometry(shape);
  geometry.rotateX(-Math.PI / 2);
  const before = projectedArea(geometry);
  conformGeometryToTerrain(geometry, () => 4, 0, 3, 4);
  assert.ok(before > 0 && before < 100, `expected triangulated surface to exclude its hole; got area ${before}`);
  assert.ok(Math.abs(projectedArea(geometry) - before) < 1e-4);
});

test('respects a triangle budget on large terrain polygons', () => {
  const geometry = new THREE.PlaneGeometry(1000, 1000, 1, 1);
  geometry.rotateX(-Math.PI / 2);
  conformGeometryToTerrain(geometry, () => 0, 0, 1, 8, 500);
  assert.ok(geometry.getAttribute('position').count / 3 <= 500);
});
