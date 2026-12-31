import * as THREE from 'three';

interface HorizontalPoint { x: number; z: number; }

function midpoint(a: HorizontalPoint, b: HorizontalPoint): HorizontalPoint {
  return { x: (a.x + b.x) * 0.5, z: (a.z + b.z) * 0.5 };
}

function distance(a: HorizontalPoint, b: HorizontalPoint): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

/**
 * Subdivides triangulated polygon surfaces and samples terrain height at every
 * generated vertex. Existing triangle coverage (including polygon holes) is
 * preserved because subdivision never changes the source triangle footprint.
 */
export function conformGeometryToTerrain(
  geometry: THREE.BufferGeometry,
  heightAt: (x: number, z: number) => number,
  verticalOffset = 0,
  maxEdgeLength = 6,
  maxDepth = 4,
  maxOutputTriangles = 25000,
): THREE.BufferGeometry {
  const source = geometry.getAttribute('position');
  if (!source || source.count < 3 || maxEdgeLength <= 0 || maxDepth < 0) return geometry;

  const indices = geometry.getIndex();
  const triangleCount = indices ? indices.count / 3 : source.count / 3;
  const positions: number[] = [];
  const triangleBudget = Math.max(triangleCount, Math.floor(maxOutputTriangles));
  const depthAllowedByBudget = Math.floor(Math.log(triangleBudget / triangleCount) / Math.log(4));
  const effectiveMaxDepth = Math.min(maxDepth, Math.max(0, depthAllowedByBudget));
  const readPoint = (index: number): HorizontalPoint => ({
    x: source.getX(index),
    z: source.getZ(index),
  });

  const appendTriangle = (a: HorizontalPoint, b: HorizontalPoint, c: HorizontalPoint, depth: number): void => {
    const longest = Math.max(distance(a, b), distance(b, c), distance(c, a));
    if (longest > maxEdgeLength && depth < effectiveMaxDepth) {
      const ab = midpoint(a, b);
      const bc = midpoint(b, c);
      const ca = midpoint(c, a);
      appendTriangle(a, ab, ca, depth + 1);
      appendTriangle(ab, b, bc, depth + 1);
      appendTriangle(ca, bc, c, depth + 1);
      appendTriangle(ab, bc, ca, depth + 1);
      return;
    }
    for (const point of [a, b, c]) {
      positions.push(point.x, heightAt(point.x, point.z) + verticalOffset, point.z);
    }
  };

  for (let triangle = 0; triangle < triangleCount; triangle += 1) {
    const offset = triangle * 3;
    const ia = indices ? indices.getX(offset) : offset;
    const ib = indices ? indices.getX(offset + 1) : offset + 1;
    const ic = indices ? indices.getX(offset + 2) : offset + 2;
    appendTriangle(readPoint(ia), readPoint(ib), readPoint(ic), 0);
  }

  geometry.setIndex(null);
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}
