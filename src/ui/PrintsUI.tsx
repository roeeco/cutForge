// A board's printed pictures on its card (cut and print): add one, which face of the sheet it is printed on, its place
// and size to the tenth of a millimetre, fitted to the board or over the whole piece, its order, remove it. The cut
// plan has its frame (src/views/prints2d.tsx); a picture dropped on a piece there lands here too.
import { useRef, useState } from 'react';
import { selectPrint, useStore, useT } from '../store/store';
import { deletePrint, fitPrint, outerFace, reorderPrint, updatePrint } from '../model/prints';
import { IMAGE_TYPES, putImage, retryMissing, usePreview } from '../io/images';
import type { Print } from '../model/types';
import { NumField } from './NumField';
import { Disclosure, Section } from './Section';
import { insertPicture } from './insertPicture';
import { Icon } from './icons';
import { tellUser } from './AppDialog';
import { fmtNum } from '../i18n';

/** The card's *Pictures*: a section of its own (folded away with the lines in December it was not found again). */
export function PrintsSection({ panelId, sectionId }: { panelId: string; sectionId: string }) {
  const t = useT();
  const p = useStore((s) => s.design.panels[panelId]);
  const sel = useStore((s) => s.printSel);
  const fileRef = useRef<HTMLInputElement>(null);
  if (!p) return null;
  const prints = p.prints ?? [];
  return (
    <Section id={sectionId} revealKey="pictures" className="subsection prints-section" testId="prints-section" headTestId="prints-head" icon="image" title={t('print.title')} summary={prints.length ? String(prints.length) : t('base.none')} defaultOpen={prints.length > 0}>
      {prints.map((pr, i) => (
        <PrintRow key={pr.id} pr={pr} i={i} n={prints.length} open={sel === pr.id} panelId={panelId} />
      ))}
      <div className="part-actions">
        <button onClick={() => fileRef.current?.click()} data-testid="print-add">
          <Icon name="image" size={16} /> {t('print.add')}
        </button>
      </div>
      {!prints.length && <p className="note">{t('print.addHelp')}</p>}
      <input
        ref={fileRef}
        type="file"
        accept={IMAGE_TYPES.join(',')}
        hidden
        data-testid="print-file"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void insertPicture(f, t, { panelId });
          e.target.value = '';
        }}
      />
    </Section>
  );
}

function PrintRow({ pr, i, n, open, panelId }: { pr: Print; i: number; n: number; open: boolean; panelId: string }) {
  const t = useT();
  const view = useStore((s) => s.view);
  const apply = useStore((s) => s.apply);
  const pv = usePreview(pr.image);
  const [keep, setKeep] = useState(true);
  const relinkRef = useRef<HTMLInputElement>(null);
  const mm = t('unit.mm');
  // on a box, which face is its outside says more than which lies up on the sheet
  const outer = useStore((s) => outerFace(s.design, panelId));
  const set = (patch: Partial<Print>) => apply((d) => updatePrint(d, pr.id, patch));
  const ratio = pr.w / (pr.h || 1);
  // the pixels a millimetre carries at this size, as a printer's dots per inch
  const dpi = Math.round((pr.px[0] / pr.w) * 25.4);
  return (
    <div className={`print-row ${open ? 'open' : ''}`} data-testid={`print-row-${i}`}>
      <button className={`print-head ${open ? 'on' : ''}`} aria-expanded={open} onClick={() => selectPrint(open ? null : pr.id)} data-testid={`print-select-${i}`}>
        {pv && pv !== 'missing' ? <img src={pv.url} alt="" className="print-thumb" /> : <span className="print-thumb missing" />}
        <span className="print-name">{pr.name}</span>
        {outer ? (pr.face ?? 'front') !== outer && <span className="count">{t('print.inside')}</span> : pr.face === 'back' && <span className="count">{t('print.back')}</span>}
      </button>
      {open && (
        <div className="print-edit">
          {pv === 'missing' && (
            <p className="note warn-text" data-testid="print-missing">
              {t('print.missing')}{' '}
              <button className="link" onClick={() => relinkRef.current?.click()}>
                {t('print.relink')}
              </button>
              <input
                ref={relinkRef}
                type="file"
                accept={IMAGE_TYPES.join(',')}
                hidden
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (!f) return;
                  try {
                    const img = await putImage(f);
                    retryMissing();
                    set({ image: img.id, name: img.name, px: [img.w, img.h] });
                  } catch {
                    void tellUser(t('print.badFile', { name: f.name }));
                  }
                }}
              />
            </p>
          )}
          <div className="field">
            <span className="label">{t('print.face')}</span>
            <span className="seg" role="group" aria-label={t('print.face')}>
              {(outer === 'back' ? (['back', 'front'] as const) : (['front', 'back'] as const)).map((v) => (
                <button key={v} type="button" aria-pressed={(pr.face ?? 'front') === v} className={(pr.face ?? 'front') === v ? 'on' : ''} onClick={() => set({ face: v })} data-testid={`print-face-${v}`}>
                  {t(outer ? (v === outer ? 'print.outside' : 'print.inside') : v === 'front' ? 'print.front' : 'print.back')}
                </button>
              ))}
            </span>
          </div>
          <div className="edge-buttons">
            <button onClick={() => apply((d) => fitPrint(d, pr.id, 'contain'))} data-testid="print-fit">
              {t('print.fit')}
            </button>
            <button onClick={() => apply((d) => fitPrint(d, pr.id, 'cover'))} data-testid="print-fill">
              {t('print.fill')}
            </button>
            <button onClick={() => apply((d) => fitPrint(d, pr.id, 'piece'))} data-testid="print-piece">
              {t('print.piece')}
            </button>
          </div>
          <NumField label={t('print.w')} value={pr.w} unit={mm} min={0.5} decimals={1} onCommit={(v) => set(keep ? { w: v, h: v / ratio } : { w: v })} testId="print-w" />
          <NumField label={t('print.h')} value={pr.h} unit={mm} min={0.5} decimals={1} onCommit={(v) => set(keep ? { h: v, w: v * ratio } : { h: v })} testId="print-h" />
          <label className="check">
            <input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} data-testid="print-keep" /> {t('print.keepRatio')}
          </label>
          <label className="check">
            <input type="checkbox" checked={!!pr.only} onChange={(e) => set({ only: e.target.checked })} data-testid="print-only" /> {t('print.only')}
          </label>
          <Disclosure title={t('insp.position')} summary={`${fmtNum(pr.cx, 0)}, ${fmtNum(pr.cy, 0)}${pr.rot ? ` · ${fmtNum(pr.rot, 0)}°` : ''}`} testId="print-position-section">
            <NumField label={t('print.x')} value={pr.cx} unit={mm} decimals={1} onCommit={(v) => set({ cx: v })} testId="print-x" />
            <NumField label={t('print.y')} value={pr.cy} unit={mm} decimals={1} onCommit={(v) => set({ cy: v })} testId="print-y" />
            <NumField label={t('print.rot')} value={pr.rot ?? 0} unit={t('unit.deg')} min={-360} max={360} decimals={1} onCommit={(v) => set({ rot: v })} testId="print-rot" />
            {n > 1 && (
              <div className="part-actions">
                <button disabled={i === n - 1} onClick={() => apply((d) => reorderPrint(d, pr.id, 1))} data-testid="print-up">
                  {t('print.up')}
                </button>
                <button disabled={i === 0} onClick={() => apply((d) => reorderPrint(d, pr.id, -1))} data-testid="print-down">
                  {t('print.down')}
                </button>
              </div>
            )}
          </Disclosure>
          <p className="note" data-testid="print-dpi">
            {t('print.px', { w: String(pr.px[0]), h: String(pr.px[1]), dpi: fmtNum(dpi, 0) })}
          </p>
          {pr.face === 'back' && <p className="note">{t('print.through')}</p>}
          <p className="note">{t('print.hint')}</p>
          {view !== 'solo' && (
            <div className="part-actions">
              <button onClick={() => useStore.getState().openSolo(panelId)} data-testid="print-face-on">
                {t('print.faceOn')}
              </button>
            </div>
          )}
          <div className="part-actions">
            <button className="danger" onClick={() => apply((d) => deletePrint(d, pr.id))} data-testid="print-delete">
              <Icon name="trash" size={16} /> {t('print.delete')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
