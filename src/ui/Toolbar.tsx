import { useStore, useT, type ShapeFoot, type Tool } from '../store/store';
import type { MsgKey } from '../i18n';
import { Icon } from './icons';
import { shown, useFeature } from '../easy/features';
import { QuickRail } from '../easy/QuickRail';
import { LazySculptRail } from '../sculpt/ui/lazy';
import { shapeViewHosts } from '../sculpt/ops';
import { useMatePick } from '../store/matePick';
import { DrawToolCard } from './DrawToolCard';
import { SelectStrip } from './RailStrip';
import { choosePicture } from './insertPicture';
import { chooseSketch } from './PartTools';

/** The Shapes tool's footprints (milestone 75), in the menu's order. */
const FEET: { id: ShapeFoot; key: MsgKey; icon: string; kbd?: string; only3d?: boolean }[] = [
  { id: 'rect', key: 'tool.rect', icon: 'rect', kbd: 'R' },
  { id: 'rounded', key: 'tool.roundrect', icon: 'roundrect', kbd: 'U' },
  { id: 'circle', key: 'tool.circle', icon: 'circle', kbd: 'C' },
  { id: 'polygon', key: 'tool.polygon', icon: 'polygon', kbd: 'G', only3d: true },
  { id: 'regular', key: 'tool.regular', icon: 'ngon', only3d: true },
  { id: 'line', key: 'tool.line', icon: 'line', kbd: 'L', only3d: true },
  // milestone 183: gears, knobs, hole patterns… and the puzzle cut, put down by a click
  { id: 'part', key: 'tool.part', icon: 'gear', only3d: true },
  // SVG import nested under Shapes so the user chooses Board / Cut / Engrave / Score / Add explicitly
  { id: 'svg', key: 'tool.import', icon: 'import' },
];

/** The footprint and operator a drawing tool stands for (null: not a Shapes tool). */
export function shapeOf(tool: Tool, polyMode: 'click' | 'ngon' | 'round' | 'rounded' | 'line', board: boolean): { foot: ShapeFoot; board: boolean } | null {
  if (tool === 'panel') return { foot: 'rect', board: true };
  if (tool === 'part') return { foot: 'part', board };
  if (tool === 'svg') return { foot: 'svg', board };
  if (tool === 'rect') return { foot: 'rect', board: false };
  if (tool === 'roundrect') return { foot: 'rounded', board: false };
  if (tool === 'circle') return { foot: 'circle', board: false };
  if (tool !== 'polygon') return null;
  if (polyMode === 'round') return { foot: 'circle', board: true };
  if (polyMode === 'rounded') return { foot: 'rounded', board: true };
  if (polyMode === 'line') return { foot: 'line', board: false };
  return { foot: polyMode === 'ngon' ? 'regular' : 'polygon', board };
}

/** Single-key tool shortcuts (outside text fields): the Shapes tool's footprints, Divider and Text (milestone 75). */
export const TOOL_KEYS: Record<string, Tool | ShapeFoot> = { v: 'select', i: 'ruler', p: 'panel', r: 'rect', u: 'rounded', c: 'circle', g: 'polygon', l: 'line', d: 'divider', t: 'text', k: 'sketch' };

/** The tool rail: Workshop's tools, or Quick build's five actions (milestone 37). */
export function Toolbar() {
  // a sculpture's shape stage has its own rail (milestone 120); once made, stage 2 and the cut plan use the box tools
  const shapes = useStore((s) => s.design.kind === 'waffle' && shapeViewHosts(s.design, s.sculpt.stage) && s.view !== '2d' && s.view !== 'solo');
  const view = useStore((s) => s.view);
  const sketching = useStore((s) => s.view === 'sketch' && !!s.sketch);
  const workshop = shown(useFeature('rail.tools'));
  if (shapes) return !workshop || view === 'sketch' ? null : <LazySculptRail />;
  // the sketch view has its own rail (a sketch on a board's face, too)
  if (sketching) return null;
  return workshop ? <WorkshopRail /> : <QuickRail />;
}

function WorkshopRail() {
  const t = useT();
  const tool = useStore((s) => s.tool);
  const view = useStore((s) => s.view);
  const setTool = useStore((s) => s.setTool);
  const polyMode = useStore((s) => s.polyMode);
  const shapeBoard = useStore((s) => s.shapeBoard);
  const lastFoot = useStore((s) => s.shapeFoot);
  const compact = useStore((s) => !!s.viewPrefs.railCompact);
  // a word under every tool (the owner, 25 December 2026), or pictures only (compact); the longer name and its key stay
  // on hover
  const railBtn = (id: Tool, key: MsgKey, icon: string, kbd: string, word: MsgKey = key, go = () => setTool(id)) => (
    <button key={id} className={tool === id ? 'on' : ''} aria-pressed={tool === id} aria-label={t(key)} onClick={go} data-testid={`tool-${id}`}>
      <Icon name={icon} />
      <span className="rail-word" aria-hidden>
        {t(word)}
      </span>
      <span className="tip" aria-hidden>
        {t(key)}
        <kbd>{kbd}</kbd>
      </span>
    </button>
  );
  // the Shapes tool (milestone 75): which footprint and operator the drawing tool in use stands for
  const cur = shapeOf(tool, polyMode, shapeBoard);
  const inShapes = !!cur;
  const foot = cur?.foot ?? lastFoot;
  const feet = FEET.filter((f) => view === '3d' || !f.only3d);
  // a drawing tool's options open out of the rail beside it: the footprints, then what the shape becomes. The rail
  // keeps its length and the card at the other side keeps the selection (WORKSHOP_CONTROLS_PLAN.md)
  const picking = useMatePick((s) => !!s.pick);
  const hasShape = useStore((s) => s.selection?.kind === 'detail');
  const fly = !picking && (inShapes || tool === 'text');
  return (
    <nav className={`rail ${compact ? 'compact' : 'worded'}${fly ? ' flying' : ''}`} aria-label={t('tool.title')}>
      {!fly && <SelectStrip />}
      {railBtn('select', 'tool.select', 'select', 'V')}
      {railBtn('ruler', 'tool.ruler', 'ruler', 'I')}
      {/* one Shapes tool: a footprint drawn as a board, or as a shape on one (milestone 75) */}
      <button className={inShapes ? 'on' : ''} aria-pressed={inShapes} aria-expanded={inShapes} aria-label={t('tool.shapes')} onClick={() => (inShapes ? setTool('select') : useStore.getState().chooseShape(view === '3d' ? lastFoot : lastFoot === 'polygon' || lastFoot === 'regular' || lastFoot === 'part' ? 'rect' : lastFoot))} data-testid="tool-shapes">
        <Icon name={FEET.find((f) => f.id === foot)!.icon} />
        <span className="rail-word" aria-hidden>
          {t('tool.shapes')}
        </span>
        <span className="tip" aria-hidden>
          {t('tool.shapes')}
          <kbd>{'P R U C G'}</kbd>
        </span>
      </button>
      {/* dividers: a line drawn in a box (milestone 44), a gesture of its own */}
      {view === '3d' && railBtn('divider', 'tool.divider', 'divider', 'D')}
      {/* the shapes workbench's 2D sketcher on a board's face: pick the face, then sketch on it square-on */}
      {railBtn('sketch', 'tool.sketch', 'skBezier', 'K', 'tool.short.sketch', chooseSketch)}
      {railBtn('text', 'tool.text', 'text', 'T')}
      {/* a printed picture: on the selected board, or over the whole dieline */}
      <button aria-label={t('tool.picture')} onClick={() => choosePicture(t)} data-testid="tool-picture">
        <Icon name="image" />
        <span className="rail-word" aria-hidden>
          {t('tool.picture')}
        </span>
        <span className="tip" aria-hidden>
          {t('tool.picture')}
        </span>
      </button>
      <div className="rail-sep" />
      {/* the words and the explanations, on for a newcomer and off for one who knows the pictures */}
      <button type="button" className="rail-switch" role="switch" aria-checked={compact} aria-label={t('rail.compact.tip')} onClick={() => useStore.getState().setPrefs({ railCompact: compact ? undefined : true })} data-testid="rail-compact">
        <span className="switch-track" aria-hidden />
        <span className="rail-word" aria-hidden>
          {t('rail.compact')}
        </span>
        <span className="tip" aria-hidden>
          {t('rail.compact.tip')}
        </span>
      </button>
      {fly && (
        <div className={view === '3d' ? 'rail-fly' : 'rail-fly flat'} data-testid="tool-fly">
          {inShapes && (
            <div className="rail-menu" role="radiogroup" aria-label={t('tool.shapes')} data-testid="shape-feet">
              {feet.map((f) => (
                <button key={f.id} role="radio" aria-checked={foot === f.id} className={foot === f.id ? 'on' : ''} aria-label={t(f.key)} onClick={() => useStore.getState().chooseShape(f.id)} data-testid={`foot-${f.id}`}>
                  <Icon name={f.icon} size={18} />
                  <span className="tip" aria-hidden>
                    {t(f.key)}
                    {f.kbd && <kbd>{f.kbd}</kbd>}
                  </span>
                </button>
              ))}
            </div>
          )}
          <div className="card fly-card">
            <DrawToolCard hasDetailSel={hasShape} fly />
          </div>
        </div>
      )}
    </nav>
  );
}
