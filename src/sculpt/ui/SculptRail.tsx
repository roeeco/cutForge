// The waffle design's rail (WAFFLE_MODE.md §5.1): Select, Shapes, Sketch,
// Radius, Solid / Hole, and Group / Ungroup when the selection allows. Sketch and Radius are Workshop's
// (ONE_FRAME_PLAN.md U5, the 'sculpt.tools' row): Quick build's rail is Select and Shapes.
import { selectedShapeIds, useStore, useT, type Tool } from '../../store/store';
import type { MsgKey } from '../../i18n';
import { Icon } from '../../ui/icons';
import { shown, useFeature } from '../../easy/features';
import { setHole } from '../ops';
import type { Design } from '../../model/types';
import { ChipRow, jobChips } from '../../ui/RailStrip';
import { colorOf, ShapesToolCard } from './SculptCard';
import { canGroup, canUngroup, groupSelected, toggleMagnet, ungroupSelected } from './commands';

export function SculptRail() {
  const t = useT();
  const tool = useStore((s) => s.tool);
  const stage = useStore((s) => s.sculpt.stage);
  const sel = useStore((s) => s.selection);
  const d = useStore((s) => s.design);
  const magnet = useStore((s) => !!s.sculpt.magnet);
  const tools = shown(useFeature('sculpt.tools'));
  const ids = selectedShapeIds(sel);
  // another task has the stage: a cut, a pattern, or choosing what to make
  const busy = useStore((s) => !!s.sculpt.split || !!s.sculpt.pattern || !!s.sculpt.makeChooserOpen);
  const btn = (id: Tool, key: MsgKey, icon: string, kbd: string) => (
    <button
      key={id}
      className={tool === id ? 'on' : ''}
      aria-pressed={tool === id}
      aria-label={t(key)}
      onClick={() => {
        const s = useStore.getState();
        if (s.sculpt.makeChooserOpen) s.setSculpt({ makeChooserOpen: false, pendingDestination: null });
        if (s.view !== '3d' && id !== 'ruler') s.setView('3d');
        s.setTool(tool === id && id !== 'select' ? 'select' : id);
      }}
      data-testid={`sculpt-tool-${id}`}
    >
      <Icon name={icon} />
      <span className="tip" aria-hidden>
        {t(key)}
        <kbd>{kbd}</kbd>
      </span>
    </button>
  );
  const fly = tools && stage === 'shape' && tool === 'shapes' && !busy;
  return (
    <nav className={fly ? 'rail flying' : 'rail'} aria-label={t('tool.title')} data-testid="sculpt-rail">
      {tools && stage === 'shape' && !busy && <ShapeStrip ids={ids} />}
      {fly && (
        <div className="rail-fly" data-testid="tool-fly">
          <div className="card fly-card">
            <ShapesToolCard fly />
          </div>
        </div>
      )}
      {btn('select', 'tool.select', 'select', 'V')}
      {btn('ruler', 'tool.ruler', 'ruler', 'I')}
      {stage === 'shape' && (
        <>
          {btn('shapes', 'sculpt.tool.shapes', 'shapes', 'S')}
          {tools && btn('sketch', 'sculpt.tool.sketch', 'polygon', 'K')}
          {tools && ids.length > 0 && btn('radius', 'sculpt.tool.radius', 'curve', 'F')}
          {(ids.length > 0 || tool === 'shapes') && (
            <>
              <div className="rail-sep" />
              {/* P7: the magnet: new shapes stick to any face, turned to it */}
              <button className={magnet ? 'on' : ''} aria-pressed={magnet} aria-label={t('sculpt.tool.magnet')} onClick={toggleMagnet} data-testid="sculpt-magnet">
                <Icon name="magnet" />
                <span className="tip" aria-hidden>
                  {t('sculpt.tool.magnet')}
                  <kbd>{'M'}</kbd>
                </span>
              </button>
            </>
          )}
          {canGroup(d, ids) && (
            <button aria-label={t('sculpt.tool.group')} onClick={groupSelected} data-testid="sculpt-group">
              <Icon name="group" />
              <span className="tip" aria-hidden>
                {t('sculpt.tool.group')}
                <kbd>{'Ctrl+G'}</kbd>
              </span>
            </button>
          )}
          {canUngroup(d, ids) && (
            <button aria-label={t('sculpt.tool.ungroup')} onClick={ungroupSelected} data-testid="sculpt-ungroup">
              <Icon name="ungroup" />
              <span className="tip" aria-hidden>
                {t('sculpt.tool.ungroup')}
                <kbd>{'Ctrl+Shift+G'}</kbd>
              </span>
            </button>
          )}
        </>
      )}
    </nav>
  );
}

/** Beside the Select tool: Move · Turn · Size for the selected shapes, and Solid or Hole. */
function ShapeStrip({ ids }: { ids: string[] }) {
  const t = useT();
  const d = useStore((s) => s.design);
  const xform = useStore((s) => s.sculpt.xform);
  // the handles are on the stage: the Select tool, nothing waiting for its ✓, no face or carrying at work
  const handles = useStore((s) => s.tool === 'select' && s.view === '3d' && !s.pending && !s.sculpt.faceMode && !s.sculpt.carrying);
  const shapes = ids.map((id) => d.sculpt?.shapes[id]).filter((x) => !!x);
  if (!shapes.length) return null;
  const holes = shapes.filter((x) => x.hole).length;
  const locked = shapes.every((x) => x.locked);
  const hole = (h: boolean) => useStore.getState().apply((x) => setHole(x as Design, ids, h));
  const kind = (h: boolean) => ({
    id: h ? 'hole' : 'solid',
    swatch: <span className={h ? 'sh-swatch small hole' : 'sh-swatch small'} style={h ? undefined : { background: colorOf(d, ids[0]) }} aria-hidden />,
    label: t(h ? 'sculpt.hole' : 'sculpt.solid'),
    tip: `${t(h ? 'sculpt.holeShort' : 'sculpt.solidShort')}: ${t(h ? 'sculpt.holeHelp' : 'sculpt.solidHelp')}`,
    on: h ? holes === shapes.length : holes === 0,
    onClick: () => hole(h),
    testId: h ? 'shape-hole' : 'shape-solid',
  });
  return (
    <div className="rail-strip" data-testid="select-strip">
      {handles && !locked && <ChipRow label={t('xform.label')} chips={jobChips(t, ['move', 'turn', 'size'], xform, (j) => useStore.getState().setSculpt({ xform: j }), (j) => t(j === 'move' ? 'sculpt.hint.moveOnly' : `sculpt.hint.${j}`))} testId="xform-mode" />}
      <ChipRow label={t('sculpt.tool.hole')} head={t(ids.length > 1 ? 'tool.theseAre' : 'tool.thisIs')} chips={[kind(false), kind(true)]} testId="shape-solid-hole" />
    </div>
  );
}
