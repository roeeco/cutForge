import { useState } from 'react';
import type { MsgKey } from '../i18n';
import { Icon } from '../ui/icons';
import { ArtImage, ArtworkImage } from './BookScene';
import { MechanismIcon } from './PopupIcons';
import type { PullTab, Wheel } from './attachments';
import type { Mechanism } from './mechanisms';
import type { Layer } from './model';

export function PopupLayersDrawer({ layers, wheels, pullTabs, mechanisms, selectedId, select, mechanismName, t }: {
  layers: readonly Layer[];
  wheels: readonly Wheel[];
  pullTabs: readonly PullTab[];
  mechanisms: readonly Mechanism[];
  selectedId?: string;
  select: (id?: string) => void;
  mechanismName: (m: Mechanism) => string;
  t: (key: MsgKey, vars?: Record<string, string | number>) => string;
}) {
  const [open, setOpen] = useState(false);
  const count = layers.length + wheels.length + pullTabs.length + mechanisms.length;
  const activeLayer = layers.find((l) => l.id === selectedId);
  const activeWheel = wheels.find((w) => w.id === selectedId);
  const activePullTab = pullTabs.find((p) => p.id === selectedId);
  const activeMech = mechanisms.find((m) => m.id === selectedId);
  const activeName = activeLayer?.art.name ?? activeWheel?.art.name ?? activePullTab?.art.name ?? (activeMech ? mechanismName(activeMech) : '');

  return (
    <div className={`popup-layers-dock${open ? ' is-open' : ''}`} data-testid="popup-layers-dock">
      {open && (
        <div id="popup-layers-list" className="popup-layers" role="region" aria-label={t('popup.scope')}>
          {layers.map((layer) => (
            <button type="button" key={layer.id} aria-pressed={selectedId === layer.id} onClick={() => select(layer.id)} title={layer.art.name}>
              <span className="popup-layer-thumb"><ArtImage layer={layer} thumbnail /></span>
              <span dir="auto">{layer.art.name}</span>
            </button>
          ))}
          {wheels.map((wheel) => (
            <button type="button" key={wheel.id} aria-pressed={selectedId === wheel.id} onClick={() => select(wheel.id)} title={wheel.art.name}>
              <span className="popup-layer-thumb"><ArtworkImage art={wheel.art} thumbnail /></span>
              <span dir="auto">{wheel.art.name}</span>
            </button>
          ))}
          {pullTabs.map((pt) => (
            <button type="button" key={pt.id} aria-pressed={selectedId === pt.id} onClick={() => select(pt.id)} title={pt.art.name}>
              <span className="popup-layer-thumb"><ArtworkImage art={pt.art} thumbnail /></span>
              <span dir="auto">{pt.art.name}</span>
            </button>
          ))}
          {mechanisms.map((m) => (
            <button type="button" key={m.id} aria-pressed={selectedId === m.id} onClick={() => select(m.id)} title={mechanismName(m)}>
              <span className="popup-layer-thumb"><MechanismIcon kind={m.kind} size={15} /></span>
              <span>{mechanismName(m)}</span>
            </button>
          ))}
        </div>
      )}
      <button type="button" className="popup-layers-trigger" aria-expanded={open} aria-controls="popup-layers-list" data-testid="popup-layers-toggle" onClick={() => setOpen((o) => !o)}>
        <span className="popup-layers-label">
          <Icon name="layers" size={16} />
          <span>{t('popup.layersCount', { n: count })}</span>
        </span>
        <span className="popup-layers-active" dir="auto">{activeName}</span>
        <span className={`popup-layers-chev${open ? ' open' : ''}`} aria-hidden="true">▾</span>
      </button>
    </div>
  );
}
