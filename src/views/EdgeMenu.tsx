// One question on an edge (ONE_FRAME_PLAN.md U8): the pictures a picked free edge offers, on the stage beside it.
// *Wall* and *Lid* set the grow preview (its ✓ makes the board, Enter and Esc as before), *Flap* opens a second row
// (*Plain · Tuck · Glue · More…*), *More…* opens the edge's card at its full depth. The app's own choice is marked with
// one line of why. Nothing here is a new operation: it is a faster way to the previews and edits the edge already has.
import { useMemo, useRef, useState } from 'react';
import type { Design, V3 } from '../model/types';
import { useStore, useT } from '../store/store';
import { shown, useFeature, useMode } from '../easy/features';
import { chooseEdge, chooseFlap, edgeMenu, type EdgeEntry } from '../easy/edgeMenu';
import type { Ending } from '../model/endings';
import { PictureChoice, type PicName } from '../ui/Pictures';
import { StageHtml } from './widgets';
import type { MsgKey } from '../i18n';

const PIC: Record<EdgeEntry, PicName> = { wall: 'edgeWall', lid: 'flatLid', flap: 'flapPlain', more: 'more' };
const FLAP_PIC: Record<Ending, PicName> = { none: 'endNone', plain: 'flapPlain', tuck: 'flapTuck', dust: 'flapDust', glue: 'flapGlue', hang: 'flapHang', foldover: 'foldOver' };
/** A preview this close to the far wall is the lid (Quick build starts it at the wall's far face, a board's thickness on). */
const LID_SLACK = 8;
const ENDING_WORD = (e: Ending): MsgKey => (e === 'plain' ? 'edgeMenu.plain' : (`endings.ending.${e}` as MsgKey));

export function EdgeMenu({ d, panelId, edge, at }: { d: Design; panelId: string; edge: string; at: V3 }) {
  const t = useT();
  const mode = useMode();
  const on = shown(useFeature('edge.menu'));
  const grow = useStore((s) => s.grow);
  const more = useStore((s) => !!s.viewPrefs.growMore);
  const box = useRef<HTMLDivElement>(null);
  // the flaps' row, and the unusual ones behind its More…
  const [row, setRow] = useState<'top' | 'flaps' | 'flapsMore'>('top');
  const menu = useMemo(() => (on ? edgeMenu(d, panelId, edge, mode) : null), [on, d, panelId, edge, mode]);
  if (!menu) return null;
  const now: EdgeEntry | null =
    row !== 'top' ? 'flap' : grow.follow ? null : menu.lid && grow.angle === menu.lid.angle && grow.height >= menu.lid.height - LID_SLACK ? 'lid' : menu.wall && grow.angle === menu.wall.angle ? 'wall' : more && mode === 'workshop' ? 'more' : null;
  const label = (e: EdgeEntry) => t(`edgeMenu.${e}` as MsgKey);
  const f = menu.flaps;
  const flapsShown = row === 'flaps' ? [...(f?.first ?? []), 'more' as const] : [...(f?.more ?? []), 'none' as const];
  const chosenWord = menu.chosen === 'flap' && f ? t(ENDING_WORD(f.chosen)) : label(menu.chosen);
  return (
    <StageHtml position={at} zIndexRange={[65, 55]} keepInStage={{ ref: box, place: 'below' }}>
      <div ref={box} className="edge-menu card" dir="auto" role="group" aria-label={t('edgeMenu.title')} data-testid="edge-menu" data-chosen={menu.chosen} onPointerDown={(e) => e.stopPropagation()}>
        {row === 'top' ? (
          <PictureChoice
            label={t('edgeMenu.title')}
            hideLabel
            value={now}
            options={menu.entries.map((e) => ({ value: e, label: label(e), pic: PIC[e], testId: `edge-menu-${e}` }))}
            onChange={(e) => (e === 'flap' ? setRow('flaps') : chooseEdge(e, menu))}
            testId="edge-menu-pics"
          />
        ) : (
          f && (
            <PictureChoice
              label={t('edgeMenu.flap')}
              hideLabel
              value={f.now === 'none' && row === 'flaps' ? null : (f.now as Ending | 'more')}
              options={flapsShown.map((e) => ({
                value: e,
                label: e === 'more' ? t('edgeMenu.more') : e === 'none' ? t('edgeMenu.noFlap') : t(ENDING_WORD(e)),
                pic: e === 'more' ? 'more' : FLAP_PIC[e],
                testId: `edge-flap-${e}`,
                why: e === 'more' ? undefined : f.why[e] ? t(f.why[e]!) : undefined,
              }))}
              onChange={(e) => (e === 'more' ? setRow('flapsMore') : void chooseFlap(panelId, edge, e))}
              testId="edge-flap-pics"
            />
          )
        )}
        <p className="edge-menu-why" data-testid="edge-menu-why">
          <strong>{t('edgeMenu.chosen')}:</strong> {row === 'top' ? chosenWord : t(ENDING_WORD(f!.chosen))} · {row === 'top' ? t(menu.why) : t(f!.reason)}
        </p>
        {row !== 'top' && (
          <button className="link" onClick={() => setRow(row === 'flapsMore' ? 'flaps' : 'top')} data-testid="edge-menu-back">
            {t('edgeMenu.back')}
          </button>
        )}
      </div>
    </StageHtml>
  );
}
