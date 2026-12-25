// Inspector sections for a panel's connections, open seams, dividers and clear sizes.
import { flapWhy, flapWidth } from '../model/jointDefaults';
import { canSquare } from '../model/strongFlaps';
import { useState } from 'react';
import { useStore, useT } from '../store/store';
import { NumField, Segmented, Stepper } from './NumField';
import { AngleDial, hingeText } from './AngleDial';
import { checkHinge, fromHinge, hingeOf } from '../model/hinge';
import { Icon } from './icons';
import { PictureChoice, type PicName } from './Pictures';
import { Section } from './Section';
import { edgeLabel, panelLabel } from '../model/names';
import { FACE } from '../model/edges';
import { connectionsFor, matOf, tOf } from '../model/materials';
import { addSideWalls, connectSeam, deleteConnection, leanSupported, setConnection } from '../model/ops';
import { autoLockDepth, autoTabs, minTabWidth, findOpenSeams, fingerCountFor, maxFingers, seamKinds, seamTypeOf, cornerFit, cornerAngle, faceFit, ownerOf, tabLocks, snapDepth, boltCount } from '../model/seams';
import { clearSpans } from '../model/measure';
import { edgeLength } from '../model/frame';
import type { Connection, ConnectionKind, Design, TabLock } from '../model/types';
import { fmtNum, type MsgKey } from '../i18n';
import { BendSection } from './BendUI';
import { CutChoice } from './SplitUI';
import { connKindKey, jointWhy } from './connLabel';
import { allowedKinds, pairKinds } from '../model/jointDefaults';
import { jointKindWhy } from '../easy/jointWhy';
import { useKindWhys } from './useKindWhys';
import { KindWhyNote } from './KindWhyNote';
import { shown, useFeature } from '../easy/features';
import { bandOf } from '../model/bands';
import { heldBy } from '../model/foldover';
import { crossesAnother, dividerRole } from '../model/dividerJoints';
import { setDividerFeet } from '../model/ops';

/**
 * The kinds a joint's card offers: what the joint itself can take, by its angle or seam and both boards' materials
 * (milestone 135: the same rule as the design card and the 3D label, so nothing offered is then ignored; before, the
 * working material's kinds were offered, and a kind its boards' pair cannot take changed nothing).
 */
function kindsFor(d: Design, c: Connection): ConnectionKind[] {
  // a tray's rounded corner (milestone 64)
  if (c.wing) return pairKinds(d, c);
  return allowedKinds(d, c);
}

/** Corner angle of a closing corner seam (degrees), or null. */
function cornerAngleOf(d: Design, c: Connection): number | null {
  if (c.grown || c.b.edge === FACE) return null;
  const A = d.panels[c.a.panelId], B = d.panels[c.b.panelId];
  const f = A && B ? cornerFit(A, c.a.edge, B, c.b.edge) : null;
  return f ? cornerAngle(f) : null;
}

/** Length of the joint, for automatic finger and tab counts. */
function jointLength(d: Design, c: Connection): number {
  const A = d.panels[c.a.panelId], B = d.panels[c.b.panelId];
  if (!A || !B) return 0;
  if (c.kind === 'finger') {
    const f = cornerFit(A, c.a.edge, B, c.b.edge);
    return f ? f.s1 - f.s0 : edgeLength(A, c.a.edge);
  }
  if (c.kind !== 'tabslot') return 0;
  const o = ownerOf(c);
  if (o.edge === FACE) return 0;
  const f = faceFit(d.panels[o.owner], o.edge, d.panels[o.receiver], d.material.thickness);
  return f ? f.s1 - f.s0 : 0;
}

/** The joint kinds that have a drawing (ONE_FRAME_PLAN.md U8); a fold in plywood is a living hinge. */
export function jointPic(d: Design, c: Connection, k: ConnectionKind): PicName | null {
  if (k === 'fold') return matOf(d, c.a.panelId).kind === 'plywood' ? 'jointLiving' : 'jointFold';
  return ({ finger: 'jointFinger', tabslot: 'jointTabslot', lock: 'jointLock', glue: 'jointGlue' } as Partial<Record<ConnectionKind, PicName>>)[k] ?? null;
}

/**
 * A joined edge's one question (U8): its joint kinds as small drawings, at most four (the one it is now among them);
 * the list under them has every kind (its *More…*). The same edit as the list's.
 */
function JointPictures({ d, c, kinds }: { d: Design; c: Connection; kinds: ConnectionKind[] }) {
  const t = useT();
  const apply = useStore((s) => s.apply);
  let pics = kinds.filter((k) => jointPic(d, c, k));
  if (pics.length > MAX_PICS) pics = pics.includes(c.kind) && pics.indexOf(c.kind) >= MAX_PICS ? [...pics.slice(0, MAX_PICS - 1), c.kind] : pics.slice(0, MAX_PICS);
  if (pics.length < 2) return null;
  return (
    <PictureChoice
      label={t('edge.connection')}
      hideLabel
      value={pics.includes(c.kind) ? c.kind : null}
      options={pics.map((k) => ({ value: k, label: t(connKindKey(d, c, k)), pic: jointPic(d, c, k)!, testId: `joint-pic-${k}` }))}
      onChange={(k) => apply((x) => setConnection(x, c.id, { kind: k }))}
      testId="joint-pics"
    />
  );
}
/** At most four pictures in a row (ONE_FRAME_PLAN.md decision 7). */
const MAX_PICS = 4;

/** Settings of one connection (inspector joint row and the seam pill card). */
export function ConnectionEditor({ c, panelId }: { c: Connection; panelId: string }) {
  const t = useT();
  const d = useStore((s) => s.design);
  // milestone 85: a crease's cut; a fold with a radius has its own pattern instead
  const creaseF = useFeature('crease');
  const bandOfC = c.kind === 'fold' ? bandOf(d, c) : null;
  const apply = useStore((s) => s.apply);
  const mm = t('unit.mm');
  const isChild = c.grown && c.b.panelId === panelId;
  // the kind it has is always listed: a corner a carton's net folds is a fold, which a corner is otherwise never offered
  const own = kindsFor(d, c);
  const kinds = own.includes(c.kind) ? own : [c.kind, ...own];
  // 26 November: a kind the box's construction does not take here is greyed, with why
  const whys = useKindWhys(d, kinds.length > 1 ? kinds : [], (k) => jointKindWhy(d, c.id, k), c.id);
  const len = jointLength(d, c);
  // the joint lays fingers out for the thicker board (seams.ts)
  const fingerT = Math.max(tOf(d, c.a.panelId), tOf(d, c.b.panelId));
  const ang = cornerAngleOf(d, c);
  return (
    <div className="conn-edit" data-testid={`conn-${c.kind}`}>
      {c.broken && <p className="warn-text">{t('conn.broken')}</p>}
      {ang !== null && Math.abs(ang - 90) > 0.5 && (c.kind === 'finger' || c.kind === 'tabslot') && (
        <p className="note" data-testid="conn-angle-gap">
          {/* fingers fill the joint and stand proud (FINGER_CONTACT_PLAN.md); tabs still leave the gap */}
          {t(c.kind === 'finger' ? 'conn.angleProud' : 'conn.angleGap', { angle: fmtNum(ang, 0), gap: fmtNum(d.material.thickness * Math.abs(1 / Math.tan((ang * Math.PI) / 180)), 1) })}
        </p>
      )}
      {kinds.length > 1 && <JointPictures d={d} c={c} kinds={kinds} />}
      {kinds.length > 1 && (
        <div className="field">
          <label htmlFor={`k-${c.id}`}>{t('edge.connection')}</label>
          <select id={`k-${c.id}`} value={c.kind} onChange={(e) => apply((x) => setConnection(x, c.id, { kind: e.target.value as ConnectionKind }))} data-testid="conn-kind">
            {kinds.map((o) => (
              <option key={o} value={o} disabled={!!whys[o]} data-testid={`conn-kind-${o}`}>
                {t(connKindKey(d, c, o))}
              </option>
            ))}
          </select>
        </div>
      )}
      <KindWhyNote whys={whys} label={(k) => t(connKindKey(d, c, k))} testId="conn-kind-why" />
      {c.kind === 'finger' && (
        <Stepper label={t('conn.fingers')} value={fingerCountFor(c, len, fingerT)} step={2} min={3} max={maxFingers(len, fingerT)} slider={false} onCommit={(v) => apply((x) => setConnection(x, c.id, { fingers: v }))} testId="conn-fingers" />
      )}
      {c.kind === 'tabslot' && <Stepper label={t('conn.tabs')} value={c.tabs ?? autoTabs(len)} min={1} max={30} onCommit={(v) => apply((x) => setConnection(x, c.id, { tabs: v }))} testId="conn-tabs" />}
      {c.kind === 'tabslot' && (
        <>
          <div className="field">
            <label htmlFor={`tl-${c.id}`}>{t('conn.tabLen')}</label>
            <select id={`tl-${c.id}`} value={c.tabLen ?? 'flush'} onChange={(e) => apply((x) => setConnection(x, c.id, { tabLen: e.target.value as TabLock }))} data-testid="conn-tablen">
              {tabLocks(matOf(d, ownerOf(c).owner), c.tabLen).map((o) => (
                <option key={o} value={o} data-testid={`conn-tablen-${o}`}>
                  {t(`conn.tabLen.${o}`)}
                </option>
              ))}
            </select>
          </div>
          {(c.tabLen === 'through' || c.tabLen === 'snap') && (
            <>
              <NumField label={t('conn.lockDepth')} value={c.lockDepth ?? (c.tabLen === 'snap' ? snapDepth(matOf(d, ownerOf(c).owner)) : autoLockDepth(d.material))} unit={mm} min={2} max={60} onCommit={(v) => apply((x) => setConnection(x, c.id, { lockDepth: v }))} testId="conn-lockdepth" />
              <p className="note">{t(c.tabLen === 'snap' ? 'conn.snapHelp' : 'conn.throughHelp')}</p>
            </>
          )}
          {c.tabLen === 'bolt' && <p className="note" data-testid="conn-bolts">{t('conn.boltHelp', { n: boltCount(c) })}</p>}
          {d.material.kind === 'corrugated' && <p className="note">{t('conn.minTab', { w: fmtNum(minTabWidth(d.material), 1) })}</p>}
        </>
      )}
      {c.kind === 'glue' && <NumField label={t('conn.flap')} value={flapWidth(d, c)} unit={mm} min={3} max={100} onCommit={(v) => apply((x) => setConnection(x, c.id, { flap: v }))} />}
      {d.strongFlaps && canSquare(d, c) && (
        <>
          <label className="check">
            <input type="checkbox" checked={c.flapSquare !== false} onChange={(e) => apply((x) => setConnection(x, c.id, { flapSquare: e.target.checked ? undefined : false }))} data-testid="conn-strong" />
            {t('conn.strong')}
          </label>
          {c.flapSquare === undefined && c.geom?.square !== 'all' && <p className="note" data-testid="conn-strong-why">{t(c.geom?.square ? 'conn.strongSome' : 'conn.strongWhy')}</p>}
        </>
      )}
      {c.kind === 'glue' && flapWhy(d, c) && <p className="note" data-testid="conn-flap-why">{t(flapWhy(d, c) as MsgKey)}</p>}
      {c.kind === 'glue' && heldBy(d, c) && <p className="note" data-testid="conn-held">{t('conn.held', { wall: panelLabel(d, heldBy(d, c)!, t) })}</p>}
      <DividerJointNote d={d} c={c} kinds={kinds} />
      {c.grown && isChild && (c.kind === 'tabslot' || c.offset > 0) && (
        <NumField label={t('conn.offset')} value={c.offset} unit={mm} min={0} max={2000} onCommit={(v) => apply((x) => setConnection(x, c.id, { offset: v }))} testId="conn-offset" />
      )}
      {/* the folded board's own card shows its bend; here only the bends of boards folded off this one */}
      {!isChild && <BendSection c={c} />}
      {c.grown && <CutChoice c={c} />}
      {c.kind === 'fold' && (
        <Segmented
          label={t('conn.foldDir')}
          value={c.foldDir}
          options={[
            { value: 'valley', label: t('conn.valley') },
            { value: 'mountain', label: t('conn.mountain') },
          ]}
          onChange={(v) => apply((x) => setConnection(x, c.id, { foldDir: v as 'valley' | 'mountain' }))}
          testId="conn-folddir"
        />
      )}
      {c.kind === 'fold' && !bandOfC && shown(creaseF) && (
        // milestone 85: how the crease is cut
        <Segmented
          label={t('conn.crease')}
          value={c.crease ?? 'auto'}
          options={(['auto', 'score', 'perf', 'cutcrease'] as const).map((v) => ({ value: v, label: t(`conn.crease.${v}`), testId: `conn-crease-${v}` }))}
          onChange={(v) => apply((x) => setConnection(x, c.id, { crease: v === 'auto' ? undefined : (v as 'score' | 'perf' | 'cutcrease') }))}
          testId="conn-crease"
        />
      )}
      {!c.grown && (
        <button className="link" onClick={() => apply((x) => deleteConnection(x, c.id))} data-testid="conn-delete">
          {t('conn.delete')}
        </button>
      )}
    </div>
  );
}

/** One line per joint; the open one shows its settings (the parent joint by default). */
export function PanelConnections({ panelId }: { panelId: string }) {
  const t = useT();
  const d = useStore((s) => s.design);
  const openJoint = useStore((s) => s.openJoint);
  const list = Object.values(d.connections).filter((c) => c.a.panelId === panelId || c.b.panelId === panelId);
  if (!list.length) return null;
  const parentId = list.find((c) => c.grown && c.b.panelId === panelId)?.id ?? null;
  const open = openJoint === '' ? null : openJoint && list.some((c) => c.id === openJoint) ? openJoint : parentId;
  // the list sits under Joints (advanced), which already opens and closes it and counts it
  return (
    <div className="conn-list" data-testid="inspector-connection">
      {list.map((c) => {
          const other = c.a.panelId === panelId ? c.b.panelId : c.a.panelId;
          const isOpen = c.id === open;
          return (
            <div key={c.id} className={`conn ${c.broken ? 'broken' : ''}`}>
              <button className="conn-row" aria-expanded={isOpen} onClick={() => useStore.getState().set({ openJoint: isOpen ? '' : c.id })} data-testid={`joint-row-${c.kind}`}>
                <span className="kind-ico">
                  <Icon name={c.kind} size={18} />
                </span>
                <span className="conn-title">{t(connKindKey(d, c, c.kind))}</span>
                <span className="conn-sub">{panelLabel(d, other, t)}</span>
              </button>
              {isOpen && jointWhy(c) && (
                <p className="note joint-why" data-testid="joint-why">
                  {t(jointWhy(c)!)}
                </p>
              )}
              {isOpen && <ConnectionEditor c={c} panelId={panelId} />}
            </div>
          );
        })}
    </div>
  );
}

export function OpenSeams({ panelId }: { panelId: string }) {
  const t = useT();
  const d = useStore((s) => s.design);
  const apply = useStore((s) => s.apply);
  const seams = findOpenSeams(d, panelId);
  if (!seams.length) return null;
  return (
    <div className="subsection" data-testid="open-seams">
      <h4>{t('seam.title')}</h4>
      {seams.map((s, i) => {
        const mine = s.a.panelId === panelId ? s.a : s.b;
        const other = d.panels[s.a.panelId === panelId ? s.b.panelId : s.a.panelId];
        const label =
          s.type === 'cross'
            ? t('seam.cross', { panel: panelLabel(d, other.id, t) })
            : s.type === 'laminate'
              ? t('seam.laminate', { panel: panelLabel(d, other.id, t) })
            : mine.edge !== FACE
              ? t('seam.corner', { edge: edgeLabel(d, mine.panelId, mine.edge, t), panel: panelLabel(d, other.id, t) })
              : t('seam.face', { panel: panelLabel(d, other.id, t) });
        return <SeamRow key={i} label={label} overlap={s.overlapping} kinds={seamKinds(d.material, s.type)} onConnect={(k) => apply((x) => void connectSeam(x, s, k, false))} />;
      })}
    </div>
  );
}

function SeamRow({ label, overlap, kinds, onConnect }: { label: string; overlap: boolean; kinds: ConnectionKind[]; onConnect: (k: ConnectionKind) => void }) {
  const t = useT();
  const [k, setK] = useState<ConnectionKind>(kinds[0]);
  const kk = kinds.includes(k) ? k : kinds[0];
  return (
    <div className="conn">
      <div className="conn-title">{label}</div>
      {overlap && <p className="warn-text">{t('seam.overlap')}</p>}
      <div className="field">
        <select value={kk} onChange={(e) => setK(e.target.value as ConnectionKind)} aria-label={t('edge.connection')}>
          {kinds.map((o) => (
            <option key={o} value={o}>
              {t(`conn.${o}` as 'conn.fold')}
            </option>
          ))}
        </select>
        <button onClick={() => onConnect(kk)} data-testid="seam-connect">
          {t('seam.connect')}
        </button>
      </div>
    </div>
  );
}

export function ClearSizes({ panelId }: { panelId: string }) {
  const t = useT();
  const d = useStore((s) => s.design);
  const hasChildren = Object.values(d.connections).some((c) => c.grown && c.a.panelId === panelId);
  const spans = hasChildren ? clearSpans(d, panelId) : null;
  if (!spans) return null;
  const list = (xs: number[]) => xs.map((x) => fmtNum(x)).join(' | ');
  return (
    <div className="subsection" data-testid="clear-sizes">
      <h4>{t('clear.title')}</h4>
      {spans.x.length > 0 && <p className="note" dir="auto">{t('clear.x', { list: list(spans.x) })}</p>}
      {spans.y.length > 0 && <p className="note" dir="auto">{t('clear.y', { list: list(spans.y) })}</p>}
    </div>
  );
}

/**
 * Hinge angle of a grown panel (top level of its card): the 360° dial, a note
 * when the angle needs one, and side walls where they help.
 */
export function PanelHinge({ panelId }: { panelId: string }) {
  const t = useT();
  const d = useStore((s) => s.design);
  const [refused, setRefused] = useState<string | undefined>();
  const [dialOpen, setDialOpen] = useState(false);
  const c = Object.values(d.connections).find((x) => x.grown && x.b.panelId === panelId);
  const p = d.panels[panelId];
  if (!c || !p) return null;
  const st = useStore.getState;
  const h = hingeOf(c.angle, c.dir);
  const check = checkHinge(d, c.a.panelId, c.a.edge, h, p.h);
  const held = c.kind !== 'lean' || leanSupported(d, panelId);
  const set = (a: number, final: boolean) => {
    setRefused(undefined);
    st().preview((x) => setConnection(x, c.id, fromHinge(a)));
    if (!final) return;
    const s2 = st();
    const now = checkHinge(s2.design, c.a.panelId, c.a.edge, a, p.h);
    if (now.zone === 'bad') {
      setRefused(t('hinge.cantSet', { reason: hingeText(t, now) ?? '' }));
      s2.cancel();
    } else s2.commit();
  };
  const { angle, dir } = fromHinge(h);
  const statusMsg = refused ?? (check.reason === 'needsWalls' || !held ? undefined : hingeText(t, check));
  return (
    <>
      <div className="field dial-compact" data-testid="panel-hinge-field">
        <span className="label" title={t('edge.angleNote')}>
          {t('edge.angle')}
        </span>
        <span className="hinge-compact-val">
          <strong className={check.zone === 'bad' ? 'warn-text' : check.zone === 'support' ? 'support-text' : ''} dir="ltr">
            {fmtNum(h, 0)}{t('unit.deg')}
          </strong>
          <button type="button" className="link" aria-expanded={dialOpen} onClick={() => setDialOpen((v) => !v)} data-testid="panel-hinge-expand">
            {t(dialOpen ? 'hinge.hideDial' : 'hinge.edit')}
          </button>
        </span>
      </div>
      {dialOpen && (
        <div className="field dial-field">
          <AngleDial
            value={h}
            label={t('edge.angle')}
            title={t('edge.angleNote')}
            testIdPrefix="conn-angle-"
            zoneAt={(a) => checkHinge(d, c.a.panelId, c.a.edge, a, p.h).zone}
            message={statusMsg}
            onChange={set}
          />
        </div>
      )}
      {!dialOpen && statusMsg && <p className="note">{statusMsg}</p>}
      {((check.sideWalls && c.kind === 'lean') || !held) && (
        <div className="warn" data-testid="hinge-support">
          <strong>{held ? hingeText(t, check) : t('lean.unsupported')}</strong>
          {c.kind === 'lean' && <p className="note">{t('edge.leanHelp')}</p>}
          <button onClick={() => st().apply((x) => addSideWalls(x, c.a.panelId, c.a.edge, angle, p.h, dir))} data-testid="insp-add-side-walls">
            {t('edge.addSideWalls')}
          </button>
        </div>
      )}
    </>
  );
}

/**
 * Joint details, collapsed by default: the panel's joints and the places it
 * meets other panels without one. Meeting panels are joined automatically, so
 * open seams are ones the student unjoined; they are announced above the
 * section (they make panels overlap), with a Connect all button.
 */
export function JointsAdvanced({ panelId }: { panelId: string }) {
  const t = useT();
  const d = useStore((s) => s.design);
  const openJoint = useStore((s) => s.openJoint);
  const apply = useStore((s) => s.apply);
  const mine = (c: Connection) => c.a.panelId === panelId || c.b.panelId === panelId;
  const n = Object.values(d.connections).filter(mine).length;
  const open = findOpenSeams(d, panelId);
  const [shown, setShown] = useState(false);
  const pillOpened = !!openJoint && Object.values(d.connections).some((c) => c.id === openJoint && mine(c));
  const expanded = shown || pillOpened;
  if (!n && !open.length) return null;
  return (
    <>
      {open.length > 0 && (
        <div className="warn" data-testid="seams-pending">
          <strong>{t('seam.pending', { n: open.length })}</strong>
          <button
            onClick={() =>
              apply((x) => {
                for (let i = 0; i < 50; i++) {
                  const s = findOpenSeams(x, panelId)[0];
                  if (!s || !connectSeam(x, s, undefined, false)) break;
                }
              })
            }
            data-testid="seam-connect-all"
          >
            {t('seam.connectAll')}
          </button>
        </div>
      )}
      <Section
        id="partJoints"
        testId="joints-section"
        headTestId="joints-advanced"
        title={t('insp.joints')}
        count={n}
        open={expanded}
        onToggle={() => {
          if (expanded) {
            setShown(false);
            if (pillOpened) useStore.getState().set({ openJoint: null });
          } else setShown(true);
        }}
      >
        <PanelConnections panelId={panelId} />
        <OpenSeams panelId={panelId} />
      </Section>
    </>
  );
}

/**
 * A divider's joint laid out with less than its kind asks for (DIVIDER_JOINTS_PLAN.md): why, and what to do about it.
 * A crossed divider's foot: glued at its ends only (the default on card and corrugated), or its feet glued too.
 */
function DividerJointNote({ d, c, kinds }: { d: Design; c: Connection; kinds: ConnectionKind[] }) {
  const t = useT();
  const apply = useStore((s) => s.apply);
  const role = dividerRole(d, c);
  if (!role) return null;
  const note = c.geom?.dividerNote;
  const paper = matOf(d, role.O.id).kind !== 'plywood';
  const feet = role.foot && (c.kind === 'glue' || c.kind === 'lock') && paper && crossesAnother(d, role.O.id);
  return (
    <>
      {note === 'endsOnly' && (
        <p className="note" data-testid="conn-div-ends-only">
          {t('conn.divEndsOnly')}
        </p>
      )}
      {feet && (
        <label className="check">
          <input type="checkbox" checked={note !== 'endsOnly'} onChange={(e) => apply((x) => setDividerFeet(x, e.target.checked ? 'glue' : 'ends'))} data-testid="conn-div-feet" />
          {t('conn.divFeetToo')}
        </label>
      )}
      {note === 'noRoom' && (
        <>
          <p className="note" data-testid="conn-div-no-room">
            {t('conn.divNoRoom')}
          </p>
          {c.kind !== 'tabslot' && kinds.includes('tabslot') && (
            <button className="link" onClick={() => apply((x) => setConnection(x, c.id, { kind: 'tabslot' }))} data-testid="conn-div-tabs">
              {t('conn.divUseTabs')}
            </button>
          )}
        </>
      )}
      {note === 'cornerFlap' && (
        <p className="note" data-testid="conn-div-corner-flap">
          {t('conn.divCornerFlap')}
        </p>
      )}
    </>
  );
}
