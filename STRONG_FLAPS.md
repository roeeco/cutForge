# Strong glue flaps

The owner, 25 December 2026: *"learn from our stronger glue flaps algorithm for the 3D workspace design step, and make glue
flaps strong by default, though a glue flap that its corner collides with another or another fold will revert back to a
regular one."*

A regular glue flap is cut back at 45° at both ends. A strong one has nearly square ends (5°), set in half a millimetre more
than the board beside it is thick. It is as long as the regular one and takes no more of the sheet. Its free corners are
rounded a little: a fifth of its depth, 3 mm at most (*"give them a little corner radius so it will all feel more refined"*).
A flap that stays regular is rounded the same, so a box looks of a piece.

## The rule

`strongFlaps` (`src/model/strongFlaps.ts`) is the last step of `solve`. Every joint is worked out with its regular flap first,
as before; then each end of each flap is tried square by itself, and goes back to 45° when its corner would meet

- **folded**: another glue flap, a flap that comes in as the box closes (a tuck, a dust flap), a board, a hole or a print on
  the board it is glued to, or that board's edge;
- **on the sheet**: another part of its own net (the wall beside it on a hexagon), or a flap beside it, nearer than 0.4 mm.

Only that end goes back (the owner, 25 December: *"square just the free end"*): a hexagon's flaps are square at their free end
and cut back at the other. Of two flaps that meet, the end whose own corner is in the way goes back; both, when both are. Only
touching is no clash: a stand's flaps end just where the next support stands. An end that would make the flap smaller (a short
one on thick board) stays cut back too. The check is made on the sharp corner, so rounding only adds room.

Never changed, nor rounded: a carton's or sleeve's side seam (it has a rule of its own), a flap on the outside, a made shape's seams, and a
flap the flat net trims.

## Where it is set

- **Design settings, *Strong glue flaps***: on for every new design. A design saved before has it off, so its cut files stay as
  they were; ticking it makes its flaps strong.
- **A joint's card, *Strong: square ends***: off for that joint alone. A flap with an end cut back says so there.

*Longer* flaps stay with *Optimise → Stronger*: they take more board.
