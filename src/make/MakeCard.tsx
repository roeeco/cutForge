// Stage 2's card (milestones 126, 127; SHAPES_TO_DIELINES_PLAN.md §5): only to refine what
// one click made. The material (a change re-chooses every joint not set by hand), what was
// made, *Fold it*'s seams, pieces and faces around a curve, the problems with their fixes,
// and *Make again*.
import { useEffect, useMemo } from 'react';
import { useStore, useT } from '../store/store';
import type { MsgKey } from '../i18n';
import type { Design, MakeSpec } from '../model/types';
import { Segmented, NumField } from '../ui/NumField';
import { Section } from '../ui/Section';
import { Icon } from '../ui/icons';
import { buildPieces } from '../model/pieces';
import { canMake, facetCounts, facetsFor, LID_OPEN, madeWith, makeAsked, makeNow, matKey, polyOf, shapesChanged, useMake } from './run';
import { detach, LIP_FACE, lostCount, rechooseJoints, type MakeIssue } from '../model/reassemble';
import { switchLabel } from './ask';
import { MATERIALS } from '../model/materials';
import { StepsSection } from './Steps';
import { faceNames } from '../model/names';
import { kernelNow } from '../sculpt/kernel';
import { DEFAULT_FACETS } from '../sculpt/polyhedron';
import { askConfirm } from '../ui/AppDialog';
import { refsOf, setFacesOpen } from './faces';
import { madeLids, madeShutKey } from '../views/pose';
import { boardsOfFaces, issueFaces, whereWords } from './where';



/** The material's name as the top bar names it. */
function useMatName(): string {
  const t = useT();
  const m = useStore((s) => s.design.material);
  const b = MATERIALS.find((x) => x.id === m.id);
  return b ? t(b.nameKey as 'mat.ply3') : t('mat.customNamed', { mm: m.thickness });
}

/** Make it again with four faces fewer round each curve (the *Fewer faces* fix). */
function fewerFaces(d: Design, spec: MakeSpec) {
  const f = facetsFor(spec, d.material).set ?? Math.max(DEFAULT_FACETS.boards, ...facetCounts(d, spec));
  return void makeNow(spec.as, { facets: { ...(spec.facets ?? {}), [spec.as === 'fold' ? 'card' : 'boards']: Math.max(4, f - 4) } }, { play: false });
}
/** Above this many flaps to glue, the Make card says fewer sides would be easier (ONE_FRAME_PLAN.md U4). */
const MANY_FLAPS = 16;

/** The sides left open, each named (*Top*, *Front wall*) with its own **Close** (ONE_FRAME_PLAN.md U2). */
function OpenSides({ spec }: { spec: MakeSpec }) {
  const t = useT();
  const d = useStore((s) => s.design);
  const P = useMemo(() => polyOf(d, spec), [d.sculpt, d.material, spec]);
  const names = useMemo(() => (P ? faceNames(Object.values(P.faces).map((f) => ({ id: f.key, face: f.key, n: f.n }))) : null), [P]);
  const open = (spec.open ?? []).filter((k) => !LID_OPEN.includes(k));
  return (
    <ul className="make-open-list">
      {open.map((k) => (
        <li key={k} data-testid="make-open-side" data-face={k}>
          <span dir="auto">{names?.get(k)?.(t) ?? t('make.openSide')}</span>
          <button className="link" onClick={() => void makeNow(spec.as, { open: (spec.open ?? []).filter((x) => x !== k) }, { play: false })} data-testid="make-close-side">
            {t('make.closeSide')}
          </button>
        </li>
      ))}
    </ul>
  );
}

/** One problem and its fix buttons. */
function Problem({ issue, spec }: { issue: MakeIssue; spec: MakeSpec }) {
  const t = useT();
  const lang = useStore((s) => s.lang);
  const d = useStore((s) => s.design);
  const redo = (over: Partial<MakeSpec>) => void makeNow(spec.as, over, { play: false });
  const fewer = () => fewerFaces(d, spec);
  let text = '';
  // `label`: the button's words when they are not its key's alone (a switch of board said in it, a number)
  const fixes: { key: MsgKey; run: () => void; label?: string }[] = [];
  // Fold it from a board that does not fold says which board it switches to, and asks (U1, T3)
  const foldInstead = { key: 'make.fix.fold' as MsgKey, run: () => void makeAsked('fold', {}), label: t('make.fix.fold') + switchLabel(lang, 'fold', d.material) };
  if (issue.kind === 'empty') text = t('make.p.empty');
  else if (issue.kind === 'lid') {
    // U1, T8: a lid by a cut deeper than the shape is made with no lid; said, with a depth that fits
    text = t('make.p.lid', { max: issue.max });
    if (issue.fit >= 2) fixes.push({ key: 'make.fix.lidFit', run: () => redo({ lid: issue.fit }), label: t('make.fix.lidFit', { n: issue.fit }) });
    fixes.push({ key: 'make.fix.noLid', run: () => redo({ lid: undefined }) });
  } else if (issue.kind === 'noLast') {
    text = t('make.p.noLast');
    fixes.push(foldInstead);
  } else if (issue.kind === 'holeWall') text = t('make.p.holeWall', { n: issue.n });
  else if (issue.kind === 'lidFace') {
    // U3: a face made a lid that could not be is left open; said, with a way to leave it open on purpose
    text = t(issue.why === 'shape' ? 'make.p.lidShape' : 'make.p.lidHinge');
    fixes.push({ key: 'make.fix.lidOpen', run: () => (useStore.getState().apply((x) => void setFacesOpen(x as Design, refsOf(issue.face), true)), redo({})) });
  }
  else if (issue.kind === 'overlap') {
    text = t('make.p.overlap');
    fixes.push({ key: 'make.fix.cutThere', run: () => redo({ edges: { ...(spec.edges ?? {}), ...Object.fromEntries(issue.edges.map((e) => [e, 'cut' as const])) } }) });
  }
  else if (issue.kind === 'corner') {
    text = t('make.p.corner', { deg: Math.round(issue.dihedral) });
    if (d.material.kind === 'corrugated') fixes.push({ key: 'make.fix.glue', run: () => redo({ joints: { ...(spec.joints ?? {}), [issue.edge]: 'glue' } }) });
    fixes.push(foldInstead);
    fixes.push({ key: 'make.fix.fewer', run: fewer });
  } else if (issue.kind === 'unfold') {
    const u = issue.issue;
    if (u.kind === 'split') text = t(u.why === 'sheet' ? 'make.p.splitSheet' : u.why === 'fixed' ? 'make.p.splitFixed' : 'make.p.split', { n: u.n });
    else if (u.kind === 'faceTooBig') {
      text = t('make.p.faceTooBig');
      fixes.push({ key: 'make.fix.smaller', run: () => scaleShapes(0.8) });
    } else if (u.kind === 'flapDropped') {
      text = t('make.p.flap');
      fixes.push({ key: 'make.fix.tabs', run: () => redo({ joints: { ...(spec.joints ?? {}), [u.edge]: 'tabslot' } }) });
      fixes.push({ key: 'make.fix.cutNext', run: () => redo({ edges: { ...(spec.edges ?? {}), [u.edge]: 'fold' } }) });
    } else text = t('make.p.fixedFold');
  } else {
    const p = issue.issue;
    if (p.kind === 'tooMany') {
      text = t('make.p.tooMany', { n: p.n ?? 0 });
      fixes.push({ key: 'make.fix.fewer', run: fewer });
    } else if (p.kind === 'tiny' || p.kind === 'sliver') {
      text = t(p.kind === 'tiny' ? 'make.p.tiny' : 'make.p.sliver');
      fixes.push({ key: 'make.fix.fewer', run: fewer });
    } else if (p.kind === 'thick') {
      // E6: the folds of a thick sheet use the faces up: fewer, bigger faces, or boards
      text = t(p.n === 1 ? 'make.p.thick1' : 'make.p.thick', { n: p.n ?? 0, t: d.material.thickness });
      fixes.push({ key: 'make.fix.fewer', run: fewer });
    } else text = t('make.p.open');
  }
  // S6: where it is, in words and lit on the stage (the pointer on the row, or a tap on its *Show*, which stays)
  const boards = useMemo(() => boardsOfFaces(d, issueFaces(issue)), [d, issue]);
  const where = boards.length ? whereWords(d, boards, t) : '';
  const key = boards.join(' ');
  const pinned = useStore((s) => !!key && s.litPinned?.join(' ') === key);
  const lit = useStore((s) => !!key && (s.litParts ?? s.litPinned)?.join(' ') === key);
  const hover = (on: boolean) => key && useStore.getState().set({ litParts: on ? boards : null });
  const pin = () => useStore.getState().set({ litPinned: pinned ? null : boards, litParts: null });
  return (
    <li
      data-testid="make-problem"
      data-kind={issue.kind === 'unfold' || issue.kind === 'poly' ? issue.issue.kind : issue.kind}
      className={lit ? 'lit' : undefined}
      onPointerEnter={(e) => e.pointerType === 'mouse' && hover(true)}
      onPointerLeave={(e) => e.pointerType === 'mouse' && hover(false)}
    >
      <span dir="auto">{text}</span>
      {where && (
        <span className="make-where">
          <small dir="auto" data-testid="make-problem-where">
            {where}
          </small>
          <button className="link" aria-pressed={pinned} onClick={pin} data-testid="make-problem-show">
            {t(pinned ? 'where.hide' : 'where.show')}
          </button>
        </span>
      )}
      {fixes.length > 0 && (
        <span className="row-buttons">
          {fixes.map((f) => (
            <button key={f.key} className="link" onClick={f.run} data-testid={`make-fix-${f.key.split('.').pop()}`}>
              {f.label ?? t(f.key)}
            </button>
          ))}
        </span>
      )}
    </li>
  );
}

/** Scale every shape about the floor's middle (the fix for a face larger than the sheet). */
function scaleShapes(k: number) {
  const st = useStore.getState();
  const as = st.design.make?.as;
  st.apply((d) => {
    for (const s of Object.values(d.sculpt?.shapes ?? {})) {
      if (s.size) s.size = s.size.map((v) => v * k) as typeof s.size;
      s.at = s.at.map((v) => v * k) as typeof s.at;
      if (s.height !== undefined) s.height *= k;
      if (s.tube !== undefined) s.tube *= k;
      if (s.sketch) for (const p of Object.values(s.sketch.pts)) (p.x *= k), (p.y *= k);
    }
  });
  if (as) void makeNow(as, {}, { play: false });
}

export function MakeCard() {
  const t = useT();
  const lang = useStore((s) => s.lang);
  const d = useStore((s) => s.design);
  const spec = d.make;
  const made = useMake();
  const { busy, changed, changedFor } = made;
  // the last Make's issues, only while the design shows that Make
  const mine = !!spec && made.issuesFor === spec;
  const issues = mine ? made.issues : [];
  const lost = mine ? made.lost : null;
  // S6: a problem's boards stay lit until another Make, or the card goes
  useEffect(() => () => useStore.getState().set({ litParts: null, litPinned: null }), [spec]);
  const changedShape = shapesChanged(d);
  const matName = useMatName();
  // a change of material re-chooses every joint not set by hand (R6)
  const key = matKey(d);
  useEffect(() => {
    const st = useStore.getState();
    const dd = st.design;
    if (!dd.make || !kernelNow()) return;
    const was = madeWith.get(dd.id);
    if (was === undefined) return void madeWith.set(dd.id, key);
    if (was === key || !canMake(dd.make.as, dd.material)) return;
    const P = polyOf(dd, dd.make);
    if (!P) return;
    // the curves' automatic faces follow the material (milestone 188): other faces are made again, not re-chosen
    const made = new Set(dd.order.map((id) => dd.panels[id]?.src?.face).filter(Boolean));
    const now = Object.keys(P.faces).filter((f) => !(dd.make!.open ?? []).includes(f));
    if (now.length !== made.size || now.some((f) => !made.has(f))) {
      madeWith.set(dd.id, key);
      return void makeNow(dd.make.as, {}, { play: false });
    }
    let n = 0;
    st.apply((x) => void (n = rechooseJoints(x as Design, P)));
    madeWith.set(dd.id, key);
    useMake.setState({ changed: n, changedFor: useStore.getState().design });
  }, [key]);
  const pieces = useMemo(() => buildPieces(d).length, [d]);
  const counts = useMemo(() => (spec ? facetCounts(d, spec) : []), [d.sculpt, d.material, spec]);
  const curved = counts.length > 0;
  if (!spec) return null;
  // what a student does with it (U4): the flaps to glue, and the slit locks apart (they are pushed in, not glued)
  const nFlaps = Object.values(d.connections).filter((c) => c.kind === 'glue').length;
  const nLocks = Object.values(d.connections).filter((c) => c.kind === 'lock').length;
  const wrongMaterial = !canMake(spec.as, d.material);
  const redo = (over: Partial<MakeSpec>) => void makeNow(spec.as, over, { play: false });
  const problems = issues.filter((i) => !(i.kind === 'unfold' && i.issue.kind === 'split'));
  const splitIssues = issues.filter((i) => i.kind === 'unfold' && i.issue.kind === 'split');
  const openFaces = (spec.open ?? []).filter((k) => !LID_OPEN.includes(k));
  const manyFlaps = spec.as === 'fold' && curved && nFlaps + nLocks > MANY_FLAPS;
  const lidLip = !!spec.lid && spec.as === 'boards' && !!d.make?.lid;
  const hasSettingsContent = spec.as === 'fold' || curved || openFaces.length > 0 || true;
  const settingsBits: string[] = [];
  if (spec.as === 'fold') settingsBits.push(t(`make.seams.${spec.seams ?? 'auto'}` as MsgKey));
  if (spec.lid) settingsBits.push(t('make.lid'));
  if (openFaces.length > 0) settingsBits.push(t('sculpt.openSidesCount', { n: openFaces.length }));
  const settingsSummary = settingsBits.join(' · ') || undefined;
  return (
    <section data-testid="make-card">
      <div className="card-head">
        <h3>{t(spec.as === 'fold' ? 'make.foldedTitle' : 'make.boardsTitle')}</h3>
      </div>
      {changedShape && (
        // U1, T2: the shapes changed since this was made; the update is the card's first thing, never below the fold
        <div className="combine-box" data-testid="make-changed-shape">
          <p className="note">{t('make.shapeChanged')}</p>
          <button className="primary" onClick={() => void makeNow(spec.as, {})} data-testid="make-update">
            {t('make.update')}
          </button>
        </div>
      )}
      <button className="mat-pill" onClick={() => useStore.getState().set({ drawerOpen: true })} data-testid="make-material">
        <span className={`swatch ${d.material.kind}`} />
        <span className="mat-name">{matName}</span>
        <Icon name="chevDown" size={16} />
      </button>
      {changed !== null && changedFor === d && <p className="note" data-testid="make-changed">{t('make.changed', { n: changed })}</p>}
      {wrongMaterial && (
        <div className="combine-box" data-testid="make-wrong-material">
          <p className="note">{t(spec.as === 'fold' ? 'make.noFold' : 'make.noBoards')}</p>
          <button onClick={() => void makeAsked(spec.as === 'fold' ? 'boards' : 'fold', {})} data-testid="make-other-kind">
            {t(spec.as === 'fold' ? 'make.boards' : 'make.fold') + switchLabel(lang, spec.as === 'fold' ? 'boards' : 'fold', d.material)}
          </button>
        </div>
      )}
      <p className="note" data-testid="make-summary">
        {spec.as === 'fold' ? t('make.summaryFold', { pieces, flaps: nFlaps }) + (nLocks ? t('make.summaryLocks', { n: nLocks }) : '') : t('make.summaryBoards', { pieces })}
      </p>
      {manyFlaps && (
        <div className="combine-box" data-testid="make-many-flaps">
          <p className="note">{t('make.manyFlaps', { n: nFlaps + nLocks })}</p>
          <button onClick={() => fewerFaces(d, spec)} data-testid="make-fewer">
            {t('make.fix.fewer')}
          </button>
        </div>
      )}
      {spec.as === 'boards' && (
        <Segmented
          label={t('make.sizeAs')}
          value={d.sizeAs === 'inside' ? 'inside' : 'outside'}
          options={[
            { value: 'outside', label: t('size.as.outside'), testId: 'make-size-as-outside' },
            { value: 'inside', label: t('size.as.inside'), testId: 'make-size-as-inside' },
          ]}
          onChange={(v) => {
            useStore.getState().apply((x) => {
              if (v === 'inside') x.sizeAs = 'inside';
              else delete x.sizeAs;
            });
            redo({});
          }}
          testId="make-size-as"
        />
      )}
      <MadeLidPose />
      {busy && <p className="note">{t('make.working')}</p>}
      {/* how the net was split is said, not listed as a problem: it cuts and folds as it is */}
      {splitIssues.map((i, k) =>
        i.kind === 'unfold' && i.issue.kind === 'split' ? (
          <p key={k} className="note" data-testid="make-split">
            {t(i.issue.why === 'sheet' ? 'make.p.splitSheet' : i.issue.why === 'fixed' ? 'make.p.splitFixed' : 'make.p.split', { n: i.issue.n })}
          </p>
        ) : null,
      )}
      {problems.length > 0 && (
        <>
          <h4>{t('make.problems')}</h4>
          <ul className="make-problems">
            {problems.map((i, k) => (
              <Problem key={k} issue={i} spec={spec} />
            ))}
          </ul>
        </>
      )}
      {lost && (
        // milestone 129: what a remake could not keep, said once
        <p className="note warn" data-testid="make-lost">
          {t('make.lost', { n: lostCount(lost) })}
        </p>
      )}
      {/* milestone 131: the seams in the order they close */}
      <StepsSection />
      {!changedShape && (
        <button onClick={() => void makeNow(spec.as, {})} data-testid="make-again">
          {t('make.again')}
        </button>
      )}
      {hasSettingsContent && (
        <Section id="make.settings" icon="sliders" title={t('make.settings')} summary={settingsSummary} testId="make-settings-section">
          {spec.as === 'fold' && (
            <>
              <Segmented
                label={t('make.seams')}
                value={spec.seams ?? 'auto'}
                options={(['auto', 'glue', 'lock', 'tabslot'] as const).map((v) => ({ value: v, label: t(`make.seams.${v}`), testId: `make-seams-${v}` }))}
                onChange={(v) => redo({ seams: v === 'auto' ? undefined : (v as MakeSpec['seams']) })}
              />
              <Segmented
                label={t('make.pieces')}
                value={spec.prefer ?? 'pieces'}
                options={(['pieces', 'cuts'] as const).map((v) => ({ value: v, label: t(`make.prefer.${v}`), testId: `make-prefer-${v}` }))}
                onChange={(v) => redo({ prefer: v === 'pieces' ? undefined : 'cuts' })}
              />
            </>
          )}
          {curved && (
            <>
              <NumField
                label={t('make.facets')}
                value={facetsFor(spec, d.material).set ?? Math.max(...counts)}
                min={4}
                max={64}
                decimals={0}
                onCommit={(v) => redo({ facets: { ...(spec.facets ?? {}), [spec.as === 'fold' ? 'card' : 'boards']: Math.round(v) } })}
                testId="make-facets"
              />
              {facetsFor(spec, d.material).set === undefined ? (
                <p className="note" data-testid="make-facets-auto">{t('make.facetsAuto', { n: counts.join(', ') })}</p>
              ) : (
                <button
                  className="link"
                  onClick={() => {
                    const f = { ...(spec.facets ?? {}) };
                    delete f[spec.as === 'fold' ? 'card' : 'boards'];
                    redo({ facets: f });
                  }}
                  data-testid="make-facets-reset"
                >
                  {t('make.facetsReset')}
                </button>
              )}
            </>
          )}
          {/* milestone 130: openings and a lid by a cut */}
          {openFaces.length > 0 && (
            <div className="make-open" data-testid="make-open">
              <p className="note">{t('make.openFaces', { n: openFaces.length })}</p>
              {/* ONE_FRAME_PLAN.md U2: each open side by its name, with its own Close */}
              <OpenSides spec={spec} />
              <button className="link" onClick={() => redo({ open: (spec.open ?? []).filter((k) => LID_OPEN.includes(k)) })} data-testid="make-close-all">
                {t('make.closeAll')}
              </button>
            </div>
          )}
          <label className="check">
            <input type="checkbox" checked={!!spec.lid} onChange={(e) => redo({ lid: e.target.checked ? 20 : undefined })} data-testid="make-lid" /> {t('make.lid')}
          </label>
          {!!spec.lid && <NumField label={t('make.lidDepth')} value={spec.lid} unit={t('unit.mm')} min={2} onCommit={(v) => redo({ lid: v })} testId="make-lid-depth" />}
          {/* U3 item 5: on boards, a lip inside the walls locates the lid, unless it is too shallow for one */}
          {lidLip && (
            <p className="note" data-testid="make-lid-lip">
              {t(d.order.some((id) => d.panels[id]?.src?.face.startsWith(LIP_FACE)) ? 'make.lidLip' : 'make.lidNoLip')}
            </p>
          )}
        </Section>
      )}
      <Section id="make.detach" icon="split" title={t('make.detachTitle')} testId="make-detach-section">
        <p className="note">{t('make.detachNote')}</p>
        <button
          className="link"
          onClick={async () => {
            if (!(await askConfirm(t('make.detachAsk')))) return;
            useStore.getState().apply((x) => detach(x as Design));
          }}
          data-testid="make-detach"
        >
          {t('make.detach')}
        </button>
      </Section>
    </section>
  );
}

/** A made model's lids (ONE_FRAME_PLAN.md U3) are shown open, as a box's folded lid is: *Close* shows them shut (view only). */
function MadeLidPose() {
  const t = useT();
  const d = useStore((s) => s.design);
  const lidShut = useStore((s) => s.lidShut);
  const lids = useMemo(() => madeLids(d), [d]);
  if (!lids.length) return null;
  const shut = lids.every((x) => lidShut[madeShutKey(x.lid)]);
  return (
    <div className="field lid-pose">
      <span className="note">{t(shut ? 'lid.closed' : 'lid.shownOpen')}</span>
      <button className="pill" aria-pressed={shut} onClick={() => lids.forEach((x) => useStore.getState().setLidShut(madeShutKey(x.lid), !shut))} data-testid="made-lid-pose">
        {t(shut ? 'lid.open' : 'lid.close')}
      </button>
    </div>
  );
}
