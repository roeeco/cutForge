// The owner, 6 December 2026 (boxes.py's IntegratedHingeBox, its ChestHinge): a hinged lid with no living hinge and
// no extra hardware. The lid is a shallow box standing on the walls; it turns on a knuckle at the top back corner of
// each side wall, a disc turning in each knuckle, pins on the lid's back wall sitting in the discs' slots.
import { describe, expect, it } from "vitest";
import { defaults, generate, templateById } from "../src/templates/registry";
import { profileById } from "../src/model/boards";
import { validate } from "../src/model/validate";
import { NOTE_KEYS } from "../src/easy/notes";
import { recognise } from "../src/templates/catalogue";
import { styleById } from "../src/templates/styles";
import type { Params } from "../src/templates/types";
import {
  boxLid,
  hingeStyleOf,
  hingeStyleWhy,
  setBoxLid,
} from "../src/easy/lid";
import { mainTray } from "../src/templates/structures/box";
import { panelContacts } from "../src/model/contact";
import { toWorld } from "../src/model/frame";
import { openTurn, turnedFrame } from "../src/model/pinHinge";
import {
  CHEST_OPEN,
  chestDiscs,
  chestFrame,
  chestSizes,
  chestTurning,
} from "../src/model/chestHinge";
import {
  addChestLid,
  addRootPanel,
  addTray,
  createDesign,
  solve,
} from "../src/model/ops";
import { parseProject, serializeProject } from "../src/model/serialize";
import { buildPieces } from "../src/model/pieces";
import { panelLabel } from "../src/model/names";
import { en } from "../src/i18n/en";
import type { Design, V3 } from "../src/model/types";

const P3 = profileById("ply-3")!,
  P6 = profileById("ply-6")!,
  C4 = profileById("corr-4")!;
const problems = (d: Design) =>
  validate(d)
    .filter((x) => !NOTE_KEYS.has(x.key))
    .map((x) => x.key);
const words = (st: string): Params => ({
  ...styleById(st)!.words,
  ...(styleById(st)!.sizes ?? {}),
});
const build = (m = P3, w: Params = {}) => {
  const t = templateById("box")!;
  return generate(t, m, { ...defaults(t), ...words("chestHinge"), ...w });
};
const t = (k: string, v?: Record<string, string | number>) => {
  let s = (en as Record<string, string>)[k] ?? k;
  for (const [a, b] of Object.entries(v ?? {}))
    s = s.replace(`{${a}}`, String(b));
  return s;
};
const lidTray = (d: Design) => Object.values(d.trays).find((x) => x.chest)!;

/** The design with its lid opened by `deg`: the lid, its walls and the discs turned about the hinge's axis. */
function opened(d: Design, box: string, deg: number): Design {
  const o = structuredClone(d);
  const F = chestFrame(o, box)!,
    L = lidTray(o);
  const B = o.panels[L.baseId];
  const ax = { o: F.o, dir: F.dir };
  const a = openTurn(ax, toWorld(B.frame, B.w / 2, 0, 0), deg);
  const c = Math.cos(a),
    s = Math.sin(a),
    k = F.dir;
  const turn = (p: V3): V3 => {
    const v: V3 = [p[0] - F.o[0], p[1] - F.o[1], p[2] - F.o[2]];
    const dot = v[0] * k[0] + v[1] * k[1] + v[2] * k[2];
    const x: V3 = [
      k[1] * v[2] - k[2] * v[1],
      k[2] * v[0] - k[0] * v[2],
      k[0] * v[1] - k[1] * v[0],
    ];
    return [0, 1, 2].map(
      (i) => F.o[i] + v[i] * c + x[i] * s + k[i] * dot * (1 - c),
    ) as V3;
  };
  for (const id of chestTurning(o, L))
    o.panels[id].frame = turnedFrame(o.panels[id].frame, turn);
  return o;
}

describe("integrated hinge (boxes.py IntegratedHingeBox)", () => {
  it("builds clean on 3 and 6 mm plywood, is recognised as itself, and has two discs", () => {
    for (const m of [P3, P6])
      for (const w of [
        {},
        { height: 80, width: 150 },
        { spacesBy: "count" },
      ] as Params[]) {
        const d = build(m, w);
        const name = `${m.id} ${JSON.stringify(w)}`;
        expect(problems(d), name).toEqual([]);
        expect(recognise(d)?.v.id, name).toBe("chestHinge");
        const l = boxLid(d, mainTray(d)!);
        expect(l.kind === "hinged" && !!l.chest, name).toBe(true);
        expect(hingeStyleOf(l), name).toBe("chest");
        const L = lidTray(d);
        expect(
          chestDiscs(d, L.id)
            .map((p) => p.disc!.side)
            .sort(),
          name,
        ).toEqual(["left", "right"]);
      }
  }, 240_000);

  it("the disc fits its knuckle with a web of at least 2 mm round the pin slot", () => {
    for (const th of [3, 4, 6]) {
      const z = chestSizes(th, 0.1, 2);
      expect(z.R - z.p).toBeCloseTo(th, 9);
      // the slot's far corner from the disc's centre leaves the web
      expect(
        z.p - Math.hypot(th + z.fit, z.pinh + z.fit),
      ).toBeGreaterThanOrEqual(2 - 1e-9);
    }
  });

  it("the lid opens to its stop touching nothing it is not joined to", () => {
    for (const m of [P3, P6]) {
      const d = build(m);
      const box = mainTray(d)!;
      const turning = new Set(chestTurning(d, lidTray(d)));
      for (let deg = 0; deg <= CHEST_OPEN; deg += 5) {
        const o = opened(d, box, deg);
        const hits = panelContacts(o).filter(
          (c) => turning.has(c.a) !== turning.has(c.b) && c.depth > 0.05,
        );
        expect(
          hits.map((c) => [
            panelLabel(o, c.a, t),
            panelLabel(o, c.b, t),
            c.depth.toFixed(2),
          ]),
          `${m.id} ${deg}°`,
        ).toEqual([]);
      }
    }
  }, 120_000);

  it("shut, the lid stands on the walls, as tall as the box with it", () => {
    const d = build();
    const box = d.trays[mainTray(d)!],
      L = lidTray(d);
    const B = d.panels[box.baseId],
      LB = d.panels[L.baseId];
    // the lid's top is the box's height and the lid's above the base
    const top = Math.max(
      ...[0, LB.w].flatMap((x) =>
        [0, LB.h].flatMap((y) =>
          [0, 3].map((z) => toWorld(LB.frame, x, y, z)[1]),
        ),
      ),
    );
    const bottom = Math.min(
      ...[0, B.w].flatMap((x) =>
        [0, B.h].flatMap((y) =>
          [0, 3].map((z) => toWorld(B.frame, x, y, z)[1]),
        ),
      ),
    );
    expect(top - bottom).toBeCloseTo(box.height + L.height, 6);
  });

  it("names the discs and cuts every board as a piece", () => {
    const d = build();
    const names = chestDiscs(d, lidTray(d).id)
      .map((p) => panelLabel(d, p.id, t))
      .sort();
    expect(names).toEqual(["Left hinge disc", "Right hinge disc"]);
    expect(buildPieces(d).length).toBe(d.order.length);
  });

  it("survives saving and loading, and solving again changes nothing", () => {
    const d = build();
    const back = parseProject(serializeProject(d));
    expect(problems(back)).toEqual([]);
    const before = JSON.stringify(d.panels);
    solve(d);
    expect(JSON.stringify(d.panels)).toBe(before);
  });

  it("the lid switches between a living hinge and the integrated hinge, and comes off whole", () => {
    const d = createDesign(P3);
    const b = addRootPanel(d, 0, 0, 120, 80);
    const box = addTray(d, b, 50)!;
    solve(d);
    expect(setBoxLid(d, box, "hinged", undefined, "chest").ok).toBe(true);
    expect(hingeStyleOf(boxLid(d, box))).toBe("chest");
    expect(problems(d)).toEqual([]);
    const n = d.order.length;
    expect(setBoxLid(d, box, "hinged", undefined, "living").ok).toBe(true);
    expect(hingeStyleOf(boxLid(d, box))).toBe("living");
    expect(d.order.some((id) => d.panels[id].disc)).toBe(false);
    expect(Object.values(d.trays).some((x) => x.chest)).toBe(false);
    expect(setBoxLid(d, box, "hinged", undefined, "chest").ok).toBe(true);
    expect(d.order.length).toBe(n);
    expect(setBoxLid(d, box, "none").ok).toBe(true);
    expect(boxLid(d, box).kind).toBe("none");
    expect(d.order.some((id) => d.panels[id].disc)).toBe(false);
    expect(Object.values(d.trays).length).toBe(1);
    expect(problems(d)).toEqual([]);
  });

  it("says why it cannot: not plywood, too low", () => {
    const c = createDesign(C4);
    const cb = addTray(c, addRootPanel(c, 0, 0, 120, 80), 50)!;
    solve(c);
    expect(hingeStyleWhy(c, cb, "chest")).toBe("lid.why.chestPly");
    expect(addChestLid(c, cb)).toBeNull();
    const d = createDesign(P3);
    const db = addTray(d, addRootPanel(d, 0, 0, 120, 80), 12)!;
    solve(d);
    expect(hingeStyleWhy(d, db, "chest")).toBe("lid.why.chestLow");
  });
});
