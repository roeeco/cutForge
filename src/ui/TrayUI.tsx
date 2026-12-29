// Tray cards: Extrude (a ghost tray on the stage with a push-pull height,
// then "Add walls"), the tray section of a base's card (height, joints,
// open edges with "Wall it"), and the own-height switch on a tray wall.
import { newTrayKinds } from '../model/jointDefaults';
import { refusedOn, useStore, useT, whenKept } from '../store/store';
import { trayJoints, trayKindWhy } from '../easy/jointWhy';
import { useKindWhys } from './useKindWhys';
import { KindWhyNote } from './KindWhyNote';
import { statedField } from './BoxSizeUI';
import { NumField, Segmented, Stepper } from './NumField';
import { Section } from './Section';
import { allFoldOvers, foldOverDims } from '../model/foldover';
import { validate } from '../model/validate';
import { Icon } from './icons';
import { addFoldOver, addTray, canFoldOver, parentConnection, removeFoldOver, roundTrayCorners, setCustomHeight, setTrayFlat, setTrayHeight, setTrayKinds, setTrayPin, setTrayShape, trayFlatInfo, updateFoldOver, wallIt, withSeam } from '../model/ops';
import { roundedMin } from '../easy/recipes';
import { boxLid } from '../easy/lid';
import { trayWallOn } from '../model/flatnet';
import { panelLabel } from '../model/names';
import { fmtNum } from '../i18n';
import { useMemo, useState } from 'react';
import type { Design, Tray, TrayFix } from '../model/types';
import { shortEdges, trayOf, MIN_EDGE } from '../model/trays';
import { FACE, isCurveKey, panelEdges, segLength } from '../model/edges';
import { connectionsFor, matOf, tOf } from '../model/materials';
import { cornerKindKey, cornerKindShort } from './connLabel';
import { jointLength } from './Connections';
import { TabWidthField } from './TabWidthField';
import { cornerRadiusMax } from '../model/cornerRadius';
import { cornerKindsOf, setSlotReach, slotReachMin } from '../model/slotCorners';
import { autoTabs, boltCount, fingerCountFor, tabLocks } from '../model/seams';
import { edgeLabel } from '../model/names';
import type { Connection, ConnectionKind, TabLock } from '../model/types';
import type { MsgKey } from '../i18n';
import { Gate } from '../easy/Gate';
import { TrayCorners, TrayEnds } from './CornersUI';
import { CartonBottom } from './LidUI';
import { shown, useFeature, useMode } from '../easy/features';
import { extrudeCancel, extrudeGo } from '../easy/actions';

/** Can this panel be extruded: a root panel with no tray and no wall standing at its edges? */
export function canExtrude(d: ReturnType<typeof useStore.getState>['design'], id: string): boolean {
  // a panel standing on a face (milestone 28) is a wall, not a base
  if (!d.panels[id] || parentConnection(d, id) || trayOf(d, id) || d.panels[id].place?.pose === 'standing') return false;
  // a board made from a shape's face (ONE_FRAME_PLAN.md U1, T7): a wall of a closed model offered *Extrude walls*; only
  // one whose outline is free all round is a base walls can stand on
  if (d.panels[id].src && Object.values(d.connections).some((c) => (c.a.panelId === id && c.a.edge !== FACE) || (c.b.panelId === id && c.b.edge !== FACE))) return false;
  return !Object.values(d.connections).some((c) => c.grown && c.a.panelId === id && !(c.offset > 0));
}

export function ExtrudeSection({ panelId }: { panelId: string }) {
  const t = useT();
  const d = useStore((s) => s.design);
  const ex = useStore((s) => s.extrude);
  const set = useStore((s) => s.set);
  // its button is *Add walls all around*, beside the part's title (GrowEntry); this is the preview's card
  if (!canExtrude(d, panelId) || !ex || ex.baseId !== panelId) return null;
  const mm = t('unit.mm');
  const p = d.panels[panelId];
  const n = panelEdges(withSeam(d, p)).filter((e) => segLength(e) >= MIN_EDGE && !isCurveKey(e.key)).length;
  // round bases (and rounded corners) get walls that bend round their curves
  const curved = panelEdges(p).some((e) => isCurveKey(e.key));
  const kinds = newTrayKinds(d, panelId);
  return (
    <div className="subsection extrude-card" data-testid="extrude-card">
      <h4>{t('tray.addAround')}</h4>
      <p className="note">{curved ? t('tray.extrudeHelpRound') : t('tray.extrudeHelp', { n })}</p>
      <NumField label={t('tray.height')} value={ex.height} unit={mm} min={5 + tOf(d, panelId)} max={1000} onCommit={(v) => set({ extrude: { ...ex, height: v } })} testId="extrude-height" />
      <FlatNote baseId={panelId} height={ex.height} />
      {/* the Workshop brief, milestone 2: what *Add walls* makes, said before it is pressed */}
      <div className="grow-summary" data-testid="extrude-summary">
        <p className="grow-result">
          <strong>{curved ? t('tray.allAroundRound', { h: fmtNum(ex.height, 1) }) : t(n === 1 ? 'tray.allAroundOne' : 'tray.allAround', { n, h: fmtNum(ex.height, 1) })}</strong>
        </p>
        <Gate f="tray.joints">
          <p className="note">{t('tray.joints', { wall: t(`conn.${kinds.wallKind}` as 'conn.fold'), corner: t(cornerKindKey(kinds.cornerKind)) })}</p>
        </Gate>
      </div>
      <div className="card-confirm" data-testid="extrude-card-bar">
        <button className="primary" onClick={extrudeGo} data-testid="extrude-card-go">
          <Icon name="check" size={16} /> {t('tray.addWallsGo')}
        </button>
        <button onClick={extrudeCancel} data-testid="extrude-card-cancel">
          {t('first.cancel')}
        </button>
      </div>
    </div>
  );
}

/** The tray part of its base's card. */
export function TraySection({ panelId, omitHeight = false }: { panelId: string; omitHeight?: boolean }) {
  const t = useT();
  const d = useStore((s) => s.design);
  const apply = useStore((s) => s.apply);
  const tray = trayOf(d, panelId);
  const quickWords = useMode() === 'quick';
  const workshop = shown(useFeature('rail.tools'));
  if (!tray || tray.baseId !== panelId) return null;
  const mm = t('unit.mm');
  const bm = matOf(d, panelId);
  // what the tray's joints are, not only what it was last given (milestone 135): one kind, or mixed. A fold the app cut
  // so the net fits its sheet (milestone 69) is still a fold here: the line under the list says it was cut, and why
  const toFit = (c: Connection) => !!(c.split && c.autoCut && !c.cut);
  const now = (walls: boolean) => {
    const n = new Map<ConnectionKind, number>();
    for (const c of Object.values(d.connections)) if (c.trayId === tray.id && !c.wing && c.kind !== 'closure' && (walls ? c.grown && c.a.panelId === tray.baseId : !c.grown)) {
      const k = toFit(c) ? 'fold' : c.kind;
      n.set(k, (n.get(k) ?? 0) + 1);
    }
    return [...n].sort((a, b) => b[1] - a[1]);
  };
  const cutToFit = Object.values(d.connections).filter((c) => c.trayId === tray.id && c.grown && toFit(c));
  const wallNow = now(true), cornerNow = now(false);
  // a kind the tray's joints have is always listed (an open carton's walls stand edge to edge)
  const wallKinds = [...new Set([...connectionsFor(bm, 90).filter((k) => k !== 'butt'), ...wallNow.map(([k]) => k)])];
  const cornerKinds = [...new Set([...cornerKindsOf(d, tray.id), ...cornerNow.map(([k]) => k)])];
  const short = shortEdges(d, tray);
  const open = tray.openEdges.filter((k) => panelEdges(d.panels[panelId]).some((e) => e.key === k));
  const wallSumKind = wallNow.length > 1 ? t('settings.mixedShort') : wallNow[0]?.[0] ? t(`conn.short.${wallNow[0][0]}` as 'conn.short.fold') : t(`conn.short.${tray.wallKind}` as 'conn.short.fold');
  const warning = (
    <>
      {short.length > 0 && <p className="note" data-testid="tray-short">{t('tray.short', { n: short.length })}</p>}
      {open.length > 0 && (
        <div className="tray-open" data-testid="tray-open">
          <p className="note">{t('tray.open', { n: open.length })}</p>
          {open.map((k) => (
            <button key={k} onClick={() => apply((x) => wallIt(x, tray.id, k))} data-testid={`wall-it-${k}`}>
              {t('tray.wallIt', { edge: edgeLabel(d, panelId, k, t) })}
            </button>
          ))}
        </div>
      )}
    </>
  );
  const modePrefix = workshop ? 'workshop' : 'quick';
  return (
    <Section
      id={`${modePrefix}.base.walls`}
      icon="finger"
      title={t('base.walls')}
      summary={wallSumKind}
      warning={short.length > 0 || open.length > 0 ? warning : undefined}
      className="subsection tray-card"
      testId="tray-card"
      headTestId="tray-head"
    >
      {!omitHeight && (
        <>
          {(() => {
            // the height as the design states it (milestone 93)
            const f = !tray.lidOf ? statedField(d, tray.id, 'h') : null;
            return f && f.label ? (
              <NumField label={t(f.label)} value={f.value} unit={mm} min={5} max={1000} onCommit={(v) => apply((x) => f.commit(x, v))} testId="tray-height" />
            ) : (
              <NumField label={t(quickWords ? 'insp.height' : 'tray.height')} value={tray.height} unit={mm} min={5 + bm.thickness} max={1000} onCommit={(v) => apply((x) => setTrayHeight(x, tray.id, v))} testId="tray-height" />
            );
          })()}
          <FlatNote baseId={panelId} height={tray.height} tray={tray} />
        </>
      )}
      <RoundCorners trayId={tray.id} />
      <Gate f="tray.joints">
      <TrayKindSelect tray={tray} which="wallKind" label={t('tray.wallJoint')} kinds={wallKinds} now={wallNow} testId="tray-wall-kind" />
      {cutToFit.length > 0 && (
        <p className="note" dir="auto" data-testid="tray-cut-to-fit">
          {t('tray.cutToFit', { n: cutToFit.length, joint: t(`conn.${cutToFit[0].kind}` as MsgKey) })}
        </p>
      )}
      <TrayKindSelect tray={tray} which="cornerKind" label={t('tray.cornerJoint')} kinds={cornerKinds} now={cornerNow} testId="tray-corner-kind" />
      {tray.slotCorners !== undefined && (
        <NumField label={t('tray.slotReach')} value={tray.slotCorners} unit={mm} min={Math.ceil(slotReachMin(d, panelId) * 10) / 10} max={100} onCommit={(v) => apply((x) => setSlotReach(x, tray.id, v))} testId="tray-slot-reach" />
      )}
      {tray.cornerKind === 'tabslot' && !tray.slotCorners && (
        <div className="field">
          <label htmlFor={`ttl-${tray.id}`}>{t('conn.tabLen')}</label>
          <select id={`ttl-${tray.id}`} value={tray.tabLen ?? 'flush'} onChange={(e) => apply((x) => setTrayKinds(x, tray.id, { tabLen: e.target.value as TabLock }))} data-testid="tray-tablen">
            {tabLocks(matOf(d, tray.baseId), tray.tabLen).map((o) => (
              <option key={o} value={o}>
                {t(`conn.tabLen.${o}`)}
              </option>
            ))}
          </select>
        </div>
      )}
      {tray.cornerKind === 'tabslot' && !tray.slotCorners && tray.tabLen === 'bolt' && (
        <p className="note" data-testid="tray-bolts">
          {t('tray.boltNote', { n: Object.values(d.connections).filter((c) => c.trayId === tray.id).reduce((n, c) => n + boltCount(c), 0) })}
        </p>
      )}
      {/* why the corners have no Fold: under the list it explains (in Quick build the list is hidden, and so is this),
          worded for whatever holds them (6 December 2026: "Glue one side" showed on corners with tabs and slots) */}
      {tray.wallKind === 'fold' && !cornerKinds.includes('fold') && <p className="note muted" data-testid="tray-crease-loop">{t('tray.creaseLoop')}</p>}
      <TrayShape tray={tray} />
      </Gate>
      <TrayCorners tray={tray} />
      <TrayEnds tray={tray} />
      <CartonBottom tray={tray} />
    </Section>
  );
}

/**
 * A plywood box's two numbers (the owner, 29 December 2026: Cuttle's hinge box has them): how wide its fingers and tabs
 * are, and the radius of the corners of its boards that stand free, where it has any.
 */
function TrayShape({ tray }: { tray: Tray }) {
  const t = useT();
  const d = useStore((s) => s.design);
  const apply = useStore((s) => s.apply);
  if (matOf(d, tray.baseId).kind !== 'plywood') return null;
  const own = Object.values(d.connections).filter((c) => c.trayId === tray.id && !c.wing);
  const tabbed = own.find((c) => c.kind === 'finger' || c.kind === 'tabslot');
  const max = tray.lidOf ? 0 : cornerRadiusMax(d, tray);
  const len = tabbed ? jointLength(d, tabbed) : 0;
  const now = tabbed ? len / (tabbed.kind === 'finger' ? fingerCountFor(tabbed, len, tOf(d, tray.baseId)) : 2 * (tabbed.tabs ?? autoTabs(len)) + 1) : 0;
  return (
    <>
      {tabbed && <TabWidthField label={t('tray.tabWidth')} value={tray.tabWidth} start={Math.max(4, now)} onChange={(v) => apply((x) => setTrayShape(x, tray.id, { tabWidth: v }))} testId="tray-tabwidth" />}
      {max > 0 && <NumField label={t('tray.cornerRadius')} value={Math.min(tray.cornerRadius ?? 0, max)} unit={t('unit.mm')} min={0} max={max} onCommit={(v) => apply((x) => setTrayShape(x, tray.id, { cornerRadius: v }))} testId="tray-radius" />}
    </>
  );
}

/**
 * One of a box's joint lists on its card (*Wall to base*, *Corners*): every kind its material allows, those the box's
 * construction does not take greyed with why under the list (tried on a copy, `trayKindWhy`), and after a choice what
 * it did: how many joints changed, and why the others did not (6 December 2026, the owner: "many times joints cannot
 * be changed globally and user doesn't get any feedback why the change didn't happen although the option is still
 * there").
 */
function TrayKindSelect({ tray, which, label, kinds, now, testId }: { tray: Tray; which: 'wallKind' | 'cornerKind'; label: string; kinds: ConnectionKind[]; now: [ConnectionKind, number][]; testId: string }) {
  const t = useT();
  const d = useStore((s) => s.design);
  const apply = useStore((s) => s.apply);
  const [result, setResult] = useState<{ design: Design; kind: ConnectionKind; n: number; total: number; kept: ConnectionKind[] } | null>(null);
  const whys = useKindWhys(d, kinds, (k) => trayKindWhy(d, tray.id, which, k), `tray|${tray.id}|${which}`);
  const value = now.length > 1 ? '' : (now[0]?.[0] ?? tray[which]);
  const name = (k: ConnectionKind) => t(which === 'cornerKind' ? cornerKindKey(k) : (`conn.${k}` as 'conn.fold'));
  const choose = (k: ConnectionKind) => {
    const before = useStore.getState().design;
    apply((x) => setTrayKinds(x, tray.id, { [which]: k }));
    const report = () => {
      const after = useStore.getState().design;
      const js = trayJoints(after, tray.id, which);
      setResult({ design: after, kind: k, n: js.filter((c) => c.kind === k).length, total: js.length, kept: [...new Set(js.filter((c) => c.kind !== k).map((c) => c.kind))] });
    };
    // refused (it would have broken the box): the edit's note says why, and this says what it did only once it is made
    if (refusedOn(before)) return setResult(null), whenKept(before, report);
    report();
  };
  return (
    <>
      <div className="field">
        <label htmlFor={testId}>{label}</label>
        <select id={testId} value={value} onChange={(e) => e.target.value && choose(e.target.value as ConnectionKind)} data-testid={testId}>
          {now.length > 1 && (
            <option value="" disabled>
              {t('settings.mixed', { mix: now.map(([k, c]) => `${c} ${t(which === 'cornerKind' ? cornerKindShort(k) : (`conn.short.${k}` as 'conn.short.fold'))}`).join(', ') })}
            </option>
          )}
          {kinds.map((k) => (
            <option key={k} value={k} disabled={!!whys[k]} data-testid={`${testId}-${k}`}>
              {name(k)}
            </option>
          ))}
        </select>
      </div>
      <KindWhyNote whys={whys} label={name} testId={`${testId}-why`} />
      {result && result.design === d && (
        <p className="note" data-testid={`${testId}-result`} data-changed={result.n} data-total={result.total}>
          {result.n === result.total
            ? t(result.n === 1 ? 'tray.kindAllOne' : 'tray.kindAll', { n: result.n, kind: name(result.kind) })
            : t('tray.kindSome', { n: result.n, total: result.total, kind: name(result.kind), kept: result.kept.map(name).join(', '), rest: result.total - result.n })}
        </p>
      )}
    </>
  );
}

/** How many of a tray's walls share its height (those that do not keep their own). */
function sharedWalls(d: Design, trayId: string): number {
  return Object.values(d.connections).filter((c) => c.trayId === trayId && c.grown && c.a.panelId === d.trays[trayId]?.baseId && d.panels[c.b.panelId] && !d.panels[c.b.panelId].customHeight).length;
}

/** On a tray wall's card: the tray's height is shared unless this wall keeps its own. */
export function TrayWallNote({ panelId }: { panelId: string }) {
  const t = useT();
  const d = useStore((s) => s.design);
  const apply = useStore((s) => s.apply);
  const c = parentConnection(d, panelId);
  const tray = c?.trayId ? d.trays[c.trayId] : undefined;
  const p = d.panels[panelId];
  if (!tray || !p) return null;
  return (
    <div className="tray-wall-note" data-testid="tray-wall">
      {/* the Workshop brief, milestone 3: a grouped effect named before the edit, right under the height it is about */}
      <p className="note" data-testid="group-effect">{p.customHeight ? t('tray.customHeight') : (sharedWalls(d, tray.id) === 1 ? t('tray.sharedHeightOne') : t('tray.sharedHeight', { n: sharedWalls(d, tray.id) }))}</p>
      <Gate f="tray.ownHeight">
      <label className="check">
        <input type="checkbox" checked={!!p.customHeight} onChange={(e) => apply((x) => setCustomHeight(x, panelId, e.target.checked))} data-testid="custom-height" />
        {t('tray.ownHeight')}
      </label>
      </Gate>
    </div>
  );
}

/** Fold-over (double wall) on a card or corrugated wall's top edge. */
export function FoldOverSection({ panelId }: { panelId: string }) {
  const t = useT();
  const d = useStore((s) => s.design);
  const apply = useStore((s) => s.apply);
  const p = d.panels[panelId];
  if (!p || matOf(d, panelId).kind === 'plywood' || !parentConnection(d, panelId)) return null;
  const f = p.foldOvers?.[0];
  const mm = t('unit.mm');
  if (!f)
    return canFoldOver(d, panelId, 'e2') ? (
      <div className="subsection" data-testid="fold-section">
        <h4>{t('fold.title')}</h4>
        <p className="note">{t('fold.help')}</p>
        <button onClick={() => apply((x) => void addFoldOver(x, panelId, 'e2'))} data-testid="fold-add">
          {t('fold.add')}
        </button>
      </div>
    ) : null;
  const dims = foldOverDims(d, p, f);
  const geom = allFoldOvers(d).find((x) => x.panelId === panelId);
  const flute = validate(d).some((i) => i.key === 'val.flute' && i.target.id === panelId);
  return (
    <div className="subsection" data-testid="fold-section">
      <h4>{t('fold.title')}</h4>
      <Segmented
        label={t('fold.depth')}
        value={f.depth === null ? 'full' : 'hem'}
        options={[
          { value: 'full', label: t('fold.full'), testId: 'fold-depth-full' },
          { value: 'hem', label: t('fold.hem'), testId: 'fold-depth-hem' },
        ]}
        onChange={(v) => apply((x) => updateFoldOver(x, panelId, f.id, { depth: v === 'full' ? null : Math.round(0.4 * p.h), ...(v === 'hem' ? { lock: 'glue' as const } : {}) }))}
      />
      {f.depth !== null && <NumField label={t('fold.hemDepth')} value={f.depth} unit={mm} min={5} max={p.h} onCommit={(v) => apply((x) => updateFoldOver(x, panelId, f.id, { depth: v }))} testId="fold-hem" />}
      <Segmented
        label={t('fold.lock')}
        value={f.lock}
        options={[
          { value: 'glue', label: t('fold.glue'), testId: 'fold-lock-glue' },
          { value: 'tabs', label: t('fold.tabs'), testId: 'fold-lock-tabs' },
        ]}
        onChange={(v) => apply((x) => updateFoldOver(x, panelId, f.id, { lock: v as 'glue' | 'tabs', ...(v === 'tabs' ? { depth: null } : {}) }))}
      />
      {f.lock === 'tabs' && (
        <>
          <Stepper label={t('fold.locks')} value={f.locks ?? geom?.g.tabs.length ?? 2} min={1} max={4} slider={false} onCommit={(v) => apply((x) => updateFoldOver(x, panelId, f.id, { locks: v }))} testId="fold-locks" />
          <NumField label={t('fold.lockDepth')} value={dims.lockDepth} unit={mm} min={2} max={60} onCommit={(v) => apply((x) => updateFoldOver(x, panelId, f.id, { lockDepth: v }))} testId="fold-lockdepth" />
        </>
      )}
      {flute && (
        <p className="warn-text" data-testid="fold-flute">
          {t('fold.flute')}
        </p>
      )}
      <button className="link" onClick={() => apply((x) => removeFoldOver(x, panelId, f.id))} data-testid="fold-remove">
        {t('fold.remove')}
      </button>
    </div>
  );
}

/**
 * Nets that lie flat (milestone 35): what the app changes so a tray's net lies
 * flat at this height, the tallest height that keeps it in one piece, and (on
 * the tray card) *Lower to …*, *Keep in one piece* and a choice per changed wall.
 */
export function FlatNote({ baseId, height, tray }: { baseId: string; height: number; tray?: Tray }) {
  const t = useT();
  const d = useStore((s) => s.design);
  const apply = useStore((s) => s.apply);
  const info = useMemo(() => trayFlatInfo(d, baseId, height), [d, baseId, height]);
  // Quick build: the app decides which wall gives way
  const pins = shown(useFeature('tray.keepWhole'));
  if (!info) return null;
  if (tray?.flat === 'off')
    return (
      <div className="flat-note" data-testid="flat-note">
        <p className="note" data-testid="flat-kept">{t('flat.kept')}</p>
        <button onClick={() => apply((x) => setTrayFlat(x, tray.id, 'auto'))} data-testid="flat-auto">
          {t('flat.auto')}
        </button>
      </div>
    );
  // on a tray: its own fixes; on the extrude ghost: the probe's
  const fixes: Record<string, TrayFix> = tray ? (tray.fixes ?? {}) : info.fixes;
  const label = (key: string) => {
    const w = tray ? trayWallOn(d, tray, key) : undefined;
    // before the walls exist (extruding): the wall on that edge of the base
    return w ? panelLabel(d, w, t) : edgeLabel(d, baseId, key, t);
  };
  const by = (f: TrayFix) => Object.keys(fixes).filter((k) => fixes[k] === f);
  const own = by('own'), hinge = by('hinge'), trim = by('trim');
  const changed = [...own, ...hinge];
  if (!own.length && !hinge.length && !trim.length && !(tray?.pin && Object.keys(tray.pin).length)) return null;
  const fh = info.flatHeight;
  const finite = Number.isFinite(fh) && fh < height;
  return (
    <div className="flat-note" data-testid="flat-note">
      {own.length > 0 && (
        <p className="note warn-text" data-testid="flat-own">
          {finite
            ? t(own.length > 1 ? 'flat.ownAboveN' : 'flat.ownAbove', { h: fmtNum(fh, 1), walls: own.map(label).join(', ') })
            : t('flat.own', { walls: own.map(label).join(', ') })}
        </p>
      )}
      {hinge.length > 0 && <p className="note" data-testid="flat-hinge">{t('flat.hinge', { walls: hinge.map(label).join(', ') })}</p>}
      {trim.length > 0 && <p className="note" data-testid="flat-trim">{t('flat.trim')}</p>}
      {tray && (
        <>
          {own.length > 0 && (
            <div className="card-actions">
              {finite && (
                <button onClick={() => apply((x) => setTrayHeight(x, tray.id, fh))} data-testid="flat-lower">
                  {t('flat.lower', { h: fmtNum(fh, 1) })}
                </button>
              )}
              <Gate f="tray.keepWhole">
                <button className="ghost" onClick={() => apply((x) => setTrayFlat(x, tray.id, 'off'))} data-testid="flat-keep">
                  {t('flat.keep')}
                </button>
              </Gate>
            </div>
          )}
          {pins && [...new Set([...changed, ...Object.keys(tray.pin ?? {})])].map((k) => (
            <div className="field" key={k}>
              <label htmlFor={`flat-pin-${k}`}>{t('flat.pin', { wall: label(k) })}</label>
              <select id={`flat-pin-${k}`} value={tray.pin?.[k] ?? ''} onChange={(e) => apply((x) => setTrayPin(x, tray.id, k, (e.target.value || null) as 'hinge' | 'own' | 'other' | null))} data-testid={`flat-pin-${k}`}>
                <option value="">{t('flat.pin.auto')}</option>
                <option value="hinge">{t('flat.pin.hinge')}</option>
                <option value="own">{t('flat.pin.own')}</option>
                <option value="other">{t('flat.pin.other')}</option>
              </select>
            </div>
          ))}
        </>
      )}
    </div>
  );
}

/**
 * *Round the corners* (milestone 138, REPORT.md C3): a box with straight corners gets a bend at each, its walls kept.
 * Offered while the base has a straight outside corner; greyed, with why, under a hinged or arched lid.
 */
function RoundCorners({ trayId }: { trayId: string }) {
  const t = useT();
  const d = useStore((s) => s.design);
  const tray = d.trays?.[trayId];
  const base = tray && d.panels[tray.baseId];
  if (!tray || !base || tray.lidOf || tray.base === 'open') return null;
  const s = base.sketch;
  const straight = s.kind !== 'poly' || (!s.round && s.pts.some((q) => !q.curve));
  if (!straight) return null;
  const lid = boxLid(d, trayId).kind;
  const why = lid === 'hinged' || lid === 'arched' ? t('tray.roundWhyLid') : null;
  const r = roundedMin(matOf(d, tray.baseId), tray.height);
  return (
    <div className="field">
      <button disabled={!!why} title={why ?? t('tray.roundCornersHelp', { r })} onClick={() => useStore.getState().apply((x) => void roundTrayCorners(x, trayId, r))} data-testid="tray-round-corners">
        {t('tray.roundCorners')}
      </button>
      {why && <p className="note">{why}</p>}
    </div>
  );
}
