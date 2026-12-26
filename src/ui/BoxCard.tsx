// The whole box's card in Workshop (CASCADING_WORKSHOP_PLAN.md §3): its name, its *Spaces*, the way back to it from the
// card of one of its boards, and the design's boxes as rows when nothing is selected.
import { useMemo, useState } from 'react';
import { useStore, useT } from '../store/store';
import type { Design } from '../model/types';
import { boxesIn, boxHome } from '../easy/wholeBox';
import { compartments, type Compartment } from '../easy/objects';
import { boxSize } from '../model/boxSize';
import { missionById } from '../easy/missions';
import { canSplit, splitSpace, type SplitDir } from '../easy/spaces';
import { fmtNum } from '../i18n';
import { placedWhere } from './PlacedUI';
import { Section } from './Section';
import { Icon } from './icons';

type T = ReturnType<typeof useT>;

/** A box's name: the design's (or its mission's), when it is the only box in it; otherwise *Box*, numbered when there are several. */
export function boxName(d: Design, base: string, t: T): string {
  const all = boxesIn(d), ms = d.mission && missionById(d.mission.id);
  if (all.length < 2) return d.name.trim() || (ms ? t(ms.title) : t('box.one'));
  return t('box.n', { n: all.indexOf(base) + 1 });
}

/** Above a board's name on its card: the box it is part of, a press away. */
export function BoxCrumb({ panelId }: { panelId: string }) {
  const t = useT();
  const d = useStore((s) => s.design);
  const base = boxHome(d, panelId);
  if (!base) return null;
  // (a board placed on one of its faces says which)
  const where = placedWhere(d, panelId, t);
  return (
    <p className="kicker box-crumb">
      <button className="link" onClick={() => useStore.getState().select({ kind: 'panel', id: base })} title={t('box.back')} data-testid="box-link">
        <bdi>{boxName(d, base, t)}</bdi>
      </button>
      <Icon name="chevRight" size={12} />
      {where && <span data-testid="panel-kicker">{where}</span>}
    </p>
  );
}

const area = (k: Compartment) => (k.x1 - k.x0) * (k.y1 - k.y0);

/** The box's *Spaces*: how many there are, one more by splitting the largest, or rows and columns on the stage. */
export function SpacesSection({ baseId }: { baseId: string }) {
  const t = useT();
  const d = useStore((s) => s.design);
  const [refused, setRefused] = useState<Design | null>(null);
  const cells = useMemo(() => compartments(d, baseId), [d, baseId]);
  const big = useMemo(() => [...cells].sort((a, b) => area(b) - area(a))[0], [cells]);
  if (!big) return null;
  const can = (dir: SplitDir) => canSplit(d, big, dir);
  const split = (dir: SplitDir) => {
    let id: string | null = null;
    useStore.getState().apply((x) => void (id = splitSpace(x as Design, big, dir)));
    setRefused(id ? null : useStore.getState().design);
  };
  const grid = () => {
    const st = useStore.getState();
    st.setTool('divider');
    st.set({ divideBox: { host: baseId, rows: 2, cols: 2 } });
  };
  const none = !can('sideToSide') && !can('frontToBack');
  return (
    <Section id="workshop.box.spaces" testId="spaces-section" headTestId="spaces-head" icon="divider" title={t('spaces.title')} summary={t('spaces.sum', { n: cells.length })}>
      <p className="label">{t(cells.length > 1 ? 'spaces.splitLargest' : 'spaces.split')}</p>
      <div className="part-actions spaces-split">
        {(['frontToBack', 'sideToSide'] as const).map((dir) => (
          <button key={dir} disabled={!can(dir)} onClick={() => split(dir)} data-testid={`spaces-${dir}`}>
            {t(`g.split.${dir}`)}
          </button>
        ))}
      </div>
      {(none || refused === d) && <p className="note">{t('g.split.tooSmall')}</p>}
      <div className="part-actions spaces-split">
        <button onClick={grid} data-testid="spaces-grid">
          <Icon name="grid" size={16} /> {t('spaces.grid')}
        </button>
      </div>
      {cells.length > 1 && <p className="note">{t('spaces.note')}</p>}
    </Section>
  );
}

/** Nothing selected: the design's boxes, each a row that selects it. */
export function BoxRows() {
  const t = useT();
  const d = useStore((s) => s.design);
  const boxes = useMemo(() => boxesIn(d), [d]);
  if (!boxes.length) return null;
  const sizes = (base: string) => {
    const tray = Object.values(d.trays).find((x) => x.baseId === base);
    const s = tray && boxSize(d, tray.id, d.sizeAs ?? 'outside');
    return s ? [s.w, s.d, s.h].map((v) => fmtNum(v, 1)).join(' × ') : '';
  };
  return (
    <div className="box-rows" role="group" aria-label={t('box.list')} data-testid="box-rows">
      {boxes.map((b) => (
        <button key={b} className="box-row" onClick={() => useStore.getState().select({ kind: 'panel', id: b })} title={t('box.open')} data-testid="box-row">
          <Icon name="box" size={18} />
          <span className="box-row-name" dir="auto">{boxName(d, b, t)}</span>
          <span className="box-row-size"><bdi dir="ltr">{sizes(b)}</bdi> {t('unit.mm')}</span>
          <Icon name="chevRight" size={14} />
        </button>
      ))}
    </div>
  );
}
