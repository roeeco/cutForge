// A shape's sides, picked on the stage (ONE_FRAME_PLAN.md U2): a selected shape shows the side under the pointer; a
// click on it opens a small card with **Open this side** (or **Close this side**); a side left open is drawn as an
// outline over a pale fill, so it reads as empty. The face graph is the one Make uses, so a side picked here is the
// face Make leaves open.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Line } from '@react-three/drei';
import * as THREE from 'three';
import type { Design, V3 } from '../../model/types';
import type { Polyhedron, PFace } from '../../model/polyhedron';
import { faceWorld } from '../../model/polyhedron';
import { kernelNow } from '../kernel';
import { boardsSculpt, shapePolyhedron } from '../polyhedron';
import { solidKey } from '../build';
import { facetsFor } from '../../make/run';
import { canMake } from '../../make/can';
import { isHoleRef, isOpenKey, lidOfKey, lidRefs, openRefs, refsOf, setFaceLid, setFacesOpen, shapeOfRef, type FaceRef } from '../../make/faces';
import { faceIsRect } from '../../model/reassemble';
import { faceNames } from '../../model/names';
import { freeStage, mmPerPx, StageHtml } from '../../views/widgets';
import { shapeSel, useStore, useT, type SculptFacePick } from '../../store/store';
import { Icon } from '../../ui/icons';
import { NumField, Segmented } from '../../ui/NumField';
import { pushPullFace } from '../faceOps';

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
      cache.P = shapePolyhedron(k, as === 'boards' ? boardsSculpt(d.sculpt) : d.sculpt, f.n, f.byShape);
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

export type FacePickState = SculptFacePick;

/** A face's outline in world space. */
const outline = (f: PFace, lift: number): V3[] => {
  const pts = f.outer.map((p) => faceWorld(f, p)).map((w) => [w[0] + f.n[0] * lift, w[1] + f.n[1] * lift, w[2] + f.n[2] * lift] as V3);
  return [...pts, pts[0]];
};

function FaceOverlay({
  f,
  color,
  opacity = 1,
  lift = 0.4,
  renderOrder = 7,
  name,
}: {
  f: PFace;
  color: string;
  opacity?: number;
  lift?: number;
  renderOrder?: number;
  name?: string;
}) {
  const geo = useMemo(() => {
    const shape = new THREE.Shape(f.outer.map((p) => new THREE.Vector2(p.x, p.y)));
    for (const h of f.holes) shape.holes.push(new THREE.Path(h.map((p) => new THREE.Vector2(p.x, p.y))));
    return new THREE.ShapeGeometry(shape);
  }, [f]);
  useEffect(() => () => geo.dispose(), [geo]);
  const matrix = useMemo(() => {
    const { o, u, v } = f.frame;
    return new THREE.Matrix4().makeBasis(new THREE.Vector3(...u), new THREE.Vector3(...v), new THREE.Vector3(...f.n)).setPosition(o[0] + f.n[0] * lift, o[1] + f.n[1] * lift, o[2] + f.n[2] * lift);
  }, [f, lift]);
  const transparent = opacity < 1;
  return (
    <mesh name={name} geometry={geo} matrixAutoUpdate={false} matrix={matrix} raycast={() => null} renderOrder={renderOrder}>
      <meshBasicMaterial
        color={color}
        side={THREE.DoubleSide}
        polygonOffset
        polygonOffsetFactor={-2}
        polygonOffsetUnits={-2}
        transparent={transparent}
        opacity={opacity}
        depthWrite={!transparent}
      />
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
 * solid (U3); the hovered face (amber tint + outline); and the selected face (teal fill + bold outline).
 */
export function OpenFaces({ d, hover, selected }: { d: Design; hover: string | null; selected?: string | null }) {
  const P = stagePoly(d);
  if (!P) return null;
  const open = d.faces ? Object.values(P.faces).filter((f) => isOpenKey(d, f.key)) : [];
  const lids = d.faces ? Object.values(P.faces).flatMap((f) => {
    const l = lidOfKey(d, f.key);
    const h = l && faceNeighbours(P, f.key).find((x) => refsOf(x.key).includes(l.lid.hinge));
    return l ? [{ f, hinge: h ?? null }] : [];
  }) : [];
  const h = hover && hover !== selected ? P.faces[hover] : undefined;
  const sel = selected ? P.faces[selected] : undefined;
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
          <FaceOverlay f={f} color="#b9b4aa" opacity={1} lift={0.4} renderOrder={7} />
          <Line points={outline(f, 0.5)} color="#0f5d59" lineWidth={2.5} dashed dashSize={4} gapSize={3} raycast={() => null} />
        </group>
      ))}
      {h && (
        <group name="hovered-face">
          <FaceOverlay f={h} color="#f59e0b" opacity={0.22} lift={0.48} renderOrder={8} />
          <Line points={outline(h, 0.6)} color="#d97706" lineWidth={3} raycast={() => null} depthTest={false} renderOrder={9} />
        </group>
      )}
      {sel && (
        <group name="selected-face" userData={{ selectedFace: sel.key }}>
          <FaceOverlay f={sel} color="#22c55e" opacity={0.26} lift={0.55} renderOrder={9} name="selected-face-fill" />
          <Line points={outline(sel, 0.68)} color="#4ade80" lineWidth={8} transparent opacity={0.34} raycast={() => null} depthTest={false} renderOrder={10} />
          <Line points={outline(sel, 0.72)} color="#16a34a" lineWidth={3.2} raycast={() => null} depthTest={false} renderOrder={11} />
        </group>
      )}
    </group>
  );
}

/** How wide a lid's edge is to tap (px on screen). */
const HINGE_HIT_PX = 14;

/**
 * A lid's edges on the stage while its card is open (U3 item 4): each a side it can hinge on, tapped to hinge it there
 * (one undo step); the hinge drawn solid, the others dashed, the one under the pointer brighter. The card's list of
 * sides does the same from the keyboard.
 */
export function LidHinges({ d, faceKey }: { d: Design; faceKey: string }) {
  const P = stagePoly(d);
  const lid = lidOfKey(d, faceKey);
  const nbrs = useMemo(() => (P ? faceNeighbours(P, faceKey) : []), [P, faceKey]);
  const [hover, setHover] = useState<string | null>(null);
  const hits = useRef<(THREE.Mesh | null)[]>([]);
  // the targets keep their width on screen as the view turns and zooms
  useFrame(({ camera, size }) => {
    for (const m of hits.current) {
      if (!m) continue;
      const r = (HINGE_HIT_PX / 2) * mmPerPx(camera, size.height, m.position);
      m.scale.set(r, m.scale.y, r);
    }
  });
  useEffect(() => () => void (document.body.style.cursor = ''), []);
  if (!P || !lid) return null;
  return (
    <group data-testid="lid-hinges">
      {nbrs.map((n, i) => {
        const on = refsOf(n.key).includes(lid.lid.hinge);
        const p = new THREE.Vector3(...n.p), q = new THREE.Vector3(...n.q);
        const len = p.distanceTo(q);
        const mid = p.clone().add(q).multiplyScalar(0.5);
        const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), q.clone().sub(p).normalize());
        return (
          <group key={n.key}>
            <Line points={[n.p, n.q]} color={on ? '#0f5d59' : hover === n.key ? '#e0a21b' : '#c77d12'} lineWidth={on ? 6 : hover === n.key ? 5 : 3} dashed={!on} dashSize={4} gapSize={3} raycast={() => null} depthTest={false} renderOrder={12} />
            <mesh
              ref={(m) => void (hits.current[i] = m)}
              position={mid}
              quaternion={quat}
              scale={[1, len, 1]}
              userData={{ hinge: n.key }}
              onPointerOver={(e) => {
                e.stopPropagation();
                setHover(n.key);
                document.body.style.cursor = 'pointer';
              }}
              onPointerOut={() => {
                setHover((h) => (h === n.key ? null : h));
                document.body.style.cursor = '';
              }}
              onPointerDown={(e) => {
                e.stopPropagation();
                if (!on) useStore.getState().apply((x) => void setFaceLid(x as Design, lid.ref, n.ref, lid.lid.closure));
              }}
            >
              <cylinderGeometry args={[1, 1, 1, 8]} />
              <meshBasicMaterial transparent opacity={0} depthWrite={false} />
            </mesh>
          </group>
        );
      })}
    </group>
  );
}

/**
 * The card a click on a side opens: Open this side (or Close this side), and Make this a lid (U3), which then asks
 * which side it hinges on (the back first) or takes the lid away; greyed, with the reason, on a hole or a side with a
 * hole in it. A side that is no rectangle is a hinged flap, and the card says so.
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
  // while it is a lid, the card stands beside the face on screen (right, left, above or below, the first with room),
  // clear of the edges it is hinged by with a tap (U3 item 4); otherwise above the point clicked
  const canvas = useThree((s) => s.gl.domElement);
  const [side, setSide] = useState<V3 | null>(null);
  useFrame(({ camera, size }) => {
    if (!lid || !f) return void (side && setSide(null));
    const v = new THREE.Vector3();
    let l = Infinity, r = -Infinity, tp = Infinity, bt = -Infinity, z = 0;
    for (const q of f.outer) {
      v.set(...faceWorld(f, q)).project(camera);
      const x = ((v.x + 1) / 2) * size.width, y = ((1 - v.y) / 2) * size.height;
      (l = Math.min(l, x)), (r = Math.max(r, x)), (tp = Math.min(tp, y)), (bt = Math.max(bt, y)), (z += v.z / f.outer.length);
    }
    const w = box.current?.offsetWidth || 320, h = box.current?.offsetHeight || 220, gap = 16, m = 8;
    const fr = freeStage(canvas), top = 64;
    const cy = Math.min(fr.y1 - m - h / 2, Math.max(top + h / 2, (tp + bt) / 2));
    const cx = Math.min(fr.x1 - m - w / 2, Math.max(fr.x0 + m + w / 2, (l + r) / 2));
    const tries: [number, number, boolean][] = [
      [r + gap + w / 2, cy, r + gap + w <= fr.x1 - m],
      [l - gap - w / 2, cy, l - gap - w >= fr.x0 + m],
      [cx, tp - gap - h / 2, tp - gap - h >= top],
      [cx, bt + gap + h / 2, bt + gap + h <= fr.y1 - m],
    ];
    const [x, y] = (tries.find((q) => q[2]) ?? tries[0]).slice(0, 2) as [number, number];
    const at = new THREE.Vector3((x / size.width) * 2 - 1, 1 - (y / size.height) * 2, z).unproject(camera);
    const next: V3 = [at.x, at.y, at.z];
    if (!side || next.some((c, i) => Math.abs(c - side[i]) > 1e-3)) setSide(next);
  });
  // a side with a hole in it cannot be a lid; any other outline is a hinged flap (U3 item 3)
  const holed = !!f && f.holes.length > 0;
  // Escape inside an input in FaceCard (e.g. push/pull depth) closes the card; outside inputs commands.ts handles it.
  useEffect(() => {
    const key = (ev: KeyboardEvent) => {
      if (ev.key !== 'Escape') return;
      const tag = (ev.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') onClose();
    };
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
  const lidWhy = pick.hole ? null : holed ? t('face.lidShape') : null;
  const boards = (d.make?.as ?? (canMake('fold', d.material) ? 'fold' : 'boards')) === 'boards';
  const [ppOpen, setPpOpen] = useState(false);
  const [ppMode, setPpMode] = useState<'out' | 'in'>('out');
  const [ppDepth, setPpDepth] = useState(15);
  const hostId = pick.shapeId ?? shapeOfRef(pick.ref);
  const host = d.sculpt?.shapes[hostId];
  const canFaceModel = !pick.hole && !lid && !!f && !!host && !host.locked && !host.hole;
  const applyPushPull = () => {
    if (!f || !host) return;
    let res: string | null = null;
    useStore.getState().apply((x) => void (res = pushPullFace(x as Design, host.id, f, ppDepth, ppMode)));
    if (res) useStore.getState().select(shapeSel([res]));
    onClose();
  };
  const openFaceSketch = () => {
    if (!f || !host) return;
    useStore.getState().openSketchOnFace(host.id, f);
    onClose();
  };
  return (
    <StageHtml position={lid && side ? side : pick.at} zIndexRange={[70, 60]} keepInStage={{ ref: box, place: lid && side ? 'center' : 'above' }}>
      <div ref={box} className={`face-card${lid ? ' lid' : ''}${lid && side ? ' mid' : ''}`} dir="auto" data-testid="face-card" data-face={pick.key} data-lid={lid ? lid.lid.hinge : undefined} onPointerDown={(e) => e.stopPropagation()}>
        <div className="face-card-head">
          <span className="face-head">
            <span className="face-sel-dot" aria-hidden />
            {name && <span className="face-name">{name(t)}</span>}
            {(open || lid) && (
              <span className={`face-badge${lid ? ' is-lid' : ' is-open'}`}>
                {t(lid ? 'face.statusLid' : 'face.statusOpen')}
              </span>
            )}
          </span>
          <button type="button" className="ghost icon-btn face-close-btn" onClick={onClose} aria-label={t('ghost.cancel')} title={t('ghost.cancel')} data-testid="face-card-x">
            <Icon name="close" size={14} />
          </button>
        </div>

        {lid ? (
          <div className="face-lid-body">
            <span className="note face-sub-lbl" id="face-hinge-label">
              {t('face.lidOn')}
            </span>
            <div className="face-hinges" role="radiogroup" aria-labelledby="face-hinge-label" data-testid="face-hinges">
              {nbrs.map((n, i) => (
                <button key={n.key} type="button" role="radio" aria-checked={refsOf(n.key).includes(lid.lid.hinge)} className={refsOf(n.key).includes(lid.lid.hinge) ? 'on' : ''} onClick={() => makeLid(n.ref)} data-testid={`face-hinge-${i}`} data-face={n.key}>
                  {names?.get(n.key)?.(t) ?? n.key}
                </button>
              ))}
            </div>
            <p className="note face-hint" data-testid="face-lid-tap">
              {t('face.lidTap')}
            </p>
            {!rect && (
              <p className="note face-hint" data-testid="face-lid-flap">
                {t(boards ? 'face.lidFlapBoards' : 'face.lidFlap')}
              </p>
            )}
            <div className="face-lid-foot">
              <button type="button" className="link" onClick={() => makeLid(null)} data-testid="face-lid-off">
                {t('face.lidOff')}
              </button>
              <button type="button" className="primary face-done-btn" onClick={onClose}>
                {t('outline.done')}
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="face-ops">
              <button
                type="button"
                className="face-op-btn primary"
                disabled={pick.hole}
                onClick={toggle}
                title={t(open ? 'face.close' : 'face.open')}
                aria-label={t(open ? 'face.close' : 'face.open')}
                data-testid={open ? 'face-close' : 'face-open'}
              >
                <Icon name={open ? 'faceClose' : 'faceOpen'} size={17} />
                <span>{t(open ? 'face.closeShort' : 'face.openShort')}</span>
              </button>
              {!open && (
                <button
                  type="button"
                  className="face-op-btn"
                  disabled={pick.hole || holed || !nbrs.length}
                  title={lidWhy ?? t('face.makeLid')}
                  aria-label={t('face.makeLid')}
                  onClick={() => P && f && makeLid(backNeighbour(P, f.key))}
                  data-testid="face-lid"
                >
                  <Icon name="faceLid" size={17} />
                  <span>{t('face.lidShort')}</span>
                </button>
              )}
              {canFaceModel && (
                <button
                  type="button"
                  className={`face-op-btn${ppOpen ? ' on' : ''}`}
                  aria-pressed={ppOpen}
                  title={t('face.pushPull')}
                  aria-label={t('face.pushPull')}
                  onClick={() => setPpOpen((v) => !v)}
                  data-testid="face-pushpull"
                >
                  <Icon name="pushPull" size={17} />
                  <span>{t('face.pushPullShort')}</span>
                </button>
              )}
              {canFaceModel && (
                <button
                  type="button"
                  className="face-op-btn"
                  title={t('face.sketchOn')}
                  aria-label={t('face.sketchOn')}
                  onClick={openFaceSketch}
                  data-testid="face-sketch"
                >
                  <Icon name="sketch" size={17} />
                  <span>{t('face.sketchShort')}</span>
                </button>
              )}
            </div>
            {pick.hole && <p className="note face-hint">{t('face.hole')}</p>}
            {!pick.hole && !open && lidWhy && (
              <p className="note face-hint" data-testid="face-lid-why">
                {lidWhy}
              </p>
            )}
            {canFaceModel && ppOpen && (
              <div className="face-pp" data-testid="face-pp">
                <Segmented
                  label={t('face.pushPull')}
                  value={ppMode}
                  options={[
                    { value: 'out', label: t('face.pushOut'), testId: 'face-pp-out' },
                    { value: 'in', label: t('face.pullIn'), testId: 'face-pp-in' },
                  ]}
                  onChange={(v) => setPpMode(v as 'out' | 'in')}
                />
                <div className="face-pp-row">
                  <NumField label={t('face.depth')} value={ppDepth} unit={t('unit.mm')} min={0.5} onCommit={setPpDepth} testId="face-pp-depth" />
                  <button type="button" className="primary" onClick={applyPushPull} data-testid="face-pp-apply">
                    {t('common.apply')}
                  </button>
                </div>
              </div>
            )}
          </>
        )}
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
