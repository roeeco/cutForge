// A plywood hinged lid lies on its walls (the owner, 6 December 2026: "the lid part after the hinge is always colliding
// with the walls"; "the lid is always on top of side walls … with some tabs and slots in the hinged lid to friction
// close it", after boxes.py's flex boxes). The front and side walls are a board lower than the hinge wall, a tab on
// each side wall's top closes into a notch in the lid, and a rigid lid that runs into a wall it covers is reported.
import { describe, expect, it } from "vitest";
import { addRootPanel, addTray, createDesign, solve } from "../src/model/ops";
import { MATERIALS } from "../src/model/materials";
import { setBoxLid } from "../src/easy/lid";
import { validate } from "../src/model/validate";
import { panelContacts } from "../src/model/contact";
import { panelExtras } from "../src/model/geometry";
import { idempotence, roundTrip } from "./harness";

const PLY = MATERIALS.find((m) => m.kind === "plywood")!;
const CARD = MATERIALS.find((m) => m.kind === "card")!;

function hinged(m = PLY, w = 120, dp = 85, h = 50) {
  const d = createDesign(m);
  const b = addRootPanel(d, 0, 0, w, dp);
  const id = addTray(d, b, h)!;
  solve(d);
  setBoxLid(d, id, "hinged", undefined, "living"); // (a flat lid on plywood is on pins unless asked, 11 December 2026)
  solve(d);
  return { d, id, lid: `${id}/top` };
}

describe("a plywood hinged lid lies on its walls", () => {
  it("the front and side walls are a board lower than the hinge wall; the lid reaches the front's outside", () => {
    const { d, id, lid } = hinged();
    const t = PLY.thickness;
    const H = d.panels[`${id}/e2`].h;
    for (const e of ["e0", "e1", "e3"]) expect(d.panels[`${id}/${e}`].h).toBeCloseTo(H - t, 6);
    // 85 deep outside, less the back wall's board: to the front's outside face
    expect(d.panels[lid].h).toBeCloseTo(85 - t, 6);
    expect(validate(d)).toEqual([]);
  });

  it("runs into no wall, and each side wall has a tab up into a notch in the lid", () => {
    const { d, id, lid } = hinged();
    const t = PLY.thickness;
    for (const c of panelContacts(d, true).filter((c) => c.a === lid || c.b === lid)) expect(c.depth, `${c.a} ${c.b}`).toBeLessThan(0.05);
    for (const e of ["e1", "e3"]) {
      const S = d.panels[`${id}/${e}`];
      const tabs = panelExtras(d, S).adds.filter((a) => Math.max(...a.map((q) => q.y)) > S.h + 1e-6);
      expect(tabs, e).toHaveLength(1);
      // a board tall: flush with the lid's top
      expect(Math.max(...tabs[0].map((q) => q.y))).toBeCloseTo(S.h + t, 6);
    }
    const notches = panelExtras(d, d.panels[lid]).cuts;
    expect(notches).toHaveLength(2);
    // the notch is the tab's length exactly (the lid holds by friction)
    const len = (p: { x: number; y: number }[]) => Math.max(...p.map((q) => q.y)) - Math.min(...p.map((q) => q.y));
    const tab = panelExtras(d, d.panels[`${id}/e1`]).adds.find((a) => Math.max(...a.map((q) => q.y)) > d.panels[`${id}/e1`].h)!;
    const tabLen = Math.max(...tab.map((q) => q.x)) - Math.min(...tab.map((q) => q.x));
    for (const n of notches) expect(len(n)).toBeCloseTo(tabLen, 6);
  });

  it("keeps the inside height and stays stable", () => {
    const { d } = hinged();
    expect(idempotence(d)).toBeNull();
    expect(roundTrip(d)).toBeNull();
  });

  it("a side wall left at full height is reported as running into the lid", () => {
    const { d, id } = hinged();
    const S = d.panels[`${id}/e1`];
    S.customHeight = true;
    S.h = d.panels[`${id}/e2`].h;
    solve(d);
    expect(validate(d).filter((i) => i.key === "val.collide").map((i) => i.target.id)).toEqual([S.id]);
  });

  it("card keeps its tuck lid as it was: the walls at the box's height, no tabs", () => {
    const { d, id } = hinged(CARD);
    const H = d.panels[`${id}/e2`].h;
    for (const e of ["e1", "e3"]) expect(d.panels[`${id}/${e}`].h).toBeCloseTo(H, 6);
  });
});
