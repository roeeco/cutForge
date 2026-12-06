// A shape's sides, picked on the stage (ONE_FRAME_PLAN.md U2): a selected shape shows the side under the pointer; a
// click on it opens a small card with **Open this side** (or **Close this side**); a side left open is drawn as an
// outline over a pale fill, so it reads as empty. The face graph is the one Make uses, so a side picked here is the
// face Make leaves open.
import { useEffect, useMemo, useRef } from 'react';
import { Line } from '@react-three/drei';
import * as THREE from 'three';
import type { Design, V3 } from '../../model/types';
import type { Polyhedron, PFace } from '../../model/polyhedron';
import { faceWorld } from '../../model/polyhedron';
import { kernelNow } from '../kernel';
import { shapePolyhedron } from '../polyhedron';
import { solidKey } from '../build';
import { facetsFor } from '../../make/run';
import { canMake } from '../../make/can';
import { isHoleRef, isOpenKey, lidOfKey, lidRefs, openRefs, refsOf, setFaceLid, setFacesOpen, shapeOfRef, type FaceRef } from '../../make/faces';
import { faceIsRect } from '../../model/reassemble';
import { faceNames } from '../../model/names';
import { StageHtml } from '../../views/widgets';
import { useStore, useT } from '../../store/store';
import { Icon } from '../../ui/icons';

const cache: { key: string; P: Polyhedron | null } = { key: '', P: null };

/** The shapes' face graph as Make would build it now (its kind's faces round a curve), worked out once for each solid. */
export function stagePoly(d: Design): Polyhedron | null {
  const k = kernelNow();
  if (!k || !d.sculpt?.order.length) return null;
  const as = d.make?.as ?? (canMake('fold', d.material) ? 'fold' : 'boards');
  const f = facetsFor({ as, facets: d.make?.facets }, d.material);
  const key = `${solidKey(d.sculpt)}|${as}|${JSON.stringify(d.make?.facets ?? {})}|${d.material.thickness}`;
  if (cache.key !== key) {
    cache.key = key;
    try {
      cache.P = shapePolyhedron(k, d.sculpt, f.n, f.byShape);
    } catch {
      cache.P = null;
    }
  }
  return cache.P;
}

const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const inRing = (r: { x: number; y: number }[], x: number, y: number) => {
  let inside = false;
  for (let i = 0, j = r.length - 1; i !== r.length; j = i++) {
    const ai = r[i].y - y, aj = r[j].y - y;
    if (ai > 0 === aj > 0) continue;
    const cx = ((r[j].x - r[i].x) * (y - r[i].y)) / (r[j].y - r[i].y) + r[i].x;
    if (cx - x > 0) inside = !inside;
  }
  return inside;
};

/** The face of the graph a hit lies on (its point, and the outward normal there), or null. */
export function faceAt(P: Polyhedron, p: V3, n: V3): PFace | null {
  let best: PFace | null = null;
  let bd = 1;
  for (const f of Object.values(P.faces)) {
    if (dot(f.n, n) < 0.98) continue;
    const q: V3 = [p[0] - f.frame.o[0], p[1] - f.frame.o[1], p[2] - f.frame.o[2]];
    const off = Math.abs(dot(q, f.n));
    if (off > bd) continue;
    const x = dot(q, f.frame.u), y = dot(q, f.frame.v);
    if (!inRing(f.outer, x, y) || f.holes.some((h) => inRing(h, x, y))) continue;
    best = f;
    bd = off;
  }
  return best;
}

/** The part of a face a click on a shape picks: that shape's, else the face's first. */
export function refOf(f: PFace, shapeId: string): FaceRef {
  const refs = refsOf(f.key);
  return refs.find((r) => shapeOfRef(r) === shapeId) ?? refs[0];
}

export type FacePickState = { key: string; ref: FaceRef; at: V3; hole: boolean };

/** A face's outline in world space. */
const outline = (f: PFace, lift: number): V3[] => {
  const pts = f.outer.map((p) => faceWorld(f, p)).map((w) => [w[0] + f.n[0] * lift, w[1] + f.n[1] * lift, w[2] + f.n[2] * lift] as V3);
  return [...pts, pts[0]];
};

function FaceFill({ f }: { f: PFace }) {
  const geo = useMemo(() => {
    const shape = new THREE.Shape(f.outer.map((p) => new THREE.Vector2(p.x, p.y)));
    for (const h of f.holes) shape.holes.push(new THREE.Path(h.map((p) => new THREE.Vector2(p.x, p.y))));
    return new THREE.ShapeGeometry(shape);
  }, [f]);
  useEffect(() => () => geo.dispose(), [geo]);
  const matrix = useMemo(() => {
    const { o, u, v } = f.frame;
    const lift = 0.4;
    return new THREE.Matrix4().makeBasis(new THREE.Vector3(...u), new THREE.Vector3(...v), new THREE.Vector3(...f.n)).setPosition(o[0] + f.n[0] * lift, o[1] + f.n[1] * lift, o[2] + f.n[2] * lift);
  }, [f]);
  return (
    <mesh geometry={geo} matrixAutoUpdate={false} matrix={matrix} raycast={() => null} renderOrder={7}>
      <meshBasicMaterial color="#b9b4aa" side={THREE.DoubleSide} polygonOffset polygonOffsetFactor={-2} polygonOffsetUnits={-2} />
    </mesh>
  );
}

/** A face's neighbours across its outline's edges: each the face key, the edge's ends and the part a hinge names. */
export function faceNeighbours(P: Polyhedron, key: string): { key: string; ref: FaceRef; p: V3; q: V3 }[] {
  const out: { key: string; ref: FaceRef; p: V3; q: V3 }[] = [];
  for (const e of Object.values(P.edges)) {
    if (e.ea.ring !== 0 || e.eb.ring !== 0 || (e.a !== key && e.b !== key)) continue;
    const other = e.a === key ? e.b : e.a;
    if (out.some((x) => x.key === other)) continue;
    const f = P.faces[other];
    out.push({ key: other, ref: refOf(f, shapeOfRef(refsOf(key)[0])), p: e.p, q: e.q });
  }
  return out;
}

/** The side a lid hinges on unless the student picks one (U3): the one facing back, as a box's lid does. */
export function backNeighbour(P: Polyhedron, key: string): FaceRef | null {
  const n = faceNeighbours(P, key);
  return n.length ? n.reduce((a, b) => (-P.faces[b.key].n[2] > -P.faces[a.key].n[2] ? b : a)).ref : null;
}

/**
 * The sides left open, drawn as outlines over a shadowed fill; the sides made lids, outlined with their hinge drawn
 * solid (U3); and the side under the pointer of the selected shape.
 */
export function OpenFaces({ d, hover }: { d: Design; hover: string | null }) {
  const P = stagePoly(d);
  if (!P) return null;
  const open = d.faces ? Object.values(P.faces).filter((f) => isOpenKey(d, f.key)) : [];
  const lids = d.faces ? Object.values(P.faces).flatMap((f) => {
    const l = lidOfKey(d, f.key);
    const h = l && faceNeighbours(P, f.key).find((x) => refsOf(x.key).includes(l.lid.hinge));
    return l ? [{ f, hinge: h ?? null }] : [];
  }) : [];
  const h = hover ? P.faces[hover] : undefined;
  return (
    <group data-testid="open-faces">
      {lids.map(({ f, hinge }) => (
        <group key={`lid:${f.key}`}>
          <Line points={outline(f, 0.5)} color="#c77d12" lineWidth={2} dashed dashSize={3} gapSize={3} raycast={() => null} />
          {hinge && <Line points={[hinge.p, hinge.q]} color="#0f5d59" lineWidth={5} raycast={() => null} depthTest={false} renderOrder={8} />}
        </group>
      ))}
      {open.map((f) => (
        <group key={f.key}>
          <FaceFill f={f} />
          <Line points={outline(f, 0.5)} color="#0f5d59" lineWidth={2.5} dashed dashSize={4} gapSize={3} raycast={() => null} />
        </group>
      ))}
      {h && <Line points={outline(h, 0.6)} color="#e0a21b" lineWidth={3} raycast={() => null} depthTest={false} renderOrder={8} />}
    </group>
  );
}

/**
 * The card a click on a side opens: Open this side (or Close this side), and Make this a lid (U3), which then asks
 * which side it hinges on (the back first) or takes the lid away; greyed, with the reason, on a hole or a side that is no
 * rectangle.
 */
export function FaceCard({ pick, onClose }: { pick: FacePickState; onClose: () => void }) {
  const t = useT();
  const d = useStore((s) => s.design);
  const box = useRef<HTMLDivElement>(null);
  const P = stagePoly(d);
  const f = P?.faces[pick.key];
  const names = useMemo(() => (P ? faceNames(Object.values(P.faces).map((x) => ({ id: x.key, face: x.key, n: x.n }))) : null), [P]);
  const name = f ? names?.get(f.key) : undefined;
  const open = isOpenKey(d, pick.key);
  const lid = lidOfKey(d, pick.key);
  const nbrs = useMemo(() => (P && f ? faceNeighbours(P, f.key) : []), [P, f]);
  const rect = !!f && faceIsRect(f);
  useEffect(() => {
    const key = (ev: KeyboardEvent) => ev.key === 'Escape' && onClose();
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [onClose]);
  const toggle = () => {
    // one undo step; closing a merged side clears every part it joins
    useStore.getState().apply((x) => void setFacesOpen(x as Design, open ? refsOf(pick.key) : [pick.ref], !open));
    onClose();
  };
  // a lid, hinged on the back unless picked (one undo step each); the card stays to pick the hinge
  const makeLid = (hinge: FaceRef | null) => useStore.getState().apply((x) => void setFaceLid(x as Design, lid?.ref ?? pick.ref, hinge, lid?.lid.closure));
  const lidWhy = pick.hole ? null : !rect ? t('face.lidShape') : null;
  return (
    <StageHtml position={pick.at} zIndexRange={[70, 60]} keepInStage={{ ref: box, place: 'above' }}>
      <div ref={box} className="ghost-bar face-card" dir="auto" data-testid="face-card" data-face={pick.key} data-lid={lid ? lid.lid.hinge : undefined} onPointerDown={(e) => e.stopPropagation()}>
        {name && <span className="face-name">{name(t)}</span>}
        {lid ? (
          <>
            <span className="note" id="face-hinge-label">
              {t('face.lidOn')}
            </span>
            <div className="face-hinges" role="radiogroup" aria-labelledby="face-hinge-label" data-testid="face-hinges">
              {nbrs.map((n, i) => (
                <button key={n.key} role="radio" aria-checked={refsOf(n.key).includes(lid.lid.hinge)} className={refsOf(n.key).includes(lid.lid.hinge) ? 'on' : ''} onClick={() => makeLid(n.ref)} data-testid={`face-hinge-${i}`} data-face={n.key}>
                  {names?.get(n.key)?.(t) ?? n.key}
                </button>
              ))}
            </div>
            <button className="link" onClick={() => makeLid(null)} data-testid="face-lid-off">
              {t('face.lidOff')}
            </button>
          </>
        ) : (
          <>
            <button className="primary" disabled={pick.hole} onClick={toggle} data-testid={open ? 'face-close' : 'face-open'}>
              {t(open ? 'face.close' : 'face.open')}
            </button>
            {!open && (
              <button disabled={pick.hole || !rect || !nbrs.length} title={lidWhy ?? undefined} onClick={() => P && f && makeLid(backNeighbour(P, f.key))} data-testid="face-lid">
                {t('face.makeLid')}
              </button>
            )}
          </>
        )}
        {pick.hole && <span className="note">{t('face.hole')}</span>}
        {!pick.hole && !lid && !open && lidWhy && (
          <span className="note" data-testid="face-lid-why">
            {lidWhy}
          </span>
        )}
        <button className="cancel" onClick={onClose} aria-label={t('ghost.cancel')} title={t('ghost.cancel')} data-testid="face-card-x">
          <Icon name="close" size={16} />
        </button>
      </div>
    </StageHtml>
  );
}

/** The selected shape's open sides, by name, each with **Close** (the shape's card). */
export function OpenSidesList({ id }: { id: string }) {
  const t = useT();
  const d = useStore((s) => s.design);
  const mine = openRefs(d).filter((r) => shapeOfRef(r) === id && !isHoleRef(r));
  // its sides made lids (U3), each with the side it hinges on
  const lids = lidRefs(d).filter((r) => shapeOfRef(r) === id);
  const P = mine.length || lids.length ? stagePoly(d) : null;
  const names = useMemo(() => (P ? faceNames(Object.values(P.faces).map((x) => ({ id: x.key, face: x.key, n: x.n }))) : null), [P]);
  if (!mine.length && !lids.length) return <p className="note" data-testid="open-sides-help">{t('face.openHelp')}</p>;
  const keyOf = (r: FaceRef) => (P ? Object.keys(P.faces).find((k) => refsOf(k).includes(r)) : undefined);
  const nameOf = (r: FaceRef) => {
    const k = keyOf(r);
    return (k && names?.get(k)?.(t)) ?? t('make.openSide');
  };
  return (
    <>
      {mine.length > 0 && (
        <div className="subsection" data-testid="open-sides">
          <h4>{t('face.openSides')}</h4>
          <ul className="make-open-list">
            {mine.map((r) => {
              const k = keyOf(r);
              return (
                <li key={r} data-testid="open-side" data-face={r}>
                  <span dir="auto">{nameOf(r)}</span>
                  <button className="link" onClick={() => useStore.getState().apply((x) => void setFacesOpen(x as Design, k ? refsOf(k) : [r], false))} data-testid="open-side-close">
                    {t('make.closeSide')}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
      {lids.length > 0 && (
        <div className="subsection" data-testid="lid-sides">
          <h4>{t('face.lids')}</h4>
          <ul className="make-open-list">
            {lids.map((r) => {
              const l = d.faces![r];
              return (
                <li key={r} data-testid="lid-side" data-face={r}>
                  <span dir="auto">
                    {nameOf(r)} · {t('face.lidHinged', { side: l.state === 'lid' ? nameOf(l.hinge) : '' })}
                  </span>
                  <button className="link" onClick={() => useStore.getState().apply((x) => void setFaceLid(x as Design, r, null))} data-testid="lid-side-off">
                    {t('face.lidOff')}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </>
  );
}
