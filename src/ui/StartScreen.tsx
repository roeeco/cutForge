// First screen of a new design (the welcome redesign of 20 November, docs/welcome-ux-review-2026-11-20): *Keep working*
// on the last design; the material as chips, for every way in; then the ways in: *Describe it* (the sentence, its
// picture and Start), *Start blank*, and *Build from shapes* and *Pick a standard package* (Workshop) or *Follow a
// mission* (Quick build, which shows its missions in the composer); then the designs kept in this browser. The fourth
// way, the owner's request of 6 December 2026 (STANDARD_LIBRARY_PLAN.md §8, question 1), is the one gallery: the library
// of standard packages opens in this screen's frame, its header and *Keep working* staying. Guided has its own gallery
// (GuidedStart).
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { TOUR_OFFERED } from '../tour/TourNudge';
import { tourDone, useStore, useT } from '../store/store';
import { defaults, templateById } from '../templates/registry';
import { SpecSheet } from '../sentence/SpecSheet';
import { chooseMaterial, type Change } from '../sentence/resolve';
import type { SentenceValue } from '../sentence/model';
import { CARDSTOCK_MATERIAL, DEFAULT_MATERIAL, MATERIALS } from '../model/materials';
import { Library, openFromLibrary } from './Library';
import { MyAutomata } from './MyAutomata';
import { MyPresets } from './PresetEditor';
import type { MaterialProfile } from '../model/types';
import { Icon, Logo } from './icons';
import { startWay } from './startWay';
import { designPicture, MISSION_PROP } from '../views/picture';
import { presetAssetUrl } from '../views/presetArt';
import { PresetThumb } from './PresetThumb';
import { listDesigns, loadDesign, type DesignMeta } from '../store/persist';
import { migrateDesign } from '../model/serialize';
import { missionById, startMission, type Mission } from '../easy/missions';
import { MISSIONS_OFFERED } from '../easy/offered';
import { filterShapesMissions, type ShapesMissionLevel, type ShapesMissionMeta } from '../sculpt/missionDefs';
import { MissionArtSvg } from '../sculpt/ui/MissionArtSvg';
import { CATALOGUE, catalogueMissions } from '../templates/catalogue';
import { shown, useFeature, useMode } from '../easy/features';
import { Standards, StdWayArt } from './Standards';
import { StartModes } from './StartModes';

const thumbCache = new Map<string, string | null>();
function missionThumb(id: string, m: MaterialProfile, w: number, h: number): string | null {
  const staticUrl = presetAssetUrl(m.id, `mission:${id}`);
  if (staticUrl) return staticUrl;
  const key = `mission:${id}:${m.id}:${w}`;
  if (!thumbCache.has(key)) {
    const ms = missionById(id);
    let src: string | null = null;
    try {
      src = ms ? designPicture(startMission(ms, m), w, h, { prop: MISSION_PROP[id] }) : null;
    } catch {
      src = null;
    }
    thumbCache.set(key, src);
  }
  return thumbCache.get(key) ?? null;
}

/** The welcome screen's pictures (public/welcome; made from the prompts in docs/welcome-ux-review-2026-11-20 §8). */
const pic = (name: string) => `${import.meta.env.BASE_URL}welcome/${name}`;
/** A material's chip picture: its cut edge close up (*mat.corr16* → mat-corr16.jpg). */
const chipPic = (m: MaterialProfile) => pic(`${m.nameKey.replace(/^mat\./, 'mat-')}.jpg`);

export function StartScreen() {
  const t = useT();
  const lang = useStore((s) => s.lang);
  const setLang = useStore((s) => s.setLang);
  const [matId, setMatId] = useState(DEFAULT_MATERIAL.id);
  const [matMenuOpen, setMatMenuOpen] = useState(false);
  const matDropRef = useRef<HTMLDivElement>(null);
  const matTriggerRef = useRef<HTMLButtonElement>(null);
  const [sentence, setSentence] = useState<SentenceValue>(() => ({ id: 'box', params: defaults(templateById('box')!) }));
  const [notes, setNotes] = useState<Change[]>([]);
  // Quick build's *Follow a mission*: the mission shown in the composer until Start mission or *Back to the sentence*
  const [missionId, setMissionId] = useState<string | null>(null);
  // Build-from-shapes math missions gallery inside the composer
  const [shapesMissionId, setShapesMissionId] = useState<string | null>(null);
  // opened from the project menu over a design: *Continue* goes back to it
  const open = useStore((s) => (s.design.order.length > 0 ? s.design : null));
  // the first-use tour (milestone 43): offered until it was taken or ended; not when the class locks Quick build
  const [toured] = useState(tourDone);
  const tourOk = useStore((s) => TOUR_OFFERED && !(s.viewPrefs.modeLocked && s.viewPrefs.mode === 'quick'));
  // missions (milestone 40), beside *Start blank* at every level again (the owner, 25 December 2026); a class may choose which
  const quick = useMode() === 'quick';
  const offered = useStore((s) => s.viewPrefs.missions);
  const mat = MATERIALS.find((m) => m.id === matId)!;
  // only what this material can make is offered (hidden, never greyed)
  const missions = !MISSIONS_OFFERED ? [] : catalogueMissions().filter((m) => (!offered || offered.includes(m.id)) && m.materials.includes(mat.kind));
  const mission = missions.find((m) => m.id === missionId);
  // milestone 120: a sculpture design (Workshop only)
  const shapesOk = shown(useFeature('start.shapes'));
  const shapesMissions = shapesOk ? filterShapesMissions(offered, mat.kind) : [];
  const shapesMission = shapesMissions.find((m) => m.id === shapesMissionId);
  // the pop-up book and the automata, modes of their own: not in a class kept to one level
  const modesOk = useStore((s) => !s.viewPrefs.modeLocked);
  // STANDARD_LIBRARY_PLAN.md L3: the library of standard packages (Workshop only)
  const standardsOk = shown(useFeature('start.standards'));
  const [library, setLibrary] = useState(false);

  // the newest design kept in this browser, for *Keep working* when no design is open
  const [recent, setRecent] = useState<DesignMeta | null>(null);
  const [hasLibrary, setHasLibrary] = useState(false);
  // asked for from the design menu's *Your designs*: the list open, and scrolled to once it is drawn
  const [atDesigns] = useState(() => !!useStore.getState().startAtDesigns);
  const [designsOpen, setDesignsOpen] = useState(atDesigns);
  useEffect(() => useStore.setState({ startAtDesigns: false }), []);
  useEffect(() => {
    listDesigns()
      .then((l) => {
        setHasLibrary(l.live.length > 0 || l.deleted.length > 0);
        setRecent(l.live.filter((x) => x.boards > 0).sort((a, b) => b.updatedAt - a.updatedAt)[0] ?? null);
      })
      .catch(() => setRecent(null));
  }, []);
  const openThumb = useMemo(() => {
    if (!open) return null;
    try {
      return designPicture(open, 240, 140);
    } catch {
      return null;
    }
  }, [open]);
  // the kept design's card has no picture (autosave stores none), so it is drawn here from the design itself
  const [recentThumb, setRecentThumb] = useState<string | null>(null);
  useEffect(() => {
    if (!recent || open) return;
    if (recent.thumb) return setRecentThumb(recent.thumb);
    let live = true;
    loadDesign(recent.id)
      .then((raw) => {
        if (live && raw) setRecentThumb(designPicture(migrateDesign(raw), 240, 140));
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [recent, open]);

  useEffect(() => {
    if (!matMenuOpen) return;
    const onDown = (e: PointerEvent) => {
      if (matDropRef.current && !matDropRef.current.contains(e.target as Node)) {
        setMatMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setMatMenuOpen(false);
        matTriggerRef.current?.focus();
      }
    };
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [matMenuOpen]);

  // the material sets what the sentence can say: a word this material cannot make becomes what it can, with a note
  const pickMaterial = (id: string) => {
    const m = MATERIALS.find((x) => x.id === id)!;
    const r = chooseMaterial(templateById(sentence.id)!, m, sentence.params, templateById);
    setMatId(id);
    setSentence({ id: r.def.id, params: r.params });
    setNotes(r.changes);
    setMatMenuOpen(false);
  };
  const start = (what: string) => startWay(what, mat, sentence);
  const date = (ms: number) => new Date(ms).toLocaleDateString(lang === 'he' ? 'he-IL' : 'en-GB', { day: 'numeric', month: 'short' });
  const toLibrary = () => {
    setDesignsOpen(true);
    requestAnimationFrame(() => document.getElementById('start-library')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  };

  const materialDropdown = (
    <div className="mat-dropdown" ref={matDropRef}>
      <button
        ref={matTriggerRef}
        type="button"
        className={`mat-dd-trigger${matMenuOpen ? ' open' : ''}`}
        aria-haspopup="listbox"
        aria-expanded={matMenuOpen}
        aria-label={`${t('start.material')}: ${t(mat.nameKey as 'mat.ply3')}`}
        onClick={() => setMatMenuOpen((v) => !v)}
        data-testid="mat-dropdown-trigger"
      >
        <span className="mat-dd-thumb" aria-hidden>
          <img src={chipPic(mat)} alt="" />
        </span>
        <span className="mat-dd-text">
          <span className="mat-dd-kicker">{t('start.material')}</span>
          <strong>{t(mat.nameKey as 'mat.ply3')}</strong>
          <small>{t(mat.kind === 'plywood' ? 'mat.joints.ply' : 'mat.joints.paper')}</small>
        </span>
        <span className="mat-dd-chev" aria-hidden>
          <Icon name="chevDown" size={18} />
        </span>
      </button>
      {matMenuOpen && (
        <div className="mat-dd-menu" role="listbox" aria-label={t('start.material')} data-testid="mat-dropdown-menu">
          {MATERIALS.map((m) => {
            const active = m.id === matId;
            return (
              <button
                key={m.id}
                type="button"
                className={`mat-dd-opt${active ? ' on' : ''}`}
                role="option"
                aria-selected={active}
                onClick={() => pickMaterial(m.id)}
                data-testid={`mat-${m.id}`}
              >
                <span className="mat-dd-opt-pic" aria-hidden>
                  <img src={chipPic(m)} alt="" />
                </span>
                <span className="mat-dd-opt-cap">
                  <strong>{t(m.nameKey as 'mat.ply3')}</strong>
                  <small>{t(m.kind === 'plywood' ? 'mat.joints.ply' : 'mat.joints.paper')}</small>
                </span>
                {active && (
                  <span className="mat-dd-check" aria-hidden>
                    <Icon name="check" size={15} />
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
  // the three ways in, equal: describe it (the composer), start blank, build from shapes (Workshop), all in the material chosen above
  // `long`: what it is said in full, shown in place of `line` when the card stretches across a row it does not fill
  // (the owner, 20 December 2026: no empty slot is left; the wide card says more)
  const way = (testId: string, art: ReactNode, title: string, line: string, go: () => void, long?: string) => (
    <button type="button" className="way-card" onClick={go} data-testid={testId}>
      <span className="art" aria-hidden>
        {art}
      </span>
      <span className="cap">
        <strong>{title}</strong>
        <small className="line-short">{line}</small>
        {long && <small className="line-long">{long}</small>}
      </span>
      <span className="way-go" aria-hidden>
        <Icon name="chevRight" size={18} />
      </span>
    </button>
  );
  const keepImg = open ? openThumb : recentThumb;

  return (
    <div className="start cs" role="dialog" aria-modal="true" aria-labelledby="start-title" data-testid="material-dialog">
      <div className="cs-wrap">
        <div className="start-head">
          <div className="brand">
            <Logo />
            <span>{t('app.name')}</span>
          </div>
          <div className="spacer" />
          {(hasLibrary || open) && (
            <button className="link cs-head-link" onClick={toLibrary} data-testid="start-designs">
              {t('lib.title')}
            </button>
          )}
          <button className="lang" onClick={() => setLang(lang === 'en' ? 'he' : 'en')} title={t('lang.toggleTitle')} data-testid="lang-toggle-dialog">
            {t('lang.toggle')}
          </button>
        </div>

        <StartModes />

        {library && standardsOk ? (
          <Standards m={mat} onBack={() => setLibrary(false)} />
        ) : (
        <>
        <div className="cs-hero-row">
          <h1 id="start-title">{t('start.title')}</h1>
          {materialDropdown}
        </div>

        <div className="cs-top">
        <section className="composer" aria-labelledby="start-title" data-testid="sentence-row">
          {shapesMission ? (
            <ShapesMissionView
              m={shapesMission}
              all={shapesMissions}
              onPick={setShapesMissionId}
              onStart={() => start(`shapes-mission:${shapesMission.id}`)}
              onFree={() => start('shapes')}
              onBack={() => setShapesMissionId(null)}
            />
          ) : mission ? (
            <MissionView m={mission} all={missions} mat={mat} onPick={setMissionId} onStart={() => start(`mission:${mission.id}`)} onBack={() => setMissionId(null)} />
          ) : (
            <SpecSheet
              m={mat}
              value={sentence}
              onChange={(v) => setSentence(v)}
              notes={notes}
              picture={[520, 380]}
              actions={
                <div className="composer-actions">
                  <button className="primary go" onClick={() => start('sentence')} data-testid="start-sentence">
                    {t('start.go')}
                  </button>
                </div>
              }
            />
          )}
        </section>
        {/* Follow a mission beside Start blank (the owner, 25 December 2026); hidden since the 26th (MISSIONS_OFFERED).
            The owner, 20 December 2026: Start blank, Pop-up Book and Build from shapes in one row right under the
            presets, the other ways in below them */}
        <div className="cs-ways cs-ways-main" data-testid="start-ways-main">
          {way('start-go', <img src={pic('way-blank.jpg')} alt="" />, t('start.blank'), t('start.blankIn', { material: t(mat.nameKey as 'mat.ply3') }), () => start(''), t('start.blankLong', { material: t(mat.nameKey as 'mat.ply3') }))}
          {missions.length > 0 && way('start-missions', <img src={pic('way-mission.jpg')} alt="" />, t('start.missionsWay'), t('start.missionsLine'), () => { setShapesMissionId(null); setMissionId(missions[0].id); }, t('start.missionsLong'))}
          {modesOk && way('start-popup', <img className="popup-entry-art" src={pic('way-popup-book.jpg')} alt="" />, t('popup.title'), t('popup.entry'), () => { location.hash = '#/popup'; }, t('popup.entryLong'))}
          {modesOk && way('start-automata', <img src={pic('way-automata.svg')} alt="" />, t('automata.title'), t('automata.entry'), () => { location.hash = '#/automata'; }, t('automata.entryLong'))}
          {shapesOk && way('tpl-shapes', <img src={pic('way-shapes.jpg')} alt="" />, t('start.shapesLink'), t('start.shapesLine'), () => start('shapes'), t('start.shapesLong'))}
        </div>
        {(shapesMissions.length > 0 || standardsOk) && (
        <div className="cs-ways" data-testid="start-ways-more">
          {shapesMissions.length > 0 && way('start-shapes-missions', <span className="way-icon-art" aria-hidden><Icon name="ruler" size={28} /></span>, t('start.shapesMissionsWay'), t('start.shapesMissionsLine'), () => { pickMaterial(CARDSTOCK_MATERIAL.id); setMissionId(null); setShapesMissionId(shapesMissions[0].id); }, t('start.shapesMissionsLong'))}
          {standardsOk && way('start-standards', <StdWayArt m={mat} />, t('std.way'), t('std.wayLine'), () => setLibrary(true), t('std.wayLong'))}
        </div>
        )}
        </div>
        </>
        )}

        {/* milestone 158: the presets saved in this browser, each a card of its own, started in the board chosen above */}
        {!quick && <MyPresets material={mat} />}

        {/* keep working: the design open now (opened from the project menu), else the newest one kept here */}
        {(open || recent) && (
          <div className="keep-strip" data-testid="keep-strip">
            <span className="art" aria-hidden>
              {keepImg && <img src={keepImg} alt="" />}
            </span>
            <span className="cap">
              <strong dir="auto">{(open ? open.name : recent!.name) || t('top.untitled')}</strong>
              <small>{open ? t('start.openNow', { material: t(open.material.nameKey as 'mat.ply3') }) : t('start.edited', { date: date(recent!.updatedAt) })}</small>
            </span>
            {open ? (
              <button className="primary" onClick={() => useStore.setState({ needsMaterial: false })} data-testid="lib-back">
                {t('start.continue')}
              </button>
            ) : (
              <button className="primary" onClick={() => void openFromLibrary(recent!.id)} data-testid="keep-open">
                {t('start.continue')}
              </button>
            )}
          </div>
        )}

        {modesOk && <MyAutomata />}

        {/* milestone 86: the designs kept in this browser; *Your designs* in the header scrolls here */}
        <div id="start-library" className="cs-library">
          <Library open={designsOpen} onOpenChange={setDesignsOpen} onReady={atDesigns ? toLibrary : undefined} />
        </div>

        <div className="start-foot">
          <p className="note">{t('mat.calibrate')}</p>
          <span className="cs-foot-links">
            {tourOk && (
              <button className="link" onClick={() => useStore.getState().startTour()} data-testid={toured ? 'tour-link' : 'tour-start'}>
                {t(toured ? 'tour.link' : 'tour.take')}
              </button>
            )}
          </span>
        </div>
      </div>
    </div>
  );
}

/**
 * *Follow a mission* in the composer: the missions as a row of names (one picture drawn, the one picked), then its
 * name, line and goals, *Start mission* and the way back to the sentence.
 */
function MissionView(props: { m: Mission; all: Mission[]; mat: MaterialProfile; onPick: (id: string) => void; onStart: () => void; onBack: () => void }) {
  const t = useT();
  const { m } = props;
  return (
    <div className="sentence mission-view" data-testid="start-mission-panel" data-mission={m.id}>
      <div className="sen-picture" role="img" aria-label={t(m.title)}>
        <MissionArt id={m.id} mat={props.mat} />
      </div>
      <div className="sen-body">
        <h2 className="cs-way-title">{t('start.missionsWay')}</h2>
        <div className="mission-chips" role="radiogroup" aria-label={t('start.missionsWay')}>
          {props.all.map((x) => (
            <button key={x.id} type="button" className="mat-chip" role="radio" aria-checked={x.id === m.id} onClick={() => props.onPick(x.id)} data-testid={`mission-${x.id}`}>
              {t(x.title)}
            </button>
          ))}
        </div>
        <h3>{t(m.title)}</h3>
        {/* milestone 153: a mission is a challenge on one of the catalogue's cards */}
        {challengeCard(m.id) && (
          <p className="note" data-testid="mission-card">
            {t('start.challengeOf', { card: t(challengeCard(m.id)!) })}
          </p>
        )}
        <p>{t(m.description)}</p>
        <ul className="goal-list" aria-label={t('start.missionGoals')}>
          {m.goals.map((g) => (
            <li key={g.id}>{t(g.label, g.vars)}</li>
          ))}
        </ul>
        <div className="composer-actions">
          <button className="primary go" onClick={props.onStart} data-testid="start-mission">
            {t('start.startMission')}
          </button>
          <button type="button" className="link" onClick={props.onBack} data-testid="start-mission-back">
            <span className="back-chev"><Icon name="chevRight" size={14} /></span> {t('start.backToSentence')}
          </button>
        </div>
      </div>
    </div>
  );
}




function MissionArt({ id, mat }: { id: string; mat: MaterialProfile }) {
  const src = useMemo(() => missionThumb(id, mat, 520, 380), [id, mat]);
  return <PresetThumb src={src} matId={mat.id} cutPlanKey={`mission:${id}`} />;
}

function ShapesMissionView(props: {
  m: ShapesMissionMeta;
  all: ShapesMissionMeta[];
  onPick: (id: string) => void;
  onStart: () => void;
  onFree: () => void;
  onBack: () => void;
}) {
  const t = useT();
  const { m } = props;
  const [levelFilter, setLevelFilter] = useState<'all' | 'elementary' | 'juniorHigh'>('all');
  const [showMore, setShowMore] = useState(() => m.tier === 'more');
  const defaultMissions = props.all.filter((x) => x.tier === 'default' && (levelFilter === 'all' || x.level === levelFilter));
  const moreMissions = props.all.filter((x) => x.tier === 'more');
  const levelKey = (lv: ShapesMissionLevel) => `sm.level.${lv}` as 'sm.level.elementary';
  return (
    <div className="sentence mission-view shapes-mission-view" data-testid="start-shapes-mission-panel" data-mission={m.id}>
      <div className="sen-picture sm-hero-frame" role="img" aria-label={t(m.title)}>
        <MissionArtSvg id={m.id} className="sm-hero-svg" />
        <span className={`sm-level-badge lv-${m.level}`}>{t(levelKey(m.level))}</span>
      </div>
      <div className="sen-body sm-gallery-body">
        <div className="sm-gallery-head">
          <h2 className="cs-way-title">{t('start.shapesMissionsWay')}</h2>
          <div className="sm-level-tabs" role="tablist" aria-label={t('sm.level.filter')}>
            {(['all', 'elementary', 'juniorHigh'] as const).map((lv) => (
              <button
                key={lv}
                type="button"
                role="tab"
                aria-selected={levelFilter === lv}
                className={levelFilter === lv ? 'on' : ''}
                onClick={() => setLevelFilter(lv)}
                data-testid={`sm-filter-${lv}`}
              >
                {t(`sm.level.${lv}` as 'sm.level.all')}
              </button>
            ))}
          </div>
        </div>

        <div className="sm-mission-grid" role="radiogroup" aria-label={t('start.shapesMissionsWay')}>
          {defaultMissions.map((x) => (
            <button
              key={x.id}
              type="button"
              className="sm-mission-chip"
              role="radio"
              aria-checked={x.id === m.id}
              onClick={() => props.onPick(x.id)}
              data-testid={`shapes-mission-${x.id}`}
            >
              <MissionArtSvg id={x.id} className="sm-chip-svg" />
              <span className="sm-chip-text">{t(x.title)}</span>
            </button>
          ))}
        </div>

        {moreMissions.length > 0 && (
          <div className="sm-more-wrap">
            <button
              type="button"
              className="link sm-more-btn"
              aria-expanded={showMore}
              onClick={() => setShowMore((v) => !v)}
              data-testid="shapes-more-missions"
            >
              {showMore ? t('sm.lessMissions') : t('sm.moreMissions', { n: moreMissions.length })}
            </button>
            {showMore && (
              <div className="sm-mission-grid sm-more-grid" role="radiogroup" aria-label={t('sm.level.advanced')}>
                {moreMissions.map((x) => (
                  <button
                    key={x.id}
                    type="button"
                    className="sm-mission-chip"
                    role="radio"
                    aria-checked={x.id === m.id}
                    onClick={() => props.onPick(x.id)}
                    data-testid={`shapes-mission-${x.id}`}
                  >
                    <MissionArtSvg id={x.id} className="sm-chip-svg" />
                    <span className="sm-chip-text">{t(x.title)}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        <h3 className="sm-detail-title">{t(m.title)}</h3>
        <p>{t(m.description)}</p>
        <ul className="goal-list" aria-label={t('start.missionGoals')}>
          {m.goalLabels.map((gk) => (
            <li key={gk}>{t(gk)}</li>
          ))}
        </ul>
        <p className="sm-fold-preview">
          <strong>{t('sm.foldTest.title')}</strong> {t(m.foldTest)}
        </p>
        <div className="composer-actions">
          <button className="primary go" onClick={props.onStart} data-testid="start-shapes-mission">
            {t('start.startMission')}
          </button>
          <button type="button" onClick={props.onFree} data-testid="start-shapes-free">
            {t('start.buildFreelyShapes')}
          </button>
          <button type="button" className="link" onClick={props.onBack} data-testid="start-shapes-mission-back">
            <span className="back-chev"><Icon name="chevRight" size={14} /></span> {t('start.backToSentence')}
          </button>
        </div>
      </div>
    </div>
  );
}

/** The card a mission is a challenge on (milestone 153). */
const challengeCard = (id: string) => CATALOGUE.find((c) => c.challenges.includes(id))?.title;
