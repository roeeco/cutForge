// The boxes.py audit (6 December 2026): presets taken from boxes.py checked against its own algorithms.
import { describe, expect, it } from "vitest";
import { profileById } from "../src/model/boards";
import { defaults, generate, templateById } from "../src/templates/registry";
import { mainTray } from "../src/templates/structures/box";
import { boxLid, setBoxLid } from "../src/easy/lid";
import { boxSize } from "../src/model/boxSize";
import { toWorld } from "../src/model/frame";
import { slideFit, tOf } from "../src/model/materials";
import { drawerShell } from "../src/templates/structures/drawer";
import { recognise } from "../src/templates/catalogue";
import { validate } from "../src/model/validate";
import { NOTE_KEYS } from "../src/easy/notes";
import { addRootPanel, addTray, createDesign, solve } from "../src/model/ops";
import { dropinOnFrame } from "../src/model/lid";
import type { Design } from "../src/model/types";
import type { Params } from "../src/templates/types";

const P3 = profileById("ply-3")!,
  P6 = profileById("ply-6")!;
const build = (w: Params, m = P3) => {
  const t = templateById("box")!;
  return generate(t, m, { ...defaults(t), ...w });
};
/** A board's lowest and highest world y. */
const ys = (d: Design, id: string, tray?: string) => {
  const p = d.panels[id],
    t = tOf(d, id);
  // a lid that lifts off lies beside its box: where it is on it
  const f =
    (p.lidOf?.kind === "dropin" &&
      tray &&
      dropinOnFrame(d, p, d.trays[tray])) ||
    p.frame;
  const y = [0, p.w].flatMap((x) =>
    [0, p.h].flatMap((v) => [0, t].map((z) => toWorld(f, x, v, z)[1])),
  );
  return { lo: Math.min(...y), hi: Math.max(...y) };
};
/** The room between the base's top face and the underside of the board closing the box. */
const room = (d: Design, tray: string, top: string) =>
  ys(d, top, tray).lo - ys(d, d.trays[tray].baseId).hi;

describe("A3: a top inside the walls keeps the box's inside height", () => {
  it("closed and screwed tops: the inside is as stated, and the card says so", () => {
    for (const m of [P3, P6])
      for (const lid of ["closed", "screwed"]) {
        const d = build(
          { lid, height: 80, width: 160, depth: 120, sizeAs: "inside" },
          m,
        );
        const tray = mainTray(d)!;
        const l = boxLid(d, tray);
        const top =
          l.kind === "fixed" ? l.lid : l.kind === "liftoff" ? l.top : "";
        expect(top, `${lid} ${m.id}`).not.toBe("");
        expect(room(d, tray, top), `${lid} ${m.id}`).toBeCloseTo(80, 6);
        expect(boxSize(d, tray, "inside")!.h, `${lid} ${m.id}`).toBeCloseTo(
          80,
          6,
        );
      }
  }, 120_000);

  it("a drop-in lid with no blocks rests lower down: the walls and the inside stay", () => {
    const d = createDesign(P3);
    const tray = addTray(d, addRootPanel(d, 0, 0, 120, 80), 50)!;
    solve(d);
    const h = boxSize(d, tray, "inside")!.h;
    expect(setBoxLid(d, tray, "liftoff", "dropin").ok).toBe(true);
    expect(d.trays[tray].height).toBe(50);
    expect(boxSize(d, tray, "inside")!.h).toBeCloseTo(h, 9);
  });
});

describe("A4: plywood parts that slide have a sliding fit, not a joint's press fit", () => {
  it("0.15 of the board, at least 0.3; card and corrugated keep their clearance", () => {
    expect(slideFit(P3)).toBeCloseTo(0.45, 9);
    expect(slideFit(P6)).toBeCloseTo(0.9, 9);
    const C = profileById("corr-1.6")!;
    expect(slideFit(C)).toBe(C.clearance);
  });

  it("a plywood drawer's sleeve is the drawer and the fit across, over and along", () => {
    for (const m of [P3, P6]) {
      const t = templateById("drawer")!;
      const d = generate(t, m, defaults(t));
      const s = drawerShell(d)!;
      const tray = Object.values(d.trays).find(
        (x) => x.id !== s && !x.lidOf,
      )!.id;
      const o = boxSize(d, tray, "outside")!,
        i = boxSize(d, s, "inside")!;
      expect(i.w, m.id).toBeCloseTo(o.w + 2 * slideFit(m), 6);
      expect(i.d, m.id).toBeCloseTo(o.h + slideFit(m), 6);
      expect(i.h, m.id).toBeCloseTo(o.d + slideFit(m), 6);
    }
  });
});

describe("A5: a plywood drawer's sleeve has a back", () => {
  it("its base is cut and fingered to its walls, it is still the drawer's sleeve, and it builds clean", () => {
    for (const m of [P3, P6]) {
      const t = templateById("drawer")!;
      const d = generate(t, m, defaults(t));
      const s = d.trays[drawerShell(d)!];
      expect(s.base, m.id).toBeUndefined();
      expect(s.sleeve, m.id).toBe(true);
      const joints = Object.values(d.connections).filter(
        (c) => c.a.panelId === s.baseId || c.b.panelId === s.baseId,
      );
      expect(
        joints.map((c) => c.kind),
        m.id,
      ).toEqual(["finger", "finger", "finger", "finger"]);
      expect(recognise(d)?.v.id, m.id).toBe("drawer");
      expect(
        validate(d)
          .filter((x) => !NOTE_KEYS.has(x.key))
          .map((x) => x.key),
        m.id,
      ).toEqual([]);
    }
  });

  it("a card sleeve stays a tube open at both ends", () => {
    const t = templateById("drawer")!;
    const d = generate(t, profileById("corr-1.6")!, defaults(t));
    const s = d.trays[drawerShell(d)!];
    expect(s.base).toBe("open");
    expect(s.sleeve).toBeUndefined();
  });
});

describe("B6: a scoop's ramp stands no higher than the wall it starts from", () => {
  it("the scoop tray's and the scoop organiser's ramps, on 3 and 6 mm, still down to the base", () => {
    for (const id of ["scoopTray", "scoopOrganiser"])
      for (const m of [P3, P6]) {
        const t = templateById(id)!;
        const d = generate(t, m, defaults(t));
        const ramps = d.order.filter(
          (x) =>
            Math.abs(d.panels[x].frame.v[1]) > 0.2 &&
            Math.abs(d.panels[x].frame.v[1]) < 0.98,
        );
        expect(ramps.length, `${id} ${m.id}`).toBeGreaterThan(0);
        const base = ys(d, d.trays[mainTray(d)!].baseId).hi;
        const top = Math.max(
          ...d.order.filter((x) => !ramps.includes(x)).map((x) => ys(d, x).hi),
        );
        for (const r of ramps) {
          expect(ys(d, r).hi, `${id} ${m.id}`).toBeLessThanOrEqual(top + 1e-6);
          expect(ys(d, r).lo, `${id} ${m.id}`).toBeCloseTo(base, 6);
        }
        expect(
          validate(d)
            .filter((x) => !NOTE_KEYS.has(x.key))
            .map((x) => x.key),
          `${id} ${m.id}`,
        ).toEqual([]);
      }
  });
});
