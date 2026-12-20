// The waffle design's rail (WAFFLE_MODE.md §5.1): Select, Shapes, Sketch,
// Radius, Solid / Hole, and Group / Ungroup when the selection allows. Sketch and Radius are Workshop's
// (ONE_FRAME_PLAN.md U5, the 'sculpt.tools' row): Quick build's rail is Select and Shapes.
import { selectedShapeIds, useStore, useT, type Tool } from '../../store/store';
import type { MsgKey } from '../../i18n';
import { Icon } from '../../ui/icons';
import { shown, useFeature } from '../../easy/features';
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
  return (
    <nav className="rail" aria-label={t('tool.title')} data-testid="sculpt-rail">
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
