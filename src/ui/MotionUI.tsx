// *Make it move*: a board turns on a pin or slides along a slot on another, chosen from pictures that play it (the
// owner, 25 December 2026). A tile makes the movement where the board lies; if there are several boards it could move
// on, the next click on the stage says which. Its pin and its slot are then moved on the stage by their handles
// (src/views/motionStage.tsx) with Move, Turn and Size, and dragging the board tries it, so the card needs few controls.
import { useEffect, useState } from 'react';
import { boardSel, useStore, useT } from '../store/store';
import { justMade, makeMove, useMatePick, chooseMoveHost } from '../store/matePick';
import { shown, useFeature } from '../easy/features';
import type { Design, MaterialKind, MotionSpec } from '../model/types';
import type { FastenerKind } from '../model/motionTypes';
import { removeMotion } from '../model/motion';
import { changeMove, MOVE_KINDS, motionOf, motionsOn, movableOn, moveKindOf, setSlideLength, whyNotMovable, type MoveKind } from '../model/moving';
import { matOf } from '../model/materials';
import { netRoot } from '../model/place';
import { panelLabel } from '../model/names';
import { solve } from '../model/ops';
import type { MsgKey } from '../i18n';
import { NumField, Segmented } from './NumField';
import { Icon } from './icons';
import { PictureTiles } from './PictureTiles';
import { Section } from './Section';

/** A movement's picture: its frames side by side in one file, played while its tile is rested on (`src/dev/motionDesigns.ts`). */
export const moveShot = (board: MaterialKind, kind: MoveKind) => `motion/${board}/${kind}.webp`;

const Film = ({ board, kind, play }: { board: MaterialKind; kind: MoveKind; play?: boolean }) => (
  <span className={`joint-shot film${play ? ' play' : ''}`} style={{ backgroundImage: `url(${import.meta.env.BASE_URL}${moveShot(board, kind)})` }} aria-hidden />
);

const still = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Play; a movement just made plays once through. `byHand`: with a slider too, for one the stage's handles do not reach (it is tried there by dragging it). */
function PlayScrubber({ m, byHand }: { m: MotionSpec; byHand: boolean }) {
  const t = useT();
  const trial = useStore((s) => s.motionTrial);
  const setTrial = useStore((s) => s.setMotionTrial);
  const resetTrial = useStore((s) => s.resetMotionTrial);
  const [playing, setPlaying] = useState<false | 'on' | 'once'>(false);

  const round = m.kind === 'spin' && !m.limits;
  const [lo, hi] = m.kind === 'spin' ? (m.limits ?? [-180, 180]) : m.kind === 'swing' ? (m.limits ?? [-105, 105]) : m.travel;
  const val = trial[m.id] ?? 0;

  useEffect(() => {
    const fresh = justMade.id === m.id && !still();
    justMade.id = null;
    setPlaying(fresh ? 'once' : false);
  }, [m.id]);

  useEffect(() => {
    if (!playing) return;
    let raf = 0, last = performance.now(), dir = 1, gone = 0;
    let cur = useStore.getState().motionTrial[m.id] ?? 0;
    // once: there and back in a couple of seconds, however far it goes
    const all = round ? 360 : 2 * (hi - lo);
    const speed = playing === 'once' ? all / 2.4 : m.kind === 'slide' || m.kind === 'pinSlot' ? 40 : 90;
    const step = (now: number) => {
      const by = Math.min(0.05, (now - last) / 1000) * speed;
      last = now;
      cur += dir * by;
      gone += by;
      if (round) cur = cur > 180 ? cur - 360 : cur;
      else if (cur >= hi) [cur, dir] = [hi, -1];
      else if (cur <= lo) [cur, dir] = [lo, 1];
      if (playing === 'once' && gone >= all) {
        resetTrial();
        return setPlaying(false);
      }
      setTrial(m.id, Math.round(cur * 10) / 10);
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [playing, m.id, m.kind, lo, hi, round, setTrial, resetTrial]);

  // a hand on the stage takes over
  useEffect(() => {
    if (!playing) return;
    const stop = (e: PointerEvent) => (e.target as HTMLElement | null)?.tagName === 'CANVAS' && setPlaying(false);
    window.addEventListener('pointerdown', stop, true);
    return () => window.removeEventListener('pointerdown', stop, true);
  }, [playing]);

  return (
    <div className="part-actions motion-play">
      <button type="button" onClick={() => setPlaying(playing ? false : 'on')} aria-pressed={!!playing} data-testid="motion-play">
        <Icon name={playing ? 'pause' : 'play'} size={15} /> {t(playing ? 'motion.pause' : 'motion.play')}
      </button>
      {byHand && <input
        type="range"
        aria-label={t('motion.try')}
        min={lo}
        max={hi}
        step={1}
        value={val}
        onChange={(e) => {
          setPlaying(false);
          setTrial(m.id, Number(e.target.value));
        }}
        data-testid="motion-try"
      />}
      {val !== 0 && !playing && (
        <button type="button" className="link" onClick={resetTrial} data-testid="motion-reset">
          {t('motion.reset')}
        </button>
      )}
    </div>
  );
}

/** Is this board joined to others? */
const joinedUp = (d: Design, id: string) => Object.values(d.connections).some((c) => c.a.panelId === id || c.b.panelId === id);

export function MotionSection({ panelId, sectionId, closed = false }: { panelId: string; sectionId: string; closed?: boolean }) {
  const t = useT();
  const d = useStore((s) => s.design);
  const apply = useStore((s) => s.apply);
  const pick = useMatePick((s) => s.pick);
  const trialShown = shown(useFeature('motion.trial'));
  const authorShown = shown(useFeature('motion.author'));

  const p = d.panels[panelId];
  if (!p || p.mechHelper) return null;
  const m = motionOf(d, panelId);
  const carried = motionsOn(d, panelId);
  if (!authorShown && !(trialShown && m)) return null;

  const kind = m ? moveKindOf(m) : null;
  const board = matOf(d, panelId).kind;
  const hosts = m ? [] : movableOn(d, panelId);
  const why: MsgKey | null = m ? (netRoot(d, m.anchorId) === netRoot(d, m.moverId) ? 'motion.why.joined' : null) : hosts.length ? null : `motion.why.${whyNotMovable(d, panelId) ?? 'noBoard'}`;
  const asking = pick?.purpose === 'host' && pick.design === d.id && pick.first.panelId === panelId ? pick : null;

  // a box standing alone has nothing to move on: no row for it until there is another board (a lone board says why)
  if (!m && !carried.length && why === 'motion.why.noBoard' && joinedUp(d, panelId)) return null;

  const choose = (k: MoveKind) => {
    if (m) {
      useStore.getState().resetMotionTrial();
      let id: string | null = null;
      apply((x) => void (id = changeMove(x, m.id, k)?.id ?? null));
      justMade.id = id;
    } else if (hosts.length === 1) makeMove(hosts[0], panelId, k);
    else useMatePick.getState().startHost(panelId, k);
  };

  return (
    <Section
      id={sectionId}
      testId="motion-section"
      headTestId="motion-head"
      icon="turn"
      title={t('motion.title')}
      summary={m ? t(`motion.kind.${m.kind}`) : t('base.none')}
      // (open where there is something to do in it; closed on a whole box's card, as all its rows are)
      defaultOpen={!closed && (!!m || !why || carried.length > 0)}
    >
      {authorShown && (
        <PictureTiles
          tiles={MOVE_KINDS.map((k) => ({
            kind: k,
            name: t(`motion.kind.${k}`),
            shot: <Film board={board} kind={k} />,
            big: <Film board={board} kind={k} play />,
            words: { pro: t(`motion.pro.${k}`), con: t(`motion.con.${k}`) },
            why: why && t(why),
          }))}
          value={asking ? (asking.move ?? null) : kind}
          label={t('motion.title')}
          onChange={choose}
          tileId="motion-kind"
          testId="motion-kinds"
        />
      )}
      {authorShown && !m && why && (
        <p className="note" data-testid="motion-why">
          {t(why)}
        </p>
      )}
      {asking && (
        <div className="motion-hosts" data-testid="motion-hosts">
          <p className="note">{t('motion.pickHost')}</p>
          <div className="btn-grid">
            {(asking.hosts ?? []).map((id) => (
              <button key={id} type="button" onClick={() => chooseMoveHost(id)} data-testid={`motion-host-${id}`}>
                {panelLabel(d, id, t)}
              </button>
            ))}
          </div>
          <button type="button" className="link" onClick={() => useMatePick.getState().cancel()} data-testid="motion-host-cancel">
            {t('mate.cancel')}
          </button>
        </div>
      )}
      {m && (
        <div className="motion-card" data-testid={`motion-card-${m.id}`}>
          {trialShown && <PlayScrubber m={m} byHand={!kind || !authorShown} />}
          <p className="note" data-testid="motion-note">
            {t('motion.on', { board: panelLabel(d, m.anchorId, t) })} {authorShown && t(kind ? `motion.hint.${kind}` : 'motion.older')}
          </p>
          {authorShown && m.kind === 'slide' && kind && (
            <NumField label={t('motion.length')} value={Math.round((m.travel[1] - m.travel[0]) * 10) / 10} unit={t('unit.mm')} min={2} max={500} onCommit={(v) => apply((x) => setSlideLength(x, m.id, v))} testId="motion-length" />
          )}
          {authorShown && kind && (
            <Segmented
              label={t('motion.fastener')}
              value={m.fastener}
              options={[
                { value: 'self' as FastenerKind, label: t('motion.fastener.self'), testId: 'motion-fastener-self' },
                { value: 'splitPin' as FastenerKind, label: t('motion.fastener.splitPin'), testId: 'motion-fastener-splitPin' },
              ]}
              onChange={(v) =>
                apply((x) => {
                  const rec = x.motions?.[m.id];
                  if (!rec) return;
                  rec.fastener = v;
                  solve(x);
                })
              }
              testId="motion-fastener"
            />
          )}
          {authorShown && (
            <div className="part-actions">
              <button type="button" onClick={() => apply((x) => removeMotion(x, m.id))} data-testid="motion-remove">
                <Icon name="trash" size={15} /> {t('motion.remove')}
              </button>
            </div>
          )}
        </div>
      )}
      {carried.length > 0 && (
        <div className="btn-grid" data-testid="motion-carried">
          {carried.map((c) => (
            <button key={c.id} type="button" className="link" onClick={() => useStore.getState().select(boardSel(c.moverId))}>
              {t('motion.carried', { board: panelLabel(d, c.moverId, t) })}
            </button>
          ))}
        </div>
      )}
    </Section>
  );
}
