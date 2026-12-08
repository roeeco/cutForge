// Quick build's tools (milestone 37; LEAN_LEVELS_PLAN.md: the rail went, the step's add bar holds them). Each action
// makes a ghost that ✓ (or Enter) makes, as one undo step; the tool then goes back to Select. The step's bar
// (src/ui/StepAddBar.tsx) starts them; this file keeps what they do, their keys and their option cards.
import type { ReactNode } from 'react';
import { useStore, useT, type Tool, type Step } from '../store/store';
import type { DetailOp } from '../model/types';
import type { MsgKey } from '../i18n';
import { NumField, Segmented, Stepper } from '../ui/NumField';
import { roundedMin } from './recipes';
import { fmtNum } from '../i18n';
import { STICKERS } from './stickers';
import { PictureChoice } from '../ui/Pictures';
import { boxKindFor, cartonWhy } from './actions';

export type QuickAction = 'box' | 'board' | 'wall' | 'divider' | 'hole' | 'text';

/** The actions: the tool each one runs and what it draws with. */
export const QUICK_ACTIONS: { id: QuickAction; key: MsgKey; icon: string; tools: Tool[] }[] = [
  { id: 'box', key: 'quick.box', icon: 'box', tools: ['box'] },
  // a board lying on the floor or a face, or standing (milestone 44's Standing board), as the Shapes tool's Board
  { id: 'board', key: 'tool.panel', icon: 'panel', tools: ['panel'] },
  { id: 'wall', key: 'quick.wall', icon: 'wall', tools: ['wall'] },
  { id: 'divider', key: 'quick.divider', icon: 'divider', tools: ['divider'] },
  { id: 'hole', key: 'quick.hole', icon: 'hole', tools: ['circle', 'rect', 'roundrect'] },
  { id: 'text', key: 'quick.textStickers', icon: 'text', tools: ['text', 'sticker'] },
];

/** Single-key shortcuts in Quick build (outside text fields). */
export const QUICK_KEYS: Record<string, QuickAction | 'select'> = { v: 'select', b: 'box', p: 'board', w: 'wall', d: 'divider', h: 'hole', t: 'text' };

/** The Shapes step's tools: a shape on a board's face that cuts a hole or engraves (LEAN_LEVELS_PLAN.md). */
export const SHAPE_TOOLS: Tool[] = ['rect', 'roundrect', 'circle', 'text', 'sticker'];

/** What a Shapes-step tool does when the student has not chosen: shapes cut holes, text and stickers engrave. */
export const defaultOp = (tool: Tool): DetailOp => (tool === 'text' || tool === 'sticker' ? 'engrave' : 'cut');

/** The step a Quick build tool works in: shapes on faces in Shapes, the rest in Build. */
export const stepOfTool = (tool: Tool): Step => (SHAPE_TOOLS.includes(tool) ? 'details' : 'shape');

/** Start a Shapes-step tool with what it last did (Cut out or Engrave). */
export function startShapeTool(tool: Tool) {
  const st = useStore.getState();
  syncStep(tool);
  st.setTool(tool);
  st.setShapeOp(st.quickOp[tool] ?? defaultOp(tool));
}

/** The bar's switch: what the active Shapes-step tool does from now on (remembered for that tool). */
export function setQuickOp(op: DetailOp) {
  const st = useStore.getState();
  st.setShapeOp(op);
  if (SHAPE_TOOLS.includes(st.tool)) useStore.setState({ quickOp: { ...st.quickOp, [st.tool]: op } });
}

/** A tool started by its key from the other step brings its step along (Quick build's three steps). */
function syncStep(tool: Tool) {
  const st = useStore.getState();
  if (st.viewPrefs.mode !== 'quick' || st.view !== '3d') return;
  const want = stepOfTool(tool);
  if (st.step !== want) st.setStep(want);
}

/** Start an action: its tool, with what Quick build chooses. */
export function startAction(a: QuickAction) {
  const st = useStore.getState();
  const def = QUICK_ACTIONS.find((x) => x.id === a)!;
  // the last kind of hole (or text or sticker) chosen stays
  const tool = def.tools.includes(st.tool) ? st.tool : def.tools.includes(st.quickLast[a] as Tool) ? (st.quickLast[a] as Tool) : def.tools[0];
  if (SHAPE_TOOLS.includes(tool)) return startShapeTool(tool);
  syncStep(tool);
  st.setTool(tool);
}

/** Quick build's cards: the active action's few choices beside the stage, and the note on an empty stage. */
export function QuickRail() {
  const t = useT();
  const tool = useStore((s) => s.tool);
  const empty = useStore((s) => s.design.order.length === 0);
  return (
    <>
      {empty && tool === 'select' && (
        <p className="quick-guide" role="note" data-testid="quick-guide">
          {t('quick.guide')}
        </p>
      )}
      <ActionCard />
    </>
  );
}

/** The active action's card next to the rail: its few choices and one line of help (milestone 38). */
function ActionCard() {
  const t = useT();
  const tool = useStore((s) => s.tool);
  const boxFoot = useStore((s) => s.boxFoot);
  const sides = useStore((s) => s.boxSides);
  const boxCorner = useStore((s) => s.boxCorner);
  const material = useStore((s) => s.design.material);
  const boxHeight = useStore((s) => s.boxHeight);
  const boxKind = useStore((s) => s.viewPrefs.boxKind ?? 'open');
  const sticker = useStore((s) => s.sticker);
  const pose = useStore((s) => s.panelPose);
  const set = useStore((s) => s.set);
  const a = QUICK_ACTIONS.find((x) => x.tools.includes(tool));
  if (!a) return null;
  let body: ReactNode = null;
  if (a.id === 'box')
    body = (
      <>
        <PictureChoice
          label={t('quick.boxFoot')}
          value={boxFoot}
          options={[
            { value: 'rect', label: t('quick.boxRect'), pic: 'footRect', testId: 'box-rect' },
            { value: 'regular', label: t('quick.boxRegular'), pic: 'footRegular', testId: 'box-regular' },
            { value: 'rounded', label: t('quick.boxRounded'), pic: 'footRounded', testId: 'box-rounded' },
            { value: 'round', label: t('quick.boxRound'), pic: 'footRound', testId: 'box-round' },
          ]}
          onChange={(v) => set({ boxFoot: v })}
          testId="box-foot"
        />
        {boxFoot === 'regular' && <Stepper label={t('quick.boxSides')} value={sides} min={3} max={12} slider={false} onCommit={(v) => set({ boxSides: Math.round(v) })} testId="box-sides" />}
        {/* what the box is (milestone 73): the last kind made is remembered */}
        <PictureChoice
          label={t('quick.kind')}
          value={boxKindFor(boxKind, material.kind, boxFoot)}
          options={[
            { value: 'open', label: t('quick.kind.open'), pic: 'open', testId: 'box-kind-open' },
            { value: 'lid', label: t('quick.kind.lid'), pic: 'lidded', testId: 'box-kind-lid' },
            { value: 'carton', label: t('quick.kind.carton'), pic: 'carton', testId: 'box-kind-carton', why: cartonWhy(material.kind, boxFoot) ? t('quick.kind.cartonNo') : undefined },
          ]}
          onChange={(v) => useStore.getState().setPrefs({ boxKind: v })}
          testId="box-kind"
        />
        {boxKindFor(boxKind, material.kind, boxFoot) === 'carton' && <p className="note" data-testid="box-carton-help">{t('quick.boxCartonHelp')}</p>}
        {boxKindFor(boxKind, material.kind, boxFoot) === 'lid' && <p className="note" data-testid="box-lid-help">{t('quick.kind.lidHelp')}</p>}
        {boxFoot === 'round' && <p className="note" data-testid="box-round-help">{t('quick.boxRoundHelp', { r: fmtNum(roundedMin(material, boxHeight), 1) })}</p>}
        {boxFoot === 'rounded' && (
          <>
            <NumField label={t('quick.boxCorner')} value={boxCorner} unit={t('unit.mm')} min={1} max={200} onCommit={(v) => set({ boxCorner: v })} testId="box-corner" />
            {boxCorner < roundedMin(material, boxHeight) && (
              <p className="note" data-testid="box-reach">
                {t('quick.boxReach', { r: fmtNum(roundedMin(material, boxHeight), 1) })}
              </p>
            )}
          </>
        )}
        <p className="note">{t('quick.boxHelp')}</p>
      </>
    );
  else if (a.id === 'board')
    body = (
      <>
        <Segmented
          label={t('tool.pose')}
          value={pose}
          options={[
            { value: 'flat', label: t('tool.pose.flat'), testId: 'pose-flat' },
            { value: 'standing', label: t('tool.pose.standing'), testId: 'pose-standing' },
          ]}
          onChange={(v) => useStore.getState().setBoardPose(v as 'flat' | 'standing')}
        />
        <p className="note">{t(pose === 'standing' ? 'quick.standingHelp' : 'quick.boardHelp')}</p>
      </>
    );
  else if (a.id === 'wall') body = <p className="note">{t('quick.wallHelp')}</p>;
  else if (a.id === 'divider') body = <p className="note">{t('quick.dividerHelp')}</p>;
  // the Shapes step's bar holds the shapes and what they do; only a sticker has more to choose
  else if (tool !== 'sticker') return null;
  else
    body = (
      <>
        <div className="sticker-grid" role="radiogroup" aria-label={t('quick.stickers')}>
          {STICKERS.map((k) => (
            <button key={k.id} role="radio" aria-checked={sticker === k.id} className={sticker === k.id ? 'on' : ''} title={t(k.key)} aria-label={t(k.key)} onClick={() => set({ sticker: k.id })} data-testid={`sticker-${k.id}`}>
              <StickerIcon polys={k.polys} />
            </button>
          ))}
        </div>
        <p className="note">{t('quick.stickerHelp')}</p>
      </>
    );
  return (
    <aside className="quick-card" aria-label={t(a.key)} data-testid={`quick-card-${a.id}`}>
      <h4>{t(tool === 'sticker' ? 'add.sticker' : a.key)}</h4>
      {body}
    </aside>
  );
}

/** A sticker's outlines as a small SVG. */
function StickerIcon({ polys }: { polys: { x: number; y: number }[][] }) {
  return (
    <svg viewBox="-0.55 -0.55 1.1 1.1" width={28} height={28} aria-hidden>
      <path d={polys.map((r) => 'M' + r.map((p) => `${p.x.toFixed(3)} ${(-p.y).toFixed(3)}`).join('L') + 'Z').join('')} fill="none" stroke="currentColor" strokeWidth={0.05} strokeLinejoin="round" />
    </svg>
  );
}
