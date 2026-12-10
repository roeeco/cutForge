# Finger joints in full contact (the owner, 10 December 2026) ✅ built the same day

> "when using finger joints, the algorithm makes sure parts are not going outside the bounds of a shape, compromising
> strength and creating gaps where the boards suppose to meet. discard this behaviour - and let finger joint contact as
> much as possible (without collisions of course). the edges wouldn't be smooth, but this could be post processed after
> cutting and assembly or ignored."

Marked by the owner as more generally critical than the other open items. It was raised before as *Extra length, so
fingers can be sanded flush* (`OWNER_REVIEW_PLAN.md` §4.2, Joints and fit, item 5) and never built.

## What happened before
- **Square corners (90°):** each finger is one thickness long and meets the other board fully. Nothing to change.
- **Corners sharper than 90°:** each board's fingers are cut back by `t·cos α / sin α` (`cornerDepths`' `trim`, used in
  `connectionGeomOne`'s finger branch as `trimA` / `trimB`) so their square-cut ends stay inside the other board's
  outer face (DECISIONS.md, *Angled finger depth*: "Outer faces stay flush"). The fingers are shorter than the joint,
  so less glue face and a gap at the corner.
- **Corners wider than 90°:** the fingers reach the other board's outer face at one corner of their end only; the
  other corner falls short, a V-shaped gap along the joint.
- In both, the joint card only says so: *Corner {angle}°: the laser cuts square, so the outside corner shows gaps of
  about t·|cot α| mm* (`conn.angleGap`): 3.5 mm on 6 mm plywood at 60° or 120°.
- Rigid outside corners (`Tray.outsideCorners`) already keep the finger's whole end (`reachAt`, no trim).

## What the owner asks for
- No trim to keep the outline flush: every finger as long as the joint lets it be, so the two boards meet over the
  whole joint, and its square end stands proud of the corner where the angle is not 90°.
- The only limit is a collision: a finger may not run into the other board's material, another joint or another board.
- The proud ends are sanded flush after gluing, or left.

## As built
- `fingerReach` (seams.ts): `t·|cot α|` past the edge over 90°, nothing under; the trim is gone from `cornerDepths`.
  The other board's notch depth is unchanged: it already cleared the whole finger.
- `conn.angleProud` on the joint card for finger corners (tab corners keep `conn.angleGap`).
- `tests/fingerContact.test.ts`: polygon boxes of 3 to 12 sides (60° to 150°) on 3 and 6 mm plywood, and every
  template that builds on plywood: no unfilled point in the joint, no point in two boards. On the old code the angled
  polygon boxes and the bird house, chamfered, coffin and star boxes left gaps.
- Corner slivers (`cornerSlivers`) are unchanged: they are in-plane, where a lowered wall meets a taller one.

## The questions it started with
- The depths for both kinds of angle: the finger to where its *short* corner reaches the other board's outer face;
  the other board's notch deep enough for it, with nothing left proud inside the box.
- The corner slivers removed past finger corners (`cornerSlivers`: a lowered wall meeting a taller one) and the
  partial-overlap ends: kept only where they would collide.
- The joint card: say the ends stand proud by up to `t·|cot α|` mm and can be sanded flush, instead of the gaps.
- Checks: a 3D test like `tests/dividerClash.test.ts` (no finger in another board's material), and contact measured
  over the joint for 30°–150° corners; the box presets on plywood across their angles (pen cup, chamfered box,
  polygon boxes, magazine file).
- Existing designs lay out differently on open (joints are laid out each time, not stored); the goldens of angled
  plywood boxes change and are each looked at.
