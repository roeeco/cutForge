// *Make it move* (mech_and_optimise plan M1): a board lying flat on another turns on a pin. The card offers the pivot
// with its fastener and holes before anything changes (Apply makes it in one edit, one Undo removes it), then shows
// *Test motion* (view only), what to buy, how it goes together, and under Details the pin, Move pin, Remove and
// Keep holes.
import { useEffect, useMemo, useState } from 'react';
import { useStore, useT } from '../store/store';
import { useMotionTrial } from '../store/motionTrial';
import { addPivot, detachMotion, movePivot, pivotCandidate, removeMotion, setPinDiameter, type NoPivot } from '../model/motionOps';
import { boreDiameter, motionsFor } from '../model/motion';
import { slideRange, sweepOf, swingRange } from '../model/motionChecks';
import { SPLIT_PIN } from '../model/mechanismFit';
import type { Hinge, Pivot, Slide, Swing } from '../model/motionTypes';
import { addHinge, hingeOffer, type HingeOffer, type NoHinge } from '../model/existingHinge';
import type { Design } from '../model/types';
import { panelLabel } from '../model/names';
import { NumField, Segmented } from './NumField';
import { addSlide, slideOffer, type NoSlide, type SlideOffer } from '../model/slide';
import { addMatchingGear, couplingsOf, linkGears, matchOffer, meshState, pivotOf, snapMesh, unlinkCoupling } from '../model/gears';
import { hostedOn } from '../model/place';
import { addRackFor, rackOffer } from '../model/rack';
import { Icon } from './icons';
import { fmtNum } from '../i18n';

/** Reasons that mean the board is simply not a moving part: no card at all. */
const QUIET: NoPivot['reason'][] = ['notPlaced', 'notFlat', 'guide', 'linked', 'hasMotion'];
/** Degrees a second while playing. */
const PLAY_SPEED = 90;

export function MotionSection({ panelId }: { panelId: string }) {
  const t = useT();
  const d = useStore((s) => s.design);
  const apply = useStore((s) => s.apply);
  const [offer, setOffer] = useState(false);
  // what the offer makes: a pin to spin on, or two pins in a slot to slide along (its way along or across the board under it)
  const [kind, setKind] = useState<'pivot' | 'slide'>('pivot');
  const [across, setAcross] = useState(false);
  const motions = motionsFor(d, panelId);
  // a hinge the design already has (a crease, a lid's pins) is offered before a new pin
  const hinge = useMemo(() => (motions.length ? null : hingeOffer(d, panelId)), [d, panelId, motions.length]);
  const cand = useMemo(() => (motions.length || hinge ? null : pivotCandidate(d, panelId)), [d, panelId, motions.length, hinge]);
  // a new board, or a motion made or undone: back to the plain button
  useEffect(() => setOffer(false), [panelId, motions.length]);
  const slide = useMemo(() => (offer && kind === 'slide' && cand ? slideOffer(d, panelId, { across }) : null), [d, panelId, offer, kind, across, cand]);
  if (motions.length) return <>{motions.map((m) => (m.kind === 'pivot' ? <PivotCard key={m.id} d={d} m={m} /> : m.kind === 'slide' ? <SlideCard key={m.id} d={d} m={m} /> : <SwingCard key={m.id} d={d} m={m} />))}</>;
  const name = (id: string) => panelLabel(d, id, t);
  if (hinge) return hinge.ok || !HINGE_QUIET.includes(hinge.reason) ? <HingeOfferCard d={d} offer={hinge} panelId={panelId} offer_={offer} setOffer={setOffer} /> : null;
  if (!cand || (!cand.ok && QUIET.includes(cand.reason))) return null;
  return (
    <div className="subsection motion" data-testid="motion-section">
      {offer && (
        <Segmented
          label={t('motion.kind')}
          value={kind}
          options={[
            { value: 'pivot', label: t('motion.kind.pivot'), testId: 'motion-kind-pivot' },
            { value: 'slide', label: t('motion.kind.slide'), testId: 'motion-kind-slide' },
          ]}
          onChange={(v) => setKind(v as 'pivot' | 'slide')}
        />
      )}
      {!offer ? (
        <button onClick={() => setOffer(true)} data-testid="motion-make">
          <Icon name="play" size={16} /> {t('motion.make')}
        </button>
      ) : kind === 'slide' && slide ? (
        <SlideOfferBody d={d} o={slide} panelId={panelId} across={across} setAcross={setAcross} cancel={() => setOffer(false)} />
      ) : cand.ok ? (
        <div className="motion-offer" data-testid="motion-offer">
          <strong>{t('motion.pivot')}</strong>
          <p className="note">{t('motion.pivotNote', { moving: name(cand.moving), fixed: name(cand.fixed) })}</p>
          <p dir="auto" data-testid="motion-pin">
            {t('motion.splitPin', { d: fmtNum(cand.plan.fastener.diameter) })}
          </p>
          <p className="note" dir="auto" data-testid="motion-holes">
            {t('motion.holes', { a: fmtNum(boreDiameter(cand.plan.fastener, false)), fixed: name(cand.fixed), b: fmtNum(boreDiameter(cand.plan.fastener, true)), moving: name(cand.moving) })}
          </p>
          {cand.plan.why !== 'thin' && <p className="note">{t('motion.sameSheetNote')}</p>}
          {(cand.reuse.fixed || cand.reuse.moving) && <p className="note">{t('motion.reuseNote')}</p>}
          <div className="row">
            <button className="primary" onClick={() => apply((x) => void addPivot(x, pivotCandidate(x, panelId) as Exclude<ReturnType<typeof pivotCandidate>, NoPivot>))} data-testid="motion-apply">
              {t('motion.apply')}
            </button>
            <button onClick={() => setOffer(false)} data-testid="motion-cancel">
              {t('motion.cancel')}
            </button>
          </div>
        </div>
      ) : (
        <div className="motion-offer" data-testid="motion-refused">
          <p className="note" role="status">
            {t(`motion.no.${cand.reason}` as 'motion.no.joined', { other: cand.other ? name(cand.other) : '' })}
          </p>
          <button onClick={() => setOffer(false)}>{t('motion.cancel')}</button>
        </div>
      )}
    </div>
  );
}

/**
 * A gear turning on its pin (M4): the gears it turns (Unlink), *Add matching gear* at the same speed or half, and the
 * other gears on its support it could mesh with (Link, or Snap and link when the spacing or the teeth are off).
 */
function GearSection({ d, m }: { d: Design; m: Pivot }) {
  const t = useT();
  const apply = useStore((s) => s.apply);
  const name = (id: string) => panelLabel(d, id, t);
  const links = couplingsOf(d, m.id).filter((c) => c.kind === 'mesh' || c.kind === 'crown');
  const gear = !!d.panels[m.moving]?.gear;
  const racks = couplingsOf(d, m.id).filter((c) => c.kind === 'rack');
  const rack = useMemo(() => (racks.length ? null : rackOffer(d, m.moving)), [d, m.moving, racks.length]);
  const linkedTo = new Set(links.map((c) => d.motions?.[c.a === m.id ? c.b : c.a]?.moving));
  const others = hostedOn(d, m.fixed).filter((id) => id !== m.moving && d.panels[id]?.gear && pivotOf(d, id) && !linkedTo.has(id));
  const same = matchOffer(d, m.moving, 1), half = matchOffer(d, m.moving, 0.5);
  return (
    <div className="gears" data-testid="gear-section">
      {links.map((c) => {
        const other = d.motions?.[c.a === m.id ? c.b : c.a]?.moving ?? '';
        const ratio = c.a === m.id ? c.ratio : 1 / c.ratio;
        return (
          <p key={c.id} dir="auto" data-testid="gear-link">
            {t('gear.turns', { b: name(other), r: fmtNum(Math.round(Math.abs(ratio) * 1000) / 1000) })}{' '}
            <button onClick={() => apply((x) => unlinkCoupling(x, c.id))} data-testid="gear-unlink">
              {t('gear.unlink')}
            </button>
          </p>
        );
      })}
      {racks.map((c) => (
        <p key={c.id} dir="auto" data-testid="rack-link">
          {t('rack.drives', { b: name(d.motions?.[c.b]?.moving ?? ''), mm: fmtNum(Math.round(Math.abs(c.ratio) * 360 * 10) / 10) })}{' '}
          <button onClick={() => apply((x) => unlinkCoupling(x, c.id))} data-testid="rack-unlink">
            {t('gear.unlink')}
          </button>
        </p>
      ))}
      {gear && (
        <div className="row">
          <button disabled={!same.ok} title={same.ok ? undefined : t(`gear.no.${same.reason}` as 'gear.no.noRoom')} onClick={() => apply((x) => void addMatchingGear(x, m.moving, 1))} data-testid="gear-add-same">
            {t('gear.addSame')}
          </button>
          <button disabled={!half.ok} title={half.ok ? undefined : t(`gear.no.${half.reason}` as 'gear.no.noRoom')} onClick={() => apply((x) => void addMatchingGear(x, m.moving, 0.5))} data-testid="gear-add-half">
            {t('gear.addHalf')}
          </button>
          {rack && (
            <button disabled={!rack.ok} title={rack.ok ? t('rack.offer', { mm: fmtNum(Math.round(rack.travel)) }) : t(`gear.no.${rack.reason}` as 'gear.no.noRoom')} onClick={() => apply((x) => void addRackFor(x, m.moving))} data-testid="gear-add-rack">
              {t('rack.add')}
            </button>
          )}
        </div>
      )}
      {gear &&
        others.map((id) => {
        const st = meshState(d, m.moving, id);
        return (
          <p key={id} dir="auto" data-testid={`gear-with-${id}`}>
            {st.ok ? (
              <button onClick={() => apply((x) => void linkGears(x, m.moving, id))} data-testid="gear-link-ok">
                {t('gear.link', { b: name(id) })}
              </button>
            ) : 'fixable' in st ? (
              <button
                onClick={() =>
                  apply((x) => {
                    if (snapMesh(x, m.moving, id)) linkGears(x, m.moving, id);
                  })
                }
                data-testid="gear-snap"
              >
                {t('gear.snap', { b: name(id), mm: fmtNum(Math.round(st.spacing * 100) / 100) })}
              </button>
            ) : (
              <span className="note">{t(`gear.no.${st.reason}` as 'gear.no.noRoom', { b: name(id) })}</span>
            )}
          </p>
        );
      })}
    </div>
  );
}

/** The slide on offer: two split pins in the moving board, the slot in the board under it, the travel; or why not. */
function SlideOfferBody({ d, o, panelId, across, setAcross, cancel }: { d: Design; o: SlideOffer | NoSlide; panelId: string; across: boolean; setAcross: (v: boolean) => void; cancel: () => void }) {
  const t = useT();
  const apply = useStore((s) => s.apply);
  const name = (id: string) => panelLabel(d, id, t);
  if (!o.ok)
    return (
      <div className="motion-offer" data-testid="motion-refused">
        <p className="note" role="status">
          {t(`motion.no.${o.reason}` as 'motion.no.joined', { other: o.other ? name(o.other) : '' })}
        </p>
        {!across && o.reason === 'noTravel' && (
          <button onClick={() => setAcross(true)} data-testid="slide-across">
            {t('motion.slideAcross')}
          </button>
        )}
        <button onClick={cancel}>{t('motion.cancel')}</button>
      </div>
    );
  return (
    <div className="motion-offer" data-testid="motion-offer">
      <strong>{t('motion.slide')}</strong>
      <p className="note">{t('motion.slideNote', { moving: name(o.moving), fixed: name(o.fixed) })}</p>
      <p dir="auto" data-testid="slide-travel">
        {t('motion.slideTravel', { mm: fmtNum(Math.round((o.back + o.fwd) * 10) / 10) })}
      </p>
      <p className="note" dir="auto" data-testid="motion-holes">
        {o.slot
          ? t('motion.slideOwnSlot', { fixed: name(o.fixed), a: fmtNum(boreDiameter(o.plan.fastener, false)), moving: name(o.moving) })
          : t('motion.slideHoles', { w: fmtNum(boreDiameter(o.plan.fastener, true)), fixed: name(o.fixed), a: fmtNum(boreDiameter(o.plan.fastener, false)), moving: name(o.moving), s: fmtNum(o.spacing) })}
      </p>
      {!o.slot && (
        <button onClick={() => setAcross(!across)} aria-pressed={across} data-testid="slide-across">
          {t('motion.slideAcross')}
        </button>
      )}
      <div className="row">
        <button className="primary" onClick={() => apply((x) => { const n = slideOffer(x, panelId, { across }); if (n.ok) addSlide(x, n); })} data-testid="motion-apply">
          {t('motion.apply')}
        </button>
        <button onClick={cancel} data-testid="motion-cancel">
          {t('motion.cancel')}
        </button>
      </div>
    </div>
  );
}

/**
 * A board sliding on two pins in a slot (M3): Test motion along its travel in mm (view only), where it stops and
 * why, the pins to buy, how it goes together, and Remove (the pins' holes and its own slot go).
 */
function SlideCard({ d, m }: { d: Design; m: Slide }) {
  const t = useT();
  const apply = useStore((s) => s.apply);
  const trial = useMotionTrial((s) => s.trial);
  const { setTrial } = useMotionTrial.getState();
  const name = (id: string) => panelLabel(d, id, t);
  const r = useMemo(() => slideRange(d, m), [d, m]);
  const value = trial?.motion === m.id && trial.design === d.id ? trial.value : 0;
  const set = (v: number) => setTrial({ design: d.id, motion: m.id, value: Math.max(-r.back, Math.min(r.fwd, Math.round(v * 10) / 10)) });
  const mm = t('unit.mm');
  const short = r.fwd < m.axis.fwd - 0.01 || r.back < m.axis.back - 0.01;
  return (
    <div className="subsection motion" data-testid="motion-section">
      <strong>{t('motion.slides', { moving: name(m.moving), fixed: name(m.fixed) })}</strong>
      <label className="motion-test">
        <span>{t('motion.test')}</span>
        <input
          type="range"
          min={-r.back}
          max={r.fwd}
          step={0.5}
          value={value}
          onChange={(e) => set(Number(e.target.value))}
          onKeyDown={(e) => e.key === 'Escape' && setTrial(null)}
          aria-valuetext={`${fmtNum(value)} ${mm}`}
          data-testid="motion-scrub"
        />
        <span dir="ltr" data-testid="motion-angle">
          {fmtNum(value)} {mm}
        </span>
      </label>
      <div className="row">
        <button onClick={() => setTrial(null)} disabled={!value} data-testid="motion-reset">
          {t('motion.reset')}
        </button>
      </div>
      <p className="note" role="status" data-testid="motion-clearance" data-status={r.fwd < 0.5 && r.back < 0.5 && r.hit ? 'blocked' : r.unverified ? 'unverified' : short ? 'range' : 'clear'}>
        {r.fwd < 0.5 && r.back < 0.5 && r.hit
          ? t('motion.swingStuck', { a: name(r.hit.mover), b: name(r.hit.obstacle) })
          : r.unverified
            ? t('motion.unverified')
            : short && r.hit
              ? t('motion.slideBlocked', { back: fmtNum(r.back), fwd: fmtNum(r.fwd), a: name(r.hit.mover), b: name(r.hit.obstacle) })
              : t('motion.slideStops', { back: fmtNum(r.back), fwd: fmtNum(r.fwd) })}
      </p>
      <p dir="auto" data-testid="motion-hardware">
        {t('motion.swingHardware', { n: m.axis.pins.length, d: fmtNum(m.pin.diameter), l: fmtNum(m.pin.length) })}
      </p>
      <p className="note">{t('motion.slideHowTo')}</p>
      <div className="row">
        <button onClick={() => apply((x) => removeMotion(x, m.id))} data-testid="motion-remove">
          <Icon name="trash" size={16} /> {t('motion.remove')}
        </button>
      </div>
    </div>
  );
}

const HINGE_QUIET: NoHinge['reason'][] = ['hasMotion', 'linked', 'guide'];

/** *Make it move* on a crease or a pinned lid: the hinge is already there, so the offer says so and Apply makes the record only. */
function HingeOfferCard({ d, offer, panelId, offer_, setOffer }: { d: Design; offer: HingeOffer | NoHinge; panelId: string; offer_: boolean; setOffer: (v: boolean) => void }) {
  const t = useT();
  const apply = useStore((s) => s.apply);
  const name = (id: string) => panelLabel(d, id, t);
  return (
    <div className="subsection motion" data-testid="motion-section">
      {!offer_ ? (
        <button onClick={() => setOffer(true)} data-testid="motion-make">
          <Icon name="play" size={16} /> {t('motion.make')}
        </button>
      ) : offer.ok ? (
        <div className="motion-offer" data-testid="motion-offer">
          <strong>{t(offer.via === 'crease' ? 'motion.crease' : 'motion.pinLid')}</strong>
          <p className="note">{t(offer.via === 'crease' ? 'motion.creaseNote' : 'motion.pinLidNote', { moving: name(offer.moving), fixed: name(offer.fixed) })}</p>
          <div className="row">
            <button className="primary" onClick={() => apply((x) => { const o = hingeOffer(x, panelId); if (o?.ok) addHinge(x, o); })} data-testid="motion-apply">
              {t('motion.apply')}
            </button>
            <button onClick={() => setOffer(false)} data-testid="motion-cancel">
              {t('motion.cancel')}
            </button>
          </div>
        </div>
      ) : (
        <div className="motion-offer" data-testid="motion-refused">
          <p className="note" role="status">
            {t(`motion.no.${offer.reason}` as 'motion.no.joined', { other: offer.other ? name(offer.other) : '' })}
          </p>
          <button onClick={() => setOffer(false)}>{t('motion.cancel')}</button>
        </div>
      )}
    </div>
  );
}

function PivotCard({ d, m }: { d: Design; m: Pivot }) {
  const t = useT();
  const apply = useStore((s) => s.apply);
  const trial = useMotionTrial((s) => s.trial);
  const playing = useMotionTrial((s) => s.playing);
  const { setTrial, setPlaying } = useMotionTrial.getState();
  const value = trial?.motion === m.id && trial.design === d.id ? trial.value : 0;
  const name = (id: string) => panelLabel(d, id, t);
  const sweep = useMemo(() => sweepOf(d, m), [d, m]);
  // a pinion driving a rack turns only as far as the rack travels (both ways from rest)
  const rackLim = useMemo(() => {
    const c = Object.values(d.couplings ?? {}).find((k) => k.kind === 'rack' && k.a === m.id);
    const sl = c && d.motions?.[c.b];
    if (!c || !sl || sl.kind !== 'slide') return null;
    const r = slideRange(d, sl);
    const a = -r.back / c.ratio, b = r.fwd / c.ratio;
    return { lo: Math.ceil(Math.min(a, b)), hi: Math.floor(Math.max(a, b)) };
  }, [d, m]);
  const set = (v: number) => setTrial({ design: d.id, motion: m.id, value: rackLim ? Math.max(rackLim.lo, Math.min(rackLim.hi, Math.round(v * 10) / 10)) : ((Math.round(v * 10) / 10) % 360 + 360) % 360 });
  useEffect(() => {
    if (!playing || trial?.motion !== m.id) return;
    let raf = 0, last = performance.now();
    const step = (now: number) => {
      const cur = useMotionTrial.getState().trial;
      if (!cur || !useMotionTrial.getState().playing) return;
      setTrial({ ...cur, value: (cur.value + ((now - last) / 1000) * PLAY_SPEED) % 360 });
      last = now;
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [playing, trial?.motion, m.id, setTrial]);
  const deg = t('unit.deg'), mm = t('unit.mm');
  return (
    <div className="subsection motion" data-testid="motion-section">
      <strong>{t('motion.spins', { moving: name(m.moving), fixed: name(m.fixed) })}</strong>
      <label className="motion-test">
        <span>{t('motion.test')}</span>
        <input
          type="range"
          min={rackLim ? rackLim.lo : 0}
          max={rackLim ? rackLim.hi : 360}
          step={1}
          value={value}
          onChange={(e) => set(Number(e.target.value))}
          onKeyDown={(e) => e.key === 'Escape' && setTrial(null)}
          aria-valuetext={`${fmtNum(Math.round(value))}${deg}`}
          data-testid="motion-scrub"
        />
        <span dir="ltr" data-testid="motion-angle">
          {fmtNum(Math.round(value))}
          {deg}
        </span>
      </label>
      <div className="row">
        <button
          disabled={!!rackLim}
          onClick={() => {
            if (!playing && trial?.motion !== m.id) set(0.001);
            setPlaying(!playing);
          }}
          aria-pressed={playing}
          data-testid="motion-play"
        >
          <Icon name={playing ? 'pause' : 'play'} size={16} /> {t(playing ? 'motion.pause' : 'motion.play')}
        </button>
        <button onClick={() => setTrial(null)} disabled={!value && !playing} data-testid="motion-reset">
          {t('motion.reset')}
        </button>
      </div>
      <p className="note" role="status" data-testid="motion-clearance" data-status={sweep.status}>
        {sweep.status === 'clear'
          ? t('motion.clear', { mm: fmtNum(Math.max(0.1, Math.round(sweep.resolution * 10) / 10)) })
          : sweep.status === 'blocked'
            ? t('motion.blocked', { a: name(sweep.mover), b: name(sweep.obstacle), deg: fmtNum(Math.round(sweep.from)) })
            : t('motion.unverified')}
      </p>
      <p dir="auto" data-testid="motion-hardware">
        {t('motion.hardware', { d: fmtNum(m.pin.diameter) })}
      </p>
      <p className="note">{t('motion.howTo', { moving: name(m.moving) })}</p>
      {(d.panels[m.moving]?.gear || d.panels[m.moving]?.crown) && <GearSection d={d} m={m} />}
      <details data-testid="motion-details">
        <summary>{t('motion.details')}</summary>
        <NumField label={t('motion.pinD')} value={m.pin.diameter} unit={mm} min={SPLIT_PIN.min} max={SPLIT_PIN.max} decimals={1} onCommit={(v) => apply((x) => setPinDiameter(x, m.id, v))} testId="motion-pin-d" />
        <p className="note" dir="auto">
          {t('motion.holes', { a: fmtNum(boreDiameter(m.pin, false)), fixed: name(m.fixed), b: fmtNum(boreDiameter(m.pin, true)), moving: name(m.moving) })}
        </p>
        <NumField label={t('motion.pinX')} value={m.axis.fixedRef.at.x} unit={mm} decimals={1} onCommit={(v) => apply((x) => void movePivot(x, m.id, { x: v, y: m.axis.fixedRef.at.y }))} testId="motion-pin-x" />
        <NumField label={t('motion.pinY')} value={m.axis.fixedRef.at.y} unit={mm} decimals={1} onCommit={(v) => apply((x) => void movePivot(x, m.id, { x: m.axis.fixedRef.at.x, y: v }))} testId="motion-pin-y" />
        <div className="row">
          <button onClick={() => apply((x) => removeMotion(x, m.id))} data-testid="motion-remove">
            <Icon name="trash" size={16} /> {t('motion.remove')}
          </button>
          <button onClick={() => apply((x) => detachMotion(x, m.id))} title={t('motion.detachNote')} data-testid="motion-detach">
            {t('motion.detach')}
          </button>
        </div>
      </details>
    </div>
  );
}

/**
 * A board swinging on an edge hinge (M2): Test motion between the angles the sweep found clear each way (view only),
 * what blocks it past them, the pins to buy, how it goes together, and Remove (the knuckles go; the boards stay lined
 * up, as *Align only*).
 */
function SwingCard({ d, m }: { d: Design; m: Swing | Hinge }) {
  const t = useT();
  const apply = useStore((s) => s.apply);
  const trial = useMotionTrial((s) => s.trial);
  const { setTrial } = useMotionTrial.getState();
  const name = (id: string) => panelLabel(d, id, t);
  const r = useMemo(() => swingRange(d, m), [d, m]);
  const free = m.kind === 'swing' && r.fwd >= 360 && r.back >= 360;
  // a hinge the design has: its own range (a crease's two faces, a lid's stop), never more than a turn in all
  const lo = m.kind === 'hinge' ? -r.back : -Math.min(r.back, 180), hi = m.kind === 'hinge' ? r.fwd : free ? 180 : Math.min(r.fwd, 360 - Math.min(r.back, 180));
  const value = trial?.motion === m.id && trial.design === d.id ? trial.value : 0;
  const set = (v: number) => setTrial({ design: d.id, motion: m.id, value: Math.max(lo, Math.min(hi, Math.round(v * 10) / 10)) });
  const pins = m.kind === 'swing' ? new Set(m.knuckles.map((k) => k.group)).size : 0;
  const via = m.kind === 'hinge' ? m.axis.via : null;
  const deg = t('unit.deg');
  // from −back (0 when it cannot go back at all)
  const backTxt = Math.round(Math.min(r.back, 360)) ? `−${fmtNum(Math.round(Math.min(r.back, 360)))}` : fmtNum(0);
  return (
    <div className="subsection motion" data-testid="motion-section">
      <strong>{t(via === 'crease' ? 'motion.creaseSwings' : via === 'pinLid' ? 'motion.lidSwings' : 'motion.swings', { moving: name(m.moving), fixed: name(m.fixed) })}</strong>
      <label className="motion-test">
        <span>{t('motion.test')}</span>
        <input
          type="range"
          min={lo}
          max={hi}
          step={1}
          value={value}
          onChange={(e) => set(Number(e.target.value))}
          onKeyDown={(e) => e.key === 'Escape' && setTrial(null)}
          aria-valuetext={`${fmtNum(Math.round(value))}${deg}`}
          data-testid="motion-scrub"
        />
        <span dir="ltr" data-testid="motion-angle">
          {fmtNum(Math.round(value))}
          {deg}
        </span>
      </label>
      <div className="row">
        <button onClick={() => setTrial(null)} disabled={!value} data-testid="motion-reset">
          {t('motion.reset')}
        </button>
      </div>
      <p className="note" role="status" data-testid="motion-clearance" data-status={free ? 'clear' : r.fwd < 1 && r.back < 1 ? 'blocked' : r.unverified ? 'unverified' : 'range'}>
        {free
          ? t('motion.swingFree')
          : r.fwd < 1 && r.back < 1 && r.hit
            ? t('motion.swingStuck', { a: name(r.hit.mover), b: name(r.hit.obstacle) })
            : r.unverified
              ? t('motion.unverified')
              : t(r.hit ? 'motion.swingRange' : 'motion.hingeRange', { fwd: fmtNum(Math.round(Math.min(r.fwd, 360))), back: backTxt, a: name(r.hit?.mover ?? m.moving), b: name(r.hit?.obstacle ?? m.fixed) })}
      </p>
      <p dir="auto" data-testid="motion-hardware">
        {m.kind === 'swing' ? t(pins === 1 ? 'motion.swingHardware.one' : 'motion.swingHardware', { n: pins, d: fmtNum(m.pin.diameter), l: fmtNum(m.pin.length) }) : t(via === 'crease' ? 'motion.creaseHardware' : 'motion.pinLidHardware')}
      </p>
      <p className="note">{t(via === 'crease' ? 'motion.creaseHowTo' : via === 'pinLid' ? 'motion.pinLidHowTo' : 'motion.swingHowTo')}</p>
      <div className="row">
        <button onClick={() => apply((x) => removeMotion(x, m.id))} data-testid="motion-remove">
          <Icon name="trash" size={16} /> {t('motion.remove')}
        </button>
      </div>
    </div>
  );
}
