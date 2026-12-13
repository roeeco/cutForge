import type { P2 } from '../model/types';
import { artBottom, artLeft, clamp, opening, points, posed, type BookOrientation, type Layer } from './model';
import type { Point3 } from './mechanisms';
import { DEFAULT_SPREAD } from './sizes';
import { vslotFold, vslotFrame } from './vslot';

export type Camera = { yaw: number; tilt: number };
export const DEFAULT_CAMERA: Camera = { yaw: 0, tilt: 0 };

export function turnCamera(camera: Camera, yaw: number, tilt: number): Camera {
  return { yaw: ((((camera.yaw + yaw) + 180) % 360) + 360) % 360 - 180, tilt: clamp(camera.tilt + tilt, -7, 45) };
}

export function projection(angle: number, camera = DEFAULT_CAMERA, size = DEFAULT_SPREAD, orientation: BookOrientation = 'horizontal') {
  const { width, depth: pageDepth } = size;
  const pose = opening(angle);
  const flat = Math.max(0, -pose.cos);
  const baseYaw = orientation === 'vertical' ? -76 : 17;
  const yaw = opening(baseYaw + camera.yaw), pitch = opening(clamp(19 + (1 - pose.sin) * 12 + camera.tilt, 12, 74));
  const pivot = {
    x: width / 2,
    y: pageDepth * (55 / 120) * (1 - flat),
    z: pageDepth * (52 / 120) * pose.sin + pageDepth * (12 / 120) * flat,
  };
  const anchor = { x: 361, y: 298 + pose.sin * 10 };
  const zoom = 2.97 * (1 - 0.24 * flat) * Math.min(DEFAULT_SPREAD.width / width, DEFAULT_SPREAD.depth / pageDepth);
  const xAxis = { x: zoom * yaw.cos, y: zoom * pitch.sin * yaw.sin };
  const dAxis = { x: -zoom * yaw.sin, y: zoom * pitch.sin * yaw.cos };
  const zAxis = -zoom * pitch.cos;
  const origin = {
    x: anchor.x - pivot.x * xAxis.x - pivot.y * dAxis.x,
    y: anchor.y - pivot.x * xAxis.y - pivot.y * dAxis.y - pivot.z * zAxis,
  };
  const up = { x: dAxis.x * pose.cos, y: dAxis.y * pose.cos + zAxis * pose.sin };
  const project = (p: Point3): P2 => ({
    x: origin.x + p.x * xAxis.x + p.y * dAxis.x,
    y: origin.y + p.x * xAxis.y + p.y * dAxis.y + p.z * zAxis,
  });
  const depth = (p: Point3) => pitch.cos * (yaw.sin * p.x + yaw.cos * p.y) + pitch.sin * p.z;
  const at = (x: number, d: number, h = 0) => project(posed(x, d, h, pose));
  const inverse = (p: P2, axis: P2, anchor = origin) => {
    const x = p.x - anchor.x, y = p.y - anchor.y, det = xAxis.x * axis.y - axis.x * xAxis.y;
    if (Math.abs(det) < 0.13) return null; // an edge-on page has no stable pointer coordinates
    return { x: (x * axis.y - y * axis.x) / det, y: (xAxis.x * y - xAxis.y * x) / det };
  };
  const viewerSide = -xAxis.x * up.y + xAxis.y * up.x;
  const artFrame = (l: Layer) => {
    const x = artLeft(l);
    const start = l.surface === 'floor' ? at(x, l.depth - l.h) : l.surface === 'back' ? at(x, 0, l.depth + l.h) : at(x, l.depth, artBottom(l) + l.h);
    const b = l.surface === 'floor' ? dAxis : { x: -up.x, y: -up.y };
    return {
      transform: svgMatrix(xAxis, b, start),
      at: (x: number, y: number) => ({ x: start.x + xAxis.x * x + b.x * y, y: start.y + xAxis.y * x + b.y * y }),
      local: (p: P2) => inverse(p, b, start),
    };
  };
  const floorPoints = [at(0, 0), at(width, 0), at(width, pageDepth), at(0, pageDepth)];
  const backPoints = [at(0, 0), at(width, 0), at(width, 0, pageDepth), at(0, 0, pageDepth)];
  return {
    at, project, artFrame, depth, floorPoints, backPoints, front: viewerSide >= 0,
    floor: (p: P2) => inverse(p, dAxis), back: (p: P2) => inverse(p, up),
    layerDepth: (l: Layer) => {
      const height = Math.max(...points(l).map((p) => p.y));
      return depth(posed(artLeft(l) + l.w / 2, l.depth, artBottom(l) + height / 2, pose));
    },
    onSpine: (p: P2) => ((p.x - origin.x) * xAxis.x + (p.y - origin.y) * xAxis.y) / (xAxis.x ** 2 + xAxis.y ** 2),
  };
}

export function vslotWingFrame(layer: Layer, angle: number, side: 'floor' | 'back', view: ReturnType<typeof projection>) {
  const frame = vslotFrame(layer, angle);
  const isFloor = side === 'floor';
  const mapPt = isFloor ? frame.mapFloor : frame.mapBack;
  const pOrigin = view.project(frame.origin);
  const pRidge = view.project({
    x: frame.origin.x + frame.ridge.x,
    y: frame.origin.y + frame.ridge.y,
    z: frame.origin.z + frame.ridge.z,
  });
  const pW = view.project(isFloor
    ? { x: frame.origin.x + frame.wF.x, y: frame.origin.y + frame.wF.y, z: frame.origin.z + frame.wF.z }
    : { x: frame.origin.x - frame.wB.x, y: frame.origin.y - frame.wB.y, z: frame.origin.z - frame.wB.z });
  const basisX = { x: pW.x - pOrigin.x, y: pW.y - pOrigin.y };
  const basisY = { x: pOrigin.x - pRidge.x, y: pOrigin.y - pRidge.y };
  const artOrigin = view.project(mapPt(-vslotFold(layer) * layer.w, layer.h));
  const det = basisX.x * basisY.y - basisX.y * basisY.x;
  return {
    at: (ax: number, ay: number): P2 => ({
      x: artOrigin.x + basisX.x * ax + basisY.x * ay,
      y: artOrigin.y + basisX.y * ax + basisY.y * ay,
    }),
    local: (p: P2): P2 | null => {
      if (Math.abs(det) < 0.13) return null;
      const x = p.x - artOrigin.x, y = p.y - artOrigin.y;
      return {
        x: (x * basisY.y - y * basisY.x) / det,
        y: (basisX.x * y - basisX.y * x) / det,
      };
    },
  };
}

export const svgMatrix = (a: P2, b: P2, origin: P2) => `matrix(${a.x} ${a.y} ${b.x} ${b.y} ${origin.x} ${origin.y})`;

export function pointerIn(svg: SVGSVGElement | null, clientX: number, clientY: number) {
  const matrix = svg?.getScreenCTM();
  return matrix ? new DOMPoint(clientX, clientY).matrixTransform(matrix.inverse()) : null;
}
