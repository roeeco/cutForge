# Strong glue flaps

The owner, 25 December 2026: *"learn from our stronger glue flaps algorithm for the 3D workspace design step, and make glue
flaps strong by default, though a glue flap that its corner collides with another or another fold will revert back to a
regular one."*

A regular glue flap is cut back at 45° at both ends. A strong one has nearly square ends (5°), set in half a millimetre more
than the board beside it is thick. It is as long as the regular one and takes no more of the sheet.

## The rule

`strongFlaps` (`src/model/strongFlaps.ts`) is the last step of `solve`. Every joint is worked out with its regular flap first,
as before; then each flap is tried square, and goes back to regular when a corner of it would meet

- **folded**: another glue flap, a flap that comes in as the box closes (a tuck, a dust flap), a board, a hole or a print on
  the board it is glued to, or that board's edge;
- **on the sheet**: another part of its own net (the wall beside it on a hexagon), or a flap beside it, nearer than 0.4 mm.

Of two flaps that meet, the one whose own corner is in the way goes back; both, when both are. The whole flap goes back, not
one end. Only touching is no clash: a stand's flaps end just where the next support stands. A flap that a square end would make smaller (a short one on thick board) stays regular too.

Never changed: a carton's or sleeve's side seam (it has a rule of its own), a flap on the outside, a made shape's seams, and a
flap the flat net trims.

## Where it is set

- **Design settings, *Strong glue flaps***: on for every new design. A design saved before has it off, so its cut files stay as
  they were; ticking it makes its flaps strong.
- **A joint's card, *Strong: square ends***: off for that joint alone. A flap that went back says so there.

*Longer* flaps stay with *Optimise → Stronger*: they take more board.
