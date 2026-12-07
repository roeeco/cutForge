// Printed pictures on the stage (cut and print): each drawn on the face of its board that is printed, cut to the
// board's outline, opaque. A picture on any board of a net is drawn on every board of it that it reaches, so a picture
// over a whole net folds with it as the printed sheet would.
import { useEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import polygonClipping, { type MultiPolygon, type Polygon } from 'polygon-clipping';
import type { Design, Panel, P2, Print } from '../model/types';
import type { Xform2 } from '../geom/types';
import { applyX, invertPoint } from '../geom/vec';
import { netPlaces, piecePrints, printFlip, printInPiece, printUV } from '../model/prints';
import { usePreview } from '../io/images';
import { useStore } from '../store/store';
import type { PanelShape } from './three-geom';

type Item = { panelId: string; print: Print; xf: Xform2; own: Xform2 };

export function PanelPrints({ d, p, shape, z0, z1 }: { d: Design; p: Panel; shape: PanelShape; z0: number; z1: number }) {
  const on = useStore((s) => s.viewPrefs.prints3d !== false);
  const items = useMemo<Item[]>(() => {
    if (!on || !d.order.some((id) => d.panels[id]?.prints?.length)) return [];
    return netPlaces(d, p.id).flatMap(({ copy, xf }) => piecePrints(d, copy).map((x) => ({ ...x, own: xf })));
  }, [d, p.id, on]);
  if (!items.length) return null;
  return (
    <>
      {items.map((it, i) => (
        <PrintMesh key={`${it.panelId}/${it.print.id}`} it={it} own={it.panelId === p.id} shape={shape} z={sheetFace(it, z0, z1) + (sheetFace(it, z0, z1) === z1 ? 1 : -1) * (0.05 + i * 0.01)} />
      ))}
    </>
  );
}

/** The face of the board the print is on: the sheet's face up in the cut plan is the board's +z face unless the board lies mirrored in its net. */
function sheetFace(it: Item, z0: number, z1: number) {
  return !!it.own.mirror === (it.print.face === 'back') ? z1 : z0;
}

const ring = (pts: P2[]): [number, number][] => pts.map((q) => [q.x, q.y]);

/** The board's outline, holes taken out, cut to the picture: the region the picture covers on this board. */
export function printRegion(shape: Pick<PanelShape, 'rings' | 'holes'>, corners: P2[]): MultiPolygon {
  try {
    const body = shape.holes.length ? polygonClipping.difference(shape.rings.map((r) => [ring(r)]) as MultiPolygon, ...shape.holes.map((h) => [ring(h)] as Polygon)) : (shape.rings.map((r) => [ring(r)]) as MultiPolygon);
    return polygonClipping.intersection(body, [ring(corners)]);
  } catch {
    return [];
  }
}

function regionGeometry(region: MultiPolygon, z: number, uv: (q: P2) => [number, number]): THREE.BufferGeometry {
  const pos: number[] = [], uvs: number[] = [];
  for (const poly of region) {
    const toV = (r: [number, number][]) => r.slice(0, -1).map(([x, y]) => new THREE.Vector2(x, y));
    let outer = toV(poly[0]);
    if (outer.length < 3) continue;
    if (THREE.ShapeUtils.isClockWise(outer)) outer = outer.reverse();
    const holes = poly.slice(1).map(toV).filter((h) => h.length >= 3).map((h) => (THREE.ShapeUtils.isClockWise(h) ? h : h.reverse()));
    const all = [...outer, ...holes.flat()];
    for (const f of THREE.ShapeUtils.triangulateShape(outer, holes))
      for (const k of f) {
        const v = all[k];
        pos.push(v.x, v.y, z);
        uvs.push(...uv({ x: v.x, y: v.y }));
      }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.computeVertexNormals();
  return g;
}

function useTexture(url: string | undefined): THREE.Texture | null {
  const [tex, setTex] = useState<THREE.Texture | null>(null);
  useEffect(() => {
    if (!url) return;
    let live = true;
    let made: THREE.Texture | null = null;
    new THREE.TextureLoader().load(url, (t) => {
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 4;
      made = t;
      if (live) setTex(t);
      else t.dispose();
    });
    return () => {
      live = false;
      made?.dispose();
      setTex(null);
    };
  }, [url]);
  return tex;
}

function PrintMesh({ it, own, shape, z }: { it: Item; own: boolean; shape: PanelShape; z: number }) {
  const pv = usePreview(it.print.image);
  const tex = useTexture(pv && pv !== 'missing' ? pv.url : undefined);
  // the selected picture's frame, on its own board only
  const sel = useStore((s) => own && s.printSel === it.print.id);
  const geom = useMemo(() => {
    const flip = printFlip(it.print, !!it.xf.mirror);
    // the picture's corners on this board, and where each point of the board falls on the picture
    const corners = printInPiece(it.print, it.xf).map((q) => invertPoint(it.own, q));
    const uv = (q: P2) => printUV(it.print, flip, invertPoint(it.xf, applyX(it.own, q)));
    return { g: regionGeometry(printRegion(shape, corners), z, uv), corners };
  }, [it.print, it.xf, it.own, shape, z]);
  useEffect(() => () => geom.g.dispose(), [geom]);
  const mat = useMemo(
    () => (tex ? new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8, metalness: 0, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }) : new THREE.MeshStandardMaterial({ color: pv === 'missing' ? '#c9c2b8' : '#e8e2d8', roughness: 0.9, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })),
    [tex, pv === 'missing'],
  );
  useEffect(() => () => mat.dispose(), [mat]);
  const frame = useMemo(() => (sel ? new THREE.BufferGeometry().setFromPoints(geom.corners.map((q) => new THREE.Vector3(q.x, q.y, z))) : null), [sel, geom, z]);
  useEffect(() => () => frame?.dispose(), [frame]);
  return (
    <>
      <mesh geometry={geom.g} material={mat} raycast={() => null} renderOrder={2} />
      {frame && (
        <lineLoop geometry={frame} raycast={() => null} renderOrder={5}>
          <lineBasicMaterial color="#1fb8ac" />
        </lineLoop>
      )}
    </>
  );
}
