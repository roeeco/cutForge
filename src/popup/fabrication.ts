import { prepareExport, type PreparedSheet } from '../export/prepare';
import { printsSvg, withMarks, type PrintImage } from '../export/prints';
import { contourPathD, sheetToSvg, sheetsToSvg } from '../export/svg';
import { imageDataUrl } from '../io/images';
import { MATERIALS } from '../model/materials';
import { addDetail, addLine, addPolygonPanel, addRootPanel, addRoundPanel, createDesign } from '../model/ops';
import { addPrint, fitSize } from '../model/prints';
import type { Design, P2 } from '../model/types';
import { CLEARANCE, STRIP, TAB, artBase, artLeft, hasStep, points, remaining, round, supportLayout, type Art, type Book, type Layer } from './model';
import { closedReach, mechanismConflicts, mechanismsFor, stepCreases, vFoldPattern } from './mechanisms';
import type { SpreadSize } from './sizes';
import { sampleImage, sampleKind } from './sample';
import { PULLTAB_GLUE_TAB, PULLTAB_GUIDE_MARGIN, pullTabFits, pullTabGeometry, pullTabsFor, wheelFits, wheelGeometry, wheelsFor } from './attachments';
import { vslotAlpha, vslotBeta, vslotFold, vslotLayout, vslotMount } from './vslot';

export const CUTTER_MARK_INSET = 14;
const PAPERS = [{ name: 'A4', w: 210, h: 297 }, { name: 'A3', w: 297, h: 420 }, { name: 'A2', w: 420, h: 594 }];
type Output = 'hand' | 'cutter';

export function outputPaper(size: SpreadSize, output: Output) {
  const margin = output === 'hand' ? 10 : 22;
  const paper = PAPERS.find(({ w, h }) => size.width + 2 * margin <= w && 2 * size.depth + 2 * margin <= h);
  if (!paper) throw new Error('spread does not fit the output paper');
  return { ...paper, margin };
}

export function fabricationDesign(book: Book, output: Output) {
  const { w, h, margin } = outputPaper(book.size, output);
  const { width, depth } = book.size;
  const baseMat = book.material ?? MATERIALS[0];
  const design = createDesign({ ...baseMat, sheetW: w, sheetH: h });
  design.sheetMargin = margin;
  design.sheetSpacing = 6;
  const spread = addRootPanel(design, 0, 0, width, 2 * depth);
  const { supports, conflicts, stepMounts } = supportLayout(book);
  const vslots = vslotLayout(book);
  if (mechanismConflicts(book, supports).size) throw new Error('mechanism clearance');
  if (vslots.conflicts.size) throw new Error('vslot');
  const standing: { layer: Layer; board: string; strip: string }[] = [];
  const mountain = new Set<string>();
  const mechanisms = mechanismsFor(book);
  if (mechanisms.some((m) => closedReach(m) > depth - CLEARANCE)
    || book.layers.some((l) => (l.surface === 'stand' || l.surface === 'vslot') && remaining(l, book.size) < CLEARANCE)) throw new Error('closing clearance');
  const steps = mechanisms.filter((m) => m.kind === 'step').sort((a, b) => a.x - b.x);
  const spine = (a: number, b: number) => [{ x: a, y: depth }, { x: b, y: depth }];
  const score = (panel: string, points: P2[], reverse = false) => {
    const id = addLine(design, panel, points, 'crease');
    if (id && reverse) mountain.add(id);
  };
  let left = 0;
  for (const step of steps) {
    const end = step.x + step.width;
    score(spread, spine(left, step.x));
    const { bottom, middle, top } = stepCreases(step, depth);
    score(spread, [{ x: step.x, y: middle }, { x: end, y: middle }], true);
    for (const x of [step.x, end]) addLine(design, spread, [{ x, y: bottom }, { x, y: top }], 'cut');
    for (const y of [bottom, top]) score(spread, [{ x: step.x, y }, { x: end, y }]);
    left = end;
  }
  score(spread, spine(left, width));

  function print(board: string, art: Art, w: number, h: number, origin: P2) {
    const px: [number, number] = [art.w, art.h];
    const fit = fitSize(px, 0, w, h, 'contain');
    addPrint(design, board, {
      image: art.id, name: art.name, px, ...fit,
      cx: origin.x + w / 2, cy: origin.y + h / 2, only: true,
    });
  }

  const tab = (panel: string, x: number, y: number, w: number, h: number) => {
    addLine(design, panel, [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }, { x, y }], 'guide');
  };

  for (const m of mechanisms) {
    if (m.kind !== 'vfold') continue;
    const pattern = vFoldPattern(m);
    const board = addPolygonPanel(design, 0, 0, pattern.outline);
    if (!board) throw new Error('v-fold outline');
    const minX = Math.min(...pattern.outline.map((p) => p.x)), minY = Math.min(...pattern.outline.map((p) => p.y));
    pattern.scores.forEach((line, i) => score(board, line.map(({ x, y }) => ({ x: x - minX, y: y - minY })), i === 0));
    if (m.art) print(board, m.art, pattern.art.w, pattern.art.h, { x: pattern.art.x - minX, y: pattern.art.y - minY });
    for (const sign of [-1, 1]) {
      addLine(design, spread, pattern.tab.map(({ x, y }) => ({ x, y: depth + sign * y })), 'guide');
    }
  }

  for (const layer of book.layers) {
    if (layer.surface === 'vslot') {
      const geom = vslots.geoms.get(layer.id);
      if (!geom || !geom.validContact) throw new Error('vslot');
      const board = addPolygonPanel(design, 0, 0, geom.cutOutline);
      if (!board) throw new Error('vslot outline');
      const minX = Math.min(...geom.cutOutline.map((p) => p.x));
      const minY = Math.min(...geom.cutOutline.map((p) => p.y));
      const shift = (pts: P2[]) => pts.map(({ x, y }) => ({ x: x - minX, y: y - minY }));
      score(board, shift(geom.ridgeCrease), true);
      if (geom.rightTabCrease) score(board, shift(geom.rightTabCrease));
      if (geom.leftTabCrease) score(board, shift(geom.leftTabCrease));
      const fold = vslotFold(layer);
      print(board, layer.art, layer.w, layer.h, { x: -fold * layer.w - minX, y: -minY });
      const mapVSlot = (p: P2): P2 => ({ x: (p.x - fold) * layer.w - minX, y: p.y * layer.h - minY });
      for (const hole of layer.holes ?? []) addLine(design, board, [...hole, hole[0]].map(mapVSlot), 'cut');
      for (const stroke of layer.engraves ?? []) addLine(design, board, stroke.map(mapVSlot), 'engrave');
      if (vslotMount(layer) === 'slot') {
        if (geom.floorSlot) addLine(design, spread, geom.floorSlot.map(({ x, y }) => ({ x, y: depth - y })), 'cut');
        if (geom.backSlot) addLine(design, spread, geom.backSlot.map(({ x, y }) => ({ x, y: depth + y })), 'cut');
      } else {
        if (geom.floorTabPoly) addLine(design, spread, geom.floorTabPoly.map(({ x, y }) => ({ x, y: depth - y })), 'guide');
        if (geom.backTabPoly) addLine(design, spread, geom.backTabPoly.map(({ x, y }) => ({ x, y: depth + y })), 'guide');
      }
      continue;
    }
    if (layer.surface !== 'stand') {
      print(spread, layer.art, layer.w, layer.h, { x: artLeft(layer), y: depth + (layer.surface === 'back' ? layer.depth : -layer.depth) });
      continue;
    }
    if (conflicts.has(layer.id)) throw new Error('support');
    const outline = points(layer);
    const board = addPolygonPanel(design, 0, 0, outline);
    if (!board) throw new Error('outline');
    const ox = -Math.min(...outline.map((p) => p.x)), oy = -Math.min(...outline.map((p) => p.y));
    print(board, layer.art, layer.w, layer.h, { x: ox, y: oy });
    const mapStand = (p: P2): P2 => ({ x: p.x * layer.w + ox, y: p.y * layer.h + oy });
    for (const hole of layer.holes ?? []) addLine(design, board, [...hole, hole[0]].map(mapStand), 'cut');
    for (const stroke of layer.engraves ?? []) addLine(design, board, stroke.map(mapStand), 'engrave');
    if (hasStep(layer)) {
      const mount = stepMounts.get(layer.id);
      if (!mount) throw new Error('step mount');
      tab(spread, mount.x - mount.width / 2, depth - layer.depth + mount.bottom, mount.width, mount.height);
      continue;
    }
    const support = supports.get(layer.id);
    if (!support) throw new Error('support');
    const strip = addRootPanel(design, 0, 0, STRIP, support.length);
    for (const y of support.scores) addLine(design, strip, [{ x: 0, y }, { x: STRIP, y }], 'crease');

    const x = support.x - STRIP / 2;
    tab(spread, x, depth - layer.depth, STRIP, TAB);
    tab(spread, x, depth + support.height - TAB, STRIP, TAB);
    tab(strip, 0.6, 0.6, STRIP - 1.2, TAB - 1.2);
    tab(strip, 0.6, support.length - TAB + 0.6, STRIP - 1.2, TAB - 1.2);
    standing.push({ layer, board, strip });
  }
  for (const wheel of wheelsFor(book)) {
    if (!wheelFits(book, wheel)) throw new Error('wheel clearance');
    const { diameter, rotorCentre, flatCentre, bore } = wheelGeometry(wheel, depth, baseMat.runningClearance);
    const rotor = addRoundPanel(design, 0, 0, diameter, diameter, { shape: 'circle' });
    if (!rotor) throw new Error('wheel outline');
    addDetail(design, rotor, 'circle', 'cut', rotorCentre.x, rotorCentre.y, bore.rotor, bore.rotor, `rotor-${wheel.id}`);
    addDetail(design, spread, 'circle', 'cut', flatCentre.x, flatCentre.y, bore.host, bore.host, `host-${wheel.id}`);
    const px: [number, number] = [wheel.art.w, wheel.art.h];
    addPrint(design, rotor, {
      image: wheel.art.id, name: wheel.art.name, px, ...fitSize(px, 0, diameter, diameter, 'cover'),
      cx: rotorCentre.x, cy: rotorCentre.y, rot: wheel.rest, only: true,
    });
    for (const [panel, c] of [[rotor, rotorCentre], [spread, flatCentre]] as const) {
      for (const sign of [-1, 1]) {
        addLine(design, panel, [{ x: c.x + sign * 3, y: c.y }, { x: c.x + sign * 5, y: c.y }], 'guide');
        addLine(design, panel, [{ x: c.x, y: c.y + sign * 3 }, { x: c.x, y: c.y + sign * 5 }], 'guide');
      }
    }
  }
  const runPlay = baseMat.runningClearance ?? 0.4;
  for (const pt of pullTabsFor(book)) {
    if (!pullTabFits(book, pt)) throw new Error('pulltab clearance');
    const g = pullTabGeometry(pt, depth, baseMat.thickness, runPlay);
    addDetail(design, spread, 'rect', 'cut', g.windowFlat.cx, g.windowFlat.cy, g.windowFlat.w, g.windowFlat.h, `window-${pt.id}`);
    for (const sign of [-1, 1]) {
      const gy = g.windowFlat.cy + sign * (g.stripH / 2 + runPlay / 2 + PULLTAB_GLUE_TAB / 2) - PULLTAB_GLUE_TAB / 2;
      tab(spread, g.windowFlat.cx - g.bridgeW / 2, gy, g.bridgeW, PULLTAB_GLUE_TAB);
    }
    const strip = addRootPanel(design, 0, 0, g.stripW, g.stripH);
    const artX = pt.direction === 'right' ? 0 : g.stripW - pt.windowW;
    print(strip, pt.art, pt.windowW, pt.windowH, { x: artX, y: PULLTAB_GUIDE_MARGIN });
    const handleCx = pt.direction === 'right' ? g.stripW - 7 : 7;
    const arrowDir = pt.direction === 'right' ? 3 : -3;
    addLine(design, strip, [{ x: handleCx - arrowDir, y: g.stripH / 2 }, { x: handleCx + arrowDir, y: g.stripH / 2 }], 'guide');
    const bridge = addRootPanel(design, 0, 0, g.bridgeW, g.bridgeH);
    tab(bridge, 0.5, 0.5, g.bridgeW - 1, PULLTAB_GLUE_TAB - 1);
    tab(bridge, 0.5, g.bridgeH - PULLTAB_GLUE_TAB + 0.5, g.bridgeW - 1, PULLTAB_GLUE_TAB - 1);
  }
  return { design, spread, standing, supports, mountain };
}

export async function loadArtwork(book: Book) {
  const ids = [...new Set([
    ...book.layers.map((layer) => layer.art.id),
    ...wheelsFor(book).map((w) => w.art.id),
    ...pullTabsFor(book).map((p) => p.art.id),
    ...book.mechanisms.flatMap((m) => m.kind === 'vfold' && m.art ? [m.art.id] : []),
  ])];
  const images = await Promise.all(ids.map(async (id): Promise<[string, PrintImage]> => {
    const kind = sampleKind(id);
    const file = kind ? sampleImage(kind) : await imageDataUrl(id);
    if (!file) throw new Error('missing');
    return [id, file];
  }));
  return new Map(images);
}

export function cuttingFile(design: Design) {
  const sheets = prepareExport(design).sheets.map((sheet) => withMarks({ ...sheet, registrationInset: CUTTER_MARK_INSET }));
  return sheets.length === 1 ? sheetToSvg(sheets[0]) : sheetsToSvg(sheets);
}

export type PrintLabels = {
  title: string; print: string; instructions: string; legend: string; actual: string; scale: string;
  sheet: string; name: string; fromLeft: string; floor: string; back: string; support: string;
  step: string; stepInstructions: string; mountedInstructions: string; artBottom: string; artLeft: string; vfold: string; vfoldInstructions: string;
  wheel?: string; wheelInstructions?: string;
  pulltab?: string; pulltabInstructions?: string;
  vslot: string; vslotInstructions: string; vslotAngle: string; vslotLean: string; vslotMount: string; mountSlot: string; mountTab: string; unit: string;
};

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const sizeText = (w: number, h: number) => `${w}mm" height="${h}mm" viewBox="0 0 ${w} ${h}"`;
const ink = { cut: '#27282b', score: '#487785', engrave: '#62493e', guide: '#8d733d', leftover: '#27282b' };

function printSheet(sheet: PreparedSheet, images: Map<string, PrintImage>, marks: boolean, labels: PrintLabels, mountain: Set<string>) {
  const lines = sheet.contours.map(({ contour, op, ref }) => {
    if (marks && op !== 'guide') return '';
    const dash = op === 'score' ? (ref?.detailId && mountain.has(ref.detailId) ? ' stroke-dasharray="2 1 .4 1"' : ' stroke-dasharray="2 1"')
      : op === 'guide' ? ' stroke-dasharray="0.6 0.7"' : '';
    return `<path d="${contourPathD(contour, sheet.h)}" fill="none" stroke="${ink[op]}" stroke-width=".22"${dash}/>`;
  }).join('');
  const footer = `<g fill="#333" font-family="sans-serif" font-size="2.8"><text x="12" y="${sheet.h - 5}">${esc(labels.sheet)} ${sheet.index + 1}</text></g>`;
  return `<section class="page"><svg xmlns="http://www.w3.org/2000/svg" width="${sizeText(sheet.w, sheet.h)}">${printsSvg(marks ? { ...sheet, registrationInset: CUTTER_MARK_INSET } : sheet, images, sheet.h, 0, marks)}${lines}${footer}</svg></section>`;
}

export function printDocument(book: Book, images: Map<string, PrintImage>, output: Output, labels: PrintLabels, rtl: boolean) {
  const { design, standing, supports, mountain } = fabricationDesign(book, output);
  const marks = output === 'cutter';
  const { w, h } = outputPaper(book.size, output);
  const sheets = prepareExport(design).sheets;
  const unit = (value: number) => `<bdi>${value} ${esc(labels.unit)}</bdi>`;
  const rows = standing.map(({ layer }, i) => {
    const s = supports.get(layer.id)!;
    return `<tr><td>${i + 1}. <bdi>${esc(layer.art.name)}</bdi></td><td>${unit(s.x)}</td><td>${unit(layer.depth)}</td><td>${unit(s.height)}</td><td>${unit(s.length)}</td><td>${unit(round(artBase(layer)))}</td></tr>`;
  }).join('');
  const table = rows ? `<table><thead><tr>${[labels.name, labels.fromLeft, labels.floor, labels.back, labels.support, labels.artBottom].map((s) => `<th>${esc(s)}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table>` : '';
  const mechanisms = mechanismsFor(book);
  const mounted = book.layers.filter(hasStep);
  const artTable = mounted.length ? `<table><thead><tr>${[labels.name, labels.artLeft, labels.artBottom].map((s) => `<th>${esc(s)}</th>`).join('')}</tr></thead><tbody>${mounted.map((l) =>
    `<tr><td><bdi>${esc(l.art.name)}</bdi></td><td>${unit(round(artLeft(l)))}</td><td>${unit(round(artBase(l)))}</td></tr>`).join('')}</tbody></table>` : '';
  const mechanismNotes = (['step', 'vfold'] as const).flatMap((kind) => {
    const items = mechanisms.filter((m) => m.kind === kind);
    if (!items.length) return [];
    const locations = items.map((m) => unit(m.x)).join(' · ');
    return [`<h3>${esc(labels[kind])}</h3><p>${esc(labels[kind === 'step' ? 'stepInstructions' : 'vfoldInstructions'])}</p><p>${esc(labels.fromLeft)} ${locations}</p>${kind === 'step' && mounted.length ? `<p>${esc(labels.mountedInstructions)}</p>${artTable}` : ''}`];
  }).join('');
  const vslotLayers = book.layers.filter((l) => l.surface === 'vslot');
  const vslotNotes = vslotLayers.length ? (() => {
    const vRows = vslotLayers.map((l, i) => {
      const mLabel = vslotMount(l) === 'slot' ? labels.mountSlot : labels.mountTab;
      return `<tr><td>${i + 1}. <bdi>${esc(l.art.name)}</bdi></td><td>${unit(round(l.x))}</td><td><bdi>${vslotAlpha(l)}°</bdi></td><td><bdi>${vslotBeta(l)}°</bdi></td><td>${esc(mLabel)}</td></tr>`;
    }).join('');
    return `<h3>${esc(labels.vslot)}</h3><p>${esc(labels.vslotInstructions)}</p><table><thead><tr>${[labels.name, labels.artLeft, labels.vslotAngle, labels.vslotLean, labels.vslotMount].map((s) => `<th>${esc(s)}</th>`).join('')}</tr></thead><tbody>${vRows}</tbody></table>`;
  })() : '';
  const wheelRows = wheelsFor(book).map((wheel) =>
    `<li><bdi>${esc(wheel.art.name)}</bdi> · ${esc(wheel.host.face === 'floor' ? labels.floor : labels.back)} · ${unit(wheel.fastener.shaft)}</li>`).join('');
  const wheelNotes = wheelRows ? `<h3>${esc(labels.wheel ?? 'Artwork wheel')}</h3><p>${esc(labels.wheelInstructions ?? 'Supply one split pin per wheel. Test the pin in scrap card. Push it through the wheel and the matching page bore, then flatten both legs behind the page. Turn the wheel and check the closed stack for rubbing.')}</p><ul>${wheelRows}</ul>` : '';
  const pullRows = pullTabsFor(book).map((pt) =>
    `<li><bdi>${esc(pt.art.name)}</bdi> · ${esc(pt.host.face === 'floor' ? labels.floor : labels.back)} · ${unit(pt.travel)}</li>`).join('');
  const pullNotes = pullRows ? `<h3>${esc(labels.pulltab ?? 'Pull-tab reveal')}</h3><p>${esc(labels.pulltabInstructions ?? 'Cut the page window, slider strip, and guide bridge. Slide the strip behind the page under the guide bridge and glue only the two outer bridge tabs.')}</p><ul>${pullRows}</ul>` : '';
  return `<!doctype html><html dir="${rtl ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><title>${esc(book.title)}</title><style>
  @page { size: ${w}mm ${h}mm; margin: 0 } body{margin:0;font:11pt system-ui;color:#25282b} .page{break-after:page} .page:last-child{break-after:auto}
  .guide{box-sizing:border-box; min-height:${h}mm;padding:16mm} .guide p{line-height:1.6}
  h1{margin:0;font-size:24pt} h2{font-size:15pt} td,th{padding:2mm 1mm;text-align:start;border-bottom:1px solid #ddd} table{width:100%;border-collapse:collapse;font-size:9pt}
  svg{display:block;max-width:none} .scale{width:50mm;border-bottom:1px solid #333;margin-top:10mm} .controls{position:fixed;bottom:12px;inset-inline-end:12px;padding:8px 18px}
  @media print{.controls{display:none}}
  </style></head><body><button class="controls" onclick="window.print()">${esc(labels.print)}</button>
  <section class="guide page"><h1>${esc(book.title)}</h1><h2>${esc(labels.title)}</h2><p>${esc(labels.actual)}</p>${standing.length ? `<p>${esc(labels.instructions)}</p>` : ''}
  <p>${esc(labels.legend)}</p>${table}${vslotNotes}${mechanismNotes}${wheelNotes}${pullNotes}<div class="scale"></div><p>${esc(labels.scale)}</p></section>
  ${sheets.map((s) => printSheet(s, images, marks, labels, mountain)).join('')}</body></html>`;
}
