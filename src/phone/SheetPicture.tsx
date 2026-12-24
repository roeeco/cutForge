// The sheet as the laser will cut it, on a phone (PHONE_SENTENCE_PLAN.md §2.4, *Check & send*; the mockup's *The sheet
// as the laser will cut it*). A picture of each sheet, the width of the card, drawn from the very file that is sent
// (`prepareExport`), its lines thick enough to see. A tap opens it on the whole screen, to zoom in and scroll.
//
// The cut plan's own view (Plan2D) is for a computer: on a phone's stage its tools filled the top and the sheet was
// cut off (the owner, 10 December 2026), so the phone shows the sheet as a picture instead.
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useStore, useT } from '../store/store';
import type { Design } from '../model/types';
import { prepareExport } from '../export/prepare';
import { sheetToSvg } from '../export/svg';
import { cutDesign } from '../templates/optimise';
import { fmtNum } from '../i18n';
import { Icon } from '../ui/icons';

type Pic = { src: string; w: number; h: number };

/** Each sheet's picture: its own SVG, on white, with lines about 1/250 of the sheet wide. */
function sheetPictures(d: Design): Pic[] {
  const p = prepareExport(cutDesign(d));
  return p.sheets.map((s) => {
    const sw = Math.max(s.w, s.h) / 260;
    const svg = sheetToSvg(s)
      .replace(/stroke-width="[\d.]+"/g, `stroke-width="${sw.toFixed(2)}"`)
      .replace(/(<svg[^>]*>)/, `$1<rect width="${s.w}" height="${s.h}" fill="#fff"/>`);
    return {
      src: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`,
      w: s.w,
      h: s.h,
    };
  });
}

export function SheetPicture() {
  const t = useT();
  const d = useStore((s) => s.design);
  const [pics, setPics] = useState<Pic[] | null>(null);
  const [big, setBig] = useState<number | null>(null);
  const [zoom, setZoom] = useState(1);
  // drawn after the step has painted (preparing the file can take a moment)
  useEffect(() => {
    const h = setTimeout(() => {
      try {
        setPics(sheetPictures(d));
      } catch {
        setPics([]);
      }
    }, 60);
    return () => clearTimeout(h);
  }, [d]);
  if (pics && !pics.length) return null;
  return (
    <section className="ph-sec ph-sheetpic" data-testid="ph-sheet-picture">
      <h5>{t('ph.send.sheet')}</h5>
      {!pics ? (
        <div className="ph-sheetpic-box loading" aria-busy="true" />
      ) : (
        pics.map((p, i) => (
          <button key={i} type="button" className="ph-sheetpic-box" onClick={() => (setZoom(1), setBig(i))} aria-label={t('ph.send.bigger')} data-testid={`ph-sheet-pic-${i}`}>
            <img src={p.src} alt="" style={{ aspectRatio: `${p.w} / ${p.h}` }} />
            <span className="cap">
              {pics.length > 1 && <b>{t('ph.send.sheetN', { n: i + 1 })} · </b>}
              <bdi dir="ltr">
                {fmtNum(p.w)} × {fmtNum(p.h)} {t('unit.mm')}
              </bdi>
              <Icon name="search" />
            </span>
          </button>
        ))
      )}
      {big !== null &&
        pics?.[big] &&
        // over the whole phone screen, not only the card it is opened from
        createPortal(
          <div className="ph-viewer" role="dialog" aria-modal="true" aria-label={t('ph.send.sheet')} data-testid="ph-sheet-viewer">
            <header>
              <button type="button" className="ph-close" aria-label={t('ph.close')} onClick={() => setBig(null)} data-testid="ph-sheet-viewer-close">
                <Icon name="close" />
              </button>
              <span className="ttl">{t('ph.send.sheet')}</span>
              <button type="button" className="ph-close" aria-label={t('g.view.zoomOut')} disabled={zoom <= 1} onClick={() => setZoom((z) => Math.max(1, z / 1.5))}>
                <Icon name="minus" />
              </button>
              <button type="button" className="ph-close" aria-label={t('g.view.zoomIn')} disabled={zoom >= 6} onClick={() => setZoom((z) => Math.min(6, z * 1.5))} data-testid="ph-sheet-viewer-in">
                <Icon name="plus" />
              </button>
            </header>
            <div className="ph-viewer-body">
              <img
                src={pics[big].src}
                alt=""
                style={{
                  width: `${zoom * 100}%`,
                  aspectRatio: `${pics[big].w} / ${pics[big].h}`,
                }}
              />
            </div>
          </div>,
          document.querySelector('.ph-screen') ?? document.body,
        )}
    </section>
  );
}
