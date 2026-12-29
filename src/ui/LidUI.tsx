// A box's *Lid* section (LIDS_LINES_PROJECTS_PLAN.md §4, §10.4; milestone 73),
// on the box's card and on its lid's card, in both modes: *None · Lifts off ·
// Hinged* as pictures (Workshop adds *Arched* and *Fixed*: a top joined to every
// wall, the box closed for good, 26 November). One that cannot be made here is greyed; tapping it says why. And a
// carton's *Bottom* as pictures, where its lists are hidden (Quick build).
import { useMemo, useState } from 'react';
import { refusedOn, useStore, useT, whenKept } from '../store/store';
import { setLidHasps, setTrayEnds } from '../model/ops';
import { HASP_HOLES } from '../model/lid';
import { matOf } from '../model/materials';
import { autoStyle, boxLid, HINGE_STYLES, hingeStyleOf, hingeStyleWhy, hingeWhyVars, locksWhy, boxOfPanel, capRimOf, lidParts, lidStyleWhy, lidWhy, lidWhyVars, LID_STYLES, setBoxLid, setCapRim, type BoxLid, type CapRim, type HingeStyle, type LidChoice, type LidStyle } from '../easy/lid';
import { Segmented } from './NumField';
import { Section } from './Section';
import { shown, useFeature } from '../easy/features';
import { PictureChoice, type PictureOption } from './Pictures';
import { fmtNum, type MsgKey } from '../i18n';
import type { Design, Tray } from '../model/types';
import { boxSize } from '../model/boxSize';
import { endSpec } from '../model/cartons';
import { applyBestLid, bestLid, hasBestLid } from '../easy/bestLid';

/** The help line under the *Lid* row: what the box's lid is. */
function lidHelp(lid: BoxLid, plywood: boolean, carton: boolean): MsgKey {
  if (lid.kind === 'liftoff') return lid.style === 'flat' ? 'lid.help.flat' : lid.style === 'dropin' ? 'lid.help.dropin' : 'lid.help.cap';
  if (lid.kind === 'hinged' && lid.chest) return 'lid.help.chest';
  if (lid.kind === 'hinged' && lid.ears) return 'lid.help.ears';
  if (lid.kind === 'hinged' && lid.pins) return 'lid.help.pins';
  if (lid.kind === 'hinged') return lid.living || plywood ? 'lid.help.living' : carton ? 'lid.help.carton' : 'lid.help.hinged';
  if (lid.kind === 'arched') return 'tray.archHelp';
  if (lid.kind === 'fixed') return lid.swings ? 'lid.help.ownPins' : 'lid.help.fixed';
  if (lid.kind === 'follow') return 'lid.help.follow';
  if (lid.kind === 'flaps') return 'lid.help.flaps';
  return 'lid.help.none';
}

export function LidSection({ panelId }: { panelId: string }) {
  const t = useT();
  const d = useStore((s) => s.design);
  const apply = useStore((s) => s.apply);
  const f = shown(useFeature('lid'));
  const adv = shown(useFeature('lid.advanced'));
  const workshop = shown(useFeature('rail.tools'));
  const [droppedState, setDroppedState] = useState<{ design: Design; n: number } | null>(null);
  const [failedState, setFailedState] = useState<{ design: Design; kind: LidChoice } | null>(null);
  // a lid that made the walls taller to keep the inside (6 December 2026: Hinged raised the box 40 → 43, unsaid)
  const [grew, setGrew] = useState<{ design: Design; by: number; h: number; inside: number } | null>(null);
  const [galleryOpen, setGalleryOpen] = useState(false);
  const dropped = droppedState?.design === d ? droppedState.n : 0;
  const failed = failedState?.design === d ? failedState.kind : null;
  const trayId = useMemo(() => boxOfPanel(d, panelId), [d, panelId]);
  const tray = trayId ? d.trays[trayId] : undefined;
  // closed second, at every level (the owner, 20 December 2026: a closed box was Workshop only, last)
  const choices: LidChoice[] = adv ? ['none', 'fixed', 'liftoff', 'hinged', 'arched'] : ['none', 'fixed', 'liftoff', 'hinged'];
  const whys = useMemo(() => (trayId ? Object.fromEntries(choices.map((c) => [c, lidWhy(d, trayId, c)])) : {}), [d, trayId, choices.length]) as Partial<Record<LidChoice, MsgKey | null>>;
  const shut = useStore((s) => (trayId ? !!s.lidShut[trayId] : false));
  const styleWhy = useMemo(() => (trayId ? Object.fromEntries(LID_STYLES.map((st) => [st, lidStyleWhy(d, trayId, st)])) : {}), [d, trayId]) as Partial<Record<LidStyle, MsgKey | null>>;
  const auto = trayId ? autoStyle(d, trayId) : 'cap';
  // the lid that fits this box best, whatever its outline (5 December 2026), and why
  const best = useMemo(() => (f && trayId ? bestLid(d, trayId) : null), [d, trayId, f]);
  if (!f || !tray) return null;
  const lid = boxLid(d, tray.id);
  const parts = lidParts(d, lid);
  const plywood = matOf(d, tray.baseId).kind === 'plywood';
  const carton = tray.base === 'open';
  const onLid = parts.includes(panelId);
  const pic = { none: 'none', liftoff: 'liftoff', hinged: 'hinged', arched: 'arched', fixed: 'fixed' } as const;
  const options: PictureOption<LidChoice | 'follow'>[] = choices.map((c) => ({
    value: c,
    label: t(`lid.kind.${c}`),
    pic: pic[c],
    testId: `lid-${c}`,
    why: whys[c] ? t(whys[c]!, trayId ? lidWhyVars(d, trayId, c) : undefined) : undefined,
  }));
  // a lid that follows the walls (5 December 2026): shown, not chosen here (it is grown off a wall's top, or made by Best fit)
  if (lid.kind === 'follow') options.push({ value: 'follow', label: t('lid.kind.follow'), pic: 'hinged', testId: 'lid-follow' });
  const value = lid.kind === 'flaps' || (lid.kind === 'fixed' && lid.swings) ? null : lid.kind;
  const choose = (c: LidChoice | 'follow') => {
    if (c === 'follow') return;
    let r = { ok: true, dropped: 0 };
    const before = useStore.getState().design;
    apply((x) => void (r = setBoxLid(x, tray.id, c)));
    const report = () => {
      const now = useStore.getState().design;
      setDroppedState(r.dropped > 0 ? { design: now, n: r.dropped } : null);
      const h0 = before.trays[tray.id]?.height, h1 = now.trays[tray.id]?.height;
      const inside = now.trays[tray.id] ? boxSize(now, tray.id, 'inside')?.h : undefined;
      setGrew(r.ok && h0 !== undefined && h1 !== undefined && inside !== undefined && Math.abs(h1 - h0) > 0.05 ? { design: now, by: h1 - h0, h: h1, inside } : null);
      // a lid that could not be made says so (milestone 138, REPORT.md I9: an arched lid changed nothing, silently)
      setFailedState(r.ok ? null : { design: now, kind: c });
    };
    // refused (it would have broken the box): said once it is made
    if (refusedOn(before)) return setDroppedState(null), setFailedState(null), whenKept(before, report);
    report();
  };
  const haveBest = !!best && hasBestLid(d, tray.id, best);
  const goBest = () => {
    if (!best) return;
    let ok = false;
    apply((x) => void (ok = applyBestLid(x, tray.id, best)));
    setDroppedState(null);
    setFailedState(null);
    setGrew(null);
    const now = boxLid(useStore.getState().design, tray.id);
    const lidId = now.kind === 'liftoff' ? now.top : now.kind === 'none' || now.kind === 'flaps' ? null : now.lid;
    // a lid that follows the walls is selected, as when it is grown: its card says how it closes
    if (ok && best.make === 'follow' && lidId) useStore.getState().select({ kind: 'panel', id: lidId });
  };
  const locks = locksWhy(d, tray.id);
  // a plywood hinged lid's hinge (pins, living or integrated), and why the others cannot be had
  const hinge = plywood && !carton ? hingeStyleOf(lid) : null;
  const hingeWhys = hinge ? (Object.fromEntries(HINGE_STYLES.map((h) => [h, hingeStyleWhy(d, tray.id, h)])) as Partial<Record<HingeStyle, MsgKey | null>>) : {};
  const flatTop = lid.kind === 'liftoff' && lid.style === 'flat' ? lid.top : null;
  const hasps = flatTop ? d.panels[flatTop]?.lidOf?.hasps : undefined;
  const top = lid.kind === 'liftoff' ? lid.top : lid.kind === 'hinged' || lid.kind === 'arched' || lid.kind === 'fixed' || lid.kind === 'follow' ? lid.lid : null;
  const lidSectionId = onLid ? 'workshop.lid.lid' : workshop ? 'workshop.base.lid' : 'quick.base.lid';
  const lidSummary = lid.kind === 'liftoff' ? `${t('lid.kind.liftoff')} · ${t(`lid.style.${lid.style}`)}` : t(lid.kind === 'fixed' && lid.swings ? 'lid.kind.hinged' : (`lid.kind.${lid.kind}` as MsgKey));
  const hasLidWarn = !!(failed && failed !== lid.kind) || !!(grew && grew.design === d) || dropped > 0;
  const lidWarning = hasLidWarn ? (
    <>
      {failed && failed !== lid.kind && (
        <p className="note warn" data-testid="lid-failed">
          {t(whys[failed] ?? (failed === 'arched' ? 'lid.why.arch' : 'lid.why.cannot'), lidWhyVars(d, tray.id, failed))}
        </p>
      )}
      {grew && grew.design === d && (
        <p className="note" role="status" data-testid="lid-grew">
          {t(grew.by > 0 ? 'lid.grew' : 'lid.shrank', { by: fmtNum(Math.abs(grew.by), 1), h: fmtNum(grew.h, 1), inside: fmtNum(grew.inside, 1) })}
        </p>
      )}
      {dropped > 0 && (
        <p className="note warn-text" data-testid="lid-dropped">
          {t(dropped === 1 ? 'lid.dropped1' : 'lid.dropped', { n: dropped })}
        </p>
      )}
    </>
  ) : undefined;
  return (
    <Section
      id={lidSectionId}
      defaultOpen={onLid}
      revealKey="lid"
      icon="closure"
      title={t('lid.title')}
      summary={lidSummary}
      warning={lidWarning}
      className="subsection lid-section"
      testId="lid-section"
      headTestId="lid-head"
      dataAttrs={{ 'data-lid': lid.kind }}
    >
      {onLid && <p className="note" data-testid="tray-is-lid">{t('tray.isLid')}</p>}
      {onLid ? (
        <>
          <button type="button" className="link" aria-expanded={galleryOpen} onClick={() => setGalleryOpen((v) => !v)} data-testid="lid-change-type">
            {t('tpl.changeKind')}: {lidSummary}
          </button>
          {galleryOpen && (
            <>
              <PictureChoice label={t('lid.title')} hideLabel value={value} options={options} onChange={choose} testId="lid-kind" />
              {best && (
                <div className="field lid-best" data-testid="lid-best" data-best={best.make === 'liftoff' ? best.style : best.make} data-have={haveBest}>
                  {haveBest ? (
                    <p className="note" data-testid="lid-best-have">
                      {t('lid.best.have')}
                    </p>
                  ) : (
                    <button className="pill" onClick={goBest} data-testid="lid-best-go">
                      {t('lid.best.go')}
                    </button>
                  )}
                </div>
              )}
            </>
          )}
        </>
      ) : (
        <>
          <PictureChoice label={t('lid.title')} hideLabel value={value} options={options} onChange={choose} testId="lid-kind" />
          {best && (
            // Best fit: picks among the lids above, adapted to this box (a lid that follows sloped, gabled or curved tops)
            <div className="field lid-best" data-testid="lid-best" data-best={best.make === 'liftoff' ? best.style : best.make} data-have={haveBest}>
              {haveBest ? (
                <p className="note" data-testid="lid-best-have">
                  {t('lid.best.have')}
                </p>
          ) : (
            <button className="pill" onClick={goBest} data-testid="lid-best-go">
              {t('lid.best.go')}
            </button>
          )}
          <p className="note" data-testid="lid-best-why">
            {haveBest ? '' : t('lid.best.makes', { what: t(best.what) }) + ' '}
            {t(best.why)}
          </p>
        </div>
      )}
        </>
      )}
      <p className="note" data-testid="lid-help">
        {t(lidHelp(lid, plywood, carton))}
      </p>
      {lid.kind === 'liftoff' && (
        // milestone 79: the kind of lid that lifts off, the one Automatic chooses first; one that cannot be made is greyed with why
        <PictureChoice
          label={t('lid.style')}
          value={lid.style}
          options={LID_STYLES.map((st) => ({ value: st, label: t(`lid.style.${st}`) + (st === auto ? ' ' + t('lid.style.auto') : ''), pic: st === 'cap' ? 'cap' : st === 'flat' ? 'flatLid' : 'dropinLid', testId: `lid-style-${st}`, why: styleWhy[st] ? t(styleWhy[st]!) : undefined }))}
          onChange={(st) => apply((x) => void setBoxLid(x, tray.id, 'liftoff', st))}
          testId="lid-style"
        />
      )}
      {hinge && (
        // the owner, 6 December 2026: a plywood hinged lid turns on a living hinge or on the integrated hinge (boxes.py's
        // IntegratedHingeBox); 11 December 2026: or on pins, the default; one that cannot be had is greyed with why
        <div className="field hinge-pick" data-testid="lid-hinge">
          <Segmented
            label={t('lid.hinge')}
            value={hinge}
            options={HINGE_STYLES.map((h) => ({ value: h, label: t(`lid.hinge.${h}`), testId: `lid-hinge-${h}`, disabled: h !== hinge && !!hingeWhys[h], title: h !== hinge && hingeWhys[h] ? t(hingeWhys[h]!, hingeWhyVars(d, tray.id)) : undefined }))}
            onChange={(h) => {
              let r = { ok: true, dropped: 0 };
              const before = useStore.getState().design;
              apply((x) => void (r = setBoxLid(x, tray.id, 'hinged', undefined, h as HingeStyle)));
              const report = () => {
                const now = useStore.getState().design;
                setDroppedState(r.dropped > 0 ? { design: now, n: r.dropped } : null);
                setFailedState(r.ok ? null : { design: now, kind: 'hinged' });
                setGrew(null);
              };
              if (refusedOn(before)) return setDroppedState(null), setFailedState(null), setGrew(null), whenKept(before, report);
              report();
            }}
          />
          {/* (a reason two of them share is said once) */}
          {HINGE_STYLES.filter((h, i) => h !== hinge && hingeWhys[h] && !HINGE_STYLES.slice(0, i).some((x) => x !== hinge && hingeWhys[x] === hingeWhys[h])).map((h) => (
            <p key={h} className="note" data-testid={`lid-hinge-why-${h}`}>
              {t(hingeWhys[h]!, hingeWhyVars(d, tray.id))}
            </p>
          ))}
        </div>
      )}
      {lid.kind === 'liftoff' && lid.style === 'cap' && adv && (
        <Segmented
          label={t('lid.rim')}
          value={capRimOf(d, tray.id) ?? 'shallow'}
          options={(['shallow', 'half', 'full'] as const).map((r) => ({ value: r, label: t(`lid.rim.${r}`), testId: `lid-rim-${r}` }))}
          onChange={(r) => apply((x) => setCapRim(x, tray.id, r as CapRim))}
        />
      )}
      {plywood && (lid.kind === 'liftoff' || lid.kind === 'hinged') && (
        // milestone 82: padlock hasps through a Flat lid; greyed with why elsewhere (on plywood only: on card and
        // corrugated it could never be used, 6 December 2026)
        <div className="field" data-testid="lid-locks">
          <Segmented
            label={t('lid.locks')}
            value={String(hasps?.n ?? 0)}
            options={['0', '1', '2', '3'].map((n) => ({ value: n, label: n === '0' ? t('lid.locks.none') : n, testId: `lid-locks-${n}`, disabled: !!locks }))}
            onChange={(v) => void (flatTop && apply((x) => setLidHasps(x, flatTop, v === '0' ? null : (Number(v) as 1 | 2 | 3))))}
          />
          {locks && <p className="note">{t(locks)}</p>}
          {hasps && adv && (
            <Segmented label={t('lid.hole')} value={String(hasps.hole)} options={HASP_HOLES.map((h) => ({ value: String(h), label: `${h} ${t('unit.mm')}`, testId: `lid-hole-${h}` }))} onChange={(v) => void (flatTop && apply((x) => setLidHasps(x, flatTop, hasps.n, Number(v))))} />
          )}
        </div>
      )}
      {(lid.kind === 'liftoff' || lid.kind === 'hinged' || lid.kind === 'arched' || (tray.top !== 'tuck' && !!endSpec(tray, 'top'))) && (
        // milestone 76: a lid of its own lies beside the box, a folded one is shown open; this shows it in place (view only)
        <div className="field lid-pose">
          <span className="note">{t(lid.kind === 'liftoff' ? (shut ? 'lid.on' : 'lid.beside') : shut ? 'lid.closed' : 'lid.shownOpen')}</span>
          <button className="pill" aria-pressed={shut} onClick={() => useStore.getState().setLidShut(tray.id, !shut)} data-testid="lid-pose">
            {t(lid.kind === 'liftoff' ? (shut ? 'lid.takeOff' : 'lid.putOn') : shut ? 'lid.open' : 'lid.close')}
          </button>
        </div>
      )}
      {top && !onLid && (
        <button className="link" onClick={() => useStore.getState().select({ kind: 'panel', id: top })} data-testid="lid-select">
          {t('lid.select')}
        </button>
      )}
    </Section>
  );
}

/** A carton's bottom as pictures (Quick build, where the *Base / Top / Bottom* lists are hidden). */
export function CartonBottom({ tray }: { tray: Tray }) {
  const t = useT();
  const apply = useStore((s) => s.apply);
  const lists = shown(useFeature('tray.ends'));
  const f = shown(useFeature('lid'));
  if (lists || !f || tray.base !== 'open') return null;
  return (
    <div className="subsection" data-testid="carton-bottom">
      <PictureChoice
        label={t('carton.bottom')}
        value={tray.bottom ?? null}
        options={[
          { value: 'snap', label: t('quick.bottom.snap'), pic: 'snap', testId: 'carton-bottom-snap' },
          { value: 'tuck', label: t('quick.bottom.tuck'), pic: 'tuck', testId: 'carton-bottom-tuck' },
          { value: 'seal', label: t('quick.bottom.seal'), pic: 'flaps', testId: 'carton-bottom-seal' },
        ]}
        onChange={(v) => apply((x) => setTrayEnds(x, tray.id, { bottom: v }))}
        testId="carton-bottom-kind"
      />
      {(tray.bottom === 'snap' || tray.bottom === 'snapBack') && <p className="note">{t('carton.snapHelp')}</p>}
    </div>
  );
}
