// *Send to laser*: a design's cut files mailed to the laser room by the site's server (worker/index.ts, `/api/laser`),
// with who made it and what it is. The address lives only on the server; the app asks whether sending is on, and
// offers the button only then.
import type { Design } from '../model/types';
import { deviceId } from './api';
import { serializeProject } from '../model/serialize';
import { nominalSvgs } from '../export/files';
import type { MsgKey } from '../i18n';

export const PROJECT_KEY = 'cutforge.laserProject';

let on: Promise<boolean> | null = null;
/** Whether the server sends to the laser room (asked once a visit; no server, or an error, is off). */
export function laserOn(): Promise<boolean> {
  on ??= fetch('/api/laser', { headers: { accept: 'application/json' } })
    .then(async (r) => (r.ok ? ((await r.json()) as { on?: boolean }) : { on: false }))
    .then((j) => j.on === true)
    .catch(() => false);
  return on;
}
/** Forget the answer (tests). */
export const resetLaserOn = () => void (on = null);

export type LaserResult = { ok: true } | { ok: false; error: string };

/** Send the design's cut files (as *Download* writes them) and its project file. */
export async function sendToLaser(o: { creator: string; project: string; design: Design; kiss: { kissUp: string; kissUpShort: string } }): Promise<LaserResult> {
  try {
    const r = await fetch('/api/laser', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        creator: o.creator.trim(),
        project: o.project.trim(),
        deviceId: deviceId(),
        design: serializeProject(o.design),
        files: nominalSvgs(o.design, o.kiss).map((f) => ({ name: f.name, svg: f.svg })),
      }),
    });
    if (r.ok) return { ok: true };
    const j = (await r.json().catch(() => ({}))) as { error?: string };
    return { ok: false, error: j.error ?? 'server' };
  } catch {
    return { ok: false, error: 'network' };
  }
}

/** The words for an error from the server. */
export const laserErrKey = (e: string): MsgKey => (['network', 'rateLimited', 'tooLarge', 'mailFailed', 'laserOff'].includes(e) ? (`laser.err.${e}` as MsgKey) : 'laser.err.server');
